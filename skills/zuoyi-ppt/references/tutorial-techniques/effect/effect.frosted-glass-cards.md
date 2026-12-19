---
id: effect.frosted-glass-cards
title: 毛玻璃卡片（虚化背景 + 背景填充卡片）
category: effect
summary: 幻灯片背景用虚化 70 的同一张图，页面上放清晰原图，圆角卡片用幻灯片背景填充显示虚化画面，再叠白色 90 % 透明层，得到对齐的磨砂玻璃卡片。
page_types: [content, cards, summary, cover]
tasks: [new_deck, new_slides, redesign, visual_polish]
sources: [T007@0:08-0:53]
status: implemented
needs: []
---

## 何时用 / 不用

- 用：3–5 个并列要点放在一张氛围照片上；要可读又不想用实色卡片挡住照片。
- 不用：照片本身很杂乱（虚化后仍花）；要点 > 5 个。

## PowerPoint 原版步骤（T007，参数已核对画面）

1. 原图铺满；复制一份 → 艺术效果 虚化，半径 70 → 剪切 → 设置背景格式 → 图片或纹理填充 → 剪贴板。
2. 圆角矩形 7.7×10.5 cm → 幻灯片背景填充，无线条。
3. 复制 → 白色，透明度 90 % → 两者居中对齐 → Ctrl+G。
4. 复制 3 份 → 横向分布 → 放文字和图标。

## 复现与迁移（v2） · 四块玻璃一起浮起

- **T007 观察**　在 30 fps 画面下方取四块不含字的纹理区，四列的局部清晰度（拉普拉斯方差）都在第 114–116 帧降到原来的两成以下。成片里读到的是同一拍。这个指标不能反推模糊半径。
- **设计规则**　背景放虚图、前景铺同裁切的清晰图，卡片以 slide-bg 取回背景。卡片、边、文字一起移动，卡之间同拍。要换成两块竖窗，只改取样轮廓，整页两张图仍共用同一个裁剪变换。
- **换题自检**　把四季总结改成两站气象对照，让地形线穿过窗边。一旦窗内的山脊在终帧错位，先查两层裁剪。正文也糊了就把文字移到窗口上层。

## zuoyi-ppt 执行步骤

1. 虚化图：zuoyi-ppt 没有图片艺术效果，agent 在本机对原图做高斯模糊后上传为资产：σ ≈ 原图宽 1.5 %（1920 px 图 → σ 28，≈ PowerPoint 虚化 70）。例：`python -c "from PIL import Image,ImageFilter; Image.open('a.jpg').filter(ImageFilter.GaussianBlur(28)).save('a-blur.jpg')"`，再 `zppt asset`。
2. `add_slide{background:{image:<虚化图>, color:<主色调>}}`；清晰原图 `image` 铺满 1280×720（与背景同比例，位置才对得上）。
3. 每张卡：`roundRect` `radius:18`，`fill:'slide-bg'`；同尺寸白叠层 `fill:'FFFFFF'`，`opacity:0.1`，`lineColor:'FFFFFF'`，`lineWidth:0.75`；用 `group` 绑定卡片与文字。
4. 尺寸：原版 7.7×10.5 cm（291×397 px）；4 张放进 1280 宽时按 0.9 缩放为 262×360，间距 32。
5. 入场：每张卡一组 `rise` 700，卡与卡之间 with 120。

复现：`docs/learning/ppt-tutorials/reproduction/build-batch1.mjs` 第 s10 页（项目 tut-b1，计划 dp_adcdefd00c 四态全部 verified）。

## 降级（缺条件时）

- 不能预处理图片时：卡片 `fill:'FFFFFF'`，`opacity:0.16` + 细白边（半透明白卡，没有磨砂感），记录降级。

## 参数与选择规则

- 虚化半径越大越干净：PowerPoint 虚化 60–80；渲染时高斯模糊 σ ≈ 页宽 1.2–1.8 %。
- 白叠层不透明度 0.08–0.15；超过 0.2 会变灰。
- 卡片圆角 = 卡宽 6 %（≈ 18 px），符合「copper」档圆角。

## 质量检查

- 卡片里画面与外面画面位置连续（只是模糊程度不同）。
- 正文对比度 ≥ 4.5:1；不够就加暗或加厚白层。

## 常见失败

- 清晰原图被删或尺寸不同 → 卡片里的虚化图与外面不对齐。
- 用「透明白卡」代替 → 没有磨砂感（这是降级方案，不是本 Recipe）。

## 实现状态

implemented：背景图片 + 幻灯片背景填充（APP-019）；虚化由 agent 本机预处理（软件内没有 image.blur）。未验证：PowerPoint 实际播放。
