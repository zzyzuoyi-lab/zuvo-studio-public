---
id: motion.photo-deal
title: 相纸分展
category: motion
page_types: [content, process]
tasks: [new_deck, new_slides, motion_polish]
sources: [zuoyi-ppt@T113]
status: implemented
summary: 中间相纸先落稳，两侧相纸由中心向外滑开。内层比外层早到，图与边框同速。
---

# 相纸分展

## 复现与迁移（v2）

### zuoyi-ppt 观察

中间相纸先落稳，两侧相纸由中心向外滑开。内层比外层早到，图与边框同速。

### 设计规则

使用组合 mix-slip-stack 时，传入 data.animate=true。先按组件的 items 槽位替换文字、数值与项目图片。保留各组件的局部对齐和遮挡顺序。

五张材料沿中心轴展开，两侧略向外倾，边缘形成扇面。中间那一张最后放，作为选中的主图。

### 换题自检

按内容选择目的明确的主动作，复用构图关系并更换成用户的主题。避免把整页做成一张图片。以 1280 × 720 为坐标基准，按比例调整动画距离。播放时检查首帧、中段、终态，核对真实放映和可编辑性。
