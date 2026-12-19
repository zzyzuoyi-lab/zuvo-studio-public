// Only match standalone commands. Quotes, ranges, exceptions and compound edits
// must never take the fast path.
export function pageCommand(text) {
  const query = text.normalize('NFKC').replace(/\s+/g, '').replace(/[。！!，,]+$/, '');
  const m = /^(?:请)?(?:帮我)?(删除|删掉|移除|复制|跳到|转到|定位到|展示|演示|播放)(?:第([0-9]{1,4}|[零一二三四五六七八九十百两]{1,5})|这(?:一)?|当前|本|最后一)(?:页|张(?:幻灯片)?)$/.exec(query);
  if (!m) return null;
  const action = /^(删|移)/.test(m[1]) ? 'delete' : m[1] === '复制' ? 'copy' : /^(展|演|播)/.test(m[1]) ? 'play' : 'goto';
  if (!m[2]) return {action, page:query.includes('最后一') ? 'last' : 'current'};
  const n = m[2].replace('两','二');
  if (/^\d+$/.test(n)) return {action, page:Number(n)};
  const parts = /^(?:([一二三四五六七八九])百)?(?:零)?(?:([一二三四五六七八九]?)十)?([一二三四五六七八九])?$/.exec(n);
  const val = c => c ? '零一二三四五六七八九'.indexOf(c) : 0;
  return parts ? {action, page:val(parts[1])*100 + (parts[2] === undefined ? 0 : val(parts[2]) || 1)*10 + val(parts[3])} : {action, page:0};
}
