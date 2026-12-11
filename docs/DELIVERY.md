# Theme Background 交付与验收

## v2.0.7 Web 通用滚动优化

移除对话和群聊滚动区域的合成提示，由浏览器调度滚动。主题配色、卡片磨砂和水獭动画沿用原配置。

## v2.0.5 Web 选区样式性能

Web 主题选区色由页面继承，避免为整个消息树匹配通用选区选择器。PDF 等声明独立选区样式的宿主组件使用自己的样式。验收时对比同一长对话的主题开启、关闭和旧规则三组输入耗时，核对输入框和聊天正文的选区颜色。

## v2.0.4 Web 长对话输入性能

主题启用后，Web 只测量聊天滚动容器内的顶层消息行。已经测量的远处历史消息由 Chromium 跳过渲染，并使用实测高度占位。靠近视口或获得键盘焦点的消息恢复普通渲染，打印继续使用完整消息内容。

长对话实测判据：在相同对话、滚动位置和主题设置下对比连续打字，记录击键到下一帧和样式重算耗时。确认可见卡片仍有磨砂，水獭仍在运行。已展开并稳定的历史消息滚出后应保留高度，回滚时恢复渲染。卸载主题后确认行标记与高度变量清除。

## v2.0.3 修复 CodexHost 0.43.0 水獭误报

核对 Windows npm 安装的 CodexHost 0.43.0 产物。新版主按钮在发送和停止模式中都保留停止图标，旧版扩展因此在打开空闲对话时误报「正在执行」。Web 入口改用 `data-primary-mode` 并监听它的变化。独立停止按钮和旧版宿主仍可使用原有图标回退，宿主运行行继续提供计时。

Windows / Node 24 / Python 3。97 项测试、类型检查、隔离参考 Host Manifest Schema、构建、17 文件验包、打包和两项残留扫描通过。回归测试覆盖隐藏停止图标、同一主按钮切换发送与停止、独立停止按钮增删，以及宿主运行行。原生 WebView2 与 M01–M13 未在独立账户或 VM 实测。

核心文件字节数为 `LICENSE` 6038、`manifest.json` 3333、`page.mjs` 155429、`page.css` 35897、`desktop.js` 80401、`desktop.css` 83791、`web.mjs` 80743、`web.css` 113600。`release/theme-background-2.0.3.zip` 为 12,392,741 字节，SHA-256 为 `c364f4cdf7718488a5efd3a52514b748d39a69a66d53f44494db8818a5e7aa3e`。

目标为 CodexHost 0.26.0 上的 `theme-background@1.0.0`。完整功能、同步和资源协议见 [技术规格](TECHNICAL_SPEC.md)。构建与隔离启动见 [开发文档](DEVELOPMENT.md)。

## 交付件

- `dist/` 和 `release/theme-background-1.0.0.zip` 的根目录均为十二个文件（八个核心文件 + `icon.png` 与三张 `preview-*.webp` 预览图）。`release/theme-background-1.0.0.zip.sha256` 校验正式 ZIP。
- 自动化门槛为 `pnpm install --frozen-lockfile`、`pnpm run typecheck`、`pnpm test`、`pnpm run manifest`、`pnpm run build`、`pnpm run verify`、`pnpm run package`。
- Manifest 门槛使用 `v0.26.0` 官方构建的 `hostExtensionManifestV2Schema`，包括四种宿主反例及项目对 `settingsSchema: []` 的拒绝。verify 输出十二项准确字节数、校验 PNG/WebP 文件头签名，并测试动态导入、裸 specifier、经典入口 ESM、超预算和缺 CSS。
- 原始 Blob、Chrome 运行时和 CSS 真实作用域通过下面的实测验证。结果要注明宿主、浏览器、操作系统、独立目录、归档摘要与具体覆盖。

## 残留扫描

以下两条 `rg` 均预期零命中，退出码为 1。最后执行 `git diff --check`。

```sh
rg -n -i 'cordis|@deepseek-ai|dsh-any-background|dsh-better-sidebar|__ModuleLoader__|host-compat|third-party|react-dom' src manifest.json package.json
MSYS2_ARG_CONV_EXCL='--path-separator=' rg --files --hidden --path-separator=/ -g '!.git' -g '!node_modules' -g '!dist' -g '!release' | rg '(^|/)(host-compat/|third-party[.]ts$|lib/(index|client)[.]js([.]map)?$|cordis([.]patch)?[.]yml$|tsdown[.]config[.]ts$)'
git diff --check
```

## 双端验收矩阵

Desktop 在独立 OS 测试账户或 VM 中启动。Web 使用新 Chrome 用户目录，同一 Host 另开标签页验证事件同步，第二配置测缺失素材。每项记录实际覆盖，未运行不能计为通过。

