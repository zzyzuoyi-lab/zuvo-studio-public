---
id: motion.sundial-flight
title: 日轮归鸟
category: motion
page_types: [cover, chapter]
tasks: [new_deck, new_slides, motion_polish]
sources: [zuoyi-ppt@T107]
status: implemented
summary: 圆日从高处缓落，横纹大字随水岸升起，三只鸟沿弧线错时滑行。
---

# 日轮归鸟

## 复现与迁移（v2）

### zuoyi-ppt 观察

圆日从高处缓落，横纹大字随水岸升起，三只鸟沿弧线错时滑行。

### 设计规则

使用组合 mix-landscape-sun 时，传入 data.animate=true。先按组件的 items 槽位替换文字、数值与项目图片。保留各组件的局部对齐和遮挡顺序。

日轮提供焦点，浅色大字用横纹减轻分量。岸线遮住日轮和文字底边，飞鸟分散到两侧。

### 换题自检

按内容选择目的明确的主动作，复用构图关系并更换成用户的主题。避免把整页做成一张图片。以 1280 × 720 为坐标基准，按比例调整动画距离。播放时检查首帧、中段、终态，核对真实放映和可编辑性。
