// Unique transitions serialized by PowerPoint. Some legacy COM entries
// produce the same XML. Store each actual variant once.
export const transitions = [
  {"kind":"office-257","name":"切换","english":"Cut","tag":"p:cut","attrs":{}},
  {"kind":"office-258","name":"切换经过黑场","english":"CutThroughBlack","tag":"p:cut","attrs":{"thruBlk":"1"}},
  {"kind":"office-513","name":"随机","english":"Random","tag":"p:random","attrs":{}},
  {"kind":"office-769","name":"百叶窗水平","english":"BlindsHorizontal","tag":"p:blinds","attrs":{}},
  {"kind":"office-770","name":"百叶窗垂直","english":"BlindsVertical","tag":"p:blinds","attrs":{"dir":"vert"}},
  {"kind":"office-1025","name":"棋盘横向","english":"CheckerboardAcross","tag":"p:checker","attrs":{}},
  {"kind":"office-1026","name":"棋盘下","english":"CheckerboardDown","tag":"p:checker","attrs":{"dir":"vert"}},
  {"kind":"office-1281","name":"覆盖左","english":"CoverLeft","tag":"p:cover","attrs":{}},
  {"kind":"office-1282","name":"覆盖上","english":"CoverUp","tag":"p:cover","attrs":{"dir":"u"}},
  {"kind":"office-1283","name":"覆盖右","english":"CoverRight","tag":"p:cover","attrs":{"dir":"r"}},
  {"kind":"office-1284","name":"覆盖下","english":"CoverDown","tag":"p:cover","attrs":{"dir":"d"}},
  {"kind":"office-1285","name":"覆盖左上","english":"CoverLeftUp","tag":"p:cover","attrs":{"dir":"lu"}},
  {"kind":"office-1286","name":"覆盖右上","english":"CoverRightUp","tag":"p:cover","attrs":{"dir":"ru"}},
  {"kind":"office-1287","name":"覆盖左下","english":"CoverLeftDown","tag":"p:cover","attrs":{"dir":"ld"}},
  {"kind":"office-1288","name":"覆盖右下","english":"CoverRightDown","tag":"p:cover","attrs":{"dir":"rd"}},
  {"kind":"office-1537","name":"溶解","english":"Dissolve","tag":"p:dissolve","attrs":{}},
  {"kind":"office-1793","name":"淡化","english":"Fade","tag":"p:fade","attrs":{"thruBlk":"1"}},
  {"kind":"office-2049","name":"揭开左","english":"UncoverLeft","tag":"p:pull","attrs":{}},
  {"kind":"office-2050","name":"揭开上","english":"UncoverUp","tag":"p:pull","attrs":{"dir":"u"}},
  {"kind":"office-2051","name":"揭开右","english":"UncoverRight","tag":"p:pull","attrs":{"dir":"r"}},
  {"kind":"office-2052","name":"揭开下","english":"UncoverDown","tag":"p:pull","attrs":{"dir":"d"}},
  {"kind":"office-2053","name":"揭开左上","english":"UncoverLeftUp","tag":"p:pull","attrs":{"dir":"lu"}},
  {"kind":"office-2054","name":"揭开右上","english":"UncoverRightUp","tag":"p:pull","attrs":{"dir":"ru"}},
  {"kind":"office-2055","name":"揭开左下","english":"UncoverLeftDown","tag":"p:pull","attrs":{"dir":"ld"}},
  {"kind":"office-2056","name":"揭开右下","english":"UncoverRightDown","tag":"p:pull","attrs":{"dir":"rd"}},
  {"kind":"office-2305","name":"随机线条水平","english":"RandomBarsHorizontal","tag":"p:randomBar","attrs":{}},
  {"kind":"office-2306","name":"随机线条垂直","english":"RandomBarsVertical","tag":"p:randomBar","attrs":{"dir":"vert"}},
  {"kind":"office-2565","name":"条纹左上","english":"StripsLeftUp","tag":"p:strips","attrs":{}},
  {"kind":"office-2566","name":"条纹右上","english":"StripsRightUp","tag":"p:strips","attrs":{"dir":"ru"}},
  {"kind":"office-2567","name":"条纹左下","english":"StripsLeftDown","tag":"p:strips","attrs":{"dir":"ld"}},
  {"kind":"office-2568","name":"条纹右下","english":"StripsRightDown","tag":"p:strips","attrs":{"dir":"rd"}},
  {"kind":"office-2817","name":"擦除左","english":"WipeLeft","tag":"p:wipe","attrs":{}},
  {"kind":"office-2818","name":"擦除上","english":"WipeUp","tag":"p:wipe","attrs":{"dir":"u"}},
  {"kind":"office-2819","name":"擦除右","english":"WipeRight","tag":"p:wipe","attrs":{"dir":"r"}},
  {"kind":"office-2820","name":"擦除下","english":"WipeDown","tag":"p:wipe","attrs":{"dir":"d"}},
  {"kind":"office-3073","name":"盒状向外","english":"BoxOut","tag":"p:zoom","attrs":{}},
  {"kind":"office-3074","name":"盒状向内","english":"BoxIn","tag":"p:zoom","attrs":{"dir":"in"}},
  {"kind":"office-3585","name":"劈裂水平向外","english":"SplitHorizontalOut","tag":"p:split","attrs":{}},
  {"kind":"office-3586","name":"劈裂水平向内","english":"SplitHorizontalIn","tag":"p:split","attrs":{"dir":"in"}},
  {"kind":"office-3587","name":"劈裂垂直向外","english":"SplitVerticalOut","tag":"p:split","attrs":{"orient":"vert"}},
  {"kind":"office-3588","name":"劈裂垂直向内","english":"SplitVerticalIn","tag":"p:split","attrs":{"orient":"vert","dir":"in"}},
  {"kind":"office-3845","name":"圆形向外","english":"CircleOut","tag":"p:circle","attrs":{}},
  {"kind":"office-3846","name":"菱形向外","english":"DiamondOut","tag":"p:diamond","attrs":{}},
  {"kind":"office-3847","name":"梳理水平","english":"CombHorizontal","tag":"p:comb","attrs":{}},
  {"kind":"office-3848","name":"梳理垂直","english":"CombVertical","tag":"p:comb","attrs":{"dir":"vert"}},
  {"kind":"office-3849","name":"淡化平滑","english":"FadeSmoothly","tag":"p:fade","attrs":{}},
  {"kind":"office-3850","name":"新闻快报","english":"Newsflash","tag":"p:newsflash","attrs":{}},
  {"kind":"office-3851","name":"十字形向外","english":"PlusOut","tag":"p:plus","attrs":{}},
  {"kind":"office-3852","name":"推入下","english":"PushDown","tag":"p:push","attrs":{"dir":"d"}},
  {"kind":"office-3853","name":"推入左","english":"PushLeft","tag":"p:push","attrs":{}},
  {"kind":"office-3854","name":"推入右","english":"PushRight","tag":"p:push","attrs":{"dir":"r"}},
  {"kind":"office-3855","name":"推入上","english":"PushUp","tag":"p:push","attrs":{"dir":"u"}},
  {"kind":"office-3856","name":"楔入","english":"Wedge","tag":"p:wedge","attrs":{}},
  {"kind":"office-3857","name":"轮子1辐条","english":"Wheel1Spoke","tag":"p:wheel","attrs":{"spokes":"1"}},
  {"kind":"office-3858","name":"轮子2辐条","english":"Wheel2Spokes","tag":"p:wheel","attrs":{"spokes":"2"}},
  {"kind":"office-3859","name":"轮子3辐条","english":"Wheel3Spokes","tag":"p:wheel","attrs":{"spokes":"3"}},
  {"kind":"office-3860","name":"轮子4辐条","english":"Wheel4Spokes","tag":"p:wheel","attrs":{}},
  {"kind":"office-3861","name":"轮子8辐条","english":"Wheel8Spokes","tag":"p:wheel","attrs":{"spokes":"8"}},
  {"kind":"office-3862","name":"轮子反向1辐条","english":"WheelReverse1Spoke","tag":"p14:wheelReverse","attrs":{"spokes":"1"}},
  {"kind":"office-3863","name":"涡流左","english":"VortexLeft","tag":"p14:vortex","attrs":{}},
  {"kind":"office-3864","name":"涡流上","english":"VortexUp","tag":"p14:vortex","attrs":{"dir":"u"}},
  {"kind":"office-3865","name":"涡流右","english":"VortexRight","tag":"p14:vortex","attrs":{"dir":"r"}},
  {"kind":"office-3866","name":"涡流下","english":"VortexDown","tag":"p14:vortex","attrs":{"dir":"d"}},
  {"kind":"office-3867","name":"涟漪中心","english":"RippleCenter","tag":"p14:ripple","attrs":{}},
  {"kind":"office-3868","name":"涟漪右上","english":"RippleRightUp","tag":"p14:ripple","attrs":{"dir":"ru"}},
  {"kind":"office-3869","name":"涟漪左上","english":"RippleLeftUp","tag":"p14:ripple","attrs":{"dir":"lu"}},
  {"kind":"office-3870","name":"涟漪左下","english":"RippleLeftDown","tag":"p14:ripple","attrs":{"dir":"ld"}},
  {"kind":"office-3871","name":"涟漪右下","english":"RippleRightDown","tag":"p14:ripple","attrs":{"dir":"rd"}},
  {"kind":"office-3872","name":"闪耀菱形左","english":"GlitterDiamondLeft","tag":"p14:glitter","attrs":{"dir":"r"}},
  {"kind":"office-3873","name":"闪耀菱形上","english":"GlitterDiamondUp","tag":"p14:glitter","attrs":{"dir":"d"}},
  {"kind":"office-3874","name":"闪耀菱形右","english":"GlitterDiamondRight","tag":"p14:glitter","attrs":{}},
  {"kind":"office-3875","name":"闪耀菱形下","english":"GlitterDiamondDown","tag":"p14:glitter","attrs":{"dir":"u"}},
  {"kind":"office-3876","name":"闪耀六边形左","english":"GlitterHexagonLeft","tag":"p14:glitter","attrs":{"dir":"r","pattern":"hexagon"}},
  {"kind":"office-3877","name":"闪耀六边形上","english":"GlitterHexagonUp","tag":"p14:glitter","attrs":{"dir":"d","pattern":"hexagon"}},
  {"kind":"office-3878","name":"闪耀六边形右","english":"GlitterHexagonRight","tag":"p14:glitter","attrs":{"pattern":"hexagon"}},
  {"kind":"office-3879","name":"闪耀六边形下","english":"GlitterHexagonDown","tag":"p14:glitter","attrs":{"dir":"u","pattern":"hexagon"}},
  {"kind":"office-3880","name":"画廊左","english":"GalleryLeft","tag":"p14:gallery","attrs":{"dir":"l"}},
  {"kind":"office-3881","name":"画廊右","english":"GalleryRight","tag":"p14:gallery","attrs":{"dir":"r"}},
  {"kind":"office-3882","name":"传送带左","english":"ConveyorLeft","tag":"p14:conveyor","attrs":{"dir":"l"}},
  {"kind":"office-3883","name":"传送带右","english":"ConveyorRight","tag":"p14:conveyor","attrs":{"dir":"r"}},
  {"kind":"office-3884","name":"门垂直","english":"DoorsVertical","tag":"p14:doors","attrs":{"dir":"vert"}},
  {"kind":"office-3885","name":"门水平","english":"DoorsHorizontal","tag":"p14:doors","attrs":{}},
  {"kind":"office-3886","name":"窗垂直","english":"WindowVertical","tag":"p14:window","attrs":{"dir":"vert"}},
  {"kind":"office-3887","name":"窗水平","english":"WindowHorizontal","tag":"p14:window","attrs":{}},
  {"kind":"office-3888","name":"扭曲向内","english":"WarpIn","tag":"p14:warp","attrs":{"dir":"in"}},
  {"kind":"office-3889","name":"扭曲向外","english":"WarpOut","tag":"p14:warp","attrs":{}},
  {"kind":"office-3890","name":"飞经过向内","english":"FlyThroughIn","tag":"p14:flythrough","attrs":{}},
  {"kind":"office-3891","name":"飞经过向外","english":"FlyThroughOut","tag":"p14:flythrough","attrs":{"dir":"out"}},
  {"kind":"office-3892","name":"飞经过向内弹跳","english":"FlyThroughInBounce","tag":"p14:flythrough","attrs":{"hasBounce":"1"}},
  {"kind":"office-3893","name":"飞经过向外弹跳","english":"FlyThroughOutBounce","tag":"p14:flythrough","attrs":{"dir":"out","hasBounce":"1"}},
  {"kind":"office-3894","name":"揭示平滑左","english":"RevealSmoothLeft","tag":"p14:reveal","attrs":{}},
  {"kind":"office-3895","name":"揭示平滑右","english":"RevealSmoothRight","tag":"p14:reveal","attrs":{"dir":"r"}},
  {"kind":"office-3896","name":"揭示黑场左","english":"RevealBlackLeft","tag":"p14:reveal","attrs":{"thruBlk":"1"}},
  {"kind":"office-3897","name":"揭示黑场右","english":"RevealBlackRight","tag":"p14:reveal","attrs":{"thruBlk":"1","dir":"r"}},
  {"kind":"office-3898","name":"蜂巢","english":"Honeycomb","tag":"p14:honeycomb","attrs":{}},
  {"kind":"office-3899","name":"摩天轮子左","english":"FerrisWheelLeft","tag":"p14:ferris","attrs":{"dir":"l"}},
  {"kind":"office-3900","name":"摩天轮子右","english":"FerrisWheelRight","tag":"p14:ferris","attrs":{"dir":"r"}},
  {"kind":"office-3901","name":"切入左","english":"SwitchLeft","tag":"p14:switch","attrs":{"dir":"l"}},
  {"kind":"office-3903","name":"切入右","english":"SwitchRight","tag":"p14:switch","attrs":{"dir":"r"}},
  {"kind":"office-3905","name":"翻转左","english":"FlipLeft","tag":"p14:flip","attrs":{"dir":"l"}},
  {"kind":"office-3907","name":"翻转右","english":"FlipRight","tag":"p14:flip","attrs":{"dir":"r"}},
  {"kind":"office-3909","name":"闪光","english":"Flashbulb","tag":"p14:flash","attrs":{}},
  {"kind":"office-3910","name":"粉碎条纹向内","english":"ShredStripsIn","tag":"p14:shred","attrs":{}},
  {"kind":"office-3911","name":"粉碎条纹向外","english":"ShredStripsOut","tag":"p14:shred","attrs":{"dir":"out"}},
  {"kind":"office-3912","name":"粉碎矩形向内","english":"ShredRectangleIn","tag":"p14:shred","attrs":{"pattern":"rectangle"}},
  {"kind":"office-3913","name":"粉碎矩形向外","english":"ShredRectangleOut","tag":"p14:shred","attrs":{"pattern":"rectangle","dir":"out"}},
  {"kind":"office-3914","name":"立方体左","english":"CubeLeft","tag":"p14:prism","attrs":{}},
  {"kind":"office-3915","name":"立方体上","english":"CubeUp","tag":"p14:prism","attrs":{"dir":"u"}},
  {"kind":"office-3916","name":"立方体右","english":"CubeRight","tag":"p14:prism","attrs":{"dir":"r"}},
  {"kind":"office-3917","name":"立方体下","english":"CubeDown","tag":"p14:prism","attrs":{"dir":"d"}},
  {"kind":"office-3918","name":"旋转左","english":"RotateLeft","tag":"p14:prism","attrs":{"isContent":"1"}},
  {"kind":"office-3919","name":"旋转上","english":"RotateUp","tag":"p14:prism","attrs":{"dir":"u","isContent":"1"}},
  {"kind":"office-3920","name":"旋转右","english":"RotateRight","tag":"p14:prism","attrs":{"dir":"r","isContent":"1"}},
  {"kind":"office-3921","name":"旋转下","english":"RotateDown","tag":"p14:prism","attrs":{"dir":"d","isContent":"1"}},
  {"kind":"office-3922","name":"盒状左","english":"BoxLeft","tag":"p14:prism","attrs":{"isInverted":"1"}},
  {"kind":"office-3923","name":"盒状上","english":"BoxUp","tag":"p14:prism","attrs":{"dir":"u","isInverted":"1"}},
  {"kind":"office-3924","name":"盒状右","english":"BoxRight","tag":"p14:prism","attrs":{"dir":"r","isInverted":"1"}},
  {"kind":"office-3925","name":"盒状下","english":"BoxDown","tag":"p14:prism","attrs":{"dir":"d","isInverted":"1"}},
  {"kind":"office-3926","name":"轨道左","english":"OrbitLeft","tag":"p14:prism","attrs":{"isContent":"1","isInverted":"1"}},
  {"kind":"office-3927","name":"轨道上","english":"OrbitUp","tag":"p14:prism","attrs":{"dir":"u","isContent":"1","isInverted":"1"}},
  {"kind":"office-3928","name":"轨道右","english":"OrbitRight","tag":"p14:prism","attrs":{"dir":"r","isContent":"1","isInverted":"1"}},
  {"kind":"office-3929","name":"轨道下","english":"OrbitDown","tag":"p14:prism","attrs":{"dir":"d","isContent":"1","isInverted":"1"}},
  {"kind":"office-3930","name":"平移左","english":"PanLeft","tag":"p14:pan","attrs":{}},
  {"kind":"office-3931","name":"平移上","english":"PanUp","tag":"p14:pan","attrs":{"dir":"u"}},
  {"kind":"office-3932","name":"平移右","english":"PanRight","tag":"p14:pan","attrs":{"dir":"r"}},
  {"kind":"office-3933","name":"平移下","english":"PanDown","tag":"p14:pan","attrs":{"dir":"d"}},
  {"kind":"office-3934","name":"倒下左","english":"FallOverLeft","tag":"p15:prstTrans","attrs":{"prst":"fallOver"}},
  {"kind":"office-3935","name":"倒下右","english":"FallOverRight","tag":"p15:prstTrans","attrs":{"prst":"fallOver","invX":"1"}},
  {"kind":"office-3936","name":"垂落左","english":"DrapeLeft","tag":"p15:prstTrans","attrs":{"prst":"drape"}},
  {"kind":"office-3937","name":"垂落右","english":"DrapeRight","tag":"p15:prstTrans","attrs":{"prst":"drape","invX":"1"}},
  {"kind":"office-3938","name":"幕布","english":"Curtains","tag":"p15:prstTrans","attrs":{"prst":"curtains"}},
  {"kind":"office-3939","name":"风左","english":"WindLeft","tag":"p15:prstTrans","attrs":{"prst":"wind","invX":"1"}},
  {"kind":"office-3940","name":"风右","english":"WindRight","tag":"p15:prstTrans","attrs":{"prst":"wind"}},
  {"kind":"office-3941","name":"魔术","english":"Prestige","tag":"p15:prstTrans","attrs":{"prst":"prestige"}},
  {"kind":"office-3942","name":"破裂","english":"Fracture","tag":"p15:prstTrans","attrs":{"prst":"fracture"}},
  {"kind":"office-3943","name":"压碎","english":"Crush","tag":"p15:prstTrans","attrs":{"prst":"crush"}},
  {"kind":"office-3944","name":"剥开左","english":"PeelOffLeft","tag":"p15:prstTrans","attrs":{"prst":"peelOff"}},
  {"kind":"office-3945","name":"剥开右","english":"PeelOffRight","tag":"p15:prstTrans","attrs":{"prst":"peelOff","invX":"1"}},
  {"kind":"office-3946","name":"页卷单页左","english":"PageCurlSingleLeft","tag":"p15:prstTrans","attrs":{"prst":"pageCurlSingle"}},
  {"kind":"office-3947","name":"页卷单页右","english":"PageCurlSingleRight","tag":"p15:prstTrans","attrs":{"prst":"pageCurlSingle","invX":"1"}},
  {"kind":"office-3948","name":"页卷双页左","english":"PageCurlDoubleLeft","tag":"p15:prstTrans","attrs":{"prst":"pageCurlDouble"}},
  {"kind":"office-3949","name":"页卷双页右","english":"PageCurlDoubleRight","tag":"p15:prstTrans","attrs":{"prst":"pageCurlDouble","invX":"1"}},
  {"kind":"office-3950","name":"纸飞机左","english":"AirplaneLeft","tag":"p15:prstTrans","attrs":{"prst":"airplane","invX":"1"}},
  {"kind":"office-3951","name":"纸飞机右","english":"AirplaneRight","tag":"p15:prstTrans","attrs":{"prst":"airplane"}},
  {"kind":"office-3952","name":"折纸左","english":"OrigamiLeft","tag":"p15:prstTrans","attrs":{"prst":"origami","invX":"1"}},
  {"kind":"office-3953","name":"折纸右","english":"OrigamiRight","tag":"p15:prstTrans","attrs":{"prst":"origami"}},
  {"kind":"morph","name":"平滑 · 对象","english":"byObject","tag":"p159:morph","attrs":{"option":"byObject"}},
  {"kind":"morph-word","name":"平滑 · 字词","english":"byWord","tag":"p159:morph","attrs":{"option":"byWord"}},
  {"kind":"morph-char","name":"平滑 · 字符","english":"byChar","tag":"p159:morph","attrs":{"option":"byChar"}}
];
export const transitionByKind = new Map(transitions.map(t=>[t.kind,t]));
export function transitionSpec(node) {
  if (!node) return;
  const tag=node.name.split(':').at(-1);
  const keys=Object.keys(node.attrs).filter(k=>!k.startsWith('xmlns'));
  return transitions.find(t=>t.tag.split(':')[1]===tag && Object.keys(t.attrs).length===keys.length &&
    keys.every(k=>t.attrs[k]===node.attrs[k]));
}
export function transitionName(tr) {
  return transitionByKind.get(tr?.kind)?.name || ({cut:'直接切换',fade:'淡化',flash:'闪光',wipe:'擦除',cover:'覆盖',pull:'揭开',push:'推入'}[tr?.kind] || '无');
}

