// Content-bound, native layers for presentations. Image slots only accept
// project assets. A reference page is never an asset of the new deck.
import {pen,gradient,paint} from '../../studio/static-parts/draw.js';
const formats={
  'pitch-flow':['工序接力','四个动作与各自的输入、交付物。','labels[4], details[4], images[4]（或 image 通栏原图）'],
  'pitch-matrix':['分级判据','按条件定位对应动作，留足表格宽度。','rows[4..6][3..4]（含表头）, note'],
  'pitch-test':['对照核验','两组样本配对，底部给出指标与口径。','images[2], labels[2], details[2], rows[2..3][3..4]'],
  'pitch-compare':['方案比较','用强调列标出方案差异，限制写在表旁。','rows[4..6][3..4], note, emphasisColumn?'],
  'pitch-economics':['单元测算','用一项关键数字和成本明细解释结果。','value, unit, formula, rows[4..6][2..3]'],
  'pitch-milestones':['阶段交付','宽幅现场和三段里程碑，给出阶段验收条件。','image, labels[3], details[3]']
};
export const pitchCatalog=Object.fromEntries(Object.entries(formats).map(([k,[name,relation,slots]])=>[k,{
  name,relation,series:'国赛路演',background:'FFFDF7',width:1280,height:720,
  slots:'title (≤20字), subtitle (≤42字), '+slots+'。图片只填项目 assets/ 路径。可选 ink、accent、fontFace、headingFace、animate。标签≤8字，说明≤26字。',
  usage:'占一张空白页，使用本项目资料。默认分步出现，静态要求传 animate:false。'
}]));

