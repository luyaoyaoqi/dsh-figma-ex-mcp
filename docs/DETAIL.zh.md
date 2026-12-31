![智能体通过本地 MCP 端点调用 EX Mini，EX Mini 再驱动当前打开的 Figma 设计文件](preview.svg)

## 工作链路

插件本身不含任何 Figma 逻辑，只做两件事：把 EX Mini 的本地 MCP 端点挂成一条服务行，再把一段「绘制规则」写进系统提示。

| 步骤 | 发生什么 |
| --- | --- |
| 1 | 插件加载时解析端点地址（默认 `http://127.0.0.1:3846/mcp`，端口跟随 EX Mini 自己的设置），挂成一条 MCP 服务行 |
| 2 | 智能体拿到 EX Mini 暴露的工具，共 24 个 |
| 3 | 每次调用都由 EX Mini 内部执行，读写的是**你当前打开的那份设计文件** |
| 4 | 与此同时，规则以 `figma-ex-mcp:rules` 的一段系统提示注入，智能体据此决定复用组件、绑定变量、出图自检 |

## 工具面

### Figma 文件（14 个）

| 工具 | 作用 |
| --- | --- |
| `figma_get_document_info` | 页面、画板与视口概览 |
| `figma_get_selection` | 当前选中的节点 |
| `figma_get_node` | 按 ID 读节点属性、样式与子层级 |
| `figma_find_nodes` | 按类型、名称、文本查找节点 |
| `figma_get_styles_and_variables` | 本地样式与变量集合 |
| `figma_list_fonts` | 可用字体 |
| `figma_create_nodes` | 声明式建树：Frame、Auto Layout、文本、SVG 等 |
| `figma_modify_nodes` | 改属性：位置、尺寸、填充、圆角、文本、字体等 |
| `figma_delete_nodes` | 删除节点 |
| `figma_arrange_nodes` | 克隆、重排、编组、布尔运算 |
| `figma_manage_pages` | 页面增删改与切换 |
| `figma_set_selection_and_viewport` | 选区与画布视图 |
| `figma_export_image` | 导出 PNG / JPG / SVG / PDF |
| `figma_eval` | 执行 Figma Plugin API 脚本 |

### EX Mini 窗口与标签页（10 个）

| 工具 | 作用 |
| --- | --- |
| `ex_list_windows` / `ex_list_tabs` | 窗口与标签页清单 |
| `ex_open_tab` | 新开标签页 |
| `ex_control_tab` | 激活、关闭、刷新、前进后退 |
| `ex_control_window` | 窗口尺寸、层级、前台 |
| `ex_create_window` | 新建工作区窗口 |
| `ex_manage_split` | 左右分屏 |
| `ex_manage_tab_groups` | 标签分组 |
| `ex_get_settings` / `ex_update_settings` | EX Mini 应用设置：主题、界面缩放、导出增强等 |

## 绘制规则从哪来

插件带 47 项配置，分 7 组。每一项都会变成系统提示里的一句话或一整节——不是注释，也不是文档。

| 分组 | 项数 | 管什么 |
| --- | --- | --- |
| 自定义规则 | 1 | 你自己补充的规则，排在最前，优先于通用规则 |
| 设计系统约束 | 10 | 复用组件、颜色绑定变量、文字样式、字体、主题模式 |
| 输入与执行规范 | 6 | 复制优先于新建、大文件分块读、Auto Layout、写入不可撤销 |
| 质量校验 | 6 | 规则语言、命名模板、校验强度与 9 项检查：裸 HEX、命名、对比度、文本溢出等 |
| 出图与验收 | 6 | 出图格式、倍率、范围、落盘目录与读图自检 |
| 操作权限 | 8 | 能否新建页面、主组件、样式，能否 detach 实例、删除节点，受保护图层名、变体命名 |
| 连接参数 | 10 | 端点地址、超时、重连、工具加载方式 |

在插件详情页的「设置」标签里改。除「连接参数」外改完即时生效；连接参数在插件加载时解析一次，改端口要重启插件。

## 用之前要知道

- EX Mini 要在运行，并且要打开一个设计文件。停在 Figma 首页时读不到文件。
- EX Mini 未运行时，工具仍会列出，但调用会失败；EX Mini 回来后会自动重连。
- 停用这个插件，工具与规则段会一起消失。
- 端点地址也可以用环境变量 `EX_MINI_MCP_URL` 或 `EX_MINI_MCP_PORT` 覆盖。
- Figma 的写入不进撤销栈。规则里写明了这一点：改重要画板前先克隆备份。

完整的配置说明在仓库 README 的配置项一节。
