import { chartProblem, isXY } from './chart-model.js';

// CSV fields are text. Never evaluate formulas, names or pasted markup.
export function parseTable(text, sep) {
  text = String(text).replace(/^\uFEFF/, '');
  sep ||= text.split(/\r?\n/, 1)[0].includes('\t') ? '\t' : ',';
  const rows = [];
  let row = [],
    cell = '',
    quoted = false,
    closed = false;
  const field = () => {
    row.push(cell.trim());
    cell = '';
    closed = false;
    if (row.length > 25) throw Error('最多导入 25 列');
  };
  const end = () => {
    field();
    if (row.some((x) => x !== '')) rows.push(row);
    row = [];
    if (rows.length > 501) throw Error('最多导入 500 行数据');
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === sep) field();
    else if (c === '\r' || c === '\n') {
      end();
      if (c === '\r' && text[i + 1] === '\n') i++;
    } else if (closed && !/\s/.test(c)) throw Error('引号后应为分隔符');
    else if (c === '"' && !cell) {
      quoted = true;
    } else cell += c;
  }
  if (quoted) throw Error('引号未闭合');
  end();
  return rows;
}
export function gridOf(e) {
  const bubble = e.chartType === 'bubble';
  return [
    [
      isXY(e.chartType) ? 'X' : '类别',
      ...e.series.flatMap((s) => (bubble ? [s.name, s.name + ' · 大小'] : [s.name])),
    ],
    ...e.categories.map((x, i) => [
      x,
      ...e.series.flatMap((s) => (bubble ? [s.values[i], s.sizes?.[i] ?? ''] : [s.values[i]])),
    ]),
  ].map((row) => row.map(String));
}
export function dataFromGrid(grid, el) {
  const [headers, ...rows] = grid,
    bubble = el.chartType === 'bubble';
  if (!headers || headers.length < 2 || !rows.length)
    throw Error('第一列放类别，第一行放系列名，至少输入一行数据');
  if (rows.some((r) => r.length !== headers.length)) throw Error('数据列数与表头不一致');
  if (bubble && (headers.length - 1) % 2) throw Error('气泡图需要 X 列和成对的数值、大小列');
  const number = (s, i, j) => {
    const value = String(s).trim();
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) || !Number.isFinite(+value))
      throw Error('第 ' + (i + 2) + ' 行第 ' + (j + 1) + ' 列需要数字，空白不会自动补零');
    return Number(value);
  };
  const categories = rows.map((r) => String(r[0]).trim()),
    series = [];
  for (let j = 1; j < headers.length; j += bubble ? 2 : 1) {
    const s = { name: String(headers[j]).trim(), values: rows.map((a, i) => number(a[j], i, j)) };
    if (bubble) s.sizes = rows.map((a, i) => number(a[j + 1], i, j + 1));
    series.push(s);
  }
  const result = { ...el, categories, series };
  const issue = chartProblem(result);
  if (issue) throw Error(issue);
  return result;
}
