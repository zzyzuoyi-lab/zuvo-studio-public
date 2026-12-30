<p align="center"><img src="assets/icon.png" width="68" alt="Zuvo Studio"></p>

# Zuvo Studio for DeepSeek Harness

在 Harness 里描述演示需求，在本机画布上调整文字、图片和图表，再导出可编辑的 PowerPoint。插件自带 Zuvo Studio 1.3.9 的编辑器和制作引擎，无需另装 Zuvo Studio。桌面安装版和 Lite 版见[主分支](https://github.com/zzyzuoyi-lab/zuvo-studio-public)。

[插件发现索引](https://raw.githubusercontent.com/zzyzuoyi-lab/zuvo-studio-public/harness/index.json) · [English](README.en.md)

![PowerPoint 实际渲染的稻尺设备拆解页，主图四周展示与实物对应的局部特写](assets/example-03.png)

## 安装

需要支持自定义插件索引的 DeepSeek Harness（>=0.2.2-rc.1，<0.3.0）。需要能安装 npm 依赖。预览和画面检查需要 Chrome、Edge 或 Chromium。制作与导出 PPTX 无需 Microsoft Office。

**通过发现页安装**

在「插件」中启用实验性的「自定义插件索引」，打开「发现」，添加下列索引源，选择 Zuvo Studio 并确认安装。

```text
https://raw.githubusercontent.com/zzyzuoyi-lab/zuvo-studio-public/harness/index.json
```

**从旧版更新**

插件 1.3.10 使用原有市场索引，内置 Studio 1.3.9 正式版引擎。已安装插件 1.3.9 的用户也可收到本次更新。已经添加该源的用户可以在 Harness 插件管理中检查更新。若使用旧的本地安装包，请在「发现」中选择同名插件。桌面 Studio 的 GitHub 下载页用于独立版应用。

制作模板时默认保留可见原文，支持逐页审核和预览下载进度。单页渲染卡住时会自动重试。开稿前会说明组件要求，艺术海报等作品可免除同页双组件检查。支持批量统一字体。独立版的 Antigravity 入口和应用更新由 Studio 管理，插件在 Harness 内更新。插件继续使用 Harness 的模型和计费设置。第三方生图密钥的跨重启加密保存功能仅在独立的 Windows 桌面版提供。设计社区默认连接云端，新成员需要管理员邀请码。内置 65 项技法和 68 个公开示例。新建整稿时，助手先在对话里补齐必要信息。导入、修改和内置示例不重复询问。导出默认采用文稿名，重名不会覆盖。可以在本机画布导入静态 HTML，再编辑和导出 PPTX。

按 Harness 提示重新加载插件，在新会话里试用。无需配置额外的模型服务或密钥。仅安装插件不会发起模型对话。Host 已选的模型和计费方式继续生效。

## 先试一份四页稿

> 用 Zuvo Studio 的 zuvo_deck 工具，action 选 demo，生成《稻尺》四页演示。把画布链接给我，逐页调用 zuvo_review 看预览，核对设备引线和保本点，最后用 zuvo_export 交付可编辑的 PPTX。

示例包括封面、工单流程、设备拆解和经营测算。内页可点击顶部栏目跳转。图像为概念插图，数据用于演算。

![稻尺示例封面，右侧为无人机与稻田](assets/example-01.png)

## 再用自己的材料

> 用 Zuvo Studio 为我的项目制作 8 页创新创业路演。请新建文稿，启用国赛模式，先按评委需要核对的事实安排各页。只从当前工作目录读取我指定的材料。关键数字缺失时标清假设，保留能修改的表格和图表。先给我看封面和技术页，等我确认再继续。

在同一个会话里继续说「把第 3 页的标题改短，保留主图与动画」即可要求局部修改。打开工具返回的本机画布链接可以直接编辑。手工修改后需要让助手重读最新版本。请在 Harness 对话中继续下达制作要求，无需从画布重复连接模型。

| 工具 | 用途 |
| --- | --- |
| `zuvo_deck` | 列出本会话文稿、新建、导入 PPTX、加载示例、读页、规划、撤销 |
| `zuvo_library` | 查询组件、动画、图表和构图，用 `schema` 查看参数。国赛稿经允许可按页读取公开参考 |
| `zuvo_asset` | 读取工作目录中的指定图片，或按需联网检索授权照片 |
| `zuvo_edit` | 每次修改一页，用修订号检查并发冲突。支持组件、原生对象和排版阶段 |
| `zuvo_review` | 返回预览、版面问题和配方核验结果。修改后请重新检查 |
| `zuvo_export` | 检查后生成 PPTX，在返回值的 `file` 中给出具体保存路径 |

### 文件与权限

- 每次会话都有独立的插件数据目录，位于 `$DSH_HOME/plugins-data/dsh-plugin-zuvo-studio/decks/`，默认根目录为 `~/.dsh`。插件按需启动绑定到 127.0.0.1 的本机画布，不读取另装的 Studio 工作区。不要对外转发本机链接。
- 宿主支持二进制文件写入时，成稿另存至当前工作目录。0.2.2-rc.1 会将成稿保存在插件会话的 `exports` 目录。按返回的路径打开，也可以在画布中点击导出。重名时请换名。长期保留的稿件建议另存至自己的文件夹。
- 图片与 PPTX 导入走 Harness 的文件接口。相对路径使用正斜杠。工具返回的文字和预览可能交给当前模型，请只使用有权处理的资料。联网找图和竞赛参考需在调用时明确启用。参考页来自本仓库的 [public 分支](https://github.com/zzyzuoyi-lab/zuvo-studio-public/tree/public/tingxing)，插件包不含这套参考图。
- 请只从信任的来源安装插件。插件在 Harness 宿主进程中运行，能够访问本机应用数据、启动本机预览浏览器和提供本机网页。桌面模型登录信息由 Harness 管理。
- 一般 PPTX 导入对复杂对象与特效的保留程度取决于源文件。浏览器预览与放映可能存在字体和动画差异，请在 PowerPoint 中复核最终效果。

### 卸载

```shell
dsh plugin --profile desktop remove dsh-plugin-zuvo-studio
```

卸载前请另存成稿。插件没有清除个人项目的卸载脚本。

## 开发与来源

`engine/` 是 [Zuvo Studio 公共版 v1.3.9](https://github.com/zzyzuoyi-lab/zuvo-studio-public/tree/v1.3.9) 运行所需的源码、技法、示例和字体。插件入口、工具和会话管理位于 `index.js` 与 `lib/`。可用 `npm ci --ignore-scripts`、`npm test`、`npm pack --ignore-scripts` 在独立目录测试和打包。主程序、示例与第三方素材的许可见 [LICENSE](LICENSE) 和 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
