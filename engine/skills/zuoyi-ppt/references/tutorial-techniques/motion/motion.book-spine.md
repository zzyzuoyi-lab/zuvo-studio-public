---
id: motion.book-spine
title: 书脊对开
category: motion
page_types: [content, process]
tasks: [new_deck, new_slides, motion_polish]
sources: [zuoyi-ppt@T109]
status: implemented
summary: 从书脊往两边展开两张画页，注解逐行跟进。先见近岸，再见远岸。
---

# 书脊对开

## 复现与迁移（v2）

### zuoyi-ppt 观察

从书脊往两边展开两张画页，注解逐行跟进。先见近岸，再见远岸。

### 设计规则

使用组合 mix-fold 时，传入 data.animate=true。先按组件的 items 槽位替换文字、数值与项目图片。保留各组件的局部对齐和遮挡顺序。

用书脊和页影把两张照片接成一本打开的画册，右侧窄栏按顺序解释两页之间的关系。

### 换题自检

按内容选择目的明确的主动作，复用构图关系并更换成用户的主题。避免把整页做成一张图片。以 1280 × 720 为坐标基准，按比例调整动画距离。播放时检查首帧、中段、终态，核对真实放映和可编辑性。
