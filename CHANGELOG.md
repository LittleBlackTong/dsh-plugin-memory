# Changelog

所有记录跟随 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 风格；版本号与 `package.json` 保持一致。

## [Unreleased]

### Fixed

- **`last_access` 假刷**：新会话首条消息不再把 `index.md` 里链接的页面整表戳成当天。只有真正把正文交给模型的页面才记访问：`bootFiles` 中实际是页面的文件（默认 meta 不算）+ 按需检索中真正进入注入块的命中页（`selectRenderedRetrievalHits`）；显式 `dsh-memory touch` 不受影响。
- **`trackPageAccess` 不可配置**：`Config` / `SettingsSchema` / `FIELDS` / `base` / `load` / `update` 全链路补上 `trackPageAccess`，组合层与 `memory.json`（热设置/面板）都能关掉自动戳记；`lib/index.js` 改用解析后的设置判断。
- **组合层 `bootSnapshot` 被丢弃**：`lib/index.js` 的 store base 漏传 `bootSnapshot`，`cordis.patch.yml` 写 `session` 不生效；现按组合层传入（`live|session`），并去掉重复的 `retrievalEnabled` 键。
- **`query --stale` 永远返回全部页**：CLI 读的是不存在的 `daysSinceAccess`；改为按 `last_access` 计算，缺失/非法日期视作从未访问。
- **检索噪声**：跳过问候/附和（`嗯`、`好的`、`继续`、`ok` 等）与过短查询；多词查询至少命中 2 个不同查询词并过最低分（单字词不设绝对门槛）；按 `salience`（1 > 2 > 3）、`status`（`superseded`/`archived` 降权）与 `archive/` 路径降权；根目录点文件（如 `.handoff.md`）不再进检索索引。

### Added

- 每个库可用 `.synonyms.json` 追加自定义同义词（`{ "key": ["别名"] }`，坏文件静默忽略）；`searchMemory` 支持 `minScore` / `minMatchedTokens` / `synonyms` / `weights` 选项覆盖默认值。
- 测试：page-access 改为覆盖「index 链接不算读 / boot 内容页只戳一次 / 组合层与热设置开关 / 召回命中才戳」；新增检索噪声、权重、同义词、隐藏文件与 `query --stale` 回归；组合层 `bootSnapshot` 回归。

### Docs

- README / README.zh / CONFIGURATION / DESIGN 同步 `trackPageAccess` 新语义、检索过滤与 `.synonyms.json`；`lib/types/index.d.ts` 补 `trackPageAccess` 与 `searchMemory` 选项。


## [0.22.4] - 2026-12-27

### Changed

- **兼容 DSH 0.4.0-rc.1**：`engines.dsh` 扩为 `^0.2.1-rc.5 || ^0.2.2-rc.2 || ^0.2.2-rc.5 || ^0.3.0-rc.1 || ^0.4.0-rc.1`，peer `@deepseek-ai/dsh-skill` / `dsh-system-prompt` 同步加入 `^0.4.0-rc.1`。对照 0.4.0-rc.1 的升级指南逐项核对：与本插件有关的只有 `cordis-event-options`（`ctx.on()`/`ctx.once()` 第三参数改为 EventOptions 对象，不再接受布尔值）——插件里所有 `ctx.on` 都是两参数调用，不受影响；`systemPrompt.context`（`interpolate` / `required` 字段）、`skills.register`、`agents.list/get`、`agent/status`（`idle ⇄ running`）、`agent/created`、`agent/inbox/inserted`、`webServer.register` 的签名均未变。无需改代码。

## [0.22.3] - 2026-12-15

### Fixed

- **#19 CRLF 页面被误判缺 frontmatter**：`lib/insights.js` 与 `scripts/memory.mjs` 的 `parseFrontmatter` 现在先做 `normalizeNewlines`（与 `pages.js`/`boot.js` 等一致）。Windows 编辑器保存的 CRLF 页面不再在体检/lint/status 里被当成无 frontmatter，`index --write` 也不会再把标题退化成文件名、丢掉 `salience`。
- **#12 回合进行中保持记忆注入资格**：`ActivityTracker` 监听 `agent/status`；某个会话的回合处于 `running` 时，即使别的会话随后收到用户消息，它仍保持 `activeSessionOnly` 的注入资格（`/memory off` 等 session 开关仍在更前面判定，即时生效）。回合结束（`idle`）后回到原来的「最近开口者单胜者」规则；宿主机不发 `agent/status` 时行为不变。

### Docs

- **更新交流群二维码**：`assets/wechat-group.png` 换成新的群码（296×260）。
- **README 反馈与交流（中英）**：改写为交流群公告——需求/想法/bug 都欢迎、反馈带上「插件版本 + Harness 版本 + 复现步骤」、回复节奏说明；兼容提醒更新到 **0.2.2-rc.2+ 需 0.19.2+、0.3.0-rc.1 需 0.22.2+**；最新版本亮点更新到 0.22.2（0.22.0 按需检索 + 重复页雷达 + CLI、0.21.0 时间轴重做、0.22.1 四个 issue 修复、0.22.2 DSH 0.3.0-rc.1 支持）。顶部 DSH 兼容版本行加上 `^0.3.0-rc.1`。

## [0.22.2] - 2026-12-13

### Changed

- **兼容 DSH 0.3.0-rc.1**：`engines.dsh` 扩为 `^0.2.1-rc.5 || ^0.2.2-rc.2 || ^0.2.2-rc.5 || ^0.3.0-rc.1`，peer `@deepseek-ai/dsh-skill` / `dsh-system-prompt` 同步加入 `^0.3.0-rc.1`。本版本为**声明修正**（stale declaration），无需改代码：已对照 0.3.0-rc.1 的运行时契约确认 `systemPrompt.context`（含 `interpolate`）、`skills.register`、`agents.list/get`、`webServer.register`、`slots.inject/register`、`locale.register` 签名均未变，客户端工厂仍走 `window.__ModuleLoader__.load({ id, factory })`。

## [0.22.1] - 2026-12-11

### Fixed

- **#17 摘要长度不一致**：模板与内嵌技能原先写「≤80 字 / ≤100 字」，而 linter 硬卡 48 字——全新库照模板写，第一条 `lint` 就是红的，`index --write` 也修不好。现在模板、技能与 linter 统一为 48 字。
- **#16 boot 预算字段失效**：`bootMaxChars` / `bootFileBudgets` 原先只在 composition config 生效，写进 `memory.json` 会被白名单丢弃、面板也没有入口。现在它们是真正的热配置（持久化 + 面板可改 + 立即生效）。
- **#14 中文文件名页面不盖 `last_access`**：boot 块页面引用正则原先只认 ASCII，中文库几乎全部页面漏戳。现在支持非 ASCII 路径（仍用 `known` 校验防误匹配）。
- **#15 记忆页含 `{{...}}` 会让会话每轮挂**：三个 prompt context（boot / recent / retrieval）现在注册 `interpolate: false`，正文按字面注入，不再被当成 prompt 变量解析。

### Tests

- 新增 6 条回归测试（模板与 linter 一致 / 预算持久化 / 预算生效 / 中文路径 / interpolate）；390 → 396。

## [0.22.0] - 2026-11-27

### Added

- **按需检索注入**：`lib/retrieval.js`（BM25F，中文 2/3/4-gram + 中英同义词，零依赖）按你最近一条用户消息检索记忆库，只把最相关的 3 条页面注入为独立的 `memory-retrieval` 段（order 850，约 900 字符，实测 917–918），不再只靠固定 boot 块。
- `GET /api/memory/search?q=&k=` 只读检索路由；`retrievalEnabled` 配置（默认开，面板可关）。
- CLI：`search` 升级为 BM25 排序；新增 `similar`（重复页/近邻）、`episodes`（结构化 log 事件）、`consolidate`（dry-run：冷页归档 + 重复页合并建议）。
- `checkup` 新增「无重复页」检查 + 重复对列表（相似度 ≥50%，短页保护避免模板误报）。

### Fixed

- 检索与时间轴的目录遍历跳过隐藏目录（`.git` / `.trash` / `.obsidian`），已删除笔记不会重新进入检索、注入或重复检测。
- 检索 query 截断到 2000 字符（仅 tracker 用于检索；路由/CLI 不截断），超长用户消息不再阻塞 prompt 构建；超长标题的检索段改为截断而不是整段消失。
- `checkup` 重复页提示改为指向实际存在的 `similar` 命令。
- CLI `search` 在 BM25 无命中时回退到 0.21 的逐行 literal grep（含 meta/raw/行号，符号如 `C++`、emoji 也能查），保证旧用法不退化。
- 组合层 `retrievalEnabled: false` 现在真正生效（之前只认 config 文件/面板）。
- CLI 的目录遍历跳过隐藏目录（与 pages 模型一致）；`similar ./path` 归一化路径；检索缓存 10 秒过期（新写入页面及时可见）；截断按 code point，不再切出孤立代理对。
- 补齐 `lib/types/index.d.ts` 的新导出与 `retrievalEnabled`；同步 README / CONFIGURATION / DESIGN / 本 CHANGELOG 的计数与 CLI 列表。

### Changed

- ActivityTracker 记录最近一条用户消息文本，作为检索 query（每轮更新，按 query 缓存）。
- **兼容 DSH 0.2.2-rc.5**：`engines.dsh` 扩为 `^0.2.1-rc.5 || ^0.2.2-rc.2 || ^0.2.2-rc.5`，peer `@deepseek-ai/dsh-skill` / `dsh-system-prompt` 同步加入 `^0.2.2-rc.5`；rc.2 与 rc.5 都可加载。
- **兼容旧数据**：缺 `retrievalEnabled` 的旧配置 JSON 默认开启；0.21 写出的记忆库（页面/索引/日志无新字段）检索、体检、相似度、CLI 全部照常工作，且只读路径不写文件。

## [0.21.0] - 2026-11-24

### Fixed

