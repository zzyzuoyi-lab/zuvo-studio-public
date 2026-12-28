# Art direction

An art direction is one token set: colour roles, faces, a type scale, an image treatment and a motion temperament. Components read only these tokens, so the same component, with the same element ids, restyles when the direction changes.

## 1. Default visual approach

- Apple-like restraint and finish.
- Good photography, used large.
- A technical subject, shown with its real material: circuits, instruments, hardware.
- Layered depth: photo, then scrim, then type.
- Motion with a sense of space.
- **Pictures first.** Be good at finding and generating images. Do not draw what can be a picture. Shapes you make yourself are for filling, masking, covering, framing and carrying motion, not a stand-in for a subject.
- **Motion.** A deck gets one default animation from the design library (`theme.motion_recipe`). The generic component pages are layout scaffolding, not something to offer the user as a look.

The user’s brief and audience take precedence over these defaults.

### Applying these choices

Find the moment or object that explains the page. Keep the strongest part of the photograph large enough to recognize from the back of the room. For engineering, show the actual equipment, measurement or part when available. Let the geometry of the subject determine the crop and alignment. A foreground edge can cross a title or frame when the letterforms remain legible. Keep the viewing path clear across all animation states.

Choose a display face by the shape of its letters at presentation size. Use a different, quieter face for explanations and give numbers enough space to change. A small title, awkwardly framed photograph and rows of equally weighted labels rarely communicate a hierarchy. Remove weak labels before reducing the font size. Use restrained color, material, light and shadow to separate layers.

Carry this same care through video, buttons, simulations and reset controls. For motion-led subjects or audience interaction, follow [film and interaction guidance](film-and-interaction.md).

### Opening review

For a cover or a new first impression, do this during design. Keep these decisions in the work process. Do not put the checklist on the slide or ask the user to art-direct routine choices.

