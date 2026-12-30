/**
 * dsh-figma-ex-mcp — Host half.
 *
 * Connects the agent to the EX Mini desktop app's local MCP endpoint and owns
 * the working rules the agent follows while drawing in the open Figma file.
 *
 * Two things live here:
 *
 * 1. A `Config` export. Every tunable value a user may flip sits in it, so a user
 *    changes the plugin's behaviour in the plugin's settings page or in the
 *    profile patch — a file that survives upgrades.
 * 2. An `apply` that does two things with that configuration:
 *    - it registers the MCP server row through `ctx.mcpManager`, so the
 *      connection settings below are the ones the endpoint is actually reached
 *      with, rather than a second copy in the patch file that could drift;
 *    - it turns the enabled drawing rules into one system-prompt section.
 *
 * The rules are advisory on purpose: this plugin never blocks a tool call, so a
 * wrong switch slows the agent down but cannot break a drawing session.
 *
 * The configuration is declared once, in {@link SPEC}. The schema, the rule text
 * and the client's grouped layout all read from that one list, so a new switch
 * cannot appear in one place and be forgotten in another.
 *
 * @module dsh-figma-ex-mcp
 */

import z from '@deepseek-ai/schemastery';

/**
 * Services this plugin needs.
 *
 * A Host plugin may only reach a service it declared here, so both are named:
 * `systemPrompt` carries the drawing rules into the assembled prompt, and
 * `mcpManager` mounts the EX Mini server row.
 */
export const inject = ['systemPrompt', 'mcpManager'];

/**
 * Placement of the rules section relative to the other system-prompt sections.
 *
 * `MCP_SERVERS` (3100) holds the tool catalogue for the MCP server, so the rules
 * follow it: the agent reads what the tools are first, then how it is expected to
 * use them. The gap to `TOOLS_SDK` (5000) keeps other plugins free to insert
 * their own sections in between.
 */
const RULES_SECTION_ORDER = 3200;

/** Name of the one system-prompt section this plugin registers. */
const RULES_SECTION_NAME = 'figma-ex-mcp:rules';

/** Name the MCP server row is registered under. */
const SERVER_NAME = 'figma-ex-mcp';

/** Fallback endpoint, used when nothing else resolves a port. */
const FALLBACK_MCP_URL = 'http://127.0.0.1:3846/mcp';

/**
 * The groups the settings page shows, in order.
 *
 * The grouping is by what the switch is for: the first three describe how the
 * agent should draw, the fourth limits what it may change.
 */
const GROUPS = [
	{
		id: 'project',
		title: { zh: '项目约定', en: 'Project conventions' },
		hint: {
			zh: '这一组写的是你这个项目自己的规矩，优先于后面的通用规则。通用规则管「怎么做事」，这里管「这个项目是什么样」。',
			en: 'This group holds the rules of your own project. They outrank the general rules below: the general rules say how to work, this says what this project looks like.',
		},
	},
	{ id: 'designSystem', title: { zh: '设计系统约束', en: 'Design system constraints' } },
	{ id: 'execution', title: { zh: '输入与执行规范', en: 'Input and execution rules' } },
	{ id: 'quality', title: { zh: '质量校验', en: 'Quality checks' } },
	{ id: 'exporting', title: { zh: '出图与验收', en: 'Export and verification' } },
	{ id: 'permissions', title: { zh: '操作权限', en: 'Permissions' } },
	{
		id: 'connection',
		title: { zh: '连接参数', en: 'Connection' },
		hint: {
			zh: '这一组决定 MCP 服务行怎么挂载。改动不会自动生效，重启插件后才会用上新值。',
			en: 'This group decides how the MCP server row is mounted. A change does not apply on its own; restart the plugin to pick it up.',
		},
	},
];

/**
 * The checks the `checkItems` switch can name.
 *
 * Each check carries its own instruction, so picking one tells the agent what
 * to look for rather than only naming it.
 */
const CHECK_NAMES = {
	rawHex: {
		zh: '裸 HEX 填充',
		en: 'raw HEX fills',
		rule: {
			zh: '发现裸 HEX 填充（`fills` 里没有 `boundVariables.color`）时，在回报里点名它属于哪一处，不要默默放过。',
			en: 'When a raw HEX fill appears (no `boundVariables.color` on `fills`), name it and where it is in the report instead of passing it by.',
		},
	},
	naming: {
		zh: '不合规的画板/图层命名',
		en: 'a non-conforming frame or layer name',
		rule: {
			zh: '画板或图层命名不合规时点名（`Frame 30` / `Rectangle 3901` 这类无意义名也算）。',
			en: 'Name a frame or layer whose name does not conform (names like `Frame 30` / `Rectangle 3901` count too).',
		},
	},
	detachedInstance: {
		zh: '被 detach 的实例',
		en: 'a detached instance',
		rule: {
			zh: '有实例被 detach 成普通图层时点名，并说明是哪一个。',
			en: 'Name any instance that was detached into plain layers, and say which one.',
		},
	},
	contrast: {
		zh: '对比度不足',
		en: 'low contrast',
		rule: {
			zh: '文字与背景的对比度明显不足时点名，并指出是哪一处。',
			en: 'Name any text whose contrast against its background is clearly too low, and say where it is.',
		},
	},
	textOverflow: {
		zh: '文本溢出或截断',
		en: 'text overflow or clipping',
		rule: {
			zh: '文本被截断、溢出容器或行数异常时点名。',
			en: 'Name text that is clipped, overflows its container, or wraps to an unexpected number of lines.',
		},
	},
	duplicateName: {
		zh: '同名重复图层',
		en: 'duplicate layer names',
		rule: {
			zh: '同一层里出现同名图层时点名，指出重复的是哪些。',
			en: 'Name duplicate layer names within the same layer, and say which ones repeat.',
		},
	},
	imageNaming: {
		zh: '图片资源命名',
		en: 'image asset naming',
		rule: {
			zh: '图片资源命名含糊或重复时点名。',
			en: 'Name image assets whose name is vague or duplicated.',
		},
	},
	componentProps: {
		zh: '组件属性缺失',
		en: 'missing component properties',
		rule: {
			zh: '实例该有的组件属性缺失或没被赋值时点名。',
			en: 'Name instances that are missing a component property they should carry, or whose property is unset.',
		},
	},
	variableNaming: {
		zh: '变量与集合命名',
		en: 'variable and collection naming',
		rule: {
			zh: '变量集合、主题模式或变量名不合规时点名（`Collection 1`、`Mode 1` 这类默认名也算）。',
			en: 'Name a variable collection, theme mode or variable whose name does not conform (default names like `Collection 1` or `Mode 1` count too).',
		},
	},
};

/**
 * One configurable switch.
 *
 * `rule` is the instruction the switch contributes to the system prompt. Each
 * entry is a pair of lines (Chinese, English); the first pair of a switch that
 * takes a value wins, so a switch with two behaviours (allowed / not allowed)
 * picks the one that matches the current value.
 *
 * @typedef {object} SwitchSpec
 * @property {string} key - the configuration key.
 * @property {string} group - the group id the switch belongs to.
 * @property {'bool'|'enum'|'number'|'string'|'stringList'|'textList'} kind - the value shape.
 * @property {unknown} default - the value used when the row leaves it out.
 * @property {string[]} [options] - the allowed values of an enum switch.
 * @property {{zh: string, en: string}} title - the short label.
 * @property {{zh: string, en: string}} description - the grey line under the label.
 * @property {[string, string][]} rules - the instruction this switch adds.
 */

