# 教程技法索引（自动生成，勿手改）

由 `node scripts/learning/build-recipe-index.mjs` 从各 recipe 文件生成。共 67 个 recipe。

**这是路由表，不是技法本身。** 选中后必须用 `zppt_load_recipes` 读取完整步骤，拿到 `load_token` 才能写进设计计划。
没有匹配项时用 `base.layered-page-foundation`，并在计划的 `gaps` 里写明缺的技法。

状态：`verified` 已在 zuoyi-ppt 中复现并验证 · `implemented` 可用现有能力执行 · `prototype` 部分可执行 · `documented` 只有 PowerPoint 原版步骤，zuoyi-ppt 需降级执行 · `manual-only` 只能人工在 PowerPoint 里做。

## base

| id | 技法 | 适用页 | 状态 | 来源 | 一句话 |
|---|---|---|---|---|---|
| `base.deck-method-rules` | PPT 七步方法 + 排版五原理 + 字体 / 配色 / 图片三原则 | cover, toc, chapter, image-text, data, gallery, closing | implemented | T031@22:31-40:50 | 新建或改版前先定场景、风格、内容、版心、框架，再排版、最后动画；排版守对齐、统一、重点、融洽、视觉对称；一份 ≤ 3 种字体（标题 + 正文），正文 12–24 号（演讲 ≥ 24），行距 1.2–1.5，一段 ≤ 5 行，标题 ≤ 7 字；≤ 3 色（一主两辅，同色系或取自 logo / 主图）；图片清晰不变形无水印。 |
| `base.layered-page-foundation` | 分层页面基础配方（无专门技法匹配时的兜底） | cover, chapter, content, image-text, process, data, ending | implemented | T001@0:15-1:22 | 分层搭建正文、结构和强调元素，先确定视觉焦点，再按叙事决定哪些对象需要运动。 |

## effect

| id | 技法 | 适用页 | 状态 | 来源 | 一句话 |
|---|---|---|---|---|---|
| `effect.frosted-glass-cards` | 毛玻璃卡片（虚化背景 + 背景填充卡片） | content, cards, summary, cover | implemented | T007@0:08-0:53 | 幻灯片背景用虚化 70 的同一张图，页面上放清晰原图，圆角卡片用幻灯片背景填充显示虚化画面，再叠白色 90 % 透明层，得到对齐的磨砂玻璃卡片。 |
| `effect.portrait-aperture` | 人物介绍 · 斜窗聚焦 | cover, profile, feature | implemented | T046@00:02-00:40; zuoyi-ppt@T120 | 把同一实拍对齐复制，压暗后景，用倾斜的亮窗突出人物。 |
| `effect.spotlight-soft-edge` | 台灯聚光（亮页转图 + 黑幕压暗 + 椭圆柔边光斑） | gallery, comparison, profile | implemented | T034@0:07-0:51 | 黑幕压暗全页，灯与高椭圆光斑一起移动，单项聚焦 800 ms 切换，最后 400 ms 淡入全亮对照页。 |

## interaction

| id | 技法 | 适用页 | 状态 | 来源 | 一句话 |
|---|---|---|---|---|---|
| `interaction.branching-encounter` | 分支互动 · 限时连击 | overview, navigation, challenge | implemented | T050@00:07-01:42; zuoyi-ppt@T124 | 开场进入抉择，失败回到检查点，倒计时内按顺序作答触发下一场。 |
| `interaction.portrait-zoom-strips` | 人物总览任点缩放（隐形竖条热区 + 介绍页 + 返回总览） | overview, profile, toc | implemented | T035@0:10-0:58 | 总览页人物并排等分；每人身上一条几乎隐形的柔边竖条，单击跳到他的介绍页，人物平滑放大成介绍页主图；介绍页单击返回总览，可任意顺序讲。 |
| `interaction.thumbnail-dot-nav` | 圆形缩略图导航（单击跳页 + 当前项放大） | image-text, gallery, chapter | implemented | T022@0:07-1:00 | 页面底部一排圆形缩略图跨在大图下缘，每个圆链接到对应页（单击跳转），当前页的圆放大；上方大图 + 主色渐变上放标题与介绍。 |

