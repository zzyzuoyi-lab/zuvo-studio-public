# Motion

Motion exists to explain something: order, cause, scale, a reveal, or where to look next. If the audience would learn nothing from seeing it move that they would not learn from the still, leave it out.

## 1. The model

Every animated element carries `motion: {effect, trigger, delay, duration}`. `studio/motion.js` builds the shared timeline for the HTML presenter and PPTX exporter. Imported effects carry `motion.order` in source timeline order. Other effects follow in element (z) order.

- `after` (default): starts when everything before it in the group has ended.
- `with`: starts with the previous effect, plus `delay`. Use it for cascades.
  - **Converting PowerPoint timings:** in PowerPoint every 与上一动画同时 delay counts from the shared start of the group; here a `with` delay counts from the *previous effect's* start. Write `delay_i = start_i − start_(i−1)` in element order (T029: 0 / 0.8 / 1.25 / 1.5 s → `delay` 0 / 800 / 450 / 250). Effects that must start together on two elements cannot be split if the first element already has a later effect: merge them into one element or reorder.
- `repeat` / `autoReverse` (move, scale, spin): a looping background — a mask plate turning `{effect:'spin', duration:20000, repeat:'loop', trigger:'with'}` over a picture breathing `{effect:'scale', scale:0.9, duration:2000, repeat:'loop', autoReverse:true, trigger:'with'}` (T033). A loop keeps running after later clicks, until the slide ends. Never put an `after` effect behind a `'loop'` in the same click group: PowerPoint never starts it (validate warns `AFTER_LOOP`); use `with` + `delay`, or a `click`.
- `click`: opens a new group that waits for the presenter.
- Initial state: anything with motion is hidden until its effect starts. Anything without motion is there from the start.
- Targets are element ids (stable), never indexes.
- PPTX import converts recognized whole-object effects to this same model. The import report identifies unsupported effects and unresolved targets by original slide and object.

## 2. Effects

| Effect | Shows | HTML | PowerPoint (native) |
|---|---|---|---|
| `fade` | quiet arrival: captions, sources, labels | opacity | Fade (preset 10) |
| `rise` | the next point arrives, with lift | opacity (first 45 %) + 24 px up (full duration) | Float In (42): fade over 45 % + `ppt_y` from `#ppt_y+.033`, decelerating |
| `drift` | an arrival with a direction and a distance (below) | opacity (first 45 %) + travel along `direction` | up: Float In (42) · down: Float Down (47) · left / right: Fly In from the right (2/2) / left (2/8); fade over 45 % + `ppt_x`/`ppt_y` offset, decelerating |
| `fly-up` | a strong entrance from below the slide | opacity + 48 px up | Fly In from bottom (2/4) |
| `settle` | depth: something lands into place; slow on a photo | opacity (first 45 %) + scale 108 % → 100 % | Zoom (53/16) from `#ppt_w*1.08`, decelerating, plus a 45 % fade |
| `wipe-right` / `wipe-left` | a reveal along the reading direction: bars, lines, panels | clip-path | Wipe (22) from left (8) / from right (2) |
| `wipe-up` / `wipe-down` | growth or flow downward: columns, funnels, stems | clip-path | Wipe from bottom (4) / from top (1) |
| `zoom` | scale itself (rarely) | opacity (first 45 %) + scale 40 % → 100 % | Zoom (53/16) from 0, decelerating, plus a 45 % fade |

Emphasis, exit and path effects (APP-019, from the tutorial recipes; see `tutorial-techniques/`):

| Effect | Class | Shows | HTML | PowerPoint (native) |
|---|---|---|---|---|
| `scale` (`scale` 0.05–20) | emphasis | grow or shrink in place (放大/缩小); a mask that grows until its hole fills the slide | scale 1 → `scale`, held | Grow/Shrink (emph 6): `animScale by` |
| `spin` (`angle`, ±3600°) | emphasis | turn in place (陀螺旋) | rotate by `angle`, held | Spin (emph 8): `animRot by` |
| `fade-out` | exit | leave quietly (淡化退出); hidden afterwards | opacity 1 → 0 | Fade (exit 10) + hidden at the end |
| `move` (`direction`, `distance` up to 1600 px) | path | travel a straight line and stay there (直线路径) | translate, held | custom motion path (path 0): `animMotion M 0 0 L dx dy E`, relative |
| `move` with `path` (curve in stage px, relative) | path | travel a custom curve and stay at its end (自定义路径) | sampled `@keyframes` (easing baked in) | `animMotion M 0 0 C … E`, slide fractions, Q raised to C |

- An element can carry several effects: `motion: [{effect:'scale',scale:8,duration:3500},{effect:'spin',angle:360,trigger:'with',duration:3500},{effect:'fade-out',trigger:'with',delay:1250,duration:2250}]`. They play in array order inside the element's place in the z-order.
- Only entrances start hidden. Emphasis, exit and path elements are on the slide before their effect.
- Slide transitions (`slide.transition`: fade / push / morph) play before the slide's first motion group; the presenter delays that group by the transition's duration, PowerPoint does the same.

