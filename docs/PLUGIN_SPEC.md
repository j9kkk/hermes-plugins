# Hermes Plugin Development & Market Specification (v1.0)

本规范定义 `hermes-plugins` 仓库中所有 Hermes 插件的**目录结构、视觉素材（封面与截图）、清单元数据、说明文档及 Hermes Market 上架清单**标准，全面对齐：

- 官方多插件仓库约定：[NousResearch/hermes-official-plugins](https://github.com/NousResearch/hermes-official-plugins)
- 官方插件市场目录规范：[NousResearch/hermes-agent `plugin-catalog/README.md`](https://github.com/NousResearch/hermes-agent/blob/main/plugin-catalog/README.md)
- 社区标杆展示效果：[sovergarden-dev/codex-multi-account](https://github.com/sovergarden-dev/codex-multi-account)

后续在本仓库新增或迭代任何插件，均应严格遵循本规范，并通过 `scripts/check-plugin-spec.py` 与 `hermes plugins validate` 双重校验。

---

## 1. Hermes Desktop 如何展示封面、截图与说明文档

理解 Hermes Market 的渲染机制是做对规范的关键：

1. **封面图（`image`）与截图画廊（`screenshots`）** 由官方目录文件 `NousResearch/hermes-agent/plugin-catalog/<name>.yaml` 驱动（经 CI 构建为 `plugin-catalog.json` 供 Hermes Desktop 的 **Hermes Market** 与网页端 Marketplace 展示），而非直接从 `plugin.yaml` 读取。
2. **图片托管限制**：Hermes Catalog 仅允许来自 GitHub 主机（`raw.githubusercontent.com`、`github.com`、`*.githubusercontent.com`）的 `https://` 图片地址，且**必须绑定到 40 位精确 commit SHA**，保证图片与审核代码完全一致且不可篡改。
3. **说明文档渲染（`readme: true`）**：Marketplace 会自动读取 pinned SHA 下 `<subdir>/README.md`，并将相对路径图片（如 `assets/screenshots/01-overview.png`）解析到同一 commit；**原始 HTML 标签会被剥离**，因此 `README.md` 必须使用纯标准 Markdown。
4. **插件本地清单（`plugin.yaml`）**：负责运行期能力声明、Hermes 版本门槛（`requires_hermes`）、配置 Schema（`config_schema`）及安全扫描；`catalog.yaml` 中的 `version`、`requires_hermes`、`capabilities` 必须与 `plugin.yaml` 保持 100% 一致。

---

## 2. 标准目录结构

仓库根目录下的每个顶层目录对应一个完全自包含的插件，目录名必须与 `plugin.yaml` 中的 `name` 一致（全小写 `kebab-case`，匹配 `[a-z0-9_-]{1,64}`）：

```text
<plugin-name>/
├── plugin.yaml                 # [必需] Manifest v2 元数据、钩子/工具声明与配置 Schema
├── catalog.yaml                # [必需] Hermes Market 目录上架模板（与官方 Entry Schema 对齐）
├── pyproject.toml              # [必需] Python 元数据与依赖声明（无外部依赖也需保留）
├── README.md                   # [必需] Marketplace 兼容的完整说明文档（含封面、截图、安装、披露）
├── CHANGELOG.md                # [必需] 版本变更记录
├── LICENSE                     # [必需] 开源许可证（默认 MIT）
├── assets/                     # [必需] 视觉展示素材（纯静态图，不引用外部图床）
│   ├── banner.webp             # [必需] 2:1 封面横幅（也允许 banner.png；推荐 1600x800 或 1200x600）
│   └── screenshots/            # [UI 插件必需] 1–6 张真实界面截图（PNG/WebP）
│       ├── 01-overview.png
│       └── 02-details.png
├── __init__.py                 # [可选] Agent 侧 hooks / tools 入口（提供 register(ctx)）
├── config.json                 # [可选] 默认配置模板（禁止包含任何真实密钥/私密路径）
├── package.json                # [可选] UI 插件构建与前端单测入口（无运行时外部依赖）
├── ui-src/                     # [可选] 前端模块化源码（与产物同 commit 提交便于审计与复现构建）
├── scripts/                    # [可选] 仅限纯本地无副作用的构建脚本（如 build-ui.mjs）
├── docs/                       # [可选] 架构设计或扩展文档
├── desktop/                    # [可选] Hermes Desktop 原生扩展
│   └── plugin.js               #        ESM 单文件，仅使用 @hermes/plugin-sdk 与 react
├── dashboard/                  # [可选] Hermes Web Dashboard 扩展
│   ├── manifest.json
│   ├── plugin_api.py           #        FastAPI APIRouter 后端桥接
│   └── dist/index.js           #        Web Dashboard IIFE 包
└── tests/                      # [必需] 独立单元测试（pytest，及可选 tests/ui/*.test.mjs）
    ├── test_*.py
    └── ui/                     # [可选] Node 原生前端单测
```

> **开发运维脚本隔离**：本机热更新、软链安装、SSH 远程同步、发版推送等脚本统一放在仓库根目录 `scripts/dev/`，**不要放进 `<plugin-name>/`**，以避免随 `sparse-checkout` 安装到用户目录或触发官方 Admission Rule #3 / #7 / #9 扫描告警。

---

## 3. 视觉素材规范（`assets/`）

### 3.1 封面图（`assets/banner.webp` 或 `assets/banner.png`）

| 规范项 | 要求 |
| --- | --- |
| 文件路径 | `<plugin-name>/assets/banner.webp`（优先）或 `assets/banner.png` |
| 宽高比 | **严格 2:1**（校验容差 `1.95 – 2.05`） |
| 推荐分辨率 | `1600×800` 或 `1200×600`（最低宽度 `800px`） |
| 文件体积 | WebP 推荐 `<= 300 KB`；PNG 推荐 `<= 1.5 MB` |
| 构图建议 | 左侧高对比度插件大标题、右侧标志性视觉图形；四边保留安全留白，避免在 Market 卡片圆角裁切时切字；禁止堆砌小号正文或水印 |

### 3.2 界面截图（`assets/screenshots/*`）

| 规范项 | 要求 |
| --- | --- |
| 文件路径 | `<plugin-name>/assets/screenshots/<两位序号>-<语义名>.png`（如 `01-live-hud-dark.png`） |
| 数量限制 | **1 至 6 张**（官方 Catalog 上限为 6 张，推荐 2–4 张） |
| 推荐分辨率 | 统一宽屏比例（推荐 `1600×960` 或 `1440×900`，单张 `<= 2 MB`） |
| 内容覆盖 | 优先展示核心功能总览、关键交互/下钻面板、深色/浅色主题或多语言效果 |
| 隐私脱敏 | **必须使用干净的示例数据或完全脱敏数据**，严禁泄露真实主机名、私密项目路径、API Key、账单/账号隐私，并在 README 中注明 `Screenshots use sample data` |

---

## 4. `plugin.yaml`（Manifest v2）规范

所有插件统一使用 `manifest_version: 2`：

```yaml
manifest_version: 2
name: example-plugin
label: "Example Plugin"
version: "1.0.0"
kind: standalone
description: "Concise one-to-two sentence summary of what the plugin does."
author: j9kkk
license: MIT
homepage: https://github.com/j9kkk/hermes-plugins/tree/main/example-plugin
requires_hermes: ">=1.0.1"
tags:
  - desktop
  - monitoring
provides_tools: []
provides_hooks: []
provides_middleware: []
requires_env: []
config_schema:
  example_option:
    type: string
    default: "value"
    description: "Human-readable explanation of this setting."
```

关键约束：
- `requires_hermes` 必须使用 SemVer 范围（如 `">=1.0.1"`），禁止使用 CalVer 日期，且不得高于当前稳定版 Hermes。
- `provides_tools`、`provides_hooks`、`provides_middleware`、`requires_env` 必须与 `register(ctx)` 实际注册项完全匹配。
- `dashboard/manifest.json`（若存在）中的 `name` 与 `version` 必须与 `plugin.yaml` 一致。

---

## 5. `README.md` 展示文档规范

Marketplace 详情页会直接渲染 `<plugin-name>/README.md`（剥离 raw HTML），推荐固定包含以下章节：

1. **标题与一句话价值主张**：首行 `# <Plugin Title>` + 2–3 句精准概括核心价值。
2. **封面横幅**：使用相对路径嵌入 `![<Title> Banner](assets/banner.webp)`，下方附 `CHANGELOG` 与 `LICENSE` 快捷链接。
3. **Screenshots / 界面预览**：使用纯 Markdown 图片语法依次展示 `assets/screenshots/*.png`，每张配简洁说明，并注明使用示例数据。
4. **Core Features / 核心特性**：条目化说明主要能力与多端支持范围（Agent / Web Dashboard / Desktop）。
5. **Get Started / 安装与快速启动**：涵盖 Hermes CLI 安装、Hermes Desktop「从 Git 安装」及前置依赖（如有）。
6. **Reading the Interface / 界面与指标说明**：帮助新用户快速理解状态标签、图表、快捷操作或工作模式。
7. **Configuration / 配置说明**：Markdown 表格列出配置项、环境变量、默认值与用途。
8. **Data, Network & Permissions（Disclosure / 数据与权限披露）**：**必填章节**（对应官方 Admission Rule #13），明确说明：
   - 插件访问哪些本地文件、API 或网络端点；
   - 是否存在后台进程、命令拦截、外部请求或凭据读取；
   - 本地存储哪些偏好设置，是否包含遥测上报（默认无第三方遥测）。
9. **Development & Validation / 本地开发与校验**：列出构建同步、语法校验、`hermes plugins validate` 与 `pytest` 命令。

> 注意：不要在 `README.md` 中使用 `<img>`、`<table>`、`<details>` 等原始 HTML 标签，以免在 Hermes Marketplace 中被过滤导致版式丢失。

---

## 6. `catalog.yaml` 上架清单规范

每个插件目录下维护一份 `catalog.yaml`，字段 100% 对齐 `NousResearch/hermes-agent/plugin-catalog/README.md`：

```yaml
name: example-plugin
title: Example Plugin
repo: https://github.com/j9kkk/hermes-plugins
subdir: example-plugin
sha: "0000000000000000000000000000000000000000"  # 发布前由 scripts/gen-catalog-entry.py 自动填入 40 位精确 SHA
version: "1.0.0"
maintainer: j9kkk
tier: community
category: desktop            # desktop | memory | platform | web | tools | voice | automation | models | general
requires_hermes: ">=1.0.1"
description: "One-paragraph Marketplace summary. Disclosure — Explicit summary of network calls, local reads, and storage."
docs_url: https://github.com/j9kkk/hermes-plugins/blob/<40-hex-sha>/example-plugin/README.md
image: https://raw.githubusercontent.com/j9kkk/hermes-plugins/<40-hex-sha>/example-plugin/assets/banner.webp
screenshots:
  - https://raw.githubusercontent.com/j9kkk/hermes-plugins/<40-hex-sha>/example-plugin/assets/screenshots/01-overview.png
readme: true
platforms: []
known_issues:
  - "Clear informational caveats shown before install."
capabilities:
  provides_tools: []
  provides_hooks: []
  provides_middleware: []
  requires_env: []
```

---

## 7. Hermes Market 上架与版本更新流程

1. **本地开发与校验**：
   ```bash
   python3 scripts/check-plugin-spec.py <plugin-name>
   hermes plugins validate ./<plugin-name> --install-deps
   pytest <plugin-name>/tests -q
   # 如有前端单测：
   node --test <plugin-name>/tests/ui/*.test.mjs
   ```
2. **提交并推送 `hermes-plugins` 仓库**：
   ```bash
   git add <plugin-name>
   git commit -m "feat(<plugin-name>): release vX.Y.Z"
   git push origin main
   ```
3. **生成绑定精确 40 位 SHA 的官方 Catalog 条目**：
   ```bash
   python3 scripts/gen-catalog-entry.py <plugin-name> --out /tmp/<plugin-name>.yaml
   ```
   该脚本会自动将当前 `HEAD`（或指定 `--sha`）的 40 位 commit SHA 写入 `sha`、`docs_url`、`image` 与所有 `screenshots` 的 `raw.githubusercontent.com` URL 中，并再次校验图片路径存在性。
4. **向官方仓库提交 PR**：
   将 `/tmp/<plugin-name>.yaml` 复制到 `NousResearch/hermes-agent` 的 `plugin-catalog/<plugin-name>.yaml` 并提交 PR。PR 合并后，Hermes Market（网页端与 Hermes Desktop 客户端）即会自动展示封面图、截图画廊与完整 README 文档。
5. **官方收录后再打永久 Tag**：
   仅在官方 Catalog PR **正式合并收录后**，对所钉死的精确 40 位 commit SHA 打附注 tag 并推送远端：
   ```bash
   git tag -a <plugin-name>-vX.Y.Z <pinned-sha> -m "<Plugin Title> vX.Y.Z"
   git push origin <plugin-name>-vX.Y.Z
   ```
6. **关联 Tag 发布 GitHub Release（面向用户的更新说明）**：
   tag 推送完成后，立即基于 `<plugin-name>-vX.Y.Z` 发布对应的 GitHub Release，用于沉淀可追溯的版本更新说明：
   - **关联已收录 Tag**：Release 必须绑定到刚刚推送的 `<plugin-name>-vX.Y.Z`，不可自动生成未收录版本的临时 tag。
   - **面向用户撰写变更说明**：按「核心新功能 / 体验优化 / 问题修复 / 升级与安装说明」等结构，用用户可感知的语言描述功能变化与使用场景（避免直接粘贴内部重构或零碎 commit 列表）。
   - **辅以 UI 截图说明**：对涉及界面或交互变化的版本，嵌入对应的脱敏 UI 截图（优先引用同一 `<pinned-sha>` 下的 `https://raw.githubusercontent.com/j9kkk/hermes-plugins/<pinned-sha>/<plugin-name>/assets/screenshots/...` 或 Release 附件图片）直观展示更新效果。

> **Git Tag、GitHub Release 与分支历史约束**：
> - **未获官方 Market 收录的版本不打 tag、不发 Release**，确保仓库 Tag / Release 与官方已收录版本一一对应，避免提前打 tag 导致与最终收录 commit 产生偏差。
> - **保护已收录 SHA 可达性**：官方安装执行 `git fetch --depth 1 origin <sha>`，封面与截图亦通过 `raw.githubusercontent.com/.../<sha>/...` 访问。`main` 分支必须保持纯前向提交（**禁止对已推送历史 `rebase` / `reset --hard` + `force push`**），且**禁止删除或重指已收录版本的 tag**；特性分支在合入 `main` 后删除则不受影响。

---

## 8. 官方审核红线速查（Admission Rules 关键项）

- **禁止自更新代码**：不得在 `desktop/plugin.js` 或后端中静默下载/替换插件自身代码（Rule #3）。
- **严格停留在 Desktop SDK 边界内**：`desktop/plugin.js` 仅允许 `import` `@hermes/plugin-sdk`、`react`、`react/jsx-runtime`；禁止 `eval`、`new Function`、原型补丁、操作宿主 `data-slot`/`data-sidebar` DOM（Rule #8）。
- **禁止运行时覆写 Hermes 核心**：不 monkey-patch `AIAgent`、`sys.modules` 或内部私有表（Rule #9）。
- **禁止直接读取凭据文件**：不得读取 `.env`、`auth.json` 或其他工具 token 文件（Rule #11）。
- **如实披露风险行为**：所有网络访问、本地读取、命令拦截与后台依赖必须在 `README.md` 与 `catalog.yaml` 的 `Disclosure — ...` 中明确说明（Rule #13）。
- **禁止提交二进制与字节码**：不得提交 `.pyc`、`.pyo`、原生可执行文件或不可审查压缩包（Rule #17）。
