import { officePresets } from '../../studio/office-presets.js';
import { transitions } from '../../studio/office-transitions.js';

export function powerpointEffects({query='',category,offset=0}={}) {
  const matches = [...officePresets, ...transitions.map(t=>({...t,transition:t.kind,kind:'transition'}))]
    .filter(p=>(!category || p.kind===category) && (p.name+' '+p.english+' '+(p.effect||p.transition)).toLowerCase().includes(query.toLowerCase()));
  return { total:matches.length,offset,results:matches.slice(offset,offset+30).map(p=>({
    name:p.name, english:p.english, category:p.kind, ...(p.model?{requires:'model3d'}:{}),
    ...(p.effect ? {motion:{effect:p.effect,trigger:'click',duration:1000}} : {transition:{kind:p.transition,duration:1000}}),
  }))};
}
