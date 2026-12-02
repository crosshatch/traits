import { describe, expect, it } from "@effect/vitest"
import { Array, Effect, pipe, Schema as S, String } from "effect"
import { Digest } from "effect/crypto"

import * as Estimate from "../Estimate/Estimate.ts"
import * as TraitFile from "../Trait/TraitFile.ts"
import * as DataModel from "../TraitRun/DataModel.ts"
import * as TraitRun from "../TraitRun/TraitRun.ts"
import { half, trait, workspace } from "./_memoryWorkspace.ts"

const base = `import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column, relationship


class OwnedByTenant:
    tenant_id = TenantColumn(foreign_key="tenants.id", nullable=False)


class Tenant(Base):
    __tablename__ = "tenants"

    name: Mapped[str] = mapped_column(sa.String(100))
`

const models = `from app.base import OwnedByTenant


class Shelf(OwnedByTenant, Base):
    __tablename__ = "shelves"

    label: Mapped[str] = mapped_column(sa.String(50))
    books: Mapped[list["Book"]] = relationship(back_populates="shelf")


class Book(OwnedByTenant, Base):
    __tablename__ = "books"

    title: Mapped[str]
    shelf_id = sa.Column(sa.ForeignKey("shelves.id"))
    state: Mapped[BookState] = mapped_column(sa.Enum(BookState))
    deleted_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime,
        nullable=True,
    )
    shelf = relationship("Shelf", back_populates="books")

    def describe(self) -> str:
        return self.title
`

const service = `from app.models import Book


def lend(session, book_id):
    book = session.get(Book, book_id)
    session.add(book)
    session.commit()
`

const reader = `from app.models import Book


def titles(session):
    return session.execute(select(Book.title)).scalars().all()
`

const migration = `def upgrade():
    op.add_column("books", sa.Column("isbn", sa.String()))
`

const page = `export const Books = () => <ul>{books.map((book) => <li>{book.title}</li>)}</ul>`

const prisma = `model Author {
  id       Int     @id
  teamId   Int     @map("team_id")
  team     Team    @relation(fields: [teamId], references: [id])
  status   String
  @@map("authors")
}
`

const drizzle = `export const loans = pgTable("loans", {
  id: serial("id").primaryKey(),
  bookId: integer("book_id").references(() => books.id),
  returnedAt: timestamp("returned_at")
})
`

const definitions = [
  ...DataModel.definitionsOf({ path: "app/base.py", text: base }),
  ...DataModel.definitionsOf({ path: "app/models.py", text: models })
]
const map = DataModel.mapOf({ definitions, migrations: true })
const touches = DataModel.touchesOf(map)
const scope = DataModel.scopeOf(map)

describe("the data model map", () => {
  it("reads SQLAlchemy models with the columns of the classes they are built on, their foreign keys and relations", () => {
    const book = Array.findFirst(map.models, ({ name }) => name === "Book")
    expect(Array.map(map.models, ({ name, table }) => [name, table])).toEqual([
      ["Tenant", "tenants"],
      ["Shelf", "shelves"],
      ["Book", "books"]
    ])
    expect(book._tag === "Some" && book.value.columns).toEqual([
      { name: "tenant_id", references: "tenants", enumerated: false },
      { name: "title", references: undefined, enumerated: false },
      { name: "shelf_id", references: "shelves", enumerated: false },
      { name: "state", references: undefined, enumerated: true },
      { name: "deleted_at", references: undefined, enumerated: false }
    ])
    expect(book._tag === "Some" && book.value.relations).toEqual(["Shelf", "tenants", "shelves"])
  })

  it("finds tenancy, soft-delete and status columns", () => {
    expect(map.kinds).toEqual({
      tenant: new Set(["tenant_id"]),
      "soft-delete": new Set(["deleted_at"]),
      status: new Set(["state"])
    })
  })

  it("takes the foreign key that most models share as the tenancy column, whatever its name", () => {
    const tables = pipe(
      ["a", "b", "c", "d"],
      Array.map(
        (table) =>
          `class ${String.toUpperCase(table)}(Base):\n    __tablename__ = "${table}"\n    branch_id = sa.Column(sa.ForeignKey("branches.id"))\n`
      ),
      Array.join("\n")
    )
    const shared = DataModel.mapOf({
      definitions: DataModel.definitionsOf({ path: "app/tables.py", text: tables }),
      migrations: false
    })
    expect(shared.kinds.tenant).toEqual(new Set(["branch_id"]))
  })

  it("reads Prisma models and Drizzle tables", () => {
    expect(DataModel.definitionsOf({ path: "db/schema.prisma", text: prisma })).toEqual([
      {
        name: "Author",
        table: "authors",
        bases: [],
        columns: [
          { name: "id", references: undefined, enumerated: false },
          { name: "teamId", references: "Team", enumerated: false },
          { name: "team_id", references: "Team", enumerated: false },
          { name: "status", references: undefined, enumerated: false }
        ],
        relations: ["Team"],
        family: "script"
      }
    ])
    expect(DataModel.definitionsOf({ path: "db/schema.ts", text: drizzle })).toEqual([
      {
        name: "loans",
        table: "loans",
        bases: [],
        columns: [
          { name: "id", references: undefined, enumerated: false },
          { name: "bookId", references: "books", enumerated: false },
          { name: "book_id", references: "books", enumerated: false },
          { name: "returnedAt", references: undefined, enumerated: false },
          { name: "returned_at", references: undefined, enumerated: false }
        ],
        relations: [],
        family: "script"
      }
    ])
  })

  it("takes no models from migrations or tests, which are history and fixtures", () => {
    expect(DataModel.definitionsOf({ path: "migrations/versions/1_add.py", text: models })).toEqual([])
    expect(DataModel.definitionsOf({ path: "tests/test_models.py", text: models })).toEqual([])
  })

  it("finds what a segment touches, only from the language that defines the models", () => {
    expect(touches({ path: "app/lending.py", text: service })).toMatchObject({
      names: new Set(["Book"]),
      models: true,
      writes: true,
      queries: true,
      defines: false
    })
    expect(touches({ path: "app/reading.py", text: reader })).toMatchObject({ queries: true, writes: false })
    expect(touches({ path: "app/models.py", text: models })).toMatchObject({ defines: true, models: true })
    expect(touches({ path: "migrations/versions/2_isbn.py", text: migration })).toMatchObject({ migration: true })
    // The Python models are not reached from TypeScript, though the page names a books table's column.
    expect(touches({ path: "web/Books.tsx", text: page })).toMatchObject({
      names: new Set(),
      columns: new Set(["title"]),
      models: false
    })
  })

  it("sets aside the concepts the code does not back, and keeps no scope when it backs none", () => {
    const backed = scope(["model:Book", "model:Magazine", "column:isbn"])
    expect(backed.setAside).toEqual(["model:Magazine", "column:isbn"])
    expect(backed.test?.(touches({ path: "app/lending.py", text: service }))).toBe(true)
    expect(backed.test?.(touches({ path: "web/Books.tsx", text: page }))).toBe(false)
    expect(scope("model:Magazine").test).toBeUndefined()
    expect(DataModel.scopeOf(DataModel.mapOf({ definitions: [], migrations: false }))("writes").test).toBeUndefined()
    expect(DataModel.scopeOf(DataModel.mapOf({ definitions: [], migrations: true }))("migration").test).toBeDefined()
  })

  it.effect("remembers what it found by the file's digest", () =>
    Effect.gen(function* () {
      const mapper = yield* DataModel.remembering
      const first = yield* mapper.touches(map)({ path: "app/lending.py", text: service })
      const again = yield* mapper.touches(map)({ path: "app/lending.py", text: service })
      expect(again).toBe(first)
    }).pipe(Effect.provide(Digest.layerWebCrypto))
  )
})

