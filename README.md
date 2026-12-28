<div align="center">

<img src="https://raw.githubusercontent.com/kud/mcp-jenkins/HEAD/assets/icon.png" alt="" width="96" height="96" />

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=node.js&logoColor=white)
![npm](https://img.shields.io/npm/v/@kud/mcp-jenkins?style=flat-square&color=CB3837)
![MIT](https://img.shields.io/badge/licence-MIT-22C55E?style=flat-square)

**Ask why your Jenkins build failed, and get the answer in one screen.**

An MCP server for Claude, Cursor, VS Code and any other MCP client.

<a href="https://kud.io/projects/mcp-jenkins">Website</a> · <a href="https://kud.io/projects/mcp-jenkins/docs">Documentation</a>

</div>

## Why did my build fail?

> **You:** Why did the last build of `app` fail?

Your assistant calls `jenkins_diagnose_build` and reads this, instead of the whole console log:

```text
app #3 · failed at Test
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

The last lines of the log are hidden (tail: true to show).
```

The failing stage, the error lines, the failed tests and the report link. You can also paste a build's URL.

## Features

- **Failure diagnosis** — the failing stage, its error lines, the failed tests and the report links of a build, in one call
- **Builds and pipelines** — trigger, stop and replay builds, follow each stage, read logs, test results and artefacts
- **Jobs, queue and nodes** — search jobs in nested folders and multibranch pipelines, edit them, cancel queued builds, take agents offline
- **Several Jenkins servers** — connect to more than one from a single config
- **Your choice of tools** — expose only the ones you want, out of 40
- **Every sign-in** — API token, bearer token or anonymous
- **No MCP plugin on the server** — it runs on your machine and talks to the Jenkins REST API

## Install

You need Node.js 22 or later, and a [Jenkins API token](https://kud.io/projects/mcp-jenkins/docs/authentication).

With Claude Code:

```sh
claude mcp add --transport stdio --scope user jenkins \
  --env MCP_JENKINS_URL=https://jenkins.example.com \
  --env MCP_JENKINS_USER=your_username \
  --env MCP_JENKINS_API_TOKEN=your_api_token \
  -- npx --yes @kud/mcp-jenkins@latest
```

With any other client, add this to its MCP config:

```json
{
  "mcpServers": {
    "jenkins": {
      "command": "npx",
      "args": ["--yes", "@kud/mcp-jenkins@latest"],
      "env": {
        "MCP_JENKINS_URL": "https://jenkins.example.com",
        "MCP_JENKINS_USER": "your_username",
        "MCP_JENKINS_API_TOKEN": "your_api_token"
      }
    }
  }
}
```

The [installation guide](https://kud.io/projects/mcp-jenkins/docs/installation) covers Claude Desktop, Cursor, VS Code, Windsurf, GitHub Copilot and JetBrains.

## Usage

Ask in plain words:

- "Why did this build fail? https://jenkins.example.com/job/app/3/"
- "Which stage is the `deploy` build on?"
- "Trigger `deploy` with ENV set to dev."
- "What is waiting in the queue?"

### Sign in with a bearer token

Replace the env block with:

```json
"env": {
  "MCP_JENKINS_URL": "https://jenkins.example.com",
  "MCP_JENKINS_BEARER_TOKEN": "your_bearer_token"
}
```

### Slow instances

Every request this server makes is bounded by one deadline, **30 seconds** by default. A large or busy Jenkins can spend even longer answering a single call. When that happens, the error you see (`Jenkins request timed out`) comes from this server giving up, not from Jenkins refusing anything.

Raise it with `MCP_JENKINS_TIMEOUT_MS`:

```json
"env": {
  "MCP_JENKINS_URL": "https://jenkins.example.com",
  "MCP_JENKINS_BEARER_TOKEN": "your_bearer_token",
  "MCP_JENKINS_TIMEOUT_MS": "60000"
}
```

Or on the command line:

```sh
npx --yes @kud/mcp-jenkins@latest --url https://jenkins.example.com --bearer-token abc123 --timeout-ms 60000
```

One value applies to every configured instance. To find out what your instance actually needs, time the call the server makes:

```sh
time curl -u user:token 'https://jenkins.example.com/job/my-job/api/json'
```

### Environment variables

| Variable                       | Description                                                                                                                                   | Default          |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `MCP_JENKINS_URL`              | Jenkins server URL. Comma-separated to connect to several instances.                                                                          | Required         |
| `MCP_JENKINS_USER`             | Username for Basic auth, positional alongside the URL values.                                                                                 | None             |
| `MCP_JENKINS_API_TOKEN`        | API token for Basic auth, positional alongside the URL values.                                                                                | None             |
| `MCP_JENKINS_BEARER_TOKEN`     | Bearer token for token-based auth, instead of Basic auth.                                                                                     | None             |
| `MCP_JENKINS_ANONYMOUS`        | `true` for a Jenkins instance that needs no authentication.                                                                                   | `false`          |
| `MCP_JENKINS_TIMEOUT_MS`       | Per-request deadline in milliseconds, applied to every instance.                                                                              | `30000`          |
| `MCP_JENKINS_INSTANCES`        | Comma-separated instance names, pairing each name with a URL position.                                                                        | Hostname per URL |
| `MCP_JENKINS_ALLOW_TOOLS`      | Comma-separated tool names: expose only these tools.                                                                                          | All tools        |
| `MCP_JENKINS_BLOCK_TOOLS`      | Comma-separated tool names: hide these tools (ignored when the allowlist is set).                                                             | All tools        |
| `MCP_JENKINS_DIAGNOSIS_DETAIL` | `names`: `jenkins_diagnose_build` leaves out log text and error messages. [What it does not cover](docs/configuration.mdx#-diagnosis-detail). | `full`           |
| `MCP_JENKINS_DOWNLOAD_DIR`     | Absolute path of the one folder `jenkins_download_artifact` may save files in.                                                                | Off              |

### Tools

| Category                | Tools                                                                                                                                                                                                                                                                                        |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Job operations**      | `jenkins_list_jobs`, `jenkins_search_jobs`, `jenkins_get_job_status`, `jenkins_get_job_parameters`, `jenkins_enable_job`, `jenkins_disable_job`, `jenkins_delete_job`, `jenkins_get_job_config`, `jenkins_create_job`, `jenkins_update_job_config`, `jenkins_rename_job`, `jenkins_copy_job` |
| **Build operations**    | `jenkins_get_build_status`, `jenkins_get_recent_builds`, `jenkins_trigger_build`, `jenkins_stop_build`, `jenkins_delete_build`, `jenkins_replay_build`, `jenkins_get_console_log`, `jenkins_get_build_changes`, `jenkins_get_pipeline_stages`, `jenkins_diagnose_build`                      |
| **Testing & artefacts** | `jenkins_get_test_results`, `jenkins_list_artifacts`, `jenkins_get_artifact`, `jenkins_download_artifact`                                                                                                                                                                                    |
| **Queue management**    | `jenkins_get_queue`, `jenkins_cancel_queue`                                                                                                                                                                                                                                                  |
| **System & nodes**      | `jenkins_list_nodes`, `jenkins_get_node`, `jenkins_toggle_node_offline`, `jenkins_get_system_info`, `jenkins_get_version`, `jenkins_get_plugins`, `jenkins_quiet_down`, `jenkins_cancel_quiet_down`                                                                                          |
| **Views**               | `jenkins_list_views`, `jenkins_get_view`                                                                                                                                                                                                                                                     |
| **Instances & admin**   | `jenkins_list_instances`, `jenkins_safe_restart`                                                                                                                                                                                                                                             |

## Development

```sh
git clone https://github.com/kud/mcp-jenkins.git
cd mcp-jenkins
npm install
npm run dev
```

To test interactively with the MCP Inspector:

```sh
npm run inspect:dev
```

📚 **Full documentation → [mcp-jenkins/docs](https://kud.io/projects/mcp-jenkins/docs)**