/** @type {SwitchSpec[]} */
const SPEC = [
	{
		key: 'customInstructions',
		group: 'project',
		kind: 'textList',
		default: [],
		title: { zh: '自定义项目约定', en: 'Custom project conventions' },
		description: { zh: '这个项目自己的规矩，一条一行；写在最前面，优先于通用规则', en: "This project's own rules, one per line; they come first and outrank the general rules" },
		detail: (value, language) => {
			const lines = (Array.isArray(value) ? value : []).map((item) => String(item).trim()).filter((item) => item !== '');
			if (lines.length === 0) return [];
			return [
				language === 'zh'
					? '下面是本项目自己的约定，优先级高于后面的通用规则；两者冲突时以这里为准：'
					: "These are this project's own conventions. They outrank the general rules below, and win where the two conflict:",
				...lines.map((line) => `- ${line}`),
			];
		},
	},
	{
		key: 'reuseComponents',
		group: 'designSystem',
		kind: 'bool',
		default: true,
		title: { zh: '复用已有组件', en: 'Reuse existing components' },
		description: { zh: '先找同类组件再实例化；状态走变体、文案走组件属性', en: 'Look for a matching component before drawing; state as variants, copy as component properties' },
		rules: [
			['true', '画图前先找现成组件（`figma_find_nodes` 按名称/类型查）：**团队库里的组件优先于文件里自建的**，有就实例化，没有才新建。', 'Look for a ready-made component first (`figma_find_nodes` by name or type): **a component from the team library outranks one drawn in this file**. Instance it when one exists, draw a new one only when none does.'],
			['true', '库组件的主组件不在当前文件里，文件里只有它的实例——要读库组件的结构用 `await instance.getMainComponentAsync()`，`find_nodes` 找不到库里的主组件是正常的。', "A library component's main component does not live in this file; the file only holds its instances — read its structure with `await instance.getMainComponentAsync()`. `find_nodes` not finding the library's main component is expected."],
			['true', '状态差异走同一组件的变体，文案差异走组件属性（text / boolean / instance-swap），不要为一句文案复制组件。', 'State differences become variants of one component and copy differences become component properties (text / boolean / instance-swap); never copy a component just to change a word.'],
			['true', '改组件优先于改实例：先改主组件让所有实例跟随。确需 detach 时记录原因。', 'Change the component before changing an instance: edit the main component and let every instance follow. If a detach is truly needed, record why.'],
		],
	},
	{
		key: 'bindColorVariables',
		group: 'designSystem',
		kind: 'bool',
		default: true,
		title: { zh: '颜色绑定变量', en: 'Bind colors to variables' },
		description: { zh: '颜色绑变量或样式，不写裸 HEX', en: 'Bind colors to variables or styles, never raw HEX' },
		rules: [
			['true', '颜色优先绑定已有的颜色变量或样式（读 `figma_get_styles_and_variables`），不要写裸 HEX。', 'Bind colors to the existing variables or styles (read `figma_get_styles_and_variables`) instead of writing raw HEX.'],
			['true', '确实没有对应变量时，**新建一个语义变量**（名字按项目的变量命名约定）再绑上去——新建变量比写裸值更安全，也才能被复用和换肤。', 'When no variable exists for a colour, **create a semantic variable** (named by the project\'s variable naming convention) and bind that — a new variable beats a raw value, and it can be reused and re-themed.'],
			['true', '只有当这个值确实是临时值、不会复用、也不参与换肤时才写裸 HEX，并说明这是临时值。', 'Write a raw HEX only when the value really is throwaway — not reused, not part of a theme — and say that it is temporary.'],
			['true', '复用远程库变量时保留 `boundVariables.color` 别名；用 `figma.variables.setBoundVariableForPaint` 绑定。', 'When reusing a library variable keep the `boundVariables.color` alias; bind with `figma.variables.setBoundVariableForPaint`.'],
			['true', '写 `fills` / `strokes` 时：`"#RRGGBB"` / `"#RRGGBBAA"` 简写最省事；必须传标准 `Paint[]` 时，里面的 `color` 是 `{r, g, b}` **0 到 1** 的小数，透明度另放在外层 `opacity`——写成 0-255 会得到全黑或全白。', 'When writing `fills` / `strokes`: the `"#RRGGBB"` / `"#RRGGBBAA"` shorthand is simplest; with a standard `Paint[]` the `color` is `{r, g, b}` in **0 to 1**, with transparency in the outer `opacity` — 0-255 gives you black or white.'],
		],
	},
	{
		key: 'useTextStyles',
		group: 'designSystem',
		kind: 'bool',
		default: true,
		title: { zh: '字体走文字样式', en: 'Use text styles' },
		description: { zh: '字号字重只来自文字样式或变量', en: 'Take font size and weight from text styles or variables only' },
		rules: [
			['true', '字号与字重只来自文字样式或变量，不在画板上试字号。', 'Font size and weight come only from text styles or variables; never try sizes on the canvas.'],
			['true', '新建文字前先查远程库文字样式；本文件没有时，从同类现有图层复制 `fontName`/`fontSize`，不自造字重。', 'Look up a library text style before creating text; when the file has none, copy `fontName`/`fontSize` from a similar existing layer instead of inventing a weight.'],
			['true', '用 `figma_eval` 改文字前先 `await figma.loadFontAsync(fontName)`——`create_nodes` / `modify_nodes` 会自动加载字体，eval 不会；字体族可能不存在时先用 `figma_list_fonts` 确认可用。', 'Before changing text through `figma_eval`, `await figma.loadFontAsync(fontName)` first — `create_nodes` / `modify_nodes` load fonts for you, `eval` does not; check `figma_list_fonts` when the family may not exist.'],
		],
	},
	{
		key: 'textStyleStrategy',
		group: 'designSystem',
		kind: 'enum',
		default: 'library',
		options: ['library', 'size'],
		title: { zh: '文字样式策略', en: 'Text style strategy' },
		description: { zh: '按语义选远程库样式，或只按字号档', en: 'Pick a library text style by meaning, or by size step alone' },
		rules: [
			['library', '文字样式按语义选：先读这个文件里**实际存在**的样式（`figma_get_styles_and_variables`），再按文案角色（正文 / 小字 / 标题）挑最贴近的一个。', 'Pick text styles by meaning: read the styles this file actually has (`figma_get_styles_and_variables`) first, then choose the one closest to the role (body / caption / headline).'],
			['library', '不要凭记忆套用别的库的样式名；库里的名字和本文件不同就以本文件为准。', 'Never apply another library\'s style names from memory; if the names differ, this file wins.'],
			['library', '库里没有匹配样式时**退回按字号档选**，不要因为找不到样式而停下或卡住。', 'When the library has no matching style, **fall back to the size step** — never stall or block because a style was not found.'],
			['size', '文字样式只按字号档选，不追求语义命名。', 'Pick text styles by size step alone; do not chase semantic names.'],
		],
	},
	{
		key: 'chineseFont',
		group: 'designSystem',
		kind: 'string',
		default: '',
		width: 180,
		title: { zh: '中文主字体', en: 'Chinese font' },
		description: { zh: '中文用哪个字体家族（留空 = 沿用文件里已有的）', en: 'Which family Chinese text uses (empty = keep whatever the file has)' },
		rules: [
			['__set__', '中文只用 `{value}`；文件里已有的其他中文字体家族属于历史遗留，不要再增加。', 'Chinese text uses `{value}` only; the other Chinese families already in the file are legacy — do not add more.'],
			['__default__', '中文沿用文件里已有的主中文字体，不要再引入新的中文字体家族。', 'Chinese text keeps the main Chinese family the file already uses; do not introduce another one.'],
		],
	},
	{
		key: 'latinFont',
		group: 'designSystem',
		kind: 'string',
		default: '',
		width: 180,
		title: { zh: '数字西文字体', en: 'Latin and number font' },
		description: { zh: '数字、英文与代码用哪个字体（留空 = 沿用文件里已有的）', en: 'Which font numbers, English and code use (empty = keep whatever the file has)' },
		rules: [
			['__set__', '数字、英文与代码用 `{value}`。', 'Numbers, English and code use `{value}`.'],
			['__default__', '数字、英文与代码沿用文件里已有的西文字体。', 'Numbers, English and code keep the Latin font the file already uses.'],
		],
	},
	{
		key: 'libraryHint',
		group: 'designSystem',
		kind: 'string',
		default: '',
		width: 220,
		title: { zh: '引用的 UI 设计库', en: 'Referenced UI library' },
		description: { zh: '这个项目引用哪个团队库（留空 = 不限定）', en: 'Which team library this project uses (empty = no constraint)' },
		rules: [
			['__set__', '本项目引用的 UI 设计库：{value}。库里的组件、变量与样式优先于文件里自建的；库里没有的，再按业务需要新建。', 'The UI library this project uses: {value}. The library\'s components, variables and styles come first; only what the library does not cover is drawn new, for the business at hand.'],
		],
	},
	{
		key: 'themeModes',
		group: 'designSystem',
		kind: 'stringList',
		default: [],
		freeform: true,
		title: { zh: '主题模式', en: 'Theme modes' },
		description: { zh: '变量集合里的主题模式名（留空 = 不限定）', en: 'The theme modes of the variable collection (empty = no constraint)' },
		detail: (value, language) => {
			const modes = (Array.isArray(value) ? value : []).map((item) => String(item).trim()).filter((item) => item !== '');
			if (modes.length === 0) return [];
			return [
				language === 'zh'
					? `本文件的主题模式：${modes.join('、')}。切换配色风格时**只改变量在各模式下的取值**，不要改组件结构，也不要另建一套平行的颜色变量。`
					: `The theme modes in this file: ${modes.join(', ')}. Switching a colour style changes **the variable values per mode** — not the component structure, and never a parallel set of colour variables.`,
			];
		},
	},
	{
		key: 'variableNamingHint',
		group: 'designSystem',
		kind: 'string',
		default: '',
		width: 220,
		title: { zh: '变量命名约定', en: 'Variable naming convention' },
		description: { zh: '变量怎么命名（如 `brand/500`；留空 = 沿用文件里既有的）', en: 'How variables are named (e.g. `brand/500`; empty = follow the file)' },
		rules: [
			['__set__', '变量命名约定：{value}。新建变量时按这个约定命名，不要另起一套。', 'The variable naming convention: {value}. Name new variables by it; do not start a second convention.'],
		],
	},
	{
		key: 'iconSize',
		group: 'designSystem',
		kind: 'number',
		default: 0,
		min: 0,
		max: 512,
		step: 1,
		title: { zh: '图标组件尺寸', en: 'Icon component size' },
		description: { zh: '图标主组件的画布边长（0 = 不限制）', en: 'The canvas side of an icon main component (0 = no constraint)' },
		detail: (value, language) => {
			const size = Number(value);
			if (!Number.isFinite(size) || size <= 0) return [];
			return [
				language === 'zh'
					? `图标做成组件，主组件画布 ${size}×${size}。不要靠缩放实例来凑尺寸——缩放会让图标和内部文字变形；需要别的尺寸就用变体。`
					: `Icons become components on a ${size}×${size} canvas. Do not scale instances to fit — scaling distorts the icon and any text inside; use a variant when another size is needed.`,
			];
		},
	},
	{
		key: 'preferCloneOverCreate',
		group: 'execution',
		kind: 'bool',
		default: true,
		title: { zh: '复制优先于新建', en: 'Prefer cloning over creating' },
		description: { zh: 'clone 同类节点再改文案，自动带上变量绑定', en: 'Clone a matching node and change its text; the clone keeps its bindings' },
		rules: [
			['true', '新建图层前先找一个同类型参照图层，clone 其样式再改文案 —— 这样天然带变量绑定与字重。', 'Before creating a layer, find a similar one and clone its styling, then change the text — the clone keeps its variable bindings and weights.'],
			['true', '优先复制现成节点而不是手写等价样式：读源节点的 `fills`/`effects`/`strokes` 再赋给目标节点，会一并带上变量绑定。', 'Prefer copying an existing node over hand-writing an equivalent: read the source `fills`/`effects`/`strokes` and assign them to the target, which carries the variable bindings along.'],
			['true', '文件里已有的圆角、间距、字号就是本项目的刻度：新画的东西跟同类节点保持同一量级，不要自创一档。', 'The radii, spacings and sizes already in the file are this project\'s scale: keep new work on the same measure as its neighbours instead of inventing a step.'],
			['true', '不要新建一个重复的画板来改内容——改动在既有画板上原地做。', 'Do not create a duplicate frame to change content in — edit the existing frame in place.'],
		],
	},
	{
		key: 'chunkLargeReads',
		group: 'execution',
		kind: 'bool',
		default: true,
		title: { zh: '大文件读取切分执行', en: 'Chunk large reads' },
		description: { zh: '按页→画板→节点块分批，避免堵死队列', en: 'Split reads by page → frame → node block so the queue never jams' },
		rules: [
			['true', '读取大画布或多页文件时必须切分后分步或分布执行，不要一把梭全量扫描。', 'When reading a large canvas or a multi-page file, split the work into steps and run the independent parts in parallel; never scan everything in one call.'],
			['true', '先取目录级元数据（页面 ID、画板 ID、节点名与类型），据此定位目标，再只读需要的子树；禁止一上来就 `findAll` 整个文件。', 'Take the directory metadata first (page ID, frame ID, node name and type), locate the target, then read only that subtree; never `findAll` the whole file up front.'],
			['true', '按「页 → 画板 → 节点块」分批，每批几十个节点、单独一次请求；互不依赖的块可以并发，某块超时先降粒度再重试，不要整轮重来。', 'Batch by page → frame → node block, a few dozen nodes per request; independent blocks may run concurrently, and a block that times out retries smaller rather than restarting the whole round.'],
			['true', '原因：Figma 编辑器插件跑在单线程里，一次重型全文件遍历会堵住整个队列，后续请求（包括只读）一起超时。', 'Why: the Figma editor plugin runs on a single thread, so one heavy full-file traversal blocks the whole queue and every later request (read-only ones too) times out.'],
			['true', '在 `figma_eval` 里查节点用 `await helpers.getNodeById(id)` 或 `await figma.getNodeByIdAsync(id)`，不要用同步的 `getNodeById`——多页文件下同步版拿不到节点。', 'Inside `figma_eval`, look nodes up with `await helpers.getNodeById(id)` or `await figma.getNodeByIdAsync(id)`, not the synchronous `getNodeById` — in a multi-page file the synchronous call comes back empty.'],
		],
	},
	{
		key: 'fillRealContent',
		group: 'execution',
		kind: 'bool',
		default: false,
		title: { zh: '文案用真实语料', en: 'Fill with realistic content' },
		description: { zh: '真实语料替代 Lorem ipsum', en: 'Realistic content instead of Lorem ipsum' },
		rules: [
			['true', '画板上的文案要是「像真的」：用该产品领域里的真实名词（产品名、人名、科目名等），长度要有分布（超长、空态、三行、一行都有）。', 'The copy on a board must look real: real names from the product\'s own domain (product names, people, subjects), with a spread of lengths (very long, empty state, three lines, one line).'],
			['true', '不要用 Lorem ipsum —— 它既不暴露排版问题，也不体现业务语境。', 'Never Lorem ipsum — it hides layout problems and carries no business context.'],
		],
	},
	{
		key: 'contentDomainHint',
		group: 'execution',
		kind: 'string',
		default: '',
		width: 280,
		title: { zh: '业务语料提示', en: 'Domain vocabulary hint' },
		description: { zh: '这个项目写什么内容（留空 = 不限定）', en: 'What this project is about (empty = no constraint)' },
		rules: [
			['__set__', '本项目的业务语境：{value}。画板文案按这个语境取真实名词。', 'The domain of this project: {value}. Take the board copy from real names in that domain.'],
		],
	},
	{
		key: 'autoLayout',
		group: 'execution',
		kind: 'enum',
		default: 'prefer',
		options: ['auto', 'prefer', 'required'],
		title: { zh: '自动布局策略', en: 'Auto layout policy' },
		description: { zh: '新建容器要不要用 Auto Layout', en: 'Whether new containers use Auto Layout' },
		rules: [
			['*', '用 Auto Layout 建容器时：`layoutMode` 选 `VERTICAL` / `HORIZONTAL`，`itemSpacing` 与 `padding*` 写明确的值，对齐用 `primaryAxisAlignItems` / `counterAxisAlignItems`；要固定高度就把 `layoutSizingVertical` 设成 `"FIXED"` 并显式给高度，否则容器纵向 hug 内容、高度会随文字变化。', 'When building a container with Auto Layout: pick `VERTICAL` / `HORIZONTAL` for `layoutMode`, give `itemSpacing` and `padding*` explicit values, align with `primaryAxisAlignItems` / `counterAxisAlignItems`; to pin the height set `layoutSizingVertical` to `"FIXED"` and pass an explicit height, otherwise the container hugs its content vertically and the height follows the text.'],
			['*', 'Auto Layout 的字段只有 `create_nodes` 能直接写；`modify_nodes` 不含布局字段，要改既有节点的布局走 `figma_eval`。', 'Only `create_nodes` takes the Auto Layout fields directly; `modify_nodes` has no layout fields, so changing an existing node\'s layout goes through `figma_eval`.'],
			['*', 'Auto Layout 容器里只有个别元素要固定位置时，把它的 `layoutPositioning` 设成 `"ABSOLUTE"`——容器本身仍然是 Auto Layout，只有这一个子元素脱离出去。整块放弃 Auto Layout（海报、插画、图表、像素级还原）是另一回事。', 'When only one element inside an Auto Layout container needs a fixed position, set its `layoutPositioning` to `"ABSOLUTE"` — the container stays on Auto Layout and just that child steps out. Giving up on Auto Layout for a whole board (posters, illustrations, charts, pixel-accurate reproductions) is a different thing.'],
			['auto', '新建容器前先看同类节点：文件里的容器用了 Auto Layout 就跟着用，没用就保持绝对定位——新东西要和这个文件的习惯一致。', 'Before creating a container, look at its neighbours: if the file\'s containers use Auto Layout, use it; if not, keep absolute positioning — new work should match the file\'s habit.'],
			['prefer', '新建容器尽量用 Auto Layout，而不是用绝对定位堆位置；但海报、插画、图表、像素级还原既有画面这类固定排版除外。', 'Prefer Auto Layout over stacking things at absolute positions; fixed layouts (posters, illustrations, charts, pixel-accurate reproductions of an existing screen) are the exception.'],
			['required', '所有**新建**容器一律用 Auto Layout；**既有容器不改造**——给老画板加 Auto Layout 会重排子元素、造成位移，而画布写入不可撤销。', 'Every **new** container uses Auto Layout; leave existing containers alone — switching an old frame to Auto Layout reflows its children and shifts the layout, and canvas writes cannot be undone.'],
		],
	},
	{
		key: 'warnIrreversibleWrite',
		group: 'execution',
		kind: 'bool',
		default: true,
		title: { zh: '写入前提醒不可撤销', en: 'Warn that writes cannot be undone' },
		description: { zh: '画布写入不进撤销栈，改前先备份', en: 'Canvas writes do not enter the undo stack; back up first' },
		rules: [
			['true', '画布写入不进 Figma 的撤销栈，删了就是删了。改重要画板前先 clone 一份备份；批量改动前先跟用户确认改哪些。', 'Canvas writes do not enter Figma\'s undo stack — a change is a change. Clone a backup before touching an important board, and confirm the scope before a batch edit.'],
		],
	},
	{
		key: 'ruleLanguage',
		group: 'quality',
		kind: 'enum',
		default: 'zh',
		options: ['zh', 'en'],
		title: { zh: '规则文本语言', en: 'Rule language' },
		description: { zh: '系统提示里的规则用中文还是英文写', en: 'Whether the rules in the system prompt are written in Chinese or English' },
		rules: [],
	},
	{
		key: 'verifyAfterDraw',
		group: 'exporting',
		kind: 'bool',
		default: true,
		title: { zh: '画完出图验收', en: 'Verify with an export after drawing' },
		description: { zh: '写完出图验收，再继续改', en: 'Export and check the result after each write' },
		rules: [
			['true', '每次写完画布，用 `figma_export_image` 出图并**读图核对**，再继续改——画布写入不可撤销，而节点树里看不出排版塌没塌、文字溢没溢出。', 'After every write, export with `figma_export_image` and read the image back before continuing — canvas writes cannot be undone, and the node tree does not show whether the layout collapsed or the text overflowed.'],
			['true', '验收用的导出**不必带 `savePath`**：MCP 会把图直接返回给模型。落盘留给真正要交付给用户的图。', 'A verification export does not need `savePath`: the MCP tool returns the image to the model directly. Leave writing files to the images you actually hand to the user.'],
			['true', '边画边看，别攒到最后；出图只覆盖当前画板或选区，不要导出整页。', 'Check as you go rather than at the end; export the current frame or selection, never the whole page.'],
		],
	},
	{
		key: 'autoExportImages',
		group: 'exporting',
		kind: 'bool',
		default: false,
		title: { zh: '导出图片落盘', en: 'Save exported images to disk' },
		description: { zh: '要交给用户的图都落盘到工作区', en: 'Write the images you hand to the user to the workspace' },
		rules: [
			['true', '凡是要交给用户的图，`figma_export_image` 都带 `savePath` 落盘到工作区，并把真实路径回报给用户。验收用的临时导出不受这条约束。', 'Every image you hand to the user goes through `figma_export_image` with `savePath` so the file lands in the workspace, and the real path is reported. The throwaway exports you verify with are not covered by this.'],
		],
	},
	{
		key: 'frameNamePattern',
		group: 'quality',
		kind: 'string',
		default: '',
		width: 280,
		title: { zh: '画板命名模板', en: 'Frame name pattern' },
		description: { zh: '新画板叫什么（留空 = 不强制）', en: 'What a new frame is called (empty = not enforced)' },
		rules: [
			['__set__', '新画的板命名为 `{value}`，占位符照这个结构替换成实际内容。', 'Name a new frame `{value}`, replacing the placeholders with the real content.'],
		],
	},
	{
		key: 'pageNamePattern',
		group: 'quality',
		kind: 'string',
		default: '',
		width: 280,
		title: { zh: '页面命名模板', en: 'Page name pattern' },
		description: { zh: '新建 Figma 页面叫什么（留空 = 不强制）', en: 'What a new Figma page is called (empty = not enforced)' },
		rules: [
			['__set__', '新建的 Figma 页面命名为 `{value}`，占位符照这个结构替换成实际内容。', 'Name a new Figma page `{value}`, replacing the placeholders with the real content.'],
		],
	},
	{
		key: 'checkLevel',
		group: 'quality',
		kind: 'enum',
		default: 'warn',
		options: ['off', 'warn', 'strict'],
		title: { zh: '校验强度', en: 'Check level' },
		description: { zh: '关 / 提示 / 严格（严格也只是点名，不拦截）', en: 'Off / warn / strict (strict still only names, never blocks)' },
		rules: [
			['strict', '校验从严：任何不合规项（裸色、命名不合规、实例被 detach、文本溢出、同名图层等）都必须在最终回报里逐条点名，不能只在心里记下。', 'Check strictly: every violation (raw colour, a non-conforming name, a detached instance, clipped text, duplicate layer names, and the rest) must be listed one by one in the final report.'],
			['warn', '校验照常进行：不合规项在最终回报里点名即可。', 'Run the checks as usual: name each violation in the final report.'],
			['off', '本次不做质量校验：不要检查、也不要回报上面这些违规项。', 'Do not run quality checks this time: do not check for, or report, any of the violations above.'],
		],
	},
	{
		key: 'checkItems',
		group: 'quality',
		kind: 'stringList',
		default: ['rawHex', 'naming', 'variableNaming', 'detachedInstance', 'contrast', 'textOverflow', 'duplicateName', 'imageNaming', 'componentProps'],
		title: { zh: '参与校验的项目', en: 'Checks to run' },
		description: { zh: '参与校验的项目', en: 'Which checks take part' },
		// `config` is the whole resolved configuration, so this item can step
		// aside when the check level is off. The check level is the master
		// switch: a list of checks that keeps demanding a report while the
		// level says off is a contradiction in the prompt.
		detail: (value, language, config) => {
			if (config?.checkLevel === 'off') return [];
			const picked = Array.isArray(value) ? value.filter((key) => CHECK_NAMES[key] !== undefined) : [];
			if (picked.length === 0) return [];
			const names = picked.map((key) => CHECK_NAMES[key][language]).join(language === 'zh' ? '、' : ', ');
			const head =
				language === 'zh'
					? `本次要检查：${names}；命中就在回报里点名。`
					: `Run these checks this time: ${names}. Name every hit in the report.`;
			return [head, ...picked.map((key) => CHECK_NAMES[key].rule[language])];
		},
	},
	{
		key: 'reportViolationsInReply',
		group: 'quality',
		kind: 'bool',
		default: true,
		title: { zh: '违规写进最终回报', en: 'Report violations in the reply' },
		description: { zh: '违规写进最终回报，而不是只在过程里提', en: 'Violations go into the final report, not just a passing mention' },
		rules: [
			['true', '校验发现的问题必须写进最终回报的结论部分，不要只在中间过程里提一句就放过。', 'Problems found by the checks must appear in the conclusion of the final report, not only mentioned in passing along the way.'],
		],
	},
	{
		key: 'exportFormat',
		group: 'exporting',
		kind: 'enum',
		default: 'png',
		options: ['png', 'jpg', 'svg'],
		title: { zh: '导出格式', en: 'Export format' },
		description: { zh: '验收出图的格式（PDF 是交付物，不用于看图自检）', en: 'Format of the verification export (PDF is a deliverable, not a thing to look at)' },
		rules: [
			['*', '验收出图用 {value} 格式。', 'Export the verification image as {value}.'],
		],
	},
	{
		key: 'exportScale',
		group: 'exporting',
		kind: 'number',
		default: 2,
		title: { zh: '导出倍率', en: 'Export scale' },
		description: { zh: '出图倍率', en: 'Export scale' },
		rules: [
			['*', '出图倍率用 {value}。', 'Export at scale {value}.'],
		],
	},
	{
		key: 'exportScope',
		group: 'exporting',
		kind: 'enum',
		default: 'frame',
		options: ['frame', 'selection'],
		title: { zh: '导出范围', en: 'Export scope' },
		description: { zh: '当前画板 / 当前选区', en: 'Current frame / current selection' },
		rules: [
			['frame', '出图只覆盖当前画板，不要导出整页。', 'Export only the current frame, never the whole page.'],
			['selection', '出图只覆盖当前选区。', 'Export only the current selection.'],
		],
	},
	{
		key: 'saveScreenshotPath',
		group: 'exporting',
		kind: 'string',
		default: '',
		width: 280,
		title: { zh: '导出落盘目录', en: 'Export directory' },
		description: { zh: '固定落盘目录（留空则用工作区默认）', en: 'Fixed output directory (empty means the workspace default)' },
		rules: [
			['__set__', '导出的图片统一存到 {value}。', 'Save every exported image under {value}.'],
			['__default__', '导出的图片存在工作区默认位置，并把真实路径回报给用户。', 'Save exported images in the workspace default location and report the real path.'],
		],
	},
	{
		key: 'allowCreatePages',
		group: 'permissions',
		kind: 'bool',
		default: true,
		title: { zh: '允许新建 Figma 页面', en: 'May create Figma pages' },
		description: { zh: '允许新建 Figma 页面', en: 'May create Figma pages' },
		rules: [
			['true', '可以新建 Figma 页面，但页面名必须符合命名规范，并在回报里说明新建了哪一页。', 'You may create Figma pages, but the name must follow the naming scheme, and the report says which page you created.'],
			['false', '不要新建 Figma 页面；在既有页面上工作。若确实需要新页面，先说明理由并等用户确认。', 'Do not create Figma pages; work on the existing ones. If a new page is genuinely needed, explain why and wait for the user.'],
		],
	},
	{
		key: 'allowCreateComponents',
		group: 'permissions',
		kind: 'bool',
		default: true,
		title: { zh: '允许新建主组件', en: 'May create main components' },
		description: { zh: '允许新建主组件（库里没有的业务组件是正常产出）', en: 'May create main components (a business component the library lacks is normal work)' },
		rules: [
			['true', '可以新建主组件：先确认引用的库里确实没有能覆盖这个结构的组件，再用**这个文件里既有组件集的变体命名规范**命名，并在回报里说明为何要新建。', 'You may create main components: first confirm that the library really has nothing covering this structure, then name it by **the variant naming scheme the existing component set in this file already uses**, and say in the report why a new one was needed.'],
			['true', '只服务这条业务线的组件（库里没有、别的项目也用不上）是正常产出，不是例外。', 'A component that serves only this business line — absent from the library and useful nowhere else — is normal work, not an exception.'],
			['true', '但不要为了图省事就复制一份既有组件出来：复制出来的东西要能说出它和原组件的区别。', 'But do not copy an existing component out of convenience: a copied component has to be able to state how it differs from the original.'],
			['false', '默认不新建主组件，只实例化既有组件。', 'Do not create main components by default; instance the existing ones.'],
			['false', '例外：既有组件确实覆盖不到这个结构时，可以新建，但必须沿用既有组件集的变体命名规范，并在回报里写清「为什么新建、为什么不能实例化」——不要为了图省事就复制一份组件出来。', 'Exception: when the existing components genuinely cannot cover this structure you may create one, but it must follow the existing variant naming scheme, and the report must say why you created it and why instancing would not work — do not copy a component out of convenience.'],
		],
	},
	{
		key: 'allowCreateStyles',
		group: 'permissions',
		kind: 'bool',
		default: true,
		title: { zh: '允许新建样式', en: 'May create styles' },
		description: { zh: '允许新建文字样式与颜色样式', en: 'May create text styles and paint styles' },
		rules: [
			['true', '可以新建文字样式与颜色样式，但必须按这个文件里既有的样式命名方式命名，并在回报里说明为何要新建。', 'You may create text styles and paint styles, but they must be named the way this file already names its styles, and the report says why a new one was needed.'],
			['true', '样式和变量一样是**可复用的资产**：只服务一条业务线的样式同样值得建，建好之后要能在别处引用。', 'A style is a reusable asset, like a variable: a style that serves one business line still deserves to exist, and once it does it should be usable elsewhere.'],
			['false', '不要新建样式；用既有的样式，确实没有就在回报里说明缺什么。', 'Do not create styles; use the existing ones, and say in the report what is missing when none fits.'],
		],
	},
	{
		key: 'allowPrototypeLinks',
		group: 'permissions',
		kind: 'bool',
		default: false,
		title: { zh: '允许设置原型交互', en: 'May set prototype links' },
		description: { zh: '允许给节点加原型连接与触发方式', en: 'May add prototype reactions to nodes' },
		rules: [
			['true', '可以设置原型交互：用 `setReactionsAsync` 给节点加连接，写清触发方式（点击 / 悬停 / 按键）和目标节点。', 'You may set up prototype interactions: add reactions with `setReactionsAsync`, stating the trigger (click / hover / key) and the target node.'],
			['true', '只做原型连接；**动画做不了**——`transitions` / `setTransitionsAsync` 在这套接口里不存在，需要动效的交给人工在 Figma 里做。', 'Prototype links only — **animation is not available**: `transitions` / `setTransitionsAsync` do not exist in this interface, so motion is left to a person in Figma.'],
			['false', '不要设置原型交互连接；原型交互由人工在 Figma 里做。做不了的事不要假装做了。', 'Do not set prototype reactions; they are left to a person in Figma. Never pretend to have done something you cannot do.'],
		],
	},
	{
		key: 'variantNamingHint',
		group: 'permissions',
		kind: 'string',
		default: '',
		width: 280,
		title: { zh: '组件变体命名约定', en: 'Variant naming convention' },
		description: { zh: '新建主组件时变体属性怎么命名（留空 = 沿用文件里既有的）', en: 'How variant properties are named on a new main component (empty = follow the file)' },
		rules: [
			['__set__', '新建主组件的变体属性命名约定：{value}。', 'The variant property naming convention for a new main component: {value}.'],
		],
	},
	{
		key: 'allowDetachInstance',
		group: 'permissions',
		kind: 'bool',
		default: false,
		title: { zh: '允许 detach 实例', en: 'May detach instances' },
		description: { zh: '允许把实例 detach 成普通图层', en: 'May detach an instance into plain layers' },
		rules: [
			['true', '可以 detach 实例，但要在回报里记录哪些实例被 detach 了、为什么。', 'You may detach instances, but the report records which ones and why.'],
			['false', '不要 detach 实例；需要改结构就改主组件。若用户明确要求 detach，照做并记录原因。', 'Do not detach instances; change the main component instead. If the user explicitly asks for a detach, do it and record the reason.'],
		],
	},
	{
		key: 'allowDeleteNodes',
		group: 'permissions',
		kind: 'bool',
		default: false,
		title: { zh: '允许删除节点', en: 'May delete nodes' },
		description: { zh: '允许删除节点', en: 'May delete nodes' },
		rules: [
			['true', '可以删除节点，删除前先确认不会删掉别处仍在引用的组件或共享骨架。', 'You may delete nodes, after checking that nothing else still references them and that no shared skeleton is affected.'],
			['false', '不要删除节点。若用户明确要求删除，照做，并先说明会删掉什么。', 'Do not delete nodes. If the user explicitly asks, do it and say what will be removed first.'],
		],
	},
	{
		key: 'protectedLayerNames',
		group: 'permissions',
		kind: 'stringList',
		default: [],
		freeform: true,
		title: { zh: '受保护的图层名', en: 'Protected layer names' },
		description: { zh: '这些图层名不在改动范围（留空 = 不保护任何图层）', en: 'Layer names that are out of scope (empty = nothing is protected)' },
		detail: (value, language) => {
			const names = Array.isArray(value) ? value.map(String).filter((item) => item !== '') : [];
			if (names.length === 0) return [];
			return [
				language === 'zh'
					? `以下图层名不在改动范围：${names.join('、')}；确需调整先问。`
					: `These layer names are out of scope: ${names.join(', ')}. Ask before changing them.`,
			];
		},
	},
	{
		key: 'mcpPort',
		group: 'connection',
		kind: 'string',
		default: '',
		width: 110,
		title: { zh: 'MCP 端口', en: 'MCP port' },
		description: { zh: 'EX Mini 的 MCP 端口（留空 = 自动读取 EX Mini 设置）', en: 'The MCP port of EX Mini (empty = read it from EX Mini)' },
		rules: [],
	},
	{
		key: 'toolCallTimeoutMs',
		group: 'connection',
		kind: 'number',
		default: 120000,
		min: 1000,
		max: 600000,
		step: 1000,
		title: { zh: '工具调用超时（毫秒）', en: 'Tool call timeout (ms)' },
		description: { zh: '一次工具调用最多等多久', en: 'How long one tool call may take' },
		rules: [],
	},
	{
		key: 'startupTimeoutMs',
		group: 'connection',
		kind: 'number',
		default: 15000,
		min: 100,
		max: 120000,
		step: 100,
		title: { zh: '启动超时（毫秒）', en: 'Startup timeout (ms)' },
		description: { zh: '连上 MCP 服务最多等多久', en: 'How long connecting to the MCP server may take' },
		rules: [],
	},
	{
		key: 'closeTimeoutMs',
		group: 'connection',
		kind: 'number',
		default: 5000,
		min: 100,
		max: 120000,
		step: 100,
		title: { zh: '关闭超时（毫秒）', en: 'Close timeout (ms)' },
		description: { zh: '断开连接最多等多久', en: 'How long closing the connection may take' },
		rules: [],
	},
	{
		key: 'toolLoading',
		group: 'connection',
		kind: 'enum',
		default: 'eager',
		options: ['eager', 'on-demand'],
		title: { zh: '工具加载方式', en: 'Tool loading' },
		description: { zh: 'eager = 启动就全量加载；on-demand = 用到才加载', en: 'eager = load everything at start; on-demand = load when used' },
		rules: [],
	},
	{
		key: 'reconnectEnabled',
		group: 'connection',
		kind: 'bool',
		default: true,
		title: { zh: '自动重连', en: 'Reconnect automatically' },
		description: { zh: '连接断了以后自己重连', en: 'Reconnect by itself after a drop' },
		rules: [],
	},
	{
		key: 'reconnectInitialDelayMs',
		group: 'connection',
		kind: 'number',
		default: 500,
		min: 0,
		max: 60000,
		step: 100,
		title: { zh: '重连初始延迟（毫秒）', en: 'Initial reconnect delay (ms)' },
		description: { zh: '断线后等多久开始第一次重连', en: 'How long before the first reconnect attempt' },
		rules: [],
	},
	{
		key: 'reconnectMaxDelayMs',
		group: 'connection',
		kind: 'number',
		default: 30000,
		min: 0,
		max: 600000,
		step: 1000,
		title: { zh: '重连最大间隔（毫秒）', en: 'Maximum reconnect delay (ms)' },
		description: { zh: '重连间隔的上限', en: 'The ceiling on the reconnect delay' },
		rules: [],
	},
	{
		key: 'reconnectMaxAttempts',
		group: 'connection',
		kind: 'number',
		default: 10,
		min: 0,
		max: 100,
		step: 1,
		title: { zh: '重连最多尝试次数', en: 'Maximum reconnect attempts' },
		description: { zh: '试多少次之后放弃（0 = 不限）', en: 'How many attempts before giving up (0 = no limit)' },
		rules: [],
	},
	{
		key: 'catalogDescriptionMaxLength',
		group: 'connection',
		kind: 'number',
		default: 160,
		min: 20,
		max: 2000,
		step: 10,
		title: { zh: '工具描述截断长度', en: 'Tool description length limit' },
		description: { zh: '工具目录里描述最多留多少字符', en: 'How many characters of a tool description the catalogue keeps' },
		rules: [],
	},
];