1. Find the defining moment. For a rescue, the instant someone hears a call tells more than a distant planet and a signal diagram. For a product, show the useful action or its result. For a landscape, a roof edge can frame the actual view. For a data or type-led opening, start with the decisive comparison or the shape of the words. Use the material the brief permits.
2. At thumbnail size, mentally hide the effects, labels and buttons. Can a viewer recognize the subject and read the title? If the scene disappears, change the moment, scale, crop or placement first. Fit the title to the direction of a gaze, a horizon, a silhouette or the open space. Change the type's weight, spacing and rhythm before adding surface effects. A restrained opening can stand on type and a single image.
3. When depth helps, compare the frame with and without the foreground. Let a real edge pass in front of a supporting line or the margin of a word. Remove it if it competes with the action, a character stroke, a number or a control. For a moving image, check where the edge crosses during playback. Keep an editable headline when required. If using separate transparent lettering, check every glyph against the supplied copy, mark the image as `role:"inscription"` and disclose the edit limit. Keep the scene, type, foreground and controls independent.
4. In an interactive opening, use the [interaction checks](film-and-interaction.md#design-the-interaction-while-authoring). Review the actual slide with `zppt_visual_review`, `zppt_render_slide` and `zppt_validate` when available. Look for `cover_warnings` on edits and `COVER_FOCUS` or `COVER_HIT_AREA` in the review, even when `ok` is true. Inspect the actual result before changing anything. A successful link check cannot decide whether an image carries its meaning. When a shot or control fails, fix it and replay the affected path. If no visual tool is available, use the available layout evidence and say which visual or playback checks remain untested.

## 2. The three directions in the component library

The user can pick one in the Studio (设计库 → 风格方向, shown as real pages). Then `theme.direction` names it and `theme.type` / `theme.colors` carry it: use that direction for components (`direction`) and new pages unless the request says otherwise. A user's pick is intent, not a cage: you still choose layout, imagery and motion. 设计库 → 动画 sets the deck's animation (`theme.motion_recipe`, motion.md §6.5); its 写进要求 button adds `用教程动画 <id>` to the request — load that recipe.

| | 铜夜 `copper-night` | 白台 `bench-white` | 深场 `deep-field` |
|---|---|---|---|
| Idea | A workshop at night: warm dark, copper light | The lab bench: grey paper, measured hairlines | Depth: near-black, things fall away into dark |
| Background / surface | `15120F` / `211C17` | `EEF0EE` / `FFFFFF` | `070B12` / `0F1622` |
| Ink / muted | `F1ECE3` / `A89F92` | `15181C` / `59616B` | `EEF3FA` / `8D99AB` |
| Accent (one thing per page) | copper `D08A4E` | probe yellow `E8B500` (fills only; never text) | cold light `8FD3FF` |
| Second colour (data, quiet) | patina `7FA7A0` | channel cyan `0B8FAD` | steel `6F8FB0` |
| Display face | Century Schoolbook / 华文中宋 (STZhongsong) | Bahnschrift / 微软雅黑 | Segoe UI Light / 微软雅黑 Light |
| Numerals | Century Schoolbook | Bahnschrift | Segoe UI Light |
| Images | warm close-ups that fade into the dark | real detail, hard crops, no scrims | full-bleed images that fall away into darkness |
| Motion | `rise` + `settle`, 700 ms, hero 1.6 s | `fade` + `wipe`, 450 ms | slow `settle` + `rise`, 900 ms, hero 2.2 s |
| Fits | personal story, a keynote talk | engineering review, specs, status | data with a point of view, vision |

Sample decks: `node scripts/build_showcase.mjs`, then open `/showcase`. Tokens: `src/components/directions.js`.

## 3. Colour roles (every direction defines all of them)

| Role | Use | Never |
|---|---|---|
| `bg`, `surface` | page; panels that need to separate | panels on every page |
| `ink` | titles, body | — |
| `muted` | captions, notes, sources, any small secondary text | — |
| `faint`, `line` | hairlines, inactive marks, bars that carry no text | **text** (it fails contrast) |
| `accent` | fills: the one bar, node or rule that is the point | large areas; text on light backgrounds |
| `accentInk` | accent-coloured **text** | — |
| `accent2` | the second data series, quiet structure | competing with the accent |
| `onAccent` | text placed on an accent fill | — |

- About 60 % neutral, 30 % second colour or imagery, 10 % accent.
- **Colour carries meaning, so keep the mapping across the deck.** If 800 V is the accent on page 3, it is the accent in the page 5 chart.
- Text contrast is at least 4.5 : 1, or 3 : 1 for text 24 px and larger. `validate` blends shape opacity before it measures. Text on a photo needs a scrim (§5).

## 4. Type

| Role | copper / bench / field (px) |
|---|---|
| Display (covers) | 76 / 72 / 84 |
| H1 (chapter, statement) | 46 / 42 / 48 |
| Page title | 36 / 34 / 36 |
| Lead | 24 / 23 / 24 |
| Body | 20 / 19 / 20 |
| Small (sources, notes) | 15 / 15 / 15 |
| Numeral token (KPI hero ×1.2, chapter ×1.45) | 132 / 128 / 150 |

- One display face and one text face per deck. Show hierarchy through size and weight, not through more faces.
- The PPTX keeps the Windows face names. The HTML preview maps each one to the closest local face (`studio/render.js`, FALLBACK).
- Latin display faces fall back to the CJK display face when the text contains Chinese. Components do this automatically.
- Keep the unit as a separate, smaller run next to the number: `833` + ` A`. Never fuse it into the value string.

## 5. Images

- **Use a photo only if it is the subject.** In this project that means the user's own lab, hardware and data-center photos. Never use stock filler.
- **Resolution.** Source pixels should be at least the displayed size on a 1280 × 720 stage. The lab photos are 571 × 285, so they go in small slots (strips, mosaic side cells); a 640 × 560 hero would upscale them about 2×.
- **Scrims, not boxes.** Readable text on a photo comes from a gradient scrim (`scrim()` in `src/components/png.js`) on the text side. Do not put a semi-transparent rectangle behind the text.
- `focus` tells a component where the photo's subject is, so the title goes on the calm side.

### 5.0 Pictures before drawings (mandatory)

Match the source to the subject. Respect explicit restrictions on imagery and sources. For real places and other real-world scenes, prioritize online photo research where allowed. Compare candidate photographs before choosing. Never advance to a generated substitute for a missing documentary photograph.

1. **Check supplied files** when authorized. Preserve an explicit choice of photograph.
2. **Search the open web**: `zppt_search_images` (Openverse + Wikimedia Commons, commercially reusable by default). Try 2–4 queries in English and in the subject's own terms (species names, instrument models, place names) before giving up. Favor licensed photographs whose awards or selection can be verified in an organizer's record. Keep the author, original source, license and supporting record in provenance. Do not infer permission from an award or a win from a selection.
3. **Generate** with an image tool in your own environment (mood, texture, scenes no photo can show). Bring the file in with `zppt_add_image` + provenance `{kind:"generated", tool, prompt}`. Never generate evidence, data, real people or logos.
4. **Draw** only when 1–3 cannot work, or when the job is structural: masks and stencils (mask-hole, digit stencil, cut-out windows), scrims, fills (`slide-bg`, gradients), frames, tracks and paths for motion, chart marks. A drawn shape never stands in for a photo of the subject.

A page made only of drawn shapes and text needs a reason in the design plan (`gaps`: "no usable picture: …"). A wrong picture is still worse than none: judge relevance and resolution.

### 5.1 Finding, making and treating pictures (APP-018)

1. **Ask what exists first.** `zppt_image_capabilities` lists the search sources and whether they answer, every image generator with the reason it is or is not available, the picture adjustments, and what is missing. If it says no generator, do not say you generated anything.
2. **Real subjects get real pictures.** People, labs, hardware, places, specimens, events: search (`zppt_search_images`, Openverse + Wikimedia Commons, commercially reusable by default) or use the user's files. Judge each candidate for relevance, authenticity, resolution (≥ the displayed size) and calm space for text. A wrong picture is worse than none.
3. **Generated pictures only for mood and texture**, never as evidence, never for charts, data, text, logos or real people. If your own environment has an image tool, generate there and bring the file in with `zppt_add_image` + provenance `{kind:"generated", tool, prompt}`.
4. **Fetch, then place.** `zppt_fetch_image` stores the file and returns `provenance` (page, author, licence, time, sha256); copy that onto the image element's `provenance`. Never put the credit on the slide.
5. **Treat in the deck, not in a photo editor.** Every adjustment is a native PowerPoint picture setting, so it stays editable after export:

| Need | Field | PowerPoint |
|---|---|---|
| Frame the subject, drop dead space | `crop {l,t,r,b}` (fractions of the source) | 裁剪 |
| Push a busy photo back behind text | `brightness` −0.3…−0.6, maybe `contrast` −0.2 | 图片校正 |
| Make mixed sources one family | `duotone [dark, light]` from the theme (ink → accent) or `grayscale` | 颜色 → 重新着色 |
| Drop a flat white/black backdrop | `transparentColor` | 设置透明色 |
| Round or circular frame | `clip` ellipse / roundRect / custom | 裁剪为形状 |
| Fade the edges into the page | `softEdge` | 柔化边缘 |
| Parallax depth | `layer` background/subject + motion | 动画 |

Background removal of a real subject (cut-out) needs a segmentation model; none is installed, and `transparentColor` only removes one flat colour. Say so instead of faking a cut-out with a shape.

## 6. A new direction (when a brand or brief needs one)

1. Name its idea in one line, taken from the subject's own world (the copper, the bench, the depth). A mood word is not an idea.
2. Fill every role in §3, then check contrast with `validate` on a test page.
3. Pick a motion temperament: the effect pair, the base duration and the hero duration.
4. Build the cover and one data page in it next to an existing direction, and let the human compare the two.
5. Add it to `DIRECTIONS` only after the human has picked it.

Avoid the generic defaults: cream + terracotta, near-black + acid green, rounded SaaS cards with soft grey shadows, all-caps eyebrow labels above every heading, gradient washes as decoration.

## Type: family, weight, pairing (APP-020)

Type is part of the composition, not a dropdown. Every deck names its type system before the first slide and keeps to it (at most three families; `TOO_MANY_FONTS`).

- **Roles.** Display (cover, chapter, hero numbers), title, body, numerals, notes. Give each role a family *and a weight*; hierarchy comes from size + weight + colour together, not size alone.
- **Name it once in the theme.** `set_deck {theme: {type: {heading, body, numeral, caption}}}`, each `{face, weight}`; then give text `textRole` (heading / body / numeral / caption) instead of repeating `fontFace` on every element. A role-tagged element follows the theme when the user switches the type system in the Studio (设计 → 字体系统); an explicit `fontFace` / `fontWeight` still wins. Each art direction (`themeFor`) carries a full type system; the Studio offers the pairings below as presets.
- **Weight is a field.** Set `fontFace` to the family and `fontWeight` to 100–900. PowerPoint only knows bold on/off, so the exporter writes the family's named face for other weights (微软雅黑 300 → `Microsoft YaHei Light`; Segoe UI 600 → `Segoe UI Semibold`; 思源黑体 500 → `Source Han Sans SC Medium`) and import maps them back. Only weights the family has are offered (`studio/fonts.js`); the nearest is used otherwise.
- **Faces that open on a normal Windows PC** (no install): 微软雅黑 300/400/700, 等线 300/400/700, 华文中宋, 宋体, 楷体, 仿宋, Segoe UI 300/350/400/600/700/900, Bahnschrift 300/350/400/600/700, Century Schoolbook, Georgia, Arial. 思源黑体 / 思源宋体 need installing: use them only when the user's machine has them, and say so.
- **Pairings that work** (CJK display / CJK body / Latin + numerals):
  - Quiet technical: 微软雅黑 300 display, 微软雅黑 400 body, Segoe UI 300 numerals at 120–150 px.
  - Editorial / heritage: 华文中宋 display (no bold; contrast comes from size), 等线 300 body, Georgia numerals.
  - Engineering / data: Bahnschrift 600 for labels and numbers, 微软雅黑 400 body, 等线 300 captions.
  - Classical Chinese subjects (诗人、书画): 楷体 or 华文中宋 for quotes and names, 宋体 / 等线 300 for running text; never a geometric sans for a poem.
- **Rules.** Large display text goes light (300) or regular, never bold at 60 px+ unless the direction is deliberately heavy. Body 400; emphasis by weight (600/700) or colour, not by a second family. Numbers get their own family/weight and tabular alignment. Letter-spacing and line height follow the size: display ≈ 1.05–1.15, body ≈ 1.4–1.6.
