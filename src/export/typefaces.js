// Create uncompressed EOT 0x00020001 font parts from packaged or explicitly
// authorized workspace fonts. Never read a path supplied by a deck.
// https://www.w3.org/submissions/EOT/#Version2
import fs from 'node:fs';
import { bundledFaces } from '../../studio/typefaces/catalog.js';
import { resolveType } from '../../studio/fonts.js';

export function fontPart(f, suppliedBytes) {
  const data = suppliedBytes ?? fs.readFileSync(new URL('../../studio/typefaces/' + f.file, import.meta.url));
  const tables = new Map();
  for (let i = 0; i < data.readUInt16BE(4); i++) {
    const offset = 12 + i*16;
    tables.set(data.toString('ascii',offset,offset+4), data.readUInt32BE(offset+8));
  }
  const os = tables.get('OS/2'), head = tables.get('head'), name = tables.get('name');
  const u16 = off => data.readUInt16BE(off);
  const permissions = u16(os+8);
  // Windows OS/2 fsType 8 permits editable embedding, 0 permits installation.
  if (![0, 8].includes(permissions)) throw new Error('Unexpected embedding permissions for ' + f.face);
  const names = new Map();
  for (let i=0; i<u16(name+2); i++) {
    const p = name + 6 + i*12;
    if (u16(p) !== 3 || u16(p+4) !== 0x409) continue;
    const start = name + u16(name+4) + u16(p+10);
    names.set(u16(p+6), Buffer.from(data.subarray(start,start+u16(p+8))).swap16());
  }
  const header = Buffer.alloc(80);
  header.writeUInt32LE(data.length,4);
  header.writeUInt32LE(0x20001,8);
  data.copy(header,16,os+32,os+42);
  header[26] = f.script === 'cjk' ? 134 : 0;
  header[27] = u16(os+62) & 1;
  header.writeUInt32LE(u16(os+4),28);
  header.writeUInt16LE(permissions,32);
  header.writeUInt16LE(0x504c,34);
  for (let i=0;i<4;i++) header.writeUInt32LE(data.readUInt32BE(os+42+i*4),36+i*4);
  if (u16(os)>=1) for(let i=0;i<2;i++) header.writeUInt32LE(data.readUInt32BE(os+78+i*4),52+i*4);
  header.writeUInt32LE(data.readUInt32BE(head+8),60);
  const strings = [];
  for (const key of [1,2,5,4]) {
    const name = names.get(key) || Buffer.alloc(0);
    const length = Buffer.alloc(4);
    length.writeUInt16LE(name.length,2);
    strings.push(length,name);
  }
  const result=Buffer.concat([header,...strings,Buffer.alloc(4),data]);
  result.writeUInt32LE(result.length,0);
  return result;
}

export async function embedTypefaces(zip, deck, workspaceFonts) {
  const used = new Set();
  for (const slide of deck.slides) for (const el of slide.elements) {
    if (el.text || el.runs || el.type === 'table' || el.type === 'chart')
      used.add(resolveType(el,deck.theme).fontFace || deck.theme.fontFace);
    for (const r of el.runs || []) if (r.fontFace) used.add(r.fontFace);
  }
  const fonts=bundledFaces.filter(f=>used.has(f.face));
  for (const f of workspaceFonts?.list() || []) {
    if (f.canEmbed && f.embed && used.has(f.face)) fonts.push(f);
  }
  if (!fonts.length) return [];
  const pres='ppt/presentation.xml', rels='ppt/_rels/presentation.xml.rels', types='[Content_Types].xml';
  let xml=await zip.file(pres).async('string'), rel=await zip.file(rels).async('string');
  const content=await zip.file(types).async('string');
  const tags=[];
  for (const [i,font] of fonts.entries()) {
    const file='fonts/font'+(i+1)+'.fntdata', id='rIdZpptFont'+(i+1);
    zip.file('ppt/'+file,fontPart(font,font.id?workspaceFonts.bytes(font.id):undefined));
    rel=rel.replace('</Relationships>', '<Relationship Id="'+id+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/font" Target="'+file+'"/></Relationships>');
    tags.push('<p:embeddedFont><p:font typeface="'+font.face+'"/><p:regular r:id="'+id+'"/></p:embeddedFont>');
  }
  xml=xml.replace(/ saveSubsetFonts="[01]"/,'').replace('<p:presentation ', '<p:presentation embedTrueTypeFonts="1" saveSubsetFonts="0" ')
    .replace(/(<p:notesSz\b[^>]*\/>)/, '$1<p:embeddedFontLst>'+tags.join('')+'</p:embeddedFontLst>');
  zip.file(pres,xml);
  zip.file(rels,rel);
  zip.file(types,content.replace('</Types>','<Default Extension="fntdata" ContentType="application/x-fontdata"/></Types>'));
  return fonts.map(f=>f.face);
}
