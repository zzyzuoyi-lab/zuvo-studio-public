---
id: transition.lens-rail
title: 移环换景
category: transition
page_types: [gallery, chapter]
tasks: [new_deck, new_slides, motion_polish]
sources: [zuoyi-ppt@T116]
status: implemented
summary: 三幅小景固定在同一基线上，点任一景，描边圆环沿图窗滑动，大图和题注同步换景。首景也设置平滑，支持来回点选。
---

# 移环换景

## 复现与迁移（v2）

### zuoyi-ppt 观察

三幅小景固定在同一基线上，点任一景，描边圆环沿图窗滑动，大图和题注同步换景。首景也设置平滑，支持来回点选。

### 设计规则

同一组每一张都用 940 毫秒 morph。小图固定位置，给活动描边和指针分别设置跨页相同的 morph 键，各目的地铺独立可点击区域。主图之间交叉溶解，首张不叠进入动画。实测三组目标的双向跳转。

### 换题自检

按内容选择目的明确的主动作，复用构图关系并更换成用户的主题。避免把整页做成一张图片。以 1280 × 720 为坐标基准，按比例调整动画距离。播放时检查首帧、中段、终态，核对真实放映和可编辑性。
