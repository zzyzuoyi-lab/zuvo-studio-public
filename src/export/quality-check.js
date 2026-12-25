// Read the exported parts, including the workbook actually linked to each chart.
// No rendering, Office process, external link resolution or project mutation.
import JSZip from 'jszip';
import {copyIssues} from '../runtime/delivery.js';
import { chartWorkbook, ooxml } from '../runtime/extract.js';
import { objectNames } from './effects.js';
import { nativeChart } from './charts.js';
import { isXY } from '../../studio/chart-model.js';
import { boundsOf, isBackdrop } from '../../studio/select.js';

const { attr, find, findAll, kid, kids, local, relsOf, textOf, zipXml } = ooxml;
const EMU = 9525;
const text = node => node ? textOf(node) : '';
const plain = v => String(v ?? '').replace(/\s+/gu, '');
const valueAt = (node, key) => Number(attr(node, key));
const rid = node => Object.entries(node?.attrs || {}).find(([k]) => k.endsWith(':id'))?.[1];
const label = v => String(v ?? '缺失').slice(0, 65);
const same = (expected, actual) => actual != null && (typeof expected === 'number'
  ? String(actual).trim() !== '' && Number.isFinite(expected) && Number(actual) === expected
  : String(actual) === String(expected));

function firstMismatch(expected, actual) {
  if (expected.length !== actual.length) return '应有 ' + expected.length + ' 项，实有 ' + actual.length + ' 项';
  const i = expected.findIndex((v, index) => !same(v, actual[index]));
  if (i < 0) return '';
  return '第 ' + (i + 1) + ' 项应为「' + label(expected[i]) + '」，实际为「' + label(actual[i]) + '」';
}

// The exporter uses single cells and vertical A1 ranges. Resolve the formula,
// not the ordinal of the series (XY and bubble values use different columns).
function cellsFor(sheets, formula) {
  const m = /^(?:'((?:[^']|'')+)'|([^!']+))!\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/i.exec(formula);
  if (!m || (m[5] && m[5] !== m[3])) return null;
  const sheetName = (m[1] ?? m[2]).replaceAll("''", "'");
  const sheet = sheets.find(s => s.name === sheetName);
  const from = Number(m[4]), to = Number(m[6] ?? m[4]);
  const col = [...m[3].toUpperCase()].reduce((v, c) => v * 26 + c.charCodeAt(0) - 64, 0) - 1;
  if (!sheet || from < 1 || from > to || to > sheet.rows.length || col >= sheet.rows[0].length) return null;
  return sheet.rows.slice(from - 1, to).map(row => row[col]);
}

function checkField(node, expected, sheets, field, report) {
  const points = findAll(node, 'pt');
  const count = valueAt(find(node, 'ptCount'), 'val');
  const actual = [];
  let invalid = count !== points.length;
  for (const point of points) {
    const i = valueAt(point, 'idx');
    if (!Number.isInteger(i) || i < 0 || i >= count || Object.hasOwn(actual, i)) invalid = true;
    else actual[i] = text(kid(point, 'v'));
  }
  const diff = invalid ? '点数或索引缺失、重复' : firstMismatch(expected, actual);
  if (diff) report(field + '的图表缓存与源数据不符，' + diff + '。');
  if (!sheets) return;
  const formula = text(find(node, 'f')).trim();
  const cells = cellsFor(sheets, formula);
  if (!cells) {
    report(field + '的内嵌工作簿引用无效，找不到「' + label(formula || '缺失的单元格范围') + '」。');
    return;
  }
  // chartWorkbook encodes line breaks for its tabular reader.
  const source = expected.map(v => typeof v === 'string' ? v.replace(/\t/g, ' ').replace(/\r?\n/g, ' ⏎ ') : v);
  const mismatch = firstMismatch(source, cells);
  if (mismatch) report(field + '的内嵌工作簿「' + label(formula) + '」与源数据不符，' + mismatch + '。');
}

