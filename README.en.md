# Zuvo Studio for DeepSeek Harness

Create editable PowerPoint presentations from a Harness conversation and open a local canvas for direct edits. Includes the Zuvo Studio 1.3.9 engine, presentation editor, competition layouts, motion recipes, fonts and gallery. There is no separate Studio installation requirement.

[中文](README.md) · [Plugin index](https://raw.githubusercontent.com/zzyzuoyi-lab/zuvo-studio-public/harness/index.json) · [Desktop and Lite](https://github.com/zzyzuoyi-lab/zuvo-studio-public)

![Editable equipment page rendered in PowerPoint](assets/example-03.png)

## Install

Use **Plugins → Discover** with the experimental custom index plugin enabled. Add this source and choose Zuvo Studio.

```text
https://raw.githubusercontent.com/zzyzuoyi-lab/zuvo-studio-public/harness/index.json
```

Plugin 1.3.10 uses the existing market index and ships with the Studio 1.3.9 release engine. Users on plugin 1.3.9 can update through the same channel. Check for updates in Harness and reload the plugin when prompted. If you installed an older local archive, select Zuvo Studio from Discover. The desktop Studio release is a separate application.

This release preserves visible copy in new templates, tracks downloads and lets reviewers inspect individual slides. It also retries stalled renders, explains component requirements before design and supports bulk font changes. The Antigravity picker and in-app updater belong to standalone Studio. Harness manages this plugin. The plugin uses the host model and billing settings. Saving an encrypted image API key across restarts is available in the standalone Windows application. New cloud Design Hub members need an invitation from an administrator. The plugin includes 65 techniques and 68 public examples. For new presentations, the Agent collects missing details in chat. Imports, edits and the built-in demo skip the questions. The default export name follows the deck title. Existing files are preserved. Use the local canvas to import static HTML and edit the slides before exporting to PPTX.

## Try it

> Use zuvo_deck with action demo to build the four-slide rice inspection example. Show me the local canvas link, preview each slide with zuvo_review, check the break-even chart and export an editable PPTX with zuvo_export.

For an original deck, ask for a new presentation and describe the audience, evidence and outline. Tell the agent which workspace files it may use. `zuvo_library` provides layouts and recipes, `zuvo_asset` brings in photos, and `zuvo_edit` applies one stage per revision. Each conversation has its own presentations. The sample uses concept artwork and hypothetical financial data. Preview text and some guidance are in Chinese.

## Environment and privacy

Tested with Harness 0.2.2-rc.1 on Windows x64. A compatible Chromium browser is required for visual previews. Installation resolves npm dependencies. Tool calls continue to use your selected Harness account. The plugin runs in the host, starts a local loopback editor on demand and can launch the preview browser. Text and images returned by tools may reach the model. Online photo searches and public pitch references require opting in on the corresponding call.

Sessions live in `$DSH_HOME/plugins-data/dsh-plugin-zuvo-studio/decks/` under your Harness home. Exports use the workspace on hosts supporting binary writes, or an exports folder inside the session on older hosts. The tool returns the exact file path. Save a copy before removing the plugin. Imported slides and browser previews may differ from playback in PowerPoint.

Remove with `dsh plugin --profile desktop remove dsh-plugin-zuvo-studio`.

See [license](LICENSE) and [notices](THIRD_PARTY_NOTICES.md).
