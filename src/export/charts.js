import { isPart, isXY, settings, styleFields, bridgeData } from '../../studio/chart-model.js';
import JSZip from 'jszip';
import { rankColor, chartRange, scaleFor, mix } from '../../studio/chart-render.js';
const pt = (n) => +(n * 0.75).toFixed(2);

// Value labels and typography use native Office options. Extra SVG accents never cover the editable chart.
export function nativeChart(el, base) {
  const k = el.chartType,
    s = settings(el),
    part = isPart(k),
    axis = chartRange(el);
  const multi = el.series.length > 1,
    fs = pt(el.fontSize || Math.min(el.w, el.h * 1.8) * 0.022);
  const options = {
    ...base,
    chartColors: [...s.colors],
    showValue: el.showValues !== false,
    showLegend: el.showLegend ?? (multi || part),
    legendPos: part ? 'r' : s.legend === 'top' ? 't' : 'b',
    showTitle: !!(el.title || el.unit),
    title: [
      el.title,
      el.unit ? '(' + el.unit + ')' : '',
      k === 'bubble' && el.sizeTitle ? '面积 · ' + el.sizeTitle : '',
    ]
      .filter(Boolean)
      .join('   '),
    titleFontFace: s.display,
    titleFontSize: Math.min(isXY(k) ? (k === 'bubble' ? 12 : 15) : 32, fs * s.headline),
    titleColor: s.ink,
    titleBold: s.weight >= 600,
    chartArea: { fill: { color: s.paper }, roundedCorners: false },
    plotArea: { fill: { color: s.paper } },
    catAxisLineColor: s.grid,
    valAxisLineColor: s.grid,
    catAxisLineShow: true,
    valAxisLineShow: s.gridMode === 'ticks',
    catAxisLabelFontFace: s.face,
    valAxisLabelFontFace: s.numerals,
    legendFontFace: s.face,
    dataLabelFontBold: false,
    dataLabelFontFace: s.numerals,
    catAxisLabelColor: s.muted,
    valAxisLabelColor: s.muted,
    dataLabelColor: s.ink,
    legendColor: s.ink,
    catAxisLabelFontSize: fs * 0.85,
    valAxisLabelFontSize: fs * 0.81,
    legendFontSize: fs * 0.87,
    dataLabelFontSize: fs,
    valGridLine: ['none', 'edge'].includes(s.gridMode)
      ? { style: 'none' }
      : { color: s.grid, size: 0.6, style: s.gridMode === 'dash' ? 'dash' : 'solid' },
    catAxisLabelPos: 'low',
    lineSmooth: false,
    lineSize: pt(s.stroke),
    lineDataSymbol: s.gridMode === 'ticks' ? 'diamond' : 'circle',
    lineDataSymbolSize: Math.round(pt(s.marker * 2)),
    barGapWidthPct: Math.round((100 * (1 - s.bar)) / s.bar),
    barDir: k === 'bar' ? 'bar' : 'col',
  };
  let data = el.series.map((a) => ({ name: a.name, labels: [...el.categories], values: [...a.values] }));
  let type = ['column', 'grouped', 'stacked'].includes(k) ? 'bar' : k;
  if (part) {
    Object.assign(options, {
      holeSize: s.hole,
      showPercent: el.showValues !== false,
      showValue: false,
      dataLabelFormatCode: '0.0%',
      dataLabelPosition: 'bestFit',
    });
  } else {
    Object.assign(options, { valAxisMinVal: axis.lo, valAxisMaxVal: axis.hi, valAxisMajorUnit: axis.step });
    if (k === 'bar') options.catAxisOrientation = 'maxMin';
    if (type === 'bar' && !multi) options.chartColors = el.categories.map((_, i) => rankColor(el, i));
  }
  if (k === 'stacked')
    Object.assign(options, { barGrouping: 'stacked', barOverlapPct: 100, dataLabelPosition: 'ctr' });
  if (k === 'area') Object.assign(options, { barGrouping: 'standard', chartColorsOpacity: 33 });
  if (k === 'radar')
    Object.assign(options, { radarStyle: 'marker', showValue: el.series.length === 1 && options.showValue });
  if (isXY(k)) {
    const x = scaleFor(el.categories.map(Number), false);
    data = [
      { name: 'X', values: el.categories.map(Number) },
      ...el.series.map((a) => ({
        name: a.name,
        values: [...a.values],
        ...(k === 'bubble' ? { sizes: [...a.sizes] } : {}),
      })),
    ];
    Object.assign(options, {
      catAxisMinVal: x.lo,
      catAxisMaxVal: x.hi,
      catAxisMajorUnit: x.step,
      lineSize: 0,
      chartColorsOpacity: 70,
      showValue: false,
    });
  }
  if (k === 'waterfall') {
    const rows = bridgeData(el);
    // A positive and a negative piece allow a bridge to cross zero. Series 0 is an invisible spacer.
    const parts = rows.map(({ from, to, kind }) => {
      const low = Math.min(from, to),
        high = Math.max(from, to);
      const up = Math.max(0, high) - Math.max(0, low),
        down = Math.min(0, low) - Math.min(0, high);
      return [
        low > 0 ? low : high < 0 ? high : 0,
        kind === 0 ? to : 0,
        kind === 1 ? up : 0,
        kind === 1 ? down : 0,
        kind === 2 ? up : 0,
        kind === 2 ? down : 0,
      ];
    });
    data = ['基座', el.series[0].name, '增加（正轴）', '增加（负轴）', '减少（正轴）', '减少（负轴）'].map(
      (name, i) => ({ name, labels: rows.map((r) => r.label), values: parts.map((a) => a[i]) }),
    );
    const [, inc, dec] = s.colors;
    type = 'bar';
    Object.assign(options, {
      barGrouping: 'stacked',
      barOverlapPct: 100,
      showLegend: false,
      showValue: false,
      chartColors: ['transparent', s.colors[0], inc, inc, dec, dec],
    });
  }
  return { type, options, data };
}

