# Hermes Agent Monitor (`v1.9.0`, `apiVersion: 2`) 架构设计文档

> 本文档系统梳理 **Agent Monitor** 插件的模块划分、只读源数据架构、轻量运行时控制面、跨进程交互契约与单仓构建发布链路。

---

## 1. 架构定位与核心约束

| 维度 | 设计约束 |
| --- | --- |
| **运行形态** | 100% Hermes 原生嵌入式插件（无独立外部服务，支持本地与 SSH 远程 Desktop） |
| **数据源单一真相** | 零历史数据复制：所有会话、Token、成本、模型、项目与看板链直接以 SQLite `?mode=ro` 只读查询 Hermes 原生 `state.db` / `projects.db` / `kanban.db` |
| **外部包依赖** | Python 侧**零第三方依赖**（标准库 + 宿主 FastAPI）；前端构建**零 npm 依赖**（纯 Node.js 原生脚本） |
| **网络边界** | **默认零后台外网与零遥测**（无启动期探测、无静默外网、无本机回环 HTTP 探测）；仅在用户于设置页显式点击「获取汇率 / 同步价目」时，按需读取 Hermes 本地缓存（零网络）或访问公开免密 HTTPS 汇率/价目端点（严格 SSRF 校验 + 15 MiB 体积上限 + Diff 预览确认） |
| **安全默认态** | 默认 `observe` 只读模式；审批决策严格白名单（仅 `approve`/`deny`）；`LOCAL` 本地推理端点强制零计费 |

---

## 2. 系统模块全景图

