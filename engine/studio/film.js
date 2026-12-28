// A film scene is an ordinary, independently editable stack in the deck.
export function filmOps({slide,id,src,poster,aspect,shade=50,loop=true,title='',line='',delay=500,look='surf'}){
  const prior=slide.elements.find(e=>e.type==='video'&&e.layer==='background');
  const owned=prior?.group==='film_'+prior?.id?slide.elements.filter(e=>e.group===prior.group):prior?[prior]:[];
  if(owned.some(e=>e.locked))throw Error('请先解锁原视频背景和配套字幕。');
  const group='film_'+id;
  const ops=[];
  const add=(e,index)=>ops.push({op:'add_element',slide_id:slide.id,element:{...e,group},index});
  if(prior)for(const el of owned){
    if(el===prior || el.role==='filmShade' || el.role==='filmTrim' || el.role==='filmTitle'&&title || el.role==='filmLine'&&line)
      ops.push({op:'delete_element',element_id:el.id});
  }
  const base={x:0,y:0,w:1280,h:720,layer:'background'};
  add({...base,id,type:'video',src,poster,videoAspect:aspect,fit:'cover',loop,muted:true,name:'全屏视频背景'},0);
  if(shade>0)add({...base,id:id+'_veil',type:'shape',shape:'rect',role:'filmShade',name:'背景压暗',
    fill:{type:'linear',angle:90,stops:[{pos:0,color:'081D29',opacity:shade/500},
      {pos:.46,color:'061925',opacity:shade/185},{pos:1,color:'020D19',opacity:shade/100}]}},1);
  const surf=look==='surf';
  if(surf){
    for(const [i,fill] of ['6BF0D5','006979','053C58'].entries()){
      const y=602+i*29;
      add({id:id+'_trim'+i,type:'shape',shape:'custom',role:'filmTrim',name:'弧面前景 '+(i+1),
        x:0,y,w:1280,h:720-y,fill,opacity:i===0?.59:.92,layer:'foreground',
        path:'M0 330 C298 -423 616 846 1000 41 L1000 1000 L0 1000 Z',
        motion:{effect:'wipe-right',duration:1320,trigger:'with',delay:130+i*120,fromStart:true}});
    }
  }
  const label=(text,role,y,size,arrival)=>{
    const title=role==='filmTitle';
    add({type:'text',id:id+'_'+role,role,x:86,y,w:1108,h:size*1.44,
      text,color:surf&&title?'FFE377':'FFFFFF',fontSize:size,layer:'emphasis',textRole:title?'heading':'body',
      ...(surf?{fontFace:title?'Smiley Sans Oblique':'Huninn',letterSpacing:title?1.4:.7,rot:title?-2:0}:{}),
      bold:title&&!surf,valign:'middle',padding:0,
      motion:{effect:title&&surf?'wipe-right':title?'rise':'fade',trigger:'with',duration:surf?980:820,delay:arrival,fromStart:true}});
  };
  if(title)label(title,'filmTitle',330,Math.min(surf?88:72,Math.floor(1060/title.length)),delay);
  if(line)label(line,'filmLine',475,32,delay+530);
  return ops;
}

