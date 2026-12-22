# Hermes Plugins

自建 [Hermes Agent](https://github.com/NousResearch/hermes-agent) 多插件合集仓库，目录规范与 CI 校验对齐官方仓库 [NousResearch/hermes-official-plugins](https://github.com/NousResearch/hermes-official-plugins)。

每个顶层目录都是一个完全独立、自包含的 Hermes 插件，支持通过 Hermes CLI 或 Hermes Desktop「从 Git 安装」按子目录单独安装与更新。

## 插件列表

| 插件 | 目录 | 类型 | 支持界面 | 说明 |
| --- | --- | --- | --- | --- |
| **Agent Monitor** | [`agent-monitor/`](agent-monitor/) | `standalone` | Agent Hooks + Web Dashboard + Desktop | 实时 AI Agent 遥测 HUD（双视角 3D 光纤漏斗、吞吐、审批拦截、沙箱审计）与多维成本账本（项目累计、Profile 成本分布、Kanban 任务链、单会话明细、官方定价表）。 |

## 安装方式

### 1. Hermes CLI 安装（推荐）

支持直接通过 `owner/repo/subdir`、`owner/repo#subdir` 或完整 GitHub 目录 URL 安装单个插件：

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

## 仓库目录规范

参照 [NousResearch/hermes-official-plugins](https://github.com/NousResearch/hermes-official-plugins)：

```text
hermes-plugins/
├── .github/workflows/validate.yml   # 自动发现并校验所有顶层插件
├── CONTRIBUTING.md                  # 新增插件模板与本地校验规范
├── LICENSE
├── README.md
└── <plugin-name>/                   # 每个顶层目录 = 一个自包含插件（目录名与 plugin.yaml 的 name 一致）
    ├── plugin.yaml                  # 插件元数据与能力声明
    ├── pyproject.toml               # Python 依赖声明（如无外部依赖也建议保留）
    ├── README.md                    # 插件独立说明文档
    ├── LICENSE
    ├── __init__.py                  # Agent hooks / tools 入口（可选）
    ├── dashboard/                   # Web Dashboard 扩展（可选）
    │   ├── manifest.json
    │   ├── plugin_api.py
    │   └── dist/index.js
    ├── desktop/                     # Hermes Desktop 扩展（可选）
    │   └── plugin.js
    └── tests/                       # 独立单元测试
```

新增插件与本地验证步骤详见 [CONTRIBUTING.md](CONTRIBUTING.md)。