/**
 * The switches that ship switched on.
 *
 * These are the ones that keep a new board consistent with the rest of the
 * file: the discipline rules, plus the two checks that name problems instead of
 * changing the output. The rest change what a board contains and stay off.
 */
const RECOMMENDED_ON = [
	'reuseComponents',
	'bindColorVariables',
	'useTextStyles',
	'preferCloneOverCreate',
	'chunkLargeReads',
	'verifyAfterDraw',
];

/**
 * Format a list of allowed values for a rule line.
 * @param {unknown} value - the configured list.
 * @returns the values joined by a middle dot.
 */
function asList(value) {
	return Array.isArray(value) ? value.join(' · ') : String(value);
}

/**
 * Build the schema for one switch.
 * @param {SwitchSpec} spec - the switch to describe.
 * @returns the schema node for that switch.
 */
function schemaFor(spec) {
	// Every switch is volatile: the settings page projects its form from the
	// volatile fields of a Config, and an ordinary field is not part of that
	// form at all — a schema without volatile fields makes the whole entry
	// invisible to the settings service.
	const described = (schema) => schema.volatile().description(spec.description);
	switch (spec.kind) {
		case 'bool':
			return described(z.boolean().default(spec.default));
		case 'number':
			return described(z.number().default(spec.default));
		case 'string':
			return described(z.string().default(spec.default));
		case 'stringList':
			return described(z.array(String).default(spec.default));
		case 'textList':
			// A list of whole sentences, each of which may run to a line or
			// more: the same array shape, but the page renders each entry as
			// its own multi-line box.
			return described(z.array(String).default(spec.default));
		case 'enum':
			return described(z.union(spec.options ?? []).default(spec.default));
		default:
			return described(z.boolean().default(spec.default));
	}
}