```mermaid
flowchart TB
    subgraph EXT_HERMES["外部依赖：Hermes 宿主运行时 & 只读数据源"]
        H_AGENT["Hermes Agent Runtime<br/>(CLI / Gateway / Profiles / Kanban Workers)"]
        H_CFG["Hermes Config Public API<br/>hermes_cli.config.load_config_readonly<br/>& PluginContext.get_config"]
        H_BUS["Hermes Event Bus Public API<br/>hermes_cli.plugin_events.broadcast_plugin_event"]
        H_DB_STATE[("~/.hermes/**/state.db<br/>(只读 ?mode=ro)")]
        H_DB_PROJ[("~/.hermes/**/projects.db<br/>(只读 ?mode=ro)")]
        H_DB_KB[("~/.hermes/kanban/boards/*/kanban.db<br/>(只读 ?mode=ro)")]
    end

    subgraph AGENT_SIDE["模块域 A：Agent 侧采集与策略闸门 (__init__.py)"]
        HOOKS["11 个生命周期 Hooks + ctx.on_unload<br/>session / llm / api / aux / tool / approval"]
        LRU["有界内存缓存 (OrderedDict LRU)<br/>_session_meta(500) · _approval_task_ids(200)"]
        QUEUE["每 Worker 独立队列 + 哨兵优雅退出<br/>Queue(500) + daemon writer thread"]
        GATE["高危命令策略引擎 (引用计数防关库)<br/>observe / gate / block<br/>+ 跨进程 WAL 轮询 + 超时 expire"]
    end

    subgraph CORE["模块域 B：共享嵌入式核心引擎 (dashboard/agent_monitor_core/ · 20 模块)"]
        PATHS["paths.py · sqlite_utils.py · analytics_common.py<br/>PLUGIN_VERSION / API_VERSION · 路径与 Profile 隔离<br/>只读 SQLite 连接与公共聚合原语"]
        CFG["config.py<br/>统一配置合并 + settings.json 原子写校验"]
        RAW["raw_reader.py · kanban_evidence.py<br/>只读 stat/contentStamp 缓存 · 去心跳抖动<br/>分片索引/增量水印 messages 与看板证据扫描"]
        RT["runtime_state.py (RuntimeStateStore)<br/>runtime.db 控制面 · 18 项有界连接器分类<br/>P50 抗异常延迟 · 审批严格状态机"]
        STORE["store.py · hud_analytics.py · cost_analytics.py<br/>kanban_analytics.py · diagnostics_analytics.py<br/>workflow_attribution.py<br/>多维成本/HUD/工作流归因/效能诊断与缓存引擎"]
        PROJ["projects.py (ProjectRegistry)<br/>跨 Profile 项目注册表 & Git Root 归因"]
        PRICE["pricing.py · pricing_catalog.py · pricing_normalize.py<br/>v2 三层覆盖原子写 · 动态原厂商归因 · LOCAL 零计费"]
        PSYNC["pricing_sync.py<br/>Hermes 本地缓存直读 · 显式在线同步 · SSRF 防护与 Diff 引擎"]
        EVT["events.py<br/>事件节流广播器 (400ms 节流 / 审批与设置直发)"]
    end

    subgraph STORAGE["插件按 Profile 独立轻量存储 (<active_profile_home>/agent-monitor/)"]
        RTDB[("runtime.db<br/>(审批 / 实时 Trace / Sandbox / 延迟)")]
        PJSON[("pricing.json<br/>(官方与自定义费率)")]
        SJSON[("settings.json<br/>(用户设置)")]
    end

    subgraph API_SIDE["模块域 C：Dashboard API 服务层 (dashboard/plugin_api.py + _build_meta.py)"]
        ROUTER["FastAPI APIRouter<br/>/api/plugins/agent-monitor/*<br/>(24 个 REST 端点 + 双端构建指纹四态握手)"]
    end

    subgraph UI_SIDE["模块域 D：多端 UI 渲染层 (ui-src/ 17 模块 → scripts/build-ui.mjs)"]
        DESKTOP["desktop/plugin.js (ESM)<br/>@hermes/plugin-sdk + React (含 07-surfaces.js)"]
        WEB["dashboard/dist/index.js (IIFE)<br/>window.__HERMES_PLUGIN_SDK__ (不含 07-surfaces.js)"]
    end

    H_AGENT --> HOOKS
    HOOKS --> LRU & QUEUE & GATE
    QUEUE & GATE --> RT
    HOOKS & GATE --> EVT

    CFG -. "读取设置" .-> H_CFG
    CFG <--> SJSON
    EVT --> H_BUS
    RAW -- "?mode=ro" --> H_DB_STATE & H_DB_KB
    PROJ -- "?mode=ro" --> H_DB_PROJ & H_DB_KB
    RAW --> PROJ & PRICE & PATHS
    STORE --> RAW & RT & PRICE & PATHS
    RT <--> RTDB
    PRICE <--> PJSON

    ROUTER --> STORE & CFG & EVT & PSYNC
    DESKTOP & WEB --> ROUTER
    H_BUS -. "WebSocket 实时推送" .-> DESKTOP
```

---

## 3. 核心模块职责边界

