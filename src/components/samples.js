// Sample content for the Studio design library (task book §7.1): every component shown
// as a real page in a direction, and inserted with this content as a starting point the
// user then edits. The picture slots get a generated tonal plate (a gradient with a soft
// light falloff), clearly a placeholder to replace, never presented as a photograph.
import { encodePng } from './png.js';
import { direction } from './directions.js';

const plates = new Map();
/** A 320×200 tonal plate in a direction's own colours (cached). */
export function plate(dir) {
  const d = direction(dir);
  if (plates.has(d.id)) return plates.get(d.id);
  const rgb = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [a, b, c] = [rgb(d.c.surface), rgb(d.c.accent2), rgb(d.c.bg)];
  const png = encodePng(320, 200, (x, y) => {
    const u = x / 319, v = y / 199;
    const glow = Math.max(0, 1 - Math.hypot(u - 0.62, v - 0.38) * 1.6); // soft light source
    const t = Math.min(1, glow * 0.55);
    const base = a.map((ch, i) => ch + (c[i] - ch) * v * 0.6);
    return [...base.map((ch, i) => Math.round(ch + (b[i] - ch) * t)), 255];
  });
  const uri = `data:image/png;base64,${png.toString('base64')}`;
  plates.set(d.id, uri);
  return uri;
}

const chart = { type: 'line', categories: ['1月', '2月', '3月', '4月', '5月', '6月'], series: [{ name: '温度', values: [362, 371, 380, 376, 389, 395] }], unit: '°C' };

/** Sample data per component kind, with picture slots filled by the direction's plate. */
export function samples(dir) {
  const img = plate(dir);
  return {
    'hero-cover': { title: '没有阳光的\n海底森林', subtitle: '深海热泉周围的生命，靠化学能而不是光合作用活下来。', meta: '海洋科学讲座 · 2026', image: img, alt: '渐变光影背景', focus: 'right' },
    'type-cover': { title: '热泉生态', subtitle: '从一口海底烟囱说起', meta: '第一讲' },
    chapter: { number: '02', title: '化学能怎样变成生命', summary: '细菌、管虫和它们的共生关系。', image: img },
    agenda: { title: '今天的四站', current: 1, image: img, items: [{ title: '发现热泉', note: '1977 年的意外' }, { title: '化学合成', note: '没有阳光的能量' }, { title: '共生', note: '管虫和细菌' }, { title: '未来', note: '采矿与保护' }] },
    statement: { text: '生命不一定需要阳光，但一定需要能量。', attribution: '课程要点', context: '热泉把这个问题摆到了我们面前。' },
    'kpi-hero': { value: '400', unit: '°C', label: '热泉出口水温', context: '高压下海水不会沸腾', source: '示例数据' },
    'kpi-cards': { title: '一口热泉的数字', focus: 0, items: [{ value: '2500', unit: 'm', label: '深度' }, { value: '400', unit: '°C', label: '出口水温' }, { value: '250', unit: '倍', label: '海底大气压' }] },
    'compare-pair': { title: '两种能量来源', left: { label: '光合作用', value: '0', unit: 'm 以下', note: '阳光到不了深海' }, right: { label: '化学合成', value: '2500', unit: 'm', note: '热泉旁照样繁盛' }, focus: 'right', verdict: '深海靠的是化学能。' },
    'comparison-matrix': { title: '三类海底环境', highlight: 1, columns: ['', '热泉', '冷泉', '深海平原'], rows: [['温度', '高', '低', '低'], ['能量', '硫化氢', '甲烷', '有机碎屑'], ['生物量', '很高', '高', '低']] },
    'financial-table': { title: '航次经费（示例）', unit: '万元', header: ['项目', '金额'], rows: [['船时', '120'], ['潜水器', '80'], ['采样分析', '35']], totals: ['合计', '235'] },
    'editorial-split': { title: '水温在半年里升了 33 °C', body: '同一口热泉连续监测六个月，出口水温持续上升。', chart, takeaway: '活动在增强。' },
    'image-mosaic': { title: '热泉群落', images: [{ src: img, caption: '烟囱' }, { src: img, caption: '管虫' }, { src: img, caption: '盲虾' }, { src: img, caption: '细菌垫' }] },
    'image-strip': { title: '三种常见生物', items: [{ src: img, title: '巨型管虫', note: '没有嘴和消化道' }, { src: img, title: '盲虾', note: '背上有感光器官' }, { src: img, title: '铠甲蜗牛', note: '外壳含铁' }] },
    'product-spec-hero': { title: '载人潜水器', image: img, specs: [{ label: '最大深度', value: '7000', unit: 'm' }, { label: '乘员', value: '3', unit: '人' }, { label: '续航', value: '12', unit: 'h' }], note: '示例参数' },
    'dashboard-grid': { title: '监测看板', kpis: [{ value: '395', unit: '°C', label: '水温' }, { value: '6.1', label: 'pH' }, { value: '12', unit: '个', label: '在线传感器' }], chart, side: { title: '本周', rows: [['采样', '4 次'], ['异常', '0']] } },
    'process-flow': { title: '一次下潜的流程', active: 2, note: '在海底停留约 4 小时。', steps: [{ value: '1', label: '布放' }, { value: '2', label: '下潜' }, { value: '3', label: '作业' }, { value: '4', label: '上浮' }, { value: '5', label: '回收' }] },
    pyramid: { title: '热泉食物链', layers: [{ title: '鱼和蟹', note: '捕食者' }, { title: '管虫、贝类', note: '与细菌共生' }, { title: '化能细菌', note: '一切的基础' }] },
    'strategy-house': { title: '深海保护的三根柱子', goal: '让热泉生态长期存在', base: '持续的科学监测', pillars: [{ title: '划定保护区', note: '禁止采矿' }, { title: '减少扰动', note: '控制采样' }, { title: '公开数据', note: '共享研究' }] },
    funnel: { title: '样本从采集到发表', unit: '份', stages: [{ label: '采集', value: 120 }, { label: '完好', value: 96 }, { label: '测序', value: 60 }, { label: '发表', value: 18 }] },
    cycle: { title: '硫的循环', center: '热泉', steps: [{ title: '喷出', note: '硫化氢' }, { title: '氧化', note: '细菌获能' }, { title: '沉积', note: '硫化物' }, { title: '再溶解', note: '回到海水' }] },
    roadmap: { title: '研究计划', milestones: [{ date: '2026 Q1', title: '布放传感器', done: true }, { date: '2026 Q3', title: '第一次回收' }, { date: '2027 Q1', title: '发表结果' }] },
    gantt: { title: '航次安排', from: '2026-03-01', to: '2026-06-30', tasks: [{ label: '准备', start: '2026-03-01', end: '2026-03-31', state: 'done' }, { label: '出海', start: '2026-04-05', end: '2026-05-10', state: 'active' }, { label: '分析', start: '2026-05-01', end: '2026-06-30', state: 'next' }], today: '2026-04-20', todayLabel: '今天' },
    'tile-map': { title: '已知热泉分布（示意）', body: '集中在洋中脊和弧后盆地。', cols: 6, rows: 3, tiles: [{ label: '大西洋中脊', col: 1, row: 1, on: true }, { label: '东太平洋', col: 4, row: 1, on: true }, { label: '印度洋', col: 3, row: 2, on: true }, { label: '西太平洋', col: 5, row: 0, on: false }] },
    'team-grid': { title: '研究小组', people: [{ name: '林海', role: '首席科学家', mark: '林' }, { name: '周岩', role: '地球化学', mark: '周' }, { name: '陈澜', role: '微生物', mark: '陈' }] },
    fishbone: { title: '传感器失效的原因', effect: '数据中断', categories: [{ title: '环境', causes: ['高温', '腐蚀'] }, { title: '设备', causes: ['密封老化'] }, { title: '操作', causes: ['布放角度'] }] },
  };
}

