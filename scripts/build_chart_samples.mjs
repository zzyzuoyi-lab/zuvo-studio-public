// Regenerate the chart proofs from the exact Studio presets without a private project or network.
import fs from 'node:fs/promises';
import path from 'node:path';
import { templateList, example, themes, settings, chartAdvice } from '../studio/chart-model.js';
import { chartSVG } from '../studio/chart-render.js';
import { newDeck } from '../src/runtime/deck.js';
import { exportPptx } from '../src/export/pptx.js';

if (!process.argv[2]) throw Error('Provide a new output directory for the chart proofs');
const dir = path.resolve(process.argv[2]);
await fs.mkdir(dir);
await fs.mkdir(path.join(dir, 'svg'));
const manifest = [],
  slides = [];
for (const template of templateList()) {
  const { id, chartType, chartTheme } = template;
  const element = { ...example(chartType, chartTheme), id: 'chart_' + id, motion: themes[chartTheme].motion };
  const file = 'svg/' + id + '.svg';
  await fs.writeFile(path.join(dir, file), chartSVG(element, id));
  manifest.push({ ...template, file, example: element, tokens: settings(element), review: chartAdvice(element) });
  slides.push({ id: 's_' + id, background: themes[chartTheme].paper, elements: [element] });
}
await fs.writeFile(path.join(dir, 'presets.json'), JSON.stringify(manifest, null, 2));
await fs.writeFile(path.join(dir, 'Charts.pptx'), await exportPptx({ ...newDeck({ id: 'charts' }), slides }));
console.log('Wrote', manifest.length, 'SVG previews, presets.json and Charts.pptx');