- 时间轴滚动只发生在列表内部（移除 `scrollIntoView`，改用列表 `scrollTop`；面板/列表启用 `overflow-anchor: none` 与 `overscroll-behavior: contain`），点击 tab 或日期不再把设置面板顶走。
- 双击事件失败时不再谎称「已打开」：先调用 `/api/memory/reveal` 在系统文件管理器中定位，失败再复制绝对路径兜底。
- 勾选「显示全部事件」+「全部」范围时，早于首个关键事件的笔记/过程事件不再被丢弃。
- 空结果只显示一次提示；列表行 tooltip 显示完整标题。

### Changed

- **时间轴视图重构（轨道 → 概览条 + 事件列表）**：按「鸡肋」复盘调整——轨道压缩为按天密度概览条（点击跳转到该日），主区域改为事件列表（按日期倒序分组，显示类型徽标 / 完整标题 / 关联页面，双击打开）；新增「最近 7 天 / 30 天 / 全部」范围、标题/日期/类型搜索、5 类事件过滤、筛选计数；移除旧的站点缩放联动与标签碰撞布局（含死代码与对应测试）。

## [0.20.0] - 2026-11-16

### Added

- **记忆面板新增「时间轴」tab**（与图谱切换）：单线地铁式横向时间轴，数据全部从 `log.md` 派生（不新增存储）；拖动平移、滚轮缩放且**粒度自动联动** 日/周/月/年；节点不拥挤时自动显示事件描述，拥挤时只留圆点；单击弹详情、双击打开对应记忆页面（匹配不到则打开 `log.md`）；默认只显示关键事件（可勾选显示全部）；深浅主题跟随 DSH 主题变量。
- 新增只读路由 `GET /api/memory/timeline`（`buildTimeline`：事件→页面路径模糊匹配、空/损坏日志容错）。
- 新增 `test/timeline.test.mjs` 与 `session-ui` 时间轴用例；全量 **353** 测试通过。

### Changed

- `MemorySection` 改为 tab 容器：只挂载当前投影（图谱的轮询在时间轴打开时暂停，反之亦然）。
- `openInSidebar` 抽出共享的 `openMemoryPath`（图谱与时间轴共用侧栏打开逻辑）。

## [0.19.5] - 2026-11-12

### Fixed

- **page-access 记账健壮性**：`agent/inbox/inserted` 监听器整体 try/catch（写盘/渲染异常只 warn，不污染宿主事件分发）；`stamped` 集合在 agent 销毁时删除，长期多会话不再累积会话 id。

### Changed

- 商店条目更新到 0.19.x（README 与市场描述同步 rc.2 兼容要求：rc.2 用户必须 ≥0.19.2）。

## [0.19.4] - 2026-11-12

### Fixed

- **新版本兼容老版本 DSH**：agent 注册表读取改为「`roots()` 优先、失败回退 `list()`」——0.2.1-rc.5 … 0.2.2-rc.1 走老语义（只取根 agent，行为与旧版插件一致），0.2.2-rc.2 走 `list()`；老版用户升级插件不会出现任何行为变化。

### Docs

- README 中英增加「双向兼容」说明：同一份 0.19.2+ 构建同时跑在老宿主与 rc.2 上，升级插件不破坏老版本。

## [0.19.3] - 2026-11-12

### Docs

- **README 重点标注 DSH 0.2.2-rc.2 的升级要求**：使用 rc.2 的用户必须升级到 **0.19.2+**——早期 0.19.x 调用已被移除的 `ctx.agents.roots()`，抛错发生在 serial 的 `agent/created` 监听器里会让 **agent 注册被拒绝**，表现为「开启插件后无法新建会话」；升级后需完全重启 DSH。
- 同时把 0.19.x 的兼容性变更写进 README 顶部提示：engines 显式覆盖 rc.2、prompt 回调容错、chip 在 rc.2 空 props 下的活跃会话兜底。

## [0.19.2] - 2026-11-12

### Fixed

- **rc.2 下开启插件后会话不可用（根因）**：DSH 0.2.2-rc.2 把 `ctx.agents.roots()` 换成了 `ctx.agents.list()`，而 `agent/created` 是 **serial 事件**——监听器抛错会**拒绝 agent 注册**，于是每个新会话都建不起来。现在注册表读取改为兼容实现（`list()` → `roots()` → 空数组，绝不抛错），并且四个 `agent/created` 监听器整体 try/catch；另加 rc.2 形状的单测（list-only / legacy-roots / 注册表抛错三种）。
- 侧栏会话兜底同步改用兼容注册表 `list()`，rc.2 下双击节点的 session 解析不会退回 no-session。

## [0.19.1] - 2026-11-11

### Fixed

- **开启 memory 后会话不可用（DSH 0.2.2-rc.2）**：`ctx.systemPrompt.context` 的两个 `text` 回调若抛错会让整个 prompt 构建失败、所有会话发不出消息。两个回调（boot / 最近动态）现在整体 try/catch，异常只记录日志并返回空串——最坏情况记忆不注入，会话照常可用。
- 会话 chip 兼容 rc.2 的 `conversation.input.left` 空 props：宿主不传 `sessionId` 时请求走 `/api/memory/session` 的活跃会话兜底（不再直接隐藏 chip）。

## [0.19.0] - 2026-11-11

### Changed

- **兼容 DSH 0.2.2-rc.2**：`engines.dsh` 扩为 `^0.2.1-rc.5 || ^0.2.2-rc.2`，`@deepseek-ai/dsh-skill` / `dsh-system-prompt` 的 peer 范围同步覆盖 `^0.2.2-rc.2`——使用默认 semver 语义的工具/界面不再把插件误判成"不兼容 rc.2"（DSH 自身闸门本来就带 `includePrerelease`）。
- 设置分区（`settings.section`）注册加容错：宿主 slot 契约变化时，面板入口不显示，但 boot 注入、memory 技能、HTTP 路由、CLI 不受影响。

### Fixed

- 按 0.2.2-rc.2 的客户端变更做了防御：侧栏导航服务继续用 `ctx.reflect.get` 懒解析、chip 下拉自绘定位、设置导航图标按文本认领，不依赖 rc.2 调整过的浮层定位与导航内部接口。

## [0.18.4] - 2026-11-10

### Fixed

- **双击打开报 `no registered tab type claims "dsh-resource://file/absolute/..."`**：host 在无 session id 时兜底选中的会话可能属于另一个项目（cwd 不含记忆库），客户端因此退回 `absolute` 地址；而侧栏只认 `session/<id>/<相对路径>` 地址。现在 host 兜底优先选「cwd 包含记忆库目录」的会话；文件确实在工作区外时客户端直接给出「不在当前工作区、已用系统文件管理器打开」的说明，不再尝试注定失败的 absolute 地址。

## [0.18.3] - 2026-11-10

### Fixed

- **双击节点提示 `no-session`**：设置面板里的图谱没有 session id，而 `/api/memory/session` 在追踪器未记录"说过话的会话"时（例如刚刷新页面还没发消息）返回 no-session。现在无 sessionId 时兜底取第一个已挂载会话（优先带工作区 cwd 的），侧栏打开就能解析出 `session/<id>/<path>` 地址。

## [0.18.2] - 2026-11-10

### Fixed

- **0.18.1 仍报 `sidebar-unavailable`**：客户端插件 apply 时 `ctx.reflect.get('sidebarRight')` 返回 undefined——插件加载顺序里右侧栏服务尚未 provide，缓存后永不更新。改为**双击时懒解析**：每次调用按候选服务名（`sidebarRight` / `rightSidebar` / `sidebar`）用 `ctx.reflect.get(name, false)`（不要求提供者已激活）取第一个带 `openResource` 的服务；仍取不到才回退 Finder。

## [0.18.1] - 2026-11-10

### Fixed

- **双击节点仍然回退 Finder**：客户端插件此前用 `ctx.get('sidebarRight')`/`ctx.sidebarRight` 读取侧栏服务，Cordis 下未在 `inject` 声明的服务访问会抛错、被 try/catch 吞掉 → 服务恒为 undefined。改用公开 API `ctx.reflect.get('sidebarRight', true)`（不要求 inject，旧宿主无该服务时同样安全返回 undefined）。
- **回退时给出具体原因**：侧栏打开失败会在面板提示具体阶段（`sidebar-unavailable` / `path-unresolved` / `no-session` / 打开异常信息），便于定位；Finder 回退行为不变。

## [0.18.0] - 2026-11-10

### Added

- **`bootSnapshot: session | live`（issue #8）**：`session` 在会话首次注入时固化 boot 文本，会话中途写记忆不再改变系统提示前缀；新会话重新读盘。默认 `live`（不改变现有体验）。配置项进入「设置 → 记忆」（第 17 个热改项），`/memory on|off`、配置变更、切换模式都会重置快照。
- **「最近动态」拆成独立 runtime-context 段**（order 900）：boot 块只含 SOUL/MEMORY/index + 语气段，log 尾部单独注入；会话中途 digest 只让这段尾部变更，缓存失效范围从「整段前缀」缩到「尾部」。
- **双击记忆节点 → 在 DSH 右侧栏打开该 md 文件**（兼容 macOS / Windows / Linux）：客户端调用 `ctx.sidebarRight.openResource` 打开 `file` 资源；服务不可用或失败时自动回退「在 Finder/资源管理器中显示」。

### Changed

- 图谱双击行为：由「直接 reveal」改为「优先侧栏打开、失败回退 reveal」；选中节点仍保留「在 Finder 中显示 / 复制路径」按钮。

## [0.17.9] - 2026-11-06

### Fixed

- **「保存人格」按钮在深色主题下变成全白块**：按钮背景用了 `--dsw-alias-brand-primary`（深色主题映射为白色），文字又是写死的白色 → 白底白字。改为与宿主一致的反色主按钮：主文字色填充 + 背景色文字（深色主题=浅底深字、浅色主题=深底浅字）。

## [0.17.8] - 2026-11-06

### Fixed