const moved = (a, b) => a && b && a.type === b.type &&
  ['x', 'y', 'w', 'h', 'rot'].some(k => (a[k] ?? 0) !== (b[k] ?? 0));

// PowerPoint stores Morph on the destination, including hyperlink jumps.
// A set of moving tabs needs a transition on its first state too. Require
// paired, moving controls in BOTH directions so menus and ordinary Back
// links don't acquire Morph. Preserve authored cuts and directional effects.
export function linkedMorphSlides(slides) {
  const states = new Map(slides.map(slide => [slide.id, {
    slide,
    controls: new Map(slide.elements.filter(e => e.morph && e.link).map(e => [e.morph, e])),
  }]));
  const hasTab = (from, to) => {
    for (const [key, e] of from.controls) {
      const selected = to.controls.get(key);
      if (e.link.slide === to.slide.id && selected?.link.slide === to.slide.id && moved(e, selected)) return true;
    }
    return false;
  };
  return slides.map(slide => {
    if (slide.transition && slide.transition.kind !== 'fade') return slide;
    const from = states.get(slide.id);
    const targets = new Set([...from.controls.values()].map(e => e.link.slide));
    for (const id of targets) {
      const to = states.get(id);
      if (to?.slide.transition?.kind === 'morph' && hasTab(from, to) && hasTab(to, from)) {
        return { ...slide, transition: { ...slide.transition, kind: 'morph', duration: to.slide.transition.duration } };
      }
    }
    return slide;
  });
}

