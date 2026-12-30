<p align="center">
  <img src="docs/media/zuvo-studio.svg" width="84" height="84" alt="Zuvo Studio">
</p>

<h1 align="center">Zuvo Studio</h1>

<p align="center">
  <strong>和 AI 在同一份 PPT 上创作</strong><br>
  开源 PPT 编辑器，支持逐页排版、框选改稿和交互放映。导出的 PPTX 可在 PowerPoint 中继续编辑。
</p>

<p align="center"><strong>简体中文</strong> &nbsp;|&nbsp; <a href="README.en.md">English</a></p>

<p align="center">
  <a href="#下载与安装">下载</a> ·
  <a href="#快速上手">快速上手</a> ·
  <a href="#核心功能">核心功能</a> ·
  <a href="#作品预览">作品预览</a> ·
  <a href="#接入-ai">接入 AI</a> ·
  <a href="#放映与导出">放映与导出</a> ·
  <a href="#开发与集成">开发与集成</a> ·
  <a href="#许可与反馈">许可</a>
</p>

<p align="center">
  <a href="https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/latest"><img src="https://img.shields.io/github/v/release/zzyzuoyi-lab/zuvo-studio-public?label=release&amp;color=7357cf" alt="最新版本"></a>
  <a href="#下载与安装"><img src="https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-2673c7" alt="Windows 10 / 11 x64"></a>
  <a href="#下载与安装"><img src="https://img.shields.io/badge/Lite-Node.js%2020%2B-35866b" alt="Lite · Node.js 20+"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-4963a7" alt="MIT"></a>
  <a href="https://github.com/zzyzuoyi-lab/zuvo-studio-public/stargazers"><img src="https://img.shields.io/github/stars/zzyzuoyi-lab/zuvo-studio-public?style=flat&amp;color=b46b18" alt="GitHub 星标"></a>
  <a href="https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases"><img src="https://img.shields.io/github/downloads/zzyzuoyi-lab/zuvo-studio-public/total?label=downloads&amp;color=137d84" alt="发布文件下载量"></a>
</p>

<p align="center">
  <a href="https://zzyzuoyi-lab.github.io/zuvo-studio-public/"><img src="docs/media/zuvo-preview.webp" width="100%" alt="播放《一句话，十页 PPT》，看 Zuvo Studio 如何制作一份介绍 B 站的演示文稿"></a>
</p>

<p align="center">
  <a href="https://zzyzuoyi-lab.github.io/zuvo-studio-public/"><strong>▶ 一句话，十页 PPT</strong></a> · 44 秒 · 1080p60 · 实机录屏，创作过程已加速<br>
  <a href="https://raw.githubusercontent.com/zzyzuoyi-lab/zuvo-studio-public/gh-pages/Zuvo-Studio-10-Slides.mp4">下载视频</a> · <a href="THIRD_PARTY_NOTICES.md#demo-credits">画面署名</a>
</p>

## 下载与安装

[1.3.8 更新说明](docs/releases/v1.3.8.md) · 接入 Antigravity CLI，新增应用内更新，修复快速切换作品时的连接状态显示。使用 1.3.7 及更早版本的用户请先手动升级一次。

第一次在 Windows 上使用，推荐 **[下载安装版](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/Zuvo-Studio-1.3.8-Setup-x64.exe)**。想把项目和软件放在同一个文件夹，选便携版。习惯在浏览器里编辑，选 Lite 版。

| [v1.3.8](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/tag/v1.3.8) | 运行环境 | 如何启动 |
| --- | --- | --- |
| [Windows 安装版 · EXE](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/Zuvo-Studio-1.3.8-Setup-x64.exe) | Windows 10 / 11 x64，内置 Node.js | 安装后从开始菜单打开 Zuvo Studio |
| [Windows 便携版 · ZIP](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/Zuvo-Studio-1.3.8-Windows-x64.zip) | 同安装版，工作区随目录保存 | 完整解压，双击 `Start Zuvo Studio.cmd` |
| [Lite 浏览器版 · ZIP](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/Zuvo-Studio-1.3.8-Lite.zip) | Node.js 20+ 和现代浏览器 | 完整解压，在 Windows 上双击 `Start Zuvo.cmd` |

