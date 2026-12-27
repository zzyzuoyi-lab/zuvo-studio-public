# Zuvo Studio for DeepSeek Harness

Create editable PowerPoint presentations from a Harness conversation and open a local canvas for direct edits. Includes the Zuvo Studio 1.3.3 engine, presentation editor, competition layouts, motion recipes, fonts and gallery. There is no separate Studio installation requirement.

[中文](README.md) · [Download](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/tag/harness-v1.3.3) · [Desktop and Lite](https://github.com/zzyzuoyi-lab/zuvo-studio-public)

![Editable equipment page rendered in PowerPoint](assets/example-03.png)

## Install

Use **Plugins → Discover** with the experimental custom index plugin enabled. Add this source and choose Zuvo Studio.

```text
https://raw.githubusercontent.com/zzyzuoyi-lab/zuvo-studio-public/harness/index.json
```

Alternatively, download the release tarball, verify its SHA-256 and run the following from the download folder. Replace `desktop` with `web` for the browser profile.

```sh
dsh plugin --profile desktop add ./dsh-plugin-zuvo-studio-1.3.3.tgz
```

To install the tagged source directly, use `dsh plugin --profile desktop add "github:zzyzuoyi-lab/zuvo-studio-public#harness-v1.3.3"`. Keep the tag. The default branch contains the desktop product. Reload as prompted by Harness.

## Try it

> Use zuvo_deck with action demo to build the four-slide rice inspection example. Show me the local canvas link, preview each slide with zuvo_review, check the break-even chart and export an editable PPTX with zuvo_export.

For an original deck, ask for a new presentation and describe the audience, evidence and outline. Tell the agent which workspace files it may use. `zuvo_library` provides layouts and recipes, `zuvo_asset` brings in photos, and `zuvo_edit` applies one stage per revision. Each conversation has its own presentations. The sample uses concept artwork and hypothetical financial data. Preview text and some guidance are in Chinese.

## Environment and privacy

Tested with Harness 0.2.2-rc.1 on Windows x64. A compatible Chromium browser is required for visual previews. Installation resolves npm dependencies. Tool calls continue to use your selected Harness account. The plugin runs in the host, starts a local loopback editor on demand and can launch the preview browser. Text and images returned by tools may reach the model. Online photo searches and public pitch references require opting in on the corresponding call.

Sessions live in `$DSH_HOME/plugins-data/dsh-plugin-zuvo-studio/decks/` under your Harness home. Exports use the workspace on hosts supporting binary writes, or an exports folder inside the session on older hosts. The tool returns the exact file path. Save a copy before removing the plugin. Imported slides and browser previews may differ from playback in PowerPoint.

Remove with `dsh plugin --profile desktop remove dsh-plugin-zuvo-studio`.

See [license](LICENSE) and [notices](THIRD_PARTY_NOTICES.md).
