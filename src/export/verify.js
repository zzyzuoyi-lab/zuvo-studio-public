// Compare the serialized package with the project. The import record captures
// only measurements at the time of ingestion, never a second editable deck.
import { parsePptx } from '../import/pptx.js';
import { presetOf } from './motion.js';
import { motionClass, schedule } from '../../studio/motion.js';
import { linkedMorphSlides } from '../../studio/office-transitions.js';

function measures(slide) {
  const objects=slide.elements;
  const groups=schedule(slide);
  return {
    objects:objects.length, images:objects.filter(e=>e.type==='image').length,
    effects:groups.flatMap(g=>g.items).length,
    transition:slide.transition?.kind || null,
  };
}
export function importMeasurements(units) {
  return units.filter(u=>u.animationPage?.slide_id).map(u=>({
    id:u.slideOp.slide_id, page:u.no, objects:u.originalObjects, effects:u.animationPage.total,
    kept:u.animationPage.imported, unresolved:u.animationPage.unresolved, unsupported:u.animationPage.unsupported,
    issues:u.animationPage.issues.slice(0,25).map(({targetName,effect,reason})=>({targetName,effect,reason})),
  }));
}

function timing(slide) {
  return schedule(slide).map(g=>[g.click,!!g.clickTarget,g.items.map(i=>
    [motionClass(i.effect),presetOf(i).id,Math.round(i.start),Math.round(i.duration),i.repeat||1,!!i.autoReverse,i.members?.length||1,i.paragraph??null])]);
}
export async function verifyPackage(bytes, deck, history) {
  const parsed=await parsePptx(bytes);
  const expected=linkedMorphSlides(deck.slides);
  const originals=new Map(history.filter(r=>r.kind==='import').flatMap(r=>r.importPages||[]).map(m=>[m.id,m]));
  const pages=deck.slides.map((slide,index)=>{
    const actual=parsed.slides[index], current=measures(slide), exported=actual && measures(actual);
    const issues=[], source=originals.get(slide.id);
    if (!exported) issues.push('导出文件中缺少该页');
    else {
      if (current.objects!==exported.objects) issues.push('对象数量变化');
      if (current.images!==exported.images) issues.push('图片数量变化');
      if (JSON.stringify(timing(slide))!==JSON.stringify(timing(actual))) issues.push('动画类型、时间或组合数量变化');
      if ((expected[index].transition?.kind || null)!==exported.transition) issues.push('切换方式变化');
      if (source && source.effects!==source.kept) issues.push('原稿有未导入动画');
    }
    return {id:slide.id,page:index+1,source,current,exported,issues,
      ...(expected[index]!==slide ? {effectiveTransition:expected[index].transition} : {})};
  });
  return {pages,revision:deck.revision,readback:parsed.slides.length,notes:parsed.report.notes.slice(0,25)};
}