## layout

| id | 技法 | 适用页 | 状态 | 来源 | 一句话 |
|---|---|---|---|---|---|
| `layout.expressive-title` | 主体字的形态与视觉重心 | cover, chapter, closing | implemented | T038@0:22-3:50 | 用字重、疏密、倾角、轮廓和留白表达情绪。书法字保留笔势，速度感标题用窄斜体与同向排线。 |
| `layout.folded-extension` | 窄图延展 · 纸页折角 | cover, profile, feature | implemented | T047@00:04-00:41; zuoyi-ppt@T121 | 原图保持比例，用同源放大虚化的画面延伸窄图，边缘做两道翻折。 |
| `layout.heart-photo-grid` | 像素图形照片墙（网格删格拼爱心 / 图形） | cover, gallery, image-text, ending | implemented | T014@0:07-0:39 | 7×6 圆角方块网格删掉多余格拼成像素爱心（4/7/7/5/3/1 = 27 格），每格一张裁剪为圆角方块的图片，白色细边；可选逐格出现。 |
| `layout.layered-cutout-cover` | 多层不规则镂空封面（剪纸层叠 + 浮入文字） | cover, chapter | implemented | T020@0:10-1:08 | 三块同轮廓纸层仅作水平错位，前景文字在 0.5 s 内上移 72 px 并同步淡入。 |
| `layout.pill-window-strips` | 错落胶囊窗口条（背景压暗 + 局部原图） | cover, chapter, image-text, content | implemented | T003@0:08-3:33 | 静态胶囊窗。底图上覆盖 62% 不透明黑层，五根同尺寸亮窗仅改变顶端位置，右侧排字。 |
| `layout.subject-breakout` | 人物破图 · 越过切线 | cover, profile, feature | implemented | T048@00:02-00:41; zuoyi-ppt@T122 | 主体从斜切画框中越出，露出头盔、手臂或工具的真实轮廓。 |
| `layout.text-as-subject` | 纯文字排版的七种组织方法 | cover, chapter, content, closing | implemented | T039@0:14-1:35 | 让关键词成为主视觉。按信息层级选择大小对比、切割出血、局部强调、笔画替换、叠压、虚实或图形化。 |
| `layout.type-pairing` | 按场景选择中文、西文与数字字体 | cover, content, data, chapter | implemented | T040@0:35-7:20 | 先定阅读场景，再定两种主字体。按字重、字形与实际字高检查混排，书法、斜体及装饰体只承担短标题。 |
| `layout.video-picture-in-picture` | 视频画中画（白 50 % 罩 + 居中小视频 + 1.5 磅黑框） | cover, chapter, image-text | implemented | T027@0:06-0:44 | 同一段视频两份：一份铺满全屏、上盖白色 50 % 透明矩形压淡；一份缩小到约 54 % 置顶居中，外加略大一圈的 1.5 磅黑色细框；两份同时开始播放。 |
| `layout.winding-ribbon` | 飘带 · 湖山回环 | cover, profile, feature | implemented | T043@00:12-00:51; zuoyi-ppt@T117 | 把宽窄交错的弧带拆成正反面，不同景物随飘带转折。 |

## motion

