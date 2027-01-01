import { assert, describe, it } from "@effect/vitest"

import { sqlStatements } from "../util/sqlStatements.ts"

describe(sqlStatements, () => {
  it("splits a script at the semicolons between statements, with or without a last one", () => {
    assert.deepEqual(sqlStatements("CREATE TABLE a (id integer);\n\nCREATE INDEX b ON a (id)"), [
      "CREATE TABLE a (id integer)",
      "CREATE INDEX b ON a (id)"
    ])
    assert.deepEqual(sqlStatements("CREATE TABLE a (id integer);\n"), ["CREATE TABLE a (id integer)"])
  })

  it("keeps semicolons inside strings, quoted names and comments", () => {
    assert.deepEqual(
      sqlStatements(
        "INSERT INTO a VALUES ('x;y', 'it''s;');\nCREATE TABLE `b;c` (\"d;e\" text, [f;g] text); -- one; two\n/* three; four */ DROP TABLE a"
      ),
      [
        "INSERT INTO a VALUES ('x;y', 'it''s;')",
        'CREATE TABLE `b;c` ("d;e" text, [f;g] text)',
        "-- one; two\n/* three; four */ DROP TABLE a"
      ]
    )
  })

  it("keeps the body of a trigger, and a CASE inside it, in one statement", () => {
    const trigger =
      "CREATE TRIGGER t AFTER INSERT ON a BEGIN\n  UPDATE a SET id = CASE WHEN id > 1 THEN 1 ELSE 2 END;\n  DELETE FROM a;\nEND"
    assert.deepEqual(sqlStatements(`${trigger};\nDROP TABLE a;`), [trigger, "DROP TABLE a"])
  })

  it("does not take a name that is quoted or only contains a keyword for the start or end of a block", () => {
    assert.deepEqual(sqlStatements('CREATE TABLE a ("end" text, beginning text, `case` text);\nDROP TABLE a'), [
      'CREATE TABLE a ("end" text, beginning text, `case` text)',
      "DROP TABLE a"
    ])
  })

  it("keeps statements after unquoted BEGIN and END columns and a temporary trigger", () => {
    const create = "CREATE TABLE events (begin INTEGER, end INTEGER)"
    const insert = "INSERT INTO events VALUES (1, 42)"
    const trigger =
      "CREATE TEMP /* comment */ TRIGGER t AFTER INSERT ON events BEGIN UPDATE events SET end = 0; /* done */ END"
    assert.deepEqual(sqlStatements(`${create}; ${trigger}; ${insert};`), [create, trigger, insert])
    assert.deepEqual(sqlStatements("CREATE TABLE events (end INTEGER); INSERT INTO events VALUES (42);"), [
      "CREATE TABLE events (end INTEGER)",
      "INSERT INTO events VALUES (42)"
    ])
  })

  it("leaves out statements that are empty or hold only comments", () => {
    assert.deepEqual(sqlStatements(";;\n-- nothing\n;\nDROP TABLE a;\n/* done */\n"), ["DROP TABLE a"])
    assert.deepEqual(sqlStatements(""), [])
  })
})
