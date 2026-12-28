# Choosing tutorial recipes (synthesis of all 41 tutorials)

Read after `tutorial-techniques/INDEX.md`, before you open a plan. Full analysis: `docs/learning/ppt-tutorials/cross-tutorial-synthesis.md`.

## Reproducing and adapting a technique

Load the full recipe and read **复现与迁移（v2）**. Use the measured showcase for a close reconstruction. Treat teaching steps as background when they differ from playback. The source time stamps can refer to a sped-up edit. Keep observations separate from chosen values.

For a video-derived template, compare the opening, a mid-motion frame and the held result. Record the subject's share of the frame, image crops, background treatment, depth order, type hierarchy and the purpose of the open space. Carry those relationships into a new subject with fitting imagery. A plain background can be intentional. Avoid losing a scenic layer during adaptation or compensating with unrelated ornaments. Verify visual quality separately from timing, including legibility while titles change and the actual hit areas of interactive images.

1. Name the reading task and decide which object stays fixed. T003 is a static layout. T024 anchors the top of each strip while its lower edge moves.
2. Recompute geometry for the new frame and content. For T011, cover the union of all windows at both ends of the pan. For T030, check all four corners after zooming through the aperture.
3. Derive each object's start from the same clock. Keep the z-order independent. Sample at the start, the most ambiguous intermediate pose and the final pose. A symmetric shape can look identical after a quarter turn.
4. To create a new effect, change one relationship and test it. For example, keep the equal windows of T003, pan a landscape behind them with T011 and bring the caption up using T020. Preserve the shared photograph and the text's final baseline.
5. For T001, load **motion.mask-hole-zoom-reveal** for the animated reveal. **base.layered-page-foundation** covers general page layering only.

**Clean output.** Tutorial footage is for timing and layout reference only. Leave platform watermarks, creator handles, account seals, recording controls and tutorial subtitles out of the reproduced slides, posters and videos. Rebuild the underlying artwork with clean source assets. Retain actual slide content and required asset credits. Check the exported frames as well as the editor.

## Typography and depth

- T038 `layout.expressive-title` for expressive short lettering, T039 `layout.text-as-subject` for seven ways to compose a type-only page, T040 `layout.type-pairing` for pairing faces by actual ink height and weight.
- T042 `motion.ocean-video-finale` for a full-frame video closing. Use moving footage, delayed native title text and two distinct automatic reveal times. Test the media position in slide show mode.
- T041 `transition.stand-up-stage` for a perspective floor, a subject rising from it and labels entering from off-slide. Confirm depth order in a midpoint frame.
- Call `zppt_visual_styles` for concrete editable props. The typography recipes support the design. They do not replace a motion plan or waive image requirements. Use `zppt_pick_image` for a screened online candidate and check its provenance and framing before placement.

## The seven mechanisms

Almost every recipe combines these. Get them right and the recipe works.

- **A. Same-colour / slide-bg mask**: a page-sized `shape:'custom'` with holes (even-odd sub-paths), `fill:'slide-bg'` or exactly the background colour. Bleed it 2 px past what it covers.
- **B. Picture cut to a shape**: `type:'image'` + `clip`.
- **C. Morph chain**: same `morph` key on "the same thing"; park arriving and leaving elements off the slide. If the content changes (another crop, another photo), use a new key so it fades in place instead of sliding across other content.
- **D. Turn about a centre**: make the element box centred on the turning centre (a full-ring-sized picture), then change only `rot` per slide. Pre-rotate each photo so it is upright when its segment reaches the front.
- **E. Light and dark layers**: darken the page (black 60–70 % or `brightness` −0.25…−0.4) and show the original only in a window, a clip or a soft-edged spot.
- **F. Timing**: `with` delays count from the previous effect's start, so `delay_i = start_i − start_(i−1)`. Use explicit motion.order for simultaneous multi-object sequences. Otherwise the effect order follows element order. Endless loops use `repeat:'loop'` with `with`; never put `after` behind them.
- **G. Non-linear navigation**: `link:{slide, on:'click'|'hover'}` plus morph, with a way back.

## Starting points to adjust for the subject