All of them export natively for text, shapes, lines, pictures, charts and tables. In PowerPoint's animation pane, `settle` shows as Zoom and `rise` as Float In. Through COM (VBA) they report as Faded Zoom (48) and Ascend (39); the XML preset ids are 53 and 42. Editing the effect in PowerPoint resets the custom distance to PowerPoint's default.

**Opaque early, still travelling.** `rise`, `drift`, `settle` and `zoom` reach full opacity at 45 % of their duration (`FADE_SHARE` in `studio/motion.js`) and keep moving with a full deceleration. The element is readable while it lands, and the landing is soft. Every move and scale exports with `decel="100000"`, so PowerPoint eases out like the HTML. This comes from the reference decks (§6).

### Drift: direction and distance

`{effect: 'drift', direction, distance}`:
- `direction` is where the element **travels**: `up` arrives from below, `down` lands from above, `left` and `right` slide across.
- `distance`:

| `distance` | Travel | Default duration | Use it for |
|---|---|---|---|
| `short` (default) | 24 px | 500 ms | content landing; same as `rise` when `up` |
| `medium` | 72 px | 600 ms | a heading or card arriving with more presence |
| `long` | 25 % of the slide along that axis: 320 px across, 180 px up / down | 1,000 ms across, 750 ms up / down | a pair arriving from both sides, a panel or photo sliding in |
| a number | 8–640 px | from 500 ms at 24 px to 1,000 ms at 320 px+ | when the layout asks for an exact distance |

Rules:
- **Travel towards the reading position.** Content lands where it is read: `down` for a title dropping into its line, `up` for points building a list.
- **Pairs arrive from both sides.** For a before / after or two options, the left one travels `right` and the right one travels `left`, both `long`, `with` each other, and they meet in their places. Don't let a pair start overlapping: two faint panels sliding through each other read as a smear (we tried opening from the centre in the T-030 demo and dropped it). Opening apart from the centre only suits items meant to fan out of one stack.
- **One direction per group.** A cascade where items come from different sides reads as noise. Use opposite directions only for a pair that opens.
- **Long drifts need room.** The element starts a quarter of the slide away. Make sure it doesn't start across a title it will cross while still faint.
- In PowerPoint, editing a drift's effect options in the Animation pane resets the distance to that preset's default.

## 3. Choreography (what the components do, and what to do by hand)