| 编号 | 操作和通过判据 |
| --- | --- |
| M01 安装 | localDir 和正式 ZIP 分别安装一次。Web 与 Desktop 打开同一管理页，宿主显示双端支持与外观类别，`backendState` 为 `none`。 |
| M02 UI | 遍历五 Tab、两种语言、窄屏和键盘路径。色轮、HEX/RGB/HSL、吸管和预设能应用。八个页面令牌在真实宿主对应。Shadow 和普通 DOM 的弹层归入根，关闭还原焦点。 |
| M03 同步 | A Desktop 同窗保存走 BC。B Web 管理页关闭后仍应用 Host 事件。C Desktop 可见 5 秒内对账。D 后台不轮询，回焦补读。用修订号核对写入次数。 |
| M04 媒体 | 用真实选择器和拖放上传 JPEG/PNG/WebP/GIF/AVIF、MP4/WebM、WOFF/WOFF2/TTF/OTF，检查空 MIME 和别名文件仍保存规范 MIME。TTC/OTC 三种入口均提示选择单字体。核对 Blob 与文件 SHA-256。第二配置应能提前关联档案缺件，关联同一 UUID 时 Host 修订号不变。 |
| M05 引擎 | 测 HTTPS、Mesh、4 个 Shader、6 个 Pattern。视频和 GIF 验证五种构图、zoom/pan 极值、模糊 0/60、暂停和低动效。GIF 用边缘换色样片检查动态边角与预期留白。快速交替图片与视频 Tab，空库保留原背景。定时切档、打开 Page、focus 和 5 秒对账都不推进 `reload`。 |
| M06 壁纸仲裁 | Web 设内置壁纸，扩展首帧就绪才遮住内置层。内置预览暂时恢复，预览结束继续。禁用、0 不透明度或解码失败时保留内置状态。 |
| M07 冲突 | 两个管理页同时改变同一与不同字段。冲突保留草稿并提供两种处理。模拟延迟、断线、旧读和晚回调。 |
| M08 设置 | 未设置时不落盘，v1 读入不写回，未来版本只读。持久化 v2 后重启恢复。复制旧档保留继承，新档验证完整快照和显式关闭。确认暂停定时保留草稿，拒绝错误池引用。连续下载及下载后关闭 Page，解析文件。剪贴板不可用时验证文本框复制和粘贴导入。 |
| M09 故障 | 验证错误 MIME、损坏编码、配额、数据库不可用、WebGL 初始化失败与 context lost。Shader → 同种子 Mesh → 渐变。恢复后可以重试。 |
| M10 热启停 | 关闭管理页后渲染继续。切源、热禁用再启用、卸载后监听、图层、字体、URL 和帧被回收，晚结果不会复活 UI。 |
| M11 槽冲突 | 用独立合法 Desktop fixture 声明 `appearance.theme`。按两种启用顺序验证单槽位、清理及 Web/Page 可用。 |
| M12 删除范围 | 禁用、升级及卸载不会远程删除浏览器内媒体。用二次确认清空本端媒体后只剩共享引用，所有消费者立即释放对应素材。 |
| M13 宿主映射 | 纯净 0.26.0 查看六预设在黑、白、黑白分区的实际像素。正文、次文、主按钮至少 4.5:1。核对气泡、Diff、代码顶栏、Plan、配额浮层、Tooltip、输入卡单背板、侧栏 fixed 按钮、Desktop 双 Shadow 和窗口操作。用 Rendered Fonts 检查中英文字形与等宽代码。测试宿主与 OS 相反、0 不透明度、系统降低透明度和强制配色。 |

可以在 Elements 查 `.tb-desktop-layer`、`.tb-web-layer`、`[data-cx-web-ext-mount="theme-background"]`。从实际绘制节点读取 `backgroundColor`、`backdropFilter`、`webkitTextStrokeWidth` 和 `fontFamily`。只读核对临时 Host 的 `settings.json`，分别观测关闭管理页、热禁用和卸载。切换语言时保留焦点，头像、窗口菜单和其他插件的交互维持正常。

## CodexHost v0.40.0 群聊适配、水獭空转计时修复与输入热路径优化（v2.0.2）

基线为 `9d962f8`（`v2.0.1`），在 2026-12-09 完成以下通用修复与性能优化，发布为 `v2.0.2`：

1. **CodexHost v0.40.0 群聊结构适配与水獭误计时修复**：适配 v0.40.0 `pageSplit > pageMain > pageBody > timelineFrame > [data-group-timeline-scroll]` 布局与 `composerToolbarRight` 内 `[data-group-composer-action]` 发送按钮，恢复群聊顶栏与底栏透明毛玻璃；群聊运行态改用 `[data-group-live-stack]` / `[data-group-live-member][data-group-live-phase]` 判定（`needs-you` 与空闲态不计时），旧宿主回退限定为时间线直接子级 `[role="status"]`，彻底消除共享记忆等常驻状态节点引发的水獭空转计时。
2. **对话框打字热路径与渲染优化**：跳过群聊输入区 `@` 提及弹层（`[role="listbox"]`）的冗余 `syncColumns` / `syncPet` 全页扫描，新增分屏/多对话下任意 `[data-composer-input]` / `[contenteditable="true"]` / `<textarea>` 的 O(1) 放行，为 DOM 变动触发的 `syncPet(false)` 跳过无意义的同步 `getComputedStyle` 重排；移除群聊快捷芯片、顶栏成员胶囊与系统标签等小元素的独立 GPU `backdrop-filter` 模糊层，并为群聊 `textarea` 补齐 `contain: style`。

