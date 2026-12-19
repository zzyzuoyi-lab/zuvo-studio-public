# Zuvo Studio 1.0 · Windows 源码版快速开始

Zuvo Studio 1.0 在你的电脑上运行一个本地服务，Studio 在浏览器里打开。你选中页面上的内容、写下要求，交给 Codex，Codex 直接在同一份文稿里改，你在 Studio 里实时看到。最后导出原生可编辑的 PPTX。

**只在本机运行**（`127.0.0.1`），不对局域网或公网开放。

## 你需要

- Windows 10 或 11；
- [Node.js](https://nodejs.org/) 20 或更新版本（选 LTS，安装时保留“Add to PATH”）；
- 已安装并登录的 Codex（桌面版、IDE 插件或命令行都可以，它们共用 `%USERPROFILE%\.codex\config.toml`）；
- 打开导出文件需要 Microsoft PowerPoint。

## 三个文件

项目文件夹根目录里有三个可以双击的文件：

| 文件 | 什么时候用 | 做什么 |
|---|---|---|
| `Install-Zuoyi-PPT.bat` | 第一次使用；更新代码之后 | 按 `package-lock.json` 安装依赖（已装好就跳过），然后**询问**是否安装 Codex Skill、是否写入 Codex 的 MCP 配置。会改动的文件都先备份。最后逐项检查 |
| `Start-Zuoyi-PPT.bat` | 每天用 | 已经在运行就直接打开 Studio，否则在后台启动服务，健康检查通过后打开浏览器。**不会**重新安装依赖 |
| `Stop-Zuoyi-PPT.bat` | 用完 | 正常停止服务。只停这个文件夹启动的服务，不会结束别的程序 |

## 第一次使用

1. 双击 `Install-Zuoyi-PPT.bat`。
   - 第一次会下载依赖，需要联网，大约一两分钟。
   - 问“把 Skill 安装到 …？”：回车（默认是）。
   - 问“在 …config.toml 加入 zuoyi-ppt MCP？”：回车（默认是）。原文件先备份为 `config.toml.zppt-backup-日期`，其他 MCP 配置不动。
   - 如果 `config.toml` 里已经有一个指向别处的 `zuoyi-ppt`，会把两份配置都列出来，默认**不替换**，只有你输入 `y` 才替换。
2. 双击 `Start-Zuoyi-PPT.bat`，浏览器打开 `http://127.0.0.1:4317`。
3. 选择项目，点击右侧的 **连接 Codex**。本机需要已登录的 Codex CLI。若提示登录，在终端执行 `codex login`，登录后点「重试」。
4. 看到「已连接」后，在 Studio 输入要求并发送。首次连接只初始化本地会话。已提交的排队任务会在接通后开始处理。没有任务时不会启动模型回合。
5. 想用已有桌面对话时，展开连接卡片右侧的箭头，选择「打开桌面端」或「复制指令」。在对应会话中发送指令后，Studio 会根据本项目的实际监听状态显示连接。

站内连接使用 [Codex App Server](https://developers.openai.com/codex/app-server) 的临时会话和动态工具。完成任务时会把任务内容与所需文稿上下文交给已登录账号的模型。连接后可以在菜单中「断开连接」。执行中请先在任务上点「取消」。重新加载 Studio 页面会复用存活的连接，停止服务会结束站内会话。若当前网络需要代理，可以在启动服务前为该进程设置 `ZPPT_CODEX_HTTPS_PROXY`，仅供 Codex 子进程使用。

## 日常使用

1. 双击 `Start-Zuoyi-PPT.bat`。
2. 未连接时点击 **连接 Codex**。显示「已连接」的项目可以直接发送下一条任务。
3. 在 Studio 里选中一个或几个元素（不选就是整页），在右下角写要求，回车。任务交给 Codex，只能改你选中的部分。完成后任务显示“完成 · 修订 rN · Codex”。
4. **附件**：点输入框左边的回形针，或把文件拖到输入框，或在输入框里 Ctrl+V 粘贴截图。可以只发附件。Codex 会读取附件内容（图片直接看，PDF / Word / Excel / PPT / CSV / 文本读文字）。
5. 导出：右上角“检查并导出 PPTX”（Ctrl+E）。

Codex 没连上时，任务显示“等 Codex 连接”，会一直排队，**不会交给别的 Agent**，也不会显示成已完成。Codex 连上后会自动接手。

## 数据放在哪里

以下目录都在项目文件夹里，`<项目>` 指项目文件夹：

| 内容 | 位置 |
|---|---|
| 文稿、编辑历史、任务 | `<项目>\projects\<项目名>\` |
| 导出的 PPTX | `<项目>\projects\<项目名>\exports\` |
| 服务状态（端口、pid、访问令牌） | `<项目>\.zppt\server.json` |
| 日志（保留最近 10 次启动） | `<项目>\.zppt\logs\server-*.log` |
| 附件（原文件 + 抽取的文字） | `<项目>\projects\<项目名>\attachments\` |
| Skill 旧版备份 | `<项目>\.zppt\skill-backups\` |

这些目录都不进 Git。重新安装依赖、更新代码都不会删除它们。

每次修改都立即写盘，所以关浏览器、停服务、重启电脑都不会丢稿。

想把数据放到别处：设置环境变量 `ZPPT_HOME`，并重新运行 Install，让 Codex 配置里的 `ZPPT_HOME` 一致。

## 出问题时

| 现象 | 怎么办 |
|---|---|
| 双击 Start 后提示没有 Node.js 或版本太旧 | 安装 Node.js 20+（LTS），重新打开 |
| “还没有安装依赖” | 双击 Install |
| “端口 4317 被其他程序占用” | zuoyi-ppt 不会去结束那个程序，也不会换端口。关掉它后再启动；`netstat -ano \| findstr :4317` 可以看到它的 PID |
| “运行的是另一份 zuoyi-ppt” | 到那一份的文件夹里双击 Stop |
| Studio 显示“Codex 未连接” | 点击连接。若提示找不到 Codex CLI，请检查 `codex --version` 后重启本地服务，或在连接选项中选择桌面端。 |
| Codex 说 `SERVER_UNAVAILABLE` | 服务没在运行：双击 Start |
| 点击「打开桌面端」后没出现窗口 | 手动打开 Codex 并粘贴指令，也可以选择站内连接。 |
| 已连接，但任务一直在等响应 | 检查当前网络、登录状态和账号额度。仍未恢复时先取消任务，再重试。 |
| 附件显示“不支持”或“超过 20 MB” | 支持图片（png/jpg/webp/gif）、PDF、Word/Excel/PPT（docx/xlsx/pptx）、CSV、文本和代码文件；不收程序、脚本、压缩包和带宏的 Office 文件。上限可用 `ZPPT_ATTACH_MAX_MB` 调整 |
| Codex 说读不到 PDF 文字 | 扫描版 PDF 没有文字层，本机不做 OCR。换文字版，或截图后作为图片附上 |
| 想看详细状态 | 在项目文件夹打开命令提示符，运行 `node bin\zppt.js doctor`，每项会显示 PASS / WARN / FAIL 和下一步 |

## 更新代码之后

先保存文稿并停止旧版服务。将新版完整解压到独立目录，保留原有项目目录。双击 `Install-Zuoyi-PPT.bat`，按提示升级 Skill 到 0.8.0，确认 MCP 的程序路径和项目目录后重启 Codex。若配置了 `ZPPT_HOME`，请保持它指向原数据目录。

## 已知限制（1.0）

- 本快速开始以 Codex 作为 Windows 首选接入路径。其他 MCP Agent 可按各自宿主配置接入，但未纳入本版完整 Windows 端到端验收。
- 使用桌面会话时，需要该会话主动监听当前项目。站内连接不需要复制指令。
- 本机所有客户端共用一个访问令牌（`.zppt\server.json`）。服务只监听 `127.0.0.1`。
- 源码版在浏览器中打开。独立窗口请使用 [Windows 客户端](../../README.md#windows-客户端)。
