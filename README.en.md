<p align="center">
  <img src="docs/media/zuvo-studio.svg" width="84" height="84" alt="Zuvo Studio">
</p>

<h1 align="center">Zuvo Studio</h1>

<p align="center">
  <strong>An open-source presentation editor where you and AI share the canvas.</strong><br>
  Start with a prompt or an existing deck, revise individual objects and keep editing in PowerPoint.
</p>

<p align="center"><a href="README.md">简体中文</a> &nbsp;|&nbsp; <strong>English</strong></p>

<p align="center">
  <a href="#download">Download</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#features">Features</a> ·
  <a href="#gallery">Gallery</a> ·
  <a href="#ai-setup">AI setup</a> ·
  <a href="#export">Export</a> ·
  <a href="#developers">Developers</a> ·
  <a href="#license-and-feedback">License</a>
</p>

<p align="center">
  <a href="https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/latest"><img src="https://img.shields.io/github/v/release/zzyzuoyi-lab/zuvo-studio-public?label=release&amp;color=7357cf" alt="Latest release"></a>
  <a href="#download"><img src="https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-2673c7" alt="Windows 10 / 11 x64"></a>
  <a href="#download"><img src="https://img.shields.io/badge/Lite-Node.js%2020%2B-35866b" alt="Lite · Node.js 20+"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-4963a7" alt="MIT"></a>
  <a href="https://github.com/zzyzuoyi-lab/zuvo-studio-public/stargazers"><img src="https://img.shields.io/github/stars/zzyzuoyi-lab/zuvo-studio-public?style=flat&amp;color=b46b18" alt="GitHub stars"></a>
  <a href="https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases"><img src="https://img.shields.io/github/downloads/zzyzuoyi-lab/zuvo-studio-public/total?label=downloads&amp;color=137d84" alt="Release downloads"></a>
</p>

<p align="center">
  <a href="https://zzyzuoyi-lab.github.io/zuvo-studio-public/"><img src="docs/media/zuvo-preview.webp" width="100%" alt="Watch Zuvo Studio turn a prompt into ten slides about Bilibili"></a>
</p>

<p align="center">
  <a href="https://zzyzuoyi-lab.github.io/zuvo-studio-public/"><strong>▶ One prompt, ten slides</strong></a> · 44 s · 1080p60 · Edited, sped-up screen recording in Chinese<br>
  <a href="https://raw.githubusercontent.com/zzyzuoyi-lab/zuvo-studio-public/gh-pages/Zuvo-Studio-10-Slides.mp4">Download MP4</a> · <a href="THIRD_PARTY_NOTICES.md#demo-credits">Image credits</a>
</p>

## Download

[Release notes for 1.3.8](docs/releases/v1.3.8.md) · Connect Antigravity CLI, install signed updates inside Studio and see the correct connection status when switching decks quickly. Users of 1.3.7 and earlier need one manual upgrade.

For a first installation on Windows, choose the **[Windows installer](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/Zuvo-Studio-1.3.8-Setup-x64.exe)**. Use the portable edition to keep your workspace with the application, or Lite to work in a browser.

| [v1.3.8](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/tag/v1.3.8) | Requirements | Launch |
| --- | --- | --- |
| [Windows installer · EXE](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/Zuvo-Studio-1.3.8-Setup-x64.exe) | Windows 10 or 11 x64. Includes Node.js. | Install and open Zuvo Studio from the Start menu. |
| [Windows portable · ZIP](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/Zuvo-Studio-1.3.8-Windows-x64.zip) | Same desktop requirements. The workspace stays in the extracted folder. | Extract the full archive and run `Start Zuvo Studio.cmd`. |
| [Lite · ZIP](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/Zuvo-Studio-1.3.8-Lite.zip) | Node.js 20+ and a modern browser. | Extract the full archive and run `Start Zuvo.cmd` on Windows. |

