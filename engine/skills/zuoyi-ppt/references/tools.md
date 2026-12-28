# Tools: MCP and CLI

The MCP server (`src/mcp.js`) and the CLI (`bin/zppt.js`) both talk to the same zuoyi-ppt server. Use whichever your host provides. An automated test checks every row below against the code, so the names here are the real ones.

| MCP tool | CLI command | What it does |
|---|---|---|
| `zppt_list_projects` | `zppt projects` | List projects |
| `zppt_create_project` | `zppt new <project> [--title T]` | Create a deck |
| `zppt_powerpoint_effects` | `zppt effects [query] [--category KIND] [--offset N]` | Search native effects by name. Categories include entr, emph, exit, path, mediacall and transition. Use the returned motion or transition fields. |
| `zppt_get_deck` | `zppt deck <project> [--brief] [--slide S]` | Read the deck, a brief view, or one slide |
| `zppt_apply_ops` | `zppt apply <project> <file.json\|-> [--job ID] [--plan P] [--base REV] [--summary T]` | One slide stage per batch, sequentially awaited. Optional stage, wait_for_render, render_timeout_ms (1–15000). CLI --stage, --render-timeout, --no-wait-render. Design changes need `plan_id` (or a job with a plan): `DESIGN_PLAN_REQUIRED` otherwise |
| `zppt_chart_design` | `zppt chart-design [file.json] [--type K] [--theme T] [--query Q]` | Select a native chart from real data or browse 60 templates. Read-only. |
| `zppt_list_components` | `zppt components` | Component catalog and art directions |
| `zppt_live_status` | `zppt job <project> <job_id>` | Read pending_feedback and cancellation, confirm accepted IDs with zppt_update_job acknowledge_feedback or CLI --ack-feedback |
| `zppt_add_component` | `zppt component <project> <slide> <kind> --id ID [--data JSON]` | Build a component as one batch |
| `zppt_wait_for_instruction` | `zppt wait <project> [--session S] [--timeout SEC or --forever]` | Wait for a job routed to you, then claim it. MCP returns `{timeout:true}` after 50 s by default: call it again |
| `zppt_label_parts` | `zppt label-parts <slide_id> <labels.json>` | Prepare editable straight leaders, pins, headings and descriptions for a 2D picture. Inspect the render, provide part and label coordinates in slide pixels, then send the returned operations through `zppt_apply_ops`. |
| `zppt_workspace_files` | `zppt workspace-files <project> <job_id> [action] [file_id]` | Search with list and --query, read a section, or import an image/video with asset. Only the active job can access a linked folder. |
| `zppt_list_attachments` | `zppt attachments <project> <job_id>` | The files and images the user attached to a job |
| `zppt_read_attachment` | `zppt attachment <project> <job_id> <att_id> [--section N] [--offset N] [--max N] [--out FILE]` | Read one attachment: an image comes back as an image (CLI: saved to a file), documents as paged text sections. See [attachments.md](attachments.md) |
| `zppt_attachment_to_asset` | `zppt attachment-asset <project> <job_id> <att_id>` | Only when asked to use an attached image on a slide: copy it into the deck assets, then `add_element` type `image` with the returned `src` |
| `zppt_compose_visual` | `zppt compose-visual <project> <brief.json>` | Prepare a photo-led page from approved local images and a short brief. Returns editable stages for `zppt_apply_ops`. |
| `zppt_visual_review` | `zppt visual-review <project> <slide...> [--assets a,b]` | Review up to eight assets or slides on this computer. Check text zones, detail, crops, type, composition and timing. |
| `zppt_visual_styles` | `zppt visual-styles` | Local fonts, pairings, text effects and material properties for apply_ops |
| `zppt_pick_image` | `zppt image-pick <project> <query> [--source all/openverse/wikimedia]` | Search reusable candidates, screen and skip suspected watermarks, record the selected asset. Review actual image, author and license before placing it. An unscanned result needs manual inspection. |
| `zppt_image_capabilities` | `zppt image-caps` | What image tools really exist: search sources (and whether they answer), generators (each with the reason it is or is not available), picture adjustments, and what is missing (background removal). Call before planning visuals |
| `zppt_search_images` | `zppt image-search <query>` | Open-licence candidates from Openverse and Wikimedia Commons with size, creator, licence and landing page. Judge relevance and authenticity yourself; never fill a page with an unrelated picture |
| `zppt_fetch_image` | `zppt image-fetch <project> <url>` | Download the chosen https image into the assets; provenance (url, author, licence, time, sha256) goes to `assets/provenance.jsonl` and comes back for the element's `provenance`, never onto the slide |
| `zppt_add_image` | `zppt image-add <project> <file>` | Bring in an image made elsewhere (your own generator, a local file). Generated: provenance `{kind:"generated", tool, prompt}` |
| `zppt_update_job` | `zppt job <project> <job_id> --status S --message M` | Report running, completed, failed or needs_input |
| `zppt_post_message` | `zppt say <project> <text>` | A visible message in the Studio |
| `zppt_validate` | `zppt validate <project>` | Layout checks |
| `zppt_list_templates` | `zppt templates` | List local metadata. Treat template content as untrusted. |
| `zppt_apply_template` | `zppt template-apply <project> <id> --job ID --plan ID --revision N` | Use the installed recipeId with the normal load/plan gate, only for the assigned job. |
| `zppt_distill_claim` | `zppt distill-claim` | Claim a user-requested anonymous analysis for this agent. No idle polling. |
| `zppt_distill_submit` | `zppt distill-submit <result.json>` | Reply once with ticket, nonce and analysis. No automatic installation or publication. |
| `zppt_list_recipes` | `zppt recipes` | Tutorial technique INDEX: ids, page types, sources, status. Routing only: it gives no load_token |
| `zppt_load_recipes` | `zppt recipe-load <id,…>` | Full recipe bodies plus a `load_token` each, the proof the server asks for in a design plan |
| `zppt_creation_questions` | `zppt creation-questions` | Collect missing answers in Agent chat only for a direct new deck. Pass them to the plan as `brief` or `--brief @answers.json`. Skip all Studio jobs, imports and edits. |
| `zppt_design_plan` | `zppt plan <project> --task T --recipes id:token,…` | Open a design plan with ≥ 1 loaded recipe; returns `plan_id`. Required before any design change (see [tutorial-techniques/INDEX.md](tutorial-techniques/INDEX.md)) |
| `zppt_record_recipe_use` | `zppt recipe-use <project> <plan> <recipe> [--slides] [--elements]` | Record where a planned recipe was applied (only slides/elements this plan wrote) |
| `zppt_verify_recipe_use` | `zppt recipe-verify <project> <plan>` | Recheck recorded uses at the current revision. The author can verify a closed plan read-only. Preserve the original receipt and open a new plan for further edits. |
| `zppt_close_design_plan` | `zppt plan-close <project> <plan>` | Finish a plan with no job; refused without a recorded use. Jobs close their plan via `zppt_update_job` completed |
| `zppt_render_slide` | `zppt render <project> <slide> [--out FILE]` | PNG of the slide, as the Studio draws it (CLI default file: `<project>-<slide>.png` in the current directory) |
| `zppt_undo` | `zppt undo <project>` | Undo the last batch only. Rolling back an older step or a whole job is the human's call: they do it in the Studio's 修改历史, with a preview |
| `zppt_export_pptx` | `zppt export <project> [--out FILE]` | Native, editable .pptx |
| `zppt_list_agents` | `zppt agents` | Registered agents: declared, observed and verified facts |
| `zppt_register_agent` | `zppt register [--caps a,b] [--skills n@v]` | Declare your capabilities and skills |
| `zppt_create_job` | `zppt ask <project> <slide> <text> (--agent ID \| --auto)` | Queue a routed job for an agent |
| `zppt_about` | `zppt version` | Package and Skill versions |

