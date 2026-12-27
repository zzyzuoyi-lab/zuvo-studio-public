---
id: motion.corner-converge
title: 四角入画
category: motion
page_types: [cover, chapter]
tasks: [new_deck, new_slides, motion_polish]
sources: [zuoyi-ppt@T101]
status: implemented
summary: 保持画心稳定。梅枝、飞鸟和两岸芦苇从四个画外角落错时斜入，两侧题字从外向内显露，印章最后落下。
---

# 四角入画

## 复现与迁移（v2）

### zuoyi-ppt 观察

保持画心稳定。梅枝、飞鸟和两岸芦苇从四个画外角落错时斜入，两侧题字从外向内显露，印章最后落下。

### 设计规则

在画布内先排好终态。四角各用一个独立 drift，方向依次为 down-right、down-left、up-right、up-left。距离按横纵两轴分别计算，在 8 至 640 像素内保证起点完全越过画布边缘。220 至 620 毫秒错峰起步，约 1.5 秒减速入画。固定中景，文字分为两半对向擦除显现。

### 换题自检

按内容选择目的明确的主动作，复用构图关系并更换成用户的主题。避免把整页做成一张图片。以 1280 × 720 为坐标基准，按比例调整动画距离。播放时检查首帧、中段、终态，核对真实放映和可编辑性。
