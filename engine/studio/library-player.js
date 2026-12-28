// A seekable timeline only for the design library. The regular presenter and
// template player keep their click and advanceAfter semantics.
import { schedule } from './motion.js';

function timeline(slides, from, to) {
  const cues = [];
  let time = 0;
  for (let page = from; page <= to; page++) {
    const slide = slides[page], groups = schedule(slide), pageStart = time;
    if (!groups.length) groups.push({ items: [] });
    groups.forEach(({items}, group) => {
      const transition = page !== from && !group ? slide.transition?.duration || 0 : 0;
      const build = Math.max(0, ...items.map(it => it.start + (it.span ?? it.duration)));
      const hold = group + 1 < groups.length ? 450 : 1800;
      const video = slide.elements.some(el => el.type === 'video');
      const duration = transition + Math.max(build + hold, video && !group ? 6000 : 0);
      cues.push({ page, pageStart, group, start: time, transition, end: time + duration });
      time += duration;
    });
  }
  return cues;
}

export function libraryPlayer({ stage, slides, from, to, render, manual, reduce }) {
  const cues = timeline(slides, from, to);
  const duration = cues.at(-1).end;
  const pageStarts = cues.filter(c => c.group === 0).map(c => c.start);
  const still = from === to && !slides[from].elements.some(e => e.motion || e.type === 'video');
  let cue, anchor, elapsed, timer, outgoing, animations = [], videos = [];
  let paused = reduce || still, rate = 1;
  const position = () => paused ? elapsed : Math.min(cue.end, elapsed + (performance.now() - anchor) * rate);
  const playVideo = video => video.play().catch(() => {});
  function arm() {
    clearTimeout(timer);
    if (paused) return;
    if(manual){
      const slide=slides[cue.page],auto=slide.transition?.advanceAfter;
      if(auto>0 && slide.transition.advanceClick===false && cue.page<to)
        timer=setTimeout(()=>jump(cue.page+1),Math.max(0,auto+cue.transition-(position()-cue.start))/rate);
      return;
    }
    timer = setTimeout(() => seek(cue.end >= duration ? 0 : cue.end), Math.max(0, cue.end - position()) / rate);
  }
  function setRate(value) {
    if (!Number.isFinite(value) || value < 0.5 || value > 2 || value === rate) return;
    elapsed = position();
    anchor = performance.now();
    rate = value;
    for (const animation of animations) animation.playbackRate = rate;
    for (const video of videos) video.playbackRate = rate;
    arm();
  }
  function seek(ms, interactive = false) {
    clearTimeout(timer);
    const target = Math.max(0, Math.min(duration, ms));
    const next = cues.find(c => c.end > target) || cues.at(-1);
    const inTransition = !reduce && (interactive || target - next.start < next.transition);
    // A paused animation never fires its finish handler. Rebuild without the
    // outgoing slide when scrubbing past a fade, and restore it on rewind.
    if (next !== cue || interactive || inTransition !== !!outgoing ||
        (inTransition && position() - cue.start >= cue.transition)) {
      outgoing = render(next, interactive ? cue?.page : undefined, inTransition);
      animations = stage.getAnimations({subtree:true});
      videos = [...stage.querySelectorAll('video')];
      cue = next;
    }
    elapsed = target;
    for (const animation of animations) {
      animation.playbackRate = rate;
      animation.currentTime = elapsed - cue.start;
      if (paused) animation.pause();
      else if (animation.playState === 'paused') animation.play();
    }
    for (const video of videos) {
      video.autoplay = !paused;
      video.playbackRate = rate;
      const start = outgoing?.contains(video) ? pageStarts[cue.page - from - 1] : cue.pageStart;
      const t = (elapsed - (start ?? cue.pageStart)) / 1000;
      video.currentTime = video.loop && video.duration ? t % video.duration : t;
      if (paused) video.pause();
      else playVideo(video);
    }
    anchor = performance.now();
    arm();
  }
  function toggle() {
    if (still) return;
    elapsed = position();
    paused = !paused;
    for (const a of animations) {
      if (paused) a.pause();
      else if (a.currentTime < a.effect.getComputedTiming().endTime) a.play();
    }
    for (const v of videos) if (v.isConnected) paused ? v.pause() : playVideo(v);
    anchor = performance.now();
    arm();
  }
  function jump(page) {
    const target = cues.find(c => c.page === page);
    if (target && page !== cue.page) seek(target.start, true);
  }
  seek(0);
  return {
    seek, toggle, jump, setRate, pageStarts, first:from,
    advance: () => jump(cue.page < to ? cue.page + 1 : from),
    state: () => ({ paused, duration, still, manual, rate, elapsed:position(), page:cue.page - from + 1, count:to - from + 1 }),
  };
}
