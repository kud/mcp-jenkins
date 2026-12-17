import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import {
  installFakeJenkins,
  BASE_URL,
  type FakeJenkins,
} from "../helpers/fake-jenkins.js"
import { makeClient } from "../helpers/client.js"
import { toolHandlers } from "../../src/tool-handlers.js"
import { rawTools } from "../../src/tool-manifest.js"
import { formatDiagnosis, parseBuildUrl } from "../../src/lib/diagnosis.js"

let fake: FakeJenkins
let client: ReturnType<typeof makeClient>
const diagnose = (input: Record<string, unknown>) =>
  toolHandlers.jenkins_diagnose_build(client, input)

beforeEach(() => {
  fake = installFakeJenkins()
  client = makeClient()
})
afterEach(() => vi.unstubAllGlobals())

describe("jenkins_diagnose_build", () => {
  it("reads a failed build in one screen", async () => {
    const r = await diagnose({ jobName: "app", buildNumber: 3 })
    expect(r).toMatchObject({
      job: "app",
      build: 3,
      result: "FAILURE",
      url: `${BASE_URL}/job/app/3/`,
    })
    expect(r.summary).toMatchInlineSnapshot(`
      "app #3 · failed at Test
      https://jenkins.example.com/job/app/3/

      failed   Test, in npm test
               running 3 tests
               PASS auth logs in
               Error: expected 401, got 200
                   at auth.test.ts:12
               Report Link: https://reports.example.com/app/3
               2 failed

               line 2 of 8 · https://reports.example.com/app/3

      not run  Deploy

      Tests · 2 of 3 failed

      failed   app.Auth.rejects bad token
               expected 401, got 200
      failed   app.Cart.totals
               expected 30, got 29

      The last lines of the log are hidden (tail: true to show)."
    `)
  })

  it("defaults to the last build without expanding the job's history", async () => {
    const r = await diagnose({ jobName: "app" })
    expect(r.build).toBe(3)
    expect(fake.requests.some((req) => req.url.includes("depth=1"))).toBe(false)
  })

  it("shows the tail on request", async () => {
    const r = await diagnose({ jobName: "app", buildNumber: 3, tail: true })
    expect(r.summary).toContain("  last lines:\n")
    expect(r.summary).not.toContain("are hidden")
  })

  it("takes a build URL, branch slash included", async () => {
    const r = await diagnose({ url: `${BASE_URL}/job/repo/job/feature%2Fx/4/` })
    expect(r).toMatchObject({
      job: "repo/feature/x",
      build: 4,
      result: "SUCCESS",
    })
    expect(r.summary).toContain(
      "repo/feature/x #4 · passed\n" +
        `${BASE_URL}/job/repo/job/feature%2Fx/4/\n\nNothing failed.`,
    )
  })

  it("names what is missing", async () => {
    await expect(
      diagnose({ jobName: "app", buildNumber: 99 }),
    ).rejects.toMatchObject({ code: "BUILD_NOT_FOUND" })
    await expect(diagnose({ jobName: "nope" })).rejects.toMatchObject({
      code: "JOB_NOT_FOUND",
    })
    await expect(diagnose({ jobName: "empty" })).rejects.toMatchObject({
      code: "NO_BUILDS",
    })
    await expect(diagnose({})).rejects.toMatchObject({ code: "INVALID_INPUT" })
    await expect(diagnose({ jobName: "app", lines: 0 })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    })
  })

  it("is registered, read-only, with a handler", () => {
    const tool = rawTools.find((t) => t.name === "jenkins_diagnose_build")
    expect(tool?.annotations?.readOnlyHint).toBe(true)
    for (const t of rawTools.filter((t) => t.name !== "jenkins_list_instances"))
      expect(toolHandlers[t.name], `${t.name} has no handler`).toBeTypeOf(
        "function",
      )
  })
})

