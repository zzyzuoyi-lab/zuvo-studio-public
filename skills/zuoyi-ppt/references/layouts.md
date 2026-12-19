# Layouts (1280 × 720 stage)

## 1. Grid tokens

| Token | Value |
|---|---|
| Side margins | x = 80 … 1200 (content width 1120) |
| Title block | y = 48, h = 70 (two-line title: h = 110) |
| Content field | y = 150 … 620 |
| Source line (only when a number needs one) | y = 640, h = 32, 16 px, muted; often better in the legend or notes |
| Gutter | 40 px between columns; 24 px between stacked blocks |
| Two columns | x = 80 / 660, w = 540 |
| Three columns | x = 80 / 462 / 844, w = 356 |
| 7 : 3 split | main x = 80, w = 780 · side x = 900, w = 300 |

Snap to these values. Elements that should share an edge must have exactly the same x or y. A 4 px drift is visible.

## 2. Choosing the form

Pick the form from the content's relationship, not from a template. The relationship → component table is in [components.md](components.md); components already sit on this grid. Build by hand only when no component fits. Even then, give the page's elements a shared `group` and `role`s (scene-graph.md).

Repeating the same symmetric card grid on every page is the most common failure. If two neighbouring pages share a layout, change one of them.

## 3. Hand-built pages

- Title at the grid's title block; one focal element; support on the grid columns.
- Heading + explanation = one text element with `runs` (bold line, then the explanation).
- Colour roles and type sizes come from the deck's art direction (art-direction.md), not from literals.

Forms with no component yet (build them by hand on the grid):

| Content | Form |
|---|---|
| a decision among options | **Decision cards**: one column per option, each with its condition line (bold) and its verdict. The recommended option takes the accent; a hybrid option sits on the neutral surface. |
| a definition or formula | **Formula block**: a surface panel with the formula large and its meaning beside it, never buried in a bullet. |

## 4. Density limits per page

- At most ~6 text blocks of body copy. Anything beyond that means a second page.
- One focal point. If everything is bold or colored, nothing is.
- Leave at least 15 % of the content field empty on `dense` pages, and 40 % on `breathing` pages.