自动检查环境为 Windows、Node 24.22.1、Python 3.12.7。`typecheck`、`test`（**97/97** 通过，补齐 v0.40.0 群聊层级、空闲 `role="status"` 不误触发、`data-group-live-phase` 切换与 `@` 弹层零扫描断言）、`manifest`（指定独立参考目录真实 Host Zod schema）、`build`、`verify`（精确 17 文件、WebP/PNG/WOFF2 魔数校验及 5 项反例拒绝）、`python scripts/pack.py`、双项残留扫描（均为 0 命中）及 `git diff --check` 全量通过；隔离无头 Chrome 连续打字压测已核验群聊 `querySelectorAll` 与 `getComputedStyle` 归零及普通对话 `UpdateLayoutTree` / `Paint` 回落；本机无独立 OS 测试账户或 VM，未在隔离账号环境执行原生 WebView2/Desktop 的完整 M01–M13 实测。

八个核心文件大小（B）：`manifest.json` 3333、`LICENSE` 6038、`page.mjs` 155429、`page.css` 35897、`desktop.js` 80401、`desktop.css` 83791、`web.mjs` 80551、`web.css` 113600；两张预览图、图标与内置壁纸大小（B）：`icon.png` 54599、`preview-main.webp` 50902、`preview-settings.webp` 58564、`assets/presets/default.webp` 30870；五份离线内置字体大小（B）：`wenkai.woff2` 2264628、`maple-regular.woff2` 2371300、`maple-medium.woff2` 2410268、`maple-italic.woff2` 2574952、`maple-bold.woff2` 2420924。dist/ZIP 均为 17 个文件；ZIP 为 `release/theme-background-2.0.2.zip`，**12,392,681 B**，SHA-256 为 `e742942cd911b14b1f5e89daf5d05bec356a6274d4a0602b9fd21a5ec3fdabd1`。生成物不提交。

## 单一内置主题「轻阴影毛玻璃」、五款离线内置字体、群聊全量适配与新会话卡位修正（v2.0.1）

基线为 `804a23c`（`v1.1.7`），在 2026-12-04 整合以下功能与体验升级，统一发布为 `v2.0.1`：

1. **新会话顶栏与英雄卡位修正**：收拢新会话 `[data-composer-top-bar]` 底缘间距消除与下方输入卡半透明接缝重叠，并将新会话 `[data-composer-seat]` 下移对齐至常规执行态输入框基线。
2. **群聊（Group Chat）全量主题适配**：覆盖 `[data-group-chat-page]`、`[data-return-to-group]` 与侧栏 `[data-group-room-id]`，补齐单次合成 GPU 底板、透明顶栏与底栏、毛玻璃用户气泡与输入卡、亮色强调色发送按钮高对比度，以及群聊页水獭挂件挂载、运行态监测、快捷栏净距与相对几何避让。
3. **单一内置参考主题「轻阴影毛玻璃」**：移除原有四套冗余内置方案及壁纸，仅保留一套「轻阴影毛玻璃」（`default`：`assets/presets/default.webp` 建筑轻影磨砂壁纸、青苔绿强调色 `#217f14`、浅色模式、五区通透 `35/25/75/50/90`、卡片磨砂 `5 px`、默认字体 `Maple Mono CN 中等`），旧内置 ID 与旧字体预设在配置归一化层保持向后兼容迁移；精简 `manifest.json`、中英文 README 简介，并重拍两张 `1280×800`「轻阴影毛玻璃」专属预览图（`preview-main.webp` 与 `preview-settings.webp`）。
4. **五款离线内置字体（SIL OFL 1.1）**：移除旧系统占位预设，内置 `LXGW WenKai Mono`（霞鹜文楷等宽）与 `Maple Mono CN`（常规/中等/斜体/粗体）五份实用中英子集 WOFF2 字体（`assets/fonts/*.woff2`，每份覆盖 GB2312 + 常用繁体与现代 UI/符号共 11,953 码位，保留全部排版特性），通过 CSP 安全的 `ArrayBuffer` + `FontFace` 双端离线加载，完整 SIL OFL 1.1 声明附于 `LICENSE`；`verify.mjs` 与 `pack.py` 同步升级校验精确 17 文件清单与 `wOF2` 文件头签名。

自动检查环境为 Windows、Node 24.22.1、pnpm 10.32.1（Corepack）、Python 3.12.7。`typecheck`、`test`（**97/97** 通过，新增群聊结构标记/运行态/清理断言、单一内置主题与 5 份 WOFF2 离线字体及向后兼容迁移断言）、`manifest`（指定独立参考目录真实 Host Zod schema）、`build`、`verify`（精确 17 文件、WebP/PNG/WOFF2 魔数校验及 5 项反例拒绝）、`python scripts/pack.py`、双项残留扫描（均为 0 命中）及 `git diff --check` 全量通过。隔离无头 Chrome 已验证群聊三场景、新会话接缝与新版两张 `1280×800` 预览图（均成功加载内置 `Maple Mono CN Medium` 字体、零控制台报错）；本机无独立 OS 测试账户或 VM，未在隔离账号环境执行原生 WebView2/Desktop 的完整 M01–M13 实测。