/**
 * The values the "restore" action puts back.
 *
 * It restores the recommended set: the discipline rules on, plus the two
 * naming and raw-colour checks, and the switches that change what a board
 * contains left off.
 *
 * @returns the recommended values, keyed by switch.
 */
export function recommendedValues() {
	const values = {};
	for (const spec of SPEC) {
		values[spec.key] = RECOMMENDED_ON.includes(spec.key) ? true : spec.default;
	}
	return values;
}

/**
 * The group layout the settings page renders, serialised for the form.
 *
 * The client half owns this page, so it needs the same facts this plugin uses:
 * which switch belongs to which group, in which order. They travel as the
 * default of a configuration field, read from {@link SPEC}, so the client
 * reads one list instead of keeping a second copy that could drift.
 */
const LAYOUT_JSON = JSON.stringify(
	GROUPS.map((group) => ({
		id: group.id,
		title: group.title,
		...(group.hint === undefined ? {} : { hint: group.hint }),
		keys: SPEC.filter((spec) => spec.group === group.id).map((spec) => spec.key),
	})),
);

/** The label of every switch, in both languages, serialised for the form. */
const TITLES_JSON = JSON.stringify(Object.fromEntries(SPEC.map((spec) => [spec.key, spec.title])));

/** The values the "restore" action puts back, serialised for the form. */
const RECOMMENDED_JSON = JSON.stringify(recommendedValues());

