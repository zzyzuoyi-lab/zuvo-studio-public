// The editor, offline show and Windows slide host share this runtime. Projects
// supply numeric assumptions only. A model never supplies JavaScript or HTML.
export function scenarioConfig(input) {
  const keys = ['price','units','cost','fixed','baseline','ceiling','capacity'];
  if (!input || input.kind !== 'profit' || Array.isArray(input) ||
      Object.keys(input).some(k=>k!=='kind' && !keys.includes(k))) throw Error('仅支持单价与利润模拟器的数值参数。');
  const out = {kind:'profit'};
  for (const k of keys) {
    const n=input[k], whole=k==='units'||k==='capacity';
    if (!Number.isFinite(n) || n < (k==='baseline'?-1e10:0) ||
        n > (whole?1e6:k==='fixed'||k==='baseline'?1e10:1e6) ||
        (whole && !Number.isInteger(n)) || Math.abs(n*100-Math.round(n*100))>1e-5)
      throw Error('销量需填整数，金额最多保留两位小数，请检查参数范围。');
    out[k]=Math.round(n*100)/100;
  }
  if (!out.capacity || !out.ceiling || out.price>out.ceiling || out.cost>out.ceiling || out.units>out.capacity)
    throw Error('请提高价格或销量滑块的最大值。');
  return out;
}

export function profitAt(input) {
  const cents=n=>Math.round(n*100);
  const revenue=cents(input.price)*input.units;
  const total=cents(input.cost)*input.units+cents(input.fixed);
  const profit=revenue-total, base=cents(input.baseline);
  return {revenue:revenue/100, total:total/100, profit:profit/100,
    growth:base===0?null:Math.round((profit-base)*10000/Math.abs(base))/100,
    margin:revenue===0?null:Math.round(profit*10000/revenue)/100};
}

export function numberLabel(n) {
  return n===null?'—':n.toLocaleString('en-US',{maximumFractionDigits:2});
}