Both desktop editions require .NET Framework 4.8 and WebView2. The Windows binaries are unsigned. Verify the download against [SHA256SUMS.txt](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/SHA256SUMS.txt). Before upgrading, close Studio, back up `Workspace` and follow the [migration guide](desktop/windows/README.md#upgrade-checks).

[All releases and release notes](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases) · [Run from source](#developers)

## Quick start

1. **Open a deck.** Start a project or import a PPTX into a separate project. Select **EN** in the top bar for the English interface. Some examples and tutorials are in Chinese.
2. **Build a slide.** Open **Design library → 静态技法** and insert a sample page. Double-click the title and replace the image. You can do this without a model account.
3. **Revise a selection.** [Connect an assistant](#ai-setup), select the objects to change and describe the edit in the side panel. Watch the changes appear on the canvas and undo individual steps in History.
4. **Check the result.** Press `F5` to present and `Esc` to return. Run the quality review in the export menu before sharing the editable PPTX.

Try selecting a chart and asking for a specific change.

> Turn this into a horizontal bar chart so the long labels fit. Highlight the market with the most orders. Keep the original values, units, order and entrance animation.

## Features

| Workflow | What you can do |
| --- | --- |
| **Work with AI** | Start with a brief, attachments or an existing slide. Watch the assistant select images and lay out each page. Select one object or a group to scope the next edit. |
| **Fine-tune the canvas** | Edit text, shapes, tables and images directly. Lock finished elements and see which objects a change affected before undoing it. |
| **Reuse a design** | Insert a full layout or pick from 81 compositions and 76 individual components. Turn your own decks into reusable templates in [Design Hub](docs/design-hub/README.md). |
| **Choreograph motion** | Explore 65 techniques and 68 examples. Adjust timing, order and triggers on the timeline, then preview transitions and clickable navigation. |
| **Build native charts** | Paste data from Excel or import XLSX, CSV and TSV files. Choose from 12 chart types and five themes. Double-click to update data or restyle charts across a deck. |

### One dataset, two questions

![Orders across six markets. One chart marks the average, the other shows the gap between the top two markets.](docs/charts/market-orders.svg)

Which markets are above average? How far ahead is the leader? Studio recalculates the reference line and the gap when you change the data. After exporting, open **Chart Design → Edit Data** in PowerPoint to edit the embedded workbook. See [chart compatibility](desktop/windows/README.md#chart-compatibility) for details.

## Gallery

These slides ship with Studio. Search the Design library for 双城舞台, 山水之间, 潮汐观测站 or 循光入山 to preview each example with its original motion.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="previews/showcase/t041.jpg" width="100%" alt="Two Cities · 双城舞台"><br>
      <strong>Two Cities</strong><br>Morph from sunset to night
    </td>
    <td width="50%" align="center">
      <img src="previews/showcase/t105.jpg" width="100%" alt="Between the Mountains · 山水之间"><br>
      <strong>Between the Mountains</strong><br>Layer lettering, a crane and a landscape
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="previews/showcase/t009-tide.jpg" width="100%" alt="Tide Station · 潮汐观测站"><br>
      <strong>Tide Station</strong><br>Compare tide levels with a gauge
    </td>
    <td width="50%" align="center">
      <img src="previews/showcase/t116.jpg" width="100%" alt="Into the Mountains · 循光入山"><br>
      <strong>Into the Mountains</strong><br>Select a thumbnail to change scenes
    </td>
  </tr>
</table>

## AI setup

You can edit, browse the bundled examples and present locally. To work with AI, choose a connection above the prompt field.

| Connection | Before you start | What to expect |
| --- | --- | --- |
| **Codex** | Install the Codex CLI and sign in. | Select **Connect Codex**. The connection check sends one short model request without your slides. |
| **DeepSeek Harness** | Sign in to the local Harness desktop app. | Select DeepSeek Harness and connect. If the account is unavailable, Studio asks you to sign in. Switching to API billing requires a separate choice. |
| **WorkBuddy CLI** | Install `codebuddy` or a WorkBuddy edition that includes it. | Connect in Studio and authorize in your browser when prompted. Try a greeting before requesting an edit. |
| **Doubao CLI** | Install the standalone `doubao` command. | Connect in Studio. Scan the QR code if the CLI needs a new sign-in. |
| **Antigravity CLI** | Install Google's `agy` command. | Choose Antigravity and connect. You can check Gemini quota or test tool calls. A tool test uses model quota. |
| **API key** | Choose a service and model that support Chat Completions tool calls. | Verify the endpoint before entering a key. Test the connection and review proposed changes before applying them. |

**Data and costs.** Studio listens on `127.0.0.1` by default and stores projects, assets and history locally. AI tasks can send relevant content to your selected provider and may incur charges. Only link folders the assistant may read. Keep keys, `.zppt` and private decks out of issue reports. See [assistant connections](desktop/windows/README.md#assistant-connection).

## Export

| Goal | Format | What to check |
| --- | --- | --- |
| Hand off a deck for editing | **PPTX** | Text, shapes, tables, native charts and supported animations remain editable. Use the export verification tool to check objects and timing. |
| Open directly in slide show mode | **PPSX** | Check fonts, transitions and trigger order in PowerPoint on the presentation computer. |
| Share static pages | **PDF** | Uses local Chrome or Edge to render the pages. Videos appear as posters or first frames. |
| Present offline in a browser | **HTML** | Use a modern browser. The export excludes workspace fonts and edit history. |
| Proofread the copy | **TXT** | Extract slide text for review or reuse. |

Studio omits speaker notes on import and export. Fonts, chart labels and complex animations can vary by player. On Windows with desktop PowerPoint installed, the quality review can compare PowerPoint's rendering with the Studio canvas.

## Developers

Use Node.js 20 or later to start a local workspace.

```bash
git clone https://github.com/zzyzuoyi-lab/zuvo-studio-public.git
cd zuvo-studio-public
npm ci --no-bin-links
npm start
```

Open the [local editor](http://127.0.0.1:4317). Run `npm test` in another terminal at the repository root. See the [Windows build instructions](desktop/windows/README.md#rebuild) to package the desktop app.

- The [editor](studio/) and [local server](src/server.js) share a [deck model](src/runtime/deck.js). Manual changes and assistant edits appear in the same history.
- Connect external assistants through the [CLI](bin/zppt.js) or [MCP server](src/mcp.js). Start with the [MCP configuration](.mcp.json), the [zuoyi-ppt skill](skills/zuoyi-ppt/SKILL.md) and a [Codex configuration example](docs/guide.md#mcp-接入).
- Read the [Windows desktop guide](desktop/windows/README.md) in English. The [editor guide](docs/guide.md), [animation index](skills/zuoyi-ppt/references/tutorial-techniques/INDEX.md) and [chart design notes](docs/charts/design.md) are in Chinese.

## License and feedback

The [MIT license](LICENSE) covers the original source code and accompanying software documentation. Third-party components, fonts and images retain their own licenses. The software license excludes the demo film, soundtrack and preview images. See [third-party notices](THIRD_PARTY_NOTICES.md).

Share ideas or report bugs in [GitHub Issues](https://github.com/zzyzuoyi-lab/zuvo-studio-public/issues). Include your Studio version, environment, steps to reproduce and screenshots with private details removed.