const text=(s,n,key)=>{
  if(typeof s!=='string'||!s.trim()||/[\r\n]/.test(s)||[...s.trim()].length>n)
    throw Error(key+' 需要 1 至 '+n+' 字单行文案。');
  return s.trim();
};
const hex=(v,fallback)=>typeof v==='string'&&/^[0-9a-f]{6}$/i.test(v)?v:fallback;
export function buildPitch(kind,id,d){
  const p=pen(),white='FFFFFF',paper='FFFDF7',ink=hex(d.ink,'143D56'),accent=hex(d.accent,'AE461E');
  const fontFace=d.fontFace||'DengXian',headingFace=d.headingFace||'Microsoft YaHei';
  const anim=(effect,delay)=>d.animate===false?{}:{motion:{effect,trigger:'with',fromStart:true,delay,duration:620}};
  const tx=(s,x,y,w,h,sz,col=ink,bold=false,extra={})=>p.text(s,x,y,w,h,sz,col,bold,'left',
    {fontFace:bold?headingFace:fontFace,layer:bold?'emphasis':'foreground',...extra});
  const photo=(name,x,y,w,h,extra={})=>{
    if(typeof name!=='string'||!/^assets\/[\w.-]+\.(?:jpe?g|png)$/i.test(name))
      throw Error('请提供本项目 assets/ 内的 PNG 或 JPG 作为实物或现场照片。');
    p.add({type:'image',src:name,x,y,w,h,fit:'cover',layer:'subject',role:'evidence',...extra});
  };
  const cells=(x,y,w,h,style,lo,hi,min,max)=>{
    const rows=d.rows;
    if(!Array.isArray(rows)||rows.length<lo||rows.length>hi||!Array.isArray(rows[0])||
      rows[0].length<min||rows[0].length>max||rows.some(row=>!Array.isArray(row)||row.length!==rows[0].length||row.some(c=>typeof c!=='string')))
      throw Error('rows 需要含表头的 '+lo+'–'+hi+' 行、'+min+'–'+max+' 列等长字符串表格。');
    const n=rows[0].length;
    const labelW=Math.round(w*(n===2 ? .53 : .22)),colW=[labelW,...Array(n-1).fill((w-labelW)/(n-1))];
    const size=style==='rules'?22:21;
    for(const row of rows)row.forEach((s,i)=>{
      if(s.includes('\n')||[...s].length>Math.max(4,Math.floor((colW[i]-20)/size))*Math.max(1,Math.floor(h/rows.length/(size*1.36))))
        throw Error('表格第 '+(i+1)+' 列内容偏长，请精简文字并保留单位。');
    });
    const emphasisColumn=d.emphasisColumn??n-1;
    if(!Number.isInteger(emphasisColumn)||emphasisColumn<0||emphasisColumn>=n)throw Error('强调列编号超出列数。');
    p.add({type:'table',role:'comparison',x,y,w,h,fontSize:size,fontFace,header:true,headerFill:ink,headerColor:white,
      color:ink,tableStyle:style,emphasisColumn,rows,colW,layer:'subject',...anim('wipe-down',380)});
  };
  const title=text(d.title,20,'title'),subtitle=text(d.subtitle,42,'subtitle');
  const label=i=>text(d.labels?.[i],8,'labels['+i+']'),detail=i=>text(d.details?.[i],26,'details['+i+']');
  const top=(y=38)=>{
    p.rect(52,y+9,7,50,accent);
    tx(title,78,y-6,1145,78,47,ink,true,anim('wipe-right',20));
    tx(subtitle,77,y+77,1143,49,24);
  };
  if(kind==='pitch-flow'){
    const many=Array.isArray(d.images)&&d.images.length===4;
    if(!many){
      photo(d.image,0,0,1280,492,anim('wipe-right',130));
      p.rect(0,0,1280,252,gradient(90,paper,paint(paper,.87),paint(paper,0)));
    }
    top();
    for(let i=0;i<4;i++){
      const x=34+i*307,t=150+i*240;
      if(many)photo(d.images[i],x,183,292,309,{clip:'roundRect',radius:22,...anim('wipe-right',t)});
      p.circ(x+14,459,62,62,ink,anim('settle',t+150));
      tx('0'+(i+1),x+15,460,60,58,25,white,true,{align:'center',...anim('fade',t+180)});
      tx(label(i),x+12,532,280,47,29,ink,true,anim('fade',t+290));
      tx(detail(i),x+13,588,273,107,21,ink,false,anim('fade',t+390));
    }
  }else if(kind==='pitch-matrix'){
    top();
    cells(60,196,1160,352,'bands',4,6,3,4);
    tx(text(d.note,38,'note'),65,579,1150,94,28,accent,true,anim('rise',870));
  }else if(kind==='pitch-test'){
    top(21);
    for(let i=0;i<2;i++){
      const x=30+616*i;
      photo(d.images?.[i],x,158,603,303,{clip:'roundRect',radius:22,...anim(i?'wipe-right':'wipe-left',180)});
      p.rect(x+12,342,579,112,gradient(90,paint(ink,.80),ink));
      tx(label(i),x+26,346,555,43,27,white,true,anim('fade',380+i*180));
      tx(detail(i),x+26,392,550,54,20,white,false,anim('fade',500+i*200));
    }
    cells(37,485,1206,200,'rules',2,3,3,4);
  }else if(kind==='pitch-compare'){
    tx(title,48,42,1176,87,48,ink,true,anim('wipe-right',40));
    tx(subtitle,51,134,1163,52,24);
    cells(46,217,1190,361,'comparison',4,6,3,4);
    p.circ(57,632,14,14,accent);
    tx(text(d.note,40,'note'),93,605,1140,68,24,ink,true,anim('fade',940));
  }else if(kind==='pitch-economics'){
    top();
    p.rect(47,192,378,464,gradient(150,ink,hex(d.secondary,ink)),{radius:22});
    tx(text(d.value,7,'value'),63,234,346,143,74,white,true,{align:'center',...anim('settle',500)});
    tx(text(d.unit,12,'unit'),74,386,326,50,25,white,false,{align:'center'});
    p.rect(95,464,282,2,white,{opacity:.55});
    tx(text(d.formula,26,'formula'),71,486,330,130,22,white,false,{align:'center',...anim('fade',950)});
    cells(457,194,780,461,'rules',4,6,2,3);
  }else if(kind==='pitch-milestones'){
    photo(d.image,0,0,1280,720,anim('fade',20));
    p.rect(0,0,1280,345,gradient(90,paint(paper,.98),paint(paper,.80),paint(paper,0)));
    top();
    p.rect(0,383,1280,337,gradient(90,paint(ink,0),paint(ink,.77),paint(ink,.96)));
    p.rect(66,507,1144,2,white,anim('wipe-right',290));
    for(let i=0;i<3;i++){
      const x=62+i*399,t=490+i*300;
      p.circ(x,499,18,18,white,anim('settle',t));
      tx(label(i),x,526,360,57,31,white,true,anim('rise',t));
      tx(detail(i),x,593,360,96,22,white,false,anim('fade',t+180));
    }
  }else throw Error('未知路演版式');
  return p.els.map((e,i)=>({...e,id:id+'_'+(i+1),group:id}));
}
