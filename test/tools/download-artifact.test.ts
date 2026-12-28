import {
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises"
import * as fsPromises from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { loadDownloadDir } from "../../src/common/index.js"
import { rawTools } from "../../src/tool-manifest.js"
import { toolHandlers } from "../../src/tool-handlers.js"

vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof fsPromises>()
  return { ...real, open: vi.fn(real.open) }
})

const artifact = Buffer.alloc(1024 * 1024 + 1, 0x5a)
const input = { jobName: "app", buildNumber: 1, relativePath: "dist/app.apk" }

describe("jenkins_download_artifact", () => {
  let directory: string
  let client: { downloadArtifact: ReturnType<typeof vi.fn> }
  const download = (extra: Record<string, unknown> = {}) =>
    toolHandlers.jenkins_download_artifact(client as never, {
      ...input,
      ...extra,
    })

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "mcp-jenkins-test-"))
    vi.stubEnv("MCP_JENKINS_DOWNLOAD_DIR", directory)
    client = { downloadArtifact: vi.fn(async () => artifact) }
  })
  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(directory, { recursive: true, force: true })
  })

  it("saves a large artifact under its own name, without its content in the answer", async () => {
    const savedTo = join(directory, "app.apk")
    expect(await download()).toEqual({
      fileName: "app.apk",
      relativePath: input.relativePath,
      savedTo,
      size: artifact.length,
    })
    expect(await readFile(savedTo)).toEqual(artifact)
    if (process.platform !== "win32")
      expect((await stat(savedTo)).mode & 0o777).toBe(0o600)
  })

  it("is off until a folder is set, before any request", async () => {
    vi.stubEnv("MCP_JENKINS_DOWNLOAD_DIR", "")
    await expect(download()).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: expect.stringContaining("Set MCP_JENKINS_DOWNLOAD_DIR"),
    })
    vi.stubEnv("MCP_JENKINS_DOWNLOAD_DIR", join(directory, "missing"))
    await expect(download()).rejects.toThrow("is not an existing folder")
    expect(client.downloadArtifact).not.toHaveBeenCalled()
  })

  it("refuses a relative folder", () => {
    vi.stubEnv("MCP_JENKINS_DOWNLOAD_DIR", "artifacts")
    expect(() => loadDownloadDir()).toThrow("it must be an absolute path")
  })

  it.each([
    "../app.apk",
    "/tmp/app.apk",
    "a\\b",
    "C:app",
    "..",
    ".",
    " ",
    "a\nb",
  ])("refuses %j as a file name, before any request", async (fileName) => {
    await expect(download({ fileName })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    })
    expect(client.downloadArtifact).not.toHaveBeenCalled()
  })

  it("overwrites neither a file nor what a link points to", async () => {
    const existing = join(directory, "app.apk")
    await writeFile(existing, "original")
    await symlink(existing, join(directory, "link"))
    await symlink(join(directory, "nowhere"), join(directory, "dangling"))
    for (const fileName of [undefined, "link", "dangling"])
      await expect(download({ fileName })).rejects.toThrow("already exists")
    expect(await readFile(existing, "utf8")).toBe("original")
    expect((await readdir(directory)).sort()).toEqual([
      "app.apk",
      "dangling",
      "link",
    ])
    expect(await download({ fileName: "app-2.apk" })).toMatchObject({
      fileName: "app-2.apk",
    })
  })

  it("leaves no file behind when the download or the write fails", async () => {
    client.downloadArtifact.mockRejectedValueOnce(new Error("download failed"))
    await expect(download()).rejects.toThrow("download failed")

    const real = vi.mocked(fsPromises.open).getMockImplementation()!
    vi.mocked(fsPromises.open).mockImplementationOnce(async (...args) => {
      const file = await real(...args)
      file.writeFile = async () => {
        await file.write("partial")
        throw Object.assign(new Error("disk full"), { code: "ENOSPC" })
      }
      return file
    })
    await expect(download()).rejects.toMatchObject({
      code: "UNEXPECTED",
      message: expect.stringContaining("ENOSPC"),
    })
    expect(await readdir(directory)).toEqual([])
  })

  it("is listed as a write", () => {
    const tool = rawTools.find((t) => t.name === "jenkins_download_artifact")
    expect(tool?.annotations?.readOnlyHint).toBe(false)
  })
})
