<p align="center">
  <a href="https://zzyzuoyi-lab.github.io/zuvo-studio-public/works.html?lang=en"><img width="100%" src="docs/media/portfolio/cover-en.webp" alt="Zuvo Studio · Create slides with AI on one canvas. Watch the 30-second showreel"></a>
</p>

<p align="center">
  <a href="README.md">中文</a> · <strong>English</strong> · <a href="#download"><strong>Download</strong></a> · <a href="https://zzyzuoyi-lab.github.io/zuvo-studio-public/">Tutorial</a> · <a href="desktop/windows/README.md">Guide</a>
</p>

**Zuvo Studio** is an open-source presentation editor. Start with a prompt or an existing PPTX and watch the assistant lay out each slide. Want to keep the composition and change just the headline? Select it and describe the edit, or double-click to type. Text, shapes and native charts stay editable in PowerPoint.

**Join the QQ group** · Search for `1135698235`

[Gallery](#gallery) · [Start](#quick-start) · [Features](#features) · [AI](#ai-setup) · [Export](#export) · [Dev](#developers)

## Gallery

I built these three decks in Studio. Take a boat ride, test a price cut or lead a rescue mission. Click a title to jump to that part of the reel.

[▶ 30s reel](https://zzyzuoyi-lab.github.io/zuvo-studio-public/works.html?lang=en) · [Download MP4 · 1080p](https://zzyzuoyi-lab.github.io/zuvo-studio-public/studio-reel.mp4) · [Credits](THIRD_PARTY_NOTICES.md#portfolio)

### [West Lake](https://zzyzuoyi-lab.github.io/zuvo-studio-public/works.html?lang=en#lake)　`00:00`

The boat keeps moving as the title fades. Fine lines pick out the eaves and the distant peaks. When the boat reaches the blossoms, the lettering moves to the left edge.

<p>
  <img width="49%" src="docs/media/portfolio/lake.webp" alt="The title over West Lake with a boat framed by the eaves and a stone pagoda">
  <img width="49%" src="docs/media/portfolio/blossom.webp" alt="A boat passes a flowering tree with vertical calligraphy at the left edge">
</p>

### [Freight Calculator](https://zzyzuoyi-lab.github.io/zuvo-studio-public/works.html?lang=en#shipping)　`00:10`

**If you cut the price by ¥8, how many more orders would you need to earn the same profit?** Lower the price from ¥128 to ¥120 and move the volume slider. With these sample costs, **178 additional orders** bring monthly profit from ¥27,000 back up to ¥35,010.

<p>
  <img width="49%" src="docs/media/portfolio/freight.webp" alt="An overhead view of a cargo ship and a button that opens the calculator">
  <img width="49%" src="docs/media/portfolio/result.webp" alt="At ¥120 per order, 1,178 orders and a unit cost of ¥75 yield a monthly profit of ¥35,010">
</p>

### [Lunar Radio · Echo Zero](https://zzyzuoyi-lab.github.io/zuvo-studio-public/works.html?lang=en#lunar)　`00:20`

“Earth, can you hear me?” Answer the call, watch the radar and repeat the four compass directions in order. Try again if you miss a pulse. Find the signal to move on to restoring relay power.

<p>
  <img width="49%" src="docs/media/portfolio/lunar.webp" alt="An astronaut holding a radio beside a button to answer the call">
  <img width="49%" src="docs/media/portfolio/pulse.webp" alt="A flash on the radar prompts the audience to remember the sequence">
</p>

The reel shows recorded playback. To build a deck your audience can operate, use the interaction menu to add a calculator or slide links, then [export an offline web page or interactive package](#export).

<details>
<summary>Explore four examples included with Studio</summary>

Search the Design library by the Chinese titles shown below to preview their motion.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="previews/showcase/t041.jpg" width="100%" alt="Two Cities · 双城舞台"><br>
      <strong>Two Cities · 双城舞台</strong><br>Morph from sunset to night
    </td>
    <td width="50%" align="center">
      <img src="previews/showcase/t105.jpg" width="100%" alt="Between the Mountains · 山水之间"><br>
      <strong>Between the Mountains · 山水之间</strong><br>Layer lettering, a crane and a landscape
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="previews/showcase/t009-tide.jpg" width="100%" alt="Tide Station · 潮汐观测站"><br>
      <strong>Tide Station · 潮汐观测站</strong><br>Compare tide levels with a gauge
    </td>
    <td width="50%" align="center">
      <img src="previews/showcase/t116.jpg" width="100%" alt="Into the Mountains · 循光入山"><br>
      <strong>Into the Mountains · 循光入山</strong><br>Select a thumbnail to change scenes
    </td>
  </tr>
</table>

</details>

## Download

[Release notes for 1.3.8](docs/releases/v1.3.8.md) · Connect Antigravity CLI, install signed updates inside Studio and see the correct connection status when switching decks quickly. Versions 1.3.7 and earlier need one manual upgrade. Update the DSH plugin through its marketplace.

For a first installation on Windows, choose the **[Windows installer](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/Zuvo-Studio-1.3.8-Setup-x64.exe)**. Use the portable edition to keep your workspace with the application, or Lite to work in a browser.

| [v1.3.8](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/tag/v1.3.8) | Requirements | Launch |
| --- | --- | --- |
| [Windows installer · EXE](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/Zuvo-Studio-1.3.8-Setup-x64.exe) | Windows 10 or 11 x64. Includes Node.js. | Install and open Zuvo Studio from the Start menu. |
| [Windows portable · ZIP](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/Zuvo-Studio-1.3.8-Windows-x64.zip) | Same desktop requirements. The workspace stays in the extracted folder. | Extract the full archive and run `Start Zuvo Studio.cmd`. |
| [Lite · ZIP](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/Zuvo-Studio-1.3.8-Lite.zip) | Node.js 20+ and a modern browser. | Extract the full archive and run `Start Zuvo.cmd` on Windows. |

Both desktop editions require .NET Framework 4.8 and WebView2. The Windows binaries are unsigned. Verify the download against [SHA256SUMS.txt](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/SHA256SUMS.txt). Before upgrading, close Studio, back up `Workspace` and follow the [migration guide](desktop/windows/README.md#upgrade-checks).

[All releases and release notes](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases) · [Run from source](#developers)

## Quick start

**[▶ One prompt, ten slides](https://zzyzuoyi-lab.github.io/zuvo-studio-public/)** · 44 seconds. Follow a deck from the first prompt through layout and editing to the finished slide show. The screen recording is in Chinese and has been sped up.

<details>
<summary>Preview or download the tutorial</summary>

<a href="https://zzyzuoyi-lab.github.io/zuvo-studio-public/"><img src="docs/media/zuvo-preview.webp" width="100%" alt="Watch Studio turn a prompt into a ten-slide introduction to Bilibili"></a>

[Download the video · 1080p60](https://raw.githubusercontent.com/zzyzuoyi-lab/zuvo-studio-public/gh-pages/Zuvo-Studio-10-Slides.mp4) · [Credits](THIRD_PARTY_NOTICES.md#demo-credits)

</details>

1. **Start a deck.** Create a project or import an existing PPTX into a separate project. Choose **EN** in the top bar. Some tutorials and examples are in Chinese.
2. **Build one slide.** Insert a sample from **Design library → 静态技法**, double-click the title and replace the photo. No model account is needed.
3. **Edit a selection.** [Connect an assistant](#ai-setup), select the title and try “Move this into the open sky above the lake. Keep the boat in place and preserve the order of the text animations.”
4. **Review and share.** Press `F5` to present and `Esc` to return to the canvas. Run the quality review in the export menu, then [choose a format](#export).

## Features

| Task | What you can do |
| --- | --- |
| **Work with AI** | Start with a brief, attachments or existing slides. Lock finished elements, select what to revise and undo individual changes in History. |
| **Reuse a design** | Insert a full layout or choose from 81 compositions and 76 individual components. Turn your own decks into reusable templates in [Design Hub](docs/design-hub/README.md). |
| **Time an animation** | Explore 65 techniques and 68 examples. Adjust timing, order and triggers on the timeline, then preview transitions. |
| **Add video and interaction** | Pick a poster frame and time each caption against full-screen footage. Link slides to create branching paths or add sliders for live calculations. [Video and interaction guide (Chinese)](docs/guide.md#视频与交互) |
| **Build native charts** | Paste data from Excel or import XLSX, CSV and TSV files. Choose from 12 chart types and five themes. |

### From rank to market share

![A bar chart ranks six markets by orders. A doughnut chart shows that the North accounts for 24.4% of all orders.](docs/media/portfolio/data-en.webp)

The North leads the East by **14,000 orders**. Its 86,000 orders account for **24.4%** of the 352,000 total. The bars show the gap, while the ring shows the share.

Both charts use Studio’s **Future Tech** theme with a custom palette. Open the horizontal bar chart and switch to a doughnut chart without changing the sample data. Double-click the chart to edit it in Studio, or open **Chart Design → Edit Data** in PowerPoint after exporting a PPTX. [Chart compatibility](desktop/windows/README.md#chart-compatibility)

## AI setup

You can edit, browse the bundled examples and present locally. To work with AI, choose a connection above the prompt field. Image generation can use a separate provider.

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
| Run a live calculator | **Interactive ZIP** | After review in the Windows desktop edition, extract the ZIP and open `Show.html`. With desktop PowerPoint and WebView2, you can also launch `ZuvoPlayer.exe`. A plain PPTX keeps native links and displays the initial calculation. |
| Proofread the copy | **TXT** | Extract slide text for review or reuse. |

Studio omits speaker notes on import and export. Fonts, chart labels and complex animations can vary by player. On Windows with desktop PowerPoint installed, the quality review can compare PowerPoint's rendering with the Studio canvas.

## Developers

<details>
<summary>Run from source and connect via CLI, MCP or the Studio skill</summary>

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

</details>

## License and feedback

<p>
  <a href="https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/latest"><img src="https://img.shields.io/github/v/release/zzyzuoyi-lab/zuvo-studio-public?label=release&amp;color=7357cf" alt="Latest release"></a>
  <a href="https://github.com/zzyzuoyi-lab/zuvo-studio-public/stargazers"><img src="https://img.shields.io/github/stars/zzyzuoyi-lab/zuvo-studio-public?style=flat&amp;color=b46b18" alt="GitHub stars"></a>
  <a href="https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases"><img src="https://img.shields.io/github/downloads/zzyzuoyi-lab/zuvo-studio-public/total?label=downloads&amp;color=137d84" alt="Release downloads"></a>
</p>

The [MIT license](LICENSE) covers the original source code and accompanying software documentation. Third-party components, fonts and images retain their own licenses. The software license excludes the tutorial, soundtrack, showreel and preview images. See [third-party notices](THIRD_PARTY_NOTICES.md).

Join the Zuvo Studio QQ group **`1135698235`** to share work, discuss animation and exchange templates.

Share ideas or report bugs in [GitHub Issues](https://github.com/zzyzuoyi-lab/zuvo-studio-public/issues). Include your Studio version, environment, steps to reproduce and screenshots with private details removed.