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

插件带 37 项配置，分 7 组：开关只管「怎么画」的通用方法和安全阀，具体某个设计系统长什么样（字体、引用的库、主题模式、命名约定、图标尺寸等）写在「规则清单」里，不占开关。

| 组 | 项数 | 管什么 |
| --- | --- | --- |
| 自定义规则 | 1 | 你自己补充的规则，优先级最高；示例里给了字体、库、主题模式、命名等具体取值的写法 |
| 设计系统约束 | 4 | 复用组件、颜色绑变量、字体走样式、文字样式选择策略 |
| 输入与执行规范 | 5 | 复制优先、大读取切分、真实语料、Auto Layout、写入不可撤销 |
| 质量校验 | 4 | 规则语言、校验强度、9 项检查、违规写进回报 |
| 出图与验收 | 6 | 画完出图核对、落盘、格式、倍率、范围与目录 |
| 操作权限 | 7 | 能否新建页面、主组件、样式、原型连接，能否 detach、删除，受保护图层名 |
| 连接参数 | 10 | 端点地址、超时、重连、工具加载方式 |

除「连接参数」外改完即时生效；连接参数在插件加载时解析一次，改端口要重启插件。

## 用之前要知道

- EX Mini 要在运行，并且要打开一个设计文件。停在 Figma 首页时读不到文件。
- EX Mini 未运行时，工具仍会列出，但调用会失败；EX Mini 回来后会自动重连。
- 停用这个插件，工具与规则段会一起消失。
- 端点地址也可以用环境变量 `EX_MINI_MCP_URL` 或 `EX_MINI_MCP_PORT` 覆盖。
- Figma 的写入不进撤销栈。规则里写明了这一点：改重要画板前先克隆备份。

完整的配置说明在仓库 README 的配置项一节。
