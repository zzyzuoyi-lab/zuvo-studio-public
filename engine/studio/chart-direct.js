import {chartProblem, isPart} from './chart-model.js';
import {chartRange, chartScene, chartSVG} from './chart-render.js';

// Work in the scene's actual data space. During a gesture the axes are frozen,
// otherwise moving a maximum would move its own scale under the pointer.
export function valueEdit(chart,point,dx,dy,fine=false){
  const old=chart.series[point.j].values[point.i];
  const unit=Math.max(Math.abs(point.dx),Math.abs(point.dy));
  if(!Number.isFinite(unit)||!unit)return null;
  const factor=fine?.1:1;
  const precision=10**Math.floor(Math.log10(unit*factor));
  const raw=old+(dx*point.dx+dy*point.dy)*factor;
  let value=Number((Math.round(raw/precision)*precision).toPrecision(12));
  if(point.min!=null)value=Math.max(point.min,value);
  if(chart.chartType!=='stacked'&&chart.chartType!=='waterfall'&&!isPart(chart.chartType)){
    value=Math.max(chart.yMin??-Infinity,Math.min(chart.yMax??Infinity,value));
  }
  const series=structuredClone(chart.series);
  series[point.j].values[point.i]=value;
  if(chartProblem({...chart,series}))return null;
  return {series,value};
}

export function chartGrips(box,el,node,{commit,current,notify}){
  const old=box.querySelector('.chart-grips');
  if(!el||!node||el.locked||el.rot||chartProblem(el)){
    old?.remove();return;
  }
  const key=[el.id,el.rev,el.w,el.h,el.chartType].join(':');
  if(old?.dataset.key===key)return;
  const expanded=old?.dataset.id===el.id&&old.classList.contains('expanded');
  old?.remove();
  const wrap=document.createElement('div');
  wrap.className='chart-grips';wrap.dataset.key=key;wrap.dataset.id=el.id;
  if(el.y<48)wrap.classList.add('inside');
  if(expanded)wrap.classList.add('expanded');
  const toggle=document.createElement('button');
  toggle.type='button';toggle.className='chart-toggle';
  const label=()=>{
    toggle.textContent=wrap.classList.contains('expanded')?'完成调数':'拖动调数';
    toggle.setAttribute('aria-pressed',String(wrap.classList.contains('expanded')));
  };
  label();
  wrap.onpointerdown=e=>e.stopPropagation();
  wrap.ondblclick=e=>e.stopPropagation();
  wrap.append(toggle);box.append(wrap);
  let dragging=false;
  function show(){
    wrap.querySelectorAll('.chart-point').forEach(b=>b.remove());
    if(!wrap.classList.contains('expanded'))return;
    const scene=chartScene(el);
    if(!scene.handles.length||scene.handles.length>160){
      wrap.classList.remove('expanded');label();
      return notify('数据点过密，请双击图表编辑数据表。');
    }
    const buttons=document.createDocumentFragment();
    for(const point of scene.handles){
      const {i,j,x,y,dx,dy}=point;
      const grip=document.createElement('button');
      grip.className='chart-point';grip.type='button';
      grip.dataset.row=String(i);grip.dataset.serie=String(j);
      const title=el.series[j].name+' / '+el.categories[i]+' · ';
      grip.title=title+el.series[j].values[i];
      grip.setAttribute('aria-label',grip.title);
      const place=(px,py)=>{grip.style.left=100*px/scene.w+'%';grip.style.top=100*py/scene.h+'%';};
      place(x,y);
      grip.style.cursor=dx&&dy?'move':dx?'ew-resize':'ns-resize';
      grip.onpointerdown=ev=>{
        if(dragging||ev.button!==0||!current())return;
        ev.stopPropagation();ev.preventDefault();
        const b=box.getBoundingClientRect();
        if(!b.width||!b.height)return;
        dragging=true;
        const axis=isPart(el.chartType)?null:chartRange(el);
        const before=node.innerHTML;
        const tip=document.createElement('span');tip.className='chart-tip';grip.append(tip);tip.textContent=grip.title;
        grip.classList.add('moving');wrap.classList.add('moving');
        grip.setPointerCapture(ev.pointerId);
        let next=null,frame=0;
        function move(e){
          if(e.pointerId!==ev.pointerId)return;
          const deltaX=(e.clientX-ev.clientX)*scene.w/b.width,deltaY=(e.clientY-ev.clientY)*scene.h/b.height;
          const candidate=valueEdit(el,point,deltaX,deltaY,e.shiftKey);
          if(!candidate)return;
          next=candidate;
          const offset=(next.value-el.series[j].values[i])/(dx*dx+dy*dy);
          place(x+dx*offset,y+dy*offset);
          tip.textContent=title+next.value;
          if(!frame)frame=requestAnimationFrame(()=>{
            frame=0;
            if(next&&current())node.innerHTML=chartSVG({...el,series:next.series},'chartLive',axis);
          });
        }
        function finish(cancel){
          if(!dragging)return;
          dragging=false;cancelAnimationFrame(frame);
          grip.onpointermove=grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=null;
          window.removeEventListener('keydown',escape,true);
          if(grip.hasPointerCapture(ev.pointerId))grip.releasePointerCapture(ev.pointerId);
          tip.remove();grip.classList.remove('moving');wrap.classList.remove('moving');
          place(x,y);node.innerHTML=before;
          if(!cancel&&current()&&next&&next.value!==el.series[j].values[i]){
            wrap.dataset.key='';commit(next.series);
          }
        }
        function escape(e){if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finish(true);}}
        window.addEventListener('keydown',escape,true);
        grip.onpointermove=move;grip.onpointerup=e=>{if(e.pointerId===ev.pointerId)finish(false);};
        grip.onpointercancel=grip.onlostpointercapture=()=>finish(true);
      };
      buttons.append(grip);
    }
    wrap.append(buttons);
  }
  toggle.onclick=()=>{if(!dragging){wrap.classList.toggle('expanded');label();show();}};
  if(expanded)show();
}