八个核心文件大小（B）：`manifest.json` 3333、`LICENSE` 6038、`page.mjs` 155429、`page.css` 36675、`desktop.js` 80356、`desktop.css` 83791、`web.mjs` 79169、`web.css` 113883；两张预览图与内置壁纸大小（B）：`preview-main.webp` 50902、`preview-settings.webp` 58564、`assets/presets/default.webp` 30870；五份离线内置字体大小（B）：`wenkai.woff2` 2264628、`maple-regular.woff2` 2371300、`maple-medium.woff2` 2410268、`maple-italic.woff2` 2574952、`maple-bold.woff2` 2420924。dist/ZIP 均为 17 个文件；ZIP 为 `release/theme-background-2.0.1.zip`，**12,392,387 B**，SHA-256 为 `10b12983cd987375965fee94ae0c4bd254c9b83f02a468b236a570ef1dd0927d`。生成物不提交。

## 聊天滚动渲染修复、零 `:has()` 与 60fps Canvas 水獭自适应执行卡片（v1.1.7）

基线为 `50703b4`（`v1.1.6`），在 2026-12-04 完成以下整合修复、交互升级与新版预览图重拍，统一发布为 `v1.1.7`：

1. **聊天滚动光栅化修复（Web / Tauri 壳）**：仅当扩展背景生效且无隐藏窗口属性（`html:not([data-codexhost-window-hidden])`）时，为 `[data-conversation-scroll]` 设置 `will-change: scroll-position`（背景禁用时移除，隐藏窗口时回退 `auto`），保留用户卡片与输入框毛玻璃设置，不为每个卡片额外分配合成层。按 npm CodexHost **0.33.0** 真实内嵌样式夹具（4892 节点长会话、卡片 `8 px` / 输入框 `3 px` 模糊、4K 虚拟视口 `3072×1728 × DPR 1.25` 预热后 6000 px 合成滚动）对照关闭该修复：Renderer `RasterTask` 由 **1172 降至 17**，光栅化耗时由 **48 ms 降至 2 ms**；测试门禁仅放行此一处 `scroll-position` 提示，其余 `will-change` 仍禁止。
2. **全量清除 Web / Desktop 剩余 `:has()` 与新增水獭独立开关**：清除 `web.css` 与 `desktop.css` 中残留的 `:has()` 选择器，改由 JS 结构标记（含 `data-tb-otter-host`、品牌按钮与配色覆盖标记等）维护；在设置页「界面」新增 `otterPet`（「显示输入框水獭挂件」，默认开启，纳入配置归一化、双端同步与中英文界面），可按需显隐挂件。
3. **60fps 轻量 Canvas 水獭、被动捕获输入预算与宿主计时精准同步**：将水獭与左侧活动图标由连续 SVG/CSS 关键帧迁移至轻量双画布（`68×58` / `26×26`），移除位移整数取整与身体左右硬跳，采用短定时器单次预约 `rAF` 跑满目标 60 fps（不在 144 Hz 屏幕空转），并通过 `change` 事件缓存 `prefers-reduced-motion`。针对 npm 0.33.0 中 Lexical 在编辑器根节点对 `input` 调用 `e.stopPropagation()` 的行为，将 `input`、`compositionstart`、`compositionend` 改为被动捕获监听（`{ capture: true, passive: true }`），普通输入后 160 ms 与 IME 组合期维持约 30 fps 输入优先帧预算且不在事件栈内同步重画。秒表优先镜像宿主运行状态节点的秒数（仅监听该小节点文本变化，一秒双向校正、不超前宿主，读不到时回退本地计时），滚动/隐藏/完成/卸载及时断开监听并清理定时器。
4. **新版单行执行卡片与「风筝式」整体随动纸飞机**：工作态加入敲爪、托腮思考与轻抬头看向用户的自然循环；单行执行卡片同步适配 Web 与 Desktop，包含左侧五根柔和动态活动竖线（结束切换绿色 3×3 像素矩阵勾）、状态上方虚线与纸飞机合一的 `46×12` 小容器（以左侧线头 `transform-origin: 2px 8px` 为支点，用单条 3.8s GPU 合成 `transform` 做整体风筝式起伏摆动，打字、滚动、窗口隐藏、任务结束与降低动效自动暂停）、`正在执行 / 已结束`（`Working / Finished`）10.5 px / 400 正常字重文案及 1 秒节拍等宽计时。
5. **纯相对几何气泡自适应避让（绝不挪动宿主「查看变更」胶囊）**：不设置固定设备像素阈值、不对 `.lulu-running-changes` / `ChangesDock` 施加任何外边距顶高；仅在气泡可见时通过 `ResizeObserver`（每帧合并）按默认左侧虚拟包围盒与上方障碍物做相对碰撞测算，无重合时保持原位并排，拖动右侧预览框或窄屏将要重合（间距 `< 10 px` 或左边界快裁切）时自动将气泡移至水獭头顶并按障碍高度动态抬升保持 `8 px` 净距，关闭预览或拖宽（`≥ 22 px` 滞回防闪烁）后自动还原回水獭左侧。
6. **三张 `1280×800` 正式预览图重拍**：基于 `v1.1.7` 终版构建在无头 Chrome 中重新渲染并替换 `assets/preview-dark.webp`、`assets/preview-settings.webp`（更新为 `v1.1.7`）与 `assets/preview-light.webp`（呈现新版单行执行卡片、五竖线 + 风筝纸飞机与完成绿勾庆祝）。

