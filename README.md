# Antigravity File Opener / 本地文件快捷卡片

一个基于 **Google Antigravity 官方 MCP Apps** 规范制作的零魔改本地文件卡片插件，支持 **Windows、macOS 与 Linux**。

每次对话回复涉及本地文件或文件夹时，插件会在回复末尾汇总展示一张紧凑、可折叠展开的交互卡片——无需再先展开右侧栏再二次打开，**单击或 `Ctrl/Cmd + 左键` 即可直接调用系统默认应用打开文件**。

---

## 核心特性

- **官方合规、零魔改**：完全基于 Antigravity 官方 Plugins + MCP Apps 构建，**不需要**开启 Electron/CDP 调试端口，也不修改客户端快捷方式或主界面 DOM。
- **开箱即用、免 `npm install`**：仓库已内置打包好的单文件服务端（`dist/server.mjs`）和单文件卡片前端（`dist/card.html`），他人只需安装 Node.js 18+，下载/克隆后即可直接使用。
- **回复末尾汇总 + 折叠展开**：
  - 超过 3 个文件时，默认展示前 3 项，底部提供 **「展开其余 N 项 / 收起至前 3 项」**；
  - 点击顶部标题栏可随时将整个面板一键折叠成单行或展开。
- **快捷本地操作**：
  - **默认应用打开**：单击文件名行、点「默认打开」按钮，或 **`Ctrl + 左键`**（macOS 为 **`Cmd + 左键`**）调用系统默认程序打开（Windows 遇到无默认关联类型时自动弹出「打开方式」对话框）；
  - **在资源管理器 / 访达中定位**：Windows 调用 `explorer.exe /select`，macOS 调用 `open -R`（Finder），Linux 调用 `xdg-open`；
  - **侧栏预览**：通过 Antigravity 官方 `toggle-aux-pane` 在右侧栏预览代码或文档；
  - **复制完整路径**：原生写入系统剪贴板（Windows `Set-Clipboard` / macOS `pbcopy` / Linux `wl-copy`、`xclip`、`xsel`）；
  - **自动适配深浅色主题**：跟随 Antigravity 宿主配色与字体变量。

---

## 环境要求

- **Google Antigravity App**（支持 Plugins 与 MCP Apps 的桌面端）
- **Node.js 18+**（确保系统 `PATH` 中可执行 `node`）

> 无需运行 `npm install`，仅在修改源码二次开发时需要。

---

## 快速安装

### 方式一：Git 克隆（推荐）

**Windows（PowerShell）：**

```powershell
git clone https://github.com/leightonlabs/antigravity-file-opener.git "$env:USERPROFILE\.gemini\config\plugins\file-opener"
```

**macOS / Linux（终端）：**

```bash
git clone https://github.com/leightonlabs/antigravity-file-opener.git ~/.gemini/config/plugins/file-opener
```

### 方式二：直接下载 ZIP 压缩包（无需 Git）

1. 点击本仓库右上角 **Code → Download ZIP** 下载压缩包。
2. 解压并将包含 `plugin.json` 的目录放到全局插件目录：
   - **Windows**：`%USERPROFILE%\.gemini\config\plugins\file-opener\`
   - **macOS / Linux**：`~/.gemini/config/plugins/file-opener/`
   > 请确保目录结构为 `...\plugins\file-opener\plugin.json`，不要多套一层外层文件夹。

### 方式三：通过 `agy` CLI 安装（如已安装 Antigravity CLI）

```bash
git clone https://github.com/leightonlabs/antigravity-file-opener.git
agy plugin install ./antigravity-file-opener
```

### 生效与管理

- 放好目录后，**新开一轮对话**或重启一次 Antigravity 即可自动发现并启用；
- 可在 Antigravity 左侧 **Plugins → Installed** 中找到 **File Opener / 本地文件卡片** 随时开启或关闭。

---

## 自定义与二次开发

- **切换卡片位置**：编辑 [rules/AGENTS.md](rules/AGENTS.md)，即可调整为「回复末尾汇总一张卡片」（默认）或「每段提到文件后立即插入一张卡片」。
- **调整默认展示条数**：修改 `src/ui/app.js` 中的 `PREVIEW_LIMIT`（默认 `3`），然后重新构建。
- **修改源码后重新打包**：
  ```bash
  npm install
  npm run build
  ```
  `npm run build` 会同时生成 `dist/card.html`（单文件 UI）和 `dist/server.mjs`（单文件无依赖 MCP 服务端）。

---

## 目录结构

```text
antigravity-file-opener/
├── plugin.json          # Antigravity 插件清单
├── mcp_config.json      # MCP Server 启动配置（指向 dist/server.mjs）
├── rules/
│   └── AGENTS.md        # 自动在回复末尾汇总文件卡片的规则
├── assets/
│   └── logo.svg         # 插件图标
├── dist/                # 预编译产物（免 npm install 直接运行）
│   ├── server.mjs       # 单文件 MCP 服务端
│   └── card.html        # 单文件内联 MCP App 卡片 UI
├── server.mjs           # MCP 服务端源码
├── src/ui/
│   ├── template.html    # 卡片 HTML/CSS 源码
│   └── app.js           # 卡片前端交互源码
├── scripts/
│   ├── build.mjs        # 同时构建 UI 与单文件服务端
│   └── build-ui.mjs     # 仅构建 UI
└── package.json
```

## License

[MIT](LICENSE)
