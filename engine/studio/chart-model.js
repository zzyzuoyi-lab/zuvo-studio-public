// Shared by the browser, Agent tools, Deck Runtime and PPTX export. Stage units are CSS pixels.
export const chartThemeAction = '切换图表主题';
export const kinds = {
  pie: ['饼图', '比较同一总体的份额', 'part'],
  doughnut: ['环形图', '份额和总量一起读', 'part'],
  column: ['纵向柱状图', '对比有限个类别', 'compare'],
  bar: ['横向条形图', '排名或长类别名称', 'compare'],
  line: ['折线图', '有先后顺序的趋势', 'time'],
  grouped: ['分组柱状图', '跨类别并列比较多个系列', 'compare'],
  stacked: ['堆叠柱状图', '总量及构成随类别变化', 'part'],
  area: ['面积图', '随时间变化的规模，透明叠加', 'time'],
  radar: ['雷达图', '同一尺度上的多指标轮廓', 'compare'],
  scatter: ['散点图', '两个连续变量的关系', 'relation'],
  bubble: ['气泡图', '点的面积表示第三个变量', 'relation'],
  waterfall: ['瀑布图', '首项为起点，后续为增减，自动计算期末', 'change'],
};
export const themes = {
  consulting: {
    name: '商业咨询',
    en: 'Consulting',
    paper: 'F9FBFF',
    ink: '142748',
    muted: '536B89',
    grid: 'DAE5F7',
    colors: ['2459CC', '08A898', '8F72E5', '72ABFA', 'F49B55', 'EA6881', '396B87', 'A6BD69'],
    face: 'Microsoft YaHei',
    display: 'Microsoft YaHei',
    numerals: 'Segoe UI',
    weight: 600,
    headline: 1.62,
    pad: 0.061,
    bar: 0.47,
    radius: 7,
    stroke: 3.65,
    marker: 4,
    hole: 72,
    gridMode: 'mean',
    legend: 'right',
    labels: 'column',
    step: '均值参照线、细轨道与端点，数值按列对齐。',
    motion: { effect: 'wipe-right', duration: 640 },
  },
  editorial: {
    name: '现代编辑',
    en: 'Editorial',
    paper: 'FCF7EC',
    ink: '203F35',
    muted: '606E61',
    grid: 'DDD9C9',
    colors: ['176755', 'D56F45', 'BE9F58', '6C9083', '9C6293', '6B88AA', 'D5B4A3', 'AABB8D'],
    face: 'Microsoft YaHei',
    display: '华文中宋',
    numerals: 'Georgia',
    weight: 500,
    headline: 1.81,
    pad: 0.069,
    bar: 0.55,
    radius: 1.8,
    stroke: 3.75,
    marker: 4,
    hole: 57,
    gridMode: 'edge',
    legend: 'bottom',
    labels: 'ends',
    step: '衬线标题、行号与端标，比较前两名的差值。',
    motion: { effect: 'rise', duration: 680 },
  },
  swiss: {
    name: '瑞士极简',
    en: 'Swiss Minimal',
    paper: 'FFFFFF',
    ink: '181B20',
    muted: '5D6870',
    grid: 'E3E7EA',
    colors: ['E13C26', '22272C', '77909C', 'ADB6BB', 'EF9C56', '586780', '719C8B', 'C2AD75'],
    face: 'Microsoft YaHei',
    display: 'Microsoft YaHei',
    numerals: 'Arial',
    weight: 600,
    headline: 1.84,
    pad: 0.062,
    bar: 0.43,
    radius: 0,
    stroke: 3.8,
    marker: 3,
    hole: 68,
    gridMode: 'none',
    legend: 'top',
    labels: 'ends',
    step: '克制的黑白层次与细基线，直角窄柱，靠位置区分数值。',
    motion: { effect: 'wipe-up', duration: 470 },
  },
  future: {
    name: '科技未来',
    en: 'Future Tech',
    paper: '0C1428',
    ink: 'F3F7FF',
    muted: 'ABBFD9',
    grid: '273651',
    colors: ['4AEEE0', '8E90FF', 'F396B8', '46AFF9', 'EBD46F', '82D5A8', 'D396FE', 'FCA971'],
    face: 'Microsoft YaHei',
    display: 'Microsoft YaHei',
    numerals: 'Bahnschrift',
    weight: 500,
    headline: 1.7,
    pad: 0.062,
    bar: 0.48,
    radius: 4,
    stroke: 3.4,
    marker: 4.4,
    hole: 69,
    gridMode: 'dash',
    legend: 'bottom',
    labels: 'ends',
    step: '雾蓝深底、虚线刻度与端部亮线，主曲线下方保留淡色面积。',
    motion: { effect: 'wipe-right', duration: 760 },
  },
  academic: {
    name: '学术科研',
    en: 'Academic',
    paper: 'FFFFFF',
    ink: '243244',
    muted: '44556A',
    grid: 'DFE4EA',
    colors: ['205884', 'CF632B', '008F77', '885F9D', 'A94460', '728442', '528A9C', 'B8924F'],
    face: 'Microsoft YaHei',
    display: '华文中宋',
    numerals: 'Times New Roman',
    weight: 500,
    headline: 1.62,
    pad: 0.068,
    bar: 0.57,
    radius: 0,
    stroke: 2.45,
    marker: 4,
    hole: 54,
    gridMode: 'ticks',
    legend: 'top',
    labels: 'ticks',
    step: '轴线带短刻度，线型和标记双重编码，单位与精度随数据。',
    motion: { effect: 'fade', duration: 440 },
  },
};
export const order = Object.keys(kinds),
  styles = Object.keys(themes);