export function filmSetup(file,slide,openSheet) {
  return new Promise(resolve=>{
    const url=URL.createObjectURL(file);
    const prior=slide.elements.find(e=>e.type==='video'&&e.layer==='background');
    const {host,close}=openSheet(`<form class="sc-config"><span class="eyebrow">视频背景</span><h2>全屏视频场景</h2>
      <div class="sc-pair"><div class="sc-fields">
      <label class="sc-wide">标题（可选）<input name="heading" maxlength="14" placeholder="在画面中浮入"></label>
      <label class="sc-wide">副题（可选）<input name="caption" maxlength="32" placeholder="随标题入场"></label>
      <label>入场时间（秒）<input name="delay" type="number" min="0" max="59" step=".1" value=".6" required></label>
      <label>播放方式<select name="repeat"><option value="loop">静音循环</option><option value="once">静音播放一次</option></select></label>
      <label class="sc-wide">前景与题字<select name="look"><option value="surf">海浪叠影 · 斜体金字</option><option value="plain">留白 · 简洁白字</option></select></label>
      <label class="sc-wide">渐变压暗<input type="range" name="shade" min="0" max="95" value="55"></label>
      <p class="sc-wide">拖动进度条选择封面帧。标题、副题和遮罩都可以在画布上单独编辑。</p></div>
      <div><div class="sc-film"><video muted playsinline preload="auto"></video><i></i><strong></strong><span></span></div>
      <div class="sc-film-bar"><button type="button" class="btn sm" data-play>播放</button>
      <input type="range" step="0.01" min="0" value="0" name="seek" aria-label="选择视频封面"><output>0.0 s</output></div></div></div>
      <p class="sc-error" role="status"></p><div class="sheet-acts"><button type="button" class="btn" data-close>取消</button>
      <button class="btn primary" id="saveFilm" disabled>${prior?'替换当前背景':'应用到当前页'}</button></div></form>`,{onClose:()=>{
        v.pause();v.removeAttribute('src');v.load();URL.revokeObjectURL(url);resolve(null);
      }});
    const q=s=>host.querySelector(s),v=q('video'),form=q('form'),f=form.elements;
    const status=q('[role=status]'),save=q('#saveFilm'),play=q('[data-play]');
    const draw=()=>{
      q('.sc-film strong').textContent=f.heading.value;
      q('.sc-film span').textContent=f.caption.value;
      q('.sc-film').classList.toggle('sc-surf',f.look.value==='surf');
      const n=f.shade.valueAsNumber;
      q('.sc-film i').style.background='linear-gradient(#081D29'+hex(n/500)+',#061925'+hex(n/185)+' 46%,#020D19'+hex(n/100)+')';
      v.loop=f.repeat.value==='loop';
    };
    const hex=n=>Math.round(n*255).toString(16).padStart(2,'0');
    const update=()=>{save.disabled=v.seeking||v.readyState<2||!Number.isFinite(v.duration)};
    v.muted=true;
    v.onloadedmetadata=()=>{f.seek.max=String(Math.max(0,v.duration-.04));update()};
    v.onloadeddata=v.onseeked=v.onseeking=update;
    v.ontimeupdate=()=>{f.seek.value=String(v.currentTime);q('output').textContent=v.currentTime.toFixed(1)+' s'};
    v.onerror=()=>{status.textContent='视频无法解码，请使用 H.264 MP4。';save.disabled=true};
    v.onpause=()=>play.textContent='播放';v.onplaying=()=>play.textContent='暂停';
    play.onclick=()=>v.paused?v.play().catch(()=>status.textContent='无法播放此视频。'):v.pause();
    f.seek.oninput=()=>{v.pause();v.currentTime=f.seek.valueAsNumber;update()};
    form.oninput=draw;draw();v.src=url;
    form.onsubmit=e=>{
      e.preventDefault();if(save.disabled)return;
      v.pause();save.disabled=true;
      const canvas=document.createElement('canvas'),scale=Math.min(1,1600/v.videoWidth,1600/v.videoHeight);
      canvas.width=Math.round(v.videoWidth*scale);canvas.height=Math.round(v.videoHeight*scale);
      canvas.getContext('2d').drawImage(v,0,0,canvas.width,canvas.height);
      const settings={title:f.heading.value.trim(),line:f.caption.value.trim(),look:f.look.value,shade:f.shade.valueAsNumber,loop:v.loop,
        delay:Math.round(f.delay.valueAsNumber*1000),aspect:v.videoWidth/v.videoHeight};
      canvas.toBlob(blob=>{
        if(!form.isConnected||!host.classList.contains('on'))return;
        if(!blob){save.disabled=false;status.textContent='无法读取封面帧。';return}
        resolve({...settings,preview:new File([blob],'film-poster.jpg',{type:'image/jpeg'})});close();
      },'image/jpeg',.9);
    };
  });
}