export function renderScenario(root, settings, live=true) {
  const seed=scenarioConfig(settings);
  let state={...seed};
  const box=document.createElement('div');
  box.setAttribute('data-scenario','profit');
  box.style.cssText='width:100%;height:100%;container-type:size;display:block;position:relative;isolation:isolate;text-align:left;';
  box.innerHTML=`<style>
   [data-scenario] *{box-sizing:border-box;line-height:1.12;letter-spacing:0}
   [data-scenario] .sc-case{position:absolute;inset:0;border-radius:min(7cqw,9cqh);background:linear-gradient(100deg,#429aaa 0,#a2d3cf 13%,#709ea3 35%,#367979 90%,#155366);box-shadow:inset 0 -1.1cqh .45cqh #296372,inset -.6cqw 0 1.2cqw #1d7176;font:800 min(3.6cqw,4.6cqh) 'Microsoft YaHei UI','Microsoft YaHei',sans-serif;color:#092e45}
   [data-scenario] .sc-shell{position:absolute;inset:0 .7cqw 3.8cqh 0;display:flex;flex-direction:column;justify-content:space-between;border-radius:min(7cqw,9cqh);padding:4cqh 5.2cqw 5.6cqh;background:linear-gradient(137deg,#ffffee,#f5fbeb 36%,#dbf1e9 85%,#b7e3dd);box-shadow:inset .44cqw .6cqh .4cqw white,inset -.6cqw -1.1cqh .7cqw #9bc4be,0 .4cqh .4cqh #154c5940}
   [data-scenario] .sc-row{display:flex;justify-content:space-between;align-items:center;gap:1.5cqw;white-space:nowrap}
   [data-scenario] .sc-head{height:14.8cqh;padding-left:.6cqw;display:flex;align-items:center;gap:1.65cqw}
   [data-scenario] .sc-title{font-size:1.21em;transform:skewX(-10deg);letter-spacing:.08em;text-shadow:0 .26cqh white}
   [data-scenario] .sc-vents{display:flex;align-items:center;gap:.65cqw;margin-right:auto;margin-left:1.3cqw;transform:skewX(-14deg)}
   [data-scenario] .sc-vents i{display:block;width:.85cqw;height:3.4cqh;border-radius:.5cqw;background:#7da5a5;box-shadow:inset .08cqw .38cqh .18cqw #335863,0 .32cqh .18cqw #fff}
   [data-scenario] .sc-head button{font:italic 900 .78em Arial,sans-serif;letter-spacing:.05em;display:flex;align-items:center;gap:1cqw;border:0;background:none;color:#175265;padding:0 .5cqw;cursor:pointer}
   [data-scenario] .sc-reset-icon{width:10.8cqh;height:10.8cqh;position:relative;display:grid;place-items:center;font:800 6.3cqh Arial;color:#103c50;border-radius:50%;transition:transform .46s cubic-bezier(.22,.84,.25,1)}
   [data-scenario] .sc-reset-icon:before{content:"";position:absolute;inset:0;border-radius:50%;background:repeating-conic-gradient(from 7deg,#139984 0 18deg,transparent 18deg 30deg);mask:radial-gradient(circle,transparent 58%,#000 60%)}
   [data-scenario] button:hover .sc-reset-icon{transform:rotate(-70deg)}
   [data-scenario] button:focus-visible,[data-scenario] input:focus-visible{outline:3px solid #ec8a36;outline-offset:3px}
   [data-scenario] .sc-screen{display:flex;align-items:center;justify-content:space-between;gap:1.6cqw;height:25cqh;padding:1cqh 3.6cqw;border-radius:3.4cqw;color:#eaffdd;background:linear-gradient(119deg,#e4fff811 35%,transparent 35%,transparent 42%,#f6ffff0a 42%,#f6ffff0a 53%,transparent 53%),radial-gradient(#b3f4ce12 .1cqw,transparent .12cqw) 0 0/.85cqw .85cqw,linear-gradient(110deg,#174952,#092d3f);box-shadow:inset .35cqw 1.1cqh 1.3cqh #011b2b99,0 .4cqh .27cqh white,0 0 0 .58cqw #9dbfbb}
   [data-scenario] output{font-variant-numeric:tabular-nums;display:block}
   [data-scenario] .sc-main{font:italic 1000 min(8.2cqw,11.4cqh) 'Arial Black','Segoe UI',sans-serif;letter-spacing:-.04em;color:#ddffb0;text-shadow:0 .65cqh 0 #035454;white-space:nowrap;min-width:0}
   [data-scenario] .sc-delta{color:#b2f4e2;display:grid;justify-items:end;gap:.9cqh;font-size:.8em;flex-shrink:0}
   [data-scenario] .sc-delta b{font:italic 900 min(4.3cqw,6.8cqh) 'Segoe UI',sans-serif;letter-spacing:-.02em;color:#8df4d4}
   [data-scenario] .sc-values{height:41cqh;display:flex;flex-direction:column;justify-content:space-around}
   [data-scenario] .sc-values label{display:flex;align-items:center;gap:1.2cqw;justify-content:space-between;height:12cqh;cursor:default;min-width:0;margin:0}
   [data-scenario] .sc-key{width:14.8cqw;flex:none;font:bold min(3.13cqw,4.6cqh) 'Microsoft YaHei UI','Microsoft YaHei',sans-serif;transform:skewX(-6deg);white-space:nowrap;color:#164451}
   [data-scenario] .sc-values output{width:21.1cqw;flex:none;font:italic 900 min(3.8cqw,5.5cqh) 'Segoe UI',sans-serif;color:#073b4b;white-space:nowrap;text-align:right}
   [data-scenario] .sc-range{position:relative;flex:1;height:10cqh;min-width:0;display:block}
   [data-scenario] .sc-track{position:absolute;top:50%;transform:translateY(-50%);left:0;right:0;height:3.7cqh;border-radius:3cqh;background:#b6d2ce;box-shadow:inset 0 .49cqh .4cqh #345d6f8a,0 .35cqh .2cqh white}
   [data-scenario] .sc-track i{display:block;position:relative;height:100%;border-radius:inherit;background:linear-gradient(180deg,#ffffff70,transparent 40%,#00000016),var(--sc-tint);box-shadow:inset 0 -.5cqh 0 #15304823}
   [data-scenario] .sc-knob{display:grid;place-items:center;position:absolute;width:7.55cqh;height:7.55cqh;top:50%;transform:translate(-50%,-54%);background:linear-gradient(140deg,#ffffff90,#ffffff05 61%),var(--sc-tint);border:.25cqh solid #0e465224;border-radius:50%;box-shadow:0 .78cqh 0 var(--sc-depth),0 1.12cqh 1.3cqh #10444c66,inset .24cqh .46cqh .37cqh #ffffffb8;transition:transform .2s ease}
   [data-scenario] .sc-knob svg{width:75%;height:75%;overflow:visible}
   [data-scenario] .sc-range:hover .sc-knob,[data-scenario] .sc-range:active .sc-knob{transform:translate(-50%,-58%) rotate(-12deg) scale(1.14)}
   [data-scenario] .sc-range input[type=range]{display:block;appearance:none;position:absolute;inset:0;width:100%;height:100%;opacity:.001;margin:0;padding:0;cursor:grab;touch-action:none;background:transparent;border:0}
   [data-scenario] .sc-range input[type=range]:active{cursor:grabbing}
   [data-scenario] .sc-range input::-webkit-slider-thumb{appearance:none;width:7.55cqh;height:7.55cqh}
   [data-scenario] .sc-range input::-moz-range-thumb{width:7.55cqh;height:7.55cqh}
   [data-scenario] .sc-range:focus-within .sc-track{outline:2px solid #0a797a;outline-offset:.75cqh}
   [data-scenario] .sc-case .sc-face{position:absolute;inset:0;pointer-events:none}
   @media(prefers-reduced-motion:reduce){[data-scenario] .sc-knob,[data-scenario] .sc-reset-icon {transition:none}}
  </style>
  <div class="sc-case"><div class="sc-shell">
   <div class="sc-head"><span class="sc-title">利润试算</span><span class="sc-vents" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
     <button type="button" data-reset aria-label="重置试算"><span>RESET</span><span class="sc-reset-icon">↺</span></button></div>
   <div class="sc-screen"><output class="sc-main" data-profit aria-label="利润" aria-live="polite"></output>
      <div class="sc-delta"><span>较基期</span><b data-delta></b></div></div>
   <div class="sc-values"></div>
  </div></div>`;
  const one=q=>box.querySelector(q);
  const sliders=[];
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  for(const [field,label,tint,depth] of [['price','单价','#ffbc2d','#cf7818'],['units','销量','#31d9bd','#0a877c'],['cost','单位成本','#ff8060','#cf4a39']]){
    const row=document.createElement('label');
    row.style.setProperty('--sc-tint',tint);row.style.setProperty('--sc-depth',depth);
    row.innerHTML='<span class="sc-key">'+label+'</span><span class="sc-range"><span class="sc-track"><i></i><span class="sc-knob"><svg viewBox="0 0 32 32" fill="none" stroke="#063845" stroke-width="2.6" stroke-linecap="round"><path d="M10 10v3 M22 10v3 M10 18 Q16 26 22 18"/></svg></span></span><input type="range"></span><output></output>';
    const slider=row.querySelector('input'),value=row.querySelector('output');
    slider.dataset.field=field;slider.setAttribute('aria-label',label);
    slider.min='0';slider.max=field==='units'?seed.capacity:seed.ceiling;slider.step=field==='units'?'1':'0.01';
    value.title='单击输入精确数值';
    value.style.cursor='text';value.setAttribute('role','button');value.tabIndex=0;
    const edit=event=>{
      event.preventDefault();event.stopPropagation();
      if(!live||row.querySelector('[data-exact]'))return;
      const exact=document.createElement('input');
      exact.type='number';exact.min=slider.min;exact.max=slider.max;exact.step=slider.step;
      exact.setAttribute('aria-label',label+'精确值');exact.dataset.exact=field;
      exact.value=slider.value;
      exact.style.cssText='width:21.1cqw;min-width:0;padding:1cqh 0;background:#fff;color:#124155;font:800 3.1cqw Arial;text-align:center;border:1px solid #009881;border-radius:1.5cqw;';
      value.replaceWith(exact);exact.focus();exact.select();
      let done=false;
      const finish=commit=>{
        if(done)return;done=true;
        if(commit&&exact.value!==''&&exact.validity.valid)state[field]=exact.valueAsNumber;
        exact.replaceWith(value);paint();bounce(value);
      };
      exact.onblur=()=>finish(true);
      exact.onkeydown=e=>{
        e.stopPropagation();
        if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();finish(e.key==='Enter')}
      };
    };
    value.onclick=edit;
    value.onkeydown=e=>{if(e.key==='Enter'||e.key===' ')edit(e)};
    slider.oninput=()=>{state[field]=Number(slider.value);paint()};
    slider.onchange=()=>bounce(value);
    sliders.push({field,slider,value,track:row.querySelector('.sc-track i'),knob:row.querySelector('.sc-knob')});
    one('.sc-values').append(row);
  }
  function bounce(element){
    if(!live||reduce)return;
    for(const item of [element,one('[data-profit]')]){
      item.getAnimations().forEach(a=>a.cancel());
      item.animate([{transform:'translateY(0)'},{transform:'translateY(-7%) scale(1.035)'},{transform:'translateY(0)'}],{duration:300,easing:'ease-out'});
    }
  }
  function fit(target,factor,charLimit){
    const len=target.textContent.length,ratio=Math.min(1,charLimit/Math.max(1,len));
    target.style.fontSize='min('+(factor*ratio)+'cqw,'+(factor*1.39*ratio)+'cqh)';
  }
  function paint() {
    const r=profitAt(state),money=n=>'¥'+numberLabel(n);
    const main=one('[data-profit]'),delta=one('[data-delta]');
    main.textContent=money(r.profit);
    main.style.color=r.profit<0?'#ffb598':'#ddffb0';
    delta.textContent=r.growth===null?'—':(r.growth>0?'+':'')+numberLabel(r.growth)+'%';
    delta.style.color=r.growth<0?'#ffb598':'#8df4d4';
    fit(main,8.2,9.8); fit(delta,4.3,8);
    for(const {field,slider,value,track,knob} of sliders){
      slider.value=String(state[field]);
      value.textContent=field==='units'?numberLabel(state[field])+' 件':money(state[field]);
      fit(value,3.82,8.8);
      const portion=state[field]/Number(slider.max);
      const x='calc('+(100*portion)+'% + '+(3.775-7.55*portion)+'cqh)';
      track.style.width=knob.style.left=x;
    }
    box.dataset.result=JSON.stringify(r);
  }
  one('[data-reset]').onclick=()=>{
    state={...seed};paint();bounce(one('[data-delta]'));
    if(!reduce)one('.sc-reset-icon').animate([{transform:'rotate(0deg)'},{transform:'rotate(-360deg)'}],{duration:530,easing:'ease-out'});
  };
  if(!live){box.inert=true;box.style.pointerEvents='none'}
  for(const name of ['click','dblclick','pointerdown','pointerup','mousedown','mouseup','touchstart','touchend','pointerover','wheel'])
    box.addEventListener(name,e=>e.stopPropagation());
  box.addEventListener('keydown',e=>{if(!['Escape','PageUp','PageDown'].includes(e.key))e.stopPropagation()});
  root.replaceChildren(box);paint();return box;
}