| id | 技法 | 适用页 | 状态 | 来源 | 一句话 |
|---|---|---|---|---|---|
| `motion.book-spine` | 书脊对开 | content, process | implemented | zuoyi-ppt@T109 | 从书脊往两边展开两张画页，注解逐行跟进。先见近岸，再见远岸。 |
| `motion.cloud-shoulder` | 云肩分题 | cover, chapter | implemented | zuoyi-ppt@T102 | 云肩自上而下打开。主体先立住，两组题字从左右往中轴收，尖角下的题注和两根细线由中间向外铺开。 |
| `motion.corner-converge` | 四角入画 | cover, chapter | implemented | zuoyi-ppt@T101 | 保持画心稳定。梅枝、飞鸟和两岸芦苇从四个画外角落错时斜入，两侧题字从外向内显露，印章最后落下。 |
| `motion.cutout-window-pan` | 几何镂空窗 + 窗后图片慢移（动态镂空） | cover, chapter, image-text | implemented | T011@0:10-0:41 | 固定几何镂空窗和标题，下层图片以约 100 px/s 向右平移。根据窗的可见区域计算出血。 |
| `motion.dot-trail-path-timeline` | 光点串沿路流动的时间轴（自定义曲线路径 + 逐点微延迟） | timeline, process, cover | implemented | T016@0:08-1:31 | 背景图里的一条路 / 河就是时间轴；20–40 个白色小圆点叠在起点，沿同一条自定义曲线匀速走 8–12 s，每个比前一个晚 10–20 ms 出发形成拖尾光；节点文字在光点经过时依次出现。 |
| `motion.drifting-gallery` | 多图排版 · 斜向影廊 | gallery, overview | implemented | T044@00:03-00:40; zuoyi-ppt@T118 | 把照片统一比例后编成倾斜的平行胶片，相邻两行沿相反方向移动。 |
| `motion.flower-reveal` | 花窗破框 | cover, chapter | implemented | zuoyi-ppt@T103 | 花窗由近到远收定，枝梢斜入。前景越过上沿，四字按错落位置交替落笔。 |
| `motion.folded-scroll` | 曲面卷轴 · 五折长卷 | cover, profile, feature | implemented | T045@00:06-00:55; zuoyi-ppt@T119 | 五幅影像交替上拱和下凹，以明暗和卷轴杆连接成一幅画。 |
| `motion.frieze-reading` | 横窗展读 | cover, chapter | implemented | zuoyi-ppt@T104 | 先横向展景，再沿竖列落题。把主体、横窗和下方小题绑在一条局部中线上。 |
| `motion.ink-lettering` | 字里生山 | cover, chapter | implemented | zuoyi-ppt@T106 | 沿字腔横扫连续山色，前景从底边升起，主体最后压住少量笔画。 |
| `motion.light-strip` | 逐格追光 | content, process | implemented | zuoyi-ppt@T112 | 按时间从左至右显出四张摄影画面。节点与时刻跟随照片落定，收束到末行。 |
| `motion.mask-hole-zoom-reveal` | 镂空遮罩放大旋转揭示（墨迹圆环开场） | cover, chapter | implemented | T001@0:15-1:22 | 墨迹孔与遮罩同心，以 3.5 s 线性放大到 8 倍并转一周，1.25 s 起遮罩和标题交叉淡变。 |
| `motion.ocean-video-finale` | 海上收束 · 全幅视频与延迟题字 | ending, closing, chapter, cover | verified | T042@0:00-0:06.77; T042@0:06.77-0:13.40 | 让满版视频先行，角落小字先淡入，留出约两秒半再浮现题字。用主体的航向和波峰引导视线，最后留两秒读完。 |
| `motion.orbit-relay` | 开环接力 | content, process | implemented | zuoyi-ppt@T108 | 开口弧从左到右接力，圆窗照片随后放大，站点名称停在圆的下沿。 |
| `motion.parallax-glass-split` | 视差玻璃斜条分开揭示标题 | cover, chapter, ending | implemented | T006@0:10-1:48 | 三对背景填充斜板从外向内依次起动，各移动四分之一页宽。标题在板上方独立淡入，形成先开空间、再读标题的两拍。 |
| `motion.phone-frame-zoom-through` | 手机样机穿屏开场（大白片挖屏幕孔 + 陀螺旋 90° + 放大穿过） | cover, chapter | implemented | T030@0:05-1:05 | 屏幕孔和手机框同心，先用 2 s 同转 90°，再用 4 s 同步线性放大至 4 倍，标题在第 4 秒起淡入。 |
| `motion.photo-deal` | 相纸分展 | content, process | implemented | zuoyi-ppt@T113 | 中间相纸先落稳，两侧相纸由中心向外滑开。内层比外层早到，图与边框同速。 |
| `motion.poem-wall-parallax` | 竖排诗句墙双层视差平移 | cover, chapter, ending | implemented | T015@0:09-0:57 | 两层竖排文字同向匀速移动，前景约 85 px/s。后景更淡、更宽，其速度为设计推断。 |
| `motion.progress-bar-open` | 进度条开场（匀速角色 + 同步擦除文字） | cover, chapter | implemented | T009@0:07-0:56 | 一根浅色圆角进度条，角色沿直线路径匀速从左走到右，条里的副标题以相同时长向右擦除，像加载完成；下一页用平滑把形状和角色延续成内容页。 |
| `motion.proof-index` | 局部接读 | content, process | implemented | zuoyi-ppt@T111 | 主图先定，三幅细节从上到下依次接入。对应的讲解与局部图配对出现。 |
| `motion.ridge-climb` | 循坡登高 | content, process | implemented | zuoyi-ppt@T114 | 每张照片朝右上方前进一步，沿斜坡依次停住，站名随后向上擦出。 |
| `motion.rotating-mask-window` | 动态遮罩窗口（同色带孔遮罩循环陀螺旋 + 图片呼吸缩放） | chapter, image-text, profile | implemented | T033@0:08-0:57 | 同色大圆内挖 45° 圆角方孔，20 s 一圈。下层照片用 1.6 s 缩到 90% 再自动反向，两层循环。 |
| `motion.scroll-unroll-video` | 卷轴展开视频开场（背景填充遮盖 + 劈裂退出 + 两轴外移） | cover, chapter | implemented | T036@0:11-0:56 | 背景填充板 3.3 s 向两侧劈裂退出，左右卷轴同时匀速向外移动 552 px，用时 2.9 s。保留下层画面。 |
| `motion.slice-territory` | 扇面与分区 | content, process | implemented | zuoyi-ppt@T110 | 左侧先揭开扇区再亮出比例，右侧分区按水平位置依次点亮，末尾再给出图例与结论。 |
| `motion.stamp-platform` | 印落菱台 | content, process | implemented | zuoyi-ppt@T115 | 先铺菱台，再压下编号印章，画面沿印章中轴向下展开，三栏错时接力。 |
| `motion.sundial-flight` | 日轮归鸟 | cover, chapter | implemented | zuoyi-ppt@T107 | 圆日从高处缓落，横纹大字随水岸升起，三只鸟沿弧线错时滑行。 |
| `motion.terrace-couplet` | 立景展笺 | cover, chapter | implemented | zuoyi-ppt@T105 | 由下往上铺开透视台，主体保持直立。两边各三列竖文从内向外成对展开，避开主体轮廓。 |
| `motion.text-stencil-cinema-open` | 年份字形镂空电影开场（字孔遮罩 + 视频推近 + 上下黑边） | cover | implemented | T029@0:26-1:49 | 字形孔先透出画面，0.47 s 起撤罩，0.65 s 起标题显现，0.84 s 起上下各 64 px 的黑边匀速入画。 |
| `motion.torn-paper-reveal` | 撕纸开幕 · 戏中人 | cover, profile, feature | implemented | T049@00:07-00:39; zuoyi-ppt@T123 | 共用一道不规则纸边，左右遮片分开，露出舞台人物。 |

