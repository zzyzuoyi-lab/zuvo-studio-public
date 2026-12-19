# Ops reference

Stage: **1280 × 720 px** (exports as 13.333 × 7.5 in; font px × 0.75 = pt). Colors are 6-digit hex without `#` (a `#` is accepted). A batch is `{"ops":[...]}` and is applied atomically as one revision.

| op | fields |
|---|---|
| `add_slide` | `slide_id?`, `index?`, `title?` (outline name, not drawn), `background?`, `transition?`, `notes?` |
| `set_slide` | `slide_id`, `props:{background?, transition?, notes?, title?}` |
| `move_slide` / `delete_slide` | `slide_id`, `index` |
| `add_element` | `slide_id`, `index?` (z-order), `element:{id?, type, x, y, w, h, …}` |
| `update_element` | `element_id`, `props:{…}` (`null` removes a field), `z?` (new z-index) |
| `delete_element` | `element_id` |
| `set_deck` | `props:{title?, theme?}` |

Common fields: `x y w h rot name locked motion group role morph provenance`.
- `motion` = `{effect, trigger?: after|with|click, delay?: 0–600000 ms, duration?: 100–60000 ms}`, or an **array of 1–128** such objects (several effects on one element, e.g. grow + spin + fade out); see motion.md. `move` / `scale` / `spin` also take `repeat?: 2–100 | 'loop'` (计时 → 重复; `'loop'` = 直到幻灯片末尾, PPTX `repeatCount="indefinite"`) and `autoReverse?: true` (效果选项 → 自动翻转, PPTX `autoRev="1"`; one pass then takes twice the duration).
  - Use `zppt_powerpoint_effects` or `zppt effects` to search the native PowerPoint catalog. Keep imported `native` and `fromStart` data intact when changing only the timing of an effect. Remove `native` if changing the effect ID. GLB and media effects require a model and a video respectively. Browsers approximate native playback.
  - For paragraph builds set `paragraph` to the zero-based index within the object's text. For an object-triggered effect set `clickTarget` to an element ID on the same slide and `trigger` to `click`. Preserve the trigger when duplicating a slide by remapping both IDs.
  - Entrance: `fade|rise|drift|fly-up|fly-down|fly-left|fly-right|settle|wipe-right|wipe-left|wipe-up|wipe-down|zoom`.
  - Emphasis: `scale` (`scale?` 0.05–20, default 1.5 = 放大/缩小), `spin` (`angle?` ±3600°, default 360 = 陀螺旋).
  - Exit: `fade-out` (淡化退出; the element is hidden afterwards).
  - Path: `move` (`direction?` up/down/left/right, default right; `distance?` short/medium/long or 8–1600 px, default long; default 1000 ms) = 直线动作路径. Or `path` instead of direction/distance: a curve `M 0 0 C … / L … / Q …` in stage px relative to the element's start = 自定义路径 (roads, rivers, timelines; PPTX native animMotion path).
  - `move`, `scale`, `spin` take `ease?: decel|linear|smooth` (default decel; spin default linear). `linear` = PowerPoint 平滑开始 0 + 平滑结束 0 (progress bars, conveyor motion); `smooth` = PowerPoint's default 50 / 50, and PowerPoint's own default for a 动作路径 — when reproducing a PowerPoint-made motion, write `ease:'smooth'` unless the footage shows otherwise. The presenter uses PowerPoint's exact accel / decel curves, and every fade (`fade`, `fade-out`, the fade inside `rise`/`drift`/`settle`/`zoom`) is linear like PowerPoint 淡化, so the browser preview and the exported PPTX move the same.
  - Only entrances start hidden; emphasis, exit and path elements are visible from the start.
  - PPTX imports assign `order` on each effect to keep the source timeline independent of drawing order. Preserve this field when editing an existing imported effect. Effects without an order follow the imported sequence in slide element order.
  - `drift` only: `direction?: up|down|left|right` (where it travels; default `up`) and `distance?: short|medium|long` or 8–640 px (default `short`). Example: `{effect: 'drift', direction: 'right', distance: 'long'}`.
  - A drift without `duration` gets one from its distance: 500 ms at 24 px, up to 1,000 ms at 320 px or more.
