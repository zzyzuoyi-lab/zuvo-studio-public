// First-use tour. The normal Studio event handlers own every operation.
// Persist only the chapter number and explicit skips, never user input.
import {S,$,esc,toast} from './core.js';

const say=(zh,en)=>document.documentElement.lang==='en'?en:zh;
const chapters=['materials','agent','pitch','library'];
const visible=el=>el && !el.hidden && el.getClientRects().length && el.getBoundingClientRect().width>1;
const sheet=()=>$('#sheet.on');
const provider=()=>visible($('#agentChoice'))?'#agentChoice':visible($('#routeAgent'))?'#routeAgent':'#presence';
const option=()=>S.connection?.phase==='working'?'#presence':
  ['#routeStatus .cx-more','#configApi','#cliAction'].find(s=>visible($(s))&&!$(s).disabled) || '#presence';
const pitch=()=>!!S.store?.base.theme.competition;

export function onboardingItem(status) {
  if(!S.store)return '';
  const paused=status.kind==='paused';
  const action=paused?say('继续','Resume'):status.kind==='done'?say('再来一次','Replay'):say('开始','Start');
  return `<section class="ob-entry" data-user>
    <div><b>${say('初次使用 Zuvo','Get started with Zuvo')}</b>
      <small>${paused?say('继续第 '+(status.step+1)+' 步','Resume at step '+(status.step+1)):
        say('关联素材、选择助手、试用国赛路演和设计库','Media, agents, pitch mode and the design library')}</small></div>
    <div>${paused?'<button type="button" class="btn sm ghost" data-tour="onboarding" data-from="0">'+say('重来','Restart')+'</button>':''}
    <button type="button" class="btn sm primary" data-tour="onboarding" data-from="${paused?status.step:0}" data-resume="${paused}">${action}</button></div>
  </section>`;
}

function copy(phase,skipped) {
  switch(phase) {
    case 'materials':return [
      say('从项目素材开始','Start with project media'),
      say('左侧可以关联电脑里的素材目录。先看一眼，稍后再决定是否授权。','A local folder can supply images and reference files. You can look around without granting access.'),
      say('点击左侧的素材目录按钮。','Click the media folder button on the left.')];
    case 'folder':return [
      say('选择你愿意分享的目录','Choose what to share'),
      say('关联后，Codex、DeepSeek 和 Antigravity 可以按任务读取目录内容。只想了解功能，留空就好。','Once linked, Codex, DeepSeek and Antigravity can read files for a task. Leave the field empty to explore without sharing.'),
      say('看完点击「完成」，无需关联。','Click Done to continue without linking a folder.')];
    case 'agent':return [
      say('选择项目助手','Choose a project agent'),
      say('助手负责接收你以后的要求。现在只做选择，不会发送任务。','This sets the recipient of future requests. Selecting one does not send a task.'),
      provider()==='#agentChoice'?say('点击任意助手，也可以点当前选中的助手。','Click any agent, including the selected one.'):
        provider()==='#routeAgent'?say('打开助手列表，选择助手或保留自动选择。','Open the agent list and choose an agent or keep automatic routing.'):
        say('点击顶部的助手状态，查看当前助手。','Click the agent status at the top to view your agent.')];
    case 'connection':return [
      say('查看连接方式','Explore connection options'),
      say('测试连接或提交任务可能使用账号额度。这里只需查看，不会发起测试。','Testing a connection or sending a task may use credits. This step only shows the options.'),
      option()==='#routeStatus .cx-more'?say('点连接区右侧的箭头，展开连接选项。','Click the arrow beside the connection status.'):
        option()==='#presence'?say('点顶部的助手状态，查看连接信息。','Click the status at the top to view the connection.'):
        say('打开高亮的连接设置，无需登录或测试。','Open the highlighted settings. No login or test is required.')];
    case 'settings':return [
      say('连接由你决定','You control the connection'),
      say('需要时再回来设置。完成引导不需要密钥或付费账号。','You can return here later. There is no need for a key or paid account.'),
      sheet()?say('点「取消」或「关闭」返回。','Click Cancel or Close to return.'):
        say('再点一次连接选项的箭头收起。','Click the arrow again to collapse the options.')];
    case 'pitch':return [
      say('试用国赛路演','Try pitch mode'),
      say('该模式让助手围绕论点、实物和测算组织内容。开关会保存到当前文稿，不改已有页面。','Pitch mode focuses on claims, evidence and calculations. The switch is saved to this deck. Existing slides stay intact.'),
      pitch()?say('点一下关闭。再点一次可恢复，或直接跳过。','Click to turn it off. Click again to restore it, or skip this step.'):
        say('点一下开启。再点一次可恢复，或直接跳过。','Click to turn it on. Click again to restore it, or skip this step.')];
    case 'restore':return [
      pitch()?say('国赛路演已开启','Pitch mode is on'):say('国赛路演已关闭','Pitch mode is off'),
      say('设置已保存。退出引导会保留当前状态。','The setting is saved. Leaving the tour keeps the current setting.'),
      say('再点开关恢复原设置，或保留本次选择。','Click the switch again to restore the original setting, or keep your choice.')];
    case 'library':return [
      say('打开设计库','Explore the design library'),
      say('在这里可以预览动画、静态组件和配色方案。空白文稿也能浏览。','Preview animations, components and styles, even in an empty deck.'),
      say('点击画布上方的「设计库」。','Click Design library above the canvas.')];
    case 'choose':return [
      say('任选一款，打开预览','Pick any design to preview'),
      say('仅浏览不会应用到文稿。','Browsing leaves your deck unchanged.'),
      say('点击任意作品封面，或切换分类后再选。','Click a cover or switch categories and choose a design.')];
    case 'done':return [
      skipped?say('引导结束','Tour finished'):say('上手引导已完成','Getting started complete'),
      skipped?say('跳过了 '+skipped+' 步，随时可以在帮助中重来。',skipped+' skipped. Restart the tour from Help anytime.'):
        say('可以继续预览作品。只有主动应用或插入，文稿才会改变。','Keep exploring. Your deck changes only when you apply or insert a design.'),''];
  }
}