| 模块文件 | 核心职责 | 关键设计 |
| --- | --- | --- |
| `dashboard/agent_monitor_core/paths.py`、`sqlite_utils.py`、`analytics_common.py` | 公共基础原语与只读 SQLite 工具 | 单一 `PLUGIN_VERSION`/`API_VERSION`、`resolve_active_profile_home`/`detect_active_profile_name`/`resolve_data_dir`（默认按当前激活 Profile 独立隔离）、`resolve_hermes_root`（仅在显式开启 `include_all_profiles` 时使用）、只读 SQLite 打开/无心跳 `contentStamp` 计算、安全数值转换、工作区规范化与标题清洗 |
| `dashboard/agent_monitor_core/config.py` | 统一配置与设置持久化 | 优先级 `ENV > settings.json > Hermes settings > DEFAULT`；`save_user_settings` 加锁、严格校验、尊重显式 `data_dir` 并使用 PID+UUID 原子替换写 |
| `dashboard/agent_monitor_core/raw_reader.py`、`kanban_evidence.py` | 只读源库快照与看板证据扫描 | 按 `(mtime_ns, size)` 与去心跳 `contentStamp` 缓存 DB；瞬态 `sqlite3.Error` 不写空缓存；`idx_events_non_heartbeat` 索引查询非心跳看板事件；`<=14d` 走索引、`>14d` 走增量水印扫描 `messages` |
| `dashboard/agent_monitor_core/pricing.py`、`pricing_catalog.py`、`pricing_normalize.py` | 动态厂商归因与 v2 分层计价 | `RLock` + 原子写；v2 三层覆盖（`defaults < syncedCatalog < userOverrides/customModels`）与 v1 无损自动迁移；内置官方价目表与模型名规范化；`resolve_vendor` 动态识别原厂商；`LOCAL` 强制零计费；`PUT /pricing` 严格校验非有限/负值返 400 |
| `dashboard/agent_monitor_core/pricing_sync.py` | 价目与汇率显式同步引擎 | 零第三方依赖（纯标准库）、零后台静默网络；Layer 0 零网络直读 `<active_profile_home>/cache/openrouter_model_metadata.json`；Layer 1 汇率三源容灾（Frankfurter / jsDelivr / ExchangeRate-API）与多源价目（Models.dev / OpenRouter / LiteLLM / 自定义 HTTPS URL）；严格 SSRF 与重定向/15 MiB 体积防护及 Diff 预览引擎 |
| `dashboard/agent_monitor_core/runtime_state.py` | 轻量控制面与连接器分类 | `runtime.db` 仅存 `approvals`/`traces`/`sandbox_logs`/`live_latencies`；`classify_connector` 严格收敛到 18 项有界 `CANONICAL_CONNECTORS`；`decide_approval` 仅接受 `approve`/`deny`；`wait_for_approval` 区分 `DONE`/`LOCK`/`TIMEOUT`；延迟统计采用抗长尾 P50 中位数 + 5 分钟上限过滤 |
| `dashboard/agent_monitor_core/store.py`、`hud_analytics.py`、`cost_analytics.py`、`kanban_analytics.py`、`diagnostics_analytics.py`、`workflow_attribution.py` | HUD、多维成本、工作流归因与效能诊断引擎 | `weakref.finalize` 延迟安全关库；独立 `_ledger_cache` 免疫分析缓存驱逐；`hud_analytics` 负责实时漏斗/吞吐/连接器；`cost_analytics` & `kanban_analytics` 负责多维账本与共享会话去重；`workflow_attribution` & `diagnostics_analytics` 负责工作流返工归因、时间窗隔离语义（`isolation` vs `external`）与分页列表缓存 |
| `dashboard/plugin_api.py` & `dashboard/_build_meta.py` | FastAPI 24 路由桥接与热重载契约 | 将 `agent_monitor_core` 置于 `dashboard/` 并以 `<__name__>_core` 挂载，100% 接入 Hermes 原生 `source_digest` / `api_module_names` 分阶段热重载与失败回滚；AST 直读 `_build_meta.py` 免疫同秒 `.pyc` 缓存；`/health`、`/query`、`/live-pulse`、`GET/PUT /settings` 统一返回 `pluginVersion`、`apiVersion`、`backendBuild`、`serverUiBuild`、`loadedAt` 支撑前端四态握手 |
| `ui-src/`（17 个模块化文件） | 前端多端共享源码 | `01-i18n.js` ~ `05-funnel3d.js`、`06a-shared-ui.js` ~ `06g-page.js`（含 `06c1-cost-tabs.js`、`06c2-waste.js`、`06c3-workflow.js`、`06c4-workflow-swimlane.js`）及 Desktop 专属 `07-surfaces.js` |

---

## 4. REST API 契约（24 个端点，挂载于 `/api/plugins/agent-monitor/*`）