- `group` = the component instance, `role` = the element's job in it; both are ids. See scene-graph.md.
- `morph` = pairing key for the 平滑 (Morph) transition: an element with the same `morph` key on the previous slide travels, resizes, turns and recolours into this one. Unique per slide (`DUPLICATE_MORPH`). Exported as the PowerPoint object name `!!key`.
- `provenance` = research-layer evidence, never drawn: `{kind: photo|generated|procedural|user|data|quote, source, url, author, license, retrieved, sha256, tool, prompt, note, claims[]}`. Put picture credits, data sources and generation prompts here instead of on the slide (`PRESENTATION_NOISE`). `role: 'reference'` marks text on a reference page the user asked for.

**Slide fields.**
- `background` = hex colour, or `{image: assets/<file>|data:…, color?}` (picture fill, cropped to cover; `color` = the dominant tone, used for contrast checks).
- `transition` = `{kind: fade|push|morph, duration?: 100–600000 ms (morph default 1500, else 700), direction?: left|right|up|down (push only), advanceAfter?: 0–600000 ms}`. Morph exports as native 平滑 with a fade fallback. `advanceAfter` = 换片方式 → 设置自动换片时间 (`advTm`): the slide moves on by itself once its build has played and this time has passed (a click still advances). Chain morph slides with it for a turntable or carousel that keeps turning (T026).

**Paint fields (shape).**
- `fill` = hex, `'none'`, `'slide-bg'` (幻灯片背景填充: the shape shows the slide background behind it, the window / glass-pane trick; needs a picture or textured background to read), or a gradient `{type: linear|radial, angle?: 0–359 (linear, default 90 = top→bottom), stops: [{color, pos 0–1, opacity? 0–1}] (2–10)}`. Text boxes take only hex/none.
- `shadow` (shape, image) = `{color?, opacity? 0–1, blur? px, distance? px, angle? °, size? 0.5–2}`. PowerPoint 外部阴影: 透明度 = 1 − opacity, 大小 = size, 模糊 / 距离 in px (pt × 4/3).
- `opacity` on images (图片透明度).

| type | fields |
|---|---|
| `text` | `text` (`\n` = paragraph) **or** `runs`, `fontSize`, `fontFace`, `fontWeight` (100–900, steps of 50; see art-direction.md §Type), `textRole` heading/body/numeral/caption (takes face and weight from `theme.type`), `bold`, `italic`, `underline`, `color`, `align` left/center/right/justify, `valign` top/middle/bottom, `lineHeight`, `padding`, `fill`, `bullets`, `vertical` (竖排: columns right→left, each paragraph one column; valign top = right edge; PowerPoint eaVert) |
| `shape` | `shape` rect/roundRect/ellipse/triangle/rightArrow/chevron/hexagon/diamond/custom (`path`), `fill` (hex / none / slide-bg / gradient), `lineColor`, `lineWidth`, `radius`, `opacity`, `shadow`, plus every text field (text sits inside the shape, centered by default) |
| `line` | from (x,y) to (x+w, y+h); `flipV` goes from bottom-left to top-right; `color`, `width`, `dash` solid/dash/dot, `arrowEnd`, `arrowStart` |
| `image` | `src` = `data:image/...;base64,…` or `assets/<file>` (upload with `zppt asset`), `fit` contain/cover/stretch, `alt`, `opacity`, `shadow`, `clip` ellipse/roundRect/custom (裁剪为形状; `radius` for roundRect, `path` for custom: avatars, notched thumbnails, picture-in-circle), `brightness` −1..1 (图片校正 亮度: −0.5 = −50 %, darkens back layers for depth), `contrast` −1..1 (对比度), `crop` `{l,t,r,b}` fractions cut from each source edge (裁剪; replaces `fit`), `grayscale` true, `duotone` `[dark, light]` (重新着色), `transparentColor` hex (设置透明色), `provenance` (see SKILL.md). All export as native picture settings |
| `video` | `src` = `assets/<file>.mp4` (also m4v / webm / mov; upload with `zppt asset`, up to 200 MB), `poster?` (cover image, like an image `src`), `fit` cover (default) / contain / stretch, `loop?` (循环播放，直到停止), `muted?` (default muted; `false` = 有声), `opacity`, `alt`. Plays by itself with the slide (PowerPoint 开始: 自动): exported as an embedded movie with `playFrom(0)` at slide start and a `p:video` media node (loop / mute). Use for a moving background, picture-in-picture or a shot seen through a cut-out (T027, T029, T030). |
| any element | `link: {slide: '<slide id>', on?: 'click' \| 'hover'}` — jumps to that slide while presenting (PowerPoint 动作 → 超链接到 幻灯片; `on: 'hover'` = 鼠标悬停, exported as `hlinkHover`). Thumbnails, tabs, menus. A missing target is a `BROKEN_LINK` error. |
| any element | `rot3d: {x?, y?, perspective?}` — 三维旋转 with 透视: `x` = X 旋转 (turn about the vertical axis), `y` = Y 旋转 (tilt), degrees −360..360; `perspective` = 视角 1–120° (default 45). Exported as `<a:scene3d>` with a perspectiveFront camera, so 平滑 turns it in 3D. Faces of a prism or carousel, tilted cards (T026). |
| `table` | `rows` string[][], `header` (first row styled), `fontSize`, `color`, `headerFill`, `headerColor`, `borderColor`, `colW` px[] |
| `chart` | `chartType` pie/doughnut/column/bar/grouped/stacked/line/area/radar/scatter/bubble/waterfall, `chartTheme` consulting/editorial/swiss/future/academic, `categories` string[], `series` [{name, values number[], sizes? number[]}], `colors`, `title`, `unit`, `sizeTitle` (bubble area and unit), `showLegend`, `showValues`, `fontSize`, `fontFace`, `chartBackground`, `lineWidth`, `barRatio`, `holeSize`, `highlight` (0-based), `yMin`, `yMax`. See charts-tables.md. |