export function renderDeparture(root,label,live=true) {
  const dock=document.createElement('div');
  dock.style.cssText='height:100%;width:100%;container-type:size;isolation:isolate';
  dock.dataset.departure='';
  dock.innerHTML=`<style>
   [data-departure] button{border:0;cursor:pointer;display:flex;justify-content:center;align-items:center;gap:6cqw;padding:0 2cqw 4cqh 4cqw;width:100%;height:100%;line-height:1;letter-spacing:0;color:#082f41;background:linear-gradient(165deg,#fff493 0%,#ffde4d 43%,#ffad16 92%);box-shadow:inset 0 4cqh 0 #fff7b2,inset 0 -8cqh 0 #fe9013,inset 0 -12cqh 4cqh #ffa512;clip-path:polygon(9% 0,98% 0,100% 9%,92% 92%,89% 100%,1% 100%,0 89%,7% 10%);font:bold min(11cqw,42cqh) 'Microsoft YaHei UI','Microsoft YaHei',sans-serif;white-space:nowrap;transition:filter .18s}
   [data-departure] button:hover{filter:saturate(1.24) brightness(1.05)}
   [data-departure] strong{display:flex;gap:.05em;transform:skewX(-9deg);text-shadow:0 2cqh #fff589}
   [data-departure] strong span{display:inline-block;font-weight:1000;line-height:1.4;color:inherit}
   [data-departure] .depart-icon{display:grid;place-items:center;width:57cqh;height:57cqh;border-radius:50%;box-shadow:0 2cqh 0 #fff5ae;background:#083848;transition:transform .24s}
   [data-departure] button:hover .depart-icon{transform:translateX(6cqh) rotate(-12deg)}
   [data-departure] .depart-icon svg{width:63%;height:63%}
  </style><button type="button"><strong></strong><span class="depart-icon"><svg viewBox="0 0 32 32" fill="none" stroke="#FFF7D5" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 16H26M17 7L26 16L17 25"/></svg></span></button>`;
  const text=dock.querySelector('strong');
  const characters=Array.from(label.trim()||'下一页');
  text.style.fontSize=Math.min(1,4.8/characters.length)+'em';
  for(const char of characters){
    const letter=document.createElement('span');letter.textContent=char;text.append(letter);
  }
  dock.inert=!live;
  if(!live)dock.style.pointerEvents='none';
  root.replaceChildren(dock);
  return dock;
}

