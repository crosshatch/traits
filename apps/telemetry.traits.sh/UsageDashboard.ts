import * as Axiom from "@alchemy.run/axiom"
import type { Input } from "alchemy/Input"
import * as Output from "alchemy/Output"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"

import { Traces } from "./Traces.ts"

const install = `tostring(['resource.custom']['traits.install.id'])`
const ci = `tostring(['resource.custom']['traits.ci']) == "true"`
const errorType = `tostring(events[0]['attributes']['exception.type'])`
const findings = `type endswith "FoundError" or type in ("CasesFailedError", "CasesRegressedError")`
const period = `bin(_time, totimespan(bin_size))`
const internal = [
  "a5871621-6be2-4140-857b-f46a649df1e6",
  "d8031f95-87b5-4613-884a-f6859bd7db22",
  "68f88e06-7629-4499-b3b2-9eb3e5f6405d"
]

/** Charts who uses Traits, what they run, how runs end and what the runs cost, from the traces that Traits reports. */
export const UsageDashboard = Axiom.Dashboard(
  "UsageDashboard",
  Effect.gen(function* () {
    const { name } = yield* Traces
    const query = (...stages: ReadonlyArray<string>) => ({
      apl: Output.interpolate`declare query_parameters (bin_size:string = "1d", channel:string = "release", audience:string = "external"); ['${name}'] | ${Array.join(
        [
          `where isempty(channel) or (tostring(['resource.custom']['traits.channel']) == channel and (channel != "release" or tostring(['service.version']) !startswith "0.6."))`,
          `where isempty(audience) or ${install} !in (${Array.join(
            Array.map(internal, (id) => `"${id}"`),
            ", "
          )})`,
          ...stages
        ],
        " | "
      )}`
    })
    const charts: Input<Axiom.DashboardProps["dashboard"]["charts"]> = [
      {
        id: "filters",
        type: "SmartFilter",
        name: "Filters",
        filters: [
          {
            id: "bin_size",
            type: "select",
            name: "period",
            active: true,
            selectType: "list",
            options: [
              { key: "1 day", value: "1d", default: true },
              { key: "7 days", value: "7d" }
            ]
          },
          {
            id: "channel",
            type: "select",
            name: "builds",
            active: true,
            selectType: "list",
            options: [
              { key: "releases", value: "release", default: true },
              { key: "all builds", value: "" }
            ]
          },
          {
            id: "audience",
            type: "select",
            name: "installations",
            active: true,
            selectType: "list",
            options: [
              { key: "outside the team", value: "external", default: true },
              { key: "everyone", value: "" }
            ]
          }
        ]
      },
      {
        id: "installs",
        name: "Active installations",
        type: "TimeSeries",
        query: query(
          `where name == "Cli.run" or name startswith "tools/call "`,
          `extend series=iff(${ci}, "CI runs", "local installations")`,
          `summarize installations=dcount(${install}) by series, ${period}`
        )
      },
      {
        id: "versions",
        name: "Active installations by version",
        type: "TimeSeries",
        query: query(
          `where name == "Cli.run" or name startswith "tools/call "`,
          `summarize installations=dcount(${install}) by version=tostring(['service.version']), ${period}`
        )
      },
      {
        id: "projects",
        name: "Active projects",
        type: "TimeSeries",
        query: query(
          `extend project=tostring(['resource.custom']['traits.project.id'])`,
          `where isnotempty(project) and (name == "Cli.run" or name startswith "tools/call ")`,
          `extend series=iff(${ci}, "checked in CI", "used locally")`,
          `summarize projects=dcount(project) by series, ${period}`
        )
      },
      {
        id: "commands",
        name: "Installations running each command",
        type: "TimeSeries",
        query: query(
          `where name startswith "Cli." and name != "Cli.run"`,
          `summarize installations=dcount(${install}) by command=substring(name, 4), ${period}`
        )
      },
      {
        id: "tools",
        name: "MCP tool calls",
        type: "TimeSeries",
        query: query(
          `where name startswith "tools/call "`,
          `summarize calls=count() by tool=substring(name, 11), ${period}`
        )
      },
      {
        id: "clients",
        name: "Installations calling tools from each agent",
        type: "TimeSeries",
        query: query(
          `where name startswith "tools/call "`,
          `extend agent=tostring(['attributes.custom']['traits.mcp.client'])`,
          `where isnotempty(agent)`,
          `summarize installations=dcount(${install}) by agent, ${period}`
        )
      },
      {
        id: "outcomes",
        name: "How runs end",
        type: "TimeSeries",
        query: query(
          `where name == "Cli.run"`,
          `extend type=${errorType}`,
          `extend outcome=case(coalesce(tobool(['error']), false) == false, "succeeded", ${findings}, "reported findings", type contains "CliError", "misused", "failed")`,
          `summarize runs=count() by outcome, ${period}`
        )
      },
      {
        id: "failures",
        name: "Failures by error",
        type: "Table",
        query: query(
          `where name == "Cli.run" and tobool(['error'])`,
          `extend type=${errorType}`,
          `where not(${findings})`,
          `summarize installations=dcount(${install}), runs=count(), latest=max(_time) by error=type`,
          `order by installations desc, runs desc`
        )
      },
      {
        id: "check-duration",
        name: "Check duration",
        type: "TimeSeries",
        query: query(
          `where name == "Check.check"`,
          `summarize p50=percentile(duration, 50), p95=percentile(duration, 95) by ${period}`
        )
      },
      {
        id: "cached",
        name: "Assessments answered from cache (%)",
        type: "TimeSeries",
        query: query(
          `where name == "Check.check"`,
          `summarize cached=100.0 * sum(tolong(['attributes.custom']['traits.assessments.cached'])) / sum(tolong(['attributes.custom']['traits.assessments.completed'])) by ${period}`
        )
      },
      {
        id: "cost",
        name: "Reported model cost (USD)",
        type: "TimeSeries",
        query: query(
          `where name == "Batches.send"`,
          `extend series=iff(${ci}, "CI", "local")`,
          `summarize cost=sum(todouble(['attributes.custom']['decisions.cost'])) by series, ${period}`
        )
      },
      {
        id: "reflect",
        name: "Reflect screening decisions",
        type: "TimeSeries",
        query: query(
          `where name == "Evolution.screen"`,
          `summarize screenings=count() by decision=tostring(['attributes.custom']['traits.reflect.decision']), ${period}`
        )
      },
      {
        id: "agents",
        name: "Agent runs",
        type: "TimeSeries",
        query: query(
          `where name == "Agent.run"`,
          `extend exit=tostring(['attributes.custom']['traits.agent.exit_code'])`,
          `extend outcome=strcat(tostring(['attributes.custom']['traits.agent.name']), ": ", case(tostring(['attributes.custom']['effect.fiber.interrupted']) == "true", "interrupted", exit == "0", "exited 0", isempty(exit), "no exit code", "exited nonzero"))`,
          `summarize runs=count() by outcome, ${period}`
        )
      }
    ]
    return {
      dashboard: {
        name: "Traits usage",
        owner: "",
        description:
          "Who uses Traits, what they run, how runs end and what the runs cost. Each CI run counts as a new installation. Releases before 0.7.0 are left out, since source builds reported as releases until then.",
        refreshTime: 300 as const,
        schemaVersion: 2 as const,
        timeWindowStart: "qr-now-30d",
        timeWindowEnd: "qr-now",
        charts,
        layout: [
          { i: "filters", x: 0, y: 0, w: 12, h: 2 },
          { i: "installs", x: 0, y: 2, w: 4, h: 7 },
          { i: "projects", x: 4, y: 2, w: 4, h: 7 },
          { i: "versions", x: 8, y: 2, w: 4, h: 7 },
          { i: "commands", x: 0, y: 9, w: 6, h: 7 },
          { i: "tools", x: 6, y: 9, w: 6, h: 7 },
          { i: "outcomes", x: 0, y: 16, w: 6, h: 7 },
          { i: "failures", x: 6, y: 16, w: 6, h: 7 },
          { i: "check-duration", x: 0, y: 23, w: 6, h: 7 },
          { i: "cached", x: 6, y: 23, w: 6, h: 7 },
          { i: "cost", x: 0, y: 30, w: 4, h: 7 },
          { i: "reflect", x: 4, y: 30, w: 4, h: 7 },
          { i: "agents", x: 8, y: 30, w: 4, h: 7 },
          { i: "clients", x: 0, y: 37, w: 12, h: 7 }
        ]
      }
    }
  })
)
