// The project/revision are cache keys. A user-facing copy follows the title.
export function exportName(title, extension) {
  const ext=extension.replace(/^\./,'').toLowerCase();
  if(!/^[a-z0-9]{1,12}$/.test(ext)) throw Error('无效的文件扩展名');
  const stem=String(title||'').normalize('NFC')
    .replace(/[\x00-\x1f\x7f\\/:*?"<>|\u202a-\u202e\u2066-\u2069\ud800-\udfff]+/gu,' ')
    .replace(/\s+/g,' ').trim().replace(/^[. ]+|[. ]+$/g,'')
    .replace(/(?:\.(?:pptx|ppt|ppsx|pdf|html|txt|zip|ztemplate))+$/i,'').trim();
  let clean='', bytes=0;
  const encoder=new TextEncoder();
  for(const ch of stem){
    bytes+=encoder.encode(ch).length;
    if(bytes>218 || clean.length+ch.length>145)break;
    clean+=ch;
  }
  clean=clean.replace(/[. ]+$/,'') || (ext==='ztemplate'?'未命名模板':'未命名演示文稿');
  if(/^ppt-\d{4}-\d{4}(?:-\d+)?$/i.test(clean))clean='未命名演示文稿';
  if(/^(?:con|prn|aux|nul|conin\$|conout\$|com[\d¹²³]|lpt[\d¹²³]) *(?:\.|$)/i.test(clean))clean='_'+clean;
  return clean+'.'+ext;
}

export function attachmentName(title,extension) {
  const name=exportName(title,extension);
  const encoded=encodeURIComponent(name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
  return "attachment; filename*=UTF-8''"+encoded;
}
