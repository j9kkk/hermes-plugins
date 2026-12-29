# Hermes Plugins

自建 [Hermes Agent](https://github.com/NousResearch/hermes-agent) 多插件合集仓库，目录结构、视觉展示（2:1 封面 + 截图画廊）、文档说明与 CI 校验同时对齐：

- 官方多插件规范：[NousResearch/hermes-official-plugins](https://github.com/NousResearch/hermes-official-plugins)
- Hermes Market 目录规范：[NousResearch/hermes-agent `plugin-catalog`](https://github.com/NousResearch/hermes-agent/blob/main/plugin-catalog/README.md)

每个顶层目录都是一个完全独立、自包含的 Hermes 插件，支持通过 Hermes CLI、Hermes Desktop「从 Git 安装」或提交至 Hermes Market 目录安装与更新。

## 插件列表

| 封面 | 插件 | 目录 | 类型 | 支持界面 | 说明 |
| --- | --- | --- | --- | --- | --- |
| ![Agent Monitor](agent-monitor/assets/banner.webp) | **Agent Monitor** | [`agent-monitor/`](agent-monitor/) | `standalone` | Agent Hooks + Web Dashboard + Desktop | 实时 AI Agent 遥测 HUD（双视角 3D 光纤漏斗、双区吞吐、审批拦截闸门、沙箱审计）与多维成本账本（项目累计、Profile 分布、Workflows 泳道流与返工效能诊断、单会话明细、官方定价表）。 |

## 安装方式

### 1. Hermes CLI 安装（推荐）

支持直接通过 `owner/repo#subdir` 或完整 GitHub 目录 URL 安装单个插件：

```bash
# 安装 agent-monitor 插件
hermes plugins install j9kkk/hermes-plugins#agent-monitor

# 或使用完整目录 URL
hermes plugins install https://github.com/j9kkk/hermes-plugins/tree/main/agent-monitor

# 更新已安装的插件
hermes plugins update agent-monitor
```

### 2. Hermes Desktop（含远程后端场景）

在 Hermes Desktop 中打开 **能力 → 插件 → 从 Git 安装**：

1. 填入插件子目录地址：`https://github.com/j9kkk/hermes-plugins/tree/main/agent-monitor`（或 `j9kkk/hermes-plugins#agent-monitor`）
2. 勾选目标：**智能体** 与/或 **桌面**（远程连接服务器时，在本机 Desktop 勾选桌面目标即可本地加载原生 UI 并自动穿透后端 API）

## 仓库目录与插件标准规范

所有插件必须遵循本仓库统一的 [Hermes 插件开发与上架规范 (`docs/PLUGIN_SPEC.md`)](docs/PLUGIN_SPEC.md)：

```text
hermes-plugins/
├── .github/workflows/validate.yml    # 自动发现所有插件并执行规范 + 官方校验 + Python/JS 单测
├── docs/PLUGIN_SPEC.md               # 插件结构、2:1 封面、截图、README 与 Market 上架标准
├── scripts/
│   ├── check-plugin-spec.py          # 插件规范自动化检查（含 PNG/WebP 2:1 尺寸校验）
│   ├── gen-catalog-entry.py          # 一键生成精确 40 位 SHA 的 Hermes Market catalog YAML
│   └── dev/                          # 仅本机开发/热更新/安装/Windows SSH 同步/发版脚本（不随插件安装）
├── package.json                      # 仓库根目录开发、测试与发版命令快捷入口
├── CONTRIBUTING.md                   # 新增插件清单与本地校验步骤
├── LICENSE
├── README.md
└── <plugin-name>/                    # 每个顶层目录 = 一个自包含插件（目录名 == plugin.yaml name）
    ├── plugin.yaml                   # Manifest v2 元数据、能力声明与 config_schema
    ├── catalog.yaml                  # Hermes Market 上架清单模板（image / screenshots / Disclosure）
    ├── pyproject.toml                # Python 依赖声明
    ├── package.json                  # UI 插件本地构建/单测脚本（可选）
    ├── README.md                     # Marketplace 兼容独立说明文档（无 raw HTML）
    ├── CHANGELOG.md                  # 版本更新记录
    ├── LICENSE
    ├── docs/                         # 架构或进阶设计文档（可选）
    ├── assets/
    │   ├── banner.webp               # 2:1 封面横幅（推荐 1600×800）
    │   └── screenshots/              # 1–6 张脱敏 UI 截图
    ├── __init__.py                   # Agent hooks / tools 入口（可选）
    ├── ui-src/                       # 前端模块化源码（可选，与产物同 commit 提交便于审计）
    ├── scripts/build-ui.mjs          # 零依赖确定性前端打包脚本（可选）
    ├── dashboard/                    # Web Dashboard 扩展（可选）
    ├── desktop/                      # Hermes Desktop 原生 ESM 扩展（可选）
    └── tests/                        # 独立单元测试（test_*.py 及可选 tests/ui/*.test.mjs）
```

## 本地开发与校验（`agent-monitor`）

```bash
# 重新生成 Desktop ESM、Web IIFE 与 _build_meta.py
node agent-monitor/scripts/build-ui.mjs

# 运行 JS UI 与 Python 全量单测
node --test agent-monitor/tests/ui/*.test.mjs
bash scripts/dev/run-pytest.sh

# 本机零重启热更新（默认真实目录增量同步到 default，不建外部软链；可加 --profile dev 隔离联调或 --clean 还原）
bash scripts/dev/dev-reload.sh
bash scripts/dev/dev-reload.sh --profile dev

# 跨机 Windows Hermes Desktop 自动热同步（兼容 Windows 自带 PowerShell 5.1 与 pwsh）
# powershell -ExecutionPolicy Bypass -File .\scripts\dev\dev-sync-windows.ps1 -RemoteHost <user@host> -Watch

# 一键发版前全套门禁校验（加 --push "msg" 自动提交并推送 agent-monitor/）
bash scripts/dev/release-plugin.sh
```

新增插件、规范细则与 Hermes Market 上架流程详见 [docs/PLUGIN_SPEC.md](docs/PLUGIN_SPEC.md) 与 [CONTRIBUTING.md](CONTRIBUTING.md)。
