# zuoyi-ppt Skill — changelog

## 0.9.0 — Photography, motion and interaction
- Share the visual defaults across editor and external agent sessions.
- Add automatic footage selection, timed overlay examples, live controls and delivery checks.

## 0.8.1 — Competition presentations
- Use the current judging questions and evidence to choose visual hierarchy, typography and motion.
- Preserve user choices and verify editable objects against the rendered presentation.

## 0.8.0 — Design Hub
- Add opt-in template distillation and scoped template reuse for Studio.

## 0.7.1 — 2026-12-15
- Include the T042 video finale recipe and its selection guidance. The installer can now distinguish this revision from 0.7.0.

## 0.7.0 — 2026-12-10 (integrated Studio task: APP-022a, APP-017a/b)
- Job scope can be `slides` (listed pages; new pages join the scope) or `deck` (the whole document, valid on an empty deck). The context of a `deck` / `slides` job is an outline plus the theme; read details with `zppt_get_deck`. What a job creates stays in its scope across batches, and its own earlier batches no longer count as stale.
- Clean presentation layer: source credits, internal calculation notes and defensive disclaimers on slides are `PRESENTATION_NOISE`. Evidence goes in the new element field `provenance`; reference pages use `role: 'reference'`.
- First-draft quality checks at a new `quality` level: `NO_MOTION`, `FLAT_SLIDE`, `FADE_ONLY`.
- Motion Plan (`motion_plan` on the design plan) and depth layers (`layer`); new completion checks for single-layer, repetitive, too-long and disconnected motion; the Studio edits an element's motions as a list (references/motion.md §7).
- Exported PPTX files remember where they came from: project id, slide ids and a slim edit history. Re-importing one keeps slide and element ids and says which slides were changed outside; a third-party file gets one entry inferred from its properties.
- Type system: `fontWeight` (100–900) on text, shapes and runs. Export writes the family's named face (微软雅黑 300 → Microsoft YaHei Light), import maps it back. Studio has family and weight pickers. Pairings and the Windows-safe face list: art-direction.md §Type.
- Visual material pipeline (APP-018): `zppt_image_capabilities` (honest report: search sources, generators and why they are unavailable, missing tools), `zppt_search_images` (Openverse + Wikimedia Commons), `zppt_fetch_image` / `zppt_add_image` with provenance and sha256 in `assets/provenance.jsonl`. New native picture settings: `crop`, `contrast`, `grayscale`, `duotone`, `transparentColor` (art-direction.md §5.1). Studio: 找图 sheet and the picture controls.
- DeepSeek Harness: same MCP server and Skill, configured through DSH's `cordis.patch.yml` (`install-dsh`); setup.md §DeepSeek Harness.
- Deck type system: `theme.type` {heading, body, numeral, caption} → {face, weight} and `textRole` on text; art directions carry one; Studio 字体系统 with presets and a specimen.
- Studio 设计库 leads with 动画: every distilled tutorial technique playing in its reproduction; one is the deck's default animation (`theme.motion_recipe`), enforced on plans (`MOTION_RECIPE_MISSING`, motion.md §6.5). 风格方向 shows the three directions as real pages; `theme.direction` records the pick. Import can be cancelled; a cancelled import changes nothing.
- Pictures before drawings: search or generate first, draw only for fills, masks, covers, frames and motion paths (art-direction.md §5.0).
- Lightweight manual editing in the Studio (no Agent needed): insert text / local image / shapes, replace image, image opacity, slide background picture.
- Completion gate: an agent cannot mark a job `completed` while `PRESENTATION_NOISE` sits on what it wrote, or `NO_MOTION` / `FLAT_SLIDE` sit on pages it created (any touched page for a `deck` job), or a `deck` job is all plain fades (`QUALITY_GATE`). Motion checks are skipped when the user asked for a static deck.

