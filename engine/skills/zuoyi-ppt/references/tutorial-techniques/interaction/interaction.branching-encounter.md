---
id: interaction.branching-encounter
title: 分支互动 · 限时连击
category: interaction
summary: 开场进入抉择，失败回到检查点，倒计时内按顺序作答触发下一场。
page_types: [overview, navigation, challenge]
tasks: [new_deck, new_slides, redesign, motion_polish, visual_polish]
sources: [T050@00:07-01:42, zuoyi-ppt@T124]
status: implemented
needs: [link]
---

## 何时用 / 不用

开场进入抉择，失败回到检查点，倒计时内按顺序作答触发下一场。 内容过密或主体被裁断时，先重新选择画面和文字位置。

## 复现与迁移（v2）

**T050 观察**　00:07–01:42，开场进入抉择，失败回到检查点，倒计时内按顺序作答触发下一场。

**设计规则**　先列出状态和跳转表，给每一页稳定 ID。用原生 link.slide 分流，设置 advanceClick 为 false 防止空白点击误跳。按键通过 link.key 绑定方向键、A、B 或 1–9。倒计时到期会翻到物理下一页，将失败页排在对应关卡之后。

## zuoyi-ppt 执行步骤

在 Studio 和离线网页验证键盘及点击。PowerPoint 用可点击图形。测试错键、超时、重试、两条结局、返回。全片共享一个层级、动线和按钮位置，命中时只更新反馈区域。

## 质量检查

**换题自检**　列出状态图，逐条验证每个可达状态、错误输入、超时和返回。操作前后需保持热区稳定。

把入场、中间、结束放在一起核对。使用真实画面复查出血、文字与主体的接触关系。另测导出后的触发顺序。
