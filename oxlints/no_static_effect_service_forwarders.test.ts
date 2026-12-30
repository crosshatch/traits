import * as String from "effect/String"
import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noStaticEffectServiceForwarders } from "./no_static_effect_service_forwarders.ts"

RuleTester.describe = describe
RuleTester.it = it

const imports = String.stripMargin(`
|import { Context, Effect, Layer } from "effect";
|`)
const forwarder = (name: string, method: string) => ({
  messageId: "staticForwarder",
  data: { service: "Users", name, method }
})

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-static-effect-service-forwarders",
  noStaticEffectServiceForwarders,
  {
    valid: [
      // Layers and constructors are the statics a service is for.
      {
        code: String.stripMargin(`${imports}
        |class Users extends Context.Service<Users, UsersShape>()("app/Users") {
        |static readonly layer = Layer.effect(Users, make);
        |static readonly make = Effect.gen(function* () {
        |const sql = yield* Sql;
        |return { find: (id: string) => sql.find(id) };
        |});
      |}`)
      },
      // The static adds work after the call.
      {
        code: String.stripMargin(`${imports}
        |class Users extends Context.Service<Users, UsersShape>()("app/Users") {
        |static readonly findOrFail = (id: string) =>
        |Effect.gen(function* () {
        |const users = yield* Users;
        |const user = yield* users.find(id);
        |if (user === undefined) return yield* new UserNotFound({ id });
        |return user;
        |});
      |}`)
      },
      // The static transforms its arguments before passing them on.
      {
        code: String.stripMargin(`${imports}
        |class Users extends Context.Service<Users, UsersShape>()("app/Users") {
        |static readonly findByEmail = (email: string) => Users.use((users) => users.find(email.toLowerCase()));
      |}`)
      },
      {
        code: String.stripMargin(`${imports}
        |class Users extends Context.Service<Users, UsersShape>()("app/Users") {
        |static readonly find = (id: string) =>
        |Effect.flatMap(Users, (users) => users.find(id).pipe(Effect.withSpan("Users.find")));
      |}`)
      },
      // It forwards to another service, not its own.
      {
        code: String.stripMargin(`${imports}
        |class Users extends Context.Service<Users, UsersShape>()("app/Users") {
        |static readonly find = (id: string) =>
        |Effect.gen(function* () {
        |const sql = yield* Sql;
        |return yield* sql.find(id);
        |});
      |}`)
      },
      // An Effect.fn with pipeline steps adds work.
      {
        code: String.stripMargin(`${imports}
        |class Users extends Context.Service<Users, UsersShape>()("app/Users") {
        |static readonly find = Effect.fn("Users.find")(function* (id: string) {
        |const users = yield* Users;
        |return yield* users.find(id);
        |}, Effect.orDie);
      |}`)
      },
      // Not a service class.
      {
        code: String.stripMargin(`${imports}
        |class Users {
        |static find = (id: string) => Effect.flatMap(Users, (users) => users.find(id));
      |}`)
      },
      // A generator has its own `this`, which is not the class.
      {
        code: String.stripMargin(`${imports}
        |class Users extends Context.Service<Users, UsersShape>()("app/Users") {
        |static readonly count = Effect.gen({ self: other }, function* () {
        |const users = yield* this;
        |return yield* users.count();
        |});
      |}`)
      },
      // Instance members are not statics.
      {
        code: String.stripMargin(`${imports}
        |class Users extends Context.Service<Users, UsersShape>()("app/Users") {
        |find = (id: string) => Users.use((users) => users.find(id));
      |}`)
      }
    ],
    invalid: [
      {
        code: String.stripMargin(`${imports}
        |class Users extends Context.Service<Users, UsersShape>()("app/Users") {
        |static readonly find = (id: string) =>
        |Effect.gen(function* () {
        |const users = yield* Users;
        |return yield* users.find(id);
        |});
      |}`),
        errors: [forwarder("find", "find")]
      },
      {
        code: String.stripMargin(`${imports}
        |class Users extends Context.Service<Users, UsersShape>()("app/Users") {
        |static readonly find = (id: string) => Effect.flatMap(Users, (users) => users.find(id));
        |static readonly all = Effect.andThen(this, (users) => users.all());
      |}`),
        errors: [forwarder("find", "find"), forwarder("all", "all")]
      },
      {
        code: String.stripMargin(`${imports}
        |class Users extends Context.Service<Users, UsersShape>()("app/Users") {
        |static rename(id: string, name: string) {
        |return Users.use(({ rename }) => rename(id, name));
        |}
      |}`),
        errors: [forwarder("rename", "rename")]
      },
      {
        code: String.stripMargin(`${imports}
        |class Users extends Context.Service<Users, UsersShape>()("app/Users") {
        |static readonly remove = (...ids: string[]) => Users.pipe(Effect.flatMap((users) => users.remove(...ids)));
      |}`),
        errors: [forwarder("remove", "remove")]
      },
      {
        code: String.stripMargin(`${imports}
        |class Users extends Context.Service<Users, UsersShape>()("app/Users") {
        |static readonly find = Effect.fn("Users.find")(function* (id: string) {
        |return yield* (yield* Users).find(id);
        |});
      |}`),
        errors: [forwarder("find", "find")]
      },
      {
        code: String.stripMargin(`${imports}
        |class Users extends Effect.Service<Users>()("app/Users", { effect: make }) {
        |static readonly count = Effect.gen(function* () {
        |const users = yield* Users;
        |return yield* users.count();
        |});
      |}`),
        errors: [forwarder("count", "count")]
      }
    ]
  }
)
