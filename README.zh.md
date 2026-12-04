<div align="center">
  <img src="assets/icon.png" width="88" height="88" alt="主题背景图标" />
  <h1>Theme Background · 主题背景</h1>
  <p>面向 <strong>Codex Desktop</strong> 与 <strong>CH Web</strong> 的轻量高度可定制外观引擎：自定义图片/视频/动态壁纸、全色轮配色、五区通透磨砂、内置离线中英字体、群聊适配与像素水獭挂件。</p>
  <p><a href="README.md">English</a> · <strong>简体中文</strong></p>
</div>

---

## 界面预览

| 轻阴影毛玻璃主界面（`v2.0.1`） | 主题自定义工坊（`v2.0.1`） |
| :---: | :---: |
| ![轻阴影毛玻璃主界面预览](assets/preview-main.webp) | ![主题自定义工坊预览](assets/preview-settings.webp) |

---

## 核心特性

- **启用无打扰，高度自由定制**：启用后默认保持宿主原生界面；内置 **「轻阴影毛玻璃」** 一套参考主题，支持在独立自定义工坊创建最多 20 套个人方案、昼夜自动切换与 JSON 导入导出。
- **多源动/静态壁纸**：支持本地 `JPEG` / `PNG` / `WebP` / `GIF` / `AVIF` 图片（上限 20 MiB）、静音循环 `MP4` / `WebM` 视频（上限 200 MiB）、公开 `HTTPS` 链接、30 图轮换池，以及网格渐变、4 种 WebGL 着色器与 6 种几何图案。
- **全色轮配色与五区精调**：提供 2D HSV 色轮、HEX/RGB/HSL 输入、壁纸提色、像素吸管与 WCAG AA 对比度校准；独立调节**主界面、侧栏、卡片与菜单、输入区、设置面板**的透明度（`0–100%`）、磨砂模糊（`0–40 px`）与文字描边，完整覆盖主对话、设置页与**群聊**界面。
- **内置离线精选字体 + 本端扩展**：开箱内置 **霞鹜文楷等宽** 与 **Maple Mono CN（常规 / 中等 / 斜体 / 粗体）** 及系统风格，也支持上传任意本端单字体（`WOFF2` / `WOFF` / `TTF` / `OTF`，上限 50 MiB），代码块与终端保持等宽。
- **像素水獭挂件**：可按需开关的 60fps 像素画布水獭，适配主对话与群聊输入框，配有贴齐宿主的单行执行计时卡片与纯相对几何自动避让。
- **纯前端 Manifest v2 架构**：零后台进程、零遥测，流式输出期 O(1) 零扫描跳过，禁用或卸载彻底清理。

---

## 安装方式

### 插件中心安装（推荐）
在 **Codex Desktop** 打开「设置 → 插件」或在 **CH Web** 打开「插件 → 插件中心」，搜索 **主题背景**（`theme-background`）安装启用即可。

### 本地 `.zip` 导入
前往 [GitHub Releases](https://github.com/TimYuhong/codexhost-theme-background/releases/latest) 下载 `theme-background-2.0.1.zip`，在插件中心选择「导入插件 → 本地 .zip」。

---

## 存储与同步

- **外观配置、自定义方案、定时与媒体 UUID**：保存在当前宿主的扩展存储中（同一 CH Web 服务多端自动同步；Desktop 与 CH Web 之间可通过内置 JSON 导入导出迁移）。
- **本地图片、视频与字体**：仅存放在本端浏览器 `IndexedDB`，不上传服务器；跨端导入 JSON 后可用「在此端关联文件」绑定本地副本。

---

## 本地构建

环境要求：**Node.js 24 LTS**、**pnpm 10.32.1** 与 **Python 3**：

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm test
pnpm run build
pnpm run verify
python scripts/pack.py
```

---

## 开源许可

扩展代码基于 [MIT License](LICENSE) 开源；内置离线字体（**LXGW WenKai Mono** 与 **Maple Mono CN**）遵循 **SIL Open Font License 1.1**（详见 [LICENSE](LICENSE)）。