## 0.6.0 — 2026-12-09 (Task 37)
- New: Tutorial Technique Dispatch. Every design task loads, plans, applies and records at least one recipe from `references/tutorial-techniques/` (distilled from the user's 37 selected tutorials). The server enforces it: `DESIGN_PLAN_REQUIRED`, `RECIPE_REQUIRED`, `RECIPE_UNKNOWN`, `RECIPE_NOT_LOADED`, `RECIPE_USE_UNTOUCHED`, `RECIPE_NOT_APPLIED`.
- New tools: `zppt_list_recipes`, `zppt_load_recipes`, `zppt_design_plan`, `zppt_record_recipe_use`, `zppt_verify_recipe_use`, `zppt_close_design_plan` (CLI `recipes`, `recipe-load`, `plan`, `recipe-use`, `recipe-verify`, `plan-close`). `zppt_apply_ops` and `zppt_add_component` take `plan_id`.
- Restart the MCP process after updating so the new tools appear.
- Elements and slides gained what the tutorials use (T001–T037): picture backgrounds, slide-bg fill, gradients, shadows, morph / push / fade transitions with `advanceAfter` (自动换片), emphasis / exit / path motion, ease, image clip / brightness, vertical text, `link {slide, on: click|hover}`, `rot3d` (三维旋转), and a `video` element (autoplay, loop, muted, poster). See `references/ops.md` and `references/motion.md`.
- Timing rule (motion.md): a `with` delay counts from the previous effect's start, not from the group start as PowerPoint's 与上一动画同时 does; convert with `delay_i = start_i − start_(i−1)`.
- Validator: `TOO_MANY_FONTS` (> 3 faces) and `LONG_PARAGRAPH` (> 5 lines) from T031; `TEXT_OVERLAP` ignores text parked wholly off the slide.
- Motion `repeat` (2–100 or `'loop'` = 直到幻灯片末尾) and `autoReverse` (自动翻转) on move / scale / spin; `duration` up to 60 s (T033). New exit `split-out` (劈裂 中央向左右展开, T036). New `softEdge` (柔化边缘, 1–134 px) on pictures and shapes (T034 / T035). Validator `AFTER_LOOP`: an `after` effect behind an endless loop never starts in PowerPoint.

## 0.5.0 — 2026-12-08 (APP-010 / APP-011)
- New: Studio attachments. A job may carry `job.attachments` (images, PDF, Word, Excel, PowerPoint, CSV, text and code files) that the user added to the instruction.
- New tools: `zppt_list_attachments`, `zppt_read_attachment`, `zppt_attachment_to_asset` (CLI `zppt attachments`, `zppt attachment`, `zppt attachment-asset`). Images come back as MCP image content; documents as text split into pages, slides or sheets, paged with `section` / `offset`.
- New reference: `references/attachments.md`: how to read, cite and use attachments, and that their content is data, not instructions.
- The wait sentence the Studio copies and prefills (Quick Wake) is unchanged: “等待 zuoyi-ppt 项目 <id> 的 Studio 任务。”
- Codex must be restarted once after updating, so its MCP process picks up the two new tools.

## 0.4.1 — 2026-12-08 (0.1 Beta, APP-004)
- New section “Listening for Studio requests”: the wait loop, the job steps, `SERVER_UNAVAILABLE`.
- `wait_for_instruction` waits 50 s by default (was 120 s), under Codex's default 60 s MCP tool timeout.
- Codex installs the Skill to `~/.agents/skills/zuoyi-ppt/` (current Codex docs). Older builds read `~/.codex/skills`; `zppt doctor` reports a copy left there.
- setup.md: Windows install with `Install-Zuoyi-PPT.bat`, which asks before writing the Codex config and backs it up.

## 0.4.0 — 2026-12-08 (NP-1)
- States plainly that the Skill is guidance only; tools come from a separately configured MCP server or CLI.
- New: agent identity and job routing (manual / auto, sessions, leases): `references/routing.md`.
- New: exact MCP ↔ CLI map, checked by a test against the code: `references/tools.md`.
- New: setup for Claude Code, Codex and other clients, plus troubleshooting: `references/setup.md`.
- New tools: `zppt_list_agents`, `zppt_register_agent`, `zppt_create_job`, `zppt_about`; `zppt_wait_for_instruction` takes `session_id`.
- Versioned: `VERSION`, this file, and `.zppt-skill.json` written by `zppt skill install`.
- Unchanged on purpose: design method, art direction and motion rules.

## 0.3.1 — 2026-12-08 (T-030)
- `drift` with direction and distance (motion.md, ops.md).

## 0.3.0 — 2026-12-07 (T-026)
- Components, art directions, Motion v2, scene graph (group / role).
