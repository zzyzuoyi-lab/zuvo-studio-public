---
id: motion.stamp-platform
title: 印落菱台
category: motion
page_types: [content, process]
tasks: [new_deck, new_slides, motion_polish]
sources: [zuoyi-ppt@T115]
status: implemented
summary: 先铺菱台，再压下编号印章，画面沿印章中轴向下展开，三栏错时接力。
---

# 印落菱台

## 复现与迁移（v2）

### zuoyi-ppt 观察

先铺菱台，再压下编号印章，画面沿印章中轴向下展开，三栏错时接力。

### 设计规则

使用组合 mix-seal-step 时，传入 data.animate=true。先按组件的 items 槽位替换文字、数值与项目图片。保留各组件的局部对齐和遮挡顺序。

上层三组菱台承托编号，标题与解释贴近台面。下层利用横向大图交代地点，形成从抽象步骤到实际场景的阅读顺序。

### 换题自检

按内容选择目的明确的主动作，复用构图关系并更换成用户的主题。避免把整页做成一张图片。以 1280 × 720 为坐标基准，按比例调整动画距离。播放时检查首帧、中段、终态，核对真实放映和可编辑性。