## transition

| id | 技法 | 适用页 | 状态 | 来源 | 一句话 |
|---|---|---|---|---|---|
| `transition.dial-pointer-nav` | 转盘指针导航（圆盘旋转对准当前项 + 平滑） | content, image-text, chapter | implemented | T010@0:18-1:24 | 页面左侧一个大圆盘（图片裁成圆 + 两圈半透明白环），圆盘带三角指针，右缘一列圆形头像；每页旋转圆盘让指针对准当前项，背景换成该项主色，平滑切换。 |
| `transition.diamond-glass-morph` | 中轴菱形玻璃窗 + 平滑旋转（流程/章节轮播） | chapter, process, content | implemented | T005@0:09-2:27 | 固定中轴与卡口，四层共心菱形每次相邻反向转 90°，在正方形位置会合，再还原为菱形。 |
| `transition.diamond-stack-counter-rotate` | 三层同心菱形窗反向旋转（背景填充 + 平滑） | cover, chapter, image-text | implemented | T021@0:08-0:51 | 3 个同心正方形（大 / 中 / 小）转约 45° 成菱形，幻灯片背景填充 + 居中柔影；左侧黑色渐变放文字和主色胶囊标签；下一页换背景，最上与最下层朝一个方向转、中间层反向转，平滑切换。 |
| `transition.digit-stencil-roll` | 数字镂空滚动（白板数字孔 + 底图 + 平滑） | cover, chapter, data | implemented | T025@0:08-1:30 | 4 列「白板挖出 1–9、0 数字孔」叠在一张照片上，只露中间一行；下一页各列上下移动到目标数字（如 0000 → 2026），平滑 = 机械计数器滚动，数字笔画里透出照片。 |
| `transition.gear-window-morph` | 齿轮镂空窗 + 平滑转动（背景填充齿轮） | chapter, image-text, list | implemented | T017@0:07-0:44 | 3 个大小不一、咬合的齿轮用幻灯片背景填充 + 白色细边 + 柔和阴影，叠在整页照片上；左侧黑色渐变放文字；每页换背景并让齿轮各转不同角度，平滑切换。 |
| `transition.lens-rail` | 移环换景 | gallery, chapter | implemented | zuoyi-ppt@T116 | 三幅小景固定在同一基线上，点任一景，描边圆环沿图窗滑动，大图和题注同步换景。首景也设置平滑，支持来回点选。 |
| `transition.orbit-toc-rotate` | 圆周目录转盘（编号沿大圆转动 + 中心图微转） | toc, chapter | implemented | T023@0:05-1:05 | 页面底部中心放一个只露上半的主体图（花、产品、徽章），外套一个大的细线圆（线色取主体色）；目录项（渐变小圆编号 + 标题）沿圆周等角排列；每页整体向左转一格让当前项到顶部，主体图同时微转，平滑切换。 |
| `transition.photo-ring-segment-rotate` | 七段图片圆环滚动目录（环形扇段裁图 + 平滑） | toc, chapter | implemented | T028@0:31-7:50 | 圆环切成 7 段，每段装一张照片；目录页居中，章节页圆环移到左侧半出页面并转到当前段朝右、当前段同心放大突出，背景和文字换成该章；平滑 1 s。 |
| `transition.photo-stack-dot-nav` | 多图叠放 + 竖向圆点导航（平滑多图展示） | gallery, image-text | implemented | T032@0:07-1:52 | 背景 = 当前照片 + 黑色 60 % 透明罩；左侧细白竖线串 4 个白圆点，半透明大圆标出当前项；中间标题 + 介绍；右侧 4:5 圆角照片由大到小排开。每页指示圆下移一格、文字上移换段、首图落出画面、其余前移变大，平滑。 |
| `transition.pill-strips-photo-nav` | 胶囊条波浪窗 + 圆形缩略图竖列（平滑换图） | image-text, gallery, chapter | implemented | T024@0:10-1:21 | 六个亮窗自第二页起固定上沿，只改底端。缩略图列表上移，选中项始终落在同一个焦点。 |
| `transition.pinwheel-morph-assemble` | 折纸风车图形 + 平滑从页外聚合（目录 / 要点开场） | toc, chapter, content | implemented | T012@0:13-1:21 | 8 片直角带圆角的等腰直角三角每次旋转 45° 围成八边形快门，同色相 8 档渐变 + 统一外阴影做出纸感；上一页同 morph 键的花瓣与文字都放在页外，平滑切换时从四周飞入拼合。 |
| `transition.prism-carousel-3d` | 六棱柱图片转盘（三维旋转 + 平滑 + 自动换片） | gallery, cover | implemented | T026@0:09-1:10 | 6 张方图作为六棱柱的侧面，用三维旋转（X 旋转 = 面的朝向）和近大远小摆在页面中央；每页整体转 60°，平滑 + 自动换片串起来，像 3D 模型的「转盘」一样连续转动。 |
| `transition.pull-tab-nav` | 抽拉标签导航（背景填充抽屉 + 缝影 + 平滑抽出） | toc, chapter, content, image-text | implemented | T013@0:06-1:24 | 背景图整页压暗，左侧一条「幻灯片背景填充」的亮色抽屉盖住 4 个半透明胶囊标签的左段，抽屉右缘一道柔和阴影；当前项胶囊伸出抽屉，翻页时平滑缩回 / 抽出并换背景图。 |
| `transition.quarter-ring-blur-morph` | 四分圆环图片过渡页（整环四段 + 虚化同图背景 + 转 90° 平滑） | chapter, toc, gallery | implemented | T037@0:06-0:53 | 外径 38.2 cm / 内径 13.2 cm 圆环用十字拆成四段，每段一张主题照片，环心在页面左下；背景是当前照片的虚化版；每页整环绕环心转 90°，旧文字上移出页、新文字从下方上来，平滑切换。 |
| `transition.ring-chain-morph-toc` | 圆环连招：封面隧道 → 目录横排 → 章节放大（平滑串联结构页） | cover, toc, chapter | implemented | T004@0:06-1:24 | 四个同心环先张开成隧道，再排为目录，所选环放大到章节页，其余环保持身份滑出画外。 |
| `transition.ring-window-morph` | 切分圆环提亮窗 + 平滑旋转切换（人物/产品轮播） | content, image-text, chapter | implemented | T002@0:09-3:05 | 压暗背景，十字分割的亮环绕左侧画外中心逆时针转 90°，新旧标题从上下方交接。 |
| `transition.stand-up-stage` | 透视舞台与逐个立起的主体 | profile, gallery, process, chapter | implemented | T041@0:00-1:06 | 以共面对象和固定投影建立纵深。先倾倒舞台，再把当前对象扶正放大，用页外预置文字平滑交接。 |
| `transition.tab-list-expand-morph` | 标签列表当前项展开 + 平滑（人物/产品/目录逐项介绍） | toc, content, image-text, profile | implemented | T008@0:09-1:11 | 左侧 3–5 行「头像 + 胶囊」标签，当前项胶囊拉长并显示名称、其他项只露编号；每页换主色和右侧详情，翻页平滑让胶囊一收一放。 |
| `transition.timeline-ring-rotate` | 环形时间轴旋转（圆周刻度 + 固定指针 + 平滑） | timeline, chapter, image-text | implemented | T018@0:12-1:34 | 年代 / 阶段文字排在一个圆环上，顶部固定一个三角指针；两圈背景填充的白色半透明细环做轨道；每页把圆环转一格让当前项到指针下，同时换背景，平滑切换。 |
| `transition.wreath-depth-spin` | 三层亮度景深 + 缩小旋转开场（花环 / 圆环素材） | cover, toc, chapter | implemented | T019@0:09-2:25 | 3 个环形素材按大小与亮度（−50 % / −25 % / 0）分远近叠放并加居中柔影；开场页三者缩小并各转不同角度，平滑后旋转放大到位；同一组素材再排成目录（并排同大）和内容页（错落）。 |