| Setting | Value |
|---|---|
| Morph | Read the matched recipe. T024 uses 550 ms, T034 800 ms, T002/T004/T005 2000 ms. |
| Opening reveal | Follow the content. T006 settles in 2.2 s, T030 in 6 s. |
| Darkening | 60–70 % |
| Spot soft edge | 53 px (40 pt); invisible hot strip 134 px |
| Centred soft shadow | blur 15–30 px; only to show a slide-bg shape's edge |
| Loop | T033 turns in 20 s and scales to 0.9 in 1.6 s with auto-reverse |
| Zoom-through | Measure the aperture after rotation. T030 uses 4×. T001 uses 8× plus a fade to clear the corners. |
| Type | ≤ 3 faces; titles ≤ 7 characters; body ≥ 16 px; ≤ 5 lines per paragraph |
| Colour | 1 main + 2 accents |

## Page type to recipes

| Page | First choice | Alternatives |
|---|---|---|
| Opening | `motion.mask-hole-zoom-reveal`, `motion.text-stencil-cinema-open`, `motion.scroll-unroll-video`, `motion.phone-frame-zoom-through` | `layout.layered-cutout-cover`, `motion.parallax-glass-split`, `motion.progress-bar-open` |
| Contents | `transition.ring-chain-morph-toc`, `transition.photo-ring-segment-rotate`, `transition.orbit-toc-rotate` | `transition.pinwheel-morph-assemble`, `transition.pull-tab-nav` |
| Chapter | `transition.quarter-ring-blur-morph`, `transition.gear-window-morph`, `transition.diamond-stack-counter-rotate` | `motion.rotating-mask-window`, `motion.cutout-window-pan` |
| People / products, one by one | `transition.ring-window-morph`, `transition.tab-list-expand-morph`, `transition.dial-pointer-nav` | `interaction.portrait-zoom-strips` (any order) |
| Gallery | `transition.photo-stack-dot-nav`, `transition.prism-carousel-3d`, `effect.spotlight-soft-edge` | `layout.heart-photo-grid`, `interaction.thumbnail-dot-nav` |
| Timeline / process | `transition.timeline-ring-rotate`, `motion.dot-trail-path-timeline` | `transition.diamond-glass-morph` |
| Picture and text | `layout.pill-window-strips`, `effect.frosted-glass-cards`, `layout.video-picture-in-picture` | `base.layered-page-foundation` |
| Big number | `transition.digit-stencil-roll` | `base.layered-page-foundation` |
| Closing | `motion.poem-wall-parallax`, `layout.heart-photo-grid` | morph back to the opening objects |

**A deck of 10–16 slides uses:**

- one opening mechanism;
- one morph structure that runs through the deck (contents ↔ chapters);
- one item technique per chapter;
- one closing.

Always add `base.deck-method-rules`. Do not use one effect for more than one chapter. No recipe covers charts, tables or long text; use `base.layered-page-foundation` and list the page in `gaps`.

## Film, print and game studies T117–T124

- T117 `layout.winding-ribbon` uses a vertical serpentine path and alternating picture faces. T119 `motion.folded-scroll` uses five adjoining horizontal segments and a moving spindle. Preserve the seam in both states.
- T118 `motion.drifting-gallery` arranges many photos in angled rows. Rotate the travel vector as well as the pictures. Alternate travel direction. Give the title and figures a clear, stationary margin.
- T120 `effect.portrait-aperture` duplicates one scene at identical scale, then uncovers one bright window. T122 `layout.subject-breakout` follows the subject's contour across a diagonal edge. Use the latter when a hand, tool or face should project beyond its frame.
- T121 `layout.folded-extension` keeps a narrow portrait at its original aspect ratio, extends the background with its soft duplicate and shows two curled corners. T123 `motion.torn-paper-reveal` separates two matched irregular edges.
- T124 `interaction.branching-encounter` uses click links, a timed next page and checkpoint retries. Bind optional `link.key` to ArrowUp, ArrowDown, ArrowLeft, ArrowRight, A, B, or 1–9. Keep visible clickable targets in PPTX. Test incorrect input, timeout, retry and completion in both Studio and offline HTML.

Across related pages, reuse a small set of type, contrast, spacing and feedback choices. Keep the action in the same place while its status changes. The public [ScreenBench](https://github.com/xintu1314/screenbench) style guides inspired the use of recurring visual roles, held imagery and brief feedback motions in these studies.
