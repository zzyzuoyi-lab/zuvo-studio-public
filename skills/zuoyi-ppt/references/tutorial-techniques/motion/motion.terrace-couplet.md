---
id: motion.terrace-couplet
title: 立景展笺
category: motion
page_types: [cover, chapter]
tasks: [new_deck, new_slides, motion_polish]
sources: [zuoyi-ppt@T105]
status: implemented
summary: 由下往上铺开透视台，主体保持直立。两边各三列竖文从内向外成对展开，避开主体轮廓。
---

# 立景展笺

## 复现与迁移（v2）

### zuoyi-ppt 观察

由下往上铺开透视台，主体保持直立。两边各三列竖文从内向外成对展开，避开主体轮廓。

### 设计规则

使用组合 mix-landscape-stage 时，传入 data.animate=true。先按组件的 items 槽位替换文字、数值与项目图片。保留各组件的局部对齐和遮挡顺序。

分开主体和脚下地面。近景向后收，白鹤保持直立。山谷留白，书法在鹤后，左右各三列竖文避开羽缘。

### 换题自检

按内容选择目的明确的主动作，复用构图关系并更换成用户的主题。避免把整页做成一张图片。以 1280 × 720 为坐标基准，按比例调整动画距离。播放时检查首帧、中段、终态，核对真实放映和可编辑性。
