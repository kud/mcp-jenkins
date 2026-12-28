# Changelog

All notable changes to this project are documented here.

---

## [4.2.0] — 2026-12-28

### ✨ Features

- **You can save an artifact to disk.** `jenkins_download_artifact` writes it to the folder named in `MCP_JENKINS_DOWNLOAD_DIR`, so a large or binary file no longer has to come back as base64. The tool is off until you set that folder, writes nowhere else, and never overwrites a file. Thanks to Martin Blom ([#dd4564d](https://github.com/kud/mcp-jenkins/commit/dd4564d1bd1ff62091e4a20c9605ae1fc4141b38)).

### 🐛 Bug Fixes

- **Ticked boxes reach Jenkins.** `jenkins_trigger_build` sent the values of an Extended Choice checkbox or multi-select as one joined value, which Jenkins dropped without an error. Each value is now sent on its own. Thanks to phk422 ([#5ec9233](https://github.com/kud/mcp-jenkins/commit/5ec923346d9dd2840ae20913806dd5d8c8692d4d)).

---

## [4.1.0] — 2026-12-17

### ⚠️ Changed output

- **`jenkins_diagnose_build` words its `summary` differently.** It now reads like `jenkins why` in jenkins-cli: `failed   Test, in npm test` instead of `stage Test  FAILED`, and `Tests · 2 of 3 failed` instead of `junit 2 failed of 3`. Check anything that searches this text. The fields returned are the same ([#953dcf2](https://github.com/kud/mcp-jenkins/commit/953dcf2785ee419cf90f9a4fa53c04e0c6d59569)).

### ✨ Features

- **You can leave log text out of a diagnosis.** With `MCP_JENKINS_DIAGNOSIS_DETAIL=names`, `jenkins_diagnose_build` returns names, counts, line numbers and common error types, without log text or error messages. It is off by default. It covers that tool only, and names can still hold data: [what it does not cover](https://github.com/kud/mcp-jenkins/blob/main/docs/configuration.mdx#-diagnosis-detail) ([#2406472](https://github.com/kud/mcp-jenkins/commit/2406472693bde1d606ae7e31a30acd4dd6e232a8)).

### 🐛 Bug Fixes

- `jenkins_diagnose_build` finds errors that carry their own name, such as `AssertionError:` and `TypeError:`. Such a step often had no error line before ([#017f5ec](https://github.com/kud/mcp-jenkins/commit/017f5ecd71ed64a624cd526b62a6de35075ea4c8)).
- A test report that can't be read no longer fails the whole diagnosis ([#017f5ec](https://github.com/kud/mcp-jenkins/commit/017f5ecd71ed64a624cd526b62a6de35075ea4c8)).
- A web page in place of a Jenkins answer, from a proxy for example, is now an error instead of an empty answer ([#017f5ec](https://github.com/kud/mcp-jenkins/commit/017f5ecd71ed64a624cd526b62a6de35075ea4c8)).
- An aborted or running build no longer reads as a failure with nothing found ([#953dcf2](https://github.com/kud/mcp-jenkins/commit/953dcf2785ee419cf90f9a4fa53c04e0c6d59569)).

---

## [4.0.1] — 2026-12-16

### 🐛 Bug Fixes

- **A stop or delete no longer claims success when you are signed out.** Jenkins answers with its login page and does nothing; the tools reported `stopped` or `deleted` all the same. They now fail with `AUTH_FAILED` ([#ea73692](https://github.com/kud/mcp-jenkins/commit/ea73692c075180c6ae70d052ce1c568fc9dc0df0)).
- A stop, delete or trigger that times out now says that Jenkins may still have acted on it, so check before sending it again ([#ea73692](https://github.com/kud/mcp-jenkins/commit/ea73692c075180c6ae70d052ce1c568fc9dc0df0)).

### 🔒 Security

- **Tool arguments are checked before anything is sent.** A crafted build number such as `7/../../../other/doDelete?x=` could reach another job's URL; it is now refused, as are unsafe job names, artifact paths and queue ids ([#bed9200](https://github.com/kud/mcp-jenkins/commit/bed920092bad07c859f6af952d0e2c106a60e4a6)).
- `MCP_JENKINS_ALLOW_TOOLS` and `MCP_JENKINS_BLOCK_TOOLS` now stop a hidden tool from being called, not only from being listed ([#bed9200](https://github.com/kud/mcp-jenkins/commit/bed920092bad07c859f6af952d0e2c106a60e4a6)).

<details>
<summary>🔧 Internal changes (6 commits)</summary>

- Moved `@kud/jenkins` to 2.9.0 as an exact version, and made the test server answer replays like Jenkins ([#d149005](https://github.com/kud/mcp-jenkins/commit/d14900520ebf902a670086ef258a939f198b60d1), [#1fd3b44](https://github.com/kud/mcp-jenkins/commit/1fd3b444a1e01e0e2ec97acab6d9d74a1f6ffdc4)).
- Refreshed the icon, homepage and assets, and added a shared leak check ([#d9180b2](https://github.com/kud/mcp-jenkins/commit/d9180b2ecd7f04aede722912b2fe7f87ba5c2bb5), [#e16a53d](https://github.com/kud/mcp-jenkins/commit/e16a53dda31bb1d995e73c6d3dda3cd1f6352428), [#0b996af](https://github.com/kud/mcp-jenkins/commit/0b996af9ce256716cfdb73f150d447fb653c7e6f), [#8345f6d](https://github.com/kud/mcp-jenkins/commit/8345f6d686d26906f73842beaee3f4627677c76e)).

</details>

---

## [4.0.0] — 2026-11-10

### 💥 Breaking Changes

- Node.js 22 or later is now required (it was 20). Upgrade Node before updating ([#634a821](https://github.com/kud/mcp-jenkins/commit/634a821810a95b517c127bb50cc669e7cdc1bc68)).
- The in-repo `JenkinsClient` (`dist/lib/jenkins-client.js`) is gone, replaced by the shared `@kud/jenkins` client. Anything that deep-imported it must use `@kud/jenkins` instead; the MCP tools themselves are unchanged ([#634a821](https://github.com/kud/mcp-jenkins/commit/634a821810a95b517c127bb50cc669e7cdc1bc68)).

### ✨ Features

- New `jenkins_diagnose_build` tool explains a failed build in one call: failing stages, error lines from their logs, report links and failed JUnit tests. The server now offers 39 tools ([#af22d46](https://github.com/kud/mcp-jenkins/commit/af22d4672bddb5b17753ef6b4afe934538f73ef1)).

### 🐛 Bug Fixes

- Multibranch branches with a slash in the name (`repo/feature/x`) now work across every tool instead of returning 404 ([#634a821](https://github.com/kud/mcp-jenkins/commit/634a821810a95b517c127bb50cc669e7cdc1bc68)).
- `jenkins_list_nodes` now reports the real number of busy executors rather than a figure inferred from an unrelated memory monitor ([#634a821](https://github.com/kud/mcp-jenkins/commit/634a821810a95b517c127bb50cc669e7cdc1bc68)).

<details>
<summary>🔧 Internal changes (3 commits)</summary>

- Requests now go through `@kud/jenkins` (^2.7.0), with the bearer token passed as a client option and anonymous clients sending no `Authorization` header ([#bc990ab](https://github.com/kud/mcp-jenkins/commit/bc990ab21d92c137fa141107499e23f021cdc6da)).
- Contract tests now pin every tool's output and errors against an in-memory fake Jenkins ([#fb648f8](https://github.com/kud/mcp-jenkins/commit/fb648f81a436b5b20cfdadbec2574959a37a9fe7)).
- Refreshed the application icon ([#0a28f6e](https://github.com/kud/mcp-jenkins/commit/0a28f6eaae0bd54c4bfd162bc63e96e2bed8e783)).

</details>

---

## [3.0.1] — 2026-10-28

### 🐛 Bug Fixes

- Every Jenkins `tree=` query is now URL-encoded, so instances or reverse proxies that reject raw square brackets no longer answer job listing, job search, view listing and build lookups with HTTP 400. Thanks to @aceHubert (#21) ([#61bd5e9](https://github.com/kud/mcp-jenkins/commit/61bd5e9)).

---

## [3.0.0] — 2026-10-27

### 💥 Breaking Changes

- `jenkins_get_console_log` no longer returns `fullLog`. By default it now returns the last 500 lines, capped at 200 KB, as `text` with `truncated`, `totalBytes`, `returnedBytes` and `startByte`. To read a whole log, pass `start: 0` and keep paging with the returned `nextStart` until `moreData` is false ([#a312eb4](https://github.com/kud/mcp-jenkins/commit/a312eb4)).

### ✨ Features

- `jenkins_get_console_log` can page through a log with `start`, size each page with `maxBytes` (default 200 KB, up to 1 MB), and search with `pattern` (regex or plain substring) to get back only the matching lines ([#a312eb4](https://github.com/kud/mcp-jenkins/commit/a312eb4)).
- `jenkins_trigger_build` now refuses a parameterised job when parameters are missing, with a `PARAMETERS_REQUIRED` error, instead of starting a build that sits waiting for input. Pass `useDefaults` to accept the job's defaults ([#a312eb4](https://github.com/kud/mcp-jenkins/commit/a312eb4)).
- Every tool result is capped at 1 MB, so an oversized response can no longer disconnect your MCP client ([#a312eb4](https://github.com/kud/mcp-jenkins/commit/a312eb4)).
- The default request timeout rises from 10 s to 30 s. `MCP_JENKINS_TIMEOUT_MS` and `--timeout-ms` still override it ([#a312eb4](https://github.com/kud/mcp-jenkins/commit/a312eb4)).

### 🐛 Bug Fixes

- Trigger and replay now fail when Jenkins returns no queue location, so a login redirect is no longer reported as a queued build ([#6ed73bc](https://github.com/kud/mcp-jenkins/commit/6ed73bc), [#a312eb4](https://github.com/kud/mcp-jenkins/commit/a312eb4)).
- Stopping or deleting a build now reports Jenkins' HTTP errors instead of claiming success ([#6ed73bc](https://github.com/kud/mcp-jenkins/commit/6ed73bc)).
- A missing build is reported as `BUILD_NOT_FOUND` (or `NO_BUILDS` for a job that has none) rather than as a missing job ([#6ed73bc](https://github.com/kud/mcp-jenkins/commit/6ed73bc), [#a312eb4](https://github.com/kud/mcp-jenkins/commit/a312eb4)).
- Triggering a build retries once when Jenkins rejects a stale session with a 403, rather than failing outright ([#967975c](https://github.com/kud/mcp-jenkins/commit/967975c)).

---

## [2.3.0] — 2026-09-10

### ✨ Features

- The request deadline is now configurable via the `MCP_JENKINS_TIMEOUT_MS` env var or `--timeout-ms` CLI flag, applying to every configured Jenkins instance (it isn't split per-instance the way credentials are). Default stays 10,000ms, so existing installs see no change. A non-positive or non-integer value is rejected at startup with a clear error instead of silently falling back. The deadline now reaches every request through a single `JenkinsClient.req()` helper — including the crumb fetch and `jenkins_get_version`, which previously had no timeout at all and could hang indefinitely ([#873594f](https://github.com/kud/mcp-jenkins/commit/873594f)).

### 🐛 Bug Fixes

- Fixed `MCP error -32603: Jenkins request timed out` on `jenkins_list_artifacts`, `jenkins_get_build_status`, `jenkins_get_recent_builds`, and `jenkins_get_job_status`, reported in [#18](https://github.com/kud/mcp-jenkins/issues/18) against Jenkins 2.462.2. The report suspected a version incompatibility, but nothing in the server branches on Jenkins version — the error had one source, the server's own hardcoded 10-second deadline, which the new `MCP_JENKINS_TIMEOUT_MS`/`--timeout-ms` setting above now removes as a hard limit. (With no 2.462.2 instance to test against, the version-specific detail in the report was never independently reproduced; the diagnosis comes from the code, and the fix removes the ceiling that made the failure inevitable on any sufficiently slow or busy instance, regardless of version.) ([#873594f](https://github.com/kud/mcp-jenkins/commit/873594f))
- `jenkins_get_recent_builds` now asks Jenkins to slice the build list server-side with a `tree` filter and range suffix, instead of fetching every build a job has ever run (`?depth=1`) and discarding all but the requested `limit` client-side. `jenkins_get_build_status` and `jenkins_get_job_status` now request only the six fields their normalisers actually read rather than the full build record — no change to either tool's output shape. (`jenkins_list_artifacts` already used a `tree` filter; the configurable deadline above is its fix.) ([#873594f](https://github.com/kud/mcp-jenkins/commit/873594f))

### 📝 Documentation

- Documented the new timeout configuration in the README, `configuration.mdx`, and `troubleshooting.mdx` ([#873594f](https://github.com/kud/mcp-jenkins/commit/873594f))

<details>
<summary>🔧 Internal changes (1 commit)</summary>

- `JenkinsClient.getRecentBuilds()` now validates `limit` itself rather than relying on the tool's JSON schema, since `JenkinsClient` is a public API in its own right ([#873594f](https://github.com/kud/mcp-jenkins/commit/873594f))

</details>

---

## [2.2.0] — 2026-08-11

### ✨ Features

- Nested Jenkins folder support — `jenkins_list_jobs` and `jenkins_search_jobs` can now recurse into sub-folders. Originally proposed by @farhanali67 in [#15](https://github.com/kud/mcp-jenkins/pull/15), landed via [#16](https://github.com/kud/mcp-jenkins/pull/16) ([#64d2007](https://github.com/kud/mcp-jenkins/commit/64d2007), [#f7e63a4](https://github.com/kud/mcp-jenkins/commit/f7e63a4)). Recursion is opt-in via `recursive: true` and defaults to `false` — traversal costs one sequential HTTP request per folder, so a blanket default could take minutes on a large instance; released `main` never recursed, so no existing caller's behaviour changes. Multibranch projects are detected but deliberately not descended into, since one child job per branch would make traversal cost scale with branch count.
- MCP tool annotations — all 38 tools now advertise `readOnlyHint`, `destructiveHint`, and `idempotentHint` ([#e41ee66](https://github.com/kud/mcp-jenkins/commit/e41ee66)), so clients like Claude can skip confirmation prompts on read-only calls while still gating anything that writes or destroys state.

### 🐛 Bug Fixes

- Malformed job names now return `Errors.invalidInput` (HTTP 400) instead of an opaque 500, so bad input is distinguishable from a server fault ([#f7e63a4](https://github.com/kud/mcp-jenkins/commit/f7e63a4)).

### 📝 Documentation

- Docs moved off GitHub Pages to [kud.io/projects](https://kud.io/projects) — README slimmed to a front-page hero, reference docs split into multi-page kud-site format, and the old Pages site/workflow removed ([#3ff03e5](https://github.com/kud/mcp-jenkins/commit/3ff03e5), [#34fa926](https://github.com/kud/mcp-jenkins/commit/34fa926), [#cb01c8d](https://github.com/kud/mcp-jenkins/commit/cb01c8d), [#2a49811](https://github.com/kud/mcp-jenkins/commit/2a49811), [#6c08078](https://github.com/kud/mcp-jenkins/commit/6c08078), [#67f2ccd](https://github.com/kud/mcp-jenkins/commit/67f2ccd)).

<details>
<summary>🔧 Internal changes (5 commits)</summary>

- refactor(tools): extract tool manifest for testability, add annotation tests + CI ([#60d1ef8](https://github.com/kud/mcp-jenkins/commit/60d1ef8))
- fix(release): fix npm OIDC workflow pattern ([#c441b6e](https://github.com/kud/mcp-jenkins/commit/c441b6e))
- docs(claude): add distribution and API surface conventions ([#8b4090c](https://github.com/kud/mcp-jenkins/commit/8b4090c))
- chore: remove obsolete GitHub Pages workflow ([#54daad1](https://github.com/kud/mcp-jenkins/commit/54daad1))
- chore: remove old GitHub Pages site ([#ef2cb23](https://github.com/kud/mcp-jenkins/commit/ef2cb23))

</details>

---

## [2.0.0] — 2026-04-18

### ✨ Features

- Add `jenkins_get_job_parameters` tool to query job parameter definitions ([#5aaad99](https://github.com/kud/mcp-jenkins/commit/5aaad99))

### 🐛 Bug Fixes

- Use `console.error` to prevent stdout pollution in MCP transport ([#d1c04d5](https://github.com/kud/mcp-jenkins/commit/d1c04d5))

### 📝 Documentation

- Add initial documentation site with GitHub Pages deployment ([#e3f80e9](https://github.com/kud/mcp-jenkins/commit/e3f80e9))
- Promote env vars as recommended config approach ([#8bb6a10](https://github.com/kud/mcp-jenkins/commit/8bb6a10))
- Update and simplify hero command ([#c64d54f](https://github.com/kud/mcp-jenkins/commit/c64d54f), [#d9b7adb](https://github.com/kud/mcp-jenkins/commit/d9b7adb))

### 📦 Other

- Rename `MCP_JENKINS_TOOLS` to `MCP_JENKINS_ALLOW_TOOLS` ⚠️ breaking ([#03ec72f](https://github.com/kud/mcp-jenkins/commit/03ec72f))

<details>
<summary>🔧 Internal changes (2 commits)</summary>

- test(logger): add 6 unit tests with stderr regression guard ([#e2cdd48](https://github.com/kud/mcp-jenkins/commit/e2cdd48))
- fix(build): add node types to tsconfig and upgrade dependencies ([#4017180](https://github.com/kud/mcp-jenkins/commit/4017180))

</details>