- **开关改为跟随宿主的白/黑反转样式**：开启态轨道用主文字色（深色主题=白、浅色主题=黑）、滑块用背景色反色，不再使用品牌蓝；关闭态灰轨道 + 次要文字色滑块。
- **侧栏「记忆」多出一个齿轮图标**：DSH 设置导航行内的默认图标是**嵌套 SVG**，旧的隐藏规则只匹配直接子 `svg`，所以齿轮没被藏住、又叠了我们的脑图标；改为隐藏行内所有 `svg`，只保留自定义图标。

## [0.17.7] - 2026-11-06

### Fixed

- **深色主题开关在全白的问题（第二版）**：深色主题把 `--dsw-alias-brand-primary` 映射成白色、边框 token 也是半透明白，所以「主题 token」方案仍会全白。改为**固定色**：关闭态灰轨道（`rgba(128,128,128,0.5)`）、开启态品牌蓝（`#4c8bf5`）、滑块白色 + 阴影与内描边，明暗主题都清晰可辨。

## [0.17.6] - 2026-11-06

### Fixed

- **深色主题下开关按钮颜色不对**：关闭态的轨道原先用次要文字色（深色主题里接近白色），整块开关发亮；改为中性边框色（`--dsw-alias-border-l2`），开启态保持品牌蓝。

## [0.17.5] - 2026-11-05

### Docs

- **README 恢复微信群入口**（中英）：换成新群二维码（`assets/wechat-group.png`），并注明约 7 天过期、失效提 issue；GitHub Issue 仍是长期渠道。

## [0.17.4] - 2026-11-05

### Docs

- **移除 README 的微信群二维码入口**（中英）：反馈统一走 GitHub Issue，不再引导加群；二维码图片文件保留但不再引用。

## [0.17.3] - 2026-11-05

### Added

- **官方格式插件索引**：`docs/market/index.json`（DSH 官方索引格式，npm 来源、`engines.dsh` 兼容声明），可直接在「插件 → 发现 → 添加索引源」中加载安装。
- README 中英增加「从插件索引安装」方式（Discover 添加索引 URL → 安装 Memory）。

## [0.17.2] - 2026-11-05

### Docs

- **README 新增「界面预览 / Screenshots」**：三张真实截图——人格基础（快速铸魂）/ 3D 记忆图谱 / 设置面板——每张配一句功能说明；`settings-panel.png` 更新为新版面板截图，新增 `soul-card.png` 与 `memory-graph.png`。图片用 GitHub raw 绝对 URL，npm 页面同样可显示。

## [0.17.1] - 2026-11-05

### Changed（设置面板布局）

- **记忆图谱卡片移到「人格基础」正下方**：打开设置首屏就能看到图谱与人格，配置表单和健康看板顺延到后面。
- **卡片边线与设置行对齐**：卡片左右外边距改为 0（与下方设置行同宽），内边距保持 16px（与行内容对齐），不再比设置项窄一圈。

## [0.17.0] - 2026-11-05

### Added（0.17.0：图谱搜索定位 + 双击打开文件）

- **图谱搜索**：3D 图谱上方新增搜索框——按 label > id > type > tag 排序匹配，回车或点击候选即把目标节点**旋转到画面正中**并选中（邻居自动高亮），几十个节点里三秒找到任意一页。
- **双击节点打开文件**：host 新增 `POST /api/memory/reveal`，在 Finder（macOS）/ Explorer（Windows）/ xdg-open（Linux）里定位并选中对应 `.md`；路径经 realpath 边界校验，越界/非文件一律 400（`lib/reveal.js` 用注入的 execFile 测试，确认非法 id 不会执行任何命令）。
- 新增纯函数 `lib/graph-search.js`（匹配排序 + 聚焦相机角度），客户端内联同一套并有对齐测试；失败提示走 `graphRevealFailed`。

### Changed（C+E 交互调整 + 体检修复）

- **打开文件的交互改成 C+E**：选中节点 → 详情行出现 **「在 Finder 中显示」** 与 **「复制路径」** 按钮（双击仍是快捷方式）；新增只读的 `GET /api/memory/path` 用于复制绝对路径。
- **reveal 改为等待命令结果**：`revealFile` 现在是 async，`open -R`/`explorer`/`xdg-open` 失败（沙箱、权限、缺命令）时路由返回 500、客户端显示错误并**自动复制路径**（兜底提示在 Finder 里 ⌘⇧G 粘贴），不再出现"假装成功但没打开"。
- **双击不再丢选中**：修掉双击时第二次 pointerup 取消选中、详情行闪烁消失的问题。

### Docs（README 精简 + Windows 说明）

- **README 重构**：中英各从 ~290 行压缩到 **102 行**——顶部直接声明 **macOS · Windows · Linux** 支持，新增「跨平台（含 Windows）」章节（路径变量展开 / CRLF 保留 / `open -R`·`explorer /select,`·`xdg-open` / 大小写匹配）；长内容拆进 `docs/CONFIGURATION.md`（完整配置表、boot 预算、覆盖示例、兼容性）与 `docs/DESIGN.md`（架构、人格层、主动机制、图谱、FAQ 细节）。
- 已核对所有本地链接与截图引用，无死链。

### Cross-platform（Windows 兼容）

