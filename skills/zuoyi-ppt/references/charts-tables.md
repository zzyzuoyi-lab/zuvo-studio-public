# Charts and tables

## 1. Data truth (read before drawing any number)

1. **Never fabricate** measurements, datasets, sources, quotes, company cases or study results. Look in the user's material and in credible sources first.
2. **Real data**: chart it normally. Give the source, period, unit and definition briefly and inside the design: a short line under the chart or in the legend. One line, not a paragraph, and not on pages that need none.
3. **No reliable data**: change the form instead of inventing a precise curve.
   - Derive it from the mechanism when the physics or arithmetic is known (e.g. I = P/V, loss ∝ I²R): a computed number is true, so state the assumption in the chart title or axis label ("同一导体 R = 1 mΩ 时的母线线损").
   - Or show it qualitatively: mechanism diagram, variable relationships, a direction or range.
   - Or leave a visible slot for the data the user must supply.
4. **Scenario or model output** that the user asked to show is named as what it is, in the title or legend ("情景推演", "模型估算：…"). Never use a "仅供演示 / 不代表实测" footer.
5. **Explicit disclaimers** only for legal, regulatory or contractual reasons, when the user asks for one, or where the slide would otherwise materially mislead. Never as default decoration.
6. Full source lists go on a references slide, or in an evidence table. The slide body keeps only what a reader needs to trust the number.
7. Layout test data (filler numbers used only to check a layout) never appears in a deck for real use.

## 2. Select the reading task and the visual standard

Call `zppt_chart_design` or run `zppt chart-design file.json` before writing. Without data, filter by chartType, chartTheme or query. With data send intent, title, unit, categories and series. Inspect the proposed element, rationale, review, style and suggestedMotion. Set preview to true in MCP for a local PNG. With no data, the image requires one chartType and chartTheme and contains illustrative data. The tool is read-only. Keep source order, explicit typography and existing animation. Change only the requested properties of the original element in scope. Use your active plan and apply_ops, then inspect the render and validation warnings.

| Reading task | Intent | Chart and constraints |
|---|---|---|
| Part of a named whole | share | pie or doughnut, one nonnegative series, usually at most six parts. For more parts consider bar. |
| Ranking | rank | bar for long labels. Sort only when requested, moving every series with its category. |
| Compare | compare | column with short labels, grouped for parallel series or bar for longer labels. |
| Totals and components | composition | stacked, with separate positive and negative baselines. |
| Ordered progression | trend | line for a trend or area for magnitude. Preserve time order. |
| Scores on a common scale | profile | radar with 3 to 16 axes. Confirm units and bounds first. |
| Two or three measures | correlation | scatter or bubble. Use numeric X strings in categories, Y in values, positive areas in sizes, and the area measure with its unit in sizeTitle. |
| Opening balance and changes | change | waterfall. Enter the opening balance followed by signed changes. Studio computes the final total. |
| Exact lookup or a single figure | — | a table or a single prominent number. |

Default to consulting for light, spacious comparisons with aligned values. Use editorial for ranked narrative or emphasis, academic for explicit ticks and distinct line symbols, swiss for sparse geometric comparison, future for dark slides. Use one chart family throughout unless the context changes. Start near 900 × 520 on a 1280 × 720 canvas. An adequately sized data chart can carry a page on its own. Keep the surrounding area quiet. Check long labels, clipping, and baseline after every resize.

PowerPoint receives a chart and embedded workbook. Waterfall uses transparent spacer and signed stacks. Recalculate changes in Studio. Extra accents such as reference lines, centre totals and rounded ends can simplify in Office.

## 3. Rules

- **State the conclusion beside the chart.** A chart without a takeaway text is unfinished. The page title is the conclusion; the side panel quantifies it.
- Data owns the geometry. Never adjust values to make the picture nicer.
- Bars and columns start at 0. Line charts may zoom to the data range (the default); say so if the effect could mislead.
- Two series at most, unless comparison is the point. Color them with the deck's semantic colors (`colors: [primary, accent]`).
- `showValues` when there are ≤ 6 points per series. Otherwise label only the key point in the side text.
- If two series come close at any point (lines crossing or nearly touching), their value labels collide. Turn `showValues` off and put the decisive values in the side text instead. Check the render; don't assume it's fine.
- Units in the categories or the caption (`kW`, `%`, `A`). Keep the same precision throughout a chart.

## 4. Tables

- First row is the header (`header: true`). Use dark ink or the primary color, with white text.
- Set `colW` so the label column is narrower than the value columns.
- At most ~6 rows × 4 columns on a projected page; split larger tables.
- Keep cells short; a cell that wraps to three lines belongs in a body paragraph.
- Highlight one column with a thin color bar above it instead of coloring every cell.
