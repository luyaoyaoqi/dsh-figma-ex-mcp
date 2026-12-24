[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

# EX Mini Figma 桥接（DeepSeek Harness 插件）

把本机运行的 **EX Mini** 桌面端接入 **DeepSeek Harness（DSH）**，让智能体通过 MCP 直接读取和修改 EX Mini 里打开的 Figma 设计文件。

插件本身**不含任何代码**：它只是一个配置型 bundle，往 DSH 的 Loader 插入一行 MCP 客户端，指向 EX Mini 自带的本地端点 `http://127.0.0.1:3846/mcp`。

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
3. **DSH 版本**：`>=0.2.2-rc.5 <0.4.0-0`。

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

核心就是 `cordis.patch.yml` 里的三行：

```yaml
serverName: figma-ex-mcp          # 决定工具名前缀 mcp__figma-ex-mcp__*
transport: streamable-http
url: http://127.0.0.1:3846/mcp   # EX Mini 内置的 MCP 端点
```

其余可选项：

- `failOnStartupError: false` — EX Mini 没开时不阻断插件激活，靠默认重连策略恢复。
- `startupTimeoutMs: 15000` — 连接加首次工具同步的预算。
- `toolCallTimeoutMs: 120000` — 单次工具调用超时，导出大图时需要放宽。

**端口跟着 EX Mini 走**：EX Mini 的 MCP 端口可在「设置 → AI → Figma-EX-MCP」里改（默认 `3846`），
并写在自己的设置文件里（macOS：`~/Library/Application Support/EX Mini/ex-mcp-settings.json`；
Windows：`%APPDATA%\EX Mini\ex-mcp-settings.json`）。
本 bundle 在加载时读这个文件决定连哪个端口，因此**改完 EX Mini 的端口，重启 DSH（或在插件管理器里
把这个插件关掉再打开）就生效**——不用改任何配置，也不用等插件发新版本。

解析顺序（手动优先，其次自动）：

| 优先级 | 来源 | 说明 |
| --- | --- | --- |
| 1 | profile patch 覆盖 `mcp-figma-ex` 行 | 直接钉死完整地址（见下） |
| 2 | `EX_MINI_MCP_URL` 环境变量 | 完整端点，如 `http://127.0.0.1:3847/mcp` |
| 3 | `EX_MINI_MCP_PORT` 环境变量 | 端口号，如 `3847` |
| 4 | EX Mini 设置文件里的端口 | 自动发现，默认路径 |
| 5 | 兜底 `3846` | 读不到设置文件时 |

> 环境变量在 DSH 启动时读取。macOS 图形应用不继承 shell 环境变量，
> 要用它得先 `launchctl setenv EX_MINI_MCP_PORT 3847` 再重启 DSH。

**仍然想手动指定完整地址**：在 profile 的 patch 层覆盖这一行（该层在所有 bundle 层之后应用）：

```yaml
# ~/.dsh/profiles/<profile>/cordis.patch.yml
- id: mcp-figma-ex
  name: "@deepseek-ai/dsh-mcp-client"
  config:                    # config 整体替换、不是深合并，字段要写全
    serverName: figma-ex-mcp
    transport: streamable-http
    url: http://127.0.0.1:3847/mcp   # 用 EX Mini 设置页「复制地址」里的地址
    failOnStartupError: false
    startupTimeoutMs: 15000
    toolCallTimeoutMs: 120000
```

改完**重启 DSH**（profile patch 层在启动时读取并应用）。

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
| `icon.svg` | 插件管理器图标（36×36） |
| `docs/DETAIL.md` + `docs/preview.svg` | 插件详情页配图 |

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

The bundle ships **no code**: it is configuration only. It inserts one MCP client row into the DSH Loader that points at EX Mini's built-in local endpoint `http://127.0.0.1:3846/mcp`.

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
3. DSH `>=0.2.2-rc.5 <0.4.0-0`.

EX Mini is a separate third-party desktop app; this plugin neither bundles nor modifies it.

### A different MCP port

EX Mini lets you change its MCP port under **Settings → AI → Figma-EX-MCP** (default `3846`) and records it in its own settings file (macOS: `~/Library/Application Support/EX Mini/ex-mcp-settings.json`; Windows: `%APPDATA%\EX Mini\ex-mcp-settings.json`). This bundle reads that file when it loads and connects to the port EX Mini is actually using — so **change the port in EX Mini, restart DSH (or toggle the plugin off and on), and you are done**: no configuration to edit, no plugin release to wait for.

Resolution order (manual first, then automatic):

| Priority | Source | Notes |
| --- | --- | --- |
| 1 | profile patch overriding the `mcp-figma-ex` row | pins the full address (below) |
| 2 | `EX_MINI_MCP_URL` environment variable | full endpoint, e.g. `http://127.0.0.1:3847/mcp` |
| 3 | `EX_MINI_MCP_PORT` environment variable | port number, e.g. `3847` |
| 4 | the port recorded by EX Mini | automatic discovery, the default path |
| 5 | `3846` | fallback when no settings file is readable |

> The environment variables are read when DSH starts. A macOS GUI app does not inherit your shell environment, so set them with `launchctl setenv EX_MINI_MCP_PORT 3847` before restarting DSH.

To pin the full address yourself, override the row in your profile patch layer (applied after every bundle layer):

```yaml
# ~/.dsh/profiles/<profile>/cordis.patch.yml
- id: mcp-figma-ex
  name: "@deepseek-ai/dsh-mcp-client"
  config:                    # config is replaced wholesale, not deep-merged
    serverName: figma-ex-mcp
    transport: streamable-http
    url: http://127.0.0.1:3847/mcp   # copy it from EX Mini's "Copy address"
    failOnStartupError: false
    startupTimeoutMs: 15000
    toolCallTimeoutMs: 120000
```

Then restart DSH — the profile patch layer is read and applied at startup.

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