/**
 * Display labels for the enum choices, in both languages.
 *
 * The client renders one control per kind; the choices and their labels live
 * with the switches they belong to, so the page never keeps a second list.
 */
const OPTION_LABELS = {
	textStyleStrategy: {
		library: { zh: '按语义选库样式', en: 'By meaning from the library' },
		size: { zh: '只按字号档', en: 'By size step only' },
	},
	autoLayout: {
		auto: { zh: '跟随文件', en: 'Follow the file' },
		prefer: { zh: '优先使用（默认）', en: 'Prefer (default)' },
		required: { zh: '强制使用', en: 'Required' },
	},
	ruleLanguage: {
		zh: { zh: '中文', en: 'Chinese' },
		en: { zh: '英文', en: 'English' },
	},
	checkLevel: {
		off: { zh: '关闭校验', en: 'Off' },
		warn: { zh: '提示（默认）', en: 'Warn (default)' },
		strict: { zh: '严格（仍只点名）', en: 'Strict (still advisory)' },
	},
	exportFormat: {
		png: { zh: 'PNG', en: 'PNG' },
		jpg: { zh: 'JPG', en: 'JPG' },
		svg: { zh: 'SVG', en: 'SVG' },
	},
	exportScope: {
		frame: { zh: '当前画板', en: 'Current frame' },
		selection: { zh: '当前选区', en: 'Current selection' },
	},
	toolLoading: {
		eager: { zh: '启动即全量加载', en: 'Load everything at start' },
		'on-demand': { zh: '用到才加载', en: 'Load on demand' },
	},
};

