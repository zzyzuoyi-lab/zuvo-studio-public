// Regenerate skills/zuoyi-ppt/references/tutorial-techniques/INDEX.md from the recipe files.
// Usage: node scripts/learning/build-recipe-index.mjs [--check]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RecipeLibrary, DEFAULT_RECIPE_DIR } from '../../src/runtime/recipes.js';

export function renderIndex(lib) {
  const rows = lib.index();
  const cats = [...new Set(rows.map((r) => r.category))].sort();
  const esc = (s) => String(s).replace(/\|/g, '\\|');
  let out = `# 教程技法索引（自动生成，勿手改）

由 \`node scripts/learning/build-recipe-index.mjs\` 从各 recipe 文件生成。共 ${rows.length} 个 recipe。

**这是路由表，不是技法本身。** 选中后必须用 \`zppt_load_recipes\` 读取完整步骤，拿到 \`load_token\` 才能写进设计计划。
没有匹配项时用 \`base.layered-page-foundation\`，并在计划的 \`gaps\` 里写明缺的技法。

状态：\`verified\` 已在 zuoyi-ppt 中复现并验证 · \`implemented\` 可用现有能力执行 · \`prototype\` 部分可执行 · \`documented\` 只有 PowerPoint 原版步骤，zuoyi-ppt 需降级执行 · \`manual-only\` 只能人工在 PowerPoint 里做。

`;
  for (const c of cats) {
    out += `## ${c}\n\n| id | 技法 | 适用页 | 状态 | 来源 | 一句话 |\n|---|---|---|---|---|---|\n`;
    for (const r of rows.filter((x) => x.category === c)) {
      out += `| \`${r.id}\` | ${esc(r.title)} | ${r.page_types.join(', ')} | ${r.status} | ${r.sources.join('; ')} | ${esc(r.summary)} |\n`;
    }
    out += '\n';
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const lib = new RecipeLibrary(DEFAULT_RECIPE_DIR);
  const file = path.join(DEFAULT_RECIPE_DIR, 'INDEX.md');
  const text = renderIndex(lib);
  if (process.argv.includes('--check')) {
    const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (cur.replaceAll('\r\n', '\n') !== text) { console.error('INDEX.md is out of date'); process.exit(1); }
    console.log('INDEX.md up to date');
  } else { fs.writeFileSync(file, text); console.log(`wrote ${file} (${lib.recipes.size} recipes)`); }
}
