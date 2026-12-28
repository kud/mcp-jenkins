import { open, stat, unlink } from "node:fs/promises"
import { join } from "node:path"
import { JenkinsClient } from "../lib/client.js"
import { Errors, loadDownloadDir } from "../common/index.js"
import { checkFileName } from "../tool-input.js"
import { fetchArtifact, type GetArtifactInput } from "./get-artifact.js"

export interface DownloadArtifactInput extends GetArtifactInput {
  fileName?: string
}

const codeOf = (err: unknown) => (err as NodeJS.ErrnoException).code

// Saves an artifact without passing its content through the conversation. The
// folder is a server setting and the name a single file name, so a caller
// can't choose where on the machine it writes.
export const downloadArtifact = async (
  client: JenkinsClient,
  input: DownloadArtifactInput,
) => {
  const directory = loadDownloadDir()
  if (!directory)
    throw Errors.invalidInput(
      "Saving artifacts is off. Set MCP_JENKINS_DOWNLOAD_DIR to the absolute path of an existing folder, then restart the server.",
    )
  const folder = await stat(directory).catch(() => null)
  if (!folder?.isDirectory())
    throw Errors.invalidInput(
      `MCP_JENKINS_DOWNLOAD_DIR is not an existing folder: ${directory}`,
    )
  if (input.fileName !== undefined) checkFileName(input.fileName)

  const { relativePath, content } = await fetchArtifact(client, input)
  const fileName = checkFileName(
    input.fileName ?? relativePath.split("/").pop(),
  )
  const savedTo = join(directory, fileName)

  // "wx" creates the file or fails: it never overwrites one, nor follows a link.
  const file = await open(savedTo, "wx", 0o600).catch((err) => {
    throw codeOf(err) === "EEXIST"
      ? Errors.invalidInput(`${savedTo} already exists. Pass another fileName.`)
      : Errors.unexpected(`Could not create ${savedTo}: ${codeOf(err)}`)
  })
  try {
    await file.writeFile(content)
    await file.close()
  } catch (err) {
    await file.close().catch(() => {})
    await unlink(savedTo).catch(() => {})
    throw Errors.unexpected(`Could not write ${savedTo}: ${codeOf(err)}`)
  }

  return { fileName, relativePath, savedTo, size: content.length }
}
