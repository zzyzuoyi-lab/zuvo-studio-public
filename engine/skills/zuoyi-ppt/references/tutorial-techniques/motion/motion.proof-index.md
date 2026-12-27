---
id: motion.proof-index
title: 局部接读
category: motion
page_types: [content, process]
tasks: [new_deck, new_slides, motion_polish]
sources: [zuoyi-ppt@T111]
status: implemented
summary: 主图先定，三幅细节从上到下依次接入。对应的讲解与局部图配对出现。
---

# 局部接读

## 复现与迁移（v2）

### zuoyi-ppt 观察

主图先定，三幅细节从上到下依次接入。对应的讲解与局部图配对出现。

### 设计规则

使用组合 mix-archive 时，传入 data.animate=true。先按组件的 items 槽位替换文字、数值与项目图片。保留各组件的局部对齐和遮挡顺序。

大图给出画面上下文，细节索引按编号顺排。每张卡的文字与图直接对应，省去反向查找。

### 换题自检

按内容选择目的明确的主动作，复用构图关系并更换成用户的主题。避免把整页做成一张图片。以 1280 × 720 为坐标基准，按比例调整动画距离。播放时检查首帧、中段、终态，核对真实放映和可编辑性。
