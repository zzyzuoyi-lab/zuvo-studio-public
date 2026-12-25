// Read relative alignment, shared intervals and overprinting directly from
// measured boxes. Do not infer the subject, purpose or reading order of a page.
const names={photo:'图窗',numbers:'数字',text:'字区',outline:'描边',box:'色块',plot:'图表',soft:'圆角框',line:'线段',hex:'六边形',circle:'圆形',cut:'轮廓',tray:'梯形',slant:'斜片',ring:'圆环',arc:'弧段',chev:'箭头',diamond:'菱形',corner:'角标',triangle:'三角'};
const label=b=>names[b[0]]||'图形';
const center=(b,a)=>b[a]+b[a+2]/2;
export function relation(sample){
 const nodes=sample.piece;
 if(!nodes.length)return '整幅底图没有独立对象。';
 if(sample.method==='图像分带')return '整图只按边缘密度分带，无法辨认原始分组。';
 const title='以 1280 × 720 画布计，';
 // A repeated row/column is only called evenly spaced if all gaps agree.
 for(const axis of [1,2])for(const first of nodes){
  const other=3-axis;
  const aligned=nodes.filter(x=>x[0]===first[0] && Math.abs(center(x,other)-center(first,other))<4 &&
    Math.abs(first[3]-x[3])<=Math.max(4,first[3]*.06) && Math.abs(first[4]-x[4])<=Math.max(4,first[4]*.06))
    .map(x=>center(x,axis)).sort((a,b)=>a-b).filter((x,i,a)=>!i||x-a[i-1]>3);
  if(aligned.length<3)continue;
  const gaps=aligned.slice(1).map((x,i)=>x-aligned[i]),mid=(aligned.at(-1)-aligned[0])/(aligned.length-1);
  if(gaps.every(x=>Math.abs(x-mid)<=Math.max(3,mid*.1)))
   return title+aligned.length+' 个'+label(first)+(axis===1?'横向':'纵向')+'排列，中心相隔约 '+Math.round(mid)+' px。单项尺寸约 '+first[3]+' × '+first[4]+' px。';
 }
 const ranked=nodes.slice().sort((a,b)=>b[3]*b[4]-a[3]*a[4]),outer=ranked[0];
 if(nodes.length===1)return title+'主区约占页宽 '+Math.round(100*outer[3]/1280)+'%，距左边缘 '+outer[1]+' px。';
 const inner=ranked.slice(1).find(b=>b[0]!==outer[0])||ranked[1];
 const dx=Math.round(center(inner,1)-center(outer,1)),dy=Math.round(center(inner,2)-center(outer,2));
 const x=Math.abs(dx)<4?'水平居中':(dx>0?'向右':'向左')+Math.abs(dx)+' px';
 const y=Math.abs(dy)<4?'垂直居中':(dy>0?'向下':'向上')+Math.abs(dy)+' px';
 return title+'以 '+outer[3]+' × '+outer[4]+' px 的'+label(outer)+'为基准，另一'+label(inner)+'的中心'+x+'，'+y+'。';
}