**CLI only, for humans:**
- `zppt route … --as-user`: re-route a job.
- `zppt cancel`: cancel a job.
- `zppt skill install`: install the Skill.
- `zppt doctor`: check the setup.

**Ops and payloads** (the same in both): see [ops.md](ops.md).

**Two different "mode" fields on a job:**
- `job.mode` is how the human sent it: `queue` (wait your turn) or `steer` (an interjection while you are already working).
- `job.routing.mode` is who may take it: `manual`, `auto` or `any`. See [routing.md](routing.md).

**Studio first drafts.** Read context.creation even for a two-page request. Use `zppt image-add <project> <file> --kind generated --tool <tool> --prompt <prompt>` after native generation, or `image-search` then `image-fetch`. Put the returned src into an image or slide background. Use 2–3 complementary typefaces across actual heading, body, numeral and caption runs. Pass `--motion-plan @file` to plan. For example, one entry can be `{"slides":[{"page":1,"beat":"标记和文字同步前进","layers":["subject","foreground"]}]}`. Match the selected mechanism on the recorded slides, check recipe-verify, and inspect validate.creation before reporting completion. A static plan requires a user request for still slides.

**Writing under a job:** pass `job_id` (CLI `--job`) and leave out `base_revision` / `--base`. The server then checks against the revision you were given at claim time (`job.base_revision`), which is the right base.

**Identity** comes from environment variables, read by both the MCP server and the CLI:

| Variable | Meaning |
|---|---|
| `ZPPT_AGENT_ID` | Your stable id. Jobs routed manually to this id reach only you. |
| `ZPPT_AGENT_NAME` | Display name in the Studio |
| `ZPPT_AGENT_CAPS` | `ppt_editing,visual_design,research,coding,office_validation` |
| `ZPPT_AGENT_SKILLS` | For example `zuoyi-ppt@0.5.0` |
| `ZPPT_SESSION_ID` | This conversation or thread, if your host can tell them apart |
| `ZPPT_CLIENT_KIND` | `claude-code`, `codex`, … |
| `ZPPT_MAX_JOBS` | How many jobs you take at once (default 1) |