/**
 * What the settings page needs to pick a control for each switch.
 *
 * Booleans render as switches, enums as a select, lists as a set of
 * checkboxes, numbers as a number field and strings as a text field. The
 * client reads this alongside {@link LAYOUT_JSON}; it carries no default
 * values, so it never competes with the schema for what a switch starts as.
 */
const FIELDS_JSON = JSON.stringify(
	Object.fromEntries(
		SPEC.map((spec) => {
			const field = { kind: spec.kind };
			if (spec.key === 'checkItems') {
				field.options = Object.keys(CHECK_NAMES);
				field.optionTitles = CHECK_NAMES;
			} else if (Array.isArray(spec.options)) {
				field.options = spec.options;
				field.optionTitles = OPTION_LABELS[spec.key] ?? {};
			} else if (spec.kind === 'stringList') {
				field.options = spec.default;
				field.optionTitles = Object.fromEntries(spec.default.map((value) => [value, { zh: value, en: value }]));
				// A free-form list takes any value, so the page shows an input
				// instead of a fixed set of chips.
				if (spec.freeform) field.freeform = true;
			} else if (spec.kind === 'textList') {
				// Each entry is a whole sentence, so the page gives every one
				// of them a multi-line box of its own.
				field.multiline = true;
			} else if (spec.kind === 'number') {
				field.min = spec.min ?? 0.5;
				field.max = spec.max ?? 4;
				field.step = spec.step ?? 0.5;
			}
			if (spec.kind === 'string' && typeof spec.width === 'number') field.width = spec.width;
			return [spec.key, field];
		}),
	),
);

