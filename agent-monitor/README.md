# Agent Monitor (`agent-monitor`)

Hermes Agent 实时遥测监控看板与多维成本账本插件，同时提供 **Agent 生命周期 Hooks**、**Hermes Web Dashboard 扩展页** 与 **Hermes Desktop 原生页面**。

## 核心特性

- **Agent 生命周期遥测（11 项 Hooks）**：采集会话启停、LLM 调用（5 桶精确 Token：input / output / cache_read / cache_write / reasoning）、辅助调用、错误、工具调用及高危命令审批状态。
- **实时 HUD 遥测与原生主题**：支持 Hermes 深色 / 浅色原生主题与经典 HUD 切换；双视角 3D 光纤工作漏斗（工作流 / Token 漏斗）、双区吞吐率（AUTO / ASK ZONE）、实时任务队列与在线审批、模型占比、决策日志、连接器热力图、沙箱审计。
- **多维成本账本（USD / CNY）**：总成本趋势、按项目累计（跨 Profile 合并纯项目维度）、按 Profile 成本分布、Kanban 任务链穿透（支持共享会话 1/N 分摊）、单会话明细与原生对话跳转、官方定价表在线编辑与实时重算。
- **三端一致 & 零外部构建依赖**：
  - `desktop/plugin.js`：Hermes Desktop 原生 ESM 页面（`@hermes/plugin-sdk`）
  - `dashboard/dist/index.js`：Hermes Web Dashboard 页面（`window.__HERMES_PLUGIN_SDK__`）
  - `dashboard/plugin_api.py`：FastAPI `APIRouter` 代理桥，自动复用 Hermes 认证并穿透远程 SSH 后端

## 安装

### Hermes CLI

```bash
hermes plugins install j9kkk/hermes-plugins#agent-monitor
```

或使用完整 GitHub 目录 URL：

```bash
hermes plugins install https://github.com/j9kkk/hermes-plugins/tree/main/agent-monitor
```

### Hermes Desktop（含远程连接服务器）

在 Hermes Desktop 打开 **能力 → 插件 → 从 Git 安装**：

- 输入仓库地址：`https://github.com/j9kkk/hermes-plugins/tree/main/agent-monitor`
- 勾选「智能体」与/或「桌面」目标即可完成安装。

## 配置说明

默认通过 `config.json` 连接本机 Agent Monitor 遥测服务（`http://127.0.0.1:8787`），也可通过环境变量覆盖：

| 配置项 / 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `endpoint` / `AGENT_MONITOR_URL` | `http://127.0.0.1:8787` | Agent Monitor 后端服务地址 |
| `approval_mode` / `AGENT_MONITOR_APPROVAL_MODE` | `observe` | 高危命令拦截模式：`observe`（仅记录）/ `gate`（等待看板审批）/ `block`（直接拦截） |
| `approval_timeout_ms` | `25000` | `gate` 模式下等待看板审批超时时间（毫秒，需小于 Hermes 30s Hook 超时） |
| `on_timeout` | `escalate` | 超时策略：`escalate`（交给 Hermes 原生审批）/ `allow` / `block` |

## 开发与校验

修改 `desktop/plugin.js` 后，运行同步脚本保持 Web Dashboard 端一致：

```bash
node scripts/sync-web-plugin.mjs
node --check desktop/plugin.js
node --check dashboard/dist/index.js
hermes plugins validate .
pytest tests -q
```