export const isPart = (k) => k === 'pie' || k === 'doughnut';
export const isXY = (k) => k === 'scatter' || k === 'bubble';
export const oneSeries = (k) => isPart(k) || k === 'waterfall';
export const presetKey = (k, t) => k + '-' + t;
export const defaults = {
  title: '六个市场的订单量',
  unit: '千件',
  categories: ['北区', '东区', '西区', '南区', '中区', '海外'],
  series: [{ name: '订单量', values: [86, 72, 64, 51, 43, 36] }],
};
export function example(k, style = 'consulting') {
  const a = { type: 'chart', chartType: k, chartTheme: style, x: 190, y: 100, w: 900, h: 520, showValues: true };
  if (isPart(k))
    return {
      ...a,
      title: '订单来自哪些渠道',
      unit: '单',
      categories: ['门店', '线上', '伙伴', '其他'],
      series: [{ name: '订单', values: [440, 285, 180, 95] }],
      showLegend: true,
    };
  if (k === 'area' || k === 'line')
    return {
      ...a,
      title: '月度活跃用户',
      unit: '万人',
      categories: ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月'],
      series: [
        { name: '本年', values: [28, 39, 36, 53, 51, 67, 63, 78] },
        { name: '上年', values: [19, 23, 26, 25, 38, 43, 44, 51] },
      ],
    };
  if (k === 'column')
    return {
      ...a,
      title: '研发投入',
      unit: '万元',
      categories: ['2019', '2020', '2021', '2022', '2023', '2024'],
      series: [{ name: '投入', values: [34, 48, 42, 59, 64, 83] }],
    };
  if (k === 'grouped' || k === 'stacked')
    return {
      ...a,
      title: k === 'stacked' ? '季度销售构成' : '季度渠道对比',
      unit: '万元',
      categories: ['一季度', '二季度', '三季度', '四季度'],
      series: [
        { name: '直营', values: [56, 49, 62, 47] },
        { name: '合作', values: [63, 58, 71, 55] },
        ...(k === 'stacked' ? [{ name: '线上', values: [18, 24, 22, 37] }] : []),
      ],
    };
  if (k === 'radar')
    return {
      ...a,
      title: '产品体验对比',
      unit: '分',
      yMax: 100,
      categories: ['稳定性', '性能', '易用性', '设计', '支持', '性价比'],
      series: [
        { name: '体验组', values: [92, 88, 85, 67, 80, 87] },
        { name: '对照组', values: [59, 70, 64, 92, 63, 75] },
      ],
    };
  if (isXY(k))
    return {
      ...a,
      ...(k === 'bubble' ? { sizeTitle: '投放额（万元）' } : {}),
      title: k === 'bubble' ? '渠道触达与转化' : '处理时间与数据量',
      unit: k === 'bubble' ? '触达（千人） / 转化率（%）' : '数据量（MB） / 时间（秒）',
      categories: ['10', '16', '25', '28', '39', '50', '56', '70', '82', '93'],
      series: [
        {
          name: k === 'bubble' ? '转化率' : '处理时间',
          values: [2, 3, 5, 3.5, 7.2, 8, 5, 10, 8.2, 13],
          ...(k === 'bubble' ? { sizes: [8, 20, 14, 35, 10, 40, 55, 21, 65, 50] } : {}),
        },
      ],
    };
  if (k === 'waterfall')
    return {
      ...a,
      title: '现金流变动',
      unit: '万元',
      showLegend: true,
      categories: ['期初', '回款', '采购', '销售', '支出'],
      series: [{ name: '净变动', values: [1000, 340, -220, 80, -60] }],
    };
  return { ...a, ...structuredClone(defaults) };
}
export const templateList = () =>
  order.flatMap((k) =>
    styles.map((t) => ({
      id: presetKey(k, t),
      chartType: k,
      chartTheme: t,
      name: kinds[k][0] + ' · ' + themes[t].name,
      guide: kinds[k][1] + '。' + themes[t].step,
    })),
  );