自动检查环境为 Windows、Node 24.22.1、pnpm 10.32.1（Corepack）、Python 3.12.7。`typecheck`、`test`（**96/96** 通过，覆盖 144 Hz 节拍、Lexical 被动捕获输入预算、IME 组合、宿主秒表双向同步、风筝整体动画门禁、相对碰撞与滞回还原、禁止顶高变更按钮回归断言、隐藏/降低动效与监听清理）、`manifest`（指定独立参考目录真实 Host Zod schema）、`build`、`verify`、`python scripts/pack.py`、双项残留扫描（均为 0 命中）、市场静态安全扫描（0 命中）及 `git diff --check` 全量通过。独立隔离浏览器夹具核验了 4K 滚动光栅化对照、浅/深色样式、360 px/240 px 窄屏、真实 `.lulu-running-changes` 拖开/关闭预览避让与还原、风筝三阶段联动位移与三张正式预览图；本机无独立 OS 测试账户或 VM，未在隔离账号环境执行原生 WebView2/Desktop 的完整 M01–M13 实测。

八个核心文件大小（B）：`manifest.json` 8377、`LICENSE` 1095、`page.mjs` 155233、`page.css` 36850、`desktop.js` 78764、`desktop.css` 83660、`web.mjs` 75269、`web.css` 109842；三张新版预览图大小（B）：`preview-dark.webp` 122722、`preview-settings.webp` 95486、`preview-light.webp` 88204。dist/ZIP 均为 16 个文件；ZIP 为 `release/theme-background-1.1.7.zip`，**1,386,899 B**，SHA-256 为 `b2affbd5badf436c6aabdf9b512a3a446e1e6e704c46b0fff563bca1be3a0c58`。生成物不提交。

## 滚动与打字性能深度优化 + 紧凑水獭计时气泡（v1.1.6）

基线为 `671c45d`（`v1.1.5`），依次合入并验证以下优化并升级至 `v1.1.6`：
1. **紧凑型水獭思考计时气泡**：移除水獭气泡中的 `"思考中" / "已完成"` 文案，仅保留左侧 `[3×3 像素点阵旋转/完成绿勾 + 等宽计时]` 紧凑胶囊并收紧偏移，避免与 CodexHost 输入框上方居中的 `ChangesDock`（「查看变更」）胶囊重叠。
2. **任务执行期滚动流畅度优化**：将 Desktop 与 Web 根级/壳层/列容器上的所有后代 `:has()` 选择器替换为轻量 JS 宿主标记，消除流式输出期间的 `RecalcStyle` 风暴；缓存高频宿主/会话流/运行态/输入区 DOM 引用，在 `MutationObserver` 中对流式消息子树走 O(1) 跳过，并拆分轻量 `syncPet()` / `syncColumns()` / `syncLayout()` 路径；为 Web 会话区与侧栏底板伪元素增加 `transform: translateZ(0)` 独立合成层；静态非动图壁纸的 `blur > 0` 改为单次 Canvas 离屏烘焙，消除滚动时逐帧 CSS `filter: blur()` 重算（动态壁纸保持 2048px / 60fps 无损渲染）；水獭执行态屏幕呼吸改用 `steps(2, end)` 并收窄 `will-change`，新增 `wheel` 触发 + `scroll` 续期的 180ms 静默防抖，手动滚动暂停 100ms 计时写入且不影响自动跟底。
3. **输入框打字流畅度优化**：缓存编辑器节点并在 `MutationObserver` 中 O(1) 跳过 Lexical/编辑器内部节点变更与 Web 编辑器 `data-phase` 切换，同时为 Desktop 活跃检测增加尾部 4 节点快路径；拆分水獭 `input` / `keydown` 监听、使用 `typingExtended` 复用来回计时器（避免每次击键重建定时器）并将点击探测限定为 `<button>`；将水獭打字态 6 组互质 SVG 子动画统一至 `280ms` 同频像素时钟（执行态统一至 `350ms`），为 `.tb-otter-stage` 补齐 `contain: layout style`，并为 Web `[data-composer-card]::before` 补齐 `translateZ(0)` 与 `[data-input-scroll]` `contain: style`。

