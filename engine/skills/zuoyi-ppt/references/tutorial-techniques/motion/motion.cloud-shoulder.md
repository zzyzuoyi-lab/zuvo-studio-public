---
id: motion.cloud-shoulder
title: 云肩分题
category: motion
page_types: [cover, chapter]
tasks: [new_deck, new_slides, motion_polish]
sources: [zuoyi-ppt@T102]
status: implemented
summary: 云肩自上而下打开。主体先立住，两组题字从左右往中轴收，尖角下的题注和两根细线由中间向外铺开。
---

# 云肩分题

## 复现与迁移（v2）

### zuoyi-ppt 观察

云肩自上而下打开。主体先立住，两组题字从左右往中轴收，尖角下的题注和两根细线由中间向外铺开。

### 设计规则

使用组合 mix-landscape-split 时，传入 data.animate=true。先按组件的 items 槽位替换文字、数值与项目图片。保留各组件的局部对齐和遮挡顺序。

图上沿铺满，两组词向内靠近。让少量笔画藏进主体后方，保留识别所需的主笔。下方说明对准尖角。

### 换题自检

按内容选择目的明确的主动作，复用构图关系并更换成用户的主题。避免把整页做成一张图片。以 1280 × 720 为坐标基准，按比例调整动画距离。播放时检查首帧、中段、终态，核对真实放映和可编辑性。
