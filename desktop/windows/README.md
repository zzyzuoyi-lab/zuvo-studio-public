# Zuvo Studio for Windows

## In-app updates since 1.3.8

The packaged host checks the [latest stable GitHub release](https://docs.github.com/en/rest/releases/releases#get-the-latest-release). A newer release must carry the matching package and a signed `Zuvo-Update.json`. Studio uses [tuf-js](https://github.com/theupdateframework/tuf-js) with the root pinned in `src/app/update-root.json`. The update metadata and package are verified locally. Release metadata cannot supply a custom command, destination, new key or download origin. Source checkouts and the Harness plugin do not self-install.

Build the three distribution files into a clean release directory. Run the following on the authorized Windows signing account with `ZUVO_UPDATE_KEY_FILE` set to the absolute path of the protected signing file outside the checkout.

```powershell
node scripts/sign-updates.mjs check
node scripts/sign-updates.mjs sign $ReleaseDirectory
```

Publish the **five files together** when authorized. The three packages are `Zuvo-Studio-<version>-Setup-x64.exe`, `Zuvo-Studio-<version>-Windows-x64.zip` and `Zuvo-Studio-<version>-Lite.zip`. The signing step verifies the generated TUF metadata, writes `Zuvo-Update.json` and updates `SHA256SUMS.txt`. Verify every uploaded digest before marking a draft as latest. Do not sign a different build for a version already published. The signing tool never publishes a release.

The trust root contains public data only. Keep its DPAPI-protected private key out of Git, release artifacts and CI logs. The initialization command is for a new distribution without a root. Keep the original signing account recoverable. A new public key needs an application update signed by the previous trusted key. Metadata expires after 365 days and the initial root after 10 years. Unverifiable releases retain a manual download path.

The installer supports silent extraction into a fresh staging directory. A separate process checks the staged tree and switches only the program entries after exit. It waits for the new editor to load before retiring the previous files. On failure it restores the previous program and relaunches it. If the new window cannot be stopped safely or automatic restoration fails, keep the adjacent `.zuvo-update-*` folder, especially `previous`, and close Studio before repairing. Never replace the user's `Workspace` with files from another installation.

Install the x64 application with `Zuvo-Studio-1.3.9-Setup-x64.exe`. Choose an empty, writable folder or an existing Studio installation. For a new installation on a non-system drive the wizard suggests a folder next to Setup. Before unpacking, Setup checks directory creation, a temporary write and removal, and whether existing application files can be opened for update. Close applications holding those files or select another folder if the checks fail. This release is unsigned. Windows may ask for confirmation. It requires .NET Framework 4.8 and the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Node.js is included. The application starts its own loopback service and opens a native window.

Select **EN** or **中文** on the first screen or the top bar to change the interface language. Existing slides, imported text, model replies and original study artwork stay in their original language. Some tutorial and diagnostic strings remain in Chinese. Presentation mode uses the same window. Escape returns to the editor. Normal launches share a single window across the installed and portable editions in the current Windows user session. Closing the desktop window releases its loopback server. Lite stops after the last editor tab closes, with a short grace period for reloads. Its explicit headless mode stays up until stopped. The Studio window owns the Windows save dialog. Only that dialog is raised above the editor. Save, Cancel, Escape and the close button signal the workspace service over the private launcher pipe. Cancelling immediately restores the Export button. It writes a verified temporary file beside the destination before replacing it. If the dialog fails or the destination is unavailable, check the reported path under `Workspace/Exports`. Cancelling the dialog cancels the copy. During upgrade checks, test PPTX and TXT under a path with spaces and non-ASCII characters. Keep the destination out of client requests.

## Static design library

Open **Design library → 静态技法** to browse 81 editable combinations and 76 components. Each combination has an optional motion preview and can be inserted with editable animation. The animation library adds 16 locally authored techniques and two revised studies under 新作试映. Scores stay in local browser storage and do not select a default for other presentations. The 竞赛编排 filter includes a layered opening with optional gold-edged framing, a title or a supplied calligraphic image, and animated waypoints. The 取景与题字 filter includes six illustrated examples with comparison views. Replace the subject or setting before inserting the page. Picture-filled and striped text remain editable after PPTX export. The desktop and Lite packages include the same anonymous layout index and the same case images. The case text and reference notes are in Chinese. The gallery uses local assets and works without a network connection. Choose a component to place it on the current slide, or insert a complete example as a new slide. Undo reverts the whole insertion.

The dimensional pie in this collection is an editable vector composition. Enter quantities in its preview before placing it. For workbook-backed data, keep using the native Charts command.

## Competition pitch

Open Design library → Styles → 国赛路演 and preview the cover, work order, equipment and budget examples. Insert a page to edit it, or enable competition guidance for just this project. The example illustrations and numbers are hypothetical. In a competition job, DeepSeek may request selected pages from the [public reference collection](https://github.com/zzyzuoyi-lab/zuvo-studio-public/tree/public/tingxing). A selected reference can be sent to the model. The installer omits the reference collection. Local-only mode prevents downloading these pages.

## Project names, recovery and review

The title and switcher use the presentation name. Use the pencil to rename it. A confirmed deletion removes a presentation from the list and reserves its ID. Open 最近删除 to restore it. The project files remain in place until you choose 彻底删除 and confirm permanent removal. This action cannot be undone. Back up material you may need before confirming.

After a standard PPTX save, the Studio checks the exported package and offers a report. Open the export menu and choose PPT 质量审查 to run it again. The report checks editable text, shapes, chart caches and embedded worksheet values, placement, and native motion timing. It does not recalculate spreadsheet formulas. On Windows, a local desktop PowerPoint installation renders the exported slides for comparison with the Studio canvas. If the renderer is unavailable, the missing comparison remains explicit. Select a local PNG or JPEG in the report for a temporary comparison. No reference is automatically approved. Different font rendering and native chart layouts can trigger a visual review even when the data matches. Check motion in slideshow mode.

## Chart compatibility

Both the Windows and Lite packages include all 60 native chart templates. Use **Chart** in the editor toolbar to paste tabular data or import XLSX, CSV or TSV. When upgrading a portable copy, retain the original Workspace. Personal chart styles use browser storage scoped to the local origin. Changing the port or browser profile may change which styles appear. See the [charts guide in Chinese](../../docs/guide.md#charts-图表库) for data layout and PowerPoint export behavior.

## Assistant connection

For the Windows portable edition, run **Start Zuvo Studio.cmd** at the root of the extracted folder. For an installed copy, use the Start menu, desktop shortcut or **Start Zuvo Studio.lnk**. Both entry points start the Node workspace before opening the WebView host. See [Upgrade checks](#upgrade-checks) before changing the launcher or replacing a workspace.

An already signed-in Codex CLI can supply the account. If the CLI cannot open its shared database, the bridge retries once with a local SQLite directory and retains the original account directory. An independent login is available only by explicit user choice.

1. Install and sign in to Codex CLI or DeepSeek Harness separately. For DeepSeek, choose a version that implements [ACP v1 with HTTP MCP](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/acp/acp/README.md).
2. Choose the assistant above the composer and click **Connect**. DeepSeek connects through the signed-in Harness desktop account. If it is unavailable, Studio stops and asks you to sign in. For a separate billing channel choose API Key explicitly. Check the selected assistant and model before sending a task. The returned catalog does not guarantee available credits or permission for every model.
3. Select a slide or objects, describe the edit and send. The Studio Connect button sends one short greeting to Codex on a separate thread without presentation data or editing tools. This uses a model request. Connecting with queued tasks allows those tasks to run. A subsequent selection does not change an active task. The task record distinguishes requested settings and session configuration from confirmed execution.
4. For nonstandard installations, set `ZUVO_DSH_EXE` to the absolute path to `DeepSeek Harness.exe` or a standalone DSH executable before launching Studio. The Windows adapter also detects the CLI, running desktop app, registered install and common folders. A DSH account, CLI and model credits are not bundled.

The DSH bridge launches an isolated local ACP workspace. It limits the built-in DeepSeek connection to the desktop account and restricts its Studio tool endpoint to one project and live job. DSH processes feedback via tool responses and live status. Pending feedback must be acknowledged before completion. A new job uses a fresh session. Use **Disconnect** to close the session after the active task finishes.

## Data and updates

### Local fonts

Open **Design** and choose **Import fonts** under Typography, or select a text box and click its preview. Add TTF or OTF files (up to 128 MiB each). You can try your own text at 32–160 px before applying a face. This changes the preview size only. Fonts are stored under `Workspace/.zppt/fonts` and are available after restarting Studio. A local font is not installed system-wide. If a static regular TrueType face supports editable embedding, the font library offers a separate permission checkbox. Enable it only if you have the rights. Other fonts retain their name in PowerPoint and require installation on the viewing device.

The installation directory contains a separate `Workspace` folder. Back it up before moving or upgrading the application. It contains projects, local templates, assistant state, logs and WebView2 preferences. Uninstall removes application files and retains this folder. Reinstall in the same folder to reuse the workspace. Source installations and existing Studio instances use independent workspaces. The optional local study pack is excluded from the setup. It can be added under `Workspace/.zppt/showcase` on the owner's machine.

Close the copy in the target folder before upgrading or uninstalling. Other portable workspaces can stay open. Setup refuses a portable directory as the installation target. Use **Uninstall.exe** in the installation folder to remove Studio. Setup also attempts to register a per-user entry in Windows Installed apps. If Windows denies registry access you can still launch Studio and use the local uninstaller. The entry in `ZuvoInstall.ini` reports whether registration succeeded.

In Design Hub, connect DeepSeek Harness in the active project to use it for optional template analysis. Review the provider, model, anonymous request text and budget before confirming. Analysis starts a separate session with no Studio tools. Its cache distinguishes the model and reasoning setting. Switching providers requires a new confirmation.

## Rebuild

Run `npm ci --no-bin-links` and `npm test` in a clean checkout. The package uses Node.js v24.18.0 x64 on PATH. In an external tools directory prepare the following fixed build inputs.

- Unpack Microsoft.Web.WebView2 1.0.4370.26 from NuGet into `webview`.
- Unpack Microsoft.Net.Compilers.Toolset 4.14.0 into `roslyn`.
- Download [NSIS 3.0.4.1](https://github.com/electron-userland/electron-builder-binaries/releases/download/nsis-3.0.4.1/nsis-3.0.4.1.7z) as `nsis.7z` and unpack it into `nsis`.
- Put the matching [Node license](https://github.com/nodejs/node/blob/v24.18.0/LICENSE) at `node-v24.18.0-LICENSE.txt`.

Run `./desktop/windows/build.ps1 -ToolsDir <absolute-tools-path> -OutputDir <new-output-folder>` using PowerShell 7. Only the setup executable is needed for distribution. Use `/S /D=<absolute-target>` to install without shortcuts. Silent installation requires an explicit writable target to place the files on the intended drive.


## Upgrade checks

### Preserve Codex sign-in on Windows

On the affected Windows machine, an EXE-first process chain returned OS error 5 during Codex startup even with the same Node executable and matching SHA-256. Switching both `CODEX_HOME` and `CODEX_SQLITE_HOME` to a blank profile then produced a misleading browser login prompt. An unsigned window host can still trigger the original access error when run directly. Keep the user entry point separate.

1. Keep the portable CMD at the top level. Installer shortcuts must launch Node with `desktop/windows/launch.mjs`. Use the system Node from Program Files only when its digest matches the bundled runtime. The launcher falls back to the bundled runtime. Never search the current directory for an executable.
2. Preserve the startup order. Node runs `host.mjs --desktop`, opens the loopback workspace, then starts the window with `--workspace-service`. The window reads the service URL from its parent pipe. Use `--activate` only to focus an existing window.
3. Preserve the existing Codex account on database failures. Only `CODEX_SQLITE_HOME` can be redirected to `Workspace/.zppt/codex-state` automatically. Do not copy auth files, request credentials, sign out, launch a login on failure, or modify machine security settings.
4. Run `npm test`. From a clean extracted copy run `scripts/windows/check-workspace-login.ps1 -Folder <portable-folder>` on a machine with a signed-in CLI. Verify the window's parent is the workspace Node process, an account and non-empty model list load, and no isolated profile, browser login or model turn appears. A test from a dev server alone does not cover the launcher. The account-only check above does not request a model turn. Separately, the Connect button in Studio asks for one tool-free greeting. Verify a nonempty reply, an unchanged revision and no jobs before testing an edit and undo in a disposable presentation.

### When Windows will not reuse a workspace port

An outbound socket can hold the previous port even when no process is listening. Windows can report `listen EACCES` in this case. The desktop host first checks for an existing Studio instance. If the saved loopback port returns `EACCES` or `EADDRINUSE` on listen, retry once on port 0 and use the assigned port for both `server.json` and the window. Explicit CLI ports and file access errors must still fail normally. Leave the other program and Windows port reservations alone.

Run `node --test tests/windows-continuity.test.js` to check both conflicts, the port recorded on disk and the retry limit.

### Preserve local motion studies

The application combines distributable studies in `previews/showcase` with a private pack under `Workspace/.zppt/showcase`. The 1.2.0 regression came from starting with a new, empty Workspace. A fallback tutorial can share an ID with the preferred work while using entirely different artwork and timing.

Keep Workspace on in-place updates. For a new folder, finish the public archive first. On the owner's machine close the destination app and run the following from the source checkout, substituting the actual folders.

```powershell
node desktop/windows/carry-showcase.mjs "F:\Previous\Workspace" "F:\New\Workspace" "F:\New\app"
node desktop/windows/carry-showcase.mjs "F:\Previous\Workspace" "F:\Lite\Workspace" "F:\Lite"
```

The command checks the index, covers, slide counts and referenced media. It rejects conflicting files and copies only the selected studies and media. Keep the private pack out of Git, installers and distributable archives. Open the library and verify the first row, the three city scenes, video, scrubbing and interactive navigation. A clean distribution contains 68 public studies across 65 techniques. Local versions take priority by ID. The full installer ships 24 OFL fonts. The Lite archive ships 18 families, requires Node.js 20 or later and does not require a resource server.
