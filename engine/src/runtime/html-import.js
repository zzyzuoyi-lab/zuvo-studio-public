import { RuntimeError } from './deck.js';

const formats=new Map([
  ['image/png',['png',b=>b.subarray(0,8).toString('hex')==='89504e470d0a1a0a']],
  ['image/jpeg',['jpg',b=>b[0]===255&&b[1]===216&&b[2]===255]],
  ['image/gif',['gif',b=>/^GIF8[79]a$/.test(b.toString('ascii',0,6))]],
  ['image/webp',['webp',b=>b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP']],
  ['video/mp4',['mp4',b=>b.toString('ascii',4,8)==='ftyp']],
  ['video/quicktime',['mov',b=>b.toString('ascii',4,8)==='ftyp']],
  ['video/webm',['webm',b=>b.subarray(0,4).toString('hex')==='1a45dfa3']]
]);
function requireData(test,message='无法解析 HTML 中的演示内容。'){
  if(!test)throw new RuntimeError('INVALID',message);
}
function themeData(input){
  const theme={};
  if(typeof input.fontFace==='string'&&input.fontFace.length<128)theme.fontFace=input.fontFace;
  if(input.competition===true)theme.competition=true;
  if(input.type)theme.type=input.type;
  const colors={};
  for(const key of ['primary','accent','text','muted','background']){
    const color=input.colors?.[key];
    if(typeof color==='string'&&/^[a-f0-9]{6}$/i.test(color))colors[key]=color;
  }
  return {theme,colors};
}
// The browser sends declarative scene data, never an operation stream, agent command or filesystem path.
export function loadHtml(project,{slides,assets={},theme={}}){
  requireData(Array.isArray(slides)&&slides.length>0&&slides.length<=120&&assets&&theme);
  requireData(Object.keys(assets).length<=500,'内嵌素材过多，请拆分文稿。');
  const saved=new Map();
  function resolve(name,video=false){
    if(saved.has(name)){
      const item=saved.get(name);
      requireData(item.video===video);
      return item.src;
    }
    requireData(typeof name==='string');
    let data,mime;
    if(name.startsWith('data:')){
      const comma=name.indexOf(',');
      requireData(comma>0&&comma<45&&name.slice(0,comma).endsWith(';base64'));
      mime=name.slice(5,comma-7);data=name.slice(comma+1);
    }else{
      requireData(/^asset-\d+$/.test(name)&&Object.hasOwn(assets,name)&&assets[name],'HTML 中的图片或视频没有内嵌。');
      ({mime,data}=assets[name]);
    }
    const format=formats.get(mime);
    requireData(format&&video===mime.startsWith('video/')&&typeof data==='string'&&data.length>0&&/^[A-Za-z0-9+/]+={0,2}$/.test(data),'不支持该媒体，请使用内嵌位图或视频。');
    const bytes=Buffer.from(data,'base64');
    requireData(format[1](bytes),'媒体类型与文件内容不符。');
    const src=project.addAsset('html-'+saved.size+'.'+format[0],bytes,{imported:true});
    saved.set(name,{video,src});
    return src;
  }
  const style=themeData(theme);
  const ops=[{op:'set_deck',props:{theme:{...style.theme,colors:{...project.deck.theme.colors,...style.colors}}}}];
  for(const sl of slides){
    requireData(sl&&typeof sl.id==='string'&&Array.isArray(sl.elements));
    const {id,background,transition}=sl;
    if(background?.image)background.image=resolve(background.image);
    ops.push({op:'add_slide',slide_id:id,background,transition});
  }
  for(const sl of slides)for(const el of sl.elements){
    requireData(el&&typeof el==='object'&&!Array.isArray(el)&&!el.model3d);
    if(el.src)el.src=resolve(el.src,el.type==='video');
    if(el.poster)el.poster=resolve(el.poster);
    if(el.textFill?.src)el.textFill.src=resolve(el.textFill.src);
    delete el.provenance;delete el.rev;
    ops.push({op:'add_element',slide_id:sl.id,element:el});
    requireData(ops.length<=8000,'页面元素过多，请拆分文稿。');
  }
  requireData(ops.length>1+slides.length,'没有可编辑的页面元素。');
  project.apply({actor:{kind:'human',id:'studio'},summary:'导入 HTML',ops},{maxOps:8000});
  project.undoStack=[];project.redoStack=[];
  return {project:project.id,slides:slides.length,elements:ops.length-slides.length-1,media:saved.size};
}
