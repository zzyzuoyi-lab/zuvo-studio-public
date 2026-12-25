---
id: motion.frieze-reading
title: 横窗展读
category: motion
page_types: [cover, chapter]
tasks: [new_deck, new_slides, motion_polish]
sources: [zuoyi-ppt@T104]
status: implemented
summary: 先横向展景，再沿竖列落题。把主体、横窗和下方小题绑在一条局部中线上。
---

# 横窗展读

## 复现与迁移（v2）

### zuoyi-ppt 观察

先横向展景，再沿竖列落题。把主体、横窗和下方小题绑在一条局部中线上。

### 设计规则

使用组合 mix-landscape-long 时，传入 data.animate=true。先按组件的 items 槽位替换文字、数值与项目图片。保留各组件的局部对齐和遮挡顺序。

先把横窗与题注沿同一中线排好，再放大另一侧书法。看对照，题注移走以后，左图失去了说明。

### 换题自检

按内容选择目的明确的主动作，复用构图关系并更换成用户的主题。避免把整页做成一张图片。以 1280 × 720 为坐标基准，按比例调整动画距离。播放时检查首帧、中段、终态，核对真实放映和可编辑性。