// What each component is for, and when not to use it, in the Studio's language.
export const CATALOG_ZH = {
  'hero-cover': ['开场：一张图撑起主题', '没有好照片；照片太乱，标题没有安静的一侧'],
  'type-cover': ['开场：靠文字本身', '标题太长（大字号超过三行）'],
  chapter: ['章节过渡', '八页以下的短稿，过渡页只是凑数'],
  agenda: ['分几部分讲', '超过 6 项'],
  statement: ['一个观点或一句引语', '没人说过的话；把转述当引语'],
  'kpi-hero': ['一个数字就是重点', '数字没有来源或推算'],
  'kpi-cards': ['2–4 个并列的指标', '超过 4 个；没有数据的装饰趋势线'],
  'compare-pair': ['A 和 B 比同一个量，条形按比例', '单位不同的两个值'],
  'comparison-matrix': ['几个选项 × 几条标准', '格子文字太长；标准少于 3 条（用 A/B 对照）'],
  'financial-table': ['要看准确数值和合计', '图表更能看出规律；超过 9 行'],
  'editorial-split': ['解释和证据并排', '图表没有明确结论'],
  'image-mosaic': ['同一场景的几个角度', '照片之间没关系；分辨率太低'],
  'image-strip': ['2–4 个并列的图文项', '不是顺序却加了编号'],
  'product-spec-hero': ['一个物件和它的参数', '数值和单位粘在一起；超过 6 个参数'],
  'dashboard-grid': ['一眼看清现状', '所有数字一样醒目'],
  'process-flow': ['有先后的步骤', '超过 7 步'],
  pyramid: ['下层托着上层的层级', '其实不分层的几项'],
  'strategy-house': ['几根支柱共同托起一个目标', '支柱和目标没有支撑关系'],
  funnel: ['数量一步步变少', '各阶段没有真实数值'],
  cycle: ['首尾相接、循环往复', '单向流程画成了圈'],
  roadmap: ['时间上的里程碑', '超过 7 个节点'],
  gantt: ['同时进行、有重叠的工作', '超过约 9 行'],
  'tile-map': ['分布在哪里（等面积方格）', '暗示精确地理；面积有含义时'],
  'team-grid': ['人和分工', '用图库人像代替真实成员'],
  fishbone: ['按类别归纳原因', '原因没有证据'],
};