自动检查环境为 Windows、Node 24.22.1、pnpm 10.32.1（Corepack）、Python 3.12.7。`typecheck`、`test`（**95/95** 通过）、`manifest`（指定独立参考目录真实 Host Zod schema）、`build`、`verify`、`python scripts/pack.py`、双项残留扫描（均为 0 命中）及 `git diff --check` 全量通过；无头 Chrome 模拟长会话流式滚动与连续打字基准测试均验证帧率显著提升且零报错。

八个核心文件大小（B）：`manifest.json` 7639、`LICENSE` 1095、`page.mjs` 154643、`page.css` 36850、`desktop.js` 68172、`desktop.css` 89985、`web.mjs` 63809、`web.css` 116549。dist/ZIP 均为 16 个文件；ZIP 为 `release/theme-background-1.1.6.zip`，**1,377,920 B**，SHA-256 为 `16379c16d43cf3fc0777ca71bb867f6dce6ac5cd42ad1f8fcda8be302626d43c`。生成物不提交。

## CodexHost 0.29.0 兼容修复 + 方案 B UI 重设计 + 性能瘦身与挂件升级（v1.1.5）

基线为 `86601b7`（`v1.1.4`），依次合入并验证以下改动并升级至 `v1.1.5`：
1. **0.29.0 P1/P2 兼容修复**：阻断 `system` 主题源下的 Tauri `window_set_theme` 回环；接入 `__codexhostWindowHidden` / `data-codexhost-window-hidden` / `codexhost:window-hidden-change` 隐藏窗口休眠门控；对齐 CH Web 离屏 `[data-chat-near-viewport]` `backdrop-filter` 裁剪；适配 0.29.0 CH Web/Desktop 插件中心与详情弹窗；处理侧栏底部空装饰渐变、徽标外环、AppFrame 接缝圆角、原生 `<select> option` 实色、拖选水獭穿透与 `composer-dock` 挂载类型。Web 新规则不依赖 CSS Modules 哈希类名，也未新增根级 `:has()`。
2. **方案 B UI/UX 改进**：内置方案侧边栏底板抬升至可读半透区间（`40%/45%/50%/45%`），`default` 主色由荧光绿换为柔樱粉 `#e594b8`，侧栏/顶栏未选中图标恢复中性色；管理页默认落点调整为 `profiles`，去除双左侧栏与冗余渐变徽标改为 48px 横向二级 Tab 栏 + 原生 `createElementNS` SVG 图标；拉开 `.tb-primary` 与选中态权重并修复暗色卡片阴影；移除预设卡缩略图 `backdrop-filter` 并实现全宽自定义方案空态；为「界面」「配色」与自定义方案弹窗补齐渐进式披露与 4px/8px 步进节奏。
3. **第二阶段性能瘦身与挂件升级**：零模糊非平铺静态壁纸直走原生 `<img>`（零额外渲染 `<canvas>` 与双倍纹理开销）；内置方案与新建草稿 `blurs.settings` 归零以消除宿主设置遮罩双全屏模糊；`.tb-web-layer` / `.tb-desktop-layer` 与 `.tb-otter-pet` 独立 GPU 合成层并移除水獭 SVG `drop-shadow` 与阴影 `blur` 滤镜；`baseColor()` 缓存与 `MutationObserver` 流式文本快路径；动态壁纸保留原生 `2048px` 上限不做额外降采样、升级为时间步长一致的 **60fps** 平滑渲染，并仅通过无损算法瘦身降低负载；水獭挂件新增 `working` / `celebrate` / `curious` 状态与左侧冒泡思考计时横幅，横幅核心微组件按 `minimal-product-ui` 核验源（`DavidHDev/react-bits@e12c22192ac7b4b452c5e2feb9b586d74765d696` `Micro/LatticeLoader` 与 `Micro/ThoughtLine`）零依赖原生移植，支持 3×3 像素轨道→像素对勾原位变形、`100deg` 扫光叠层文案、十分之一秒等宽计时（`<60s: 0.0s` / `<1h: 1m 23.4s` / `>=1h: 1h 02m`）、CH Web `[data-chat-running]` 与 Desktop 停止态检测、宿主时长向前对账及跨锚点/隐藏窗口保留计时。

4. **浅色壁纸实色深墨文字修正**：在浅色模式开启壁纸时（`backdrop` + `light`），将 `--tb-text` / `--tb-muted` 拉实为 100% 不透明深墨色（`#0b0e14` / `#1b212c`）并恢复系统默认字体平滑（`-webkit-font-smoothing: auto`），同时显式消除 CH Web 侧栏会话行 85% 半透明混合与双端输入框 `::placeholder` 半透明，零描边、零光晕、零额外底框。

自动检查环境为 Windows、Node 24.22.1、pnpm 10.32.1（Corepack）、Python 3.12.7。`typecheck`、`test`（**89/89** 通过）、`manifest`（指定独立参考目录真实 Host Zod schema）、`build`、`verify`、`python scripts/pack.py`、双项残留扫描（均为 0 命中）及 `git diff --check` 全量通过。

