import type { DiagnoseBuildResult } from "@kud/jenkins"
import { JenkinsClient } from "../lib/client.js"
import { Errors, loadDiagnosisDetail } from "../common/index.js"
import { isNotFound } from "../lib/errors.js"
import { buildNotFoundError, getLastBuild } from "../lib/builds.js"
import { formatDiagnosis, parseBuildUrl } from "../lib/diagnosis.js"
import { LEFT_OUT, namesOnly, namesOnlyError } from "../lib/diagnosis-names.js"

export interface DiagnoseBuildInput {
  jobName?: string
  buildNumber?: number
  url?: string
  lines?: number
  tail?: boolean
}

const readDiagnosis = async (
  client: JenkinsClient,
  input: DiagnoseBuildInput,
) => {
  const fromUrl = input.url ? parseBuildUrl(input.url, client.baseUrl) : null
  const jobName = fromUrl?.jobName ?? input.jobName
  if (!jobName) throw Errors.invalidInput("Pass jobName, or the build's url")
  if (
    input.lines !== undefined &&
    (!Number.isInteger(input.lines) || input.lines <= 0)
  )
    throw Errors.invalidInput("lines must be a positive whole number")

  // The latest build is looked up here, by number, rather than left to the
  // core: its own fallback reads the job at depth=1, which expands every build
  // the job has ever run (issue #18).
  const build =
    fromUrl?.build ??
    input.buildNumber ??
    Number((await getLastBuild(client, jobName)).id)

  try {
    return await client.diagnoseBuild(jobName, build, {
      lines: input.lines ?? 80,
    })
  } catch (err) {
    if (isNotFound(err) && typeof build === "number")
      throw await buildNotFoundError(client, jobName, build)
    if (isNotFound(err)) throw Errors.jobNotFound(jobName)
    throw err
  }
}

const answer = (d: DiagnoseBuildResult, summary: string) => ({
  job: d.job,
  build: d.build,
  result: d.result,
  url: d.url,
  summary,
})

export const diagnoseBuild = async (
  client: JenkinsClient,
  input: DiagnoseBuildInput,
) => {
  if (loadDiagnosisDetail() === "full") {
    const d = await readDiagnosis(client, input)
    return answer(d, formatDiagnosis(d, { tail: input.tail === true }))
  }
  try {
    const d = namesOnly(await readDiagnosis(client, input))
    return answer(d, `${formatDiagnosis(d)}\n\n${LEFT_OUT}`)
  } catch (err) {
    throw namesOnlyError(err)
  }
}