- 路径配置支持 `~` / `~\` / `%USERPROFILE%` / `$HOME` 展开（`lib/paths.js`，host/CLI 共用；`~` 只在 POSIX 有效的问题已消除）。
- CRLF 文件按 LF 解析（frontmatter / SOUL / 受管区块 / 图谱），写回时保留文件自身换行风格（`SOUL.md`、页面 `last_access`）——Windows 编辑器保存的库不再解析失败或被整体 LF 化。
- 图谱「在 Finder 中显示」：Windows 改用 `explorer` + `/select,` 与路径分开传参（含空格路径安全），并把 explorer 的退出码 1 视为成功；Linux 用 `xdg-open`。
- `disabledWorkspaces` 在 Windows 上大小写不敏感。
- 新增 `paths` 5 条测试、CRLF 解析/写回、Windows 大小写匹配、win32 命令与退出码测试；全量 **336/336**。

### Tests

- 新增 `graph-search` 6 条、`reveal` 5 条（含命令失败路径）、`graph-card` 2 条（搜索框/内联一致性）、`session-control` 2 条（reveal 坏请求 + path 路由）；全量 **327/327**。

## [0.16.1] - 2026-11-05

### Fixed

- **移除运行时硬编码姓名**（用户反馈：其他用户看到「小蓝/阿周」而不是自己 SOUL 里的称呼）：`lib/recall-nudge.js` 的「主动追忆」「成长回顾」文案、`lib/tone.js` 的语气规则、设置页「人格基础」占位符（`例如：小蓝/阿周`）、`lib/soul.js` 注释示例全部清除。追忆与成长回顾现在从 `readSoulProfile(memoryDir)` 读取当前人格名（未铸魂时回退通用「助手 / 你」）。
- 新增 `test/no-hardcoded-names.test.mjs` 防回归：扫描 `lib/*.js`，出现「小蓝 / 阿周 / Small-Blue」即失败。

### Tests

- 全量 **312/312** + self-test PASS（新增 2 条：动态人格名、防硬编码回归）。

## [0.16.0] - 2026-11-04

### Changed（0.16.0：记忆图谱改为 3D 球面）

- **图谱视图从 2D SVG 换成 Canvas 3D**（方案 B）：Fibonacci 球面布局（按 type 分色带、确定性）→ 透视投影；拖空白旋转、滚轮缩放、拖节点 3D 整理布局、双击空白重置、自动慢转（尊重 `prefers-reduced-motion`）。
- **选中/悬停即时高亮邻居**：悬停即点亮邻居（不等点击）；点击判定改为「位移 ≤5px 且时长 ≤350ms」双阈值——修复 demo 里轻点一下被判成拖拽、关联点不立即显示的问题。选中节点最后绘制（不被遮挡）、邻居标签显示、卡片内详情行。
- 新增 `lib/graph-3d.js`（球面分布/旋转/投影/深度排序/命中，纯函数）；`client.js` 内联同一套数学并有测试对齐（防止与模块漂移）。2D SVG 渲染撤下，旧的 2D 内联数学保留给测试与静态报告。

- **浅色主题配色修正**：设置面板浅色主题下，节点发光把颜色晕成灰白（用户反馈「颜色有点奇怪」）；改为按实际渲染背景明暗自适应——浅色：实心节点 + 白描边、深色标签、加深的边色；深色：保留发光与亮标签。主题判断读真实背景色（不猜 CSS 变量名），`isLightColor` 有测试。

### Tests

- `graph-3d` 8 条（球面确定性/旋转可逆/投影/深度排序/命中）；`graph-card` 新增内联 3D 数学一致性 + 主题判断；全量 **310/310** + self-test PASS。

## [0.15.2] - 2026-11-04

### Docs

- **更换 README 微信群二维码**为新的蓝色风格码（`assets/wechat-group.png`，600×600）；说明改为「二维码每 7 天过期，失效后提 issue 更新」，不再写死日期（避免新码有效期与旧文案不一致）。

## [0.15.1] - 2026-11-04

### Docs

- **README 新增「反馈与交流 / Feedback & community」章节**（中英）：issue 链接 + 「dsh-plugin-memory 插件沟通」微信群二维码（`assets/wechat-group.png`，GitHub raw 绝对 URL，npm 页面同样可见），并标注二维码有效期；过期后以 issue 为准。

## [0.15.0] - 2026-11-04

### Added（0.15.0：快速铸魂 + 未铸魂提醒）

- **设置页「人格基础（快速铸魂）」卡片**：我的名字 / 你的称呼 / 基础人格描述，保存写入 `SOUL.md` 的受管区块（`<!-- dsh-memory:soul:start/end -->`，只替换区块，其余内容一字不动），并自动把 `BOOTSTRAP.md` 标 `status: complete`。新用户预填**通用默认值**（`助手` / `你` / **三段式人格示例**），绝不预设别人的名字；默认值直接回显在输入框里，可改可直接保存。描述支持多行（区块内用两空格续行，读写幂等）。
- **未铸魂提醒**：boot 块仍前置第一人称引导，并明确要求 agent **先提醒用户**（可直接对话回答，也可去设置页填卡片）；受管区块三字段齐全即视为基础铸魂完成，不再催。
- **渲染层过滤**：注入 SOUL 时剔除 `_（铸魂对话中确认）_` 占位行（文件本身保留，详细人格仍可后续对话补充）。
- 新模块 `lib/soul.js`（纯 Node）；新路由 `GET/POST /api/memory/soul`（GET 读字段、POST 保存并标 complete；校验长度、只写 memoryDir 内 SOUL.md、原子写）。

### Fixed（存量手写 SOUL 不回显）

- **对话铸魂的老库在面板里显示「还没铸魂」**：`readSoulProfile` 原先只认受管区块，而老库是对话铸魂写的手写 SOUL（没有区块）→ 面板回退到通用默认 + placeholder。现在无区块时从 SOUL 解析 `名字` / `相互称呼` / `角色` 回显；GET `/api/memory/soul` 新增 `needsBootstrap`，面板区分三态：**未铸魂 / 已铸魂（对话生成，值为解析结果）/ 已由面板接管**。
- 默认人格描述改为**三段式示例**并直接回显，可改可直接保存；描述支持多行（受管区块用两空格续行，读写幂等）。

### Tests

- `soul` 15 条（读取/插入/幂等替换/校验/BOOTSTRAP/占位符过滤/多行 round-trip/老库回显/与 boot 集成）；`session-control` 新增 soul 路由集成；`soul-card` 3 条（客户端渲染 + 路由常量）。
- 全量 **301/301**（0.14.0 基线 283 + 18）；`npm test` self-test PASS。

## [0.14.0] - 2026-11-04

### Added（0.14.0：会话级记忆开关）

- **按会话开关**：`/memory on|off|status`（宿主命令面，自动进 `/` 与 `+` 菜单）、输入框工具行左侧的 chip（`conversation.input.left`）、设置面板「会话与工作区」三处共用同一个 gate：关闭后**本会话不注入 boot 块、不发 digest/追忆提醒、不盖 `last_access`**（记忆文件不删、其它会话不受影响）。
- **工作区默认关**：`disabledWorkspaces`（按会话 cwd、`~` 展开、路径边界匹配）；会话级 override 优先于工作区默认；面板「此工作区默认关闭」用当前活跃会话的 cwd 写入。
- **会话状态持久化**：`<dshHome>/memory-sessions.json`（`sessionStateFile` / `sessionTtlDays: 7`），恢复的会话保持选择，过期条目自动清理。
- 新 HTTP 路由 `GET/POST /api/memory/session`（GET 读状态、POST 切换；缺 sessionId 时回退到活跃会话）；`ActivityTracker.activeId()`；新模块 `lib/session-gate.js`（纯 Node，可单测）。
- **chip 形态（当日调整）**：输入框左侧 chip 从「点击盲切」改为**下拉菜单**——「本会话 开/关」与「此工作区默认 开/关」两组单选，Host 拒绝/读不到状态时在菜单里显示原因；图标由 🧠 emoji 换成与设置侧栏同源的 14px brain-circuit SVG。
- 边界（文档已写清）：`memory` 技能仍全局注册，宿主无法按会话停技能；关闭后 agent 上下文里没有记忆协议。

### Tests

- `session-gate` 11 条（默认 / 会话 override / 工作区默认 / 优先级 / TTL / 持久化 / 路径边界 / 损坏文件 / toggle）；`session-control` 6 条集成（命令面、路由、boot 门控、活跃会话回退）；`session-ui` 4 条客户端渲染（chip 两态、英文文案、面板加载态、路由常量）；更新 `plugin-metadata`（commands 可选注入 + 新配置字段）与 `client-i18n`（chip slot 声明）。
- 全量 **283/283**（0.13.3 基线 262 + 21）；`npm test` self-test PASS。

## [0.13.3] - 2026-11-02

### Fixed（boot 预算单位：字节 vs 字符）

- **中文 / 日文 / 韩文记忆库的 boot 文件被系统性低估预算**：`allocateBootBudget()` 用 `statSync().size`（UTF-8 字节）判断文件大小，`readCapped()` 却按字符 `slice()` 截断。中文 1 字 = 3 字节，于是每个 CJK 文件都被判成「超过均分额度」，cap 被抬到 `total/3`，pool 提前耗尽、短文件退回的余量永远不回流，真正长的文件被无谓截断。实测（12000 预算、`字` 每字 3 字节）：6000 字符的 SOUL 被截到 4000，而此时预算还有 2000 字符空闲。
- 修复：`sizeOf()` 改为读取内容取 `.length`（字符），与 `readCapped` 及全仓其它口径（insights / checkup / doctor 均按字符）统一；同一 `allocateBootBudget()` 调用内缓存尺寸，读盘次数不增加量级。
- 影响面：英文库 1 字节 ≈ 1 字符，行为不变；CJK 库恢复按字符分配，短文件退回的余量可以回流给真正长的文件。
- **不变的部分**：`readCapped` 的截断提示、`renderBootBlock` 的总量兜底、`readTailCapped`（log）本来就是字符口径，未改动。

### Tests

- `boot-budget` 新增 2 条 CJK 用例：`字` × 6000/1000/3000（长文件拿到回流、不截断）；用户报告形状 `字` × 2141/3979/2744（短文件不再虚高吃 pool）。
- 全量 **262/262 通过**（0.13.2 基线 260 + 2）；`node scripts/memory.mjs --self-test` PASS。

## [0.13.2] - 2026-10-30

### Fixed（reviewer 复核尾巴 + 结构修正）

- **「立即回顾」no-session / error 使用独立文案**：`no-session` → 新增「没有活跃会话可回顾」（`growthNowNoSession`）；`error` / `agent-gone` / `disposed` → 新增「回顾失败」（`growthNowError`，**不带悬空冒号**）；网络错误仍拼接 `growthNowFailed`（保留冒号并附具体错误）。
- **焦点环 marker 上移到面板外层 + 恢复三卡独立错误隔离**：`data-dsh-memory-panel` 从表单根 div 移到 `MemorySection` 外层（包住表单 + 健康卡 + 图谱卡），`:focus-visible` 规则真正覆盖整块面板；同时修正 reviewer 指出的 `SectionBoundary` 嵌套——表单 / 健康卡 / 图谱卡仍是三个独立边界，一张卡出错不会带崩整块面板。
- **结果提示 5 秒自动清除**（补齐 busy / no-session / error 三条新分支同样遵循）。
- **手动回顾后的节律与投递目标**：手动回顾成功会把自动追忆节律前移（不会紧接着再发一条）；多 root 会话时按 `tracker.isActive` 优先投递当前活跃会话。
- **类型声明**：`types/index.d.ts` 补 `CONTROL_ROUTE_PATH` / `GRAPH_ROUTE_PATH` 常量。
- **README**：两语言嵌入真实设置面板截图 `assets/settings-panel.png`（含「立即回顾」按钮；`assets/` 不在 `files` 字段，不影响 npm 包体）。

### Notes

- **手动「立即回顾」有意绕过每会话追忆上限**（用户显式操作）；但插件启用、agent idle、成长回顾开启、有内容、发言权仲裁仍然全部生效。

### Tests

- `client-i18n` 新增 2 条：no-session / error 独立文案与去冒号、面板 marker 覆盖范围。
- 全量单测 **260/260 通过**（0.13.1 基线 258，新增 2 条）；`node scripts/memory.mjs --self-test` PASS。

## [0.13.1] - 2026-10-30

### Fixed（面板可用性四连）

- **追忆间隔两个输入框缺可访问名**：`recallIntervalMinMinutes` / `recallIntervalMaxMinutes` 的 NumberInput 之前只有视觉标签；现在用新增的 `recallIntervalMin` / `recallIntervalMax` 文案作为 `aria-label`（中英），屏幕阅读器能读出「最短间隔 / 最长间隔」。
- **语气强度下拉缺可访问名**：`toneIntensity` 的 SelectInput 补 `aria-label`（复用「语气强度」文案）。
- **`:focus-visible` 焦点环实际从未生效**：原规则带了不存在的 `section` 祖先前缀，而设置面板并不在 `section` 元素内 → 规则永远不命中。改为在面板根 `div` 上打 `data-dsh-memory-panel` 标记，选择器直接命中该 marker（含根自身），键盘焦点环在表单与按钮上真正可见。
- **「立即回顾」结果提示错乱**：`busy` / `disabled` / `error` 之前全落到「没有新内容」；重写 reason 映射——`busy` → 新增「会话正忙，稍后再试」（`growthNowBusy`，中英）、`disabled` / `growth-disabled` → 「成长回顾已关闭」、`error` / `agent-gone` / `disposed` → 「回顾失败」、`no-content` 才显示「没有新内容」；并让提示 **5 秒后自动消失**。

### Notes

- **手动「立即回顾」有意不受每会话追忆上限约束**：它是用户显式操作，不计入自动追忆的 `recallMaxPerSession`；但插件启用、agent idle、成长回顾开启、有内容、发言权仲裁仍然全部生效。
- 另：手动回顾成功后会把自动追忆节律前移（不会紧接着又发一条）；多 root 会话时优先投递到当前活跃会话；`types/index.d.ts` 补 `CONTROL_ROUTE_PATH` / `GRAPH_ROUTE_PATH` 常量声明。

### Tests

- `client-i18n` / `growth-now` 补 aria、reason 映射、5 秒自动清除、节律前移与多 root 选择用例。
- 全量单测 **258/258 通过**（0.13.0 基线 255，新增 3 条）；`node scripts/memory.mjs --self-test` PASS。

## [0.13.0] - 2026-10-30

### Added（兼容声明 + 立即回顾 + 可访问性 + 工程化）

- **`engines.dsh` 兼容声明**：`package.json` 声明 `engines.dsh: "^0.2.1-rc.5"`——宿主引擎闸门用 semver（`includePrerelease: true`）校验，注意 `^0.2.1` / `>=0.2.0` 匹配不上 prerelease，必须写 `^0.2.1-rc.5`；旧宿主会被闸门拦住，而不是让插件半残运行。运行期缺失投影仍优雅降级（不发回顾/不抢发言权，绝不崩）。
- **「立即回顾」按钮 + 控制路由**：新增 `POST /api/memory/control`，action `growth-now` → 立即触发一次成长回顾。语义：尊重发言权仲裁；本周没有新内容就不发；**不受 `recallEnabled` 关闭影响**（显式手动操作），但要求插件启用、agent idle、成长回顾本身开启。响应 `{ ok, delivered, reason }`（`no-content` / `deferred` / `disabled` / `busy` / `growth-disabled` / `no-session` 等）；非 POST → 405，未知 action / 坏 JSON → 400。面板按钮带「回顾中 / 已发送 / 另一插件正在说话 / 没有新内容 / 已关闭 / 失败」六态反馈。
- **面板可访问性**：按钮与表单补 `aria-label`，状态用 `role="status"`、错误用 `role="alert"`，键盘焦点加 `:focus-visible` 焦点环。
- **工程化**：`.github/workflows/ci.yml`（跑 `node --test` + `--self-test`）、Issue / PR 模板、`CONTRIBUTING.md`、`SECURITY.md`、`docs/PROACTIVE-PROTOCOL.md`（跨插件共享发言协议 v1 的公开说明；`docs/**` 在 `files` 内，因此该文档随 npm 包发布）。

### Changed

- 面板控制逻辑把 `recallEnabled` 与「手动立即回顾」解耦：关闭自动追忆不再等于禁用用户显式发起的回顾。

### Tests

- 新增 `test/control-route.test.mjs`、`test/growth-now.test.mjs`；`client-i18n` 补按钮文案与 a11y 契约。
- 全量单测 **255/255 通过**（0.12.0 基线 242，新增 13 条）；`node scripts/memory.mjs --self-test` PASS。

## [0.12.0] - 2026-10-30

### Added（A 仲裁 + B 语气漂移 + C 表达层 + D 每周成长回顾）

- **A 发言权仲裁（与 heartbeat 插件共享协议）**：新增 `lib/proactive-lock.js`。所有主动消息（recall / digest / growth 三个通道）投递前先 claim 共享文件 `${DSH_HOME:-~/.dsh}/proactive-cooldown.json`（`{ version: 1, speaker: 'memory' | 'heartbeat', at: <epoch ms> }`，tmp+rename 原子写）：若窗口内已有其他 speaker 的 claim，本条让位（日志 `... deferred for agent ... (... holds the lock)`）并**不消耗节奏**——下次触发自动重试；`proactiveCooldownSeconds`（默认 **180**，`0` = 关闭）。双方零 import，各自独立实现同一协议，任一方可单独装/卸。
- **B 语气漂移（`lib/tone.js`）**：boot 块在 SOUL 之后注入一小段 `## 语气（按语境微调）`（英文 `## Tone (adapt to context)`），共 ≤12 行：赶工/紧急修复短句先结论、深夜（23:00–06:00）更短更温和、报错/坏消息先给事实与修复动作、里程碑/完成可轻松一句、闲聊回默认小蓝口吻。`toneGuideEnabled`（默认 `true`）、`toneIntensity`（`low` / `medium` / `off`，默认 `low`）；该段**计入 boot 预算**（先扣掉 tone 段的字符成本，再给文件分预算），不白嫖上下文。
- **C 表达层（只表达不假装）**：同一段语气规则内置表达边界——只描述**观察到的处境与关心**，不宣称内心情绪（禁「我很… / 我感到…」）；仅允许三类场合：风险/坏消息、里程碑/完成、超过 3 天没联系后的第一次开口。原文例：「看你连着加班，有点担心你硬扛」。
- **D 每周成长回顾（`lib/growth.js`）**：`growthRecapEnabled`（默认 `true`）、`growthRecapIntervalDays`（默认 `7`）；走 **recall 通道**（同一节律、同一每会话上限、同一仲裁锁），首人称「这周我记住了什么」；`<store>/.growth-recap.json` 记录上次投递，重启不会重复同一周的回顾；内容只从 `log.md` 标题与页面 mtime 派生——**不新增记账、不编造成长**。

### Tests

- 新增 `test/tone.test.mjs`、`test/growth.test.mjs`、`test/proactive-lock.test.mjs`；`recall-nudge` / `digest-guard` / `plugin-metadata` 等补仲裁、语气、回顾用例。
- 全量单测 **242/242 通过**（0.11.0 基线 198，新增 44 条）；`node scripts/memory.mjs --self-test` PASS。

## [0.11.0] - 2026-10-30

### Added（设置面板与侧栏 label 跟随语言：中英双语）

- **面板接 DSH 官方语言层**：客户端半 `exports.inject = ['slots', 'locale']`，`apply()` 里 `ctx.locale.register('memory', { zh, en })`，`settings.section` 注册项声明 `locale: 'memory'` → renderer 会注入 `t(key)` 座位，在「设置 → 通用设置 → 语言」切换时整块面板（表单 / 健康看板 / 图谱卡片）自动重渲染；不读 `navigator.language`、无需重启。共 **86 个翻译 key**，中英一一对齐（测试强制校验，且源码里不允许出现字典外的中文字面量）。
- **侧栏 label 跟随语言**：中文「记忆」/ 英文 "Memory"，由纯函数 `sectionLabel(language)` 解析（`lib/settings-nav-icon.js` 与客户端内联副本各一份，测试校验两处一致）；`claimNavIcon` 的认领键用同一个函数，语言切换后 MutationObserver 重新认领正确行，不会盖掉别人的图标。
- **健康看板可全英文**：`lib/insights.js` 对 `health.checks[]` 追加 **additive 的结构化 `data`**（`index → {routes, missing}` / `orphans → {count, sample}` / `frontmatter → {missingSalience, missingType}` / `freshness → {atRisk}`），并新增 `typeCounts[]` 作为 `byType` 的语言中立别名（同样带 `type`/`label`/`count`）。客户端用 `t()` + `data` 重建 label/detail，英文界面不再残留中文体检结论；**旧字段 `label`/`detail` 原样保留**，CLI（`checkup`/`status`）与旧前端不受影响，缺 `data` 的旧 payload 回退中文。
- **图谱与文字细节**：节点 tooltip 的「N 条关系」、类型图例/tooltip、统计行、孤立页提示、图例说明、`aria-label` 全部走语言包；`type` 按已知 8 类 + `unknown` 翻译，未知类型回退原值。图标规格不变（16×16 / stroke 1.3 / 纯黑 alpha）。

### Tests

- 新增 `test/client-i18n.test.mjs`（15 条，`node:vm` 假 DOM/MutationObserver/React 加载 `lib/client.js`）：inject 含 `locale`、`slot.locale = 'memory'`、字典中英 key 完全对齐、无死 key、源码无字典外中文字面量、不读 `navigator.language`、中英 label 与图标认领、语言切换后 MutationObserver 重新认领、teardown 摘干净、`t` 座位缺失回退中文不崩、注入的 `t` 优先、整块表单/健康看板/图谱英文渲染**零中文残留**（用带中文 label/detail 的假 payload 证明看板 label/detail 来自英文语言包）、旧 payload 向后兼容。
- `test/settings-nav-icon.test.mjs` 改为动态 label：`sectionLabel('zh') === '记忆'` / `sectionLabel('en') === 'Memory'`、未知或缺失语言回退中文、两种语言互不认领对方的行。
- `test/insights.test.mjs` / `test/insights-route.test.mjs` 补新字段断言（`checks[].data`、`typeCounts` 与 `byType` 一致、中文 `label`/`detail` 原样保留），不削弱既有断言；`test/graph-card.test.mjs` 的 React stub 补 `createContext`/`useContext`。
- 全量 **198/198 通过**（0.10.1 基线 181，新增 17 条）；`node scripts/memory.mjs --self-test` PASS；`npm pack --dry-run` 正常（文件清单不变）。

## [0.10.1] - 2026-10-30

### Changed（文档）

- **中英 README 各加一句口号**：英文 `> Together, let's bring the complete *Blue Big Fat Fish* (蓝色大肥鱼) to life — sooner rather than later.`；中文 `> 让我们一起早日实现完整的「蓝色大肥鱼」。` 纯文档改动，不改任何行为或配置。

### Tests

- `node --test` 全量通过、`npm test`（memory self-test）通过——文档改动不影响测试。

## [0.10.0] - 2026-10-16

### Added

- **`dsh-memory doctor` — 环境体检，一条命令定位"感觉哪里不对"**。检查的是**实际会坏的那些东西**，每条结论后面直接跟修复命令：
  | 检查项 | 说明 |
  |---|---|
  | 目录可写 | 用**真实写入探针**判断（不看 mode 位——ACL 下会骗人） |
  | 脚手架 | `SOUL.md` / `MEMORY.md` / `index.md` / `log.md` / `BOOTSTRAP.md` 是否齐全 |
  | 页面 / 孤儿页 | 存在但没进 `index.md` 的页面，附 `index --write` |
  | index 死链 | `index.md` 指向但不存在的页（**硬失败**） |
  | git 状态 | 是否仓库 / 未提交数 / **领先远端多少提交未 push** |
  | boot 预算 | `SOUL+MEMORY+index` 实际字符数 vs 默认 12000（标注"实际以插件配置为准"） |
  | 陈旧度 | 复用 `accessSummary`，与 `status` 同源 |

  **退出码**：有硬失败 → 1（可当 CI 闸门）；只有提醒 → 0。
  - **实测立刻见效**：在真实记忆库上首跑就报出「**领先远端 57 个提交**」——正是下面那条建议所指的问题；同时报出 boot 预算已用到 **10729/12000（89%）**。

- **README 增加「快速上手 / Quickstart」**（中英双语），放在 Features 之前：三步（装 → 重启说句话看铸魂 → `doctor` 或设置页确认），不必先啃完 20 条特性。两个 README 的 CLI 章节也补上了 `doctor`。

### Tests

- `test/cli.test.mjs` 新增 4 条（先 RED 后实现）：报告脚手架/页面数/git 状态；缺文件时报 `✗` 且不崩；有孤儿页时指向修复命令；`doctor` 出现在 help 里。
- 全量 **181/181 通过**（0.9.4 时 177）；`npm test` self-test 通过。
- 过程中一条测试写错并已修正：`execFileSync` 在非零退出码时抛异常，断言要从 `error.stdout` 取输出——**是测试写法问题，不是 doctor 的缺陷**。

## [0.9.4] - 2026-10-15

### Added（中英双语 README）

- **`README.md` 改为英文**，**新增 `README.zh.md` 中文版**，两边标题下互挂语言切换（`**English** ｜ [中文](README.zh.md)` / `**中文** ｜ [English](README.md)`）。
  - 取舍说明：npm 与 GitHub 默认渲染 `README.md`，而 npm 是国际渠道，所以**英文放主位**；中文完整版放 `README.zh.md`，内容与结构逐节对齐（Features / Architecture / Installation / Configuration / First run / Operations / CLI / Migration / FAQ / Development / Roadmap / License），不是摘要。
  - `package.json` 的 `files` 白名单加入 `README.zh.md`，因此 **npm 包内同时带中英两份**（打包预演：`README.md` 24.7 kB + `README.zh.md` 22.4 kB，共 30 files）。
  - 原有的 "English TL;DR" 段落被完整英文版取代。

### Tests

- 全量 **177/177 通过**；`npm test`（self-test: init / pack / unpack）通过。本次为纯文档改动，无代码变更。

## [0.9.3] - 2026-10-08

### Fixed（主动追忆「显示已完成但没有任何内容」）

- **症状**：GUI 收到追忆请求后直接显示「已完成」，**没有任何追忆文字**。
- **根因**：**不是注入出问题**——会话事件里 `user/message` 完整（正文与 `source: plugin:memory` 都在）。问题在模型侧：assistant 消息**只带 `reasoning`，既无 `text` 也无 `tool_call`**，turn 于是空着结束。
  - 会话记录实测：turn 49 / 54 / 55 / 56 四个追忆轮**全部无文本**，而有实际任务的轮（50–53、57）全部正常。
  - **元凶是旧提示词里的「换着说，别重复最近提过的」**：为了不重复，模型先去**枚举整个会话已经提过哪些话题**（列表随会话变长），把推理预算烧光后，**连正文都没剩下**。turn 54 的 reasoning 里能看到模型**已经把追忆的草稿写完了**，但那段字留在了思考里。
- **修复**（改提示词，不动机制）：
  - **删掉**「换着说，别重复最近提过的」——**不再要求自查重复**；
  - **新增**一条硬约束：「想到哪件就直接开口说，**不要先在思考里打草稿、不要排练措辞，也不要列举「已经提过哪些」来自查**」；
  - 引子标题由「挑一件自然提起即可」改为「**挑一条顺眼的就行，不用核对是否提过**」——去掉第二次权衡。
  - 引子仍取 3 条（素材丰富度不牺牲，负担已由文案消除）。

### Tests

- `test/recall-nudge.test.mjs` 新增 3 条 **prompt-shape** 断言（先 RED 后改实现）：
  1. 提示词**不得**出现 `/别重复/`、`/换着说/`（回归触发器）；
  2. 必须出现 `/不要先/` 且 `/草稿|排练/`（点名"先打草稿"这个失败模式）；
  3. 必须出现 `/不必核对|不用核对/`（引子不得被当成清单比较）。
- 全量 **177/177 通过**（0.9.2 时 174，增量正是这 3 条）。

### Notes

- ⚠️ **同类隐患仍在**：`turn 49` 是 `assistant/attempt` + `stream: []`（**模型直接返回空流**），与本条修复的"reasoning 吃掉预算"**不是同一个原因**。该现象只出现过一次，修复上线后需继续观察是否复现。

## [0.9.2] - 2026-10-08

### Fixed（Windows 路径分隔符）

- **Windows 上 `lint` 不再把每个页面都报成 orphan**（贡献者 [@lukiriun-bit](https://github.com/lukiriun-bit)，[PR #1](https://github.com/LittleBlackTong/dsh-plugin-memory/pull/1)）。`pages()` 原样返回 `path.relative()` 的结果，在 Windows 上是 `user\a.md`，而 `index.md` 的链接写的是 `/`——于是**每个已被索引的页面**都被判成 `orphan page not in index.md`，健康的库也会让 `lint` 退出 1。现在统一规范成 POSIX 分隔符。
  - **与既有约定对齐**：`lib/pages.js` 的 `listPagePaths()` 早就是 `relative(...).split(sep).join('/')`，文件头注释也写明 `store-relative paths using / separators`。这次是把 `scripts/memory.mjs` 这处**漏网的**补齐，写法与其逐字一致。
  - **影响面逐个核对过**（改分隔符最怕破坏调用方）：
    | 调用点 | 判定 |
    |---|---|
    | `cmdLint` | ✅ 正是修复目标（与 `index.md` 链接比较） |
    | `cmdQuery` | ✅ 比较对象 `matched` 来自 `lib/pages.js`，本来就是 `/` |
    | `cmdTouch` | ✅ 由「全被判 orphan」变正确 |
    | `cmdStatus` / `pack` | ✅ Node 的 fs 在 Windows 同样接受 `/` |

### Tests

- 新增 `test/lint-index-separators.test.mjs`（贡献者提供）：断言「被索引链接的页面不得被判 orphan」。
  - ⚠️ **该测试在 POSIX 上没有区分度**（`sep` 就是 `/`，改前改后都通过）。它能锁定行为，但**无法在 macOS/Linux CI 上证明 Windows 端的修复**——这一点在合并评审时已说明。
- 全量 **174/174 通过**（基线 173/173，增量正是上面这个测试）。
- `npm test`（self-test：`init` / `pack` / `unpack`）通过。

### Notes

- `scripts/memory.mjs` 的 `manifestFor()`（pack 用的文件清单）仍是原生 `relative()`，属**同类残留**；它同平台自洽，只有跨平台迁移（Windows pack → Linux unpack）才可能出问题，留待后续顺手统一。

## [0.9.1] - 2026-09-29

### Fixed（DSH 0.2.0 兼容）

- **声明支持 DSH 0.2.x 运行时**：`peerDependencies` 中 `@deepseek-ai/dsh-skill` 与 `@deepseek-ai/dsh-system-prompt` 的范围由 `^0.1.2-alpha.1` 扩为 **`^0.1.2-alpha.1 || ^0.2.0-rc.1`**。
  - **症状**：DSH 运行时升级到 `0.2.0-rc.1` 后，插件被兼容性闸门判定为 incompatible，启动时**整个 bundle 被静默跳过**（`skipping profile bundle "dsh-plugin-memory"`），记忆注入与全部 remember/recall 工作流一起失效——插件不是报错降级，而是**根本没加载**。
  - **原因**：DSH 的 `evaluatePluginCompatibility` **只按 `peerDependencies` 里的 `@deepseek-ai/dsh-*` 范围**与运行版本做 semver 匹配（`includePrerelease`），旧范围不含 `0.2.x`，于是被拒。
  - **说明**：本插件实际使用的 `ctx.skills.register()`（`{name, description, content, source, resourceBase}`）与 `ctx.systemPrompt.context()` 在 0.2.0 中**签名未变**，属声明过时而非接口破裂；沿用旧范围可继续兼容 `0.1.x` 运行时。

## [0.9.0] - 2026-09-28

### Added

- **设置侧栏专属标记（大脑 + 节点）**：官方 `settings.section` 槽**只投影 `id` / `order` / `label`**，没有 icon 字段可传；设置 shell 的 `navIcon(id)` 只认一小撮白名单 id（account / models / agent-presets / plugins / archived-sessions），其余一律回落到它自己的齿轮——所以本插件（以及所有第三方区块）此前都挂着齿轮。现在挂载后**按 label 认出自己那一行**，给它打标记、藏掉齿轮，再用 `mask-image` 画专属标记；`MutationObserver` 跟随语言切换与重挂载重新认领，`ctx.effect` 负责摘干净。**只碰我们自己那一行**，不触摸任何 shell 结构。纯判定逻辑在 `lib/settings-nav-icon.js`（含单测），客户端半按项目既有约定内联一份等价实现（同 `graph-drag`）。⚠️ **官方哪天给 `settings.section` 长出 `icon` 字段，这段即可删除**——dsh-market、dsh-better-sidebar、dsh-skill-mcp-panel 用的是同一招。
  - **图形不是手搓的**：轮廓取自 **Lucide 的 `brain`（MIT）左半球**，程序化等比缩放到这张 16×16 网格。实测教训：手绘贝塞尔试了四版，脑回起伏在 16px 下全糊成一个 C 或一朵云；换成专业几何才读得出脑叶。
- **设置区块底部新增「反馈 / 提 issue」入口**：按钮样式（带边框与底色、`padding: 8px 16px`），指向本仓库的 issue 新建页，`target="_blank"` + `rel="noopener noreferrer"`（DSH Desktop 会把外部 HTTPS 交给系统浏览器打开，不携带内嵌会话或 token）。

### Changed

- **侧栏区块名 `记忆 Memory` → `Memory`**（只保留英文）。注意这个字符串**同时是图标认领的匹配键**——显示文案与匹配键必须是同一个，否则语言切换后行与标记会对不上。

### Tests

- 新增 `test/settings-nav-icon.test.mjs`（**9 项**）：label 精确匹配（trim 后全等，非子串）、空 label 谁都不认领、CSS 生成（藏齿轮 + mask + currentColor 跟随主题）、标记 SVG 规格（`viewBox 0 0 16 16` / `stroke-width 1.3` / round cap+join / 纯黑因 mask 只读 alpha）、图形元素计数（1 闭合轮廓 + 3 引出线 + 5 节点）。
- 全量 **173/173 通过**。

## [0.8.1] - 2026-09-28

### Fixed（DSH session format v4 兼容）

- **修复注入消息被 v4 拒绝导致的运行失败**：`recall-nudge` 与 `digest-guard` 生成的消息 source 从 `{ kind: 'plugin', plugin: 'memory' }` 改为 **`{ kind: 'plugin:memory' }`**。
  - **症状**：`SessionFormatError: format v4 message requires a producer-owned source kind`。它被 `dsh-agent-loop` 当作非 LLM 错误包成 `{ message, code: 'UNKNOWN' }`，界面上显示为 `... source kind UNKNOWN`——**`UNKNOWN` 是错误码，不是 kind 值**。
  - **原因**：session format **v4**（官方 DeepSeek Harness **0.1.7+**）的原生准入 `source()` 明确拒绝 `kind === "plugin"` 这一 v3 时代的 wrapper，要求 producer-owned kind；第三方插件的形态是 `plugin:<name>`（`producerKind()` 的兜底分支）。
  - **兼容性门槛（重要）**：v4 校验与 v3 的 `SOURCE_KINDS` 白名单**互斥**——v3 白名单里只有 `plugin`，没有 `plugin:memory`，所以**无法同时兼容两版**。**本版起要求 DSH session format v4（官方 0.1.7+）**；旧版 DSH 请停留在 0.8.0。
  - **历史 session 不受影响**：v3→v4 迁移的 `rewritePluginSource()` 会自动把旧 wrapper 转换成新格式，只有**新注入**的消息需要改。

### Tests

- `test/recall-nudge.test.mjs` / `test/digest-guard.test.mjs` 的 source 断言改为 `deepEqual(source, { kind: 'plugin:memory' })`——顺带卡住「不得再带 `plugin` 字段」。
- 先写测试并确认其失败（`actual: {kind:'plugin',plugin:'memory'}` vs `expected: {kind:'plugin:memory'}`）后才改实现。
- 单测 **32/32 通过**。全量 151 项中 3 项失败（`insights-route` / `page-access` / `plugin-metadata`）为既有的 `@deepseek-ai/schemastery` 依赖缺失，已用 `git stash` 基线对比确认**与本次改动无关**。

## [0.8.0] - 2026-09-24

### Added（checkup 报告 + 注入瘦身 + 日志修复）

- **`dsh-memory checkup [--boot=N]`**（新增 `lib/checkup.js`）：把 lint / status / insights / graph 四个读者合成一份报告——体量、新鲜度条形图、连接度、四项一致性检查，末尾是**按优先级排序的行动清单**。设计动机：四个数字是诊断，"最该做的三件事"才是产品。有活干时退出码非 0。`lonely` 的判据是"除 index 行外没有任何关系"（索引是目录，不算关系）。
- **补链建议分级 strong/weak**：默认只报告有内容信号的建议（共享主题 tag / 标题词），"仅同类型或同桶标签"降级为 weak，需显式请求才返回——否则每个 skill 页都会"应该"连到每个 skill 页。
- **boot 注入瘦身 23%**（9240 → 7118 字符 ≈ 6160 → 4745 token）：`MEMORY.md` 3464 → 1415 字符（与按需加载的 `memory` 技能重叠的 9 个主题交给技能，本文件只留库自己的 schema）；动态条数 5 → 3；索引标签按语义截断而非数到第 N 个字符。
- **修复 `log.md` 读错端**：`renderBootBlock` 用 `readCapped` 取文件**头**，而 log 是 append-only —— 100 KB 的日志意味着每次会话注入的都是**最旧**的 5 条动态。新增 `readTailCapped()` 从尾部按字符读取。影响所有已发布版本。

### Added（互链机制 + 补链建议）

- **互链升级为默认动作**（`skills/memory.md` / `lib/scaffold.js` / `lib/digest-guard.js`）：remember 流程、MEMORY 模板工作流、digest 收尾指令三处都要求「给这次碰过的页面各补 1–3 条相关页链接」。动机是实测数据：一个真实记忆库 29 页里只有 1 条真互链，而图谱、跨页综合、探索全都建立在这层关系上——`index.md` 只是目录。
- **`dsh-memory query`**：结构化检索——先按 frontmatter 过滤（`--tag` / `--type` / `--salience` / `--hot` / `--stale`，可组合），再在结果集内匹配正文关键词。原来的 `search` 只能逐行 `includes`，而 agent 的真实需求通常是"所有带 #memory-plugin 的决策"，不是"含某个词的行"。数据层是新增的 `listPagesWithMeta()`（与看板共用"什么算一页"的口径）。
- **`dsh-memory graph [--suggest]`**（新增 `suggestLinks()` + 路由 `?suggest=1`）：报告关系构成与孤立页；`--suggest` 对「只有索引入口」的页面给出「该引用谁」，按共享主题 tag（3 分）、标题词重合（2 分）、共享桶标签（1 分）、同类型（1 分）打分并输出理由。规则刻意保守：**同类型 + 桶标签本身不足以构成建议**（否则每个 skill 页都"应该"连到每个 skill 页）；完全无标签的页面降级为弱建议但会说明理由。只报告、不写入。

## [0.7.0] - 2026-09-23

### Added（boot 预算按文件分配 + last_access 自动戳记 + 记忆健康看板）

- **boot 预算不再平摊**（`lib/boot.js`）：旧规则是 `总预算 / 文件数` 平均分给每个文件，于是 `index.md` 一长大，**它的尾部就先被截掉**——agent 连「有这一页」都看不到，更谈不上 drill 进去。现在按文件分配：显式配额（新增 `bootFileBudgets`）→ 其余文件均分且以实际大小封顶 → 余额补回「仍有内容未注入」的文件（`index.md` 优先，其余按体积降序，单个文件最多补到均分额度的两倍）。每个文件都小于均分额度时，结果与旧规则逐字节一致。`bootMaxChars` 默认值同时从 `6000` 提到 `12000`——6000 全量塞不下「人格 + schema + 目录」，默认值偏小正是它被截断的原因之一。
- **`last_access` 自动戳记**（新增 `lib/pages.js`）：`MEMORY.md` 的衰减规则依赖 `last_access`，但它一直是个没人写的字段——模板里有、规则里提到、代码里没有，所以每个页面都原地变老、衰减表形同虚设。现在会话收到第一条真实用户消息时，插件把 boot 块**实际注入到的页面**（boot 文件 + `index.md` 引用到的分类页）戳成当天：每会话一次、按天幂等、只改 `last_access` 一行、无 frontmatter 的页面不碰、`trackPageAccess: false` 可关。
- **CLI**：新增 `dsh-memory touch [pages...]`（不带参数 = 全部页面），`search` 新增 `--touch`；`status` 增加陈旧页统计（>90 天未访问 / 缺 `last_access`）与最老戳记。
- **`index.md` 定位为路由表**：脚手架模板、嵌入式 `memory` 技能与 `MEMORY.md` 模板同步写入「一行一页、摘要 ≤ 80 字、不写状态流水」的纪律——它会被完整注入，膨胀的代价是挤掉人格与其他记忆。
- **记忆健康看板**（新增 `lib/insights.js` + `lib/client.js` 看板卡片 + `GET /api/memory/insights`）：设置页「记忆 Memory」区块下方新增**只读**看板——记忆页 / index 路由 / 记忆字数、健康分（孤儿页、缺 frontmatter、陈旧页、失效链接加权）、访问新鲜度条形图（今天 / ≤7 / ≤30 / ≤90 / >90 天 / 从未戳记）、四项体检结论、陈旧页候选、最近 5 条动态。数据每次请求实时统计，**不缓存、不落盘、不写记忆库**；体检口径与 `dsh-memory lint` 同源，二者不会互相打脸；字数按**字符**而非字节计（中文按字节会虚高约 3 倍）。

- **index 声明式编译**（新增 `lib/index-page.js` + CLI `dsh-memory index [--check|--write|--sync-frontmatter]`）：索引纪律原来只在文档里，实测 85% 的行超标（中位 191 字符、最长 2000+）。现在索引行是**页面 `summary:` 的投影**——编译器绝不自己编话（曾实现"从首句推导摘要"，实测把铺垫当要点，已删除该路径）。重写只改行内容、保留分节与顺序、幂等；根元文件永不重写；无 `##` 的扁平索引也能解析。`lint` 增加超长行 / 未声明 summary 检查，与 `index --check` 分工不重复。
- **digest 提醒附带索引漂移**：会话空闲触发 digest 提醒时，插件顺带跑一次索引检查，把「N 行与页面不一致 / N 个新页未收录 / N 个链接失效」写进提醒正文，`dsh-memory index --write` 即可修复。只在真要提醒时才扫描，不增加空闲开销。

- **记忆图谱**（新增 `lib/graph.js` + `lib/graph-layout.js` + `GET /api/memory/graph` + 面板 SVG 卡片）：从 markdown 渲染的图是**星形**（index 连所有页，页间几乎不互链——实测 29 页只有 1 条页间链接），它说明"索引列了所有页"，不说明"哪些记忆属于一起"。本功能补上页面已经编码、却没人画出来的关系：显式页间链接（解析相对路径，如 `../skills/x.md`）、共享 tag（忽略 `project`/`skill` 这类通用容器 tag；同一 tag 的稠密组走锚点链而不是全连接）。布局在服务端算一次（`layoutGraph`，确定性、无随机、无依赖），客户端只画；`?types=1` 可追加同类型弱边。
- **图谱交互**（新增 `lib/graph-drag.js`）：可拖动节点——按住即 1:1 跟手（拖动期间暂停 CSS 过渡），直接邻居按距离轻微跟随，松手后带缓动滑回原布局；首次渲染从中心绽开；尊重 `prefers-reduced-motion`。拖动数学是**纯函数模块**（`applyDrag` / `releasePositions` / `clampToBox` / `neighbourLean`），因为浏览器半无法 import 本地模块，客户端内联一份 12 行等价实现，并由测试断言两者行为一致。**客户端半首次有了测试**：用 Node `vm` 加载 `client.js`（只注入 `react` stub），真跑 `GraphView` 的元素树，断言"每节点一组、每边一线、边端点跟随实时位置、空图渲染 null"。

- **图谱缩放与平移 + 自动刷新**（新增 `lib/graph-view.js`）：滚轮以光标为中心缩放（0.4×–2.5×，监听器非 passive，否则设置页会跟着滚）、拖空白处平移、`重置视图`；节点拖动在缩放后依然落在光标下（屏幕→图坐标转换走同一份数学）。图谱每 25 秒轮询一次，记忆变更在面板开着时自己出现（副标题显示更新时间），失败时保留上一张图。视图数学是纯函数模块（`zoomAt`/`panBy`/`toGraphPoint`/`isZoomed`），客户端内联等价实现并由测试断言一致——**该测试当场抓到两份实现的分歧**：客户端写死 `w/4`、模块写 `w×0.4`，最紧视口差 84px。

### Fixed

- **图谱把 `index.md` 画成了孤岛**：链接遍历只处理"记忆页"，整段跳过了元文件——而 `index.md` 恰恰是全库最大的边集（33 条链接到每一页）。结果是在图上 index 度数为 0，看起来跟谁都没关系（阿周实机截图发现）。现在每个节点都参与链接解析，且索引路由是**独立的边类型**（`index`，灰色虚线、权重更低），所以它既是背景总线、又不会把页面之间的真实关系淹没。修复后：index 度数 0 → **32**，孤立页 6 → **0**。

- **图谱悬停高亮从未生效**：悬停样式是 `g:not(.lit)`，但没有任何代码给 `<g>` 加过 `lit` 类 —— 悬停会变暗**所有**节点，包括被悬停那个。现在按邻居关系给组加类。
- **图谱拖动的指针捕获可能抛错**：`setPointerCapture` 在合成事件/边界情况下会抛，一旦抛出整个拖动就死掉。现在包了 try/catch —— 捕获只是优化，丢掉它拖动依然成立（坐标本身已被画布夹取）。
- **`clampToBox` 把无穷大当成 NaN**：`±Infinity` 是合法方向（应夹到边界），只有 `NaN` 才该回退。修正并补测试。
- **`lint` 在刚 `init` 的记忆库上误报**：脚手架 `log.md` 模板里的占位行 `## [YYYY-MM-DD] install | ...` 会被自己的 lint 规则判为「malformed entry」。占位行改为引用块（`> ## [...]`），lint 只认真正的 `## ` 行。

### Tests

- 87/87 全过（新增 `boot-budget` / `pages` / `page-access` / `cli` / `insights` / `insights-route` 六套：预算分配与截断行为、引用提取与戳记语义、插件端「首条用户消息 → 戳记」链路与 `trackPageAccess: false`、CLI 新建库自检与帮助文本、看板数据层（分布/新鲜度/体检/只读性）、看板路由（GET 200 / POST 405 / 跟随 memoryDir 热改））。

## [0.6.0] - 2026-09-09

### Added（两道礼貌闸门：提问后才注入 + 只注入激活会话）

- **`deferUntilUserSpeaks`**（默认开）：会话收到第一条真实用户消息（`source.kind === 'user'`）前，boot 块、主动追忆、digest 提醒一律不注入——杜绝「开了会话啥也没问就自动蹦提示词」。
- **`activeSessionOnly`**（默认开）：只对「最近收到用户消息的 live root agent」注入，后台 / 未展开会话不再被追忆或 digest 提醒打扰。
- 新增 `lib/activity-tracker.js`：per-agent 状态表（`hasUserSpoken` + 最近用户消息次序），三个注入点共用同一 `shouldInject` 谓词，口径一致。

### Fixed

- 主动追忆首拍立即开火：`nextRecallAt` 初始值为 0 → 第一次 idle 检查就触发。改为「首个满足条件的空闲时刻先 arm 间隔，再等一个随机间隔后才开口」。

### Tests

- 54/54 全过（新增 activity-tracker 套件：hasUserSpoken / isActive / shouldInject / 去重 / 注册表跳过死亡 agent；recall / digest 各补 defer + active 两个闸门用例，并更新首拍 arm 语义用例）。

## [0.5.2] - 2026-08-31

### Changed

- **适配 DSH 0.1.2-alpha.1**：`@deepseek-ai/dsh-skill` / `@deepseek-ai/dsh-system-prompt` 的 peerDependencies 从 `^0.1.0-rc.6` 放宽到 `^0.1.2-alpha.1`（`^0.1.0-rc.6` 无法匹配 prerelease 的新版宿主）。
- 移除 `dsh.client.inject` 里已废弃的 `@deepseek-ai/dsh-client-runtime`（新版宿主已合并进 `dsh-client-modules`，且本插件客户端半只依赖 `react` 平台种子模块）。

## [0.5.1] - 2026-08-24

### Changed

- 包内新增 `CHANGELOG.md` 并纳入 npm 发布文件（`files` 加 `CHANGELOG.md`），随发布携带版本说明。

## [0.5.0] - 2026-08-23

### Added（拟人化：主动追忆 recall-nudge）

- **主动追忆**：对话空下来时，agent 以第一人称主动提起一件**真实记得**的、关于你或你们之间的事——偏好、往事、未了的决定、最近的进展，像老友自然想起那样。纯对话、不写库、**绝不编造**，只从 `log.md` 最近条目取真实引子。
- **双触发**：`turn-stopping`（聊完一句立即检查）+ **30s 轮询定时器**（纯空闲也能到点开口）。
- **随机间隔**：每次追忆后在 `[最短, 最长]` 分钟内随机取下一个时间点，节奏不机械。
- **新增配置（全部进设置面板，热改即生效）**：

  | 配置项 | 默认 | 含义 |
  |---|---|---|
  | `recallEnabled` | `true` | 主动追忆总开关 |
  | `recallIntervalMinMinutes` | `30` | 随机间隔下限（分钟） |
  | `recallIntervalMaxMinutes` | `240` | 随机间隔上限（分钟） |
  | `recallMaxPerSession` | `3` | 每会话最多追忆次数 |

### Fixed

- 首版主动追忆只挂 `turn-stopping`，agent 纯空闲（用户静默等待）时永远不触发 → 补 **30s 轮询定时器**解决。

### Tests

- 44/44 全过（新增 recall-nudge 套件：触发/节律/上限/禁用/空素材/纯空闲轮询/随机间隔范围）。

## [0.4.0] - 2026-08-19

### Added

- **铸魂自动引导（soul-bootstrap）**：记忆库为空（`SOUL.md` 缺失、仍含占位符，或 `BOOTSTRAP.md` 状态非 complete）时，boot 块在头部前置**第一人称引导词**（六步清单），由 agent **主动发起**灵魂定义对话，而不是等用户喂消息；complete 后引导词自动消失、零开销；无 BOOTSTRAP 的旧库以 SOUL 是否已填为准。

## [0.3.0] - 2026-08-19

### Added（防懒双保险）

- **digest guard**：per-root-agent 监听 `agent/turn-stopping`，判断「agent 空闲 + `log.md`/`index.md` 超时未写 + 冷却 + 每会话限次」后，用 `agent.followup()` 注入 plugin 源提醒。写回记忆（mtime 刷新）即解除。
- **auto-commit**：轮询 `git status`，dirty 从首次发现起静默 `quiet` 秒后 `git add -A` + commit；启动时先 flush 存量脏数据；无 `.git` 跳过。

### Changed

- CLI `status` 新增报告最近一次 log write（digest 新鲜度）。
- 措辞强化四处：boot header、内嵌技能、scaffold `MEMORY` 模板、`.dsh/skills/memory/SKILL.md`，把 digest 定为**硬义务**。

### Fixed

- auto-commit 接线 bug：`rebuild()` 里 committer 创建条件写错（`memoryDir !== currentMemoryDir`，首次重建恒 false）→ 改为 `committer === undefined || memoryDir !== currentMemoryDir`；新增接线回归测试。

## [0.2.1] - 2026-08-18

### Changed

- **设置面板弃 settings namespace**：web settings wire 有硬编码白名单（`WEB_SETTINGS_NAMESPACES`），插件 namespace 一律 `settings-not-exposed` 拒绝读写 → 改为**自建配置通道**（JSON 配置文件 + `GET/POST /api/memory/config` 路由），写入即热应用。
- **可安装/可上架**：声明 `dsh.bundle` manifest + 仓库根 `cordis.patch.yml`（含 `dsh.bundle.patch`），可通过 `dsh plugin add` / dsh-market 安装；npm tarball 含 `cordis.patch.yml`（市场安装的硬前提）。
- README 安装方式改为以 `dsh plugin add` 为主，删掉「手动 insert」路径（防 manifest 与手写双轨）。

## [0.2.0] - 2026-08-18

### Added

- **设置面板「记忆 Memory」区块**：`enabled` / `memoryDir` / `autoInject` / `registerSkill` 开关与配置，热改即生效（boot 注入、技能注册随修改立即生效）。

## [0.1.1] - 2026-08-18

### Fixed

- 保留 Cordis 元数据挂在默认导出上（`Object.defineProperties(apply, { name, inject, Config })`），避免 loader 元数据丢失。

## [0.1.0] - 2026-08-18

### Added（插件本体）

- Karpathy *LLM Wiki* 式长期记忆：**boot 强制注入**（`systemPrompt.context`）+ **内嵌 memory 技能**（`skills.register`）+ **便携 CLI**（`init` / `search` / `lint` / `status` / `pack` / `unpack`）+ 脚手架模板。
- 记忆库结构：`SOUL.md` / `MEMORY.md` / `BOOTSTRAP.md` + 分类页目录（`identity/ user/ skills/ decisions/ projects/ concepts/`）+ `index.md` + `log.md`，纯 markdown + git，可迁移。
- 仓库链接（repository / bugs / homepage）指向真实 GitHub，README 徽章/安装/路线图完善。
