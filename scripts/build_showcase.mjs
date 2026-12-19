#!/usr/bin/env node
// Builds the component showcase: three short decks, one per art direction,
// every slide made by one component from src/components (T-026).
//
//   node scripts/build_showcase.mjs [--home <dir>]
//
// Writes projects showcase-copper / showcase-bench / showcase-field under
// Optional sample JPGs can be placed under <home>/showcase-images.
import fs from 'node:fs';
import path from 'node:path';
import { Store } from '../src/runtime/store.js';
import { componentOps, KINDS } from '../src/components/catalog.js';
import { themeFor, DIRECTIONS } from '../src/components/directions.js';
import { MOTION_EFFECTS } from '../src/runtime/deck.js';
import { defaultHome } from '../src/config.js';

const home = process.argv.includes('--home') ? path.resolve(process.argv[process.argv.indexOf('--home') + 1]) : defaultHome();
const store = new Store(path.join(home, 'projects'));
const actor = { kind: 'agent', id: 'showcase-builder', name: 'showcase' };
const photoDir = path.join(home, 'showcase-images');
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const testCount = fs.readdirSync(path.join(repo, 'tests')).filter((f) => f.endsWith('.test.js'))
  .reduce((n, f) => n + (fs.readFileSync(path.join(repo, 'tests', f), 'utf8').match(/^test\(/gm) || []).length, 0);

// ---- derived numbers (40 kW rack, 1 mΩ path)
const P = 40000, Rm = 0.001;
const amps = (v) => P / v, loss = (v) => amps(v) ** 2 * Rm;
const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const r0 = (x) => String(Math.round(x));
const funnel = [100]; for (let i = 0; i < 5; i++) funnel.push(funnel[i] * 0.97);

const PHOTOS = { aisle: 'aisle', psu: 'psu-8922', macro: 'psu-macro', waves: 'lab-waveforms', circuit: 'lab-circuit', board: 'lab-board', sim: 'lab-sim' };

function photoFiles() {
  if (!fs.existsSync(photoDir)) return {};
  const files = fs.readdirSync(photoDir);
  return Object.fromEntries(Object.entries(PHOTOS).map(([k, pre]) => [k, files.find((f) => f.startsWith(pre) && f.endsWith('.jpg'))]).filter(([, f]) => f));
}

const DECKS = (img) => ({
  'showcase-copper': {
    title: 'Showcase · 铜夜 Copper Night', direction: 'copper-night',
    slides: [
      ['hero-cover', { title: 'What powers\nan AI answer?', subtitle: 'How electricity reaches the chips in an AI data center, and why so much of it ends up as heat.', meta: 'Speaker 04 · power electronics', image: img.aisle, alt: 'Data center aisle', focus: 'right' }],
      ['agenda', { title: 'Four stops', image: img.aisle, current: 0, items: [
        { title: 'From the grid to the chip', note: 'Power changes form five times on the way in.' },
        { title: 'The box in every server', note: 'Where AC from the building becomes 48 V DC.' },
        { title: 'Why the voltage keeps rising', note: 'One rack, two voltages, very different heat.' },
        { title: 'What I want to work on', note: 'Simulation and the bench, side by side.' }] }],
      ['process-flow', { title: 'From the grid to the chip, power changes form five times', active: 3, note: 'Inside the server: this is where I work.', steps: [
        { value: '10 kV', label: 'Grid feed\nAC' }, { value: '400 V', label: 'Transformer\nAC' }, { value: '400 V', label: 'Backup supply\nAC → DC → AC' },
        { value: '48 V', label: 'Server power supply\nAC → DC' }, { value: '12 V', label: 'Board converter\nDC → DC' }, { value: '0.8 V', label: 'Chip regulator\nDC → DC' }],
        source: 'Typical voltages in a conventional data center.' }],
      ['product-spec-hero', { title: 'Every server has one of these.', image: img.macro, alt: 'Server power supply, close up', specs: [
        { label: 'Takes in', value: 'AC', unit: 'from the building' }, { label: 'Gives out', value: '48', unit: 'V DC' },
        { label: 'Rack it feeds (scenario)', value: '40', unit: 'kW' }, { label: 'Current at 48 V', value: r0(amps(48)), unit: 'A' }],
        note: 'Rack current derived: I = P / V = 40 kW / 48 V.' }],
      ['chapter', { number: '03', title: 'Why engineers keep raising the voltage', summary: 'Same rack, same copper. Only the voltage changes.', image: img.macro, alt: 'Copper windings' }],
      ['compare-pair', { title: 'One 40 kW rack, fed through 1 mΩ of copper', focus: 'right', reveal: 'click',
        left: { label: 'Fed at 48 V', value: r0(amps(48)), unit: 'A', note: `${r0(loss(48))} W lost as heat in the copper.` },
        right: { label: 'Fed at 800 V', value: r0(amps(800)), unit: 'A', note: `${f1(loss(800))} W lost as heat in the copper.` },
        verdict: `Current falls ${r0(amps(48) / amps(800))} times. Heat falls about ${Math.round(loss(48) / loss(800) / 10) * 10} times.`,
        source: 'Derived: I = P / V; loss = I²R with R = 1 mΩ.' }],
      ['fishbone', { title: 'Where the heat in a power supply comes from', effect: 'Heat in the server power supply', categories: [
        { title: 'Conduction', causes: ['I²R in copper', 'Switch on-resistance', 'Connector contacts'] },
        { title: 'Switching', causes: ['Turn-on / turn-off overlap', 'Gate drive', 'Diode recovery'] },
        { title: 'Magnetics', causes: ['Core loss', 'Winding loss', 'Skin effect at high frequency'] },
        { title: 'Housekeeping', causes: ['Control circuits', 'Standby power', 'The fan itself'] }] }],
      ['image-mosaic', { title: 'From the bench to the rack', images: [
        { src: img.psu, caption: 'A server power supply' }, { src: img.waves, caption: 'Checking waveforms on the bench' },
        { src: img.circuit, caption: 'Testing a circuit' }, { src: img.board, caption: 'Talking through a design' }] }],
    ],
  },
  'showcase-bench': {
    title: 'Showcase · 白台 Bench White', direction: 'bench-white',
    slides: [
      ['type-cover', { title: 'zuoyi-ppt\n组件库 v0.1', subtitle: `${KINDS.length} 个可编辑组件，3 个美术方向，同一份 Deck JSON`, meta: '2026-12-07 · 研发内部', image: img.macro, alt: '电源特写' }],
      ['kpi-cards', { title: '这一版交付了什么', focus: 0, items: [
        { value: String(KINDS.length), unit: '个', label: '页面组件', note: '每个组件输出可编辑元素：稳定 id、组、角色和动效。' },
        { value: String(MOTION_EFFECTS.size), unit: '种', label: '入场动效', note: '在 PowerPoint 放映时检查播放效果。' },
        { value: String(testCount), unit: '项', label: '自动化测试', note: '使用 npm test 运行测试。' },
        { value: String(Object.keys(DIRECTIONS).length), unit: '个', label: '美术方向', note: '铜夜、白台、深场，共用同一套组件。' }],
        source: '数字由构建脚本从当前仓库统计。' }],
      ['strategy-house', { title: '产品结构', goal: 'Agent 可控，人随时精准修改', base: 'Deck JSON 是唯一事实来源：所有修改走同一条事务通道', pillars: [
        { title: 'Runtime', note: '修订号、作用域、撤销与重做，冲突时拒绝陈旧写入。' },
        { title: 'Studio', note: '实时看 Agent 工作；选中组件或元素，直接提要求。' },
        { title: 'Skill', note: '按需加载：美术方向、内容关系、组件、动效、质量关。' },
        { title: '导出', note: '原生文本、形状、图表、表格与原生动画，不用整页截图。' }] }],
      ['cycle', { title: '选区就是任务边界', center: '一份\nDeck JSON', focus: 2, steps: [
        { title: 'Agent 搭页面', note: '小批量提交，人能看到每一步' }, { title: '人在 Studio 里看', note: '随时移动、改字、锁定' },
        { title: '选中并提要求', note: '整组或单个元素' }, { title: 'Agent 只改选区', note: '越界的修改被拒绝' },
        { title: '渲染与检查', note: '溢出、对比度、越界' }] }],
      ['pyramid', { title: 'Skill 的层次：上层依赖下层', layers: [
        { title: '质量关', note: '每页渲染 + validate；导出后读回动画；PowerPoint 实测' },
        { title: '动效', note: '绑定稳定 id 的入场时间轴，HTML 与 PPTX 同一份排程' },
        { title: '组件', note: `${KINDS.length} 个组件，按内容关系选择` },
        { title: '叙事与版式', note: '页面目的 → 内容关系 → 组件' },
        { title: '场景图', note: '每个对象有 id、组、角色；选区即修改边界' }] }],
    ],
  },
  'showcase-field': {
    title: 'Showcase · 深场 Deep Field', direction: 'deep-field',
    slides: [
      ['hero-cover', { title: '一个 AI 回答\n背后的电', subtitle: '从电网到芯片，电压变了五次；每一次都有一部分变成热。', meta: '深场 · 数据方向样例', image: img.psu, alt: '服务器电源', focus: 'right' }],
      ['chapter', { number: '01', title: '把电送进机柜', summary: '同一个机柜，换一个电压，铜里的热差几百倍。', image: img.aisle, alt: '数据中心通道' }],
      ['kpi-hero', { value: String(Math.round(loss(48) / loss(800) / 10) * 10), unit: '倍', label: '800 V 供电时，铜排里的热只有 48 V 的约 1/280', context: `同一个 40 kW 机柜、同一段 1 mΩ 的铜。电流从 ${r0(amps(48))} A 降到 ${r0(amps(800))} A，热和电流的平方成正比。`, image: img.macro, alt: '电源绕组', source: '推导：I = P / V，损耗 = I²R，R = 1 mΩ。' }],
      ['editorial-split', { title: '电压翻倍，电流减半，热剩四分之一', body: '机柜功率固定为 40 kW。供电电压越高，同样的功率需要的电流越小；铜里的损耗按电流平方下降。', takeaway: '这就是机柜供电从 48 V 走向 800 V 的理由。', chart: { type: 'line', categories: ['48 V', '200 V', '400 V', '800 V'], series: [{ name: '电流 (A)', values: [48, 200, 400, 800].map((v) => Math.round(amps(v))) }], unit: 'A' }, source: '推导：I = 40 kW / V。' }],
      ['dashboard-grid', { title: '40 kW 机柜，1 mΩ 铜排：四种供电电压', focus: 3, kpis: [
        { value: r0(amps(48)), unit: 'A', label: '48 V 时的电流' }, { value: r0(amps(200)), unit: 'A', label: '200 V' }, { value: r0(amps(400)), unit: 'A', label: '400 V' }, { value: r0(amps(800)), unit: 'A', label: '800 V' }],
        chart: { type: 'column', categories: ['48 V', '200 V', '400 V', '800 V'], series: [{ name: '铜排损耗 (W)', values: [48, 200, 400, 800].map((v) => Number(f1(loss(v)))) }], unit: 'W' },
        side: { title: '损耗 = I²R', rows: [['电压', '电流', '损耗'], ...[48, 200, 400, 800].map((v) => [`${v} V`, `${r0(amps(v))} A`, `${f1(loss(v))} W`])] },
        source: '推导：I = P / V，损耗 = I²R；P = 40 kW，R = 1 mΩ。' }],
      ['funnel', { title: '每转换一次，剩下的电就少一点', unit: 'kW', stages: [
        { label: '电网输入', value: f1(funnel[0]) }, { label: '变压器', value: f1(funnel[1]) }, { label: '备用电源', value: f1(funnel[2]) },
        { label: '服务器电源', value: f1(funnel[3]) }, { label: '板级转换', value: f1(funnel[4]) }, { label: '芯片稳压', value: f1(funnel[5]) }],
        source: '情景假设，不是实测：每级效率都按 97% 计。' }],
      ['tile-map', { title: '算力往西走', body: '“东数西算”布局 8 个国家算力枢纽：东部贴近用户，西部有电、有地、气候凉。', cols: 8, rows: 6, legend: '国家算力枢纽节点', tiles: [
        { label: '新疆', col: 0, row: 1 }, { label: '甘肃', col: 2, row: 2, on: true }, { label: '宁夏', col: 3, row: 2, on: true }, { label: '内蒙古', col: 4, row: 1, on: true },
        { label: '东北', col: 6, row: 0 }, { label: '京津冀', col: 5, row: 2, on: true }, { label: '山东', col: 6, row: 2 }, { label: '青藏', col: 1, row: 3 },
        { label: '成渝', col: 3, row: 3, on: true }, { label: '华中', col: 4, row: 3 }, { label: '长三角', col: 6, row: 3, on: true }, { label: '云南', col: 2, row: 4 },
        { label: '贵州', col: 3, row: 4, on: true }, { label: '湖南', col: 4, row: 4 }, { label: '福建', col: 6, row: 4 }, { label: '广西', col: 4, row: 5 }, { label: '粤港澳', col: 5, row: 5, on: true }],
        source: '方格位置示意相对方位，不表示面积和精确地理。来源：国家发改委等，“东数西算”工程，2022 年 2 月。' }],
      ['image-strip', { title: '在实验室里学到的', items: [
        { src: img.sim, title: '先做仿真', note: '在电脑上把电路跑一遍' }, { src: img.circuit, title: '再测电路', note: '在台子上看真实的波形' }, { src: img.board, title: '讲清楚设计', note: '把想法画出来，讨论哪里不对' }] }],
      ['roadmap', { title: 'zuoyi-ppt 走到了哪里', milestones: [
        { date: '12/6', title: '运行时闭环', note: 'Agent 与人共改一份 Deck', done: true },
        { date: '12/6', title: 'Skill v0.2', note: '按需加载的设计方法', done: true },
        { date: '12/7', title: 'HTML 演示', note: '元素动效 + 原生动画导出', done: true },
        { date: '12/7', title: 'Studio 重做', note: '顺滑编辑与选区提问', done: true },
        { date: '12/7', title: '组件库 v0.1', note: `${KINDS.length} 个组件，3 个方向`, done: true },
        { date: '待 Codex', title: 'PowerPoint 实测', note: 'T-025：播放与读回', done: false },
        { date: '待项目组', title: '盲评', note: 'T-017：方案对比打分', done: false }] }],
    ],
  },
});

// a photo slot that is present but empty (sample photos not on this machine)
const missingPhoto = (v) => v && typeof v === 'object' && Object.entries(v).some(([k, x]) => ((k === 'image' || k === 'src') && x === undefined) || missingPhoto(x));

function buildAll() {
  const files = photoFiles();
  const report = { projects: [], skipped: [] };
  for (const [pid, spec] of Object.entries(DECKS({}))) {
    const dir = path.join(store.root, pid);
    if (fs.existsSync(dir)) throw Error('Showcase project exists. Choose a new --home directory.');
    store.projects.delete(pid);
    const proj = store.create({ id: pid, title: spec.title });
    const img = {};
    for (const [k, f] of Object.entries(files)) img[k] = proj.addAsset(f, fs.readFileSync(path.join(photoDir, f)));
    const decks = DECKS(img);
    proj.apply({ actor, summary: 'theme', ops: [{ op: 'set_deck', props: { theme: themeFor(spec.direction) } }] });
    decks[pid].slides.forEach(([kind, data], i) => {
      if (missingPhoto(data)) { report.skipped.push(`${pid} #${i + 1} ${kind}: photo not found`); return; }
      const sid = `s${String(i + 1).padStart(2, '0')}`;
      const id = `${sid}_${kind.replace(/-/g, '_')}`.slice(0, 40);
      const ops = [{ op: 'add_slide', slide_id: sid, title: `组件 ${kind} · 方向 ${spec.direction}` }, ...componentOps(sid, kind, { id, direction: spec.direction, data })];
      proj.apply({ actor, summary: `${kind}`, ops });
    });
    const issues = proj.validate();
    report.projects.push({ id: pid, slides: proj.deck.slides.length, elements: proj.deck.slides.reduce((n, s) => n + s.elements.length, 0), issues: issues.issues ?? issues });
  }
  return report;
}

// The server keeps open projects in memory; rewriting them underneath it would
// let its next write clobber the rebuild. Stop it first.
try {
  const info = JSON.parse(fs.readFileSync(path.join(home, '.zppt', 'server.json'), 'utf8'));
  process.kill(info.pid, 0);
  console.error(`zuoyi-ppt server is running (pid ${info.pid}); stop it, run this again, then restart it.`);
  process.exit(2);
} catch (e) { if (e.code !== 'ENOENT' && e.code !== 'ESRCH') throw e; }

const rep = buildAll();
console.log(JSON.stringify(rep, null, 1));
