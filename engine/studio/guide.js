// 使用指南: how the Studio works, in the order people use it. Opened from the help
// button, the empty feed, and once on first run.
import { S, $, esc, MOD, openSheet } from './core.js';
import * as A from './actions.js';
import { pickPptx } from './importer.js';
import { activeTour, startTour, stopTour, toursHtml, bindTourList } from './tour.js';

const STEPS = (agent) => [
  ['准备一份演示文稿', `可以新建项目，或将 PPTX、HTML 拖到画布上导入。HTML 支持静态排版和内嵌图片，不运行网页脚本。导入后可继续编辑、交给 Agent 优化或导出为 PPTX。原文件保留。`],
  ['自己动手改', '单击选中，拖动移动，拖角缩放；双击改文字。整页铺满图片时，按住 ' + MOD + ' 拖动就是框选。右侧「设计」里调颜色、字号、对齐。改错了按 ' + MOD + ' Z 撤销。'],
  [`交给 ${agent} 改`, `先选中要改的东西（不选就是整页；在空白处拖出一个框，就是那一块区域），在右下角写要求，按 Enter 发送。${agent} 只会改你选中的范围，改完的每一步都能撤销。`],
  ['附上参考资料', '点回形针，或把图片、PDF、Word、Excel、PPT 拖到输入框，截图可以直接 ' + MOD + ' V 粘贴。Agent 会读文件内容，不只是文件名。'],
  ['演示和导出', '「演示」全屏播放，方向键翻页。「导出」生成可以继续在 PowerPoint 里编辑的 .pptx。'],
];

export function guideSheet({ onShortcuts } = {}) {
  if (activeTour()?.id==='onboarding') stopTour();
  const agent = A.fixedTarget()?.name || 'Agent';
  const ts = A.targetStatus();
  const conn = !ts ? '' : ['listening', 'working', 'idle'].includes(ts.kind)
    ? `<p class="guide-conn ok">${esc(ts.label)}。</p>`
    : S.connection ? '<p class="guide-conn">在右侧顶部选择助手。点击连接可检查本机 CLI。WorkBuddy 可使用桌面版内置命令。发送后先预览提案，再决定是否应用。</p>'
    : `<p class="guide-conn">${esc(agent)} 现在没连接。任务会先排队；点右侧的「打开 ${esc(agent)} 并复制指令」，在 ${esc(agent)} 里按 Enter，它就会开始接手。</p>`;
  const { host, close } = openSheet(`<h2>使用指南</h2>
    <h3 class="guide-h">跟着点一遍</h3>
    <p class="dim guide-sub">每个教程几步，在真实界面上亲手操作，做到了才进入下一步。会改内容的教程可以在练习项目里做。</p>
    ${toursHtml()}
    <details class="guide-more"><summary>文字说明：怎么用</summary>
    <ol class="guide-steps">${STEPS(agent).map(([t, d]) => `<li><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join('')}</ol></details>
    ${conn}
    <div class="sheet-acts"><button type="button" class="btn ghost np-import" id="gImport">导入 .pptx…</button><button type="button" class="btn" id="gKeys">快捷键</button><button class="btn primary" data-close>知道了</button></div>`);
  bindTourList(host, close);
  setTimeout(() => host.querySelector('[data-tour]')?.focus(), 0);   // start at the tutorials, not the bottom button
  $('#gImport', host).onclick = () => { close(); pickPptx(); };
  $('#gKeys', host).onclick = () => { close(); onShortcuts?.(); };
  try { localStorage.setItem('zppt.guide.seen', '1'); } catch { /* private mode */ }
}

// Start only on an idle editor. Never open a second overlay on an import,
// replace a sheet or interrupt someone who started typing during startup.
let pending;
export function offerGuideOnce() {
  pending?.abort();
  const project = S.projectId;
  if (!project || !S.store) return;
  try { if (localStorage.getItem('zppt.guide.seen') === '1') return; } catch { return; }
  const idle=pending=new AbortController();
  const cancel=()=>idle.abort();
  for(const event of ['pointerdown','keydown','input'])window.addEventListener(event,cancel,{capture:true,signal:idle.signal});
  const timer=setTimeout(()=>{
    cancel();
    if (project!==S.projectId || !S.store || activeTour() || $('#sheet.on, #menu.on, .inline-editor') ||
        document.activeElement?.matches('#app input,#app textarea,#app [contenteditable]') || S.store.pending.length ||
        S.jobs.some(j=>['claimed','running'].includes(j.status))) return;
    try {
      if (localStorage.getItem('zppt.guide.seen') === '1') return;
      localStorage.setItem('zppt.guide.seen','1');
    } catch { return; }
    startTour('onboarding',{automatic:true});
  },520);
  idle.signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
}

