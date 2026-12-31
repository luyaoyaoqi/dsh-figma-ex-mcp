![The agent calls EX Mini over a local MCP endpoint, and EX Mini drives the open Figma design file](preview.svg)

## How it works

The plugin carries no Figma logic of its own. It does two things: mount EX Mini's local MCP endpoint as a server row, and write a block of drawing rules into the system prompt.

| Step | What happens |
| --- | --- |
| 1 | On load the endpoint is resolved (`http://127.0.0.1:3846/mcp` by default; the port follows EX Mini's own setting) and mounted as an MCP server row |
| 2 | The agent picks up the tools EX Mini exposes — 24 of them |
| 3 | Every call runs inside EX Mini and reads or writes **the design file you currently have open** |
| 4 | At the same time the rules are injected as a `figma-ex-mcp:rules` system prompt section, so the agent knows to reuse components, bind variables and check its own output |

## The tools

### The Figma file (14)

| Tool | What it does |
| --- | --- |
| `figma_get_document_info` | Pages, frames and viewport at a glance |
| `figma_get_selection` | The currently selected nodes |
| `figma_get_node` | One node by ID: properties, styles, children |
| `figma_find_nodes` | Find nodes by type, name or text |
| `figma_get_styles_and_variables` | Local styles and variable collections |
| `figma_list_fonts` | Fonts available in the file |
| `figma_create_nodes` | Build a node tree: frames, Auto Layout, text, SVG |
| `figma_modify_nodes` | Change properties: position, size, fills, radius, text, font |
| `figma_delete_nodes` | Delete nodes |
| `figma_arrange_nodes` | Clone, reparent, reorder, group, boolean operations |
| `figma_manage_pages` | Create, rename, switch and delete pages |
| `figma_set_selection_and_viewport` | Selection and canvas viewport |
| `figma_export_image` | Export PNG / JPG / SVG / PDF |
| `figma_eval` | Run Figma Plugin API scripts |

### EX Mini windows and tabs (10)

| Tool | What it does |
| --- | --- |
| `ex_list_windows` / `ex_list_tabs` | Window and tab listings |
| `ex_open_tab` | Open a new tab |
| `ex_control_tab` | Activate, close, reload, back and forward |
| `ex_control_window` | Window bounds, focus and presentation |
| `ex_create_window` | Create a workspace window |
| `ex_manage_split` | Left/right split view |
| `ex_manage_tab_groups` | Tab groups |
| `ex_get_settings` / `ex_update_settings` | EX Mini app settings: theme, zoom, export enhancements |

## Where the drawing rules come from

The plugin has 37 settings in 7 groups. Switches cover only the general method and safety valves; what a particular design system looks like (fonts, referenced library, theme modes, naming conventions, icon size) goes into **Custom rules** as examples, not as switches.

| Group | Items | What it governs |
| --- | --- | --- |
| Custom rules | 1 | Your own rules, highest priority; the examples show how to write fonts, library, theme modes, naming and other specifics |
| Design system constraints | 4 | Component reuse, colour variables, text styles, text style strategy |
| Input and execution rules | 5 | Clone over create, chunked reads, realistic content, Auto Layout, irreversible writes |
| Quality checks | 4 | Rule language, check level, 9 checks, violations in the final report |
| Export and verification | 6 | Export and read back, disk output, format, scale, scope, directory |
| Permissions | 7 | Creating pages, main components, styles, prototype links; detaching, deleting; protected layer names |
| Connection parameters | 10 | Endpoint, timeouts, reconnection, tool loading |

All groups but Connection take effect immediately. Connection parameters are resolved once when the plugin loads, so changing the port requires a plugin restart.

## Before you use it

- EX Mini must be running with a design file open. On the Figma home screen the file cannot be read.
- While EX Mini is down the tools are still listed but calls fail; the plugin reconnects automatically when it comes back.
- Disabling this plugin removes both the tools and the rules section.
- The endpoint can also be overridden with the `EX_MINI_MCP_URL` or `EX_MINI_MCP_PORT` environment variables.
- Writes to Figma do not go on the undo stack. The rules say so: clone a frame before changing an important one.

The full list of settings is in the configuration section of the repository README.
