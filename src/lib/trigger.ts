import { JenkinsClient } from "@kud/jenkins"
import { Errors } from "../common/index.js"
import { statusOf } from "./errors.js"
import { fetchParameterDefinitions } from "./jobs.js"

// A form POST to a job endpoint, which the core does not expose: it only ships
// triggerBuild (/build, no body) and triggerBuildWithParameters
// (/buildWithParameters, plain fields only).
interface FormPoster {
  _post: (
    path: string,
    opts: { contentType?: string; body?: string },
  ) => Promise<Response>
}

// The build page does not post one field per parameter. It serialises the
// whole parameter block into a single `json` field and posts it to /build,
// which ParametersDefinitionProperty._doBuild parses. /buildWithParameters
// never reads `json` at all -- it calls ParameterDefinition.createValue(req)
// for each definition, so a checkbox style parameter carrying a list has no
// field to arrive in, and it and a branch selector alike fall back to the
// job's defaults without an error: the build queues happily on what it was
// never told. Same endpoint and payload as the page is the only shape that
// carries every parameter type.
const postBuildForm = async (
  client: JenkinsClient,
  jobName: string,
  body: string,
): Promise<{ location: string | null }> => {
  const post = (client as unknown as Partial<FormPoster>)._post
  if (typeof post !== "function")
    throw Errors.unexpected(
      "The Jenkins client no longer exposes the form POST trigger_build needs",
    )
  const path = await client.resolveJobPath(jobName)
  const res = await post.call(client, `${path}/build`, {
    contentType: "application/x-www-form-urlencoded",
    body,
  })
  return { location: res.headers.get("location") }
}

export const triggerBuild = async (
  client: JenkinsClient,
  jobName: string,
  params?: Record<string, any>,
  options?: { useDefaults?: boolean },
): Promise<{ jobName: string; queueUrl: string | null }> => {
  const passed = params ?? {}
  const passedKeys = Object.keys(passed)

  // /build answers 400 on a job that has parameter definitions, and deploy
  // style parameters that default to true must never be triggered from
  // Jenkins' own silent defaults. Read the definitions first: they choose the
  // endpoint and validate the params, so a bad trigger never leaves the
  // server. A 404 on the lookup itself means the job is missing.
  const defs = (await fetchParameterDefinitions(client, jobName)).map((d) => ({
    name: d.name ?? "",
    type: d.type ?? d._class ?? "",
    defaultValue: d.defaultParameterValue?.value,
  }))
  const isParameterized = defs.length > 0
  const defNameSet = new Set(defs.map((d) => d.name))

  const unknown = passedKeys.filter((k) => !defNameSet.has(k))
  if (unknown.length > 0) {
    const valid = isParameterized
      ? ` Valid parameters: ${defs.map((d) => d.name).join(", ")}.`
      : " This job takes no parameters."
    throw Errors.invalidInput(
      `Unknown parameters for job ${jobName}: ${unknown.join(", ")}.${valid}`,
    )
  }

  // A missing parameter left to Jenkins silently picks up the job's own
  // default, which for deploy flags defaults to true. Refuse unless the
  // caller explicitly opted into the defaults.
  const useDefaults = options?.useDefaults === true
  const missing = defs.filter((d) => !(d.name in passed))
  if (missing.length > 0 && !useDefaults) {
    const defaultLabel = (v: any) =>
      v === undefined ? "none" : typeof v === "string" ? v : JSON.stringify(v)
    throw Errors.parametersRequired(
      `Job ${jobName} has parameters that were not passed: ` +
        missing
          .map(
            (d) =>
              `${d.name} (${d.type}, default ${defaultLabel(d.defaultValue)})`,
          )
          .join(", ") +
        ". Pass them in params, or set useDefaults: true to let Jenkins fill them.",
    )
  }

  let res: { location: string | null }
  try {
    // Every parameter travels inside one `json` field as
    // {"parameter":[{"name":…,"value":…}]}: a list stays a list, which is
    // what a checkbox style parameter needs.
    const jsonPayload = {
      parameter: Object.entries(passed).map(([name, value]) => ({
        name,
        value: Array.isArray(value) ? value.map((item) => String(item)) : value,
      })),
    }
    res = isParameterized
      ? await postBuildForm(
          client,
          jobName,
          new URLSearchParams({ json: JSON.stringify(jsonPayload) }).toString(),
        )
      : await client.triggerBuild(jobName)
  } catch (err) {
    const status = statusOf(err)
    if (status === 404) throw Errors.jobNotFound(jobName)
    if (status === 401) throw err
    throw Errors.unexpected(
      `Trigger build failed: ${status ? `HTTP ${status}` : (err as Error).message}`,
    )
  }
  // A real queueing trigger answers 201 with the queue item's Location. An
  // authentication redirect lands on a 200 page with none, which must not
  // read as a queued build.
  if (!res.location)
    throw Errors.unexpected(
      `Trigger build for ${jobName} returned no queue Location header`,
    )
  return { jobName, queueUrl: res.location }
}
