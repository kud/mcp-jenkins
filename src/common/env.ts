import { isAbsolute } from "node:path"
// Every request this server makes is bounded by one deadline, and this is it
// when no caller overrides it. Raised from 10 s to 30 s in issue #18's
// aftermath: a large or busy Jenkins can spend longer than 10 s just loading a
// build record from disk, which surfaces to the caller as this server timing
// out rather than as anything Jenkins said. Configurable process-wide via
// MCP_JENKINS_TIMEOUT_MS or --timeout-ms; 10000 restores the old deadline.
export const DEFAULT_TIMEOUT_MS = 30000

export interface JenkinsEnv {
  JENKINS_URL: string
  JENKINS_TIMEOUT_MS: number
  JENKINS_USER?: string
  JENKINS_API_TOKEN?: string
  JENKINS_BEARER_TOKEN?: string
  JENKINS_ANONYMOUS?: boolean
}

export interface CliArgs {
  jenkinsUrl?: string
  jenkinsTimeoutMs?: string
  jenkinsUser?: string
  jenkinsApiToken?: string
  jenkinsBearerToken?: string
  jenkinsAnonymous?: boolean
}

// Store resolved configs globally to avoid re-parsing
let cachedInstances: Map<string, JenkinsEnv> | null = null

/**
 * Get a configuration value with priority:
 * 1. CLI argument (highest priority)
 * 2. MCP_JENKINS_* environment variable
 */
const getConfigValue = (
  cliValue: string | undefined,
  mcpEnvKey: string,
): string | undefined => {
  if (cliValue !== undefined) return cliValue
  return process.env[mcpEnvKey]
}

const parseTimeoutMs = (raw: string | undefined): number => {
  if (raw === undefined || raw.trim() === "") return DEFAULT_TIMEOUT_MS
  const parsed = Number(raw)
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(
      `Invalid timeout \`${raw}\` — MCP_JENKINS_TIMEOUT_MS (or --timeout-ms) must be a positive whole number of milliseconds`,
    )
  }
  return parsed
}

const splitValues = (value: string | undefined): string[] =>
  value ? value.split(/[,|]/).map((v) => v.trim()) : []

const buildInstanceEnv = (
  url: string,
  user: string | undefined,
  apiToken: string | undefined,
  bearerToken: string | undefined,
  anonymous: boolean,
  timeoutMs: number,
): JenkinsEnv => {
  const hasBasicAuth = user && apiToken
  const hasBearerAuth = bearerToken

  if (!hasBasicAuth && !hasBearerAuth && !anonymous) {
    throw new Error(
      `Missing Jenkins authentication for URL ${url}. Provide via:\n` +
        "  Bearer Token:\n" +
        "    1. CLI: --bearer-token <token>\n" +
        "    2. Environment: MCP_JENKINS_BEARER_TOKEN=<token>\n" +
        "  OR Basic Auth:\n" +
        "    1. CLI: --user <user> --api-token <token>\n" +
        "    2. Environment: MCP_JENKINS_USER=<user> MCP_JENKINS_API_TOKEN=<token>\n" +
        "  OR Anonymous (no-auth Jenkins instance):\n" +
        "    1. CLI: --anonymous\n" +
        "    2. Environment: MCP_JENKINS_ANONYMOUS=true",
    )
  }

  return {
    JENKINS_URL: url.replace(/\/$/, ""),
    JENKINS_TIMEOUT_MS: timeoutMs,
    JENKINS_USER: user || undefined,
    JENKINS_API_TOKEN: apiToken || undefined,
    JENKINS_BEARER_TOKEN: bearerToken || undefined,
    JENKINS_ANONYMOUS: anonymous || undefined,
  }
}

/**
 * Load all named Jenkins instances from environment variables.
 *
 * Single instance:
 *   MCP_JENKINS_URL=https://jenkins.example.com
 *   MCP_JENKINS_USER=admin
 *   MCP_JENKINS_API_TOKEN=token
 *
 * Optional, applying to every instance:
 *   MCP_JENKINS_TIMEOUT_MS=30000
 *
 * Multiple instances (comma or pipe separated, positional):
 *   MCP_JENKINS_INSTANCES=pipeline,scheduler
 *   MCP_JENKINS_URL=https://pipeline.example.com,https://scheduler.example.com
 *   MCP_JENKINS_USER=admin,admin
 *   MCP_JENKINS_API_TOKEN=token1,token2
 *
 * The first instance is always the default (used when no instance param is provided).
 */
