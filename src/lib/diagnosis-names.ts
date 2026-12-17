import type { DiagnoseBuildResult, FailedStage } from "@kud/jenkins"
import { McpError } from "../common/index.js"
import { statusOf, toMcpError } from "./errors.js"

// The diagnosis under MCP_JENKINS_DIAGNOSIS_DETAIL=names. Nothing is searched
// for and masked: a new diagnosis is built from names, counts, line numbers and
// the fixed words below, so text from a log or an error has no way through.

type FailedStep = FailedStage["steps"][number]

export const LEFT_OUT =
  "Log text and error messages are left out by this server's settings."

// Only a type listed here is ever printed. A custom one can be named after
// anything, so it is reported as not recognised.
const ERROR_TYPES = new Set([
  "Error",
  // JavaScript and its test tools
  "AggregateError",
  "AssertionError",
  "AxiosError",
  "FetchError",
  "JestAssertionError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "TestingLibraryElementError",
  "TimeoutError",
  "TypeError",
  "URIError",
  // Java and Groovy
  "AssertionFailedError",
  "ClassCastException",
  "ClassNotFoundException",
  "ComparisonFailure",
  "CompilationFailedException",
  "ConnectException",
  "Exception",
  "ExceptionInInitializerError",
  "FileNotFoundException",
  "GroovyRuntimeException",
  "IOException",
  "IllegalArgumentException",
  "IllegalStateException",
  "IndexOutOfBoundsException",
  "InterruptedException",
  "MissingMethodException",
  "MissingPropertyException",
  "MultipleFailuresError",
  "NoClassDefFoundError",
  "NoSuchElementException",
  "NoSuchMethodError",
  "NullPointerException",
  "NumberFormatException",
  "OutOfMemoryError",
  "RuntimeException",
  "SQLException",
  "SocketTimeoutException",
  "StackOverflowError",
  "StaleElementReferenceException",
  "TimeoutException",
  "UnknownHostException",
  "UnsupportedOperationException",
  // Python
  "AttributeError",
  "ConnectionError",
  "FileNotFoundError",
  "ImportError",
  "IndexError",
  "KeyError",
  "ModuleNotFoundError",
  "NameError",
  "OSError",
  "PermissionError",
  "RuntimeError",
  "ValueError",
  "ZeroDivisionError",
])

const errorType = (text: string): string | undefined => {
  const found = [...text.matchAll(/\b([A-Z][A-Za-z]+)(?=\s*(?::|\[|$))/gm)]
    .map(([, type]) => type)
    .filter((type) => ERROR_TYPES.has(type))
  return found.find((type) => type !== "Error") ?? found[0]
}
const UNKNOWN_TYPE = "Error type not recognised."

const firstLine = (text?: string | null): string =>
  (text ?? "").split("\n").find((line) => line.trim()) ?? ""

// Parameterised tests carry their values in brackets: "pays [account=…]". An
// unclosed bracket cuts to the end, as what follows may belong to it.
const CLOSING: Record<string, string> = { "[": "]", "(": ")", "{": "}" }
export const cutBrackets = (name: string): string => {
  const open: string[] = []
  let kept = ""
  let held = false
  for (const char of name) {
    if (char in CLOSING) {
      if (!open.length) {
        kept += char
        held = false
      } else held = true
      open.push(CLOSING[char])
    } else if (open.length && char === open[open.length - 1]) {
      open.pop()
      if (!open.length) kept += `${held ? "…" : ""}${char}`
    } else if (open.length) held = true
    else kept += char
  }
  return open.length ? `${kept}…` : kept
}

// A build page needs no query, fragment or credentials in its address.
const pageUrl = (url: string): string => {
  try {
    const { origin, pathname } = new URL(url)
    return origin + pathname
  } catch {
    return ""
  }
}

const RESULTS = ["SUCCESS", "FAILURE", "UNSTABLE", "ABORTED", "NOT_BUILT"]

const stepWords = (step: FailedStep): string => {
  const log = step.logTail || ""
  if (step.status !== "FAILED" && /skipped due to earlier failure/.test(log))
    return "skipped due to earlier failure"
  if (/^error signal$/i.test(step.name)) return "Stopped by an error step."
  if (log === "(log unavailable)") return "The log could not be read."
  return step.errorLines?.length ? "" : "No error line found in the log."
}

const namesOfStep = (step: FailedStep): FailedStep => ({
  name: step.name,
  status: step.status,
  logTail: stepWords(step),
  errorLines: step.errorLines?.length
    ? step.errorLines.map((block) => ({
        line: block.line,
        text: [errorType(block.text.join("\n")) ?? UNKNOWN_TYPE],
      }))
    : null,
  logLineCount: step.logLineCount,
  reportLinks: null,
})

export const namesOnly = (d: DiagnoseBuildResult): DiagnoseBuildResult => ({
  job: d.job,
  build: d.build,
  result:
    d.result === null || RESULTS.includes(d.result) ? d.result : "UNKNOWN",
  url: pageUrl(d.url),
  failedStages: d.failedStages.map((stage) => ({
    name: stage.name,
    status: stage.status,
    steps: stage.steps.map(namesOfStep),
  })),
  tests: d.tests && {
    failed: d.tests.failed,
    total: d.tests.total,
    first: d.tests.first.map((test) => ({
      name: cutBrackets(test.name),
      error:
        errorType(firstLine(test.error)) ??
        errorType(firstLine(test.stackHead)) ??
        UNKNOWN_TYPE,
      stackHead: null,
    })),
  },
  hints: d.hints.some((hint) => hint.startsWith("test report unavailable"))
    ? ["test report unavailable"]
    : [],
})

// An HTTP or parsing error can quote what Jenkins answered. This server's own
// errors hold fixed words and the caller's input; any other keeps its status.
export const namesOnlyError = (err: unknown): McpError => {
  const known = toMcpError(err)
  if (known instanceof McpError) return known
  const status = statusOf(err)
  return new McpError(
    "EXECUTION_ERROR",
    `Jenkins could not be read${status ? ` (HTTP ${status})` : ""}. ` +
      "Details are left out by this server's settings.",
    status ?? 500,
  )
}