async function checkChart(zip, relation, source, report) {
  const part = relation?.target;
  const doc = part && await zipXml(zip, part);
  const area = find(doc, 'plotArea');
  if (!area) return report('缺少可读取的原生图表部件或绘图区。');
  const rels = await relsOf(zip, part);
  const file = rels[rid(find(doc, 'externalData'))]?.target;
  const workbook = file && zip.file(file);
  let sheets;
  if (!workbook) report('缺少关联的内嵌工作簿，无法在 PowerPoint 中核对和编辑源数据。');
  else {
    try {
      sheets = await chartWorkbook(await workbook.async('nodebuffer'));
    } catch {
      report('内嵌工作簿无法读取，已继续检查图表缓存。');
    }
  }
  const series = findAll(area, 'ser');
  // A waterfall is exported as six signed/spacer bar series, including its total.
  const waterfall = source.chartType === 'waterfall';
  const expected = waterfall ? nativeChart(source, {}).data : source.series;
  const xy = isXY(source.chartType);
  if (series.length !== expected.length)
    report('系列数量与源数据不符，应有 ' + expected.length + ' 个，实际有 ' + series.length + ' 个。');
  expected.forEach((s, i) => {
    const node = series[i];
    if (!node) return;
    const name = '第 ' + (i + 1) + ' 个系列「' + label(s.name) + '」';
    const verify = (tag, values, field) => checkField(kid(node, tag), values, sheets, name + field, report);
    verify('tx', [s.name], '名称');
    if (xy) verify('xVal', source.categories.map(Number), '横坐标');
    else verify('cat', waterfall ? s.labels : source.categories, '分类');
    verify(xy ? 'yVal' : 'val', s.values, '数值');
    if (source.chartType === 'bubble') verify('bubbleSize', s.sizes, '气泡大小');
  });
}

// The exporter's animation groups preserve the slide's coordinate space.
// Only use one branch of AlternateContent, never count a model's poster twice.
function* objects(tree) {
  for (const child of tree?.children || []) {
    if (!child.name) continue;
    const kind = local(child.name);
    if (kind === 'grpSp') yield* objects(child);
    else if (kind === 'AlternateContent') yield* objects(kid(child, 'Choice') || kid(child, 'Fallback'));
    else if (['sp', 'cxnSp', 'pic', 'graphicFrame'].includes(kind)) yield child;
  }
}

function checkBounds(node, source, size, issue) {
  const xf = kid(node, 'xfrm') || kid(kid(node, 'spPr'), 'xfrm');
  const off = kid(xf, 'off'), ext = kid(xf, 'ext');
  const box = {
    x: valueAt(off, 'x') / EMU, y: valueAt(off, 'y') / EMU,
    w: valueAt(ext, 'cx') / EMU, h: valueAt(ext, 'cy') / EMU,
    rot: Number(attr(xf, 'rot') ?? 0) / 60000,
  };
  const line = source?.type === 'line' || local(node.name) === 'cxnSp' || attr(find(node, 'prstGeom'), 'prst') === 'line';
  if (!Object.values(box).every(Number.isFinite) || box.w < 0 || box.h < 0 ||
      (line ? !box.w && !box.h : !box.w || !box.h)) {
    issue('bounds', 'error', '位置或大小无效，无法确认对象在画布内。');
    return null;
  }
  const b = boundsOf(box), tol = 2;
  const outside = b.x >= size.w || b.y >= size.h || b.x + b.w <= 0 || b.y + b.h <= 0;
  const sides = [b.x < -tol && '左', b.y < -tol && '上', b.x + b.w > size.w + tol && '右',
    b.y + b.h > size.h + tol && '下'].filter(Boolean);
  if (sides.length) {
    const animated = source?.morph || source?.motion;
    const coords = [b.x, b.y, b.w, b.h].map(Math.round);
    issue('bounds', outside && !animated ? 'error' : 'warning',
      (outside ? '整个对象位于画布外' : '对象外框越过画布' + sides.join('、') + '边') +
      '（左、上、宽、高约 ' + coords.join('、') + ' 像素），请检查裁切' + (animated ? '和动画起止位置' : '') + '。');
  }
  return box;
}

