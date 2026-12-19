import fs from 'node:fs';
import { ooxml } from '../runtime/extract.js';

const tags = new Set(('spPr xfrm off ext prstGeom avLst camera pos up lookAt perspective orthographic trans meterPerModelUnit '+
  'preTrans scale sx sy sz rot postTrans raster blip objViewport ambientLight clr scrgbClr srgbClr illuminance ptLight '+
  'intensity dirLight dir viewportSz model3d').split(' '));
const values = new Set(('x y z dx dy dz cx cy fov n d ax ay az rad r g b val prst viewportSz rName rVer').split(' '));
const drawing = new Set(['xfrm','off','ext','prstGeom','avLst','scrgbClr','srgbClr']);
export function captureModel(el) {
  const capture = (n, depth=0) => {
    if (depth>12) throw Error('3D 模型层级不受支持');
    const tag=ooxml.local(n.name);
    return [tag,Object.fromEntries(Object.entries(n.attrs).filter(([k])=>values.has(k))),
      ...n.children.filter(c=>c.name && tags.has(ooxml.local(c.name))).map(c=>capture(c,depth+1))];
  };
  return capture(el);
}
export function validModel(tree) {
  let count=0;
  function valid(n,depth=0) {
    if(depth>12 || ++count>256 || !Array.isArray(n) || n.length<2)return false;
    const [name,attrs,...children]=n;
    if(!tags.has(name)||!attrs||typeof attrs!=='object'||Array.isArray(attrs))return false;
    return Object.entries(attrs).every(([k,v])=>values.has(k)&&typeof v==='string'&&/^[\w .-]{1,100}$/.test(v))
      && children.every(c=>valid(c,depth+1));
  }
  return valid(tree) && tree[0]==='model3d';
}
export function glbSafe(buf) {
  if (!buf || buf.length<20 || buf.toString('ascii',0,4)!=='glTF' || buf.readUInt32LE(4)!==2 ||
      buf.readUInt32LE(8)!==buf.length || buf.toString('ascii',16,20)!=='JSON')return false;
  try {
    const length=buf.readUInt32LE(12);
    if(length>8000000 || length>buf.length-20)return false;
    const scene=JSON.parse(buf.toString('utf8',20,20+length));
    return [...(scene.images||[]),...(scene.buffers||[])].every(b=>!b.uri || /^data:/.test(b.uri));
  } catch { return false; }
}

export async function restoreModels(zip, xml, slide, page, shapeOf, resolve) {
  const models=slide.elements.filter(e=>e.model3d);
  if(!models.length)return xml;
  const file=`ppt/slides/_rels/slide${page}.xml.rels`;
  let rels=await zip.file(file).async('string');
  for(const [i,el] of models.entries()){
    const src=resolve?.(el.model3d.src);
    const bytes=src && fs.readFileSync(src);
    if (!glbSafe(bytes) || !validModel(el.model3d.tree)) throw Error('无法读取三维模型');
    const id=shapeOf(el.id)?.id;
    const picture=[...xml.matchAll(/<p:pic\b[^>]*>[\s\S]*?<\/p:pic>/g)].find(m=>m[0].includes(`<p:cNvPr id="${id}"`));
    if(!picture) throw Error('找不到三维模型封面');
    const raster=/<a:blip\b[^>]*r:embed="(rId\d+)"/.exec(picture[0])?.[1];
    if(!raster)throw Error('三维模型封面无效');
    const part=`studio-${page}-${i}.glb`, rid=`rIdStudioModel${i}`;
    zip.file('ppt/media/'+part,bytes);
    rels=rels.replace('</Relationships>',`<Relationship Id="${rid}" Type="http://schemas.microsoft.com/office/2017/06/relationships/model3d" Target="../media/${part}"/></Relationships>`);
    const encode=([tag,attrs,...kids])=>{
      const name=(drawing.has(tag)?'a:':'am3d:')+tag;
      const embed=tag==='model3d'?rid:tag==='blip'?raster:null;
      const open='<'+name+Object.entries(attrs).map(([k,v])=>` ${k}="${v}"`).join('')+(embed?` r:embed="${embed}"`:'');
      return kids.length?open+'>'+kids.map(encode).join('')+'</'+name+'>':open+'/>';
    };
    const format='http://schemas.microsoft.com/office/drawing/2017/model3d';
    const nv=/<p:cNvPr\b[^>]*?(?:\/>|>[\s\S]*?<\/p:cNvPr>)/.exec(picture[0])[0];
    const rect=`<p:xfrm><a:off x="${Math.round(el.x*9525)}" y="${Math.round(el.y*9525)}"/><a:ext cx="${Math.round(el.w*9525)}" cy="${Math.round(el.h*9525)}"/></p:xfrm>`;
    const native=`<p:graphicFrame><p:nvGraphicFramePr>${nv}<p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>${rect}<a:graphic><a:graphicData uri="${format}">${encode(el.model3d.tree)}</a:graphicData></a:graphic></p:graphicFrame>`;
    const both=`<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:am3d="${format}" Requires="am3d">${native}</mc:Choice><mc:Fallback>${picture[0]}</mc:Fallback></mc:AlternateContent>`;
    xml=xml.slice(0,picture.index)+both+xml.slice(picture.index+picture[0].length);
  }
  zip.file(file,rels);
  const ct=await zip.file('[Content_Types].xml').async('string');
  if(!ct.includes('Extension="glb"'))zip.file('[Content_Types].xml',ct.replace('</Types>','<Default Extension="glb" ContentType="model/gltf.binary"/></Types>'));
  return xml;
}