export function startOnboarding({card,spot,fromStep,automatic,placeTarget,setTab,saved,save,stop}) {
  const project=S.projectId, originalFocus=document.activeElement;
  const skipped=new Set(fromStep&&Array.isArray(saved?.skipped)?saved.skipped:[]);
  const handlers=new AbortController(),listen={capture:true,signal:handlers.signal};
  let chapter=Number.isInteger(fromStep)?Math.min(chapters.length-1,Math.max(0,fromStep)):0;
  let phase, timer, action, detail, pitchBefore, stopped=false;
  const status=()=>({id:'onboarding',step:chapter,total:chapters.length,phase});
  const button=(key,text,primary=false)=>'<button class="btn sm '+(primary?'primary':'ghost')+'" type="button" data-t="'+key+'">'+esc(text)+'</button>';
  function target() {
    switch(phase) {
      case 'materials':return $('#materialsFolder');
      case 'folder':return $('#sheet.on .sheet-card:has(.mat-dialog)');
      case 'agent':return $(provider());
      case 'connection':return $(option());
      case 'settings':return $('#sheet.on .sheet-card:has(#apiSettings,#cliHelp)')||$('#codexDock');
      case 'pitch':case 'restore':return $('#pitchMode');
      case 'library':return $('[data-ins="library"]');
      case 'choose':return $('#sheet.on .lib');
    }
  }
  function place() {
    if(stopped)return;
    if(phase==='done'){spot.classList.remove('on');return;}
    const el=target();
    if(el && el.closest('#insertBar,.pane'))el.scrollIntoView({block:'nearest',inline:'nearest'});
    placeTarget(el,say('当前控件暂不可用，可以跳过这一步。','This control is unavailable. You can skip this step.'));
  }
  function draw(){
    const done=phase==='done';
    const [title,body,task]=copy(phase,skipped.size);
    card.className='tour-card on ob-card'+(done?' done':'');
    card.dataset.phase=phase;
    card.setAttribute('data-user','');
    card.setAttribute('aria-labelledby','obTitle');
    card.innerHTML=`<div class="tour-top"><span class="ob-label">Zuvo Studio　/　${say('上手引导','Getting started')}</span>
      <span class="tour-prog">${chapter+1} / ${chapters.length}</span></div>
      <div class="ob-progress" aria-hidden="true">${chapters.map((_,i)=>'<i class="'+(skipped.has(i)?'skipped':i<chapter||done?'complete':i===chapter?'current':'')+'"></i>').join('')}</div>
      <div class="ob-copy"><h3 id="obTitle">${esc(title)}</h3><p class="tour-why">${esc(body)}</p>
        ${task?'<p class="tour-do">'+esc(task)+'</p>':''}<p class="tour-lost" hidden></p></div>
      <div class="tour-acts">${done?button('exit',say('结束引导','Finish'),true):
        (chapter>0?button('back',say('上一步','Back')):'')+
        (phase==='restore'?button('keep',say('保留并继续','Keep setting'),true):button('skip',say('跳过这一步','Skip')))+
        '<span class="sp"></span>'+button('later',say('稍后继续','Pause'))+button('exit',say('退出','Exit'))}</div>`;
    place();
  }
  function show(next){
    phase=next;
    action=null;
    draw();
  }
  function enter(){
    if(chapter===1||chapter===2)setTab?.('agent',{open:true});
    save({step:chapter,done:false,skipped:[...skipped]});
    show(chapters[chapter]);
  }
  function closeOwned(){
    if(detail?.isConnected&&sheet()?.contains(detail))$('[data-close]',sheet())?.click();
    if(phase==='settings'&&!sheet())$('.cx-more[aria-expanded="true"]')?.click();
    detail=null;
  }
  function advance(skip=false){
    if(skip){skipped.add(chapter);closeOwned();}
    else skipped.delete(chapter);
    if(chapter===chapters.length-1){
      save({step:0,done:true,skipped:[...skipped]});
      show('done');
      return;
    }
    chapter++;enter();
  }
  function pause(){
    stop();
    toast(say('已保留进度。打开右上角的帮助可以继续。','Progress saved. Resume in Help at the top right.'),{ms:4500});
  }
  function controls(e) {
    const key=e.target.closest('[data-t]')?.dataset.t;
    if(key==='exit')stop();
    else if(key==='later')pause();
    else if(key==='back'&&chapter>0){closeOwned();chapter--;enter();}
    else if(key==='skip')advance(true);
    else if(key==='keep'&&phase==='restore'&&pitch()!==pitchBefore)advance();
  }
  // Pair a real user input with its observed postcondition. Hover, timers,
  // an already selected provider, and edits by another session never count.
  function observe(e) {
    if(stopped||!e.isTrusted||card.contains(e.target)||phase==='done')return;
    const t=e.target;
    if(t.closest('[data-lang-switch]'))return;
    if(t.closest('#helpBtn')){stop();return;}
    if(phase==='materials'&&t.closest('#materialsFolder'))action='openFolder';
    else if(phase==='folder'&&t.closest('.mat-dialog [data-close]'))action='closeFolder';
    else if(phase==='agent'&&t.closest('#agentChoice [data-provider]'))action=t.closest('[data-provider]').dataset.provider;
    else if(phase==='agent'&&t.closest('#routeAgent,#presence'))action='route';
    else if(phase==='connection'&&t.closest(option()))action=t.closest('.cx-more[aria-expanded="true"]')?'collapse':option();
    else if(phase==='settings'&&t.closest('#apiSettings [data-close],#cliHelp [data-close],.cx-more'))action='closeOptions';
    else if((phase==='pitch'||phase==='restore')&&t.closest('#pitchMode')){
      if(phase==='pitch')pitchBefore=pitch();
      action={expected:!pitch(),revision:S.store.base.revision};
    }
    else if(phase==='library'&&t.closest('[data-ins="library"]'))action='openLibrary';
    else if(phase==='choose'&&t.closest('#libBody .lib-card,#libBody [data-example]'))action='preview';
    else return;
    requestAnimationFrame(check);
  }
  function check(){
    if(stopped)return;
    if(S.projectId!==project||!S.store){stop();return;}
    if(phase==='done')return;
    if(phase==='materials'&&action==='openFolder'&&(detail=$('#sheet.on .mat-dialog')))show('folder');
    else if(phase==='folder'&&!sheet())action==='closeFolder'?advance():show('materials');
    else if(phase==='agent'&&action){
      if(action==='route')advance();
      else if(S.provider===action&&$('#agentChoice [aria-pressed="true"]')?.dataset.provider===action)show('connection');
    }
    else if(phase==='connection'&&action){
      if(action==='#presence'||action==='collapse'&&$('.cx-more[aria-expanded="false"]'))advance();
      else if(action==='#routeStatus .cx-more'&&$('.cx-more[aria-expanded="true"]'))show('settings');
      else if((detail=$('#sheet.on #apiSettings,#sheet.on #cliHelp')))show('settings');
    }
    else if(phase==='settings'&&!(sheet()||$('.cx-more[aria-expanded="true"]')))action==='closeOptions'?advance():show('connection');
    else if((phase==='pitch'||phase==='restore')&&action&&!S.store.pending.length && S.store.base.revision>action.revision &&
       pitch()===action.expected && $('#pitchMode').getAttribute('aria-pressed')===String(action.expected)){
      if(pitch()===pitchBefore)advance();else show('restore');
    }
    else if(phase==='library'&&action==='openLibrary'&&(detail=$('#sheet.on .lib')))show('choose');
    else if(phase==='choose'){
      if(!$('#sheet.on .lib'))show('library');
      else if(action==='preview'&&$('#sheet.on .lib-detail:not([hidden]) .lib-viewer :is(.zp-stage,iframe,img),#sheet.on .static-detail .part-view .zp-stage'))advance();
    }
  }
  function allowed(t) {
    if(phase==='done'||card.contains(t)||t.closest?.('[data-lang-switch],#helpBtn'))return true;
    if(phase==='settings')return !!t.closest?.('#apiSettings [data-close],#cliHelp :is([data-close],summary),.cx-more');
    if(phase==='folder'&&t.closest?.('[data-place],[data-bg],#matDetach'))return false;
    if(phase==='choose'&&t.closest?.('[data-tab=hub],.study-send,.lib-reset,[data-use-page],[data-use-part],[data-use],[data-pick],[data-ask],[data-insert],[data-contest]'))return false;
    if((phase==='pitch'||phase==='restore')&&action&&t.closest?.('#pitchMode'))return false;
    return !!target()?.contains(t);
  }
  function guard(e) {
    if(!e.isTrusted||allowed(e.target))return;
    e.preventDefault();e.stopImmediatePropagation();
  }
  function keydown(e) {
    if(e.key==='Escape'&&!sheet()){
      e.preventDefault();e.stopImmediatePropagation();
      if(phase==='done')stop();else pause();
      return;
    }
    if(phase==='done')return;
    const input=e.target.matches('input,textarea,select,[contenteditable]');
    if(e.key==='?'&&!sheet()&&!input){stop();return;}
    if(e.key==='Tab'){
      const selectors='button:not(:disabled),input:not(:disabled),select:not(:disabled),summary,[tabindex="0"]';
      const list=[...document.querySelectorAll(selectors)].filter(t=>visible(t)&&allowed(t)&&!t.closest('#helpBtn,[data-lang-switch]'));
      if(list.length){
        const at=list.indexOf(document.activeElement);
        list[(at+(e.shiftKey?-1:1)+list.length)%list.length].focus();
        e.preventDefault();e.stopImmediatePropagation();
      }
      return;
    }
    if(input && allowed(e.target))return;
    if(!sheet()&&!e.ctrlKey&&!e.metaKey && (!['Enter',' '].includes(e.key)||!allowed(e.target))){
      e.preventDefault();e.stopImmediatePropagation();
    }
  }
  function preventTest(e){
    if(phase==='settings'&&e.target.id==='apiSettings'){e.preventDefault();e.stopImmediatePropagation();}
  }
  function destroy(){
    stopped=true;handlers.abort();clearInterval(timer);
    if(phase!=='done')closeOwned();
    spot.classList.remove('ob-spot');
    delete card.dataset.phase;delete card.dataset.target;
    card.removeAttribute('data-user');card.removeAttribute('aria-labelledby');
    if(!sheet()&&card.contains(document.activeElement)&&originalFocus?.isConnected)originalFocus.focus({preventScroll:true});
  }
  spot.classList.add('ob-spot');
  card.addEventListener('click',controls,{signal:handlers.signal});
  document.addEventListener('pointerdown',guard,listen);
  document.addEventListener('click',guard,listen);
  document.addEventListener('submit',preventTest,listen);
  document.addEventListener('click',observe,listen);
  document.addEventListener('change',observe,listen);
  window.addEventListener('keydown',keydown,listen);
  window.addEventListener('zuvo-language',draw,{signal:handlers.signal});
  enter();
  if(!automatic)target()?.focus({preventScroll:true});
  timer=setInterval(()=>{check();place();},120);
  return {status,destroy,place};
}
