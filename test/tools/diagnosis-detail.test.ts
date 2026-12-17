import { spawnSync } from "node:child_process"
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import {
  defaultJobs,
  installFakeJenkins,
  type FakeBuild,
} from "../helpers/fake-jenkins.js"
import { makeClient } from "../helpers/client.js"
import { toolHandlers } from "../../src/tool-handlers.js"
import { loadDiagnosisDetail } from "../../src/common/env.js"
import { cutBrackets, namesOnly } from "../../src/lib/diagnosis-names.js"

const SETTING = "MCP_JENKINS_DIAGNOSIS_DETAIL"
// Invented data, placed wherever Jenkins can carry some.
const SECRETS = /robin|vale|4512|\b77\b|RobinValeError/i
const DATA = "Robin Vale owes 4512.77"

const stage = (id: string, name: string, status = "FAILED") => ({
  id,
  name,
  status,
  startTimeMillis: 0,
  durationMillis: 1000,
  pauseDurationMillis: 0,
})
const step = (id: string, name: string, status = "FAILED") => ({
  stageFlowNodes: [{ id, name, status }],
})

const build: Partial<FakeBuild> = {
  stages: {
    status: "FAILED",
    stages: [
      stage("10", "Unit"),
      stage("20", "Contract"),
      stage("30", "Check"),
      stage("40", "Custom"),
      stage("50", "Deploy"),
    ],
  },
  stageNodes: {
    "10": step("11", "npm test"),
    "20": step("21", "make contract"),
    "30": step("31", "Error signal"),
    "40": step("41", "make custom"),
    "50": step("51", "deploy.sh", "NOT_EXECUTED"),
  },
  stepLogs: {
    "11":
      `paying ${DATA}\n` +
      `TypeError: expected ${DATA}, received 0\n` +
      "Report Link: https://reports.example.com/robin-vale/4512.77?q=Robin\n" +
      `2 failed\n    at ${DATA}\n`,
    // No line here reads as an error, so the log's last lines stand in.
    "21": `checking ${DATA}\n${DATA} does not match\n`,
    "31": `${DATA}\n`,
    "41": `RobinValeError: ${DATA}\nError: ${DATA}\n`,
    "51": `${DATA}\nStage "Deploy" skipped due to earlier failure(s)\n`,
  },
  testReport: {
    totalCount: 5,
    passCount: 1,
    failCount: 4,
    skipCount: 0,
    suites: [
      {
        name: "suite",
        cases: [
          {
            className: "app.Pay",
            name: "pays [account=Robin Vale, amount=4512.77]",
            status: "FAILED",
            errorDetails: `\nAssertionError: expected ${DATA}`,
            errorStackTrace: DATA,
          },
          {
            className: "app.Pay(Robin)",
            name: "refunds (Robin [Vale) 4512.77",
            status: "FAILED",
            errorDetails: `expected ${DATA}, received 0`,
            errorStackTrace: `java.lang.IllegalStateException: ${DATA}`,
          },
          {
            className: "app.Pay",
            name: "charges",
            status: "REGRESSION",
            errorDetails: `RobinValeError: ${DATA}`,
          },
          {
            className: "app.Pay",
            name: "settles",
            status: "FAILED",
            errorStackTrace: `${DATA}\n${DATA}`,
          },
        ],
      },
    ],
  },
}

let fake: ReturnType<typeof installFakeJenkins>
let client: ReturnType<typeof makeClient>
const diagnose = (input: Record<string, unknown> = {}) =>
  toolHandlers.jenkins_diagnose_build(client, {
    jobName: "app",
    buildNumber: 3,
    ...input,
  })

