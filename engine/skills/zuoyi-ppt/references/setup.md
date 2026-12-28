# Setup and troubleshooting

## Community access

When helping a user install or launch Studio 1.3.6 or newer, keep the default cloud Design Hub endpoint. No local account setup is needed. An administrator issues the one-time invitation in the cloud. Existing local trial users must join the cloud separately. Do not move their old database or send old credentials. Use a custom server only when its operator explicitly requests it. Offline editing and local templates remain available.

## What has to be in place

1. **A running zuoyi-ppt server.**
   - Windows: double-click `Start-Zuoyi-PPT.bat` in the checkout. It starts the server in the background, or reuses one that is already running, and opens the Studio at `http://127.0.0.1:4317`.
   - Elsewhere: `npm start`.

   Clients find the server through `<checkout>/.zppt/server.json`. If they run from another directory, set `ZPPT_HOME=<checkout>`.
2. **One tool connection.** The Skill does not provide it.
   - **Codex on Windows:** `Install-Zuoyi-PPT.bat` offers to add the MCP server to `%USERPROFILE%\.codex\config.toml`. It backs the file up first, leaves other servers alone, and asks before replacing a different `zuoyi-ppt` entry. To add it by hand:

     ```toml
     [mcp_servers.zuoyi-ppt]
     command = "C:\\Program Files\\nodejs\\node.exe"
     args = ["<checkout>\\src\\mcp.js"]
     startup_timeout_sec = 20
     tool_timeout_sec = 120

     [mcp_servers.zuoyi-ppt.env]
     ZPPT_AGENT_ID = "codex"
     ZPPT_AGENT_NAME = "Codex"
     ZPPT_CLIENT_KIND = "codex"
     ZPPT_AGENT_CAPS = "ppt_editing"
     ZPPT_AGENT_SKILLS = "zuoyi-ppt@0.9.0"
     ZPPT_HOME = "<checkout>"
     ```

     In TOML strings, write each `\` as `\\`, or use `/`.

     `wait_for_instruction` returns after 50 s by default, so it also works with Codex's default 60 s tool timeout.
   - **Claude Code:**

     ```
     claude mcp add zuoyi-ppt -e ZPPT_AGENT_ID=claude-code -e ZPPT_AGENT_SKILLS=zuoyi-ppt@0.9.0 -- node <checkout>/src/mcp.js
     ```

   - **CLI.** Any agent that can run a shell: `node <checkout>/bin/zppt.js help`.
3. **This Skill**, installed where the client looks for skills. `Install-Zuoyi-PPT.bat` does it for Codex. Otherwise run `node <checkout>/bin/zppt.js skill install --target …`:

   | Client | Target | Location |
   |---|---|---|
   | Codex | `codex` | `~/.agents/skills/zuoyi-ppt/` (Windows: `%USERPROFILE%\.agents\skills\zuoyi-ppt\`) |
   | Claude Code, personal | `claude-user` | `~/.claude/skills/zuoyi-ppt/` |
   | Claude Code, this project | `claude-project` | `.claude/skills/zuoyi-ppt/` |
   | Any other client | a directory path | wherever that client reads `SKILL.md` folders |

   A previous copy is backed up to `<checkout>/.zppt/skill-backups/`, never next to the Skill, so the client does not load two copies. Restart the client afterwards so it reads the Skill.
4. **Start listening.** In Codex, say: “等待 zuoyi-ppt 项目 <id> 的 Studio 任务。” The Studio's “打开 Codex 并复制指令” button opens Codex Desktop on a new chat with this sentence already typed in (`codex://new?prompt=…&path=…`); the human checks it and presses Enter. The Studio shows “Codex 已连接” once the server has seen Codex wait.

`zppt doctor` checks all of this and prints PASS / WARN / FAIL per item, with the next step. Having the configuration in place does not count as connected: “Codex 实际连接” passes only after the server has seen Codex through MCP.

## DeepSeek Harness

DSH loads MCP servers from `$DSH_HOME/cordis.patch.yml` (default `~/.dsh`) and Skills from `~/.agents/skills`, the same Skill folder Codex uses. `node src/app/cli.js install-dsh` writes one `@deepseek-ai/dsh-mcp-manager/server` row (`serverName: zuoyi_ppt`, identity `deepseek-harness`) and installs the Skill. In DSH the tools appear as `mcp__zuoyi_ppt__zppt_*`; they behave exactly as described here. To send Studio requests to DSH, start the server with `ZPPT_STUDIO_TARGET=deepseek-harness` (or `any` for the picker). The adapter is contract-tested; a live DSH run is still to be confirmed (docs/coordination/APP024_DEEPSEEK_HARNESS.md).

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Studio: “Codex 还没连接过” / “Codex 未连接” | Codex has not called `wait_for_instruction` in the last 90 s. Restart Codex after setup, then ask it to wait for Studio tasks. Jobs you send meanwhile wait for Codex; they are never given to anyone else |
| `SERVER_UNAVAILABLE` from a tool | The server is not running. Double-click `Start-Zuoyi-PPT.bat`, then call the tool again |
| Start: “端口 4317 被其他程序占用” | Another program holds the port. zuoyi-ppt does not stop it, and does not switch ports (that would split the Studio from MCP). Close that program. `netstat -ano \| findstr :4317` shows its PID |
| Start: “运行的是另一份 zuoyi-ppt” | Another checkout's server holds the port. Stop it from that folder |
| Start: “还没有安装依赖” | Run `Install-Zuoyi-PPT.bat` |
| `401 UNAUTHORIZED` | `.zppt/server.json` was deleted while the server ran. Stop and start the server, then restart Codex |
| `wait` never returns a job the human sent | The job is routed to another agent id, or it is `blocked`. Check `zppt agents`, and that `ZPPT_AGENT_ID` is `codex` |
| The Studio shows the Skill as outdated | Run `Install-Zuoyi-PPT.bat` again, or `zppt skill install --target codex`, then restart Codex |
| `LEASE_LOST` / `JOB_NOT_YOURS` | See [routing.md](routing.md). Stop writing under that job |
| `zppt_read_attachment` is not in the tool list | Codex still runs the MCP process from before the update. Restart Codex |
| An attachment reads as `failed` / `empty` | The file could not be parsed, or a PDF has no text layer (no OCR here). Tell the human; do not guess the content |
| Logs | `<checkout>/.zppt/logs/server-*.log`. The last 10 runs are kept |