describe("formatDiagnosis", () => {
  const base = {
    job: "j",
    build: 1,
    result: "FAILURE",
    url: "",
    hints: [] as string[],
  }

  it("collapses a FAILED stage with only clean steps after a real failure", () => {
    const step = (status: string, errorLines: unknown[] | null) => ({
      name: "sh",
      status,
      logTail: "",
      errorLines,
      logLineCount: 3,
      reportLinks: [],
    })
    const text = formatDiagnosis({
      ...base,
      failedStages: [
        { name: "Build", status: "FAILED", steps: [step("FAILED", [])] },
        { name: "Publish", status: "FAILED", steps: [step("SUCCESS", [])] },
      ],
      tests: null,
    } as never)
    expect(text).toBe(
      "j #1 · failed at Build\n\nfailed   Build, in sh\n\nnot run  Publish\n\nThis build has no test report.",
    )
  })

  it("shows the message of an error signal, and nothing else of it", () => {
    const text = formatDiagnosis({
      ...base,
      result: "UNSTABLE",
      failedStages: [
        {
          name: "Lint",
          status: "UNSTABLE",
          steps: [
            {
              name: "Error signal",
              status: "SUCCESS",
              logTail: "noise\n3 lint errors\n",
              errorLines: [],
              logLineCount: 2,
              reportLinks: [],
            },
          ],
        },
      ],
      tests: { failed: 0, total: 12, first: [] },
    } as never)
    expect(text).toBe(
      "j #1 · unstable at Lint\n\nunstable  Lint\n          3 lint errors\n\n" +
        "Tests · 0 of 12 failed\n\nThe failing stages above are not in this report.",
    )
  })

  it.each([
    ["FAILURE", "failed", "Jenkins names no failing stage or test."],
    ["ABORTED", "aborted", "Nothing failed. This build has no test report."],
    [null, "running", "Nothing has failed so far."],
  ])("says so when a %s build has nothing to show", (result, state, said) => {
    const text = formatDiagnosis({
      ...base,
      result,
      failedStages: [],
      tests: null,
      hints: ["build still running"],
    } as never)
    expect(text).toBe(`j #1 · ${state}\n\n${said}`)
  })

  it("does not call a report it could not read missing", () => {
    const text = formatDiagnosis({
      ...base,
      failedStages: [{ name: "Build", status: "FAILED", steps: [] }],
      tests: null,
      hints: ["test report unavailable (HTTP 500)"],
    } as never)
    expect(text).toContain("Test report unavailable (HTTP 500).")
    expect(text).not.toContain("no test report")
  })

  it("counts failed tests beyond the ones it lists", () => {
    const text = formatDiagnosis({
      ...base,
      failedStages: [],
      tests: {
        failed: 12,
        total: 40,
        first: [{ name: "a.b", error: "boom\nstack", stackHead: null }],
      },
    } as never)
    expect(text).toContain("failed  a.b\n        boom\n\nand 11 more")
  })
})

describe("parseBuildUrl", () => {
  it.each([
    [`${BASE_URL}/job/app/12/`, { jobName: "app", build: 12 }],
    [`${BASE_URL}/job/app/12/console`, { jobName: "app", build: 12 }],
    [
      `${BASE_URL}/job/Team/job/svc/lastFailedBuild/`,
      { jobName: "Team/svc", build: "lastFailedBuild" },
    ],
    [
      `${BASE_URL}/job/repo/job/feature%2Fx/`,
      { jobName: "repo/feature/x", build: undefined },
    ],
    [`${BASE_URL}/job/app/configure`, { jobName: "app", build: undefined }],
  ])("reads %s", (url, expected) => {
    expect(parseBuildUrl(url, BASE_URL)).toEqual(expected)
  })

  it("strips a base path the instance lives under", () => {
    expect(
      parseBuildUrl(
        "https://ci.example.com/jenkins/job/app/3/",
        "https://ci.example.com/jenkins",
      ),
    ).toEqual({
      jobName: "app",
      build: 3,
    })
  })

  it("refuses a URL with no job in it", () => {
    expect(() => parseBuildUrl(`${BASE_URL}/view/all/`, BASE_URL)).toThrow(
      /No Jenkins job/,
    )
    expect(() => parseBuildUrl("not a url", BASE_URL)).toThrow(/Not a URL/)
  })
})
