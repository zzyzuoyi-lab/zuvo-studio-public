# Zuvo Studio 二维图表设计与验收

## Agent 怎样选图

先确定读者要回答的问题和数据口径。对比、趋势、构成、关联、增减的选图约束见 [Charts and tables](../../skills/zuoyi-ppt/references/charts-tables.md)。处理排名需保留原表顺序，用户要求排序时将类别、数值和气泡大小一起移动。缺失值须确认处理方式，不能把空格当成零。大面积数据图可以独立承载一页。

1. 先取得选区内真实图表。调用 `zppt_chart_design`，提供 `intent`、`categories`、`series`、`unit`、`title` 和 `preview: true`。在本机浏览器可用时会同时返回 PNG 和可编辑元素的参数。只传一个类型和一个主题时返回的图使用示例数据。
2. 读 `rationale` 和 `review`，查看标题、单位、量程、负值、首尾标注及画布边界。预览不提交文稿。只有语义相同的多组数据才可以堆叠，雷达图先确认量纲一致。
3. 通过原设计计划和 `zppt_apply_ops` 写入。已有对象只更新要改的字段，沿用原 ID、尺寸、动画和指定字体。调用 `zppt_render_slide` 查看整页，再核对原数值。不要把示例数据或 PNG 填入正式文稿。

新建稿默认采用商业咨询主题。若原稿已经指定视觉主题，应沿用。图表宽高建议从 900 × 520 开始，视标题、图例、实际长标签和页面信息量调整。低于 420 × 246 应复查放映可读性。单一颜色强调一处，间距和线型承担其余区分。每张图保留足够空间展示单位。

## 五套视觉规则

下表列出基准值，完整色板、字族、字重、字号倍数、留白、轮廓、柱宽比例、标记、图例、动效来自 [chart-model.js](../../studio/chart-model.js) 中的 themes。布局使用高度为 520 的逻辑坐标系，宽度由实际比例决定。标题大小按正文字号乘以 headline 系数，再按标题可用宽度限制。线宽按同一坐标系缩放。

| 主题 | 版面与层级 | 几何和强调 | 建议入场 |
|---|---|---|---|
| 商业咨询 | 瓷白纸面，深蓝标题，Segoe UI 等宽数字，左右各约 6.1% 空白 | 34% 柱宽，72% 环孔。横条带细轨道、端点和右对齐数列，三项起显示算术平均线，环心给总量 | 向右擦除 640 ms |
| 现代编辑 | 米白纸面，华文中宋与 Georgia，标题约 2.06 倍，留白约 6.9% | 49% 柱宽，57% 环孔。降序单系列横条显示名次和前两项差值，圆图下方排图例，环心突出最大项 | 浮入 680 ms |
| 瑞士极简 | 白底深墨，Arial 数字，标题下方一根细线，留白约 6.2% | 32% 直角窄柱，68% 环孔，压低次要数据的明度对比，移除多余格线 | 向上擦除 470 ms |
| 科技未来 | 深海蓝纸面，浅色标题，Bahnschrift 数字，图例靠下 | 42% 柱宽，77% 环孔。端部亮线、虚线网格、重点标记和克制的曲线下方着色 | 向右擦除 760 ms |
| 学术科研 | 白底，华文中宋与 Times New Roman，标题约 1.62 倍，图例靠上 | 61% 直角柱，54% 环孔。显式轴线与短刻度，用标记形状和虚实线区分相邻系列 | 淡入 440 ms |

五种主题共用 [几何及 SVG 实现](../../studio/chart-render.js)。数据决定坐标、面积和累加关系。柱条和面积包含零，正负堆叠分别累加，份额用原数值求角度并按最大余数分配到 0.1 个百分点。散点和气泡按数值 X 定位，所有系列共用 X。气泡半径与正面积的平方根成正比。瀑布以期初值和各项带符号变动计算终值。文本过长时 SVG 提供省略和完整标题，密集曲线保留重点值。显式上下界必须覆盖数据。

## 参考案例及取舍

下表是对公开图表的视觉观察。线宽、圆角与字重描述相对关系，未测量网站 CSS 或假定原始字体授权。外部页面和图片只用于调研，产品未嵌入案例图片、字体文件、样例代码或第三方图表库。