**Rich text (`runs`).** For mixed styling inside one box, send `runs: [{text, bold?, italic?, underline?, color?, fontSize?, fontFace?, fontWeight?}]` instead of `text`. A `\n` inside a run starts a new paragraph (and a new bullet when `bullets` is on). Run fields override the element's own style. `text` is then derived for you; do not send both. Sending plain `text` later replaces the runs and their formatting. Example card: `runs: [{"text":"标题","bold":true,"fontSize":30},{"text":"\n正文说明","fontSize":24,"color":"57606A"}]`.

**Components.** `add_component` (MCP) / `zppt component` (CLI) builds a whole component and applies it as one batch; see components.md.

Every element becomes a native PowerPoint object (text box, preset shape, picture, table, chart). The element id is used as the PowerPoint object name.

Errors you should handle: `STALE_REVISION` (re-read and re-plan), `SCOPE_VIOLATION` (ask the human), `LOCKED`, `NOT_FOUND`, `INVALID_OP` (fix the field named in the message), `DUPLICATE_ID`.

## Type effects and material recipes

Use `zppt_visual_styles` or `zppt visual-styles` for available props, use cases and pairings. Copy a pairing's type map into theme.type and assign textRole to elements. For decorative titles keep a short phrase, check actual strokes and use a regular body face. Handwriting, narrow slanted display faces and outlined lettering have different optical widths. Do not synthesize bold or italic on a single-weight font unless requested.

- Text or text in a shape takes `letterSpacing` in px (−12..100), `textFill` (hex, gradient or none), and `textOutline:{color,width}` (0 < width ≤ 24 px). These affect the glyphs. Shape fill and line remain independent. Hollow letters use none plus a visible textOutline. Use one of outline, aurora, gilded, bright, copper on the focal text only. Keep local run colours for plain text, as a uniform effect covers them.
- Use `surfaces.paper` for a soft card, `surfaces.ribbon` for a continuous custom curve, and `surfaces.enamel` or `surfaces.prism` for thickness and perspective. Shape depth is in px (0..100). Pair it with rot3d and a coherent light direction. The Studio preview approximates Office lighting.
- Frosted windows require an aligned duplicate of the underlying image. Add the cropped image with blur (0..100 px) and clip roundRect, then the glass tint above it. Keep text separate. The inspector builds both objects as a single undoable step. The crop is fixed, so rebuild it if the underlying image moves. A translucent rectangle alone does not blur an image.
- Embedded text remains editable. Export adds whole fonts only for bundled faces used in the slides. The presentation may grow by several MB per CJK face. Check the actual player, including fallback for glyphs outside a font's coverage.
