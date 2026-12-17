import type { DiagnoseBuildResult, FailedStage } from "@kud/jenkins"
import { Errors } from "../common/index.js"

// The one-screen reading of a failed build, in the words `jenkins why` prints
// when piped (formatWhy in @kud/jenkins-cli), so a person and an agent looking
// at the same build read the same facts. Two differences: the diagnosis holds
// no duration, and a hidden log tail is said, as there is no other hint of it.

type FailedStep = FailedStage["steps"][number]

const STATES: Record<string, string> = {
  SUCCESS: "passed",
  FAILED: "failed",
  FAILURE: "failed",
  ABORTED: "aborted",
  UNSTABLE: "unstable",
  NOT_BUILT: "skipped",
  NOT_EXECUTED: "skipped",
}
const stateOf = (status: string | null): string =>
  status ? (STATES[status] ?? "unknown") : "running"

// Stages that carry no failure of their own. Jenkins reports a stage skipped
// after an earlier failure as FAILED too, with only the notice in its log.
const SKIPPED = /skipped due to earlier failure/
const saysSkipped = (stage: FailedStage): boolean =>
  stage.steps.length > 0 &&
  stage.steps.every(
    (s) => s.status !== "FAILED" && SKIPPED.test(s.logTail || ""),
  )
// When a wrapper step ran before the body, the notice sits only in the full
// console. Such a stage has only successful steps and no error lines, and comes
// after a stage that really failed.
const looksSkipped = (stage: FailedStage): boolean =>
  stage.status === "FAILED" &&
  stage.steps.length > 0 &&
  stage.steps.every((s) => s.status === "SUCCESS" && !s.errorLines?.length)

const splitStages = (stages: FailedStage[]) => {
  const broken: FailedStage[] = []
  const notRun: FailedStage[] = []
  for (const stage of stages) {
    const after = broken.some((s) => s.status === "FAILED")
    if (saysSkipped(stage) || (after && looksSkipped(stage))) notRun.push(stage)
    else broken.push(stage)
  }
  return { broken, notRun }
}