export function settings(el) {
  const s = themes[el.chartTheme] || themes.consulting;
  const paper = el.chartBackground || s.paper;
  const [r, g, b] = paper.match(/../g).map((c) => parseInt(c, 16));
  const dark = 0.299 * r + 0.587 * g + 0.114 * b < 145;
  const contrast = dark === (s.gridMode === 'dash') ? s : dark ? themes.future : themes.consulting;
  const colors =
    el.chartType === 'waterfall'
      ? [
          el.colors?.[0] || s.colors[0],
          el.colors?.[1] || (dark ? '70E4B4' : '219D7B'),
          el.colors?.[2] || (dark ? 'FF977B' : 'D86851'),
        ]
      : el.colors?.length
        ? el.colors
        : s.colors;
  return {
    ...s,
    ink: contrast.ink,
    muted: contrast.muted,
    grid: contrast.grid,
    colors,
    face: el.fontFace || s.face,
    display: el.fontFace || s.display,
    numerals: el.fontFace || s.numerals,
    hole: el.holeSize ?? s.hole,
    stroke: el.lineWidth ?? s.stroke,
    bar: el.barRatio ?? s.bar,
    paper,
  };
}
export function bridgeData(e) {
  let running = 0;
  const rows = e.series[0].values.map((value, index) => {
    const from = running;
    running += value;
    return { label: e.categories[index], from, to: running, value, kind: index === 0 ? 0 : value >= 0 ? 1 : 2 };
  });
  rows.push({ label: '合计', from: 0, to: running, value: running, kind: 0 });
  return rows;
}
export function extent(e) {
  if (e.chartType === 'waterfall') return bridgeData(e).map((d) => d.to);
  if (e.chartType === 'stacked')
    return e.categories.flatMap((_, i) =>
      [1, -1].map((sign) => e.series.reduce((t, a) => t + sign * Math.max(0, sign * a.values[i]), 0)),
    );
  return e.series.flatMap((a) => a.values);
}
export const styleFields = [
  'chartTheme',
  'colors',
  'fontSize',
  'fontFace',
  'chartBackground',
  'lineWidth',
  'barRatio',
  'holeSize',
  'showLegend',
  'showValues',
  'highlight',
];
export const chartFields = [
  'chartType',
  'title',
  'unit',
  'sizeTitle',
  'categories',
  'series',
  'yMin',
  'yMax',
  ...styleFields,
];
const finite = (n) => Number.isFinite(n) && Math.abs(n) <= 1e100 && (n === 0 || Math.abs(n) >= 1e-100);
export function chartProblem(e) {
  const { chartType: k, series: ss, categories: cats } = e;
  if (typeof k !== 'string' || !Object.hasOwn(kinds, k)) return '不支持的图表类型';
  if (e.chartTheme != null && (typeof e.chartTheme !== 'string' || !Object.hasOwn(themes, e.chartTheme)))
    return '请选择已有图表主题';
  if (cats?.length > 500 || ss?.length > 12) return '演示图表最多支持 500 个类别和 12 个系列';
  if (!Array.isArray(cats) || !cats.length || !Array.isArray(ss) || !ss.length)
    return '至少输入一个类别和一个系列';
  if (
    ss.some(
      (s) =>
        !s ||
        typeof s.name !== 'string' ||
        !Array.isArray(s.values) ||
        s.values.length !== cats.length ||
        !s.values.every(finite),
    )
  )
    return '每个系列都要为每个类别填写一个有效数值';
  if (!cats.every((c) => typeof c === 'string' && c.length <= 2048)) return '类别必须是文字';
  if (e.chartTheme && (ss.some((s) => s.name.length > 1024) || cats.reduce((n, c) => n + c.length, 0) > 50000))
    return '请缩短类别名和系列名';
  if (e.chartTheme && isPart(k) && cats.length > 12) return '超过 12 个类别，请改用条形图或明确选择合并方式';
  if (e.chartTheme && k === 'bar' && cats.length > 40) return '条形超过 40 行，请分图或改用柱状图';
  if (oneSeries(k) && ss.length !== 1) return '此类型只支持一个系列，请保留需要绘制的那一列';
  if (isPart(k) && (ss[0].values.some((n) => n < 0) || !ss[0].values.some((n) => n > 0)))
    return '份额要求数值非负且总和大于零';
  if (isXY(k) && cats.some((x) => !x.trim() || !finite(Number(x)))) return '散点和气泡的第一列必须是数值 X';
  if (
    k === 'bubble' &&
    ss.some(
      (a) =>
        !Array.isArray(a.sizes) || a.sizes.length !== cats.length || a.sizes.some((x) => !finite(x) || x <= 0),
    )
  )
    return '气泡面积列需要一一对应的正数';
  if (k === 'radar' && e.yMin != null && e.yMin !== 0) return '雷达图需从零开始';
  if (k === 'radar' && (cats.length < 3 || cats.length > 16 || ss.some((a) => a.values.some((n) => n < 0))))
    return '雷达图要求 3 到 16 项同尺度非负指标';
  if (k === 'waterfall' && cats.length < 2) return '请输入起点和至少一项变动值';
  if (e.fontSize != null && (!finite(e.fontSize) || e.fontSize < 4 || e.fontSize > 400)) return '字号超出范围';
  if ((e.yMin != null && !finite(e.yMin)) || (e.yMax != null && !finite(e.yMax))) return '坐标轴范围无效';
  if (!isPart(k)) {
    const values = extent(e),
      zero = !isXY(k) && k !== 'line';
    if (
      (e.yMin != null && e.yMin > Math.min(zero ? 0 : Infinity, ...values)) ||
      (e.yMax != null && e.yMax < Math.max(zero ? 0 : -Infinity, ...values))
    )
      return '轴范围未覆盖全部数据或零基线';
  }
  if (e.yMin != null && e.yMax != null && e.yMin >= e.yMax) return '上界必须大于下界';
  if (e.chartTheme && (!cats.every((c) => c.trim()) || !ss.every((s) => s.name.trim())))
    return '请填写类别与系列名称';
  if (e.chartTheme && ((e.w != null && (!finite(e.w) || e.w <= 0)) || (e.h != null && (!finite(e.h) || e.h <= 0))))
    return '图表尺寸必须为正数';
  if (
    e.colors != null &&
    (!Array.isArray(e.colors) ||
      !e.colors.length ||
      e.colors.length > 500 ||
      e.colors.some((c) => typeof c !== 'string' || !/^[0-9a-f]{6}$/i.test(c)))
  )
    return '颜色需要六位十六进制色值';
  for (const [key, min, max] of [
    ['holeSize', 15, 90],
    ['barRatio', 0.1, 0.9],
    ['lineWidth', 0.5, 14],
    ['highlight', 0, cats.length - 1],
  ]) {
    const v = e[key];
    if (v != null && (!finite(v) || v < min || v > max || (key === 'highlight' && !Number.isInteger(v))))
      return key + ' 超出可用范围';
  }
  if (
    (e.showLegend != null && typeof e.showLegend !== 'boolean') ||
    (e.showValues != null && typeof e.showValues !== 'boolean')
  )
    return '图例和数值开关必须为布尔值';
  if (
    e.chartBackground != null &&
    (typeof e.chartBackground !== 'string' || !/^[0-9a-f]{6}$/i.test(e.chartBackground))
  )
    return '背景色格式错误';
  for (const k of ['fontFace', 'title', 'unit', 'sizeTitle'])
    if (e[k] != null && typeof e[k] !== 'string') return '文字字段格式错误';
  return '';
}
export function recommend(e) {
  const { categories: c = [], series: s = [], intent, chartTheme = 'consulting' } = e;
  const k =
    e.chartType ||
    {
      share: c.length > 6 ? 'bar' : 'doughnut',
      rank: 'bar',
      trend: 'line',
      compare: c.some((x) => String(x).length > 5) || c.length > 7 ? 'bar' : s.length > 1 ? 'grouped' : 'column',
      composition: 'stacked',
      correlation: s.some((a) => a.sizes) ? 'bubble' : 'scatter',
      change: 'waterfall',
      profile: 'radar',
    }[intent] ||
    (c.some((x) => String(x).length > 5) || c.length > 7 ? 'bar' : s.length > 1 ? 'grouped' : 'column');
  if (!Object.hasOwn(kinds, k) || !Object.hasOwn(themes, chartTheme)) throw Error('未知图表类型或主题');
  const t = themes[chartTheme],
    el = {
      type: 'chart',
      chartType: k,
      chartTheme,
      x: 160,
      y: 92,
      w: 960,
      h: 536,
      showValues: c.length <= 12,
      showLegend: s.length > 1 || isPart(k) || k === 'bubble' || k === 'waterfall',
      categories: c,
      series: s,
      ...Object.fromEntries(
        [...chartFields, 'x', 'y', 'w', 'h'].filter((key) => e[key] != null).map((key) => [key, e[key]]),
      ),
    };
  const problem = chartProblem(el);
  if (problem) throw Error(problem);
  return {
    element: el,
    template: presetKey(k, chartTheme),
    rationale: [kinds[k][1], t.step],
    review: chartAdvice(el),
    suggestedMotion: t.motion,
  };
}
export function chartAdvice(e) {
  const warnings = [];
  if (!e.title) warnings.push('在图表或邻近标题中写清指标和口径');
  if (!e.unit && !isPart(e.chartType)) warnings.push('注明单位，百分数与比例值不可混用');
  if (isPart(e.chartType) && e.categories.length > 6)
    warnings.push('扇区超过六个，优先改横条，未经允许不合并原数据');
  if (e.chartType === 'waterfall') warnings.push('PPTX 采用可编辑的辅助堆叠柱，修改增减值后请在 Studio 重算');
  if (e.chartType === 'bubble' && !e.sizeTitle) warnings.push('气泡大小按面积映射，需注明第三个变量及单位');
  if (!isPart(e.chartType) && e.series.length > 1 && e.showLegend === false)
    warnings.push('多系列图表需要清楚标识每个系列，建议打开图例');
  if (e.chartType === 'line' && e.series.length > 4) warnings.push('曲线过密，建议拆为并列小图');
  if (e.w < 420 || e.h < 246) warnings.push('当前尺寸适合缩略图，放映建议至少 420 × 246');
  if (e.w / e.h < 1 || e.w / e.h > 2.7) warnings.push('当前比例偏窄或过宽，请核对轴标签和外边距');
  if (e.categories.length > 18 && e.chartType === 'bar') warnings.push('类别密度过高，请拆成多页或把明细放入表格');
  if (e.chartType === 'radar') warnings.push('确认各指标单位和范围一致，不要擅自归一化');
  if (e.title && e.title.length > (e.w || 900) / ((e.fontSize || 20) * 1.85))
    warnings.push('标题较长，请预览并核对省略的部分或改用页标题');
  if (e.chartType === 'line' && e.yMin > 0) warnings.push('纵轴截断，需明确标示起点');
  if (e.categories.some((v) => v.length > 7) && !isPart(e.chartType) && e.chartType !== 'bar')
    warnings.push('类别名较长，可改横条或增宽');
  return warnings;
}

