# Quality gate: review before "done"

For every page: `render_slide` → look → fix → `validate` → fix. Fix hard-rule hits first, act on soft rules only when the problem is clearly visible, and do not oscillate.

## Hard rules (fix every hit)

| # | Rule | How you notice |
|---|---|---|
| H1 | Nothing outside the slide | `OUT_OF_BOUNDS` |
| H2 | No text overflowing its box | `TEXT_OVERFLOW`; clipped glyphs in the render |
| H3 | No text overlapping other text | `TEXT_OVERLAP` |
| H4 | Readable contrast | `LOW_CONTRAST`; white on light, gray on gray |
| H5 | Body ≥ 16 px | `SMALL_FONT` |
| H6 | Every page element the outline promised is there | compare with your outline |
| H7 | Every number is real, derived or named as a scenario | charts-tables.md §1; no invented precision, no boilerplate disclaimer |
| H8 | Photos are sharp at their displayed size | source pixels ≥ displayed px on the 1280 × 720 stage; otherwise use a smaller slot |
| H9 | Accent-coloured text uses `accentInk`; `faint` is never used for text | `LOW_CONTRAST`; art-direction.md §3 |
| H10 | Every component part is still in its group, and ids are unchanged after edits | `get_deck --brief` shows `group`/`role` |
| H11 | At most three typefaces in the deck: one for titles, one for body (T031 字体原则) | `TOO_MANY_FONTS` |
| H12 | A paragraph runs to at most five lines; titles stay short (≤ 7 characters where the layout is a display title) | `LONG_PARAGRAPH`; split, list or cut words (T031) |

## Soft rules (fix when clearly bad)

| # | Rule | Fix |
|---|---|---|
| S1 | Edges that should align differ by > 4 px | snap to the grid tokens |
| S2 | Uneven gaps in a row of cards | redistribute |
| S3 | The most prominent element is not the page's point | rescale or recolor |
| S4 | Same layout as the previous page without a reason | change the form |
| S5 | A "breathing" page with a card grid | remove the cards; keep one hero element |
| S6 | Accent color used for decoration | return it to neutral |
| S7 | A heading + explanation split across two loose boxes, or merged into one flat string | one element with `runs` |

## Recheck after an edit

Use `zppt_validate` to inspect the current scope before completing the job or closing the design plan. Keep whole-document diagnostics separate from blocking issues on pages you changed. If a referenced page has changed, verify the affected use again. A closed plan supports a read-only recheck at the current revision. It cannot accept new edits or applications.

If `zppt_render_slide` fails, read the reported stage and cause. Check the indicated browser, project, asset or font, then retry the affected page. An open Studio window uses a different renderer process. Do not mark a page visually approved if only structural checks succeeded. For video decks check the actual target player, a fallback poster and, where appropriate, a lighter MP4 viewing copy.

## Before export

- `validate` passes (contrast is measured after blending shape opacity).
- Export, then read back: the export result lists `motion.native` and `motion.html_only`. Expect `html_only` to be empty.
- For deeper checks, `python3 -I scripts/audit_deck.py <out> <file.pptx>` counts the effects and flags any target that does not resolve.
- PowerPoint playback is a separate check (motion.md §5). Say it is untested until it has been tested.

## Don't touch while reviewing

- Anything the human edited or locked.
- The content: review fixes position, size within the role's range, spacing, alignment and color roles. Rewriting copy is a content change, so tell the human.

## Anti-patterns (seen in real decks)

| ❌ | ✅ |
|---|---|
| Topic titles: "背景", "数据" | Assertion titles that state the point |
| Six bullets, each two lines long | Three short points, or a diagram |
| Every page a 3-card grid | A form chosen from the content relationship (components.md) |
| Chart without a conclusion | Chart + hero delta + 2 supporting points |
| A rainbow of colors | Primary + one accent, with fixed meaning |
| A "谢谢" ending | The takeaway or decision ask, plus next steps |
| Made-up precise numbers, or a "仅供演示" footer to excuse them | A real source, a value derived from the mechanism, or a qualitative form |