| 变更域 / 实测关联 | 自动断言及后续隔离实测判据 |
| --- | --- |
| P1-1 / M10、M13 | `system` 下强深/强浅不写主题源，body 覆盖生效；观察器有限轮次收敛，恢复原生和 dispose 清理，显式 light/dark 恢复宿主原值。原生实测须确认标题栏颜色、OS 明暗切换与无闪烁。 |
| P1-2 / M03、M05、M10 | 文档仍 visible 时分别测试窗口 flag/HTML 属性：Canvas/WebGL、原生/合成视频暂停，水獭标记和计时器暂停，5 秒轮询停止，30 秒轮换/昼夜检查跳过；显示后恢复，dispose/abort 无残留监听。原生实测须覆盖最小化、托盘、恢复及 Page 定时提示。 |
| P2-1 / M05、M13 | 代码、Diff、变更及展开思考块离屏规则的作用域、特异性与源顺序；无高优先级模糊开启规则抵消 Host 隐藏暂停。实测须滚动长会话观察 computed backdrop-filter，显示/隐藏时检查模糊与动画。 |
| P2-2 / M02、M06、M13 | 稳定主面板/插件/详情锚点、独立设置弹窗作用域、Desktop 卡片与输入底板；亮暗下 0/5/50/100% 卡片透明度的详情外壳对比度。实测须覆盖插件中心吸顶栏、Featured/列表、详情和设置，及壁纸关闭/预览、forced colors。 |
| P2-3 & UI B / M02、M13 | 列表装饰渐变、徽标外环、未激活图标中性态、AppFrame 接缝、原生 option 实色、拖选水獭穿透；管理页默认 `profiles` 横向顶栏、8 宿主令牌、零缩略图 blur、全宽空态与渐进披露。已通过无头 Chrome 隔离页核验暗/亮/430px Shadow DOM/3 步弹窗/4 套壁纸侧栏实图（0 报错、0 横向溢出）。 |
| 性能与挂件 / M05、M13 | 零模糊静态预设 0 渲染画布、动态壁纸保留 `2048px` 上限且时间步长 60fps、内置 `blurs.settings === 0`、图层与水獭 `translateZ(0)` 去滤镜；水獭执行态冒泡计时横幅采用 `LatticeLoader` + `ThoughtLine` 原生移植，单测覆盖 3×3 轨道/对勾点阵、十分之一秒与低动效 1s 步进、单调递增计时、跨锚点/隐藏窗口暂停恢复、完成庆祝与切换会话清理，已通过无头 Chrome 暗/亮执行态、亮色完成态与 390px 窄卡四场景验图；浅色壁纸实色深墨字修正已补单测并通过无头 Chrome 实图复核（零光晕、零描边）。原生实测须在独立桌面壳确认静态/动态帧率与真实任务起停同步。 |

八个核心文件大小（B）：`manifest.json` 7639、`LICENSE` 1095、`page.mjs` 154354、`page.css` 36850、`desktop.js` 65868、`desktop.css` 91441、`web.mjs` 61110、`web.css` 117358。dist/ZIP 均为 16 个文件；ZIP 为 `release/theme-background-1.1.5.zip`，**1,376,831 B**，SHA-256 为 `6371721639b01c8fa99421e13f9620c16f0a75fd22edccf22e380ecf3cc36602`。生成物不提交。

管理页 UI 与三张正式预览图（`assets/preview-dark.webp`、`assets/preview-settings.webp`、`assets/preview-light.webp`）均已通过隔离的无头 Chrome 实景渲染重拍并核验通过；按约定未启停用户本机 CodexHost / Desktop 进程，M01–M13 的完整宿主集成与 Tauri GPU/窗口实测仍需在隔离宿主环境中复核。

## 1.0.0 实测（2026-11-25，CodexHost 0.26.0 / 0.26.1）

Windows 上使用已安装的 CH Web 0.26.x、无头 Chrome 158.0.8127.38、独立 Host 数据、浏览器上下文、会话库和工作区。仅启用了 `theme-background`。Node 24.22.1、pnpm 10.32.1、Python 3.12.7 下通过 48 项测试（含极限强调色染底对比度校验）。独立构建的官方 v0.26.0 清单校验及两项残留扫描通过。最终 ZIP（含 `icon.png` 与 3 张 WebP 预览图）为 **261,604 B**，SHA-256 为 `0eca32b95a441d2ae751ce5acad250ece5918761630fdd239a9ee6b265907c63`。