export const loadAllJenkinsInstances = (
  cliArgs?: CliArgs,
): Map<string, JenkinsEnv> => {
  if (cachedInstances && !cliArgs) return cachedInstances

  const rawUrl = getConfigValue(cliArgs?.jenkinsUrl, "MCP_JENKINS_URL")
  const rawUser = getConfigValue(cliArgs?.jenkinsUser, "MCP_JENKINS_USER")
  const rawApiToken = getConfigValue(
    cliArgs?.jenkinsApiToken,
    "MCP_JENKINS_API_TOKEN",
  )
  const rawBearerToken = getConfigValue(
    cliArgs?.jenkinsBearerToken,
    "MCP_JENKINS_BEARER_TOKEN",
  )
  const rawAnonymous = getConfigValue(
    cliArgs?.jenkinsAnonymous !== undefined
      ? String(cliArgs.jenkinsAnonymous)
      : undefined,
    "MCP_JENKINS_ANONYMOUS",
  )
  const rawTimeoutMs = getConfigValue(
    cliArgs?.jenkinsTimeoutMs,
    "MCP_JENKINS_TIMEOUT_MS",
  )
  const rawInstances = process.env["MCP_JENKINS_INSTANCES"]

  if (!rawUrl) {
    throw new Error(
      "Missing MCP_JENKINS_URL. Provide via:\n" +
        "  1. CLI: --url <url>\n" +
        "  2. Environment: MCP_JENKINS_URL=<url>",
    )
  }

  const urls = splitValues(rawUrl)
  const users = splitValues(rawUser)
  const apiTokens = splitValues(rawApiToken)
  const bearerTokens = splitValues(rawBearerToken)
  const anonymousFlags = splitValues(rawAnonymous)
  const instanceNames = rawInstances
    ? splitValues(rawInstances)
    : urls.map((url) => new URL(url).hostname.split(".")[0])

  if (urls.length !== instanceNames.length) {
    throw new Error(
      `MCP_JENKINS_INSTANCES has ${instanceNames.length} names but MCP_JENKINS_URL has ${urls.length} values — counts must match`,
    )
  }

  // One deadline for every instance. A per-instance split would follow the
  // positional pattern above, but nobody has asked for two Jenkins that need
  // different budgets, and a single value is one thing to explain.
  const timeoutMs = parseTimeoutMs(rawTimeoutMs)

  const instances = new Map<string, JenkinsEnv>()

  for (let i = 0; i < urls.length; i++) {
    const name = instanceNames[i]
    const url = urls[i]
    const user = users[i] ?? users[0]
    const apiToken = apiTokens[i] ?? apiTokens[0]
    const bearerToken = bearerTokens[i] ?? bearerTokens[0]
    const anonymous =
      ((anonymousFlags[i] ?? anonymousFlags[0]) || "false").toLowerCase() ===
      "true"
    instances.set(
      name,
      buildInstanceEnv(url, user, apiToken, bearerToken, anonymous, timeoutMs),
    )
  }

  if (cliArgs) cachedInstances = instances
  return instances
}

/** Returns the single (first) Jenkins instance — backwards-compatible helper. */
export const loadJenkinsEnv = (cliArgs?: CliArgs): JenkinsEnv => {
  const instances = loadAllJenkinsInstances(cliArgs)
  return instances.values().next().value as JenkinsEnv
}

/** Returns instance names available at startup (for tool schema description). */
export const getInstanceNames = (): string[] => {
  if (!cachedInstances) return []
  return Array.from(cachedInstances.keys())
}

export type DiagnosisDetail = "full" | "names"

/**
 * How much jenkins_diagnose_build returns. Set here and not by a tool
 * argument, so that a caller cannot lift it:
 *   MCP_JENKINS_DIAGNOSIS_DETAIL=names
 */
export const loadDiagnosisDetail = (): DiagnosisDetail => {
  const raw = process.env["MCP_JENKINS_DIAGNOSIS_DETAIL"]?.trim()
  if (!raw) return "full"
  if (raw !== "full" && raw !== "names")
    throw new Error(
      `Invalid MCP_JENKINS_DIAGNOSIS_DETAIL \`${raw}\` — it must be \`full\` or \`names\``,
    )
  return raw
}

/**
 * The one folder jenkins_download_artifact may write to. Off when unset:
 *   MCP_JENKINS_DOWNLOAD_DIR=/home/ada/jenkins-artifacts
 */
export const loadDownloadDir = (): string | null => {
  const raw = process.env["MCP_JENKINS_DOWNLOAD_DIR"]?.trim()
  if (!raw) return null
  if (!isAbsolute(raw))
    throw new Error(
      `Invalid MCP_JENKINS_DOWNLOAD_DIR \`${raw}\` — it must be an absolute path`,
    )
  return raw
}

export interface ToolFilter {
  allowlist: string[] | null
  blocklist: string[]
}

/**
 * Load tool allow/block lists from environment variables.
 *
 * Allowlist (only these tools are exposed):
 *   MCP_JENKINS_ALLOW_TOOLS=jenkins_list_jobs,jenkins_get_job_status
 *
 * Blocklist (all tools except these):
 *   MCP_JENKINS_BLOCK_TOOLS=jenkins_delete_job,jenkins_trigger_build
 *
 * If both are set, allowlist takes precedence and blocklist is ignored.
 */
export const loadToolFilter = (): ToolFilter => {
  const rawAllow = process.env["MCP_JENKINS_ALLOW_TOOLS"]
  const rawBlock = process.env["MCP_JENKINS_BLOCK_TOOLS"]

  return {
    allowlist: rawAllow ? splitValues(rawAllow) : null,
    blocklist: rawBlock ? splitValues(rawBlock) : [],
  }
}
