export class McpError extends Error {
  code: string
  status?: number
  constructor(code: string, message: string, status?: number) {
    super(message)
    this.code = code
    this.status = status
  }
}

export const Errors = {
  authFailed: () =>
    new McpError(
      "AUTH_FAILED",
      "Authentication failed. Check credentials.",
      401,
    ),
  jobNotFound: (job: string) =>
    new McpError("JOB_NOT_FOUND", `Job not found: ${job}`, 404),
  buildNotFound: (job: string, build: number) =>
    new McpError(
      "BUILD_NOT_FOUND",
      `Build ${build} not found for job ${job}`,
      404,
    ),
  timeout: (mayHaveActed = false) =>
    new McpError(
      "TIMEOUT",
      mayHaveActed
        ? "Jenkins request timed out. Jenkins may still have acted on it: check before sending it again."
        : "Jenkins request timed out.",
      504,
    ),
  artifactNotFound: (path: string) =>
    new McpError("ARTIFACT_NOT_FOUND", `Artifact not found: ${path}`, 404),
  invalidInput: (message: string) =>
    new McpError("INVALID_INPUT", message, 400),
  parametersRequired: (message: string) =>
    new McpError("PARAMETERS_REQUIRED", message, 400),
  noBuilds: (job: string) =>
    new McpError("NO_BUILDS", `Job ${job} has no builds yet`, 404),
  unexpected: (message: string) => new McpError("UNEXPECTED", message, 500),
}

export const errorResponse = (err: unknown) => {
  if (err instanceof McpError) return { error: err.message, code: err.code }
  return { error: "Unexpected error", code: "UNEXPECTED" }
}
