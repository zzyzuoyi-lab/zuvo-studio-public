// Presets expand to normal editable deck properties. The same data drives
// the inspector, the agent catalogue and new-slide examples.
const gradient = (angle, stops) => ({ type:'linear', angle,
  stops:stops.map(([pos,color,opacity]) => ({pos,color,...(opacity === undefined ? {} : {opacity})})) });
export const lettering = {
  outline: { label:'镂空描边', use:'大字号轮廓，透出下层画面', props:{textFill:'none',textOutline:{color:'F5DA98',width:1.8}} },
  aurora: { label:'叠翠渐变', use:'深色科技与自然主题', props:{textFill:gradient(14,[[0,'D3FFEA'],[.46,'68EAD4'],[1,'80B8FF']])} },
  gilded: { label:'鎏金', use:'暖棕暗部与柔和反光，适合人文题名', props:{
    textFill:gradient(78,[[0,'946128'],[.24,'F4D894'],[.44,'FFF1BC'],[.54,'C68D39'],[.75,'F6D58F'],[1,'A76D32']]),
    textOutline:{color:'E1B870',width:.5} } },
  bright: { label:'亮金', use:'细亮带与深色过渡，适合大字和关键数字', props:{
    textFill:gradient(90,[[0,'FFDF72'],[.22,'FFF7C1'],[.39,'FFFCED'],[.48,'FFDB54'],[.55,'BD7118'],[.78,'FFE976'],[1,'FFFECC']]),
    textOutline:{color:'FFF2A8',width:.6} } },
  copper: { label:'赤铜', use:'暖色金属标题，搭配深蓝底', props:{
    textFill:gradient(105,[[0,'AF6040'],[.24,'F8C6A8'],[.46,'FFF1DD'],[.6,'C67451'],[.93,'F1B18A']])} },
};
export const surfaces = {
  paper: {label:'柔和圆角', props:{shape:'roundRect',radius:28,fill:'F5F1E6',lineColor:'none',
    shadow:{color:'142F40',opacity:.16,blur:24,distance:9,angle:90}}},
  glass: {label:'半透玻璃', props:{shape:'roundRect',radius:30,fill:gradient(55,[[0,'FFFFFF',.48],[.55,'E4F5F9',.18],[1,'BDE1F2',.3]]),
    lineColor:'F1FCFF',lineWidth:1,shadow:{color:'122A47',opacity:.18,blur:18,distance:8,angle:95}}},
  ribbon:{label:'流线飘带',props:{shape:'custom',path:'M 0 645 C 245 125 368 1120 685 390 C 850 30 911 15 1000 42 L 1000 336 C 862 280 818 355 705 585 C 407 1180 242 370 0 960 Z',
    fill:gradient(8,[[0,'12485C'],[.32,'27A2A2'],[.52,'B1E9C9'],[.76,'419EB4'],[1,'164565']]),lineColor:'none'}},
  enamel:{label:'浮雕瓷面',props:{shape:'roundRect',radius:30,fill:gradient(66,[[0,'F1FCFA'],[.52,'B7D8D3'],[1,'7BA6A8']]),
    lineColor:'E5F8F2',lineWidth:1,depth:9,rot3d:{x:12,y:-11,perspective:38},
    shadow:{color:'051722',opacity:.28,blur:16,distance:18,angle:110}}},
  prism:{label:'透视棱面',props:{shape:'roundRect',radius:17,depth:19,rot3d:{x:24,y:-19,perspective:45},
    fill:gradient(128,[[0,'98D5F8'],[.47,'407EBF'],[1,'1B2B73']]),lineColor:'AED7F0',lineWidth:1,
    shadow:{color:'072738',opacity:.35,blur:20,distance:24,angle:125}}},
};

// Use a crop of the same source, precisely aligned with the underlying
// photograph. PowerPoint can edit the blur, radius, crop and tint separately.
export function frostedWindow(el, aspect, prefix) {
  if (!el.src || el.type !== 'image' || el.rot || el.rot3d || el.clip || el.crop ||
      !Number.isFinite(aspect) || aspect <= 0 || el.w <= 0 || el.h <= 0) throw new Error('请先选择一张未旋转、未裁剪的矩形图片');
  const ratio = el.w / el.h;
  const fit = el.fit || 'contain';
  const alongX = fit === 'contain' ? aspect < ratio : aspect > ratio;
  const scaleX = fit !== 'stretch' && alongX ? aspect/ratio : 1;
  const scaleY = fit !== 'stretch' && !alongX ? ratio/aspect : 1;
  const w = el.w * Math.min(1,scaleX) * .7, h = el.h * Math.min(1,scaleY) * .48;
  const box = {x:el.x+(el.w-w)/2,y:el.y+(el.h-h)/2,w,h,radius:Math.min(30,h/4,w/4)};
  const lr=(1-w/(el.w*scaleX))/2, tb=(1-h/(el.h*scaleY))/2;
  if (lr >= .45 || tb >= .45) throw new Error('图片与框的比例差异过大，请先调整裁切。');
  return [
    {id:prefix+'_blur',type:'image',src:el.src,fit:'stretch',...box,clip:'roundRect',
      crop:{l:lr,r:lr,t:tb,b:tb},blur:14,group:prefix,name:'毛玻璃 · 同源虚化'},
    {id:prefix+'_tint',type:'shape',...surfaces.glass.props,...box,group:prefix,name:'毛玻璃 · 高光与轮廓'},
  ];
}
