---
id: motion.slice-territory
title: 扇面与分区
category: motion
page_types: [content, process]
tasks: [new_deck, new_slides, motion_polish]
sources: [zuoyi-ppt@T110]
status: implemented
summary: 左侧先揭开扇区再亮出比例，右侧分区按水平位置依次点亮，末尾再给出图例与结论。
---

# 扇面与分区

## 复现与迁移（v2）

### zuoyi-ppt 观察

左侧先揭开扇区再亮出比例，右侧分区按水平位置依次点亮，末尾再给出图例与结论。

### 设计规则

使用组合 mix-compare 时，传入 data.animate=true。先按组件的 items 槽位替换文字、数值与项目图片。保留各组件的局部对齐和遮挡顺序。

上方先交代整体数量，下面共用一个底板。左侧看三组占比，右侧看分区和五档图例。两个醒目的尾字分别提炼数量与范围。

### 换题自检

按内容选择目的明确的主动作，复用构图关系并更换成用户的主题。避免把整页做成一张图片。以 1280 × 720 为坐标基准，按比例调整动画距离。播放时检查首帧、中段、终态，核对真实放映和可编辑性。