export function flyDeparture(dock,done) {
  if(dock.dataset.leaving)return;
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){done();return}
  dock.dataset.leaving='1';
  const letters=[...dock.querySelectorAll('strong span,.depart-icon')];
  const run=letters.map((el,i)=>el.animate([
    {opacity:1,transform:'translate(0,0)'},
    {offset:.27,opacity:1,transform:'translate(-5%,9%) scale(1.06)'},
    {opacity:0,transform:'translate(95%,-54%) rotate(16deg) scale(.58)'}
  ],{duration:320,delay:Math.min(270,i*49),easing:'ease-in',fill:'forwards'}));
  Promise.allSettled(run.map(a=>a.finished)).then(()=>{
    if(dock.isConnected)done();
    run.forEach(a=>a.cancel());delete dock.dataset.leaving;
  });
}

export const isDeparture=e=>e.type==='shape'&&e.role==='interactiveNav'&&e.link?.on!=='hover'&&e.link?.slide&&e.text;


export const defaults={kind:'profit',price:128,units:1000,cost:75,fixed:18000,baseline:28000,ceiling:250,capacity:2500};
export const scenarioRuntime = ()=>[scenarioConfig,profitAt,numberLabel,renderScenario,renderDeparture,flyDeparture].map(f=>f.toString()).join('\n');
export function scenarioSummary(s) {
  const {profit,growth,revenue,total}=profitAt(s);
  return ['利润试算    ¥'+numberLabel(profit),'较基期 '+(growth===null?'—':numberLabel(growth)+'%'),
    '单价 ¥'+numberLabel(s.price)+'    销量 '+numberLabel(s.units)+' 件',
    '营收 ¥'+numberLabel(revenue)+'    总成本 ¥'+numberLabel(total)].join('\n');
}
