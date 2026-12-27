// Native cell paint is shared by the editor, offline player and PPTX.
export const tableStyles = {grid:'常规网格', rules:'横线表', bands:'隔行底色', comparison:'重点列对比'};

function tint(hex, ratio) {
  return [0,2,4].map(i=>Math.round(255+(parseInt(hex.slice(i,i+2),16)-255)*ratio)
    .toString(16).padStart(2,'0')).join('').toUpperCase();
}

export function tableCell(el, theme, row, col) {
  const style = el.tableStyle;
  if (!style || style==='grid') return null;
  const head = el.header !== false && row===0;
  const ink = el.color || theme.colors.text;
  const brand = el.headerFill || theme.colors.primary;
  const line = el.borderColor || tint(brand,.24);
  const focus = style==='comparison' && col===(el.emphasisColumn ?? el.rows[0].length-1);
  const stripe = (row+(el.header===false?1:0))%2===0;
  const strong = head && (style==='bands'||focus);
  const background = strong ? brand : focus ? tint(brand,.14) : head && style==='comparison' ?
    tint(brand,.07) : style==='bands' && stripe ? tint(brand,.055) : 'FFFFFF';
  const color = strong ? (el.headerColor || 'FFFFFF') : ink;
  const bottom = row===el.rows.length-1;
  const rule = head || bottom ? brand : line;
  return {background,color,bold:head||focus||col===0,
    align:col===0?'left':'center',rule,weight:head?1.5:bottom?1:.6};
}
