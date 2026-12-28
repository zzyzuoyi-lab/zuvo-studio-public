// Parse only inert markup. No remote resources, script execution or HTML strings in the deck.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const px=s=>parseFloat(s)||0;
function rgba(css){
  const parts=css?.match(/^rgba?\(([\d., ]+)\)$/)?.[1].split(',').map(Number);
  if(!parts||parts[3]===0)return null;
  return {color:parts.slice(0,3).map(x=>clamp(Math.round(x),0,255).toString(16).padStart(2,'0')).join('').toUpperCase(),opacity:parts[3]??1};
}
function gradient(css){
  if(!/^(linear|radial)-gradient\(/.test(css))return;
  const stops=[...css.matchAll(/(rgba?\([^)]+\))\s*(?:([\d.]+)%)?/g)];
  if(stops.length<2||stops.length>10)return;
  const keyword=css.match(/to (right|bottom|top|left)/)?.[1];
  const deg=Number(css.match(/(-?[\d.]+)deg/)?.[1]??({right:90,bottom:180,top:0,left:270}[keyword]??180));
  return {type:css.startsWith('radial')?'radial':'linear',angle:(deg+270)%360,
    stops:stops.map((m,i)=>({...rgba(m[1])||{color:'000000',opacity:0},pos:m[2]?clamp(+m[2]/100,0,1):i/(stops.length-1)}))};
}
const inline=/^data:(image\/(?:png|jpeg|gif|webp));base64,([a-z0-9+/=]+)$/i;
function zuvo(fragment,node){
  const {slides,theme}=JSON.parse(node.textContent);
  const assets={};
  for(const tag of fragment.querySelectorAll('script[type="application/octet-stream"][data-mime]')){
    if(/^asset-\d+$/.test(tag.id))assets[tag.id]={mime:tag.dataset.mime,data:tag.textContent.trim()};
  }
  return {slides,theme,assets,skipped:0};
}
export async function readHtmlSlides(file){
  if(!/\.html?$/i.test(file.name)||!file.size||file.size>120*1024*1024)throw Error('请选择不超过 120 MB 的 HTML 或 HTM 文件。');
  const input=document.createElement('template');
  input.innerHTML=await file.text();
  const frag=input.content;
  const offline=frag.querySelector('script[type="application/json"]#offlineDeck');
  if(offline)return zuvo(frag,offline);
  if(frag.querySelectorAll('*').length>20000)throw Error('页面过于复杂，请按章节拆分后导入。');
  let skipped=frag.querySelectorAll('svg,canvas,video,iframe,object,embed,link[rel=stylesheet]').length;
  const allowed=new Set('div main header footer aside nav section article figure figcaption h1 h2 h3 h4 h5 h6 p span b i em strong code pre small sup sub u s mark label button a blockquote ol ul li dl dt dd br hr img table caption thead tbody tr th td tfoot style'.split(' '));
  for(const el of [...frag.querySelectorAll('*')]){
    if(!frag.contains(el))continue;
    if(!allowed.has(el.localName)||el.namespaceURI!=='http://www.w3.org/1999/xhtml'){el.remove();continue;}
    for(const a of [...el.attributes]){
      if(['id','class','style','data-slide','dir','lang','colspan','rowspan','width','height','alt'].includes(a.name))continue;
      if(el.localName==='a'&&a.name==='href'&&/^#[\w-]+$/.test(a.value))continue;
      if(el.localName==='img'&&a.name==='src'){
        if(inline.test(a.value))continue;
        skipped++;
      }
      el.removeAttribute(a.name);
    }
  }
  const frame=document.createElement('iframe');
  frame.sandbox='allow-same-origin';
  frame.setAttribute('aria-hidden','true');
  frame.style.cssText='position:fixed;left:-21000px;top:0;width:1280px;height:720px;border:none;pointer-events:none';
  const ready=new Promise((resolve,reject)=>{frame.onload=resolve;frame.onerror=()=>reject(Error('无法读取页面布局。'));});
  frame.srcdoc='<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><style>body{margin:0}*,*::after,*::before{animation:none!important;transition:none!important}</style><body></body>';
  document.body.append(frame);
  try{
    await ready;
    const doc=frame.contentDocument;
    doc.body.append(doc.importNode(frag,true));
    await Promise.all([...doc.images].map(im=>im.decode().catch(()=>{})));
    const cs=el=>frame.contentWindow.getComputedStyle(el);
    let pages=[];
    for(const selector of ['.slide,[data-slide],.reveal .slides>section','main>section,body>section','.page']){
      pages=[...doc.querySelectorAll(selector)].filter(el=>!el.parentElement.closest(selector));
      if(pages.length)break;
    }
    if(!pages.length)pages=[doc.body];
    if(pages.length>120)throw Error('请将文稿拆分到每份 120 页以内。');
    const byId=new Map(pages.map((el,i)=>['#'+el.id,'s'+(i+1)]));
    const assets={},refs=new Map();
    const picture=src=>{
      if(refs.has(src))return refs.get(src);
      const m=inline.exec(src);if(!m)return null;
      const id='asset-'+refs.size;
      assets[id]={mime:m[1].toLowerCase(),data:m[2]};refs.set(src,id);return id;
    };
    let total=0;
    const slides=pages.map((page,n)=>{
      page.style.setProperty('visibility','visible','important');
      page.style.setProperty('opacity','1','important');
      if(cs(page).display==='none')page.style.setProperty('display','block','important');
      if(page!==doc.body)page.style.setProperty('transform','none','important');
      const rect=page.getBoundingClientRect(),width=rect.width||1280;
      const height=page===doc.body?Math.max(720,page.scrollHeight):Math.max(rect.height,page.scrollHeight,1);
      const scale=Math.min(1280/width,720/height);
      const left=(1280-width*scale)/2,top=(720-height*scale)/2;
      const elements=[];
      const box=r=>({x:(r.left-rect.left)*scale+left,y:(r.top-rect.top)*scale+top,w:r.width*scale,h:r.height*scale});
      const add=(el,object)=>{
        if(!(object.w>0&&object.h>0)||object.x>=1280||object.y>=720||object.x+object.w<=0||object.y+object.h<=0)return;
        if(++total>7500)throw Error('页面元素过多，请分段导入。');
        const slide=byId.get(el.closest('a')?.getAttribute('href'));
        elements.push({...object,...(slide?{link:{slide}}:{})});
      };
      function walk(el){
        const style=cs(el);
        if(style.display==='none'||style.visibility==='hidden'||+style.opacity===0)return;
        const b=box(el.getBoundingClientRect()),fill=rgba(style.backgroundColor),grad=gradient(style.backgroundImage);
        const line=rgba(style.borderTopColor),lw=px(style.borderTopWidth)*scale,r=px(style.borderTopLeftRadius)*scale;
        const family=style.fontFamily.split(',')[0].replace(/["']/g,'').trim();
        const size=clamp(px(style.fontSize)*scale,4,400),color=rgba(style.color)?.color||'222222';
        if(el.localName==='table'){
          const rows=[...el.rows].map(row=>[...row.cells].map(c=>c.innerText.trim()));
          if(rows.length&&rows[0].length&&rows.every(row=>row.length===rows[0].length)){
            add(el,{...b,type:'table',rows,header:!!el.querySelector('th'),fontSize:size,fontFace:family,color});
            return;
          }
        }
        if(grad||fill||(lw&&line)){
          add(el,{...b,type:'shape',shape:r?'roundRect':'rect',radius:r,fill:grad||fill?.color||'none',
            opacity:+style.opacity*(grad?1:fill?.opacity??1),...(lw&&line?{lineWidth:lw,lineColor:line.color}:{})});
        }
        const src=el.localName==='img'?el.getAttribute('src'):style.backgroundImage.match(/^url\("([^"]+)"\)$/)?.[1];
        if(src){
          const id=picture(src);
          if(id)add(el,{...b,type:'image',src:id,fit:style.objectFit==='contain'?'contain':'cover',radius:r,alt:el.alt||''});
          else skipped++;
        }
        for(const child of el.childNodes){
          if(child.nodeType===1){walk(child);continue;}
          if(child.nodeType!==3||!child.textContent.trim())continue;
          const range=doc.createRange();range.selectNodeContents(child);
          const tb=box(range.getBoundingClientRect());
          const text=(style.whiteSpace.startsWith('pre')?child.data:child.data.replace(/\s+/g,' ')).trim();
          if(!text||!tb.w||!tb.h)continue;
          const lineHeight=clamp(px(style.lineHeight)/px(style.fontSize)||1.2,0.8,3);
          const adjust=Math.max(0,size*lineHeight-tb.h);
          const fontWeight=clamp(Math.round(+style.fontWeight/50)*50||400,100,900);
          add(el,{...tb,y:tb.y-adjust/2,w:Math.min(1280-tb.x,tb.w+Math.min(4,size*.12)),h:tb.h+adjust+1,
            type:'text',text,fontSize:size,fontFace:family,fontWeight,bold:fontWeight>=600,italic:style.fontStyle==='italic',
            color,padding:0,align:'left',valign:'top',lineHeight,letterSpacing:clamp(px(style.letterSpacing)*scale,-12,100)});
        }
      }
      walk(page);
      const background=rgba(cs(page).backgroundColor)?.color||rgba(cs(doc.body).backgroundColor)?.color||'FFFFFF';
      return {id:'s'+(n+1),background,elements};
    });
    if(!slides.some(sl=>sl.elements.some(el=>el.type!=='shape')))throw Error('没有找到可编辑内容。请使用包含静态文字或内嵌图片的 HTML。');
    return {slides,assets,skipped};
  }finally{frame.remove();}
}
