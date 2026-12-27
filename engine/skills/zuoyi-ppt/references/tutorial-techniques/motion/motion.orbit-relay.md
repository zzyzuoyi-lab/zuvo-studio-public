---
id: motion.orbit-relay
title: 开环接力
category: motion
page_types: [content, process]
tasks: [new_deck, new_slides, motion_polish]
sources: [zuoyi-ppt@T108]
status: implemented
summary: 开口弧从左到右接力，圆窗照片随后放大，站点名称停在圆的下沿。
---

# 开环接力

## 复现与迁移（v2）

### zuoyi-ppt 观察

开口弧从左到右接力，圆窗照片随后放大，站点名称停在圆的下沿。

### 设计规则

使用组合 mix-ring 时，传入 data.animate=true。先按组件的 items 槽位替换文字、数值与项目图片。保留各组件的局部对齐和遮挡顺序。

从原页的五个圆窗提取弧线、照片和编号的相扣关系。每个圆窗下直接解释这一站做什么，按相同节奏对齐。

### 换题自检

按内容选择目的明确的主动作，复用构图关系并更换成用户的主题。避免把整页做成一张图片。以 1280 × 720 为坐标基准，按比例调整动画距离。播放时检查首帧、中段、终态，核对真实放映和可编辑性。
