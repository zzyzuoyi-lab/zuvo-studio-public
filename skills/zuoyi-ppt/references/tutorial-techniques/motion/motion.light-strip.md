---
id: motion.light-strip
title: 逐格追光
category: motion
page_types: [content, process]
tasks: [new_deck, new_slides, motion_polish]
sources: [zuoyi-ppt@T112]
status: implemented
summary: 按时间从左至右显出四张摄影画面。节点与时刻跟随照片落定，收束到末行。
---

# 逐格追光

## 复现与迁移（v2）

### zuoyi-ppt 观察

按时间从左至右显出四张摄影画面。节点与时刻跟随照片落定，收束到末行。

### 设计规则

使用组合 mix-index-row 时，传入 data.animate=true。先按组件的 items 槽位替换文字、数值与项目图片。保留各组件的局部对齐和遮挡顺序。

先用两行建立时间跨度与拍摄规则。四张照片下缘齐平，双圈落点紧跟下方的时间与景别，依次引导读者看完四个时段。

### 换题自检

按内容选择目的明确的主动作，复用构图关系并更换成用户的主题。避免把整页做成一张图片。以 1280 × 720 为坐标基准，按比例调整动画距离。播放时检查首帧、中段、终态，核对真实放映和可编辑性。