1. **One lead.** Each slide opens with one thing: the hero photo settling (long: the direction's `heroDur`, 0.7–2.2 s), or the title rising.
2. **A cascade, not a queue.** Supporting elements start `with` the lead, with stagger delays (`stagger` 90–160 ms per item). Nobody waits for the previous item to finish.
3. **The drawing order is the logic order.** A flow draws node → link → node; a pyramid builds from the base up; the strategy-house roof lands last; a funnel flows downward.
4. **One click for the payoff.** Use `click` for the beat the speaker wants to land: the verdict after a comparison, the recommended column, the takeaway after a chart. Use at most one or two per slide.
5. **Keep the build short.** The automatic part of a slide is done in about 1–2.5 s, or the audience waits instead of reading. Counter-example: twenty labels revealed one after another at 0.5 s each, a 10 s queue (表格页 p27).
6. **Never loop**, and never move what people are reading.

Each direction sets the temperament (art-direction.md): 铜夜 rises and settles, 白台 fades and wipes quickly, 深场 settles slowly.

## 4. Reduced motion and stills

- The presenter and the showcase honour `prefers-reduced-motion`: everything appears at once.
- The slide must read correctly as a still (PDF, print, thumbnail). Motion never carries information that the still lacks.

## 5. What is verified, and what is not

| Check | Status |
|---|---|
| Effects written as native `p:timing` (set + animEffect/anim), targets = the right objects, deck order kept | ✅ automated tests, plus an audit of 392 effects in the 3 showcase exports (`scripts/audit_deck.py`) |
| Unique shape ids per slide, so targets are unambiguous | ✅ the exporter renumbers PptxGenJS duplicates; test |
| HTML playback matches the schedule | ✅ presenter and showcase share `schedule()` and `animationStyle()` |
| PowerPoint reads back the same effects, targets, durations and triggers | ✅ Codex, PowerPoint 16.0 COM (T-025): 392/392 effects in the showcase exports, plus pictures, tables and charts; first group starts automatically; each click releases one group; no repair prompt |
| The four wipe directions play like the HTML | ✅ T-025 video |
| `settle`'s 108 % start is visible | ⚠️ visible as a tightening in the T-025 video, not measured |
| The 45 % fade and `decel` (T-027) | ✅ Codex, T-029: 86/86 fades read back at 45 %, 172/172 moves and scales with Decelerate = 1.0, and the video shows deceleration (rise: 18 px/s, then 2 px/s) |
| Per-series chart label precision (T-027) | ✅ T-029: `#,##0.0` / `#,##0.000`, with 694.4 and 0.006 visible in the video. Pie `0%` not tested separately |
| `drift` in four directions and three distances (T-030) | ⏳ XML tests pass; PowerPoint readback and video are Codex task T-030 |
| `scale`, `spin`, `fade-out`, `move` (straight and curved `path`), `ease`, vertical text, image `clip`, multi-effect elements, fade / push / morph transitions (APP-019) | ⏳ XML tests pass (`tests/capabilities.test.js`); PowerPoint playback not tested yet (Codex brief APP-019) |

## 6. Mechanisms from the reference decks (verified against the originals, T-027)

Claude read the 图文排版动画版 deck directly: 588 animated pages, 6,534 effects (`docs/research/local-ppts/README.md` §4).

| Observation | What we did |
|---|---|
| Every page builds itself: all 6,534 effects start "with previous", none on click. Build time: median 1.3 s, P90 2.5 s | Rule 5: automatic part in 1–2.5 s; clicks only for the payoff |
| 1,696 objects pair an entrance with a motion path: a 500 ms fade with a 1,000–1,250 ms drift | Opaque early, still travelling (§2) |
| 1,695 of 1,753 motion paths decelerate, mostly at 100 % | `decel="100000"` on every exported move and scale |
| Two drift scales: 2–7 % of the slide to land content, 25 % to open paired groups apart. "Down into place" is the most common direction (789 paths) | Not adopted yet: direction and distance options are candidate T-029 |
| Stagger offsets are small and irregular (median 50 ms) | Components keep a regular stagger per direction, which reads as order. Irregular offsets are an option for photo walls, not a default |
| Wipes are rare (≈ 2 %) | Wipes stay for things that grow or are read along a direction (bars, lines, stems) |

What we did not take:
- The timings themselves: our durations come from each direction's temperament.
- One effect for a whole page family: 148 map pages almost all "fly in", which reads as mechanical.

## 6.5 The deck's animation (theme.motion_recipe)

The animations people pick are the techniques distilled from the 37 tutorial videos (motion.*, transition.*, plus the effect / layout / interaction techniques). In the Studio they choose one in 设计库 → 动画, where each plays in its reproduction; it is stored as `theme.motion_recipe`.

- **The user chose one:** load it and put it in every new_deck / new_slides / redesign / motion_polish plan. The server refuses the plan otherwise (`MOTION_RECIPE_MISSING`). Use it where it fits the page type (often the cover and section openers) and carry its idea through the deck; do not paste the same effect on every page. Ask before switching to another.
- **No choice yet, new deck:** pick one motion.* or transition.* recipe that suits the subject and record it: `set_deck {theme: {motion_recipe: "<id>"}}`. A new_deck plan without a motion or transition recipe is refused unless `static: true`.
- Combine it with other recipes by page type (§7 Motion Plan); the default animation is the signature, not the only motion.

## 7. Motion Plan and layers (APP-019)

Decide how the deck moves before building it, and put it in the design plan:

```json
"motion_plan": {
  "rhythm": "measured",
  "layers": ["background", "subject", "foreground"],
  "slides": [
    { "page": 1, "beat": "海面光斑缓慢推近；标题从深处浮起", "layers": ["background", "subject"], "carry": "morph" },
    { "page": 2, "beat": "压力数字放大落定，刻度线自下而上擦出", "layers": ["subject", "structure"], "trigger": "click" },
    { "page": 3, "beat": "三个阶段沿路径接力出现", "layers": ["subject", "foreground"], "carry": "transition" }
  ]
}
```

- `rhythm` calm | measured | lively. `layers`, and each slide's `layers`, use the depth names below. `carry` morph | transition | none is how the page hands over to the next. `trigger` auto | click.
- A whole-deck job cannot complete without a Motion Plan (`MOTION_PLAN_MISSING`) unless the user asked for a static deck (`static: true`).
- **Layers.** Tag elements with `layer`: `background` (photo, texture, gradient field), `structure` (frames, rules, grids), `subject` (the image, chart or object the page is about), `foreground` (particles, light, small decoration), `emphasis` (the number or line that lands the point). Untagged elements are inferred from type and size, so tag the ones where the guess would be wrong.
- **Depth means different speeds.** The background moves slowest and longest (a 6–20 s scale 1.03–1.08 or drift, often `repeat: "loop"`), the subject reveals on the beat (mask, wipe, path, zoom), foreground detail moves fastest and smallest, and emphasis lands last. Run layers `with` each other with offset delays instead of queueing everything `after`.

The completion gate also checks:

| Code | Meaning | Fix |
|---|---|---|
| `MOTION_ONE_LAYER` | Every animation in the deck sits on one layer | Move at least two depths, at different speeds |
| `MOTION_SAME_EVERYWHERE` | Every animated slide uses the same effects | Let each page's motion follow its content |
| `NO_CONTINUITY` | 4+ pages and nothing carries over: no morph, no transition besides fade | Morph a shared object, or a transition between sections |
| `MOTION_TOO_LONG` | Over 15 s runs before the first click, or one move lasts over 10 s | Run layers together, split into click steps, loop ambient motion |

The Studio animation panel edits the same data: an element's motions are a list (add, pick, edit, delete; each change is one undoable step), and its `layer` can be set there. Everything in §2 exports as native PowerPoint animation from this one data source; there is no CSS-only effect to pass off as PowerPoint animation.