// Fixed buttons can also drive a moving marker. When returning to that
// state the automatic entrances must not cover the marker or its picture.
export function isLinkedMorph(from, to) {
  if (from?.transition?.kind !== 'morph' || to?.transition?.kind !== 'morph' ||
      !from.elements.some(e => e.link?.slide === to.id) || !to.elements.some(e => e.link?.slide === from.id)) return false;
  const prior = new Map(from.elements.filter(e => e.morph).map(e => [e.morph, e]));
  return to.elements.some(e => e.morph && moved(prior.get(e.morph), e));
}

// orbit-<ring>-<slot> names an anchor. A suffix such as "-label" follows
// its anchor without spinning the text. Only accept a complete circular
// layout rotating as one unit. Partial or inconsistent sets stay linear.
export function orbitOffsets(prior, elements) {
  const rings = new Map(), paths = new Map();
  const center = e => ({ x: e.x + e.w / 2, y: e.y + e.h / 2 });
  for (const e of elements) {
    const hit = /^(orbit-[^-]+)-([^-]+)$/.exec(e.morph || '');
    const from = hit && prior.get(e.morph);
    if (!from) continue;
    if (!rings.has(hit[1])) rings.set(hit[1], []);
    rings.get(hit[1]).push({ key: e.morph, a: center(from), b: center(e) });
  }
  for (const points of rings.values()) {
    if (points.length < 3) continue;
    const cx = points.reduce((s,p) => s+p.a.x, 0) / points.length;
    const cy = points.reduce((s,p) => s+p.a.y, 0) / points.length;
    const angle = p => Math.atan2(p.y-cy, p.x-cx);
    const {a, b} = points[0], radius = Math.hypot(a.x-cx, a.y-cy);
    const radians = angle(b)-angle(a);
    const turn = Math.atan2(Math.sin(radians), Math.cos(radians));
    if (radius < 1 || Math.abs(turn) < .001) continue;
    const xy = (p,t) => {
      const theta = angle(p.a) + turn*t;
      return [cx + radius * Math.cos(theta), cy + radius * Math.sin(theta)];
    };
    if (!points.every(p => {
      const [x,y] = xy(p,1);
      return Math.abs(Math.hypot(p.a.x-cx,p.a.y-cy)-radius) < 1 && Math.hypot(x-p.b.x,y-p.b.y) < 1;
    })) continue;
    const segments = Math.ceil(Math.abs(turn)*16);
    for (const p of points) {
      const offsets = [];
      for (let i = 1; i < segments; i++) {
        const t = i/segments, [x,y] = xy(p,t);
        offsets.push({ offset:t, dx:x-p.a.x-(p.b.x-p.a.x)*t, dy:y-p.a.y-(p.b.y-p.a.y)*t });
      }
      paths.set(p.key, offsets);
    }
  }
  return paths;
}
