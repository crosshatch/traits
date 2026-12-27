import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noMessageChains } from "./no_message_chains.ts"

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })
const error = (chain: string, depth: number) => ({ messageId: "chain", data: { chain, depth, maxDepth: 3 } })

tester.run("no-message-chains", noMessageChains, {
  valid: [
    "const city = order.customer.address;",
    "const city = order.customer.address.city;",
    "const q = db.select().from(users).where(eq(users.id, id)).orderBy(users.name).limit(1);",
    "const out = rows.filter(isActive).map(toDto).slice(0, 10).join(',');",
    "const program = layer.services.client.users.list.pipe(Effect.map(toUser));",
    "const schema = Schema.Struct.fields.id.annotations;",
    "const flag = process.env.FEATURE.value.enabled;",
    "const v = import.meta.env.VITE_APP.url.host;",
    "const x = config.servers[name].tls.cert;"
  ],
  invalid: [
    {
      code: "const name = order.customer.address.city.name;",
      errors: [{ ...error("order.customer.address.city.name", 4), line: 1, column: 13, endLine: 1, endColumn: 45 }]
    },
    {
      code: "const name = order\n  .customer\n  .address\n  .city\n  .name;",
      errors: [{ ...error("order .customer .address .city .name", 4), line: 1, column: 13, endLine: 1, endColumn: 18 }]
    },
    {
      code: "const theme = session.getUser().getProfile().getSettings().getTheme();",
      errors: [error("session.getUser().getProfile().getSettings().getTheme()", 4)]
    },
    {
      code: "send(ctx.request.headers.authorization.token);",
      errors: [error("ctx.request.headers.authorization.token", 4)]
    },
    {
      code: "this.deps.store.cache.entries.clear();",
      errors: [error("this.deps.store.cache.entries.clear()", 4)]
    },
    { code: "const id = rows[0]?.owner.team.org.id;", errors: [error("rows[0]?.owner.team.org.id", 4)] }
  ]
})
