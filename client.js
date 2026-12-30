window.__ModuleLoader__.load({
	id: 'dsh-figma-ex-mcp',
	factory(require) {
		const React = require('react');
		const h = React.createElement;

		/** Namespace of the Host row this section edits: the row id. */
		const NAMESPACE = 'figma-ex-mcp';

		/** Locale namespace of this section's own strings. */
		const LOCALE = 'settings.figma-ex-mcp';

		/**
		 * The package name, which is what the Host keys the plugin detail
		 * page's configuration slot by.
		 *
		 * The Host renders `plugins.bundle.config` on the detail page of the
		 * package whose name equals the entry's key, so this is the one
		 * string that decides where the settings show up.
		 */
		const BUNDLE_NAME = 'dsh-figma-ex-mcp';

		/**
		 * The groups shown when the Host has not published a layout.
		 *
		 * The Host publishes the real one; this is the shape to fall back to
		 * before the first write lands, so the section renders its frame
		 * instead of nothing.
		 */
		const FALLBACK_GROUPS = [
			{ id: 'project', title: { zh: '项目约定', en: 'Project conventions' } },
			{ id: 'designSystem', title: { zh: '设计系统约束', en: 'Design system constraints' } },
			{ id: 'execution', title: { zh: '输入与执行规范', en: 'Input and execution rules' } },
			{ id: 'quality', title: { zh: '质量校验', en: 'Quality checks' } },
			{ id: 'exporting', title: { zh: '出图与验收', en: 'Export and verification' } },
			{ id: 'permissions', title: { zh: '操作权限', en: 'Permissions' } },
		];

		/**
		 * Read a JSON string the Host published, falling back when it is absent
		 * or unreadable.
		 * @param {unknown} raw - the published value.
		 * @param {unknown} fallback - the value to use when it cannot be read.
		 * @returns the parsed value, or the fallback.
		 */
		function readPublished(raw, fallback) {
			if (typeof raw !== 'string' || raw === '') return fallback;
			try {
				return JSON.parse(raw);
			} catch {
				return fallback;
			}
		}

		/** Shared look of the text and number inputs. */
		const CONTROL_STYLE = {
			padding: '4px 8px',
			fontSize: '13px',
			lineHeight: '20px',
			fontFamily: 'inherit',
			color: 'inherit',
			background: 'transparent',
			border: '1px solid rgba(128,128,128,0.28)',
			borderRadius: '8px',
		};

		const SEPARATOR = '1px solid rgba(128,128,128,0.22)';

		/**
		 * The section body: grouped settings, one control per kind.
		 *
		 * The snapshot is subscribed to, not merely read: a controlled control
		 * whose value comes from props is reset by React on the next render, so
		 * a section that does not re-render on a Host update would snap back
		 * the moment it was changed. The Host publishes what each key looks
		 * like (`__fields`): booleans are switches, enums a segmented control, lists a row
		 * of chips, numbers and strings typed inputs.
		 * @param props - the host's section props plus the injected faces.
		 * @returns the section element.
		 */
		function FigmaExMcpSection(props) {
			const { t, form, locale } = props;
			const [, bump] = React.useState(0);
			// Values being typed but not yet accepted by the Host, by key.
			const [drafts, setDrafts] = React.useState({});
			// The Host's latest values, so a write scheduled a moment ago
			// compares against what is really stored, not against a snapshot.
			const valuesRef = React.useRef({});
			// Pending saves for the multi-line lists, by key.
			const listTimers = React.useRef({});

			React.useEffect(
				() => () => {
					const timers = listTimers.current;
					for (const key of Object.keys(timers)) clearTimeout(timers[key]);
				},
				[],
			);

			React.useEffect(
				() =>
					form.subscribe(() => {
						// The Host's view is the truth again: drop uncommitted text.
						setDrafts({});
						bump((value) => value + 1);
					}),
				[form],
			);

			const snapshot = form.getSnapshot();
			const values = snapshot.value ?? {};
			valuesRef.current = values;
			// The endpoint the MCP row was mounted with, published by the Host.
			const endpoint = typeof values.__endpoint === 'string' ? values.__endpoint : '';
			const ready = snapshot.status === 'ready';
			const writable = snapshot.writable;
			const editable = ready && writable;
			const language = locale === 'zh' ? 'zh' : 'en';

			const groups = readPublished(values.__layout, FALLBACK_GROUPS.map((group) => ({ ...group, keys: [] })));
			const titles = readPublished(values.__titles, {});
			const fields = readPublished(values.__fields, {});
			const recommended = readPublished(values.__recommended, undefined);

			/**
			 * Read one setting's note.
			 *
			 * The client's dictionary is keyed by the same name the Host uses,
			 * so the two lists cannot drift apart in order.
			 * @param {string} key - the setting's name.
			 * @returns the note text, or an empty string.
			 */
			const note = (key) => t(`note.${key}`);
			const title = (key) => titles[key]?.[language] ?? key;
			const optionTitle = (key, value) => fields[key]?.optionTitles?.[value]?.[language] ?? value;

			/**
			 * Write one value and forget any draft for it. A refused write
			 * leaves the Host's value showing, which is the point of the draft
			 * reset.
			 * @param {string} key - the setting's name.
			 * @param {unknown} value - the value to write.
			 */
			const commit = (key, value) => {
				void form.set(key, value).then((ok) => {
					if (!ok) {
						setDrafts((previous) => {
							const next = { ...previous };
							delete next[key];
							return next;
						});
					}
					bump((count) => count + 1);
				});
			};

			/** Change one typed draft; nothing is written until it is committed. */
			const editDraft = (key, text) => {
				setDrafts((previous) => ({ ...previous, [key]: text }));
			};

			/** Drop a typed draft, so the Host's value shows again. */
			const dropDraft = (key) => {
				setDrafts((previous) => {
					if (!(key in previous)) return previous;
					const next = { ...previous };
					delete next[key];
					return next;
				});
			};

			/** Commit a number field on blur or Enter when it is in range. */
			const commitNumber = (key) => {
				const raw = drafts[key];
				if (raw === undefined) return;
				const field = fields[key] ?? {};
				const min = typeof field.min === 'number' ? field.min : 0.5;
				const max = typeof field.max === 'number' ? field.max : 4;
				const parsed = Number(raw);
				const valid = String(raw).trim() !== '' && Number.isFinite(parsed) && parsed >= min && parsed <= max;
				if (valid && parsed !== values[key]) {
					commit(key, parsed);
				} else {
					dropDraft(key);
				}
			};

			/** Commit a text field on blur or Enter. Clearing it restores the default. */
			const commitText = (key) => {
				const raw = drafts[key];
				if (raw === undefined) return;
				const next = String(raw);
				if (next !== String(values[key] ?? '')) {
					commit(key, next);
				} else {
					dropDraft(key);
				}
			};

			/** Keys typed into a single-line input: Enter commits, Escape reverts. */
			const onKeyDown = (key, commit) => (event) => {
				if (event.key === 'Enter') {
					commit(key);
				} else if (event.key === 'Escape') {
					dropDraft(key);
				}
			};

			/**
			 * Save a list of sentences after a short pause in typing.
			 *
			 * A long entry is otherwise only written when the box loses
			 * focus, and a click on text that cannot take focus never blurs
			 * it — the words would be lost. The pause saves them anyway, and
			 * the blur still writes immediately for anyone who moves on.
			 * @param {string} key - the setting's name.
			 * @param {string[]} list - the entries as they stand.
			 */
			const scheduleListSave = (key, list) => {
				const timers = listTimers.current;
				if (timers[key]) clearTimeout(timers[key]);
				timers[key] = setTimeout(() => {
					delete timers[key];
					const cleaned = list.map((item) => String(item).trim()).filter((item) => item !== '');
					const stored = Array.isArray(valuesRef.current[key]) ? valuesRef.current[key].map(String) : [];
					const same =
						JSON.stringify(cleaned) ===
						JSON.stringify(stored.map((item) => item.trim()).filter((item) => item !== ''));
					if (!same) commit(key, cleaned);
				}, 1200);
			};

			/** Drop a pending save for one list. */
			const cancelListSave = (key) => {
				const timers = listTimers.current;
				if (!timers[key]) return;
				clearTimeout(timers[key]);
				delete timers[key];
			};

			/**
			 * The title and grey note of one setting.
			 * @param {string} key - the setting's name.
			 * @param {string} labelId - id for the title node.
			 * @param {string | null} forId - id of the control a label points at,
			 *   or null when the row holds several controls and the title is a span.
			 */
			const textBlock = (key, labelId, forId) => {
				const text = note(key);
				return h(
					'div',
					{ style: { display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0, flex: '1 1 auto' } },
					forId === null
						? h('span', { id: labelId, className: 'figma-ex-mcp-label', style: { fontSize: '13px', lineHeight: '18px' } }, title(key))
						: h('label', { id: labelId, htmlFor: forId, className: 'figma-ex-mcp-label', style: { fontSize: '13px', lineHeight: '18px', cursor: 'pointer' } }, title(key)),
					text === ''
						? null
						: h(
								'span',
								{
									className: 'figma-ex-mcp-note',
									style: { fontSize: '12px', lineHeight: '18px', opacity: '0.62' },
								},
								text,
							),
				);
			};

			/** One setting row, by the kind the Host published for it. */
			const renderRow = (key) => {
				const id = `figma-ex-mcp-${key}`;
				const field = fields[key] ?? { kind: 'bool' };
				const kind = field.kind ?? 'bool';
				if (kind === 'bool') {
					const checked = values[key] === true;
					return h(
						'div',
						{
							key,
							className: 'figma-ex-mcp-row',
							style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '8px 0' },
						},
						// The switch sits after its label, so every row in the
						// section starts at the same left edge.
						textBlock(key, `${id}-label`, id),
						h('input', {
							id,
							type: 'checkbox',
							checked,
							disabled: !editable,
							style: { flex: 'none' },
							onChange: (event) => {
								void form.set(key, event.target.checked).then(() => bump((count) => count + 1));
							},
						}),
					);
				}

				let control;
				if (kind === 'enum') {
					// A row of segment buttons rather than a native <select>: the
					// choices are visible at once, and one click writes the value.
					const options = Array.isArray(field.options) ? [...field.options] : [];
					if (values[key] !== undefined && !options.includes(values[key])) options.push(values[key]);
					control = h(
						'div',
						{
							className: 'figma-ex-mcp-segments',
							role: 'radiogroup',
							'aria-label': title(key),
							style: {
								display: 'inline-flex',
								flex: 'none',
								border: '1px solid rgba(128,128,128,0.35)',
								borderRadius: '8px',
								overflow: 'hidden',
								opacity: editable ? 1 : 0.6,
							},
						},
						...options.map((option, index) => {
							const selected = values[key] === option;
							return h(
								'button',
								{
									key: String(option),
									id: `${id}-${option}`,
									type: 'button',
									role: 'radio',
									'aria-checked': selected,
									disabled: !editable || (selected && values[key] === option),
									'data-selected': selected ? 'true' : 'false',
									style: {
										padding: '4px 12px',
										fontSize: '12px',
										lineHeight: '20px',
										fontFamily: 'inherit',
										// The chosen option is marked with the theme colour
										// instead of a grey fill.
										color: selected ? 'var(--dsw-alias-brand-primary, #4f7cff)' : 'inherit',
										background: 'transparent',
										border: 'none',
										borderLeft: index === 0 ? 'none' : '1px solid rgba(128,128,128,0.22)',
										fontWeight: selected ? 600 : 400,
										cursor: editable && !selected ? 'pointer' : 'default',
										whiteSpace: 'nowrap',
									},
									onClick: () => {
										if (values[key] !== option) commit(key, option);
									},
								},
								optionTitle(key, option),
							);
						}),
					);
				} else if (kind === 'textList') {
					// A list of whole sentences, each of which may run to a line
					// or more. Every entry gets its own multi-line box, so a
					// long convention stays readable instead of being squeezed
					// into a chip.
					const current = Array.isArray(drafts[key])
						? drafts[key]
						: (Array.isArray(values[key]) ? values[key].map(String) : []);
					const clean = (list) => list.map((item) => String(item).trim()).filter((item) => item !== '');
					const host = clean(Array.isArray(values[key]) ? values[key] : []);
					const setEntries = (list) => setDrafts((previous) => ({ ...previous, [key]: list }));
					const flush = () => {
						cancelListSave(key);
						if (JSON.stringify(clean(current)) === JSON.stringify(host)) return;
						commit(key, clean(current));
					};
					const buttonStyle = {
						padding: '0 6px',
						fontSize: '13px',
						lineHeight: '20px',
						fontFamily: 'inherit',
						color: 'inherit',
						background: 'transparent',
						border: 'none',
						cursor: editable ? 'pointer' : 'not-allowed',
						opacity: editable ? 1 : 0.6,
					};
					control = h(
						'div',
						{
							className: 'figma-ex-mcp-texts',
							style: { display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' },
						},
						...current.map((entry, index) =>
							h(
								'div',
								{
									key: index,
									style: { display: 'flex', alignItems: 'flex-start', gap: '8px' },
								},
								h('textarea', {
									value: entry,
									disabled: !editable,
									rows: 3,
									spellCheck: false,
									placeholder: '写一条这个项目自己的约定',
									'aria-label': `${title(key)} ${index + 1}`,
									style: {
										...CONTROL_STYLE,
										flex: '1 1 auto',
										minWidth: '0',
										minHeight: '64px',
										resize: 'vertical',
										cursor: editable ? 'text' : 'not-allowed',
									},
									onChange: (event) => {
										const next = current.map((item, at) => (at === index ? event.target.value : item));
										setEntries(next);
										scheduleListSave(key, next);
									},
									onBlur: flush,
								}),
								h(
									'button',
									{
										type: 'button',
										'aria-label': `remove ${index + 1}`,
										disabled: !editable,
										style: { ...buttonStyle, flex: 'none', padding: '4px 6px' },
										onClick: () => {
											cancelListSave(key);
											const next = current.filter((_, at) => at !== index);
											setEntries(next);
											commit(key, clean(next));
										},
									},
									'×',
								),
							),
						),
						h(
							'button',
							{
								type: 'button',
								disabled: !editable,
								style: { ...buttonStyle, alignSelf: 'flex-start', border: '1px solid rgba(128,128,128,0.28)', borderRadius: '8px', padding: '4px 12px' },
								onClick: () => setEntries([...current, '']),
							},
							'＋ 添加一条',
						),
					);
					return h(
						'div',
						{
							key,
							className: 'figma-ex-mcp-row figma-ex-mcp-row-control',
							style: {
								display: 'flex',
								flexDirection: 'column',
								alignItems: 'stretch',
								gap: '8px',
								paddingTop: '8px',
								paddingBottom: '8px',
							},
						},
						textBlock(key, `${id}-label`, null),
						control,
					);
				} else if (kind === 'stringList') {
					const current = Array.isArray(values[key]) ? values[key].map(String) : [];
					// A free-form list takes any value, so it shows an input and
					// the values already set, rather than a fixed set of chips.
					if (field.freeform) {
						const draft = drafts[key] ?? '';
						const add = () => {
							const item = String(drafts[key] ?? '').trim();
							if (item === '' || current.includes(item)) {
								dropDraft(key);
								return;
							}
							commit(key, [...current, item]);
							setDrafts((previous) => ({ ...previous, [key]: '' }));
						};
						control = h(
							'div',
							{
								className: 'figma-ex-mcp-tags',
								style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' },
							},
							...current.map((item) =>
								h(
									'span',
									{
										key: item,
										className: 'figma-ex-mcp-chip',
										style: {
											display: 'inline-flex',
											alignItems: 'center',
											gap: '6px',
											padding: '3px 6px 3px 12px',
											borderRadius: '20px',
											border: '1px solid rgba(128,128,128,0.28)',
											fontSize: '12px',
											lineHeight: '16px',
										},
									},
									item,
									h(
										'button',
										{
											type: 'button',
											'aria-label': `remove ${item}`,
											disabled: !editable,
											style: {
												padding: '0 4px',
												fontSize: '13px',
												lineHeight: '16px',
												fontFamily: 'inherit',
												color: 'inherit',
												background: 'transparent',
												border: 'none',
												cursor: editable ? 'pointer' : 'not-allowed',
											},
											onClick: () => commit(key, current.filter((value) => value !== item)),
										},
										'×',
									),
								),
							),
							h('input', {
								id,
								type: 'text',
								value: draft,
								disabled: !editable,
								spellCheck: false,
								autoComplete: 'off',
								placeholder: '输入后回车添加',
								'aria-label': title(key),
								style: { ...CONTROL_STYLE, width: '160px' },
								onChange: (event) => editDraft(key, event.target.value),
								onKeyDown: (event) => {
									if (event.key === 'Enter') {
										event.preventDefault();
										add();
									} else if (event.key === 'Escape') {
										dropDraft(key);
									}
								},
							}),
						);
						return h(
							'div',
							{
								key,
								className: 'figma-ex-mcp-row figma-ex-mcp-row-control',
								style: {
									display: 'flex',
									flexDirection: 'column',
									alignItems: 'stretch',
									gap: '8px',
									paddingTop: '8px',
									paddingBottom: '8px',
								},
							},
							textBlock(key, `${id}-label`, null),
							control,
						);
					}
					const options = [...new Set([...(Array.isArray(field.options) ? field.options.map(String) : []), ...current])];
					control = h(
						'div',
						{
							className: 'figma-ex-mcp-options',
							role: 'group',
							'aria-label': title(key),
							style: { display: 'flex', flexWrap: 'wrap', gap: '8px' },
						},
						...options.map((option) => {
							const checked = current.includes(option);
							return h(
								'label',
								{
									key: option,
									className: 'figma-ex-mcp-chip',
									style: {
										display: 'inline-flex',
										alignItems: 'center',
										gap: '4px',
										padding: '4px 12px',
										borderRadius: '20px',
										border: '1px solid rgba(128,128,128,0.28)',
										background: 'transparent',
										fontSize: '12px',
										lineHeight: '16px',
										cursor: editable ? 'pointer' : 'not-allowed',
										opacity: editable ? 1 : 0.6,
									},
								},
								optionTitle(key, option),
								h('input', {
									type: 'checkbox',
									checked,
									disabled: !editable,
									style: { margin: '0' },
									onChange: (event) => {
										// Keep the Host's canonical order when one is re-ticked.
										const next = event.target.checked
											? options.filter((value) => value === option || current.includes(value))
											: current.filter((value) => value !== option);
										commit(key, next);
									},
								}),
							);
						}),
					);
				} else if (kind === 'number') {
					const shown = drafts[key] ?? String(values[key] ?? field.min ?? 2);
					control = h('input', {
						id,
						type: 'number',
						inputMode: 'decimal',
						min: field.min,
						max: field.max,
						step: field.step ?? 0.5,
						value: shown,
						disabled: !editable,
						'aria-label': title(key),
						style: { ...CONTROL_STYLE, width: '88px', flex: 'none', textAlign: 'right', cursor: editable ? 'text' : 'not-allowed' },
						onChange: (event) => editDraft(key, event.target.value),
						onBlur: () => commitNumber(key),
						onKeyDown: onKeyDown(key, commitNumber),
					});
				} else {
					const shown = drafts[key] ?? String(values[key] ?? '');
					const input = h('input', {
						id,
						type: 'text',
						value: shown,
						disabled: !editable,
						spellCheck: false,
						autoComplete: 'off',
						'aria-label': title(key),
						style: { ...CONTROL_STYLE, width: `${field.width ?? 200}px`, flex: 'none', cursor: editable ? 'text' : 'not-allowed' },
						onChange: (event) => editDraft(key, event.target.value),
						onBlur: () => commitText(key),
						onKeyDown: onKeyDown(key, commitText),
					});
					if (key === 'mcpPort') {
						// The port is what the user edits, but the address it
						// stands for is what the row actually connects to.
						const port = String(values[key] ?? '').trim();
						const address = endpoint || `http://127.0.0.1:${port || '3846'}/mcp`;
						control = h(
							'div',
							{
								style: {
									display: 'flex',
									flexDirection: 'column',
									alignItems: 'flex-end',
									gap: '4px',
									flex: 'none',
								},
							},
							input,
							h(
								'span',
								{
									className: 'figma-ex-mcp-endpoint',
									style: {
										fontSize: '12px',
										lineHeight: '16px',
										opacity: '0.62',
										maxWidth: '320px',
										textAlign: 'right',
										wordBreak: 'break-all',
										fontFamily: 'var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace)',
									},
								},
								address,
							),
						);
					} else {
						control = input;
					}
				}

				return h(
					'div',
					{
						key,
						className: 'figma-ex-mcp-row figma-ex-mcp-row-control',
						style: {
							display: 'flex',
							flexWrap: kind === 'stringList' ? 'wrap' : 'nowrap',
							flexDirection: kind === 'stringList' ? 'column' : 'row',
							alignItems: kind === 'stringList' ? 'flex-start' : 'center',
							justifyContent: 'space-between',
							gap: '12px',
							paddingTop: '8px',
							paddingBottom: '8px',
						},
					},
					textBlock(key, `${id}-label`, null),
					control,
				);
			};

			const boolKeys = groups.flatMap((group) => group.keys).filter((key) => (fields[key]?.kind ?? 'bool') === 'bool');
			const enabled = boolKeys.filter((key) => values[key] === true).length;
			const total = boolKeys.length;

			const groupBlocks = groups.map((group, groupIndex) =>
				h(
					'div',
					{
						key: group.id,
						className: 'figma-ex-mcp-group',
						style: {
							marginTop: groupIndex === 0 ? '8px' : '24px',
							paddingTop: groupIndex === 0 ? 0 : '16px',
							borderTop: groupIndex === 0 ? 'none' : SEPARATOR,
						},
					},
					h(
						'h4',
						{
							className: 'figma-ex-mcp-group-title',
							style: { margin: '0 0 4px', fontSize: '14px', lineHeight: '20px', fontWeight: 600, opacity: '0.85' },
						},
						group.title?.[language] ?? group.id,
					),
					group.hint?.[language]
						? h(
								'p',
								{
									className: 'figma-ex-mcp-group-hint',
									style: { margin: '0 0 8px', fontSize: '12px', lineHeight: '18px', opacity: '0.62' },
								},
								group.hint[language],
							)
						: null,
					...group.keys.map(renderRow),
				),
			);

			/**
			 * Put the recommended values back.
			 *
			 * The Host publishes them, so the button restores exactly what the
			 * Host considers recommended rather than a list this client keeps.
			 */
			const restore = () => {
				if (recommended === undefined || recommended === null) return;
				const ops = Object.entries(recommended).map(([fieldName, value]) => ({
					op: 'set',
					path: [fieldName],
					value,
				}));
				void form.mutate(ops).then((ok) => {
					if (ok) {
						setDrafts({});
						bump((count) => count + 1);
					}
				});
			};

			return h(
				'div',
				{ className: 'figma-ex-mcp-section', style: { display: 'flex', flexDirection: 'column' } },
				h(
					'h3',
					{ className: 'figma-ex-mcp-title', style: { margin: '0 0 4px', fontSize: '15px', lineHeight: '22px', fontWeight: 600 } },
					t('nav'),
				),
				h(
					'div',
					{
						className: 'figma-ex-mcp-head',
						style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '12px', marginBottom: '8px' },
					},
					h('p', { className: 'figma-ex-mcp-hint', style: { margin: '0', opacity: '0.7', fontSize: '12px', lineHeight: '18px' } }, t('hint')),
					h(
						'span',
						{ className: 'figma-ex-mcp-count', style: { fontSize: '12px', lineHeight: '18px', opacity: '0.7', whiteSpace: 'nowrap' } },
						t('count', { count: enabled, total }),
					),
				),
				...groupBlocks,
				h(
					'div',
					{
						className: 'figma-ex-mcp-actions',
						style: { marginTop: '24px', paddingTop: '16px', borderTop: SEPARATOR },
					},
					h(
						'button',
						{
							type: 'button',
							className: 'figma-ex-mcp-restore',
							disabled: !editable,
							style: {
								padding: '8px 16px',
								fontSize: '13px',
								lineHeight: '20px',
								fontFamily: 'inherit',
								color: 'inherit',
								background: 'transparent',
								border: '1px solid rgba(128,128,128,0.28)',
								borderRadius: '8px',
								cursor: editable ? 'pointer' : 'not-allowed',
								opacity: editable ? 1 : 0.6,
							},
							onClick: restore,
						},
						t('restore'),
					),
				),
			);
		}

		return {
			// `slots` registers the section, `configForms` is the shared read/write
			// path for a Host plugin entry's configuration, and `locale` supplies
			// the labels.
			inject: ['slots', 'configForms', 'locale'],
			apply(ctx) {
				ctx.effect(
					() =>
						ctx.locale.register(LOCALE, {
							zh: {
							nav: 'Figma 绘制规则',
							hint: '这些设置决定智能体在 Figma 里绘制时遵守哪些规则，改动即时生效。',
							count: '规则开关已启用 {count} / {total} 项',
							restore: '恢复推荐配置',
							'note.customInstructions': '这个项目自己的规矩，一条一行；写在最前面，优先于通用规则',
							'note.libraryHint': '这个项目引用哪个团队库；留空则不限定',
							'note.themeModes': '变量集合里的主题模式名；留空则不限定',
							'note.variableNamingHint': '变量怎么命名；留空则沿用文件里既有的',
							'note.iconSize': '图标主组件的画布边长；0 表示不限制',
							'note.reuseComponents': '先找同类组件再实例化；状态走变体、文案走组件属性',
								'note.bindColorVariables': '颜色绑变量或样式，不写裸 HEX',
							'note.useTextStyles': '字号字重只来自文字样式或变量',
							'note.textStyleStrategy': '按语义选远程库样式，或只按字号档',
							'note.chineseFont': '中文用哪个字体家族；留空则沿用文件里已有的',
							'note.latinFont': '数字、英文与代码用哪个字体；留空则沿用文件里已有的',
							'note.preferCloneOverCreate': 'clone 同类节点再改文案，自动带上变量绑定',
							'note.chunkLargeReads': '按页→画板→节点块分批，避免堵死队列',
							'note.fillRealContent': '真实语料替代 Lorem ipsum',
							'note.contentDomainHint': '这个项目写什么内容；留空则不限定',
							'note.autoLayout': '新建容器要不要用 Auto Layout；默认优先使用',
							'note.warnIrreversibleWrite': '画布写入不可撤销，改重要画板前先备份',
							'note.ruleLanguage': '系统提示里的规则用哪种语言写',
							'note.verifyAfterDraw': '写完出图验收，再继续改',
							'note.autoExportImages': '每次导出都落盘到工作区',
							'note.frameNamePattern': '新画板叫什么；留空则不强制',
							'note.pageNamePattern': '新建页面叫什么；留空则不强制',
							'note.checkLevel': '关 / 提示 / 严格（严格也只是点名，不拦截）',
							'note.checkItems': '参与校验的项目',
								'note.reportViolationsInReply': '违规写进最终回报，而不是只在过程里提',
								'note.exportFormat': '验收出图的格式',
								'note.exportScale': '出图倍率，可填 0.5 到 4',
							'note.exportScope': '当前画板 / 当前选区',
							'note.saveScreenshotPath': '固定落盘目录（留空则用工作区默认）',
							'note.allowCreatePages': '允许新建 Figma 页面',
							'note.allowCreateComponents': '允许新建主组件；库里没有的业务组件是正常产出',
							'note.allowCreateStyles': '允许新建文字样式与颜色样式',
							'note.allowPrototypeLinks': '允许给节点加原型连接与触发方式',
							'note.variantNamingHint': '变体属性怎么命名；留空则沿用文件里既有的',
							'note.allowDetachInstance': '允许把实例 detach 成普通图层',
							'note.allowDeleteNodes': '允许删除节点',
							'note.protectedLayerNames': '这些图层名不在改动范围；留空则不保护任何图层',
							'note.mcpPort': 'EX Mini 的 MCP 端口；留空则自动读取 EX Mini 设置',
							'note.toolCallTimeoutMs': '一次工具调用最多等多久',
							'note.startupTimeoutMs': '连上 MCP 服务最多等多久',
							'note.closeTimeoutMs': '断开连接最多等多久',
							'note.toolLoading': '启动就全量加载，还是用到才加载',
							'note.reconnectEnabled': '连接断了以后自己重连',
							'note.reconnectInitialDelayMs': '断线后等多久开始第一次重连',
							'note.reconnectMaxDelayMs': '重连间隔的上限',
							'note.reconnectMaxAttempts': '试多少次之后放弃（0 = 不限）',
							'note.catalogDescriptionMaxLength': '工具目录里描述最多留多少字符',
							},
							en: {
								nav: 'Figma drawing rules',
								hint: 'These settings decide which rules the agent follows while drawing in Figma. Changes take effect immediately.',
							count: 'Rule switches on: {count} / {total}',
							restore: 'Restore recommended configuration',
							'note.customInstructions': "This project's own rules, one per line; they come first and outrank the general rules",
							'note.libraryHint': 'Which team library this project uses; empty means no constraint',
							'note.themeModes': 'The theme modes of the variable collection; empty means no constraint',
							'note.variableNamingHint': 'How variables are named; empty follows the file',
							'note.iconSize': 'The canvas side of an icon main component; 0 means no constraint',
							'note.reuseComponents': 'Look for a matching component before drawing; state as variants, copy as component properties',
								'note.bindColorVariables': 'Bind colors to variables or styles, never raw HEX',
								'note.useTextStyles': 'Take font size and weight from text styles or variables only',
							'note.textStyleStrategy': 'Pick a library text style by meaning, or by size step alone',
							'note.chineseFont': 'Which family Chinese text uses; empty keeps whatever the file has',
							'note.latinFont': 'Which font numbers, English and code use; empty keeps whatever the file has',
							'note.preferCloneOverCreate': 'Clone a matching node and change its text; the clone keeps its bindings',
							'note.chunkLargeReads': 'Split reads by page → frame → node block so the queue never jams',
							'note.fillRealContent': 'Realistic content instead of Lorem ipsum',
							'note.contentDomainHint': 'What this project is about; empty means no constraint',
							'note.autoLayout': 'Whether new containers use Auto Layout; prefer by default',
							'note.warnIrreversibleWrite': 'Canvas writes cannot be undone; back up before touching an important board',
							'note.ruleLanguage': 'Which language the rules in the system prompt are written in',
							'note.verifyAfterDraw': 'Export and check the result after each write',
							'note.autoExportImages': 'Write every exported image to the workspace',
							'note.frameNamePattern': 'What a new frame is called; empty means not enforced',
							'note.pageNamePattern': 'What a new page is called; empty means not enforced',
								'note.checkLevel': 'Off / warn / strict (strict still only names, never blocks)',
								'note.checkItems': 'Which checks take part',
								'note.reportViolationsInReply': 'Violations go into the final report, not just a passing mention',
								'note.exportFormat': 'Format of the verification export',
								'note.exportScale': 'Export scale, from 0.5 to 4',
								'note.exportScope': 'Current frame / current selection',
								'note.saveScreenshotPath': 'Fixed output directory (empty means the workspace default)',
							'note.allowCreatePages': 'May create Figma pages',
							'note.allowCreateComponents': 'May create main components; a business component the library lacks is normal work',
							'note.allowCreateStyles': 'May create text styles and paint styles',
							'note.allowPrototypeLinks': 'May add prototype reactions to nodes',
							'note.variantNamingHint': 'How variant properties are named; empty follows the file',
							'note.allowDetachInstance': 'May detach an instance into plain layers',
							'note.allowDeleteNodes': 'May delete nodes',
							'note.protectedLayerNames': 'Layer names that are out of scope; empty protects nothing',
							'note.mcpPort': "EX Mini's MCP port; empty reads it from EX Mini",
							'note.toolCallTimeoutMs': 'How long one tool call may take',
							'note.startupTimeoutMs': 'How long connecting to the MCP server may take',
							'note.closeTimeoutMs': 'How long closing the connection may take',
							'note.toolLoading': 'Load everything at start, or only when used',
							'note.reconnectEnabled': 'Reconnect by itself after a drop',
							'note.reconnectInitialDelayMs': 'How long before the first reconnect attempt',
							'note.reconnectMaxDelayMs': 'The ceiling on the reconnect delay',
							'note.reconnectMaxAttempts': 'How many attempts before giving up (0 = no limit)',
							'note.catalogDescriptionMaxLength': 'How many characters of a tool description the catalogue keeps',
							},
						}),
					'dsh-figma-ex-mcp: locale',
				);

				const t = ctx.locale.bind(LOCALE);
				const forms = ctx.get('configForms');
				const localeService = ctx.get('locale');
				const form = forms.get(NAMESPACE);

				// The settings live on this plugin's own detail page, on the `设置`
				// tab next to `概述` — the same place the Host puts every other
				// plugin's configuration, and the only page that is about this
				// plugin alone.
				//
				// `plugins.bundle.config` is keyed by the package name, so the
				// Host renders this entry on this plugin's page and nowhere else.
				// `whileServed` waits until the Host actually serves this
				// plugin's configuration namespace, so a plugin that is not
				// running does not show an empty settings page.
				/** The slot entry the Host renders on this plugin's detail page. */
				const registerSection = () =>
					ctx.get('slots').inject('plugins.bundle.config', () =>
						ctx.get('slots').register(
							{
								name: 'plugins.bundle.config',
								key: BUNDLE_NAME,
								locale: LOCALE,
							},
							(props) =>
								FigmaExMcpSection({
									...props,
									t,
									form,
									locale: localeService.getLocale().active,
								}),
						),
					);

				ctx.effect(
					() =>
						typeof forms.whileServed === 'function'
							? forms.whileServed([NAMESPACE], registerSection)
							: registerSection(),
					'dsh-figma-ex-mcp: bundle config',
				);
			},
		};
	},
});
