---
id: transition.pull-tab-nav
title: 抽拉标签导航（背景填充抽屉 + 缝影 + 平滑抽出）
category: transition
summary: 背景图整页压暗，左侧一条「幻灯片背景填充」的亮色抽屉盖住 4 个半透明胶囊标签的左段，抽屉右缘一道柔和阴影；当前项胶囊伸出抽屉，翻页时平滑缩回 / 抽出并换背景图。
page_types: [toc, chapter, content, image-text]
tasks: [new_deck, new_slides, redesign, motion_polish]
sources: [T013@0:06-1:24]
status: implemented
needs: []
---

## 何时用 / 不用

- 用：3–5 个章节 / 要点逐页展开，每页有一张氛围照片。
- 不用：没有照片（抽屉与背景无差别）；章节 > 6。

## 输入

- 每页一张背景照片；3–5 个编号；每页正文。

## PowerPoint 原版步骤（T013）

1. 背景图片填充；整页黑矩形 透明度 50 %、无线条。
2. 胶囊（全圆角矩形）浅色 透明度 80 %，浅色边 透明度 50 % 1 磅；右端放编号，组合；复制 4 个。
3. 细长黑椭圆 柔化边缘 → 剪切粘贴为图片，竖放在胶囊左段（缝影）。
4. 左侧矩形盖住胶囊左段，填充「幻灯片背景填充」。
5. 当前项伸出，其他推回；复制页面换背景图、换伸出项；平滑。

## 复现与迁移（v2） · 固定缝口，整块抽拉

- **T013 观察**　第 54–125 帧跟踪编号，中心从 (436,291) 收至 (286,291)，位移 150 px。演示器拟合 1924 ms，均方根误差 2.02 px。
- **设计规则**　槽口 B 固定。让宽度 W 的标签和编号一起平移，合上时右端至少露出编号宽度加两侧留白。展开只增大 x，W 不变。与 T008 的变宽不同，这里露出的面积由遮挡决定。
- **换题自检**　将缝口旋转为水平线，做会议日程底部抽屉。若选中行要露出更多字，按字的实宽加留白确定行程。合上时仍要看清编号，标签不得穿过缝影上层。

## zuoyi-ppt 执行步骤

1. `add_slide{background:{image:<照片>}}`，后续页加 `transition:{kind:'morph', duration:1924}`。
2. 压暗层：`{type:'shape', shape:'rect', x:0, y:0, w:1280, h:720, fill:'000000', opacity:0.5}`。
3. 胶囊 i（i = 0..3，y = 150 + i·90）：`{type:'shape', shape:'roundRect', radius:28, h:56, w:300, fill:'FFFFFF', opacity:0.2, lineColor:'FFFFFF', lineWidth:1.33, morph:'tab<i>'}`；当前项 `x:164`（右端 464），其他 `x:14`（右端 314）。编号 `{type:'text', w:56, h:56, x:胶囊右端−56, align:'center', valign:'middle', fontSize:30, bold:true, color:'FFFFFF', morph:'tabn<i>'}`。
4. 缝影（降级，见下）：`{type:'shape', shape:'rect', x:220, y:0, w:36, h:720, fill:{type:'linear', angle:0, stops:[{color:'000000', pos:0, opacity:0.55}, {color:'000000', pos:1, opacity:0}]}, morph:'slot'}`。
5. 抽屉：`{type:'shape', shape:'rect', x:0, y:0, w:220, h:720, fill:'slide-bg', morph:'drawer'}`（必须在胶囊、缝影之后加，压在上面）。
6. 正文放在 x ≥ 300；每页版式可不同。

- 层级（从下到上）：压暗层 → 胶囊 + 编号 → 缝影 → 抽屉 → 正文。
- 平滑时只有胶囊 x 变化 + 背景换图，其他元素同 `morph` 键保持不动。

## 降级（缺条件时）

- 柔化边缘椭圆 → 横向渐变矩形（黑 55 % → 0）贴在抽屉右缘，视觉同样是向右渐淡的缝影。
- 背景不是图片 → 抽屉改成比背景浅 6 % 的纯色。

## 参数与选择规则

- 抽屉宽 220，收起露 94，展开露 244 px。
- 胶囊不透明度 0.2（原版透明度 80 %）；描边 50 % 用 `lineColor` 混色近似。

## 质量检查

- 每页恰好一个胶囊伸出抽屉；编号在伸出段可读。
- 抽屉区域与背景照片严格对齐（`slide-bg`），换图后仍对齐。
- PPTX：抽屉 `useBgFill="1"`，平滑两页对象名 `!!tab<i>` 一致。

## 常见失败

- 抽屉先加、胶囊后加 → 胶囊压在抽屉上，看不出「藏在里面」。
- 抽屉用图片元素代替背景填充 → 换背景后抽屉不跟着变。

## 实现状态

implemented：图片背景、`slide-bg` 抽屉、半透明胶囊、渐变缝影、平滑。复现：`tut-b2`。未验证：PowerPoint 实际播放。