describe("a trait's data", () => {
  const fileWith = (data: string) => `---\nname: a-trait\ndata: ${data}\npurpose: Why.\n---\n`

  it.effect.each([
    ["one concept", "writes", "writes"],
    ["a list of concepts", "[migration, model:Book, column:tenant_id]", ["migration", "model:Book", "column:tenant_id"]]
  ] as const)("is read as %s, and reads back as it was written", ([, written, expected]) =>
    Effect.gen(function* () {
      const parsed = yield* TraitFile.parse(fileWith(written))
      expect(parsed.data).toEqual(expected)
      const again = yield* TraitFile.parse(TraitFile.serialize(parsed))
      expect(again).toEqual(parsed)
    })
  )

  it.effect.each([
    ["an unknown concept", "tables"],
    ["a model with no name", '"model:"'],
    ["an empty list", "[]"]
  ] as const)("is rejected when it is %s", ([, written]) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(TraitFile.parse(fileWith(written)))
      expect(error.message).toContain('["data"]')
    })
  )
})

describe("a run with data scopes", () => {
  const files = {
    "app/base.py": base,
    "app/models.py": models,
    "app/lending.py": service,
    "app/reading.py": reader,
    "migrations/versions/2_isbn.py": migration,
    "web/Books.tsx": page
  }
  const writes = trait({
    name: "writes-commit-once",
    subject: "Code that writes rows.",
    data: "writes",
    assertion: "One commit."
  })
  const guessed = trait({
    name: "magazines-have-issues",
    subject: "Magazines.",
    data: "model:Magazine",
    assertion: "Issues."
  })
  const asked = (
    made: ReadonlyArray<ReadonlyArray<{ readonly subject?: string; readonly target: string }>>,
    subject: string
  ) =>
    pipe(
      Array.flatten(made),
      Array.filter((question) => question.subject === subject),
      Array.map(({ target }) => target)
    )

  it.effect("asks a trait only about segments that touch its data, and counts those left out", () =>
    Effect.gen(function* () {
      const { layer, project, requests } = yield* workspace({ files, own: [writes, guessed], answer: () => 0.1 })
      const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      const made = yield* requests
      expect(asked(made, "Code that writes rows.")).toEqual([service])
      // The code defines no Magazine, so that scope is set aside and the trait is asked about every file.
      expect(asked(made, "Magazines.")).toHaveLength(6)
      expect(report.usage.outsideData).toBe(5)
    })
  )

  it.effect("leaves a run of traits with no data as it was", () =>
    Effect.gen(function* () {
      const plain = trait({ name: "plain", subject: "Anything.", assertion: "Fine." })
      const { layer, project } = yield* workspace({ files, own: [plain], answer: () => 0.1 })
      const report = yield* TraitRun.run({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      expect(report.usage.outsideData).toBeUndefined()
      expect(report.usage.requests).toBe(6)
    })
  )

  it.effect("says in an estimate how many checks were left out", () =>
    Effect.gen(function* () {
      const { layer, project } = yield* workspace({ files, own: [writes], answer: () => 0.1 })
      const estimate = yield* Estimate.estimate({ files: project, selections: [], threshold: half }).pipe(
        Effect.provide(layer)
      )
      expect(estimate.atLeast).toMatchObject({ requests: 1, outsideData: 5 })
      const encoded = yield* S.encodeEffect(Estimate.Estimate)(estimate)
      expect(Estimate.format(encoded)).toContain(
        "5 checks left out for touching none of the data model their traits name"
      )
    })
  )
})