export const chartContract = [
  'For quantitative content use a native chart, never a picture or a collection of drawing shapes. Preserve exact categories, source order, units, sign and precision. Never invent or silently normalize numbers.',
  'Use chartTheme consulting by default (airy, light, aligned values). swiss for sparse comparisons, editorial for narrative emphasis, academic for scales and print, future for dark slides. Respect existing choices. Use one visual family per deck.',
  'Select by reading task: share pie/doughnut (one nonnegative series, up to six slices preferred), rank bar, compare column/grouped, sum stacked, chronological line/area, matched scales radar, relationship scatter/bubble, changes waterfall.',
  'Shape: {type:"chart",chartTheme,chartType,title,unit,categories:string[],series:[{name,values:number[],sizes?:number[]}],x,y,w,h}. Scatter/bubble share numeric X in categories. Bubble sizes are positive areas. Include the measure and unit in sizeTitle. Waterfall takes opening then signed changes, never the computed final total.',
  'Prefer about 900 x 520. Put the title or takeaway near the plot. Use one accent, aligned digits, soft guides and a short legend. Preserve the zero baseline on bars. For edits update the original element id in scope. Read actual data first and preserve locked objects and animation. Review ticks and data labels after resizing.',
].join(' ');
export function guideForCharts({ chartType, chartTheme, query = '' } = {}) {
  if ((chartType && !Object.hasOwn(kinds, chartType)) || (chartTheme && !Object.hasOwn(themes, chartTheme)))
    throw Error('未知图表类型或主题');
  const q = query.trim().toLowerCase();
  const templates = templateList().filter(
    (x) =>
      (!chartType || chartType === x.chartType) &&
      (!chartTheme || chartTheme === x.chartTheme) &&
      (x.id + x.name + x.guide + themes[x.chartTheme].en).toLowerCase().includes(q),
  );
  return {
    standard: chartContract,
    templates: templates.map(({ id, name }) => ({ id, name })),
    types: kinds,
    styles: chartTheme
      ? { [chartTheme]: themes[chartTheme] }
      : Object.fromEntries(styles.map((k) => [k, themes[k].step])),
    export:
      'Native Office charts and workbook. Waterfall uses editable floating stacked bars. Extra Studio typography, mean markers and custom accents may simplify.',
  };
}