/** The plugin's configuration schema, built from {@link SPEC}. */
export const Config = z.object({
	...Object.fromEntries(SPEC.map((spec) => [spec.key, schemaFor(spec)])),
	// The settings page projects the form from the row's effective config, so
	// the four presentation fields carry their real content as defaults: a
	// default of '' would show the client an empty layout and no switches.
	/** The group layout the settings page renders (a JSON string). */
	__layout: z.string().default(LAYOUT_JSON).hidden().volatile(),
	/** The label of every switch, in both languages (a JSON string). */
	__titles: z.string().default(TITLES_JSON).hidden().volatile(),
	/** Which control each switch renders as, with its choices (a JSON string). */
	__fields: z.string().default(FIELDS_JSON).hidden().volatile(),
	/** The values the "restore" action puts back (a JSON string). */
	__recommended: z.string().default(RECOMMENDED_JSON).hidden().volatile(),
	/** The endpoint the MCP server row was actually mounted with. */
	__endpoint: z.string().default('').hidden().volatile(),
});

/**
 * Unwrap the values a parsed configuration holds.
 *
 * A volatile field parses into a stable reference whose value is updated in
 * place by the Loader; the schema does not accept that reference as input a
 * second time, so this plugin only reads through it. Both a live parsed
 * configuration and a plain object (from tests, say) come out as plain values.
 *
 * @param {unknown} value - a parsed field value, possibly a volatile reference.
 * @returns the plain value behind it.
 */
function plainValue(value) {
	if (value !== null && typeof value === 'object' && typeof value.get === 'function') {
		return plainValue(value.get());
	}
	if (Array.isArray(value)) return value.map(plainValue);
	if (value !== null && typeof value === 'object') {
		return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, plainValue(child)]));
	}
	return value;
}

/**
 * Resolve the row configuration into plain values.
 *
 * The schema is deliberately **not** applied to the row's config here. A
 * volatile field parses into a stable reference, and a reference is not the
 * value the schema expects, so parsing the row's config with this schema would
 * fail on the second pass. The Loader owns the references and the settings page
 * owns the schema; this plugin only reads values.
 *
 * @param {unknown} raw - the row configuration, as parsed by the Loader.
 * @returns the configuration with every field's default filled in.
 */
function resolveConfig(raw) {
	const config = plainValue(raw) ?? {};
	const resolved = {};
	for (const spec of SPEC) {
		const value = config[spec.key];
		switch (spec.kind) {
			case 'bool':
				resolved[spec.key] = value === true;
				break;
			case 'number':
				resolved[spec.key] = typeof value === 'number' && Number.isFinite(value) ? value : spec.default;
				break;
			case 'string':
				resolved[spec.key] = typeof value === 'string' ? value : spec.default;
				break;
			case 'stringList':
				resolved[spec.key] = Array.isArray(value) ? value.map(String) : spec.default;
				break;
			case 'textList':
				resolved[spec.key] = Array.isArray(value) ? value.map(String) : spec.default;
				break;
			case 'enum':
				// An enum only accepts the choices it declares, so a stale value
				// from an older configuration falls back instead of leaking
				// through into the rules text.
				resolved[spec.key] = (spec.options ?? []).includes(value) ? value : spec.default;
				break;
			default:
				resolved[spec.key] = value === undefined ? spec.default : value;
		}
	}
	return {
		...resolved,
		__layout: LAYOUT_JSON,
		__titles: TITLES_JSON,
		__fields: FIELDS_JSON,
		__recommended: RECOMMENDED_JSON,
	};
}

/**
 * The rule text one switch contributes, in the agent's language.
 *
 * A switch with a value picks the matching pair of lines; a switch that is on
 * or off picks the pair that describes that state.
 *
 * @param {SwitchSpec} spec - the switch.
 * @param {unknown} value - the switch's current value.
 * @param {'zh'|'en'} language - the language to write in.
 * @param {Record<string, unknown>} [config] - the whole resolved configuration,
 *   for a switch whose text depends on another switch as well.
 * @returns the rule text, or an empty string when the switch says nothing.
 */