| 案例 | 配色、字体与层级 | 图形、线条、圆角和留白 | 标签、图例与强调 | 在 Zuvo 中的取舍 |
|---|---|---|---|---|
| [Apache ECharts 饼图标签对齐](https://echarts.apache.org/examples/zh/editor.html?c=pie-alignTo) | 多色扇区，深色无衬线标题比类别大一档 | 三个同尺寸圆分开展示，细折线，切口清楚 | 名称接在引线上，横向比较末端对齐方式 | 小扇区不用强塞文字，宽幅改侧列，值和占比分列 |
| [AntV G2 柱条、分组与区间案例](https://g2.antv.vision/zh/examples/) | 蓝色主系列，青绿、橙色标记系列变化，细小无衬线刻度 | 直角矩形、轻轴线、柱间距小于组间距 | 颜色按组稳定，密集类别减少明细文字 | 独立控制柱宽与组间距，堆叠按正负分开 |
| [Nivo Pie](https://nivo.rocks/pie/) | 明亮薄荷、浅褐和黄橙并列，小号数字不抢色块 | 等宽圆环，细白分隔，环外预留引线空间 | 环内数值，外围类别，底部色点图例 | 选项多时集中为图例表，环心只表达合计或最大项 |
| [Observable 上的 D3 堆叠面积图](https://observablehq.com/@d3/stacked-area-chart/2) | 多组有序色带，对比小号图例与较大的叙述标题 | 同一时间轴上相邻带无圆角，淡横线穿过宽幅画面 | 上方多列图例，留出横轴读数空间，走势是重点 | 借鉴上方分列与简化数值。当前面积图为透明叠加，堆叠柱另处理 |
| [Datawrapper 的减色比较](https://www.datawrapper.de/blog/10-ways-to-use-fewer-colors-in-your-data-visualizations) | 对照彩虹色、等灰和有序明度，短标题配轻注 | 小倍图共用几何和留白，细缝分隔直角堆叠 | 用图下短评标示差异，无需为每个数值重列图例 | 单系列用同色系层次，重点色只留给最高值或显式强调项 |
| [Flourish 条形图案例](https://flourish.studio/visualisations/bar-charts/) | 就业去向案例用蓝、粉、绿三组，标题较重，副题较轻 | 年度横条沿同一基线排列，直角边和细白间隔 | 图例紧接标题，以最长的主体系列引导比较 | 长标签左对齐，单位独立，次系列缩小占用 |
| [The Data Dude 的 Smart Chart](https://dribbble.com/shots/26053509-Smart-Chart-How-to-Design-Data-Visualizations-That-Work-Better) | 黑白与单个暖色，窄体大标题和细字形成反差 | 重复人形按行列对齐，分区间有大块空白，边界简洁 | 年份靠行首，关键数字用色强调，图形兼作图例 | 仅采用文字权重和行距逻辑，舍弃拟物图标、拼贴及重黑色块 |

[RAWGraphs 的字段映射说明](https://rawgraphs.io/learning/how-to-map-the-dimensions-of-your-data-with-the-chart-variables)用于区分类别、数值和面积字段，原 [charts 链接](https://www.rawgraphs.io/charts) 在本机检查返回 404。[G2 径向面积页](https://g2.antv.vision/en/examples/general/radar/area-radial/)的画布停留在加载状态，因此采用已显示的中文示例缩略图。 [Behance 的 Cato Institute 设计指南](https://www.behance.net/gallery/84694723/Data-Visualization-Guidelines) 能核对作者和说明，本地浏览器未获得完整画面，未据此推断图形细节。

[Pinterest 图解指南](https://guide.pinterest.com/design/infographic-example/)只作层级与疏密参考，未采用来源不明的个人图钉。[FT Visual Vocabulary](https://ft-interactive.github.io/visual-vocabulary/)用于梳理阅读任务，[Urban Institute 指南](https://urbaninstitute.github.io/graphics-styleguide/)用于区分图名、指标口径与来源行。这些资料没有作为可分发组件使用。

## 许可边界和设计原稿

代码仓库当前标注的许可分别为 [Apache ECharts · Apache-2.0](https://github.com/apache/echarts)、[G2 · MIT](https://github.com/antvis/G2)、[Nivo · MIT](https://github.com/plouc/nivo)、[RAWGraphs Core · Apache-2.0](https://github.com/rawgraphs/rawgraphs-core) 和 [Observable Plot · ISC](https://github.com/observablehq/plot)。以上只指对应项目源代码。图库作者作品、网页截图、配图、数据和 D3 笔记本需独立核对授权。本次使用的视觉样例均归入仅供参考类，没有引入这些库的代码。

本机设计包保留初稿、轻盈风格试样以及五张按主题绘制的 AI 设计板和同名提示词。每张板按三列四行排布，顺序为饼、环、纵柱，横条、折线、分组，堆叠、面积、雷达，散点、气泡、瀑布。黑红粗条试样已淘汰。取用新版的间距、层级、色阶和对齐方式，所有数据和标注从源表重新计算。图像模型偶发的错标、漏标和错误几何均不参与计算。

## 如何复验

在仓库根目录运行 `node --test tests/chart-library.test.js tests/skill-docs.test.js`。执行 `node scripts/build_chart_samples.mjs <新的输出目录>` 可以重新生成 60 份独立 SVG、含每款参数的 presets.json 和原生 Charts.pptx。生成器仅使用内置的示例数据。将这些样例用于实际业务前必须替换数据。

Office 中仍可修改标题、系列、数值、图形配色和对象位置。商业咨询的部分柱条渐变直接写在原生数据点上。Office 对图例、标签和刻度自主排版，圆头、均值线、名次括号、环心数字、散点注记等可能简化。动画按整个图表对象应用。瀑布图在 Office 使用隐藏基座和正负辅助系列，调整变动后需回 Studio 重算。重新导入时优先读取 Office 图表缓存，主题扩展缺失时按可识别的 Office 图表类型恢复。
