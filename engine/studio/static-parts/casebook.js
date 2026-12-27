// Live case pages. The same builders produce the preview, the agent batch and
// the objects inserted by the editor. Stock photographs already ship locally.
export function casebook(register,i){
 const navy='071C38',cream='FCF6E9',snow='F1F7FE',teal='083838',paper='F6F2E9',purple='21193D';
 const palette={
  [navy]:['F3FAFF','65E5F4','BCD7E9'],[teal]:['EFFBF0','CEF092','B1DCC5'],[purple]:['FAF4FF','FFBE7B','D7D2F7'],
  [cream]:['3C271E','9D461F','705443'],[snow]:['112F52','145CB4','35587C'],[paper]:['123E3A','136257','456460']};
 const C=(bg,opts)=>({bg,ink:palette[bg][0],accent:palette[bg][1],muted:palette[bg][2],serif:bg===cream||bg===paper,...opts});
 const heading=(bg,title,line,x=60,y=36,w=760)=>i('case-title',x,y,w,title,C(bg,{line}));
 const note=(bg,x,y,w,title,line,value)=>i('case-item',x,y,w,title,C(bg,{line,value}));
 const lab=(bg,x,y,w,t)=>i('case-label',x,y,w,t,C(bg));
 const image=(photo,x,y,w,h,options={})=>i('case-photo',x,y,w,null,{photo,h:410*h/w,frame:false,...options});
 const card=(bg,x,y,w,photo,title,line)=>i('case-feature',x,y,w,title,C(bg,{photo,line,bg:bg===navy?'0B3155':bg===teal?'115349':bg===purple?'30274A':'FFFFFF'}));
 const orb=(bg,x,y,w,photo,value)=>i('case-orbit',x,y,w,null,C(bg,{photo,value}));
 const foot=(bg,t,y=624)=>i('case-close',70,y,1140,t,C(bg));
 const num=(bg,x,y,w,value,unit)=>i('triad',x,y,w,null,C(bg,{value,unit}));
 const arc=(bg,x,y,w,value,title)=>i('case-share',x,y,w,title,C(bg,{value,alt:bg===cream?'E9A951':bg===teal?'55B8AA':'4AA6EE'}));
 const film=(x,y,w,photos,rot=0)=>i('case-film',x,y,w,null,{photos,rot,bg:'211817',accent:'F9E4BB'});
 const chart=(bg,x,y,w,values,labels)=>i('case-pillar',x,y,w,null,C(bg,{values,labels}));
 const tel=(x,y,w,photo)=>i('case-device',x,y,w,null,{photo});
 const panel=(bg,x,y,w)=>i('case-box',x,y,w,null,C(bg,{accent:bg===navy?'4199C6':bg===cream?'C08A4C':bg===paper?'378376':'87AAC6'}));
 const title=(bg,x,y,w,t)=>i('notch',x,y,w,t,C(bg));
 const set=(key,name,src,bg,usage,els)=>register(key,name,src,bg,usage,els,[snow,cream,paper].includes(bg));
 const woods=['092966','13e782','2c62c3','62d6e9','0eeee9','26461d'];
 const night=['2f16fb','9ccc4c','96859f','88bf99','4926a1','668aff'];
 const bloom=['5392d0','c255f3','eef2a1','3f666d','13e782'];
 const sea=['58e880','2c5d27','75d660','7dc3e8','ff9eb7'];
 const print=['1d1262','89c6b8','9a7344','5fbc68','0748c5'];
 const series=(items,fn)=>items.flatMap((it,j)=>fn(it,j));
 const no=k=>String(k+1).padStart(2,'0');
 const point=(x,y,t)=>i('node',x,y,269,t,{ink:'422B19',accent:'A34820'});
 const helpers={set,i,navy,teal,purple,cream,paper,snow,C,heading,note,lab,image,card,orb,foot,num,arc,film,chart,tel,panel,title,woods,night,bloom,sea,print,series,no,point};

 // Reconstruct the whole information relationship around the formerly isolated motif.
 set('ring','五枚开口弧串联一条路线','073.11',cream,'从原页的五个圆窗提取弧线、照片和编号的相扣关系。每个圆窗下直接解释这一站做什么，按相同节奏对齐。',[
  heading(cream,'山林漫行的五个停靠点','把路线分成五段，每一段只安排一种观察任务。'),
  num(cream,926,52,280,'05',' 站'),
  ...series(['林间晨光','树下微光','临水倒影','山脊长影','云端余晖'],(s,j)=>{
    const x=48+j*242;
    return [orb(cream,x,218,214,woods[j],no(j)),i('pinch',x-2,464,218,s,C(cream)),lab(cream,x+17,526,196,['找出日出方向','比较苔藓颜色','画下水面倒影','追踪影子方向','记下云层变化'][j])];
  }),
  foot(cream,'同一份观察手册，沿途收集五种光线。')
 ]);
 set('index-row','上栏读数与四幅时序照片','012.10',cream,'先用两行建立时间跨度与拍摄规则。四张照片下缘齐平，双圈落点紧跟下方的时间与景别，依次引导读者看完四个时段。',[
  heading(cream,'山谷的一天','从第一束晨光到星空，用四个固定点位记录光线变化。'),
  num(cream,924,42,280,'14',' 小时'),
  ...series(['06 时 · 林间','10 时 · 湖岸','17 时 · 山岭','20 时 · 星空'],(s,j)=>{
   const x=52+298*j;return [image(['092966','aa191f','e262e7','26461d'][j],x,212,278,245,{frame:true,frameWidth:3,accent:'D4AE70'}),point(x,475,s),lab(cream,x+10,542,245,['侧光穿过针叶林','倒影分开两岸','逆光勾出山脊','银河浮出山口'][j])];
  }),foot(cream,'每次改变取景之前，先留下一张相同焦段的对照照片。')
 ]);
 set('angles','成对尖角锁定三个采集阶段','078.19',snow,'每张图下方用一对尖角标出阶段，阶段之间只保留一支向右的递进箭。第二行将数量与采集动作对齐。',[
  heading(snow,'一份植物图鉴如何诞生','每种植物拍摄花朵和叶片，最后归入同一个编号。'),
  ...series(['选取花样','拍摄细节','整理图版'],(t,j)=>{
    const x=55+j*405;
    return [image(['eef2a1','c255f3','3f666d'][j],x,191,353,227,{clip:'round'}),i('pinch',x+26,440,302,t,C(snow)),i('type-pair',x+15,509,322,['份样本','张影像','组图版'][j],C(snow,{value:['28','56','28'][j]})),...(j<2?[i('chevrons',x+356,452,46)]:[])];
  }),foot(snow,'用同一编号串起实物、影像和最终图版。')
 ]);
 set('print','六幅展品压边索引','077.13',navy,'用不同对象占据等大的竖框。题签稍宽于画幅，向上叠住画面下缘。下方每列保留一行独立观察提示。',[
  heading(navy,'六种山色，一场光影展','沿太阳移动的方向挂画，从林间微光走向夜空。'),
  ...series(['晨曦','林隙','湖光','山岚','晚照','星野'],(s,j)=>{
   const x=50+199*j;return [image(woods[j],x,193,182,242,{clip:'arch'}),i('tag',x-3,409,188,s),lab(navy,x+6,484,183,['看光源','看远近','看倒影','看层次','看色温','看留白'][j])];
  }),i('shelf',49,552,1184),foot(navy,'同样的挂画尺寸，让每一次光线变化都有参照。',656)
 ]);
 set('seal-step','菱台编号与下方主图分层','045.07',cream,'上层三组菱台承托编号，标题与解释贴近台面。下层利用横向大图交代地点，形成从抽象步骤到实际场景的阅读顺序。',[
  heading(cream,'木版画中的水与山','以三幅作品为线索，沿着画面里的水路寻找远山。',50,19,685),
  ...series(['潮头的结构','树影的层次','渡桥的视线'],(t,j)=>{
   const x=46+403*j;return [i('diamond',x+73,211,227),i('pin',x+137,149,99,null,{value:no(j)}),i('pinch',x+64,291,251,t,C(cream)),image(print[j],x,368,378,226,{frame:true,frameWidth:2,accent:'C7A46E'})];
  }),foot(cream,'在小物件和远景之间，找到画家留下的视线路径。',617)
 ]);
 set('columns','竖栏定条件，横轴读变化','046.21',teal,'左侧把工序压成四个纵向切角栏。右侧用照片交代观察对象，三根同形柱共用零线，直接给出每季度的巡查次数。',[
  heading(teal,'海岸巡查如何排班','固定记录步骤，按季度安排出海与岸线走访。'),image('58e880',820,17,408,130,{clip:'slope'}),
  title(teal,61,173,527,'巡查的四个步骤'),title(teal,684,173,535,'各季度计划巡查次数'),
  ...series(['确认潮位','沿岸记录','样本编号','整理航迹'],(s,j)=>[i('upright',87+j*124,294,83,s)]),
  i('column',688,286,496,null,{values:[12,21,18]}),...['第一季','第二季','第三季'].map((s,j)=>lab(teal,712+166*j,555,189,s)),
  foot(teal,'第二季加密巡查，保留同一批观察点作对照。')
 ]);
 set('pairs','两地取景与双图对照','100.08',navy,'每条削角栏头对应两幅照片。组内用小间距并列远景和细部，组间用更大留白分出地点。下方短注说明拍摄差异。',[
  heading(navy,'海面和山谷怎样取景','对照两组风景，观察视线如何穿过画面。'),
  ...series(['海面 · 跟随航迹','林间 · 跟随光线'],(s,j)=>{
   const x=50+605*j;return [title(navy,x,186,567,s),image(j?'092966':'58e880',x,278,274,219),image(j?'62d6e9':'7dc3e8',x+289,278,275,219),lab(navy,x,521,491,j?'借山坡明暗区分前后':'让船迹与浪线引出方向')];
  }),foot(navy,'直线把视线引向远处，明暗变化把视线带进山谷。')
 ]);
 set('index','四站导览与箭簇进度','029.06',snow,'每站按圆标、说明、实景建立一列。仅在相邻节点之间使用半步咬合的箭簇。',[
  heading(snow,'东京夜行的四站路线','日落前出发，依次观察建筑、天际线、商业街和巷口的光。'),
  ...series(['远看高塔','俯瞰城市','走入街区','转入小巷'],(t,j)=>{
   const x=49+j*301;return [image(night[j],x,183,278,265,{clip:'round'}),i('index',x,465,236,t,{value:no(j)}),...(j<3?[i('chevrons',x+244,487,54)]:[])];
  }),foot(snow,'大场景看光线分布，小场景看灯光如何照亮路人。')
 ]);
 set('seal','六角编号与图像工位','007.15',navy,'上下错开的六边形把步骤编号压在实景图边缘。短签下方补一条操作要点，四个工位依序阅读。',[
  heading(navy,'一朵花的观察档案','用照片、形态笔记和采集位置建立一个观察单元。'),
  ...series(['看生境','辨枝叶','记花形','追花期'],(s,j)=>{
   const x=51+301*j;return [image(bloom[[4,3,1,0][j]],x,197,272,224,{clip:'round'}),i('hex',x+14,362,101,null,{value:no(j)}),i('tag',x+42,477,193,s)];
  }),foot(navy,'按地点归档，同一株植物跨季节保留相同编号。')
 ]);
 set('score','六扇读数窗与刻度','067.19',navy,'六个时间窗共用同一刻度、字号和对齐方向。上方实景确定场景，两个时段按行组织。',[
  image('9ccc4c',0,0,1280,231),i('line-title',58,75,519,'城市夜跑时间表'),
  ...series(['领取号码','寄存背包','热身集合','分组起跑','结束计时','末班接驳'],(t,j)=>{
   const x=72+389*(j%3),y=275+151*Math.floor(j/3);return [i('readout',x,y,349,t,{value:['16','17','18','19','21','22'][j]}),i('ticks',x+17,y+2,281)];
  }),foot(navy,'终点服务保留到末班接驳发车。')
 ]);
 set('chain','三舱工序与渐隐箭头','063.02',navy,'图文入口、双路加工、结果清单共用切角外框。浅白箭头只连接有先后的步骤，右侧仅列结果。',[
  i('line-title',51,27,485,'声音档案馆'),i('step',598,79,268),i('sheets',1035,3,187),
  ...series(['现场采集','双轨处理','交付清单'],(s,j)=>[i('frame',36+j*415,171,381),i('plate',98+j*415,143,256,s)]),
  ...series(['城市环境','自然环境','监听复核'],(s,j)=>[image(['2f16fb','75d660','071125'][j],76,232+j*75,102,57),i('tray',185,245+j*75,189,s)]),
  ...series(['素材整理','录音筛选','噪声标记','音轨匹配','分组编号','备份校验'],(s,j)=>[i('tray',478+161*(j%2),241+78*Math.floor(j/2),145,s),...(j<4?[i('arrow',532+161*(j%2),277+78*Math.floor(j/2),40)]:[])]),
  ...['地点索引','音轨清单','时段对照','存档副本','试听目录'].map((s,j)=>i('tray',933,213+j*51,242,s)),foot(navy,'按地点与时间索引原始音轨，每个版本都能追溯。')
 ]);
 set('gather','八方汇入一张主图','120.20',navy,'左右任务分列，每行箭带朝向对应主体。让入口和中央结论处于不同层级。',[
  heading(navy,'开演前的八项检查','以舞台监听为中心，左右两组同时确认各自的任务。'),
  image('071125',420,192,438,362,{clip:'round'}),i('plate',494,525,291,'监听验收'),
  ...['线路通断','耳罩密封','左右声道','信号电平','备用耳机','接头状态','存储容量','回放检查'].map((s,j)=>i('route',j<4?46:892,170+106*(j%4),341,s,{reverse:j>3})),foot(navy,'左右两组分别签收，再进行一次完整试听。')
 ]);
 set('file','交叠纸页与样本说明','063.02',navy,'用一张深色宽图建立地点，右边文件交叠后跨过半透明衬板，左边说明从现场连接到归档。',[
  image('13e782',0,0,1280,720,{opacity:.43}),i('line-title',53,40,556,'林下观察台账'),
  i('step',505,199,238),i('plate',71,233,321,'归档方法'),i('tray',75,358,418,'标注位置与拍摄方向'),
  i('arrow',231,451,71),i('tray',75,525,418,'按样地编号装订'),i('sheets',608,175,610),
  foot(navy,'每张现场照片都要能在记录单里找到对应的样地。')
 ]);
 set('verify','窄光台托起实景与勾选项','053.04',navy,'用台面统一三幅照片的底边，勾选项按交错位置分组。白字说明状态，黄字保留关键动作。',[
  heading(navy,'抵达营地后的检查','在日落之前核对取景方向与返程路线。'),
  ...series(['092966','0eeee9','26461d'],(s,j)=>[image(s,97+j*368,172,343,212,{clip:'round'})]),
  i('shelf',58,367,1163),i('check',114,480,465,'坐标记录'),i('check',77,579,451,'气象复查'),i('check',725,531,485,'返程确认')
 ]);
 return helpers;
}