const count = (n: number): string => n.toLocaleString("en-GB")
const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim()
const linesOf = (text?: string | null): string[] => {
  const trimmed = (text ?? "").replace(/\s+$/, "")
  return trimmed ? trimmed.split("\n") : []
}
const listNames = (names: string[]): string =>
  names.length > 2
    ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`
    : names.join(" and ")

// An "Error signal" step has no log of its own, only the message it was given.
const isSignal = (step: FailedStep): boolean =>
  /^error signal$/i.test(step.name)
const isBroken = (step: FailedStep): boolean =>
  ["failed", "unstable", "aborted"].includes(stateOf(step.status))

const stepDetails = (step: FailedStep, tail: boolean): string[] => {
  const last = linesOf(step.logTail)
  if (isSignal(step)) return last.slice(-1)

  const blocks = step.errorLines ?? []
  const links = step.reportLinks ?? []
  const of = step.logLineCount ? ` of ${count(step.logLineCount)}` : ""
  const details = isBroken(step)
    ? []
    : [`Jenkins names no failing step. The last one is ${step.name}.`]

  blocks.forEach((block, i) => {
    const link =
      i === blocks.length - 1 && links.length === 1 ? ` · ${links[0]}` : ""
    details.push(...block.text, `line ${count(block.line)}${of}${link}`)
  })
  if (links.length > 1 || !blocks.length) details.push(...links)

  if (last.length && (tail || !blocks.length)) {
    if (step.errorLines)
      details.push(
        blocks.length ? "last lines:" : "no error line found, last lines:",
      )
    details.push(...last)
  }
  return details
}

interface Finding {
  state: string
  name: string
  details: string[]
}

const stageFinding = (stage: FailedStage, tail: boolean): Finding => {
  const [step] = stage.steps
  const within =
    step && isBroken(step) && !isSignal(step) ? `, in ${step.name}` : ""
  return {
    state: stateOf(stage.status),
    name: oneLine(`${stage.name}${within}`),
    details: stage.steps.length
      ? stage.steps.flatMap((s) => stepDetails(s, tail))
      : ["Jenkins gives no step for this stage."],
  }
}

// What the core remarks on that these lines already say.
const ALREADY_SAID =
  /^(build still running|no pipeline stages|no failing stage found|no stages data)/
const sentence = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1).replace(/\.?$/, ".")

export const formatDiagnosis = (
  d: DiagnoseBuildResult,
  { tail = false }: { tail?: boolean } = {},
): string => {
  const state = stateOf(d.result)
  const { broken, notRun } = splitStages(d.failedStages)
  const culprits = broken
    .filter((stage) => stateOf(stage.status) === state)
    .map((stage) => oneLine(stage.name))

  const stages = broken.map((stage) => stageFinding(stage, tail))
  const skipped = notRun.map((stage): Finding => ({
    state: "not run",
    name: oneLine(stage.name),
    details: [],
  }))
  const failures = (d.tests?.first ?? []).map((t): Finding => ({
    state: "failed",
    name: oneLine(t.name),
    details: linesOf(t.error)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 1),
  }))
  const width = Math.max(
    0,
    ...[...stages, ...skipped, ...failures].map((f) => f.state.length),
  )
  const draw = (findings: Finding[]): string =>
    findings
      .flatMap((f) => [
        `${f.state.padEnd(width)}  ${f.name}`,
        ...f.details.map((line) => `${" ".repeat(width + 2)}${line}`.trimEnd()),
      ])
      .join("\n")

  const said = culprits.length ? `${state} at ${listNames(culprits)}` : state
  const blocks = [
    [`${d.job} #${d.build} · ${said}`, d.url].filter(Boolean).join("\n"),
    ...stages.map((stage) => draw([stage])),
  ]
  if (skipped.length) blocks.push(draw(skipped))

  const remarks = d.hints.filter((h) => !ALREADY_SAID.test(h)).map(sentence)
  const noReport =
    !d.tests && !remarks.length && state !== "running"
      ? "This build has no test report."
      : ""
  if (!stages.length && !d.tests?.failed) {
    blocks.push(
      state === "failed" || state === "unstable"
        ? "Jenkins names no failing stage or test."
        : state === "running"
          ? "Nothing has failed so far."
          : d.tests
            ? `Nothing failed. The test report has no failure among ${count(d.tests.total)} tests.`
            : ["Nothing failed.", noReport].filter(Boolean).join(" "),
    )
  } else if (d.tests) {
    blocks.push(
      `Tests · ${count(d.tests.failed)} of ${count(d.tests.total)} failed`,
    )
    if (failures.length) blocks.push(draw(failures))
    const more = d.tests.failed - failures.length
    if (more > 0) blocks.push(`and ${count(more)} more`)
    // A stage can fail outside the report (remote runners, scripts): say so
    // rather than let "0 failed" read as a clean build.
    if (!d.tests.failed)
      blocks.push("The failing stages above are not in this report.")
  } else if (noReport) blocks.push(noReport)
  if (remarks.length) blocks.push(remarks.join("\n"))

  const hidesTail = broken
    .flatMap((stage) => stage.steps)
    .some(
      (s) => !isSignal(s) && s.errorLines?.length && linesOf(s.logTail).length,
    )
  if (hidesTail && !tail)
    blocks.push("The last lines of the log are hidden (tail: true to show).")

  return blocks.join("\n\n")
}

// A build page URL as Jenkins links it, read back into a job full name and a
// build reference: ".../job/repo/job/feature%2Fx/12/" is job "repo/feature/x",
// build 12. Each /job/ segment is decoded, so a branch with a slash comes back
// whole and the core's path walk finds it again. A permalink (lastBuild,
// lastFailedBuild) is kept as given; a job URL with no build leaves it unset.
export const parseBuildUrl = (
  url: string,
  baseUrl: string,
): { jobName: string; build?: number | string } => {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw Errors.invalidInput(`Not a URL: ${url}`)
  }
  const basePath = new URL(baseUrl).pathname.replace(/\/+$/, "")
  const path = parsed.pathname.startsWith(basePath + "/")
    ? parsed.pathname.slice(basePath.length)
    : parsed.pathname
  const parts = path.split("/").filter(Boolean)
  const segments: string[] = []
  let i = 0
  while (parts[i] === "job" && parts[i + 1] !== undefined) {
    segments.push(decodeURIComponent(parts[i + 1]))
    i += 2
  }
  if (segments.length === 0)
    throw Errors.invalidInput(`No Jenkins job in URL: ${url}`)
  const ref = parts[i]
  const build = /^\d+$/.test(ref ?? "")
    ? Number(ref)
    : /^last\w*Build$/.test(ref ?? "")
      ? ref
      : undefined
  return { jobName: segments.join("/"), build }
}