// Persist only presentation choices. Values and names are always read back from the real chart caches.
export async function styleExtensions(zip, entries) {
  const parts = zip
    .file(/^ppt\/charts\/chart\d+\.xml$/)
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (!e?.chartTheme && ['bar', 'column', 'line', 'pie', 'doughnut'].includes(e?.chartType)) continue;
    const part = parts[i];
    if (!part) throw Error('图表文件缺失');
    let xml = await part.async('string');
    if (e.chartType === 'scatter')
      xml = xml.replace(/<c:scatterStyle val="lineMarker"/, '<c:scatterStyle val="marker"');
    if (e.chartType === 'waterfall' || e.chartType === 'bubble' || e.series.some((s) => s.values.includes(0))) {
      // PptxGenJS serializes some numeric zeros as blank cells. Every validated Y/size cell has a number.
      const idx = part.name.match(/chart(\d+)\.xml$/)[1],
        key = 'ppt/embeddings/Microsoft_Excel_Worksheet' + idx + '.xlsx';
      const book = await JSZip.loadAsync(await zip.file(key).async('nodebuffer'));
      const sheet = 'xl/worksheets/sheet1.xml';
      book.file(
        sheet,
        (await book.file(sheet).async('string')).replace(
          /(<c r="[B-Z](?:[2-9]|\d{2,})"><v>)<\/v>/g,
          (_, prefix) => prefix + '0</v>',
        ),
      );
      zip.file(key, await book.generateAsync({ type: 'nodebuffer' }));
    }
    xml = officeAccents(xml, e);
    const props = {
      chartTheme: 'consulting',
      ...Object.fromEntries(
        [...styleFields, 'unit', 'sizeTitle', 'chartType', 'yMin', 'yMax']
          .filter((k) => e[k] != null)
          .map((k) => [k, e[k]]),
      ),
    };
    const encoded = Buffer.from(JSON.stringify(props)).toString('base64');
    const ext =
      '<c:ext uri="{52334EA1-DA07-4E33-95D2-C3A15E2B5109}"><zu:chartStyle xmlns:zu="urn:zuvo:charts:1" data="' +
      encoded +
      '"/></c:ext>';
    xml = xml.replace(
      /(<\/c:extLst>\s*)?<\/c:chartSpace>/,
      (all, close) => (close ? '' : '<c:extLst>') + ext + '</c:extLst></c:chartSpace>',
    );
    zip.file(part.name, xml);
  }
}

// Keep the fills on native chart points so Office users can still recolor or move them.
function officeAccents(xml, e) {
  const s = settings(e),
    kind = e.chartType;
  const gradient = s.gridMode === 'mean' && ['bar', 'column', 'grouped'].includes(kind);
  if (gradient) {
    const horizontal = kind === 'bar',
      angle = horizontal ? 0 : 16200000;
    const stop = (position, c) => '<a:gs pos="' + position + '"><a:srgbClr val="' + c + '"/></a:gs>';
    xml = xml.replace(/<c:ser>[\s\S]*?<\/c:ser>/g, (ser) =>
      ser.replace(
        /(<c:spPr>\s*)<a:solidFill>\s*<a:srgbClr val="([A-Fa-f0-9]{6})"\/>\s*<\/a:solidFill>/g,
        (_, open, color) =>
          open +
          '<a:gradFill rotWithShape="0"><a:gsLst>' +
          stop(0, mix(color, s.paper, horizontal ? 0.81 : 0.5)) +
          stop(100000, color) +
          '</a:gsLst><a:lin ang="' +
          angle +
          '" scaled="0"/></a:gradFill>',
      ),
    );
  }
  if (kind === 'line' || kind === 'area' || kind === 'radar') {
    let index = 0;
    xml = xml.replace(/<c:ser>[\s\S]*?<\/c:ser>/g, (ser) => {
      const j = index++;
      if (s.gridMode === 'ticks' && j % 2)
        ser = ser
          .replace('<a:prstDash val="solid"/>', '<a:prstDash val="dash"/>')
          .replace(/<c:symbol val="[^"]+"\/>/, '<c:symbol val="square"/>');
      if (kind === 'radar') return ser;
      if (kind === 'area') {
        const color = s.colors[j % s.colors.length];
        ser = ser.replace(
          '<a:effectLst/>',
          '<a:ln w="17145"><a:solidFill><a:srgbClr val="' + color + '"/></a:solidFill></a:ln><a:effectLst/>',
        );
      }
      if (e.showValues === false) return ser;
      const v = e.series[j].values,
        peak = e.highlight ?? v.indexOf(Math.max(...v));
      const hidden = v
        .map((_, i) =>
          v.length * e.series.length <= 12 || i === peak || i === v.length - 1 || (!i && e.series.length < 3)
            ? ''
            : '<c:dLbl><c:idx val="' + i + '"/><c:delete val="1"/></c:dLbl>',
        )
        .join('');
      ser = ser.replace('<c:dLbls>', '<c:dLbls>' + hidden);
      if (kind === 'line')
        ser = ser.replace('<c:showLegendKey', '<c:dLblPos val="' + (j % 2 ? 'b' : 't') + '"/><c:showLegendKey');
      return ser;
    });
  }
  return xml;
}
