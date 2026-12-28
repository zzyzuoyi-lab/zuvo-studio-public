import en from './en.js';
import cliEnglish from './cli-en.js';
Object.assign(en,cliEnglish);

const key='zuvo.ui.language';
const values=new WeakMap();
let lang='zh-CN';
try {lang=localStorage.getItem(key) || (window.chrome?.webview&&!navigator.language.startsWith('zh')?'en':'zh-CN')} catch {}
const attrs=['title','aria-label','placeholder'];
const skip='.zp-stage,.zp-el,.bubble,.mini,script,style,code,[contenteditable],#projName,#stage,#cxChoice,#cxModel option:not(:first-child),.hb-card b,.hx-entry-text,[data-user],.attach-name,pre';
const patterns=[
  [/^已导入 (\d+) 页$/,'Imported $1 slides'],
  [/^视频为 (\d+×\d+)，.*4K.*$/,'The $1 video may lag or fail to open on mobile. Save a 720p or 1080p H.264 copy.'],
  [/^停用 (.+) 并注销其全部会话？已发布作品仍保留。$/,'Disable $1 and sign out all sessions? Published items will be kept.'],
  [/^将统一 (\d+) 个图表的配色和图形样式。自选字体将保留，可撤销。$/,'Apply colors and styles to $1 charts? Fonts are preserved. You can undo this.'],
  [/^(豆包 CLI|腾讯 WorkBuddy CLI|API) · (\d+) 项修改$/,(_,who,n)=>(en[who]||who)+' · '+n+(n==='1'?' change':' changes')],
  [/^(豆包 CLI|腾讯 WorkBuddy CLI) (.+)$/,(_,who,what)=>en[who]+' '+(en[what]||what)],
  [/^第 (\d+) 页 · (.+)$/,'Slide $1 · $2'],[/^新页面 · (.+)$/,'New slide · $1'],
  [/^(\d+) 款$/,'$1 templates'],
  [/^分离部件图 · (\d+) 张可用$/,'Separate parts · $1 available'],
  [/^已关联 (\d+) 个文件 · 匹配 (\d+) · 跳过 (\d+) 项$/,'$1 files · $2 matches · $3 skipped'],
  [/^就绪 (\d+) \/ (\d+) · (.*)$/,'Ready $1 / $2 · $3'],
  [/^已保存到 (.+)$/,'Saved to $1'],
  [/^(\d+) 个文件没有上传成功$/,'$1 files failed to upload'],
  [/^只发送成功的 (\d+) 个$/,'Send $1 uploaded files'],
  [/^确认发送 (\d+) 个附件的摘要$/,'Share excerpts from $1 attachments?'],
  [/^加粗 (.+)$/, 'Bold $1'],
  [/^锁定：Agent 不会改它（(.+)）$/, 'Lock against agent edits ($1)'],
  [/^(\d+) 个结构 · 命中 (\d+) 个 · 预计 (\d+) 轮$/, '$1 layouts · $2 cached · $3 estimated rounds'],
  [/^查看实际请求正文 · (\d+) 字节$/, 'Review exact request · $1 bytes'],
  [/^添加附件：图片、(?:视频、)?PDF.*$/, 'Attach files or paste a screenshot.'],
  [/^自动：系统按能力.*$/, 'Choose automatically or route tasks to a specific agent.'],
  [/^第 (\d+) 页　(.*)$/, 'Slide $1 · $2'],
  [/^源版本 r(\d+)　·　只读$/, 'Source r$1 · Read-only'],
  [/^已选择 (\d+) 页$/, '$1 selected'],
  [/^(\d+) 个元素$/, '$1 objects'],
  [/^(\d+) 步 · (.+)$/,(_,n,s)=>n+' steps · '+(s.includes('没做过')?'New':s.includes('完成')?'Completed':'In progress')+(s.includes('练习项目')?' · Practice available':'')],
  [/^先选中要改的东西.*$/,'Select an object, a slide or a region. Send your request in the agent panel. You can undo each change.'],
  [/^(.+)　·　(.+)$/,(_,a,b)=>(en[a]||a)+' · '+(en[b]||b)],
  [/^(T\d{3})　(.+)$/,(_,id,title)=>id+' · '+(en[title]||title)],
  [/^(.+?)（([A-Za-z0-9+\\-]+)）$/,(_,s,k)=>(en[s]||s)+' ('+k+')'],
  [/^第 ([\d、]+) 页$/,(_,n)=>'Slide '+n.replaceAll('、',', ')],
  [/^(\d+) 页$/,(_,n)=>n==='1'?'1 slide':n+' slides'],
  [/^第 (\d+) 页的一个区域$/,(_,n)=>'Region on slide '+n],
  [/^(.+) · 第 (\d+) 页$/,(_,a,n)=>a.replace(/(\d+) 个元素/,'$1 objects')+' · Slide '+n],
  [/^整份 PPT（(\d+) 页，可增删和调整顺序）$/,(_,n)=>'Entire deck · '+n+' slides'],
  [/^(\d+) 个方向$/,'$1 styles'],[/^(\d+) 个作品$/,'$1 studies'],
  [/^(\d+) 项技法 · (\d+) 个作品(?: · (\d+) 项基础演示)?$/,(_,n,m,k)=>n+' techniques · '+m+' studies'+(k?' · '+k+' demos':'')],
  [/^(\d+) \/ (\d+) 页$/,'$1 / $2 slides'],
  [/^((?:Codex|DeepSeek Harness)) (.+)$/,(_,who,what)=>who+' '+(en[what]||what)],
  [/^告诉 (.+) 这份 PPT 讲什么、给谁看…$/,'Describe the topic and audience…'],
  [/^告诉 (.+) 怎么改选中的部分…$/,'Ask $1 to edit the selection…'],
  [/^告诉 (.+) 整份 PPT 要怎么改…$/,'Ask $1 to edit this deck…'],
  [/^告诉 (.+) 这几页要怎么改…$/,'Ask $1 to edit these slides…'],
  [/^告诉 (.+) 这一页要怎么改…$/,'Ask $1 to edit this slide…'],
  [/^先写下来，(.+) 连上后会接着做…$/,'Draft a request…'],
  [/^交给 (.+) 改$/,'Edit with $1'],[/^交给 (.+)$/,'Ask $1'],
  [/^让 (.+) 改这一页$/,'Ask $1 to edit this slide'],
  [/^等待 (.+) 接单$/,'Waiting for $1'],[/^等 (.+) 连接$/,'Waiting for $1'],
  [/^连接后将按顺序处理 (\d+) 项已提交的任务。$/,'Connecting will run $1 queued requests.'],
  [/^已同步 · 版本 r(\d+)$/,'Synced · r$1'],[/^指定 · (.+)$/,'Assigned · $1'],
  [/^(\d+) 分钟前$/,'$1 min ago'],[/^(\d+) 秒前$/,'$1 s ago'],
  [/^(\d+) 小时前$/,'$1 h ago'],[/^(.+)（([A-Za-z0-9?\\+-]+)）$/,(_,s,k)=>(en[s]||s)+' ('+k+')'],
  [/^模型记录 · (.+)$/,(_,s)=>'Model record · '+(en[s]||s)],
  [/^请求　(.+)$/,(_,s)=>'Requested: '+s.replace('手动指定','Manual').replace('跟随 Codex 默认配置','Codex default').replace('跟随 DeepSeek 默认配置','DeepSeek default')],
  [/^线程配置　(.+)$/,'Session: $1'],
  [/^实际模型未由协议确认，实际推理强度未确认$/,'Execution model and reasoning effort not reported'],
  [/^第 (\d+) 个动画$/,'Animation $1'],
  [/^(.+) · 内置$/,(_,s)=>(en[s]||s)+' · Built-in'],
  [/^(.+) · 已导入$/,(_,s)=>s+' · Imported'],
  [/^(.*)（需安装）$/,(_,s)=>(en[s]||s)+' (install)'],
  [/^第 (\d+) 页 · 共 (\d+) 份$/,'Page $1 · $2 templates'],
  [/^(\d+) 秒$/,'$1 s'],
];
export function translate(s) {
  if(lang!=='en'||!s||!/[一-鿿]/.test(s))return s;
  const k=s.trim();
  if(k.includes('　·　')&&!k.startsWith('源版本'))return k.split('　·　').map(w=>en[w]||w).join(' · ');
  let v=en[k];
  if(!v) for(const [re,to] of patterns)if(re.test(k)){v=k.replace(re,to);break}
  return v?s.replace(k,()=>v.replace(/豆包 CLI|腾讯 WorkBuddy CLI/g,w=>en[w])):s;
}
function update(node,attr) {
  const value=attr?node.getAttribute(attr):node.data;
  if(!value)return;
  const map=values.get(node), record=map?.[attr];
  const raw=record?.shown===value?record.raw:value;
  const next=translate(raw);
  if(next===value)return;
  const saved=map||{};
  saved[attr]={raw,shown:next};values.set(node,saved);
  if(attr)node.setAttribute(attr,next);
  else node.data=next;
}
function apply(node) {
  if(node.nodeType===3){
    if(node.parentElement && !node.parentElement.closest(skip+',textarea'))update(node,'');
    return;
  }
  if(node.nodeType!==1||node.closest(skip))return;
  for(const attr of attrs)if(node.hasAttribute(attr))update(node,attr);
  if(node.matches('[data-lang-switch]')){
    node.textContent=lang==='en'?'中文':'EN';
    node.title=lang==='en'?'切换为简体中文':'Switch to English';
    node.setAttribute('aria-label',node.title);
    return;
  }
  for(const child of node.childNodes)apply(child);
}
export function setLanguage(value) {
  lang=value==='en'?'en':'zh-CN';
  document.documentElement.lang=lang;
  try{localStorage.setItem(key,lang)}catch{}
  apply(document.body);
  window.dispatchEvent(new CustomEvent('zuvo-language',{detail:lang}));
}
export function bindLanguage() {
  setLanguage(lang);
  document.addEventListener('click',e=>{
    if(e.target.closest('[data-lang-switch]'))setLanguage(lang==='en'?'zh-CN':'en');
  });
  const watch=new MutationObserver(records=>{
    for(const r of records) {
      if(r.type==='attributes'){
        if(!r.target.closest(skip+', [data-lang-switch]'))update(r.target,r.attributeName);
      } else if(r.type==='characterData')apply(r.target);
      else for(const el of r.addedNodes)if(el.isConnected)apply(el);
    }
  });
  watch.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attrs});
  addEventListener('storage',e=>{if(e.key===key&&e.newValue!==lang)setLanguage(e.newValue)});
}
