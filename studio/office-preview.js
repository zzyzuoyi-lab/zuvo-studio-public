import { officeByKey } from './office-presets.js';
import { parsePath } from './path.js';

export function officePath(source) {
  // A few native motion paths use relative Bezier controls or steps.
  const d = source.trim().replace(/\s+E$/,'').replace(/(\d)[Ee]\+(\d+)/g,'$1e$2');
  const letters = d.match(/[MLCQZ]/ig);
  let x=0,y=0;
  return parsePath(d).map(({cmd,args},j)=>{
    const relative=letters[j]===letters[j].toLowerCase();
    const p=args.map((n,i)=>(n+(relative?(i%2?y:x):0)));
    if(p.length) [x,y]=p.slice(-2);
    return [cmd,...p.map((v,i)=>+(v*(i%2?720:1280)).toFixed(5))].join(' ');
  }).join(' ');
}

const css = new Map();
const split = (a,b)=>`0%{${a}}100%{${b}}`;
function reveal(id) {
  const clips = {
    3:'polygon(0 0,100% 0,100% 0,0 0,0 25%,100% 25%,100% 25%,0 25%,0 50%,100% 50%,100% 50%,0 50%,0 75%,100% 75%,100% 75%,0 75%)',
    4:'inset(50%)', 5:'inset(50% 0)', 6:'circle(0%)', 8:'polygon(50% 50%,50% 50%,50% 50%,50% 50%)',
    12:'inset(0 0 100% 0)', 13:'inset(50% 50%)',14:'inset(0 0 100% 0)',16:'inset(0 50%)',18:'polygon(0 0,0 0,0 0)',
    20:'inset(0 50%)',21:'circle(0%)',22:'inset(100% 0 0 0)',
  };
  if(clips[id]){
    const end=({3:'polygon(0 0,100% 0,100% 25%,0 25%,0 25%,100% 25%,100% 50%,0 50%,0 50%,100% 50%,100% 75%,0 75%,0 75%,100% 75%,100% 100%,0 100%)',
      6:'circle(80%)',8:'polygon(50% -50%,150% 50%,50% 150%,-50% 50%)',18:'polygon(0 0,200% 0,0 200%)',21:'circle(80%)'})[id] || 'inset(0)';
    return split('clip-path:'+clips[id],'clip-path:'+end);
  }
  if(id===1)return '0%,99%{opacity:0}100%{opacity:1}';
  if(id===11)return '0%,95%{opacity:1}100%{opacity:0}';
  if(id===26)return '0%{translate:0 -720px}55%,80%,100%{translate:none}70%{translate:0 -55px}90%{translate:0 -15px}';
  const effect = ({
    2:'translate:0 720px',7:'translate:0 720px',15:'rotate:-540deg;scale:0',17:'scale:0 1',19:'scale:0 1',23:'scale:0.05',
    25:'rotate:80deg;translate:-460px -140px',28:'translate:0 720px',29:'translate:-90px 0',30:'rotate:-10deg;translate:0 80px',
    31:'rotate:-180deg;scale:0',34:'translate:1280px 0',35:'rotate:720deg;scale:.1',37:'translate:0 100px',
    38:'rotate:60deg',39:'scale:.02 1',40:'scale:1 0',41:'translate:-250px 0',42:'translate:0 72px',
    43:'rotate:-180deg',45:'scale:0 1',47:'translate:0 -72px',48:'rotate:35deg;translate:250px 0',
    49:'rotate:360deg',50:'scale:0 1',51:'translate:-500px 0',52:'translate:-450px -150px;rotate:-45deg',
    53:'scale:.1',54:'translate:0 50px',55:'scale:0 1',56:'scale:1 -1',58:'scale:1 0',
  })[id];
  return split('opacity:0;'+(effect||''),'opacity:1;translate:none;scale:1;rotate:0deg');
}
function emphasis(id) {
  if (id===8) return split('rotate:0deg','rotate:360deg');
  if (id===6 || id===4) return split('scale:1','scale:1.5');
  if (id===9) return split('opacity:1','opacity:.5');
  if (id===32)return '0%,100%{rotate:0deg}20%,60%{rotate:-4deg}40%,80%{rotate:4deg}';
  if (id===33)return split('scale:1','scale:1 1.5');
  if (id===34)return '0%,100%{translate:none}50%{translate:0 -24px}';
  if (id===25)return split('filter:grayscale(0)','filter:grayscale(1)');
  if (id===24 || id===30)return split('filter:brightness(1)',id===24?'filter:brightness(.55)':'filter:brightness(1.55)');
  if (id===27 || id===36)return '0%,100%{opacity:1}25%,75%{opacity:.15}50%{opacity:1}';
  return '0%,100%{filter:none}50%{filter:brightness(1.5) saturate(1.65) hue-rotate(65deg)}';
}
export function officeStyle(it) {
  const p=officeByKey.get(it.effect);
  if (p.model) return {animationName:'none',animationDuration:it.duration+'ms',animationDelay:it.start+'ms'};
  if (!css.has(p.effect) && typeof document!=='undefined') {
    const style=document.createElement('style');
    style.textContent=`@keyframes zm-zuvo-${p.effect}{${p.kind==='emph'?emphasis(p.id):reveal(p.id)}}`;
    document.head.appendChild(style); css.set(p.effect,true);
  }
  return { animationName:'zm-zuvo-'+it.effect, animationDuration:it.duration+'ms', animationDelay:it.start+'ms',
    animationTimingFunction:'linear', animationDirection:it.autoReverse?(p.kind==='exit'?'alternate-reverse':'alternate'):p.kind==='exit'?'reverse':'normal',
    animationIterationCount:it.repeat==='loop'?'infinite':String((it.repeat||1)*(it.autoReverse?2:1)) };
}