桌面版需要 .NET Framework 4.8 和 WebView2。Windows 程序尚未签名，请用 [SHA256SUMS.txt](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/SHA256SUMS.txt) 核对下载文件。升级前请退出 Studio，备份 `Workspace`，再按[迁移说明](desktop/windows/README.md#upgrade-checks)操作。

[全部版本与更新记录](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases) · [从源码启动](#开发与集成)

## 快速上手

1. **打开一份文稿。** 新建项目，或导入已有的 PPTX。导入会创建独立项目。顶栏的「中文 / EN」可以切换界面语言。
2. **做好第一页。** 在「设计库 → 静态技法」里插入一张示例页，双击改标题，换上自己的图片。这一步无需连接模型。
3. **试一次局部改稿。** [连接 AI](#接入-ai) 后，框选标题和图片，把修改要求发到右侧。可以边看边补充要求，在「历史」里逐项撤销。
4. **检查成品。** 按 `F5` 放映，按 `Esc` 回到画布。在「导出」里做 PPT 质量审查，再把 PPTX 交给同事继续编辑。

例如，选中一张图表后可以这样改稿。

> 把这张图改成横向条形图，给长标签留出空间。突出订单量最高的市场，保留原来的数据、单位、顺序和入场动画。

## 核心功能

| 在同一份文稿里 | 可以做什么 |
| --- | --- |
| **与 AI 协作** | 从主题、附件或现有页面开始，实时查看选图和排版。选中一个对象或一组对象，指定要改的范围。 |
| **精修画布** | 直接修改文字、形状、表格和图片。锁定已定稿的元素，查看某一步影响了哪些对象，再决定是否撤销。 |
| **复用设计** | 设计库内置 81 组版式和 76 个独立组件。可以插入整页，也可以只取一组图文。[设计社区](docs/design-hub/README.md)支持把自己的文稿做成可替换内容的模板。 |
| **编排动画** | 从 65 项技法、68 个示例作品中找灵感。在时间线上调整顺序、延迟和触发对象，预览页面转场与点击导航。 |
| **制作图表** | 粘贴 Excel 数据或导入 XLSX、CSV、TSV。12 种图表搭配 5 套主题，双击即可修改数据，全稿可统一换主题。 |

### 同一组数据，两种讲法

![六个市场的订单量。左图比较各市场与平均值的距离，右图突出前两名的差距。](docs/charts/market-orders.svg)

左图用均值线回答「哪些市场高于平均水平」，右图标出「第一名领先多少」。修改示例数据后，标注会随之重算。导出 PPTX 后，可在 PowerPoint 的「图表设计 → 编辑数据」里打开内嵌工作簿。[图表操作与兼容说明](docs/guide.md#charts-图表库)

## 作品预览

这些页面来自随软件安装的设计库。搜索作品名即可预览动画，在「用我的内容编排」中换上自己的主题和素材。

<table>
  <tr>
    <td width="50%" align="center">
      <img src="previews/showcase/t041.jpg" width="100%" alt="双城舞台"><br>
      <strong>双城舞台</strong><br>用平滑切换衔接日落与夜景
    </td>
    <td width="50%" align="center">
      <img src="previews/showcase/t105.jpg" width="100%" alt="山水之间"><br>
      <strong>山水之间</strong><br>把题字、仙鹤与山景分层排版
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="previews/showcase/t009-tide.jpg" width="100%" alt="潮汐观测站"><br>
      <strong>潮汐观测站</strong><br>用刻度和读数展示潮位变化
    </td>
    <td width="50%" align="center">
      <img src="previews/showcase/t116.jpg" width="100%" alt="循光入山"><br>
      <strong>循光入山</strong><br>点击圆形缩略图切换三个场景
    </td>
  </tr>
</table>

## 接入 AI

手动编辑、浏览内置案例和放映都可以在本机完成。要让 AI 参与制作，在右侧顶部选择助手。

| 方式 | 准备工作 | 连接后 |
| --- | --- | --- |
| **Codex** | 安装并登录 Codex CLI | 点「连接 Codex」。连接测试会单独发出一次简短的模型请求，不附带文稿。 |
| **DeepSeek Harness** | 登录本机 Harness 桌面账号 | 选择 DeepSeek Harness 并连接。账号不可用时会提示登录，不会自动切到密钥计费。 |
| **WorkBuddy CLI** | 安装 `codebuddy` 或含该命令的 WorkBuddy | 点「连接」，按需在官方页面授权。可以先发「你好」验证回复，再提交改稿要求。 |
| **豆包 CLI** | 安装独立的 `doubao` 命令 | 点「连接」，未登录时在 Studio 扫码。已有登录可直接核验。 |
| **Antigravity CLI** | 安装 Google 的 `agy` 命令 | 选择 Antigravity 并连接。可查询 Gemini 额度和测试工具调用，工具测试会消耗模型额度。 |
| **API Key** | 提供兼容 Chat Completions 工具调用的服务地址、密钥和模型 | 先核对服务地址，再测试连接。查看模型给出的修改预览，确认后应用。 |

**数据与费用。** Studio 服务默认只监听 `127.0.0.1`。文稿、素材和历史记录保存在本机。交给 AI 的任务会按需向所选服务发送内容，模型请求可能计费。请只关联允许模型读取的文件夹，提交问题时不要附上密钥、`.zppt` 或私人文稿。[连接与数据说明](docs/guide.md#模型与数据)

## 放映与导出

| 交付目标 | 推荐格式 | 注意事项 |
| --- | --- | --- |
| 交给同事改稿 | **PPTX** | 保留可编辑的文字、形状、表格、原生图表和支持的动画。导出后可回读核对对象及动画时序。 |
| 打开即放映 | **PPSX** | 在目标电脑上用 PowerPoint 复核字体、转场和触发顺序。 |
| 分享静态页面 | **PDF** | 使用本机 Chrome 或 Edge 渲染，视频显示封面或首帧。 |
| 在浏览器离线演示 | **HTML** | 用现代浏览器打开，包含放映所需内容，不含工作区字体和编辑历史。 |
| 提取正文 | **TXT** | 只取文字，方便校对和再利用。 |

讲者备注不会随文稿导入或导出。不同播放环境可能改变字形、图表标注和复杂动画。Windows 上安装桌面版 PowerPoint 后，可在「PPT 质量审查」中对比实际渲染与 Studio 画布。

## 开发与集成

使用 Node.js 20 或更高版本，从源码启动本地工作区。

```bash
git clone https://github.com/zzyzuoyi-lab/zuvo-studio-public.git
cd zuvo-studio-public
npm ci --no-bin-links
npm start
```

打开 [本地编辑器](http://127.0.0.1:4317)。在仓库根目录另开终端运行 `npm test`。构建 Windows 客户端请参阅[打包说明](desktop/windows/README.md#rebuild)。

- [编辑器](studio/)与[本地服务](src/server.js)共用一份[文稿模型](src/runtime/deck.js)。手动编辑和 AI 操作都写入同一份历史。
- 外部助手可以通过 [CLI](bin/zppt.js) 或 [MCP](src/mcp.js) 接入。仓库提供 [MCP 配置](.mcp.json)、[zuoyi-ppt Skill](skills/zuoyi-ppt/SKILL.md) 和 [Codex 配置示例](docs/guide.md#mcp-接入)。
- 深入了解[使用指南](docs/guide.md)、[Windows 源码版快速开始](docs/windows/QUICK_START.md)、[动画技法索引](skills/zuoyi-ppt/references/tutorial-techniques/INDEX.md)和[图表设计](docs/charts/design.md)。

## 许可与反馈

原创源代码和随附软件文档采用 [MIT 许可证](LICENSE)。第三方组件、字体和图片保留各自的许可。宣传片、配乐与预览画面不在软件的 MIT 许可范围内。详见[第三方说明](THIRD_PARTY_NOTICES.md)。

欢迎在 [GitHub Issues](https://github.com/zzyzuoyi-lab/zuvo-studio-public/issues) 反馈问题或建议。报告问题时，请附上版本、运行环境、复现步骤和脱敏后的截图。