async function inspectPage(zip, part, slide, page, size) {
  const result = { page, chartCount: 0, editableTextCount: 0, imageCount: 0, shapeCount: 0, issues: [] };
  const add = (kind, level, message) => result.issues.push({ kind, level, message });
  if(slide)for(const issue of copyIssues({slides:[slide]}))
    add('copy','error',(issue.element_id?issue.element_id+' · ':'')+issue.message);
  const doc = part && await zipXml(zip, part);
  const tree = find(doc, 'spTree');
  if (!tree) {
    add('editable', 'error', '导出文件中缺少这一页或其对象列表。');
    return result;
  }
  if (!slide) add('editable', 'error', '导出文件多出这一页，源稿中没有对应页面。');
  const names = objectNames(slide || { elements: [] });
  const pending = new Map((slide?.elements || []).map(e => [names.get(e.id), e]));
  const rels = await relsOf(zip, part);
  let fullImage = !!find(find(doc, 'bg'), 'blipFill');
  for (const node of objects(tree)) {
    const props = find(node, 'cNvPr');
    const name = attr(props, 'name');
    const source = pending.get(name);
    const who = '「' + label(source?.id || name || attr(props, 'id')) + '」';
    const issue = (kind, level, message) => add(kind, level, who + message);
    const box = checkBounds(node, source, size, issue);
    const chart = find(node, 'chart'), table = find(node, 'tbl');
    const isShape = ['sp', 'cxnSp'].includes(local(node.name));
    const bodies = findAll(node, 'txBody').map(body => findAll(body, 't').map(textOf).join(''));
    const strings = bodies.filter(v => plain(v));
    result.editableTextCount += strings.length;
    if (chart) {
      result.chartCount++;
      if (source?.type === 'chart') {
        pending.delete(name);
        await checkChart(zip, rels[rid(chart)], source, message => issue('chart', 'error', message));
      } else issue('chart', 'error', '原生图表在源稿中没有匹配对象，无法比对数据。');
    } else if (isShape) {
      if (source?.type !== 'text') result.shapeCount++;
      if (['text', 'shape', 'line'].includes(source?.type)) {
        pending.delete(name);
        const expected = source.runs?.length ? source.runs.map(r => r.text).join('') : source.text;
        if (plain(expected) && plain(expected) !== plain(strings.join('')))
          issue('editable', 'error', '可编辑文字缺失或与源稿不一致。');
      }
    } else if (table && source?.type === 'table') {
      pending.delete(name);
      const rows = kids(table, 'tr');
      if (rows.length !== source.rows.length || source.rows.some((row, i) => {
        const cells = kids(rows[i], 'tc');
        return row.length !== cells.length || row.some((v, j) => plain(v) !== plain(findAll(cells[j], 't').map(textOf).join('')));
      })) issue('editable', 'error', '原生表格的行列或单元格文字与源稿不一致。');
    } else if (local(node.name) === 'pic' && !find(node, 'videoFile')) {
      result.imageCount++;
      if (box && isBackdrop(box, size.w, size.h)) fullImage = true;
    }
  }
  for (const e of pending.values()) {
    if (e.type === 'chart') add('chart', 'error', '「' + label(e.id) + '」缺少对应的可编辑原生图表。');
    else if (['text', 'shape', 'line', 'table'].includes(e.type))
      add('editable', 'error', '「' + label(e.id) + '」未保留对应的原生' +
        ({ text: '文本框', shape: '形状', line: '线条', table: '表格' })[e.type] + '。');
  }
  if (fullImage && !result.editableTextCount && !result.chartCount && !result.shapeCount)
    add('editable', 'warning', '疑似整页贴图，图片覆盖近整页，未发现可单独编辑的文字、形状或图表。');
  return result;
}

export async function inspectPackage(bytes, deck) {
  const zip = await JSZip.loadAsync(bytes);
  const ref = 'ppt/presentation.xml';
  const presentation = await zipXml(zip, ref);
  const dims = find(presentation, 'sldSz');
  const size = { w: valueAt(dims, 'cx') / EMU, h: valueAt(dims, 'cy') / EMU };
  if (!(size.w > 0 && size.h > 0)) throw Error('无法读取导出文件的幻灯片尺寸。');
  const rels = await relsOf(zip, ref);
  const ids = kids(find(presentation, 'sldIdLst'), 'sldId');
  const pages = [];
  for (let i = 0; i < Math.max(deck.slides.length, ids.length); i++)
    pages.push(await inspectPage(zip, rels[rid(ids[i])]?.target, deck.slides[i], i + 1, size));
  return { pages };
}