- **健康与实时原位接口**：`GET /health`、`GET /live-pulse`、`GET /badges/kanban`、`GET /badges/sessions`
- **HUD 与会话明细**：`GET /query`、`GET /facets`、`GET /sessions/{session_id}`（支持可选 `?profile=` 严格隔离）
- **成本账本与效能诊断**：`GET /costs/summary`、`GET /costs/projects`、`GET /costs/profiles`、`GET /costs/kanban`、`GET /costs/sessions`（支持 `?hint=` 与 `?excludeCron=`）、`GET /costs/diagnostics`、`GET /workflows`、`GET /workflows/detail`
- **设置、定价同步与控制动作**：`GET /settings`、`PUT /settings`、`GET /pricing`、`GET /pricing/export`、`PUT /pricing`、`POST /pricing/sync/fx`、`POST /pricing/sync/catalog`、`POST /approvals/{task_id}/decision`、`POST /admin/import/hermes`

---

## 5. 单仓构建、零重启热更新与跨机开发链路

本插件以单仓模式维护在 `hermes-plugins` 仓库中：纯构建源码与测试位于插件目录 `agent-monitor/` 内（对齐 `NousResearch/hermes-official-plugins` 范式），本机运维/热更新/SSH 同步/发版脚本严格位于根仓库 `scripts/dev/`（不进入插件安装目录与安全扫描范围）。

- **前端构建**（`node agent-monitor/scripts/build-ui.mjs` 或根/插件目录 `npm run build:ui`）：以 `agent-monitor/plugin.yaml` 为唯一版本源校验五处版本声明（`dashboard/manifest.json`、`catalog.yaml`、`pyproject.toml`、`package.json`、`dashboard/agent_monitor_core/paths.py`），零时间戳确定性生成 `desktop/plugin.js`、`dashboard/dist/index.js` 与 `dashboard/_build_meta.py`（12 位 LF 归一化 `UI_BUILD`）。
- **零重启热更新**（`bash scripts/dev/dev-reload.sh [--profile <name> | --all-profiles | --clean]` 或根目录 `npm run dev:reload`）：原地构建 + 语法/Desktop 准入校验 + **真实目录增量同步**（仅同步运行必需文件，彻底避免外部软链与 Hermes Market 卸载/更新冲突，且支持 `--profile dev` 定向隔离联调）+ 调用 Hermes 原生 `reconcile_desktop_halves`（写入 `.hermes-package.json`）与 `activate_plugin_now(in_process=False)` 实现零重启热生效；加 `--clean` 可一键清场恢复干净状态。
- **跨机 Windows Desktop 热同步**（`powershell -ExecutionPolicy Bypass -File .\scripts\dev\dev-sync-windows.ps1 -RemoteHost <user@host> -Watch`，兼容 Windows 自带 PowerShell 5.1 与 PowerShell 7+ `pwsh`，仅驻留根仓库 `scripts/dev/`）：在 Windows Hermes Desktop 端通过 SSH 拉取远端 `project/hermes-plugins/agent-monitor/desktop/plugin.js`，SHA-256 变化时原地覆写触发 Electron 1–2 秒自动热重载。
- **本机真实目录安装**（`bash scripts/dev/install-hermes-plugin.sh [--profile <name> | --all-profiles | --uninstall]` 或根目录 `npm run install:hermes`）：构建 UI、同步真实目录副本并启用指定 Profile（默认 `default`），通过 Hermes 官方 `reconcile_desktop_halves` 与 `activate_plugin_now` 免重启激活；`--uninstall` 可一键干净卸载。
- **单仓全量发版门禁**（`bash scripts/dev/release-plugin.sh [--push "msg"]` 或根目录 `npm run release`）：构建 UI → Desktop 准入 lint → JS/Python 语法校验 → 全量 `pytest`（`scripts/dev/run-pytest.sh`）与 JS UI 单测（`node --test agent-monitor/tests/ui/*.test.mjs`）→ 本地官方 reconcile 与热激活 → 执行 `scripts/check-plugin-spec.py agent-monitor` 与 `hermes plugins validate ./agent-monitor` → 可选 `--push` 提交并推送 `agent-monitor/`，随后运行 `python3 scripts/gen-catalog-entry.py agent-monitor --out /tmp/agent-monitor.yaml` 生成精确 40 位 SHA 官方 Catalog 条目。
