<p align="center">
  <a href="https://zzyzuoyi-lab.github.io/zuvo-studio-public/works.html"><img width="100%" src="docs/media/portfolio/cover-zh.webp" alt="Zuvo Studio · 和 AI 在同一份 PPT 上创作。点击播放 30 秒作者作品集"></a>
</p>

<p align="center">
  <strong>中文</strong> · <a href="README.en.md">English</a> · <a href="#下载与安装"><strong>下载</strong></a> · <a href="https://zzyzuoyi-lab.github.io/zuvo-studio-public/">44 秒教程</a> · <a href="docs/guide.md">使用指南</a>
</p>

**Zuvo Studio** 是一款开源 PPT 编辑器。从一句话或一份已有的 PPTX 开始，看 AI 逐页选图、排版。想保留构图、只改标题？直接框选标题，说出要求，或双击自己改。导出后，文字、形状和原生图表仍能在 PowerPoint 里编辑。

**用户交流 QQ 群** `1135698235` · 搜索群号申请加入

[作品](#作品预览) · [上手](#快速上手) · [功能](#核心功能) · [接入 AI](#接入-ai) · [导出](#放映与导出) · [开发](#开发与集成)

## 作品预览

放映时，除了翻页还能做什么？我用 Studio 做了三份 PPT，试了实拍题字、现场试算和互动故事。点击作品名就能从对应片段看起。

[▶ 30 秒作品集](https://zzyzuoyi-lab.github.io/zuvo-studio-public/works.html) · [下载 MP4 · 1080p](https://zzyzuoyi-lab.github.io/zuvo-studio-public/studio-reel.mp4) · [画面署名](THIRD_PARTY_NOTICES.md#portfolio)

### [西湖 · 水上行](https://zzyzuoyi-lab.github.io/zuvo-studio-public/works.html#lake)　`00:00`

船一直在走。湖面上的题字先淡出，细线再依次指向飞檐、远山。等船划进花影，文字就让到画面左侧。

<p>
  <img width="49%" src="docs/media/portfolio/lake.webp" alt="西湖水上行开场，飞檐与石塔框住湖上的船">
  <img width="49%" src="docs/media/portfolio/blossom.webp" alt="花影一幕，摇橹船从花树下经过，题字沿左侧竖排">
</p>

### [海运 · 运价试算](https://zzyzuoyi-lab.github.io/zuvo-studio-public/works.html#shipping)　`00:10`

**每单少收 8 元，一个月要多接几单才能赚回来？** 试着把单价从 128 元调到 120 元，再拖动销量滑块。按这份样例的成本，多接 **178 单**，月利润就从 27,000 元回到 35,010 元。

<p>
  <img width="49%" src="docs/media/portfolio/freight.webp" alt="一艘货轮从立体标题旁驶过，点击开始试算进入计算器">
  <img width="49%" src="docs/media/portfolio/result.webp" alt="单价 120 元，销量 1,178 件，单位成本 75 元，月利润 35,010 元">
</p>

### [月背电台 · 零号回声](https://zzyzuoyi-lab.github.io/zuvo-studio-public/works.html#lunar)　`00:20`

“地球，地球……能听见我吗？” 接听呼叫，记住雷达闪烁的四个方向，再按顺序点亮它们。选错了可以重试，找到信号就能继续为中继站供电。

<p>
  <img width="49%" src="docs/media/portfolio/lunar.webp" alt="月背电台的宇航员、收音机和接听呼叫按钮">
  <img width="49%" src="docs/media/portfolio/pulse.webp" alt="雷达上出现方向脉冲，观众需要记住顺序并选择方位">
</p>

短片记录了实际放映过程。想让观众亲自拖动或选择路线，制作时可以用「交互」添加试算和跳转，再[导出离线网页或交互包](#放映与导出)。

<details>
<summary>再看四个随 Studio 安装的设计库示例</summary>

在设计库搜索下方作品名即可预览动画。选择「用我的内容编排」，换成自己的主题和素材。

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

</details>

## 下载与安装

[1.3.8 更新说明](docs/releases/v1.3.8.md) · 新增 Antigravity CLI 和应用内更新。1.3.7 及更早版本需先手动升级一次。DSH 插件用户请在原插件市场检查更新。

第一次在 Windows 上使用，推荐 **[下载安装版](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/Zuvo-Studio-1.3.8-Setup-x64.exe)**。想把项目和软件放在同一个文件夹，选便携版。习惯在浏览器里编辑，选 Lite 版。

| [v1.3.8](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/tag/v1.3.8) | 运行环境 | 如何启动 |
| --- | --- | --- |
| [Windows 安装版 · EXE](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/Zuvo-Studio-1.3.8-Setup-x64.exe) | Windows 10 / 11 x64，内置 Node.js | 安装后从开始菜单打开 Zuvo Studio |
| [Windows 便携版 · ZIP](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/Zuvo-Studio-1.3.8-Windows-x64.zip) | 同安装版，工作区随目录保存 | 完整解压，双击 `Start Zuvo Studio.cmd` |
| [Lite 浏览器版 · ZIP](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/Zuvo-Studio-1.3.8-Lite.zip) | Node.js 20+ 和现代浏览器 | 完整解压，在 Windows 上双击 `Start Zuvo.cmd` |

桌面版需要 .NET Framework 4.8 和 WebView2。Windows 程序尚未签名，请用 [SHA256SUMS.txt](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/download/v1.3.8/SHA256SUMS.txt) 核对下载文件。升级前请退出 Studio，备份 `Workspace`，再按[迁移说明](desktop/windows/README.md#upgrade-checks)操作。

[全部版本与更新记录](https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases) · [从源码启动](#开发与集成)

## 快速上手

**[▶ 一句话，十页 PPT](https://zzyzuoyi-lab.github.io/zuvo-studio-public/)** · 44 秒实机演示。从输入需求、挑选开场到逐页排版，再看成品放映。创作过程已加速。

<details>
<summary>展开视频预览与下载</summary>

<a href="https://zzyzuoyi-lab.github.io/zuvo-studio-public/"><img src="docs/media/zuvo-preview.webp" width="100%" alt="实机演示，输入一句话制作十页介绍 B 站的 PPT"></a>

[下载演示视频 · 1080p60](https://raw.githubusercontent.com/zzyzuoyi-lab/zuvo-studio-public/gh-pages/Zuvo-Studio-10-Slides.mp4) · [画面署名](THIRD_PARTY_NOTICES.md#demo-credits)

</details>

1. **新建或导入。** 打开一个空白项目，或者导入已有的 PPTX。Studio 会为导入的文件单独建立项目。
2. **先做一页。** 在「设计库 → 静态技法」里插入示例，双击标题，换上自己的图片。这一步无需模型账号。
3. **试试局部改稿。** [连接 AI](#接入-ai)，框选想改的对象，把要求发到右侧。例如「把标题移到湖面上方的留白里。保留船的位置和题字的入场顺序。」
4. **放映和交付。** 按 `F5` 放映，按 `Esc` 回到画布。在「导出」里运行 PPT 质量审查，然后选择[交付格式](#放映与导出)。

## 核心功能

| 制作时 | 可以这样用 |
| --- | --- |
| **和 AI 一起改稿** | 用主题、附件或现有页面起稿。锁定已定稿的元素，框选要调整的部分，在「历史」里查看改动、逐步撤销。 |
| **复用版式** | 设计库提供 81 组版式和 76 个独立组件。插入整页或取一组图文，也可以在 [Design Hub](docs/design-hub/README.md) 把自己的文稿做成模板。 |
| **编排动画** | 从 65 项技法、68 个示例作品中选效果，在时间线上调整顺序、延迟和触发对象，预览页面转场。 |
| **让画面动起来** | 选取全屏视频的封面帧，安排题字轮流出现。通过页面跳转让观众选择路线，用滑块实时试算。[视频与交互指南](docs/guide.md#视频与交互) |
| **制作原生图表** | 粘贴 Excel 数据，或导入 XLSX、CSV、TSV。用 12 种图表和 5 套主题组合出适合当前页面的样式。 |

### 从订单排名看到市场份额

![同一组订单数据，左边用条形图比较六个市场，右边用环形图展示各市场份额。北区 8.6 万件，占 24.4%。](docs/media/portfolio/data-zh.webp)

北区比东区多 **1.4 万件**，但它在全部 **35.2 万件**订单中只占 **24.4%**。左边看差距，右边看份额。

两图均由 Studio 的「科技未来」主题渲染，配色经过调整。打开「图表」，选择横向条形图，保留示例数据，再切换为环形图即可比较。双击图表改数值，或导出 PPTX 后在 PowerPoint 的「图表设计 → 编辑数据」中打开内嵌工作簿。[图表操作与兼容说明](docs/guide.md#charts-图表库)

## 接入 AI

在右侧面板顶部选择助手。手动编辑、浏览内置案例和放映均可在本机完成，无需连接 AI。文稿助手与生图服务可以分开配置。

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
| 现场拖动滑块、实时试算 | **交互包 · ZIP** | Windows 桌面版校验通过后导出，解压打开 `Show.html`。配有桌面版 PowerPoint 和 WebView2 时也可启动 `ZuvoPlayer.exe`。普通 PPTX 保留原生链接，试算只显示初始值。 |
| 提取正文 | **TXT** | 只取文字，方便校对和再利用。 |

讲者备注不会随文稿导入或导出。不同播放环境可能改变字形、图表标注和复杂动画。Windows 上安装桌面版 PowerPoint 后，可在「PPT 质量审查」中对比实际渲染与 Studio 画布。

## 开发与集成

<details>
<summary>从源码启动 Studio，接入 CLI、MCP 和 Skill</summary>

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

</details>

## 许可与反馈

<p>
  <a href="https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases/latest"><img src="https://img.shields.io/github/v/release/zzyzuoyi-lab/zuvo-studio-public?label=release&amp;color=7357cf" alt="最新版本"></a>
  <a href="https://github.com/zzyzuoyi-lab/zuvo-studio-public/stargazers"><img src="https://img.shields.io/github/stars/zzyzuoyi-lab/zuvo-studio-public?style=flat&amp;color=b46b18" alt="GitHub 星标"></a>
  <a href="https://github.com/zzyzuoyi-lab/zuvo-studio-public/releases"><img src="https://img.shields.io/github/downloads/zzyzuoyi-lab/zuvo-studio-public/total?label=downloads&amp;color=137d84" alt="发布文件下载量"></a>
</p>

原创源代码和随附软件文档采用 [MIT 许可证](LICENSE)。第三方组件、字体和图片保留各自的许可。宣传片、配乐、作品短片与预览画面不在软件的 MIT 许可范围内。详见[第三方说明](THIRD_PARTY_NOTICES.md)。

想晒作品、讨论动效或交流模板，在 QQ 搜索群号 **`1135698235`** 申请加入 Zuvo Studio 用户交流群。

欢迎在 [GitHub Issues](https://github.com/zzyzuoyi-lab/zuvo-studio-public/issues) 反馈问题或建议。报告问题时，请附上版本、运行环境、复现步骤和脱敏后的截图。