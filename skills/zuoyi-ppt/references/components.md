# Components

A component turns content into a finished page section of editable elements. Ask what the content's relationship is, pick the component that expresses that relationship, then fill its slots with real content. Pick from the relationship, never from how the page looks.

```
zppt_add_component {project, slide_id, kind, id, direction, data, add_slide?}
node bin/zppt.js component <project> <slide> <kind> --id p4_cmp --direction deep-field --data @p4.json --add-slide
```

The result is one batch. Every element is named `<id>_<role><n>` and shares `group: <id>`, and its `role` says what it is (scene-graph.md). Adjust it afterwards with `update_element` on those ids. Do not rebuild a component just to change one value.

## Framing a subject and setting type

Search `zppt_list_components` for `取景与题字` or `古风`. Query a single kind to see its picture slots and member indices. Choose the spatial relationship first. The examples use a crane. Replace it and all example words with the subject and copy for this deck.

| Need | Combination | Placement |
|---|---|---|
| A distinctive silhouette | `mix-landscape-flower` | Keep the base inside the window and let the top break its outline. |
| A landscape with a caption | `mix-landscape-long` | Centre the caption under the window and let the four characters fill the other side. |
| A short title with a natural two-word break | `mix-landscape-split` | Place the words behind the subject and preserve the identifying strokes. |
| A freestanding object with a visible foot | `mix-landscape-stage` | Tilt only the ground plane. Use six short columns, ordered right to left, around the subject. |
| A wide band of open sky | `mix-landscape-mask` | Fill a single line with one continuous image. Put the subject in front. |
| A silhouette against a sunset | `mix-landscape-sun` | Centre the disc behind the subject. Keep the horizontal gaps in the letters transparent. |

Use the slots shown for that combination. `data.subject` takes a transparent PNG. `data.landscape` and `data.foreground` take project PNG or JPEG assets. `data.title` takes four characters. Use `data.value` for Latin lettering and `data.items[index]` to override individual members. For a wider subject or a longer headline, insert only the relevant parts and rearrange them. Review the result at slide size and thumbnail size. Every text box stays editable.

## 1. Relationship → component

| The content is… | Component | Not this |
|---|---|---|
| the opening, and a strong photo of the subject exists | `hero-cover` (`focus` = where the subject is) | a stock photo with a title on it |
| the opening, carried by its words | `type-cover` | a cover with an empty decoration |
| a section break in a deck longer than about 8 pages | `chapter` | a divider in a short deck |
| a talk's parts, in order | `agenda` (`current` = where we are) | numbering parts that are not in order |
| one claim or a real quote | `statement` | a paraphrase dressed as a quote |
| one number is the point | `kpi-hero` | four equal numbers |
| 2–4 parallel measures | `kpi-cards` (`focus` = the one that matters) | more than 4, or a decorative trend line |
| A vs B on one measure | `compare-pair` (bars drawn to scale, `reveal: "click"` for the payoff) | values in different units |
| several options × several criteria | `comparison-matrix` (`highlight` = recommended column) | fewer than 3 criteria |
| exact values with a total | `financial-table` (units in the header, totals banded) | a chart's job: showing the pattern |
| an explanation beside its evidence | `editorial-split` (`panel` or `open`) | a chart with no stated conclusion |
| one scene, several views | `image-mosaic` (3–4 photos, asymmetric) | unrelated photos |
| 2–4 parallel visual items | `image-strip` | low-resolution photos in large slots |
| one object and its numbers | `product-spec-hero` (value and unit kept separate) | a spec list with units glued onto values |
| status at a glance | `dashboard-grid` (KPI strip + chart + side table) | every number equally loud |
| ordered stages | `process-flow` (`active` + callout) | a bullet list |
| layers that rest on each other | `pyramid` (built from the base up) | parallel items forced into layers |
| a goal held up by parallel pillars | `strategy-house` (the roof lands last, on click) | pillars that do not support the goal |
| a quantity shrinking stage by stage | `funnel` (widths and rates computed from the values) | stages with no real values |
| stages that feed back | `cycle` | a one-way process drawn as a loop |
| milestones in time | `roadmap` (done = filled, ahead = ring) | more than 7 milestones |
| overlapping work over time | `gantt` (dates or full ISO times) | more than about 9 rows |
| where things are | `tile-map` (equal-area tiles; caller places them) | implied exact geography or area |
| people and roles | `team-grid` (photo or monogram) | stock portraits |
| causes grouped by category | `fishbone` | causes without evidence |

Slots for each component: `zppt_list_components`, or `CATALOG` in `src/components/catalog.js`. Required slots are marked `*`.

If two neighbouring pages would use the same component, change one of them, unless the repetition is the point (a series of chapter pages).

## 2. Where the components come from

ChatGPT's first-pass study of four local reference decks pointed to the relationships below. Claude has since checked every cited page against the originals (page title, object types and counts; T-027, `docs/research/local-ppts/README.md` §3). Every layout, text and image in the library is original.

| Observation (source, status) | What we took | Boundary / counter-example |
|---|---|---|
| The 逻辑框架 deck (blue = cyan: 216/216 identical slide XMLs, verified) organises its pages by relationship: hierarchy, cycle, funnel, matrix, roadmap, gantt, KPI, org, fishbone (pp. 6–25, 27–52, 54–75, 112, 113, 135) | the relationship → component table above | Its blue business styling, fixed headers and logo corners are not carried over. Its dense pages and 3D pies are counter-examples. |
| The 图文排版动画版 deck builds pages from images: full-bleed covers (p. 6, 9), masked chapter numerals (p. 31, 32), an asymmetric mosaic (p. 150), portrait cards (p. 400), map fills (p. 500, 550, 604) | `hero-cover`, `chapter`, `image-mosaic`, `team-grid`, `tile-map`; photos as structure, scrims instead of boxes | 604 pages are not 604 designs: the deck labels its own pages, and 222 of them are "number of images × arrangement" permutations. We define components by relationship and make the image count a slot. Its stock-photo look sets no quality bar. |
| The 表格页 deck: competitor matrices (p. 1, 9, 41), spec + product photo (p. 2, 15), KPI cards (p. 8, 11), a dark narrative column beside a curve (p. 21), fee tables (p. 7, 27) | `comparison-matrix`, `product-spec-hero`, `kpi-cards`, `editorial-split`, `financial-table` | Its matrices and spec lists are drawn with shapes (0 native tables on those pages): free to style, impossible to edit as data. Ours stay native tables. The 45 pages come from mixed sources, so they are not one system. Counter-examples (ChatGPT, not checked by eye): units wrapping onto a new line, cramped columns, mixed fonts. |

## 3. When no component fits

Build the page by hand (layouts.md grid), and still give it a `group` and roles so it can be selected and edited like a component. If the same hand-built form appears twice, it is a component candidate: describe it in the work log rather than copying it around.
