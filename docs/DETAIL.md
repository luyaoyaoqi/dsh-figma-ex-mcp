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
| `figma_arrange_nodes` | Clone, reorder, group, boolean operations |
| `figma_manage_pages` | Create, rename, switch and delete pages |
| `figma_set_selection_and_viewport` | Selection and canvas view |
| `figma_export_image` | Export PNG / JPG / SVG / PDF |
| `figma_eval` | Run Figma Plugin API scripts |

### EX Mini windows and tabs (10)

| Tool | What it does |
| --- | --- |
| `ex_list_windows` / `ex_list_tabs` | Lists of windows and tabs |
| `ex_open_tab` | Open a tab |
| `ex_control_tab` | Activate, close, reload, go back and forward |
| `ex_control_window` | Window size, level, focus |
| `ex_create_window` | Create a workspace window |
| `ex_manage_split` | Side-by-side split |
| `ex_manage_tab_groups` | Tab groups |
| `ex_get_settings` / `ex_update_settings` | EX Mini app settings: theme, interface zoom, enhanced export |

## Where the drawing rules come from

The plugin ships 47 settings in 7 groups. Each one becomes a sentence or a whole section in the system prompt — not a comment, not documentation.

| Group | Settings | What it covers |
| --- | --- | --- |
| Custom rules | 1 | Rules you add yourself; they come first and outrank the general rules |
| Design system constraints | 10 | Reuse components, bind colours to variables, text styles, fonts, theme modes |
| Input and execution rules | 6 | Copy before creating, chunked reads of large files, Auto Layout, writes cannot be undone |
| Quality checks | 6 | Rule language, naming templates, strictness and 9 checks: raw HEX, naming, contrast, text overflow, and more |
| Export and verification | 6 | Export format, scale, range, output folder, and reading the image back |
| Permissions | 8 | Creating pages, main components and styles; detaching instances; deleting nodes; protected layer names; variant naming |
| Connection | 10 | Endpoint, timeouts, reconnect, how tools are loaded |

Change them on the plugin's **Settings** tab. Everything except **Connection** applies immediately; the connection group is resolved once when the plugin loads, so a new port needs a plugin restart.

## Before you use it

- EX Mini has to be running with a design file open. A tab on the Figma home page has no file to read.
- While EX Mini is closed the tools stay listed but calls fail; they reconnect on their own once the app returns.
- Disabling the plugin removes both the tools and the rules section.
- The endpoint can also be overridden with the `EX_MINI_MCP_URL` or `EX_MINI_MCP_PORT` environment variables.
- Writes to Figma do not go on the undo stack. The rules say so: clone a frame before changing an important one.

The full list of settings is in the configuration section of the repository README.