- CH Web 从正式 ZIP 全新安装。管理页实际 ShadowRoot 在 1280 px、390 px 均测试了布局，五个页签可操作。六套预设叠黑、白、黑白分区的正文和次文取屏幕底色计算，主按钮按实际颜色令牌计算，均达到 4.5:1。内置壁纸让位测试驱动了宿主预览标记，强制配色在 Chromium 模拟。
- 真实浏览器解码验证空 MIME GIF、别名 AVIF 和 WebM。检查 GIF 原生模糊、暂停及减少动效、空视频库保留图片、视频按构图取色与焦点归还、CORS 允许和拒绝及网络故障的不同反馈、TTC 提示和 SimHei 实际字形。重新关联、轮换和并发草稿的相关判据有 Node 回归断言。
- 实测新快照保存、复制、五页签定时提示及暂停、连续两个下载解析和文本导入。热禁用后 Web 图层和标记回收。Chromium 使用 0.26.0 的设置壳 CSS 运行 Desktop 经典入口与双 Shadow 夹具，覆盖宿主与 OS 明暗相反、输入底板、主按钮、宽窄布局、描边与样式表回收。
- WebView2 和原生 Desktop 验收需要独立账户或 VM。仍需复核真实窗口控件、槽位竞争、WebView2 文件选择与关闭页后的下载、跨分区重关联修订号。完整 Web 会话的 Diff、Plan、右栏、容器滚动和配额浮层，以及 M01–M13 尚未覆盖的流程，按矩阵继续核验。

## 1.0.0 历史实测（CodexHost 0.25.1）

环境为 Windows、npm 全局安装的 CodexHost **0.25.1**、Chrome **158.0.8127.38**，独立 `CODEXHOST_DATA_DIR`、Chrome 用户目录和回环端口 `4413`。最终 ZIP 为 **90,122 B**，SHA-256 为 `bed13be1a31495ba09ec9891441015562150357214f436c8d95ff2c733bef6e4`。正式 ZIP 与 localDir 各自导入后均核对了八个安装文件的内容。Node 24.22.1、pnpm 10.32.1、Python 3.12.7 下自动检查全部通过，包括 29 项 Node 测试和真实 0.25.1 Manifest Schema 校验。两项残留扫描零命中，`git diff --check` 通过。

| 编号 | 实测结果 |
| --- | --- |
| M01 | Web 正式 ZIP 上传、目录导入与外观分类通过。经典入口同步注册由 VM 校验。本机原生 Desktop 导入待测。 |
| M02 | 普通 DOM 五 Tab、八个宿主令牌、切换中英文、410 px 窄屏、色轮、三种数值编辑和吸管焦点回归通过。Chrome Shadow DOM 夹具使用 0.25.1 设置壳 CSS，确认键盘、焦点、弹层与宿主语言和明暗回调。 |
| M03 | Web 双标签及不同 Chrome 用户目录的设置同步通过。在另一配置打开会话且管理页未打开时，单次保存约 610 ms 到达。Desktop 的 5 秒可见态规则有自动测试，原生联测待测。 |
| M04 | PNG/JPEG/WebP、MP4/WebM、WOFF2/WOFF/TTF/OTF 真实导入。核对 PNG、视频和四类字体的原文件与 IDB Blob SHA-256。第二 Chrome 配置显示缺件，同 UUID 关联保持 Host 修订号。 |
| M05 | Chrome 渲染 Mesh、四个 Shader、六个 Pattern 与公开 HTTPS 图片。视频播放、减少动效、构图平铺和吸管首帧通过。轮换池批量导入、手动选图及 focus 游标不变通过。五种布局几何和时间档、reload 语义由自动测试覆盖，原生 Desktop 图形路径待测。 |
| M06 | Chrome 真正操作内置壁纸透明度滑块，确认预览期间恢复内置层、扩展让位，结束时重新隐藏内置层。 |
| M07 | 自动测试覆盖并发写、冲突解决、失败保留草稿和迟到回执。真实断线及 Desktop 双端竞争待测。 |
| M08 | 0.25.1 隔离进程重启后，2619 B 的 UTF-8 配置逐字节一致。v1 读取、未来版本只读和设置格式由自动测试覆盖。 |
| M09 | Chrome 实际 `webglcontextlost` 降级 Mesh，错误格式拒绝写入。单测覆盖部分 GL 对象回收、无 2D 渐变、缺媒体和读取异常。没有通过填满磁盘验证真实配额错误。 |
| M10 | Chrome 热禁用后标记、图层和字体注册均为 0，恢复启用后为单层。Web 卸载后图层归零。经典入口夹具也确认局部样式和监听器清理。原生 Desktop 启停待测。 |
| M11 | 原生 Desktop 槽位竞争待测。 |
| M12 | Web 清空原始 Blob 时保留共享引用和修订号。Web 卸载保留设置和 IDB，重新导入 ZIP 后设置逐字节一致。Desktop 的删除宿主数据选项待测。 |
| M13 | Chrome 实际会话底板为 0 不透明度、9 px 模糊、0.5 px 自定义描边。默认透明度滑块、降低透明度选项、forced colors 和字体等宽代码通过。宿主深色下强制浅色时，主按钮对比度为 5.24:1。经典入口夹具确认 rail 和 Shadow 设置壳样式，原生窗口控件待测。 |

本机未提供可用于本次任务的隔离 Desktop 账户或 VM。Chrome 中的经典入口和 Shadow DOM 检验提供了 DOM 与样式验证，原生 Desktop 窗口相关判据仍待独立会话验收。0.25.1 曾拒绝直接覆盖已安装的同版本 ZIP，卸载保留数据后重新导入已复验。独立 Web 和 Host 进程已停止，端口、临时数据和 Schema 参考目录已清理。