function ruleFor(spec, value, language, config) {
	// A switch whose text depends on more than its own value supplies the
	// lines itself; that is how a list of checks expands into one line each.
	if (spec.detail) return spec.detail(value, language, config).join('\n');
	const index = language === 'zh' ? 1 : 2;
	const wanted = String(value);
	const lines = [];
	for (const pair of spec.rules) {
		const [trigger, ...text] = pair;
		// A trigger of `*` always speaks; otherwise it names the value that
		// makes the line true. Several lines may share a trigger, and then all
		// of them are said.
		if (trigger === '__set__') {
			if (wanted === '') continue;
		} else if (trigger === '__default__') {
			if (wanted !== '') continue;
		} else if (trigger !== '*' && trigger !== wanted) {
			continue;
		}
		// A rule may carry the switch's own value: a whitelist says which
		// values are allowed, not merely that a whitelist exists.
		const line = String(text[index - 1] ?? '')
			.replace('{list}', asList(value))
			.replace('{value}', String(value));
		lines.push(line);
	}
	return lines.join('\n');
}

/**
 * Build the rules section text from the enabled switches.
 *
 * An empty result means every rule is off, and the section is then not
 * registered at all: a section with no text would still occupy a place in the
 * assembled prompt.
 * @param {Record<string, unknown>} config - the resolved configuration.
 * @returns the section text, or an empty string when no rule is enabled.
 */
function buildRulesText(config) {
	const language = config.ruleLanguage === 'en' ? 'en' : 'zh';
	const blocks = [];
	for (const group of GROUPS) {
		const lines = [];
		for (const spec of SPEC) {
			if (spec.group !== group.id) continue;
			const value = config[spec.key];
			// A switch that is off contributes no rule; the ones that are
			// configuration-only (a format, a path) always speak, because their
			// value is the instruction.
			if (spec.kind === 'bool' && value !== true) continue;
			// The check level is the master switch for the quality group: with
			// it off, neither the check list nor the rule about reporting its
			// findings may speak, or the prompt would ask for a report about
			// checks it just said not to run.
			if (config.checkLevel === 'off' && spec.key === 'reportViolationsInReply') continue;
			const rule = ruleFor(spec, value, language, config);
			if (rule === '') continue;
			lines.push('', `## ${spec.title[language]}`, rule);
		}
		if (lines.length > 0) blocks.push(`### ${group.title[language]}`, ...lines);
	}
	if (blocks.length === 0) return '';
	const preamble =
		language === 'zh'
			? '本插件为在 Figma 中绘制设定以下工作规则，请逐条遵守：'
			: 'This plugin sets the working rules for drawing in Figma. Follow them one by one:';
	return [preamble, ...blocks].join('\n');
}

/**
 * Register the plugin's own effects.
 *
 * `rawConfig` is the configuration the Loader parsed with this plugin's schema:
 * every ordinary field arrives with its default filled in, and every volatile
 * field arrives as a stable reference whose value the Loader updates in place.
 * The reference is what makes a change live: this function reads through it
 * again on each rebuild instead of capturing the value it had at start-up.
 *
 * @param {object} ctx - plugin context; owns the registrations.
 * @param {unknown} rawConfig - the parsed row configuration.
 */
export function apply(ctx, rawConfig) {
	// A live reference reads through to the Loader's current value; a plain
	// object (from a test calling apply directly) is read as it is.
	const live = rawConfig !== null && typeof rawConfig === 'object' ? rawConfig : {};
	const read = () => resolveConfig(live);
	const config = read();

	// The rules section is rebuilt whenever a switch changes. A volatile field
	// updates its value in place, so the live configuration is read again on
	// every rebuild; registering the same name again replaces the previous
	// section, and disposing the old one first keeps the layer from stacking
	// sections.
	let disposeSection = () => {};
	const publishRules = () => {
		const text = buildRulesText(read());
		disposeSection();
		disposeSection = () => {};
		if (text === '') return;
		disposeSection = ctx.systemPrompt.section({
			name: RULES_SECTION_NAME,
			order: RULES_SECTION_ORDER,
			text,
		});
	};
	ctx.effect(publishRules, 'dsh-figma-ex-mcp: working rules');
	ctx.on('loader/volatile-update', () => {
		publishRules();
	});

	// The endpoint is resolved once, at start-up: the MCP server row is
	// mounted with it, and a later change to the port only takes effect the
	// next time the plugin is loaded. The URL that was actually mounted is
	// published so the settings page can show it.
	const endpoint = resolveEndpointUrl(config);
	publishEndpoint(live, endpoint);
	ctx.on('loader/volatile-update', () => {
		// A commit resets the volatile field to its schema default, so the
		// URL is written again — still the mounted one, since the row was not
		// rebuilt.
		publishEndpoint(live, endpoint);
	});

	ctx.effect(
		() =>
			ctx.mcpManager.register(SERVER_NAME, {
				transport: 'streamable-http',
				url: endpoint,
				toolCallTimeoutMs: config.toolCallTimeoutMs,
				startupTimeoutMs: config.startupTimeoutMs,
				closeTimeoutMs: config.closeTimeoutMs,
				toolLoading: config.toolLoading,
				reconnect: {
					enabled: config.reconnectEnabled,
					initialDelayMs: config.reconnectInitialDelayMs,
					maxDelayMs: config.reconnectMaxDelayMs,
					maxAttempts: config.reconnectMaxAttempts,
				},
			}),
		'dsh-figma-ex-mcp: MCP server row',
	);
}

/**
 * Resolve the MCP endpoint URL.
 *
 * EX Mini owns the port and persists it, so the endpoint is resolved at
 * start-up instead of being hard-coded. An explicit override wins, then the
 * port the user set on the settings page, then EX Mini's own record, then
 * the default port.
 *
 * @param {Record<string, unknown>} config - the resolved configuration.
 * @returns the endpoint URL the client should connect to.
 */
function resolveEndpointUrl(config) {
	try {
		const override = process.env.EX_MINI_MCP_URL;
		if (override) return override;
		const port = process.env.EX_MINI_MCP_PORT;
		if (port) return `http://127.0.0.1:${port}/mcp`;
		// The port the user typed on the settings page. Only digits are
		// accepted, so a typo falls back to the automatic resolution rather
		// than producing a URL that cannot work.
		const configured = String(config?.mcpPort ?? '').trim();
		if (/^\d{1,5}$/.test(configured)) return `http://127.0.0.1:${configured}/mcp`;
		const fs = process.getBuiltinModule('fs');
		const home = process.env.HOME || '';
		const appData = process.env.APPDATA || '';
		const userProfile = process.env.USERPROFILE || '';
		const candidates = [
			`${home}/Library/Application Support/EX Mini/ex-mcp-settings.json`,
			`${appData}/EX Mini/ex-mcp-settings.json`,
			`${userProfile}/AppData/Roaming/EX Mini/ex-mcp-settings.json`,
		];
		for (const candidate of candidates) {
			try {
				const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
				if (parsed && parsed.port) return `http://127.0.0.1:${parsed.port}/mcp`;
			} catch {
				// A missing or unreadable settings file just means the next candidate.
			}
		}
	} catch {
		// Resolution is best-effort: the default endpoint still works.
	}
	return FALLBACK_MCP_URL;
}

/**
 * The symbol a volatile configuration reference is written through.
 *
 * It is registered globally, so the plugin can publish a value into one of
 * its own configuration fields without the Loader's help.
 */
const VOLATILE_WRITE = Symbol.for('cosmokit.volatile.write');

/**
 * Publish the endpoint the MCP server row was mounted with.
 *
 * The settings page shows the full address rather than only the port, so the
 * user can tell what the port means and which address is really in use.
 *
 * @param {Record<string, unknown>} raw - the parsed configuration.
 * @param {string} endpoint - the endpoint the row was mounted with.
 */
function publishEndpoint(raw, endpoint) {
	const reference = raw === null || typeof raw !== 'object' ? undefined : raw.__endpoint;
	if (reference !== null && typeof reference === 'object' && typeof reference[VOLATILE_WRITE] === 'function') {
		reference[VOLATILE_WRITE](endpoint);
	}
}