beforeEach(() => {
  const jobs = defaultJobs()
  Object.assign(jobs[0].builds![0], structuredClone(build))
  fake = installFakeJenkins(jobs)
  client = makeClient()
  vi.stubEnv(SETTING, "names")
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

// Answers the requests whose path matches with a body that quotes data.
const breakAt = (path: RegExp, status: number, body: string) => {
  const real = globalThis.fetch
  vi.stubGlobal("fetch", async (input: any, init?: any) =>
    path.test(String(input?.url ?? input))
      ? new Response(body, {
          status,
          statusText: "Robin Vale",
          headers: { "content-type": "application/json" },
        })
      : real(input, init),
  )
}

describe("jenkins_diagnose_build with the detail set to names", () => {
  it("returns names, counts and error types only", async () => {
    const r = await diagnose()
    expect(r.summary).toMatchInlineSnapshot(`
      "app #3 · failed at Unit, Contract and 2 more
      https://jenkins.example.com/job/app/3/

      failed   Unit, in npm test
               TypeError
               line 1 of 6

      failed   Contract, in make contract
               No error line found in the log.

      failed   Check
               Stopped by an error step.

      failed   Custom, in make custom
               Error
               line 1 of 3

      not run  Deploy

      Tests · 4 of 5 failed

      failed   app.Pay.pays […]
               AssertionError
      failed   app.Pay(…).refunds (…
               IllegalStateException
      failed   app.Pay.charges
               Error type not recognised.
      failed   app.Pay.settles
               Error type not recognised.

      Log text and error messages are left out by this server's settings."
    `)
    expect(JSON.stringify(r)).not.toMatch(SECRETS)
  })

  it.each([
    ["Error: DATA", "Error"],
    ["AssertionError: DATA", "AssertionError"],
    ["AssertionError [ERR_ASSERTION]: DATA", "AssertionError"],
    ["TypeError: DATA", "TypeError"],
    ["TypeError [ERR_INVALID_ARG_TYPE]: DATA", "TypeError"],
    ["java.lang.AssertionError: DATA", "AssertionError"],
    ["E   ValueError: DATA", "ValueError"],
    ["RobinValeError: DATA", "Error type not recognised."],
    ["RobinValeError [ERR_ROBIN_4512]: DATA", "Error type not recognised."],
    ["com.robin.vale.PayError: DATA", "Error type not recognised."],
  ])("reads the log line '%s' as a type only", async (line, type) => {
    fake.jobs[0].builds![0].stepLogs!["11"] =
      `${DATA}\n${line.replace("DATA", DATA)}\n    at ${DATA}\n`
    const r = await diagnose()
    expect(r.summary).toContain(
      `failed   Unit, in npm test\n         ${type}\n         line 1 of 4`,
    )
    expect(JSON.stringify(r)).not.toMatch(SECRETS)
  })

  it("has data to leave out: the default returns it", async () => {
    vi.stubEnv(SETTING, "")
    const r = await diagnose()
    expect(r.summary).toContain(`expected ${DATA}, received 0`)
    expect(r.summary).toContain(`${DATA} does not match`)
    expect(r.summary).toContain("https://reports.example.com/robin-vale")
    expect(r.summary).toContain("account=Robin Vale")
  })

  it("gives the caller no way to lift it", async () => {
    const plain = await diagnose()
    expect(await diagnose({ tail: true, lines: 5000 })).toEqual(plain)
  })

  it("applies to the fields beside the summary", () => {
    const url = new URL("https://jenkins.example.com/job/app/3/?q=Robin#4512")
    url.username = "robin"
    const r = namesOnly({
      job: "app",
      build: 3,
      result: DATA,
      url: url.href,
      failedStages: [],
      tests: null,
      hints: [DATA, `test report unavailable (${DATA})`],
    })
    expect(r).toEqual({
      job: "app",
      build: 3,
      result: "UNKNOWN",
      url: "https://jenkins.example.com/job/app/3/",
      failedStages: [],
      tests: null,
      hints: ["test report unavailable"],
    })
  })

  it.each([
    ["the build", /\/job\/app\/3\/api\/json/],
    ["the stages", /\/wfapi\/describe/],
    ["a stage's steps", /\/execution\/node\/10\/wfapi/],
    ["a step's log", /\/execution\/node\/11\/wfapi\/log/],
    ["the test report", /\/app\/3\/testReport\//],
  ])("keeps what Jenkins answered out of an error on %s", async (_, path) => {
    for (const [status, body] of [
      [500, DATA],
      [403, DATA],
      [200, `{"${DATA}`],
    ] as const) {
      breakAt(path, status, body)
      const r = await diagnose().then(
        (value: unknown) => JSON.stringify(value),
        (err: any) => `${err.message} ${err.code} ${JSON.stringify(err)}`,
      )
      expect(r).not.toMatch(SECRETS)
    }
  })

  it("keeps the HTTP status of a failed request", async () => {
    breakAt(/\/job\/app\/3\/api\/json/, 500, DATA)
    await expect(diagnose()).rejects.toThrow(
      "Jenkins could not be read (HTTP 500). Details are left out by this server's settings.",
    )
  })

  it("still names a build that does not exist", async () => {
    await expect(diagnose({ buildNumber: 99 })).rejects.toMatchObject({
      code: "BUILD_NOT_FOUND",
    })
    expect(fake.requests.length).toBeGreaterThan(0)
  })
})

describe("cutBrackets", () => {
  it.each([
    ["pays", "pays"],
    ["pays [a=1] twice (b)", "pays […] twice (…)"],
    ["shouldPay()", "shouldPay()"],
    ["pays [a {b} c] d", "pays […] d"],
    ["pays [a (b] c", "pays […"],
    ["pays [a) b] c", "pays […] c"],
    ["pays {a", "pays {…"],
  ])("%s", (name, cut) => expect(cutBrackets(name)).toBe(cut))
})

describe("loadDiagnosisDetail", () => {
  it.each([
    [undefined, "full"],
    ["", "full"],
    ["full", "full"],
    [" names ", "names"],
  ])("reads %s as %s", (value, detail) => {
    vi.stubEnv(SETTING, value)
    expect(loadDiagnosisDetail()).toBe(detail)
  })

  it("stops the server from starting on any other value", () => {
    const run = spawnSync(
      process.execPath,
      ["--import", "tsx", "src/index.ts"],
      {
        encoding: "utf8",
        input: "",
        timeout: 20000,
        env: {
          PATH: process.env.PATH,
          MCP_JENKINS_URL: "https://jenkins.example.com",
          MCP_JENKINS_ANONYMOUS: "true",
          [SETTING]: "name",
        },
      },
    )
    expect(run.status).toBe(1)
    expect(run.stderr).toContain("it must be `full` or `names`")
  }, 25000)
})
