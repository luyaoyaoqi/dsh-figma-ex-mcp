[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

# EX Mini Figma 桥接（DeepSeek Harness 插件）

把本机运行的 **EX Mini** 桌面端接入 **DeepSeek Harness（DSH）**，让智能体通过 MCP 直接读取和修改 EX Mini 里打开的 Figma 设计文件。

插件负责两件事：把 EX Mini 自带的本地端点 `http://127.0.0.1:3846/mcp` 接进 DSH，
以及**在 Figma 里绘制时的工作规则**（组件复用、颜色绑变量、字体走样式、切分读取、出图验收……）。
这些规则以开关形式暴露在插件的 `Config` 里，既能在插件详情页的「设置」标签点开关，也能在 profile 补丁里钉死。

---

## 它能做什么

接通后，智能体会拿到 **24 个工具**，统一以 `mcp__figma-ex-mcp__*` 为前缀。

**Figma 画布（14 个）**

| 工具 | 作用 |
| --- | --- |
| `figma_get_document_info` | 文档基础信息、页面列表、当前页子节点摘要、视口状态（可指定窗口 / 标签页） |
| `figma_get_node` | 按 nodeId 读完整属性、子层级、样式、可选 CSS |
| `figma_find_nodes` | 按类型 / 名称 / 文本内容查找节点 |
| `figma_get_selection` | 当前选区的位置、尺寸、样式、文本、Auto Layout |
| `figma_get_styles_and_variables` | 本地颜色 / 文本 / 效果样式与 Variables |
| `figma_list_fonts` | 可用字体家族与字重 |
| `figma_create_nodes` | 声明式创建节点树（Frame、Auto Layout、组件、SVG…） |
| `figma_modify_nodes` | 批量改位置、尺寸、填充、描边、圆角、阴影、文本、字体 |
| `figma_delete_nodes` | 删除节点 |
| `figma_arrange_nodes` | 克隆、移动、重排、编组、解组、布尔运算 |
| `figma_manage_pages` | 列出、切换、新建、重命名、删除页面 |
| `figma_set_selection_and_viewport` | 设置选中集合、滚动与缩放到选区 |
| `figma_export_image` | 导出 PNG / JPG / SVG / PDF；PNG/JPG 直接作为原生图片返回，也可指定 `savePath` 落盘 |
| `figma_eval` | 执行自定义异步脚本，直接调用 Figma Plugin API |

**EX Mini 客户端（10 个）**

| 工具 | 作用 |
| --- | --- |
| `ex_list_windows` / `ex_list_tabs` | 列出工作区窗口与标签页、分屏配对、标签分组 |
| `ex_control_tab` | 标签页行为：activate、close、reload、force_reload、stop、go_back、go_forward、go_home、pin、unpin、move、toggle_devtools、reopen_closed |
| `ex_control_window` | 窗口与面板：focus、show、hide、minimize、maximize、unmaximize、restore、center、toggle_fullscreen、set_fullscreen、set_bounds、close、toggle_sidebar、set_sidebar、open_settings |
| `ex_create_window` | 新建工作区窗口并指定 Figma URL |
| `ex_open_tab` | 打开 Figma 标签页或新建设计 / FigJam 文档 |
| `ex_manage_split` | 左右分屏打开、互换、取消分屏 |
| `ex_manage_tab_groups` | 标签分组的增删改查与配色、折叠 |
| `ex_get_settings` / `ex_update_settings` | 读取与修改 EX Mini 应用设置 |

> **定向到指定窗口 / 标签页**：所有 `figma_*` 工具都接受可选的 `windowId` 与 `tabId`，
> 可以作用于 EX Mini 中**指定窗口的指定标签页**，而不只是当前聚焦的那一个。
>
> **工具列表会热更新**：EX Mini 的 MCP 服务端声明了 `tools.listChanged`，
> EX Mini 自身升级带来的工具增减会实时同步给 DSH——**本插件是纯配置，无需随之升级**。
> 本文档对齐 EX Mini 0.1.41（MCP 服务端 `Figma-EX-MCP 1.0.0`）实测。


---

## 前置条件

1. **EX Mini 桌面端正在运行**。端点 `http://127.0.0.1:3846/mcp` 只在应用运行时存在。
2. **当前标签页是一个真实的设计文件**。停在 Figma 首页时，`figma_*` 工具会返回「当前页面未检测到可用的 window.figma API」；用 `ex_open_tab` 打开文件 URL，或在 EX Mini 界面里点开即可。
3. **DSH 版本**：`>=0.4.0-rc.1 <0.5.0-0`。

> EX Mini 是独立的第三方桌面应用，本插件不附带、不修改、不分发 EX Mini，需自行获取。

---

## 安装

### 用 npm（推荐）

```sh
dsh plugin --profile <你的 profile> add dsh-figma-ex-mcp
```

装完在 DSH 的 **插件（Plugins）** 页启用它，然后新开一个会话即可使用。

### 直接从源码

```sh
dsh plugin --profile <你的 profile> add github:luyaoyaoqi/dsh-figma-ex-mcp
```

### 图形界面

**插件（Plugins）→ 添加插件（Add plugin）**，填 `dsh-figma-ex-mcp`，安装后启用。

---

## 配置说明

本插件带 47 项配置，分七组：第一组是**项目约定**（这个项目自己的规矩），中间五组是**工作方式开关**
（决定智能体在 Figma 里怎么画、画完怎么验收），第七组是**连接参数**（决定 MCP 服务行怎么挂载、连 EX Mini 的哪个端点）。

两者都在插件的 `Config` 里，既能在插件详情页的「设置」标签改，也能在 profile 补丁里钉死：

```yaml
# ~/.dsh/profiles/<profile>/cordis.patch.yml
- id: figma-ex-mcp
  name: dsh-figma-ex-mcp
  config:
    reuseComponents: true      # 工作方式开关
    bindColorVariables: true
    # ... 连接参数同下
```

### 规则与配置

前六组的开关以**一段系统提示**的形式注入：开启的规则会写进智能体的上下文，让它在画图时照着做。
关掉某条，那条规则就不出现；**校验只点名、不阻断**，不会拦截任何工具调用。
第七组「连接参数」不进提示词，它决定 MCP 服务行怎么挂载。

共 **47 项**，分 7 组：17 个布尔开关（标题旁的计数只统计它们）、7 个枚举、10 个字符串、9 个数字、3 个列表、1 个多行文本列表。

这套配置分三层：

1. **能力与硬规则**（插件负责，不可配置）——颜色取值范围、字体加载、异步查节点、写入不可撤销、切分读取；
2. **通用指引**（可配置，默认中性）——讲「怎么做事」，不含任何人的口味；
3. **项目约定**（你自己写）——讲「这个项目是什么样」。

第 2 层的默认值是**中性的**：不写死某个字体、某个库、某套命名。装上这个插件的人拿到的是通用方法，
自己的项目习惯写在「项目约定」里。

设计规范本身（字号、圆角、间距的取值范围）**不由本插件管**——那是设计系统的职责。
插件只管「怎么画」：复用、绑定、按样式、切分、出图、点名。
新画的东西要跟文件里已有的量级一致，这一条由 `preferCloneOverCreate` 负责。

#### 在哪里改

**图形界面（推荐）**：侧栏 → 插件 → 「EX Mini Figma 桥接」→ 详情页的「**设置**」标签（与「概述」并排）→ 「**Figma 绘制规则**」区。

设置界面挂在插件自己的详情页上，和 DSH 自带插件（如「上下文」）的设置位置一致：
设置只出现在这个插件的页面里，不会混进全局设置页，也不会出现在别的插件的页面上。

分组、每项的控件类型和选项标签都由 Host 的 `Config` 随表单发布（`__layout` / `__titles` / `__fields` / `__recommended` 四个隐藏的 volatile 字段），界面只有一份真相，不会和规则文本脱节：

| 控件 | 用于 |
| --- | --- |
| 复选框 | 布尔开关（在文字右侧） |
| 分段按钮 | 枚举：文字样式策略、自动布局策略、规则文本语言、校验强度、导出格式、导出范围、工具加载方式 |
| 胶囊多选 | 参与校验的项目（固定 9 项）、主题模式 |
| 标签输入 | 受保护的图层名（可自由增删） |
| 多行条目 | 自定义项目约定（一条一行，可自由增删） |
| 数字框 | 导出倍率、超时与重连各项（每项自己的取值范围） |
| 文本框 | 字体名、库名、变量命名约定、命名模板、语料提示、落盘目录、MCP 端口 |
>
> 前六组的开关**即时生效**，不用重启 DSH：点一下，Host 立刻把新值写回运行中的插件，智能体的系统提示同步增减或更新对应规则。
>
> **连接参数要重启插件才生效**：MCP 服务行在插件加载时挂载，改超时或端口不会当场重建它，
> 要在插件管理器里把这个插件**停用再启用**一次。界面上那一组有提示，写着实际连的是哪个地址。
>
> 界面里的改动会由 DSH 写进 profile 的 `cordis.patch.yml`（`- id: figma-ex-mcp` 条目）；不想留覆盖时把该条目删掉即可回到 bundle 默认值。

#### 项目约定

这一组写的是**你这个项目自己的规矩**，写在提示词最前面，**优先级高于后面的通用规则**。
通用规则管「怎么做事」，这里管「这个项目是什么样」——引用的库、变量命名法、图标尺寸、
业务的特殊约定，都可以写成一条。

| 配置项 | 类型 | 默认 | 推荐 | 作用 |
| --- | --- | --- | --- | --- |
| `customInstructions` | 多行条目 | `[]` | `[]` | 这个项目自己的约定，一条一行；留空 = 不限定 |

#### 设计系统约束

| 配置项 | 类型 | 默认 | 推荐 | 作用 |
| --- | --- | --- | --- | --- |
| `reuseComponents` | bool | **开** | 开 | 先找现成组件再实例化；**团队库里的组件优先于文件里自建的**；状态走变体、文案走组件属性；改组件优先于改实例 |
| `bindColorVariables` | bool | **开** | 开 | 颜色绑变量或样式；**没有对应变量就新建一个语义变量**，实在不合适才写裸 HEX |
| `useTextStyles` | bool | **开** | 开 | 字号字重只走文字样式或变量，不在画板上试字号 |
| `textStyleStrategy` | `library` \| `size` | `library` | `library` | `library` 先读这个文件里**实际存在**的样式，再按文案角色挑；**找不到匹配样式时不卡住，退回按字号档选**。`size` 只按字号档 |
| `chineseFont` | 字符串 | `""` | `""` | 中文用哪个字体家族；**留空 = 沿用文件里已有的**，不引入新的中文字体 |
| `latinFont` | 字符串 | `""` | `""` | 数字、西文与代码用哪个字体；留空 = 沿用文件里已有的 |
| `libraryHint` | 字符串 | `""` | `""` | 这个项目引用哪个 UI 设计库；留空 = 不限定 |
| `themeModes` | 列表 | `[]` | `[]` | 变量集合里的主题模式名（`Light` / `Dark` 等）；留空 = 不限定。切主题时**只改变量取值**，不改组件结构 |
| `variableNamingHint` | 字符串 | `""` | `""` | 变量怎么命名（如 `brand/500`）；留空 = 沿用文件里既有的 |
| `iconSize` | 数字 | `0` | `0` | 图标主组件的画布边长（如 `24`）；`0` = 不限制。不靠缩放实例凑尺寸 |

#### 输入与执行规范

| 配置项 | 类型 | 默认 | 推荐 | 作用 |
| --- | --- | --- | --- | --- |
| `preferCloneOverCreate` | bool | **开** | 开 | 新建图层前复制同类型参照节点再改文案（自动带上变量绑定与字重）；**新画的圆角/间距/字号跟同类节点保持同一量级** |
| `chunkLargeReads` | bool | **开** | 开 | 大文件读取按「页 → 画板 → 节点块」切分分布执行 |
| `fillRealContent` | bool | 关 | 关 | 文案用真实语料而非 Lorem ipsum，长度分布覆盖空态与超长 |
| `contentDomainHint` | 字符串 | `""` | `""` | 这个项目写什么内容（如「问诊、处方、科室」）；留空 = 不限定 |
| `autoLayout` | `auto` \| `prefer` \| `required` | `prefer` | `prefer` | 新建容器要不要用 Auto Layout。`auto` 跟随文件里同类节点的做法；`prefer` 优先用（海报、插画、像素级还原除外）；`required` **新建**容器一律用，**既有容器不改造** |
| `warnIrreversibleWrite` | bool | **开** | 开 | 画布写入不进 Figma 的撤销栈；改重要画板前先 clone 一份备份 |

#### 质量校验

| 配置项 | 类型 | 默认 | 推荐 | 作用 |
| --- | --- | --- | --- | --- |
| `ruleLanguage` | `zh` \| `en` | `zh` | `zh` | 系统提示里的规则用哪种语言写（Host 没有会话语言可跟随，只能手动选） |
| `frameNamePattern` | 字符串 | `""` | `""` | 新画板叫什么（如 `{模块}-{序号}-{状态}`）；留空 = 不强制 |
| `pageNamePattern` | 字符串 | `""` | `""` | 新建 Figma 页面叫什么（如 `V{版本}-{业务线}-{主题}`）；留空 = 不强制 |
| `checkLevel` | `off` \| `warn` \| `strict` | `warn` | `warn` | 校验强度；`off` 时 `checkItems` 的检查项不再输出；`strict` 也只是逐条点名，不接 `tools.guard()` |
| `checkItems` | 列表（9 项） | 全选 | 全选 | 参与校验的项目：裸 HEX、命名、**变量与集合命名**、被 detach 的实例、对比度、文本溢出、同名图层、图片命名、组件属性缺失。**每一项都会带上自己的一句说明** |
| `reportViolationsInReply` | bool | **开** | 开 | 违规写进最终回报；`checkLevel: off` 时本条不输出 |

#### 出图与验收

这一组是**出图看图自检**——画布写入不可撤销，而节点树里看不出排版塌没塌、文字溢没溢出，
所以画完必须导出来看一眼。验收用的导出**不必带 `savePath`**（MCP 会把图直接返回给模型），
只有真正交给用户的图才落盘。

| 配置项 | 类型 | 默认 | 推荐 | 作用 |
| --- | --- | --- | --- | --- |
| `verifyAfterDraw` | bool | **开** | 开 | 每次写完用 `figma_export_image` 出图并**读图核对**，再继续改 |
| `autoExportImages` | bool | 关 | 关 | **要交给用户的**图都带 `savePath` 落盘并回报真实路径 |
| `exportFormat` | `png` \| `jpg` \| `svg` | `png` | `png` | 验收出图格式（PDF 是交付物，不用于看图自检） |
| `exportScale` | 数字 | `2` | `2` | 出图倍率（0.5–4） |
| `exportScope` | `frame` \| `selection` | `frame` | `frame` | 出图范围：当前画板 / 当前选区 |
| `saveScreenshotPath` | 字符串 | `""` | `""` | 固定落盘目录；留空 = 工作区默认位置 |

#### 操作权限

| 配置项 | 类型 | 默认 | 推荐 | 作用 |
| --- | --- | --- | --- | --- |
| `allowCreatePages` | bool | **开** | 开 | 允许新建 Figma 页面（页面须符合命名规范并在回报里说明） |
| `allowCreateComponents` | bool | **开** | 开 | 允许新建主组件：先确认库里确实没有能覆盖的组件，再用该文件既有的变体命名规范命名并说明理由。**只服务一条业务线的组件是正常产出，不是例外** |
| `allowCreateStyles` | bool | **开** | 开 | 允许新建文字样式与颜色样式；样式和变量一样是可复用资产 |
| `allowPrototypeLinks` | bool | 关 | 关 | 允许用 `setReactionsAsync` 加原型连接。**动画做不了**（`transitions` / `setTransitionsAsync` 在这套接口里不存在），需要动效的交给人工 |
| `variantNamingHint` | 字符串 | `""` | `""` | 变体属性怎么命名（如 `State=..., Size=...`）；留空 = 沿用文件里既有的 |
| `allowDetachInstance` | bool | 关 | 关 | 允许把实例 detach 成普通图层 |
| `allowDeleteNodes` | bool | 关 | 关 | 允许删除节点 |
| `protectedLayerNames` | 列表 | `[]` | `[]` | 这些图层名不在改动范围（如 `body` / `header-group`）；留空 = 不保护任何图层 |

#### 连接参数

这一组**不进系统提示**，它决定 MCP 服务行怎么挂载。改动后要**重启插件**（插件管理器里停用再启用）才生效。

| 配置项 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `mcpPort` | 字符串 | `""` | EX Mini 的 MCP 端口；**留空 = 自动读取 EX Mini 设置**。界面上这行下面会显示实际连的完整地址 |
| `toolCallTimeoutMs` | 数字 | `120000` | 单次工具调用超时；导出大图时需要放宽 |
| `startupTimeoutMs` | 数字 | `15000` | 连接加首次工具同步的预算 |
| `closeTimeoutMs` | 数字 | `5000` | 关闭连接与本地清理的预算 |
| `toolLoading` | `eager` \| `on-demand` | `eager` | `eager` 一次列出全部工具；`on-demand` 让智能体按需加载 |
| `reconnectEnabled` | bool | **开** | 端点消失后自动重连 |
| `reconnectInitialDelayMs` | 数字 | `500` | 首次重连延迟 |
| `reconnectMaxDelayMs` | 数字 | `30000` | 重连延迟上限 |
| `reconnectMaxAttempts` | 数字 | `10` | 每次中断最多重连几次 |
| `catalogDescriptionMaxLength` | 数字 | `160` | 按需加载时每个工具摘要的字符上限 |

#### 默认值与「恢复推荐配置」

`Config` 的**默认值**是 12 个布尔开关开启（含 `allowCreatePages`、`allowCreateComponents`、`allowCreateStyles`、`reportViolationsInReply`、`reconnectEnabled`、`warnIrreversibleWrite` 这类默认放行的安全阀）。
界面右下角的「**恢复推荐配置**」按钮写入的不是默认值，而是**推荐集合**：

- 6 个“推荐开”是 `reuseComponents`、`bindColorVariables`、`useTextStyles`、`preferCloneOverCreate`、`chunkLargeReads`、`verifyAfterDraw`；
- 其余布尔开关按 schema 默认（`fillRealContent`、`autoExportImages` 这类默认关的仍关着）；
- 所有取值项重置为默认。

所以点完按钮后计数显示 **12 / 17**，刚装好、没点过按钮时也是 **12 / 17**——
这一版两组是一致的（推荐集合 = 默认集合）。

> **这一版的默认值是面向别人的**：`chineseFont` 和 `latinFont` 的默认从写死的 `Source Han Sans SC` / `Inter`
> 改成**留空**（= 沿用文件里已有的）。装上这个插件的人拿到的是中性默认，不是某一个人的字体偏好。
> 字体名仍然可以填——填了就生效。

> **这一版换过配置项名**。为了不把某一个项目的规范焊死在代码里，原来的
> `allowedFontSizes` / `allowedCornerRadius` / `allowedSpacing`（三个白名单）、
> `preferSourceHanSans` / `latinFontForNumbers`（两个字体开关）、
> `strictPageNaming` / `warnOnRawHex` / `protectSharedSkeleton` 已被新的可配值项取代。
> **旧键不报错，但不再生效**——schema 会原样保留未知键，插件只读自己认识的那几个。
> profile 里留着旧条目不影响运行，想彻底清掉把 `- id: figma-ex-mcp` 条目删掉即可。

> `chunkLargeReads` 默认开是有实测依据的：EX Mini 的插件跑在 Figma 编辑器单线程里，
> 一次全文件遍历会堵住整个队列，后续请求（含只读）一起 25s+ 超时并返回 HTTP 400；
> 改成同样的分块调用后 0.2 秒完成。

### 端口从哪来

EX Mini 的 MCP 端口可在「设置 → AI → Figma-EX-MCP」里改（默认 `3846`），
并写在自己的设置文件里（macOS：`~/Library/Application Support/EX Mini/ex-mcp-settings.json`；
Windows：`%APPDATA%\EX Mini\ex-mcp-settings.json`）。
本插件在加载时读这个文件决定连哪个端口，因此**改完 EX Mini 的端口，重启 DSH（或在插件管理器里
把这个插件关掉再打开）就生效**——不用改任何配置，也不用等插件发新版本。
也可以在设置页的「连接参数」里直接写死端口（`mcpPort`），那一栏下面会显示实际连的完整地址。

解析顺序（手动优先，其次自动）：

| 优先级 | 来源 | 说明 |
| --- | --- | --- |
| 1 | `EX_MINI_MCP_URL` 环境变量 | 完整端点，如 `http://127.0.0.1:3847/mcp` |
| 2 | `EX_MINI_MCP_PORT` 环境变量 | 端口号，如 `3847` |
| 3 | 设置页的 `mcpPort` | 端口号，只接受数字；填错则退回自动 |
| 4 | EX Mini 设置文件里的端口 | 自动发现，默认路径 |
| 5 | 兜底 `3846` | 读不到设置文件时 |

> 环境变量在 DSH 启动时读取。macOS 图形应用不继承 shell 环境变量，
> 要用它得先 `launchctl setenv EX_MINI_MCP_PORT 3847` 再重启 DSH。

**仍然想钉死一份完整配置**：在 profile 的 patch 层覆盖这一行（该层在所有 bundle 层之后应用）。
下面是**出厂默认值**的完整清单；`config` 是整体替换而不是深合并，没写的键回到 schema 默认值，不会沿用 bundle 里写的值：

```yaml
# ~/.dsh/profiles/<profile>/cordis.patch.yml
- id: figma-ex-mcp
  name: dsh-figma-ex-mcp
  config:
    # 项目约定
    customInstructions: []             # 一条一行；这个项目自己的规矩
    # 设计系统约束
    reuseComponents: true
    bindColorVariables: true
    useTextStyles: true
    textStyleStrategy: library        # library | size
    chineseFont: ""                  # 空 = 沿用文件里已有的
    latinFont: ""                    # 空 = 沿用文件里已有的
    libraryHint: ""                  # 引用的 UI 设计库
    themeModes: []                   # 变量集合里的主题模式
    variableNamingHint: ""           # 变量命名约定
    iconSize: 0                      # 图标主组件边长；0 = 不限制
    # 输入与执行规范
    preferCloneOverCreate: true
    chunkLargeReads: true
    fillRealContent: false
    contentDomainHint: ""             # 空 = 不限定
    autoLayout: prefer               # auto | prefer | required
    warnIrreversibleWrite: true
    # 质量校验
    ruleLanguage: zh                  # zh | en
    frameNamePattern: ""              # 空 = 不强制
    pageNamePattern: ""               # 空 = 不强制
    checkLevel: warn                  # off | warn | strict
    checkItems: [rawHex, naming, variableNaming, detachedInstance, contrast, textOverflow, duplicateName, imageNaming, componentProps]
    reportViolationsInReply: true
    # 出图与验收
    verifyAfterDraw: true
    autoExportImages: false
    exportFormat: png                 # png | jpg | svg
    exportScale: 2                    # 0.5 ~ 4
    exportScope: frame                # frame | selection
    saveScreenshotPath: ""            # 空 = 工作区默认
    # 操作权限
    allowCreatePages: true
    allowCreateComponents: true
    allowCreateStyles: true
    allowPrototypeLinks: false
    variantNamingHint: ""             # 空 = 沿用文件里既有的
    allowDetachInstance: false
    allowDeleteNodes: false
    protectedLayerNames: []           # 不在改动范围的图层名
    # 连接参数
    mcpPort: ""                       # 空 = 读 EX Mini 的设置
    toolCallTimeoutMs: 120000
    startupTimeoutMs: 15000
    closeTimeoutMs: 5000
    toolLoading: eager
    reconnectEnabled: true
    reconnectInitialDelayMs: 500
    reconnectMaxDelayMs: 30000
    reconnectMaxAttempts: 10
    catalogDescriptionMaxLength: 160
```

改完**重启 DSH**（profile patch 层在启动时读取并应用）。只通过图形界面改的工作方式开关由 DSH 自动写入并即时生效，不需要重启。

**不用本插件也能用**：EX Mini 自带一份免配置提示词 `http://127.0.0.1:3846/llms.txt`
（设置页 → AI → 客户端接入），里面写明了它的全部 HTTP 接口与调用约定，
其他智能体客户端照着它接即可。本插件的价值是把这些能力以 MCP 工具的形式接进 DSH。

---

## 已知限制

- **EX Mini 没运行时**，工具仍然列在清单里，但调用会失败；应用重新启动后会自动重连恢复。
- **EX Mini 重启后需要重建一次连接**：在插件管理器里把这个插件关掉再打开，否则旧会话会报 `session not found`。
- **画布写入不可撤销**：脚本写入不进 Figma 编辑器的撤销栈，改重要画板前先自行备份。
- **与官方 Figma 通道互不冲突**：`mcp__figma__*`（DSH to Figma，走官方桌面插件）与本插件是两套独立连接，可以同时使用。

---

## 安全说明

- 只连接本机回环地址 `127.0.0.1`，不向任何远端发送数据。
- 不读取、不存储任何凭据；配置里只有一个本地 URL。
- 但请注意：**插件运行在你的账号权限下**。智能体通过这些工具可以直接改动你打开的 Figma 文件，改动不可撤销。重要文件请先备份。
- 安装第三方插件等同于在本机运行第三方代码，请先审阅源码。

---

## 开发

```sh
git clone https://github.com/luyaoyaoqi/dsh-figma-ex-mcp.git
cd dsh-figma-ex-mcp
```

改完 `cordis.patch.yml` 后，在插件管理器里把插件关掉再打开即可生效。

## 目录结构

| 文件 | 作用 |
| --- | --- |
| `package.json` | bundle 清单；`dsh.bundle.patch` 指向 `cordis.patch.yml` |
| `cordis.patch.yml` | 插入一行 `@deepseek-ai/dsh-mcp-client`，指向 EX Mini 的本地 MCP 端点 |
| `locale/en.json` / `locale/zh.json` | 插件管理器里显示的标题、说明、详情文档路径 |
| `icon.svg` | 插件管理器图标（180×180，内嵌 `assets/icon-180.png`） |
| `assets/icon-180.png` | 图标位图源文件（180×180，约 40 KB） |
| `docs/DETAIL.md` + `docs/preview.svg` | 插件详情页配图 |

### 换图标时注意 DSH 的三条硬规则

插件图标由 DSH 在**插件行注册时**读取，规则在 `dsh-app-boot` 的 `package-meta` 里写死：

1. **体积上限 256 KiB**。超限会直接丢弃图标，并在插件详情页显示
   「插件元信息错误：… icon exceeds 256 KiB」，此时界面回落到默认包图标。
   Figma 导出的 SVG 常把整张位图以 base64 内嵌（1 MB 起步），必须先压缩。
2. **格式限 SVG / PNG / JPEG / WebP**，按扩展名判断媒体类型。
3. **路径必须在包目录内**。清单里的 `icon` 字段优先于导出的 `<包名>/icon`；
   要让清单字段生效，`exports` 里必须同时导出 `"./package.json"`。

改完图标后需要让插件行重新注册才能看到效果——在插件管理器里把这个插件**停用再启用**即可，
不必重启 DSH。

## 发布（维护者）

npm 自 2025-11 起只支持 **Granular Access Token（GAT）**。能否发布取决于 token 的**包写权限**，而不是「有没有开 2FA」：

| token 的包权限 | `npm publish` 结果 |
| --- | --- |
| packages 全部 + read-write（可再勾「绕过 2FA」） | 直接发布，无需验证码 |
| packages 只读 / 访问列表里没有目标包名 | `E404 Not found` —— registry 对「无权写入」和「包不存在」返回同一个 404，极易误判成包名被占用 |
| read-write（stage only） | `E_STAGE_REQUIRED`，需 `npm stage publish`，再由维护者用 2FA 执行 `npm stage approve` |

> npm 计划在 **2027 年 1~2 月**结束「绕过 2FA 的 token 直接发布」，届时直发需改用 [Trusted Publishing（OIDC）](https://docs.npmjs.com/trusted-publishers) 或 stage-only + 审批流。
>
> **本包已配置 Trusted Publisher**：GitHub Actions `luyaoyaoqi/dsh-figma-ex-mcp` 的 `publish.yml`，
> 允许 `npm publish` 与 `npm stage publish`。所以打 tag 建 Release 后，**CI 用 OIDC 直发，
> 不需要任何 token**；本地 token 只用于临时补丁版与首次发布。


### 首次发布

```sh
./scripts/npm-token.sh     # 生成并安装「packages 全部读写 + 绕过 2FA」的 token
./scripts/publish-npm.sh   # 直接发布，无需验证码
```

`scripts/npm-token.sh` 等价于 `npm token create --packages-all --packages-and-scopes-permission read-write --bypass-2fa --expires 180`，并把生成的 token 写入 `~/.npmrc`（权限 600）。账号密码与 2FA 验证码由 npm 在本机终端交互索要，不进对话、不进 shell 历史。

发布失败时 `scripts/publish-npm.sh` 会按错误码给出结论：404 = 没有写权限、401 = token 无效或过期、`E_STAGE_REQUIRED` = token 是 stage-only。

### 之后：Trusted Publishing

1. 首次发布成功后，在 npmjs.com 的包页面 → **Trusted Publisher** 里添加 GitHub Actions 信任发布者（仓库 `luyaoyaoqi/dsh-figma-ex-mcp`，工作流 `publish.yml`）。
2. 此后由 CI 用 OIDC 直发，不再需要任何 token：

```sh
npm version patch
git push --follow-tags
# 再在 GitHub 上为该 tag 创建 Release（published 事件触发 publish.yml）
```

## License

[MIT](LICENSE)

---

# English

## EX Mini Figma bridge for DeepSeek Harness

Connects the **EX Mini** desktop app to **DeepSeek Harness (DSH)** so the agent can read and modify the Figma design file open in EX Mini over MCP.

The plugin owns the MCP server row for EX Mini and the working rules the agent follows while drawing. Its configuration is exposed as a `Config` schema, so every switch is editable on the plugin's own detail page or in the profile patch.

### What you get

**24 tools**, all prefixed `mcp__figma-ex-mcp__*`:

- **Figma canvas (14):** `figma_get_document_info`, `figma_get_node`, `figma_find_nodes`, `figma_get_selection`, `figma_get_styles_and_variables`, `figma_list_fonts`, `figma_create_nodes`, `figma_modify_nodes`, `figma_delete_nodes`, `figma_arrange_nodes`, `figma_manage_pages`, `figma_set_selection_and_viewport`, `figma_export_image`, `figma_eval`.
- **EX Mini client (10):** `ex_list_windows`, `ex_list_tabs`, `ex_control_tab`, `ex_control_window`, `ex_create_window`, `ex_open_tab`, `ex_manage_split`, `ex_manage_tab_groups`, `ex_get_settings`, `ex_update_settings`.

> **Targeting a specific window / tab:** every `figma_*` tool accepts optional `windowId` and `tabId`, so it can act on a **specific tab in a specific EX Mini window** instead of only the focused one. `figma_export_image` returns PNG/JPG as a native image to the model, or writes to disk with `savePath`.
>
> **The tool list updates live:** the EX Mini MCP server advertises `tools.listChanged`, so tools added or removed by an EX Mini upgrade reach DSH in real time — **this plugin is configuration only and never needs a matching release**. Verified against EX Mini 0.1.41 (MCP server `Figma-EX-MCP 1.0.0`).

### Requirements

1. The EX Mini desktop app must be **running** — the endpoint only exists while it is up.
2. The active tab must be a **real design file**; on the Figma home page the `figma_*` tools report that no `window.figma` API is available.
3. DSH `>=0.4.0-rc.1 <0.5.0-0`.

EX Mini is a separate third-party desktop app; this plugin neither bundles nor modifies it.

### Configuration

Seven groups of settings: the first holds **your project's own conventions**, the middle five are **working-rule switches** (how the agent draws and how the result is checked), the seventh holds the **connection parameters** (how the MCP server row is mounted).

#### Working-rule switches

These switches add rules to a system-prompt section the agent reads while drawing. Turning one off removes its rule; **checks only name problems, they never block**, so no tool call is ever intercepted.

**47 items in 7 groups**: 17 boolean switches (the counter next to the title counts only these), 7 enums, 10 strings, 9 numbers, 3 lists and 1 multi-line text list.

The settings sit in three layers:

1. **Capabilities and hard rules** (the plugin's own business, not configurable) — the colour value range, font loading, async node lookups, irreversible writes, chunked reads;
2. **General guidance** (configurable, neutral by default) — *how* to work, carrying nobody's taste;
3. **Project conventions** (you write them) — *what this project looks like*.

Layer 2 defaults to **neutral**: no hard-coded font, library or naming scheme. Whoever installs this plugin gets the general method; their own project habits go into "Project conventions".

The design spec itself — which font sizes, radii and spacings are allowed — is **not this plugin's business**; that belongs to the design system. What the plugin governs is *how to draw*: reuse, bind, style, chunk, export, name. Keeping new work on the same measure as its neighbours is what `preferCloneOverCreate` is for.

#### Where to change them

**Graphical settings (recommended)**: Sidebar → Plugins → "EX Mini Figma bridge" → the **Settings** tab on the detail page (next to **Overview**) → the **Figma drawing rules** section.

The settings live on the plugin's own detail page, exactly where DSH's built-in plugins put theirs:
they show up on this plugin's page only, never mixed into the global settings page and never on another plugin's page.

The groups, the control each item renders as and its option labels are published by the Host `Config` with the form (four hidden volatile fields: `__layout`, `__titles`, `__fields`, `__recommended`), so the UI has a single source of truth and cannot drift from the rule text:

| Control | Used by |
| --- | --- |
| Checkbox | boolean switches (placed after the label) |
| Segmented buttons | enums: text style strategy, auto layout policy, rule language, check level, export format, export scope, tool loading |
| Chip multi-select | check items (a fixed set of nine), theme modes |
| Tag input | protected layer names (free-form, add and remove) |
| Multi-line entries | the custom project conventions (one per line, add and remove) |
| Number field | export scale, the timeouts and the reconnect values (each with its own range) |
| Text field | font names, library name, variable naming convention, name patterns, domain hints, output directory, MCP port |

> The first six groups take effect **immediately**, with no DSH restart: one click writes the value back to the running plugin, and the agent's system prompt gains, loses or updates the matching rule.
>
> **Connection parameters need a plugin restart**: the MCP server row is mounted when the plugin loads, so changing a timeout or the port does not rebuild it on the spot — **disable and re-enable the plugin** in the plugin manager. The group says so on the page, and shows the address the row really uses.
>
> Edits made in the UI are written by DSH into the profile's `cordis.patch.yml` (under `- id: figma-ex-mcp`); remove that entry to fall back to the bundle defaults.

##### Project conventions

This group holds **your own project's rules**. It comes first in the system prompt and
**outranks the general rules below**: the general rules say how to work, this says what
this project looks like — the library it uses, how its variables are named, its icon size,
the conventions of its own business.

| Key | Type | Default | Recommended | Effect |
| --- | --- | --- | --- | --- |
| `customInstructions` | multi-line entries | `[]` | `[]` | This project's own rules, one per line; empty means no constraint |

##### Design system constraints

| Key | Type | Default | Recommended | Effect |
| --- | --- | --- | --- | --- |
| `reuseComponents` | bool | **on** | on | Look for a ready-made component before drawing; **a component from the team library outranks one drawn in this file**; state differences become variants, copy differences become component properties; change the main component before changing an instance |
| `bindColorVariables` | bool | **on** | on | Bind colors to variables or styles; **when no variable exists, create a semantic one** instead of writing raw HEX |
| `useTextStyles` | bool | **on** | on | Take font size and weight from text styles or variables only |
| `textStyleStrategy` | `library` \| `size` | `library` | `library` | `library` reads the styles the file actually has, then picks by role; **with no matching style the agent falls back to size steps instead of stopping**. `size` uses size steps only |
| `chineseFont` | string | `""` | `""` | Which family Chinese text uses; **empty keeps whatever the file has** and adds no new Chinese family |
| `latinFont` | string | `""` | `""` | Which font numbers, English and code use; empty keeps whatever the file has |
| `libraryHint` | string | `""` | `""` | Which UI library this project uses; empty means no constraint |
| `themeModes` | list | `[]` | `[]` | The theme modes of the variable collection (`Light` / `Dark` …); empty means no constraint. Switching a theme changes **variable values only**, never the component structure |
| `variableNamingHint` | string | `""` | `""` | How variables are named (e.g. `brand/500`); empty follows the file |
| `iconSize` | number | `0` | `0` | The canvas side of an icon main component (e.g. `24`); `0` means no constraint. Instances are not scaled to fit |

##### Input and execution rules

| Key | Type | Default | Recommended | Effect |
| --- | --- | --- | --- | --- |
| `preferCloneOverCreate` | bool | **on** | on | Clone a similar layer and change its text instead of building from scratch (the clone keeps its variable bindings) |
| `chunkLargeReads` | bool | **on** | on | Split large reads by page → frame → node blocks instead of one full-file scan |
| `fillRealContent` | bool | off | off | Use realistic content instead of Lorem ipsum, with a spread of lengths |
| `contentDomainHint` | string | `""` | `""` | What this project is about; empty means no constraint |
| `autoLayout` | `auto` \| `prefer` \| `required` | `prefer` | `prefer` | Whether new containers use Auto Layout. `auto` follows the file's neighbours; `prefer` favours it (posters, illustrations and pixel-accurate reproductions excepted); `required` uses it for every **new** container and **leaves existing ones alone** |
| `warnIrreversibleWrite` | bool | **on** | on | Canvas writes do not enter Figma's undo stack; clone a backup before touching an important board |

##### Quality checks

| Key | Type | Default | Recommended | Effect |
| --- | --- | --- | --- | --- |
| `ruleLanguage` | `zh` \| `en` | `zh` | `zh` | Which language the rules in the system prompt are written in (the Host has no session language to follow) |
| `frameNamePattern` | string | `""` | `""` | What a new frame is called; empty means not enforced |
| `pageNamePattern` | string | `""` | `""` | What a new Figma page is called; empty means not enforced |
| `checkLevel` | `off` \| `warn` \| `strict` | `warn` | `warn` | Check strictness; `off` drops the `checkItems` lines from the prompt; `strict` still only names each violation, no `tools.guard()` |
| `checkItems` | list (9) | all | all | Checks in play: raw HEX, naming, **variable and collection naming**, detached instances, contrast, text overflow, duplicate names, image naming, missing component properties. **Each one carries its own instruction** |
| `reportViolationsInReply` | bool | **on** | on | Put violations into the final report; not output while `checkLevel: off` |

##### Export and verification

This group is **export-and-look**: canvas writes cannot be undone, and the node tree does not show
whether the layout collapsed or the text overflowed, so the board has to be exported and looked at.
A verification export does **not** need `savePath` — the MCP tool returns the image to the model
directly; only the images you actually hand to the user are written to disk.

| Key | Type | Default | Recommended | Effect |
| --- | --- | --- | --- | --- |
| `verifyAfterDraw` | bool | **on** | on | After each write, export with `figma_export_image` and **read the image back** before continuing |
| `autoExportImages` | bool | off | off | The images **you hand to the user** all go through `savePath`, and the real path is reported |
| `exportFormat` | `png` \| `jpg` \| `svg` | `png` | `png` | Format of the verification export (PDF is a deliverable, not something to look at) |
| `exportScale` | number | `2` | `2` | Export scale (0.5–4) |
| `exportScope` | `frame` \| `selection` | `frame` | `frame` | Current frame or current selection |
| `saveScreenshotPath` | string | `""` | `""` | Fixed output directory; empty = the workspace default |

##### Permissions

| Key | Type | Default | Recommended | Effect |
| --- | --- | --- | --- | --- |
| `allowCreatePages` | bool | **on** | on | May create Figma pages (named to convention and reported) |
| `allowCreateComponents` | bool | **on** | on | May create main components: first confirm the library has nothing covering the structure, then name it by the variant convention this file already uses and say why. **A component that serves one business line is normal work, not an exception** |
| `allowCreateStyles` | bool | **on** | on | May create text styles and paint styles; a style is a reusable asset, like a variable |
| `allowPrototypeLinks` | bool | off | off | May add prototype reactions with `setReactionsAsync`. **Animation is not available** (`transitions` / `setTransitionsAsync` do not exist in this interface), so motion is left to a person |
| `variantNamingHint` | string | `""` | `""` | How variant properties are named; empty follows the file |
| `allowDetachInstance` | bool | off | off | May detach an instance into plain layers |
| `allowDeleteNodes` | bool | off | off | May delete nodes |
| `protectedLayerNames` | list | `[]` | `[]` | Layer names that are out of scope (`body`, `header-group`, …); empty protects nothing |

##### Connection parameters

This group does not enter the system prompt — it decides how the MCP server row is mounted. A change needs a **plugin restart** (disable and re-enable it in the plugin manager).

| Key | Type | Default | Notes |
| --- | --- | --- | --- |
| `mcpPort` | string | `""` | EX Mini's MCP port; **empty reads it from EX Mini**. The row below shows the full address really in use |
| `toolCallTimeoutMs` | number | `120000` | Per-call budget; widen it for large exports |

##### Defaults vs. "Restore recommended configuration"

The `Config` **defaults** have 12 boolean switches on (including permissive safety valves such as `allowCreatePages`, `allowCreateComponents`, `allowCreateStyles`, `reportViolationsInReply`, `reconnectEnabled` and `warnIrreversibleWrite`).
The **Restore recommended configuration** button does not write the defaults; it writes the **recommended set**:

- the six "recommended on" switches are `reuseComponents`, `bindColorVariables`, `useTextStyles`, `preferCloneOverCreate`, `chunkLargeReads` and `verifyAfterDraw`;
- every other boolean follows its schema default (the ones that default to off stay off);
- every value item resets to its default.

So after pressing the button the counter reads **12 / 17**, and a fresh install reads **12 / 17** as well — in this version the two sets are the same.

> **The defaults in this version are aimed at everyone else.** `chineseFont` and `latinFont` no longer default to a hard-coded `Source Han Sans SC` / `Inter`; they default to **empty**, which means *keep whatever the file already uses*. Whoever installs the plugin gets a neutral default rather than one person's font taste. Both still accept a value — fill one in and it takes effect.
>
> **This version renamed some keys.** To stop one project's spec from being hard-coded in the source, `allowedFontSizes` / `allowedCornerRadius` / `allowedSpacing` (the three whitelists), `preferSourceHanSans` / `latinFontForNumbers` (the two font switches) and `strictPageNaming` / `warnOnRawHex` / `protectSharedSkeleton` have been replaced by the configurable items above. **Old keys do not fail — they simply stop having an effect**, because the schema keeps unknown keys and the plugin only reads the ones it knows. Leaving the old entry in the profile is harmless; delete `- id: figma-ex-mcp` to clear it.

> `chunkLargeReads` is on by default because it was measured: EX Mini's plugin runs on Figma's single-threaded editor, and one full-file scan blocks the whole queue — later requests (read-only ones too) then time out after 25s+ and return HTTP 400. The same query, split into blocks, finished in 0.2s.

### A different MCP port

EX Mini lets you change its MCP port under **Settings → AI → Figma-EX-MCP** (default `3846`) and records it in its own settings file (macOS: `~/Library/Application Support/EX Mini/ex-mcp-settings.json`; Windows: `%APPDATA%\EX Mini\ex-mcp-settings.json`). This bundle reads that file when it loads and connects to the port EX Mini is actually using — so **change the port in EX Mini, restart DSH (or toggle the plugin off and on), and you are done**: no configuration to edit, no plugin release to wait for. You can also pin the port yourself in the settings page (`mcpPort`); the row below it shows the full address really in use.

Resolution order (manual first, then automatic):

| Priority | Source | Notes |
| --- | --- | --- |
| 1 | `EX_MINI_MCP_URL` environment variable | full endpoint, e.g. `http://127.0.0.1:3847/mcp` |
| 2 | `EX_MINI_MCP_PORT` environment variable | port number, e.g. `3847` |
| 3 | the `mcpPort` switch in the settings | port number, digits only; anything else falls back to automatic |
| 4 | the port recorded by EX Mini | automatic discovery, the default path |
| 5 | `3846` | fallback when no settings file is readable |

> The environment variables are read when DSH starts. A macOS GUI app does not inherit your shell environment, so set them with `launchctl setenv EX_MINI_MCP_PORT 3847` before restarting DSH.

To pin the full configuration yourself, override the row in your profile patch layer (applied after every bundle layer). The block below lists every key at its **factory default**; `config` is replaced wholesale, not deep-merged, so an omitted key falls back to the schema default rather than the value the bundle wrote:

```yaml
# ~/.dsh/profiles/<profile>/cordis.patch.yml
- id: figma-ex-mcp
  name: dsh-figma-ex-mcp
  config:
    # Project conventions
    customInstructions: []             # one per line; this project's own rules
    # Design system constraints
    reuseComponents: true
    bindColorVariables: true
    useTextStyles: true
    textStyleStrategy: library        # library | size
    chineseFont: ""                  # empty = keep whatever the file has
    latinFont: ""                    # empty = keep whatever the file has
    libraryHint: ""                  # the UI library this project uses
    themeModes: []                   # the theme modes of the collection
    variableNamingHint: ""           # how variables are named
    iconSize: 0                      # icon main component side; 0 = no limit
    # Input and execution rules
    preferCloneOverCreate: true
    chunkLargeReads: true
    fillRealContent: false
    contentDomainHint: ""             # empty = no constraint
    autoLayout: prefer               # auto | prefer | required
    warnIrreversibleWrite: true
    # Quality checks
    ruleLanguage: zh                  # zh | en
    frameNamePattern: ""              # empty = not enforced
    pageNamePattern: ""               # empty = not enforced
    checkLevel: warn                  # off | warn | strict
    checkItems: [rawHex, naming, detachedInstance, contrast, textOverflow, duplicateName, imageNaming, componentProps]
    reportViolationsInReply: true
    # Export and verification
    verifyAfterDraw: true
    autoExportImages: false
    exportFormat: png                 # png | jpg | svg
    exportScale: 2                    # 0.5 ~ 4
    exportScope: frame                # frame | selection
    saveScreenshotPath: ""            # empty = workspace default
    # Permissions
    allowCreatePages: true
    allowCreateComponents: true
    allowCreateStyles: true
    allowPrototypeLinks: false
    variantNamingHint: ""             # empty = follow the file
    allowDetachInstance: false
    allowDeleteNodes: false
    protectedLayerNames: []           # layer names that are out of scope
    # Connection parameters
    mcpPort: ""                       # empty = read it from EX Mini
    toolCallTimeoutMs: 120000
    startupTimeoutMs: 15000
    closeTimeoutMs: 5000
    toolLoading: eager
    reconnectEnabled: true
    reconnectInitialDelayMs: 500
    reconnectMaxDelayMs: 30000
    reconnectMaxAttempts: 10
    catalogDescriptionMaxLength: 160
```

Then restart DSH — the profile patch layer is read and applied at startup. Working-rule switches changed through the graphical settings are written by DSH and take effect immediately, with no restart.

### Using EX Mini without this plugin

EX Mini ships its own zero-configuration prompt at `http://127.0.0.1:3846/llms.txt` (Settings → AI → client access), documenting every HTTP endpoint and calling convention — any agent client can follow it. What this plugin adds is the same capability as MCP tools inside DSH.

### Install

```sh
dsh plugin --profile <your-profile> add dsh-figma-ex-mcp
```

Or from source:

```sh
dsh plugin --profile <your-profile> add github:luyaoyaoqi/dsh-figma-ex-mcp
```

Then enable it on the **Plugins** page and open a new session.

#### Replacing the icon

DSH reads the plugin icon when the plugin row is registered, under three hard rules:

1. **256 KiB maximum.** An oversized icon is dropped, and the detail page shows
   “Plugin metadata error: … icon exceeds 256 KiB” while the UI falls back to the default package icon.
   A Figma-exported SVG usually embeds a full-size bitmap as base64 (1 MB and up) and must be compressed first.
2. **SVG, PNG, JPEG or WebP only** — the media type comes from the file extension.
3. **The file must stay inside the package directory.** The manifest `icon` field wins over the exported
   `<package>/icon`; for the manifest field to be read at all, `exports` must also expose `"./package.json"`.

After swapping the icon, re-register the plugin row — disable and re-enable the plugin in the plugin manager.
No DSH restart is needed.

### Known limitations

- While EX Mini is closed the tools stay listed but calls fail; they reconnect on their own once the app returns.
- After an EX Mini restart, rebuild the connection once by toggling the plugin off and on in the plugin manager.
- Canvas writes are **not** undoable — script writes do not enter Figma's undo stack. Back up important files first.
- Independent of the official `mcp__figma__*` (DSH to Figma) connection; both can be used at the same time.

### Security

The bundle connects only to a loopback address on your own machine and stores no credentials. Note that the tools let the agent modify the Figma file you have open, and those changes cannot be undone.

### Publishing (maintainers)

Since November 2025 npm supports only **Granular Access Tokens (GATs)**, and whether a publish succeeds depends on the token's *package write permission* — not on whether 2FA is enabled:

| Token package permission | `npm publish` result |
| --- | --- |
| All packages + read and write (optionally bypassing 2FA) | Publishes directly, no one-time code |
| Read-only, or the package is missing from the access list | `E404 Not found` — the registry answers 404 both for "no write permission" and "no such package" |
| Read and write (stage only) | `E_STAGE_REQUIRED`; use `npm stage publish`, then have a maintainer run `npm stage approve` with 2FA |

> npm plans to end direct publishing with 2FA-bypassing tokens in **January–February 2027**; direct publishing then moves to [Trusted Publishing (OIDC)](https://docs.npmjs.com/trusted-publishers) or the stage-and-approve flow. `.github/workflows/publish.yml` is already in place.

First release:

```sh
./scripts/npm-token.sh     # create + install a token with all-packages read/write, bypassing 2FA
./scripts/publish-npm.sh   # publish directly, no one-time code
```

`scripts/npm-token.sh` is equivalent to `npm token create --packages-all --packages-and-scopes-permission read-write --bypass-2fa --expires 180` plus writing the token to `~/.npmrc` (mode 600). npm asks for the account password and the 2FA code interactively in your own terminal — neither reaches the agent or the shell history. On failure `scripts/publish-npm.sh` explains the cause per error code (404 = no write permission, 401 = invalid or expired token, `E_STAGE_REQUIRED` = stage-only token).

**This package has a trusted publisher configured**: GitHub Actions `luyaoyaoqi/dsh-figma-ex-mcp` running `publish.yml`, allowed to run both `npm publish` and `npm stage publish`. Tagging a release therefore publishes from CI through OIDC with no token at all; the local token is only needed for a first publish and ad-hoc patch releases.

## License

[MIT](LICENSE)
