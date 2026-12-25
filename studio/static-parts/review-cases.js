import {more} from './more-cases.js';
// These cases encode a relationship across elements on a reference page.
// Demo wording and values are authored independently of the reference.
export function reviewCases(h){
 const {set,i,navy,teal,purple,cream,paper,snow,C,heading,note,lab,image,card,orb,foot,num,arc,film,chart,tel,panel,title,woods,night,bloom,sea,print,series,no,point}=h;
 const copy=(bg,x,y,w,height,text,size=23,align='left',bold=false,color)=>i('case-copy',x,y,w,text,C(bg,{height:height*480/w,size:size*480/w,align,bold,...(color?{ink:color}:{})}));
 const field=(x,y,w,height,color,end,alpha=1,more)=>i('case-field',x,y,w,null,{height:height*600/w,accent:color,end,alpha,...more});
 const post=(x,y,w,photo,title,rot=0)=>i('postcard',x,y,w,title,{photo,rot});
 const label=(bg,x,y,w,t)=>i('pinch',x,y,w,t,C(bg));
 const wide=(bg,src)=>[image(src,0,0,1280,720),field(0,0,1280,720,bg,bg,1,{from:.93,to:.08})];
 const phone=(bg,x,y,w,k)=>i('case-device',x,y,w,null,C(bg,{photo:k}));
 const dot=(bg,x,y,w,k)=>i('hub',x,y,w,null,C(bg,{photo:k}));
 const tic=(bg,x,y,w,title,value)=>i('waypoint',x,y,w,title,C(bg,{value}));
 const plate=(bg,x,y,w,t)=>i('plate',x,y,w,t,C(bg));
 const band=(bg,x,y,w,k,v,t)=>i('band-photo',x,y,w,t,C(bg,{photo:k,value:v}));
 const box=(bg,x,y,w,t,v,line)=>i('flag-stat',x,y,w,t,C(bg,{value:v,line}));
 const shelf=(x,y,w)=>i('shelf',x,y,w);
 const screen=(x,y,w,k)=>i('cut-screen',x,y,w,null,{photo:k});
 const slip=(x,y,w,k,f)=>i('photo-slip',x,y,w,null,{photo:k,second:f});
 const flag=(bg,x,y,w,t)=>i('tag',x,y,w,t,C(bg));
 const record=(bg,x,y,w,t)=>i('timeline',x,y,w,null,C(bg,{labels:t}));
 const funnel=(bg,x,y,w,t)=>i('funnel-levels',x,y,w,null,C(bg,{labels:t}));
 const twin=(bg,x,y,w,t)=>i('overlap',x,y,w,null,C(bg,{labels:t}));
 const four=(bg,arr,keys)=>series(arr,(s,j)=>[band(bg,64+294*j,189,230,keys[j],no(j),s)]);
 const textBlock=(bg,x,y,w,title,desc)=>[copy(bg,x,y,w,60,title,34,'left',true),copy(bg,x,y+72,w,96,desc,22)];
 const grid=(keys,x,y,cols,w,height,gap=10)=>series(keys,(key,j)=>[image(key,x+j%cols*(w+gap),y+Math.floor(j/cols)*(height+gap),w,height)]);
 const plan=(k,name,src,bg,rule,els)=>set(k,name,src,bg,rule,els);
 more({...h,plan,copy,field,post,label,wide,phone,dot,tic,plate,band,box,shelf,screen,slip,record,funnel,twin,grid,four});
 plan('film','胶片牵引的沿途纪事','017.02',purple,'一条双排齿孔胶片贯穿照片，多处停靠点对应上方的时间刻度。照片按先后顺序连续裁切，省去逐幅边框。',[
  heading(purple,'从花苞到盛放','一周一次回到园圃，沿固定路线拍摄。'),
  record(purple,82,163,1112,['早春 · 选点','初夏 · 追光','盛夏 · 特写','秋末 · 整理']),
  film(63,364,1150,bloom,-3),foot(purple,'一条连续的底片，让时间顺序比花的种类更容易辨认。',638)
 ]);
 plan('rising','沿斜坡递升的实景年表','022.12',paper,'照片沿斜向路径逐步抬高，日期与说明各自靠近所属照片，留出右上方的终点。',[
  heading(paper,'从湖畔到雪线','沿海拔变化记录植物带和光照。'),
  ...series(['湖岸','针叶林','岩坡','云海','雪线'],(s,j)=>{
   const x=49+j*241,y=366-j*52;
   return [image(['aa191f','13e782','62d6e9','e262e7','0eeee9'][j],x,y,215,153,{clip:'round'}),i('node',x+3,y+162,209,no(j)+'  '+s,C(paper))];
  }),foot(paper,'顺着坡面看，林木逐渐稀疏，最后只剩裸岩和积雪。')
 ]);
 plan('fold','左右跨页的画册陈列','014.05',cream,'用书脊和页影把两张照片接成一本打开的画册，右侧窄栏按顺序解释两页之间的关系。',[
  heading(cream,'一条河流的两种画法','先看近岸的树，再找远处的人。'),
  i('spread',39,192,742,null,{photos:[print[1],print[2]],labels:['近岸 · 细枝','远岸 · 桥梁']}),
  note(cream,815,216,415,'框住视线','借树枝形成天然取景框。','01'),
  note(cream,815,338,415,'带入人物','沿着桥上的人流走向远山。','02'),
  note(cream,815,460,415,'对读留白','两幅画都让河面延伸出去。','03'),
  foot(cream,'把两幅作品摆在同一水平线上，读出它们的空间差异。')
 ]);
 plan('slope','三道斜切实景并排','074.06',teal,'三张照片使用平行的斜裁口，卡片间距压缩，底下以同一基线标明各自的观察范围。',[
  heading(teal,'同一片森林，三个观察尺度','由远及近，决定记录什么。'),
  ...series(['整片林地','林下环境','一株幼苗'],(t,j)=>{
   const x=25+j*388;
   return [image(['62d6e9','13e782','3f666d'][j],x,175,447,310,{clip:'slope'}),label(teal,x+73,503,278,t),copy(teal,x+76,567,316,58,['沿山脊标记林地边界','查看阳光能否穿过树冠','观察新叶伸展的方向'][j],19)];
  })
 ]);
 plan('pin-route','定位针标出横向路线','033.02',navy,'四个针尖落在同一条水平线上。位置提示和编号放在线上，地点落在线下，与背景城市天际线错开。',[
  image('9ccc4c',0,0,1280,720),field(0,0,1280,720,navy,navy,1,{direction:90,from:.91,to:.42}),
  heading(navy,'沿着灯光走到夜市','夜间步行路书　 /　四处停留点'),
  ...series(['河边出发','登上天台','穿过商街','抵达巷口'],(s,j)=>[tic(navy,55+292*j,265,293,s,no(j))]),
  foot(navy,'四处停留点共用一条路线，返程在巷口集合。')
 ]);
 plan('film-rise','斜向胶片与错层照片','074.04',teal,'把连续照片带倾斜，说明分散在两侧空白区。照片保持统一角度，每个画面都有明确先后。',[
  heading(teal,'五次快门，一次登顶','从树梢的第一道光开始。'),
  num(teal,928,58,278,'05',' 个片段'),film(50,215,1175,woods.slice(0,5),-7),
  i('node',98,523,355,'从近处的叶片起步',C(teal)),i('node',790,490,357,'在山顶拉开远景',C(teal)),
  foot(teal,'前两幅留前景，后三幅逐步拉开拍摄距离。')
 ]);
 plan('screens','一大两小的跨屏预览','003.11',snow,'让主屏居中，两个小屏压住左右下角。屏幕共享一张主视觉，用不同宽高展示裁切结果。',[
  heading(snow,'海报在三种屏幕上的样子','同一张夜景主图，三个显示比例。'),
  screen(236,166,812,'2f16fb'),phone(snow,193,279,165,'42a583'),phone(snow,925,330,141,'2f16fb'),
  lab(snow,60,188,217,'竖屏海报'),lab(snow,1004,205,210,'手机封面')
 ]);
 plan('tilted','偏转纸卡与平行释文','003.07',cream,'大纸卡略微偏转，旁边两层解释保持水平。两者之间用小编号建立阅读顺序。',[
  image('0748c5',0,0,470,720,{opacity:.45}),post(117,107,388,'5fbc68','林间的路标',-8),
  heading(cream,'看一幅画的两步','从主画面转到细节。',610,118,559),
  note(cream,615,280,554,'先找路径','路面从画幅下方伸向林中。','01'),
  note(cream,615,441,554,'再找节奏','树干的疏密划分出不同景深。','02')
 ]);
 plan('watch','大型读数与两幅证据图','019.02',teal,'先让一项数字成为整页焦点，旁边两张窄图逐级解释数值对应的区域。',[
  ...wide(teal,'092966'),heading(teal,'森林夜间观测计划','同一处观察点，分开记录昼夜变化。'),
  num(teal,70,200,563,'24',' 个样点'),copy(teal,76,420,466,115,'每个样点保留白天和夜里的两个视角，合成同一组记录。',26),
  post(664,196,235,'13e782','白天 · 树下',-4),post(907,246,237,'26461d','夜里 · 林缘',5)
 ]);
 plan('forked','双列说明与中心交集','076.21',navy,'左列与右列分别解释两项工作，交叠圆只写共同环节，避免中心和两翼重复。',[
  heading(navy,'声音归档的两条线','录音与图像分别采集，统一按点位交接。'),
  card(navy,52,201,290,'071125','现场声音','先录一段环境声，再补几秒近景。'),
  twin(navy,362,234,550,['声音','点位','照片']),
  card(navy,936,201,290,'13e782','现场影像','保存全景和局部，让声音有位置可查。'),
  foot(navy,'同一地点的照片与录音始终使用同一个编号。')
 ]);
 plan('double-ring','双环同尺度并排对照','072.25',snow,'圆环同心线、同直径、同单位，只改变环长。在外侧补一张缩略图，交代各自代表的环境。',[
  heading(snow,'两条步道的林荫覆盖','示例测算按步行距离统计。'),
  ...series(['湖畔线','林下线'],(s,j)=>{
   const x=58+j*596;return [arc(snow,x,243,311,j?76:42,s),image(j?'13e782':'aa191f',x+326,270,210,211,{clip:'circle'})];
  }),foot(snow,'午后的短线安排在林下，把湖畔一段留到日落前后。')
 ]);
 plan('case-fold','透视双列与重点文件','053.09',navy,'一侧的大纸页用于交代资料，另一侧用两张照片建立文件与现场之间的连接。',[
  heading(navy,'岸线样点怎样留档','一份点位记录对应两幅图像。'),
  i('sheets',66,185,548),...series(['远景定位','近景观察'],(s,j)=>[
   image(j?'75d660':'2c5d27',641+j*304,197,280,247,{clip:'round'}),
   lab(navy,646+j*304,468,247,s)
  ]),foot(navy,'回看记录时，先用全景定位，再用局部图比对浪线。')
 ]);
 plan('tower','叠高文档与底部通栏','007.09',snow,'把多张资料沿纵轴错层排列，中间高、两侧低。下方通栏写清各组所属资料。',[
  heading(snow,'三个阶段，三组随行记录','从选址到试走，再到开放后的回访。'),
  ...series(['选址单','试走单','回访单'],(s,j)=>[i('vellum',100+j*387,j===1?168:225,j===1?250:212,s),flag(snow,88+j*387,518,259,['地形','动线','反馈'][j])]),
  foot(snow,'保留同一条路线三个阶段的记录，便于回查改动。')
 ]);
 plan('triple','台阶式三栏与行动卡','046.04',teal,'每一栏的圆形照片悬在底座上，底座以下对应两行短注。照片下缘与亮线的距离保持一致。',[
  heading(teal,'三种植物的观察练习','先看形状，再记下最容易混淆的特征。'),
  ...series(['叶脉与叶缘','花瓣的层次','花序的走向'],(t,j)=>{
   const x=61+j*396;return [image(['3f666d','c255f3','eef2a1'][j],x+63,197,217,217,{clip:'circle',frame:true,accent:'C3EA9A'}),shelf(x+8,395,333),lab(teal,x+57,459,268,t),copy(teal,x+14,529,337,48,['记录主脉连向何处','比较内外两圈花瓣','用一支箭头标明朝向'][j],19,'center')];
  }),foot(teal,'一张照片只承担一种观察任务。')
 ]);
 plan('window','一张全景与右侧两扇局部窗','058.09',teal,'宽图确定整体位置，右边上下两个细节窗口与左图平齐。两幅局部图的说明紧邻自己的窗口。',[
  heading(teal,'从山脊到树林','沿着一条下山路线观察植被变化。'),
  image('62d6e9',55,182,604,391,{clip:'round'}),
  ...series(['晨光穿林','树下微光'],(s,j)=>[image(woods[j],689,182+j*209,249,182),i('node',958,212+j*209,250,s,C(teal)),copy(teal,959,280+j*209,261,68,['在林缘看太阳从哪一侧升起。','到树丛背面比较光线强弱。'][j],18)]),
  foot(teal,'远景确定路线，近景解释沿途的变化。')
 ]);
 plan('center-three','实景居中与两翼对称说明','015.08',cream,'主图靠中间，四项说明向两侧分布。编号与标题共用中线，两翼都指向同一个视觉焦点。',[
  heading(cream,'一张版画里的四个线索','顺着浪尖找到船，再越过船身看向远山。'),
  image('1d1262',410,173,455,412,{clip:'circle',frame:true,accent:'B8945B'}),
  ...series(['浪尖','船身','远山','留白'],(s,j)=>[note(cream,j>1?903:37,237+(j%2)*183,339,s,['先看卷曲的轮廓','再沿船的方向移动','山峰藏在浪底','天空留出呼吸感'][j],no(j))]),
  foot(cream,'四处细节把视线从眼前的巨浪送到远处的山。')
 ]);
 plan('compass','环形主图与两组坐标','009.07',navy,'把环形构件当作主图的取景器。左右标注与中心主轴对齐，上下两层分别说明选择与验证。',[
  ...wide(navy,'26461d'),heading(navy,'星空取景的准备清单','先确定地面参照，再把镜头转向天空。'),
  dot(navy,411,161,456,'2c7d5e'),
  ...series(['地平线','前景','天空','星点'],(t,j)=>[i('tray',j<2?64:928,263+j%2*169,271,t)]),
  foot(navy,'在同一位置各拍一张地景和星空，分别检查焦点。')
 ]);
 plan('spine','四图沿横轴交替标时','005.18',snow,'在同一时间轴上交替放置上下两排照片。节点不挤在照片里，图像和日期沿同一个中心对齐。',[
  heading(snow,'山城的四个时段','一日航拍任务分成四个窗口。'),
  record(snow,96,290,1082,['06 时 · 晨光','11 时 · 城区','17 时 · 日落','20 时 · 灯火']),
  ...series(['092966','4926a1','2f16fb','9ccc4c'],(s,j)=>[image(s,120+j*266,j%2?472:163,233,118,{clip:'round'})]),
  foot(snow,'首尾两站拍光线，中间两站拍城市轮廓。')
 ]);
 plan('side-scale','左侧分层刻度与一幅主图','094.28',paper,'右侧给一幅图完整的屏幕，左侧按三项问题划出阅读层次。注释与屏幕没有叠压。',[
  heading(paper,'阅读一幅建筑照片','在相同的画面里，分别寻找形、线和光。'),
  screen(602,204,616,'4926a1'),
  ...series(['轮廓','结构线','自然光'],(s,j)=>[note(paper,58,207+j*122,492,s,['先看建筑和天空的分界。','观察斜线怎样汇向转角。','最后比较迎光面和背光面。'][j],no(j))]),
  foot(paper,'先整体后局部，最后回到同一张照片。')
 ]);
 plan('up','柱状趋势与一行关键口径','069.05',teal,'把图表放在左半，右半用一个大数摘要，再补充两条口径。图表读规模，右侧解释变化。',[
  heading(teal,'自然教育营的场次安排','按季度拟定开放计划，共十二个月。'),
  chart(teal,55,195,618,[18,32,44,26],['春季','夏季','秋季','冬季']),
  num(teal,760,204,390,'120',' 场活动'),
  note(teal,741,367,450,'秋季增加夜间场','气温转凉后补充观星活动。','01'),
  note(teal,741,491,450,'冬季转入室内','保留木版画与植物图鉴课。','02'),
  foot(teal,'四季活动数相加，与右侧年度计划保持一致。')
 ]);
 plan('focus-phone','双机错位与中央短注','003.21',navy,'两部手机错开高度展示两种画幅，中间保留题名和两行操作说明，方便横向对读。',[
  phone(navy,70,98,279,'42a583'),phone(navy,935,121,264,'96859f'),
  heading(navy,'一座城的两条路线','同一张导览图，从两个地点进入。',383,158,510),
  note(navy,391,313,496,'从高处看城市','先选天际线，查看远处的地标。','01'),
  note(navy,391,451,496,'从街道看生活','选中巷口，切换到步行视角。','02'),
  foot(navy,'高处负责定向，街道负责找到入口。',634)
 ]);
 plan('numbers','一侧大图与三列指标旗','083.04',snow,'实景与指标并列。每个指标的短旗先写口径，数字独占中段，底部解释来源。',[
  heading(snow,'一场夜跑怎么分组','按起跑时间安排三个梯队。'),
  image('668aff',56,196,389,353,{clip:'round'}),
  ...series(['轻松跑','进阶跑','节奏跑'],(s,j)=>[box(snow,475+j*251,209,232,s,['60','45','30'][j],['第一批出发','间隔五分钟','最后一批出发'][j])]),
  foot(snow,'三组共安排 135 个名额。')
 ]);
 plan('around','三角节点围出一个共同任务','006.15',navy,'三个节点组成上窄下宽的三角形，各自配一句短注。中心留空以保持三个方向清晰。',[
  heading(navy,'一份声音地图的分工','采集、编辑和试听三方使用同一套编号。'),
  dot(navy,529,139,230,'071125'),dot(navy,247,365,224,'13e782'),dot(navy,812,365,224,'2f16fb'),
  i('node',787,221,351,'耳机监听，确认声道',C(navy)),i('node',50,561,352,'林间采样，记录方位',C(navy)),i('node',809,568,352,'街角回放，比较时段',C(navy))
 ]);
 plan('formula','三幅实景串起观察与创作','049.04',snow,'三个主体图窗的中线对齐。原页的连接符表达叠加与结果，案例将它换成方向箭头来表达顺序。',[
  heading(snow,'海岸怎样进入一幅画','先观察线条，再提取色彩，最后看画面怎样组合。'),
  ...series(['浪花的方向','海水的颜色','版画的节奏'],(s,j)=>[card(snow,55+j*419,177,336,[sea[3],sea[2],print[0]][j],s,['沿着白色浪线寻找动势。','从水下向上读深浅变化。','用线条和色面重现节奏。'][j]),...(j<2?[i('chevrons',399+j*419,299,64)]:[])]),
  foot(snow,'两种观察相加，得到一幅画的起点。')
 ]);
 plan('hero-margin','照片穿入纸面留白','083.14',cream,'一张竖幅照片贴右侧，左侧留给三句话。斜边裁口把两侧连接起来，在重心附近保留一组双圈定位。',[
  image('c255f3',610,0,660,720,{clip:'slope'}),heading(cream,'红色从哪里开始','一朵玫瑰的近距离观察。',66,89,567),
  point(69,257,'第一层 · 花瓣'),point(69,364,'第二层 · 边缘'),point(69,471,'第三层 · 背景'),
  copy(cream,72,572,458,78,'先取样花瓣中央，再比较边缘的明度。',21)
 ]);
 plan('cross','左右矩阵与中轴主屏','006.14',navy,'主屏沿中轴对齐，左右窄面板各放两张图。底带把四个入口重新收束到主屏。',[
  heading(navy,'一座城市的四种夜色','选择街区画面，再回到全景定位。'),
  screen(353,202,573,night[1]),
  ...series([night[0],night[2],night[3],'42a583'],(s,j)=>[image(s,j<2?53:948,183+j%2*211,279,194,{clip:'round'})]),
  foot(navy,'从标志建筑、商街和巷口回看城市的照明层次。')
 ]);
 plan('lens','中心放大与局部旁证','058.10',teal,'圆窗压在主图边缘，右侧两条说明与圆窗中心对齐。取景框负责强调，不遮住原图重点。',[
  heading(teal,'从树冠找到一片叶','沿着林间光线，逐步缩小观察范围。'),
  image('092966',56,182,590,390),dot(teal,474,235,310,'3f666d'),
  note(teal,796,247,409,'先找树冠','观察树冠与周围枝叶的间距。','01'),
  note(teal,796,393,409,'再看叶尖','记录单片叶子伸展的方向。','02'),
  foot(teal,'全景交代位置，圆窗提示下一步看哪里。')
 ]);
 plan('poster','三张错角照片与下沿统一说明','037.07',paper,'三张带白边的卡片共享一条近似基线，旋转角度不同，标题和纸签始终一起转动。',[
  heading(paper,'在博物馆寄三张明信片','从海浪、桥梁与树林之间选一处风景。'),
  ...series(['海边','桥上','林中'],(s,j)=>[post(142+j*360,186+(j===1?26:0),276,print[[0,2,3][j]],s,[-7,4,-4][j]),i('pin',240+j*360,145+(j===1?26:0),77,null,{value:no(j)})]),
  foot(paper,'三种不同的景深，留在同一页旅行手记里。')
 ]);
 plan('flow','四级漏斗与分段核验','106.11',navy,'左侧漏斗按筛选阶段收束，右侧每条数量与所属层水平对齐。层宽只说明先后，数值由右栏给出。',[
  heading(navy,'一组夜景照片的筛选过程','从原片到成册，依次检查四道条件。'),
  funnel(navy,77,188,550,['初选','检查清晰度','按机位去重','校对成册']),
  ...series(['原始照片','清晰可用','保留不同视角','最终入册'],(s,j)=>[note(navy,700,186+j*103,443,s,['保留全部拍摄记录。','先排除对焦失误。','相近机位只留一张。','按街区排列前后顺序。'][j],['96','62','36','18'][j])]),
  foot(navy,'最终成册的 18 张照片覆盖六个街区。')
 ]);
 plan('window-pair','两张错角相纸与四个侧注','084.10',purple,'两张斜叠相纸共用一个中心，左侧标题和短注组成竖向说明带。避免两个图片重点互相遮挡。',[
  heading(purple,'从花园里选择封面','双张相纸试排，看远景和近景如何配对。'),
  slip(621,136,590,'c255f3','eef2a1'),
  ...series(['远景定位','近景识别','控制明暗'],(s,j)=>[note(purple,66,211+122*j,496,s,['让树影和花丛留在后层。','把花瓣纹理放在前面。','四周用暗色托出纸边。'][j],no(j))]),
  foot(purple,'保留前后两幅照片的主角，再决定重叠位置。')
 ]);
}
