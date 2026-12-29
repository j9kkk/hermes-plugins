# Hermes Agent Monitor (`v1.8.4`, `apiVersion: 2`) 架构设计文档

> 本文档系统梳理 **Agent Monitor** 插件的模块划分、只读源数据架构、轻量运行时控制面、跨进程交互契约与构建发布链路。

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

    subgraph CORE["模块域 B：共享嵌入式核心引擎 (dashboard/agent_monitor_core/)"]
        PATHS["paths.py<br/>PLUGIN_VERSION / API_VERSION · 路径解析<br/>安全数值转换 · 工作区规范化 · 标题清洗"]
        CFG["config.py<br/>统一配置合并 + settings.json 原子写校验"]
        RAW["raw_reader.py (RawHermesReader)<br/>只读 stat 缓存 · 6 列主键 SMU 过滤<br/>分片索引/增量水印 messages 扫描"]
        RT["runtime_state.py (RuntimeStateStore)<br/>runtime.db 控制面 · 18 项有界连接器分类<br/>P50 抗异常延迟 · 审批严格状态机"]
        STORE["store.py (TelemetryStore)<br/>weakref.finalize 安全释放 · 多维成本/HUD 聚合"]
        PROJ["projects.py (ProjectRegistry)<br/>跨 Profile 项目注册表 & Git Root 归因"]
        PRICE["pricing.py (PricingEngine)<br/>v2 三层覆盖原子写 · 动态原厂商归因 · LOCAL 零计费"]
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

    subgraph UI_SIDE["模块域 D：多端 UI 渲染层 (ui-src/01..07 → build-ui.mjs)"]
        DESKTOP["desktop/plugin.js (ESM)<br/>@hermes/plugin-sdk + React"]
        WEB["dashboard/dist/index.js (IIFE)<br/>window.__HERMES_PLUGIN_SDK__"]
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
| `dashboard/agent_monitor_core/paths.py` | 公共基础原语 | 单一 `PLUGIN_VERSION`/`API_VERSION`、`resolve_active_profile_home`/`detect_active_profile_name`/`resolve_data_dir`（默认按当前激活 Profile 独立隔离）、`resolve_hermes_root`（仅在显式开启 `include_all_profiles` 跨 Profile 分析时使用）、`safe_float`/`safe_int`、`normalize_workspace`、`sanitize_session_title` |
| `dashboard/agent_monitor_core/config.py` | 统一配置与设置持久化 | 优先级 `ENV > settings.json > Hermes settings > DEFAULT`；`save_user_settings` 加锁、严格校验、尊重显式 `data_dir` 并使用 PID+UUID 原子替换写 |
| `dashboard/agent_monitor_core/raw_reader.py` | 只读源库快照与工具聚合 | 按 `(mtime_ns, size)` 缓存单个 DB；瞬态 `sqlite3.Error` 不写空缓存；过滤 0-call/0-token/0-cost 及 `ts<=0` 记录；`<=14d` 走索引查询，`>14d` 走 per-profile 锁保护的 `last_msg_id` 增量水印（支持 DB 重建回退重置与首桶边界对齐） |
| `dashboard/agent_monitor_core/pricing.py` | 动态厂商归因与 v2 分层计价 | `RLock` + 原子写；v2 三层覆盖（`defaults < syncedCatalog < userOverrides/customModels`）与 v1 无损自动迁移；支持单行/全局重置与自定义模型/渠道增删；`resolve_vendor` 动态识别原厂商；`LOCAL` 强制零计费；`tiers` 按 `effectiveFrom` 排序；`PUT /pricing` 严格校验非有限/负值返 400 |
| `dashboard/agent_monitor_core/pricing_sync.py` | 价目与汇率显式同步引擎 | 零第三方依赖（纯标准库）、零后台静默网络；Layer 0 零网络直读 `~/.hermes/cache/openrouter_model_metadata.json`；Layer 1 汇率三源容灾（Frankfurter / jsDelivr / ExchangeRate-API）与多源价目（Models.dev / OpenRouter / LiteLLM / 自定义 HTTPS URL）；严格 SSRF 与重定向循环/次数/15 MiB 体积防护及 Diff 预览引擎 |
| `dashboard/agent_monitor_core/runtime_state.py` | 轻量控制面与连接器分类 | `runtime.db` 仅存 `approvals`/`traces`/`sandbox_logs`/`live_latencies`；`classify_connector` 严格收敛到 18 项有界 `CANONICAL_CONNECTORS`；`decide_approval` 仅接受 `approve`/`deny`；`wait_for_approval` 区分 `DONE`/`LOCK`/`TIMEOUT`；延迟统计采用抗长尾 P50 中位数 + 5 分钟上限过滤 |
| `dashboard/agent_monitor_core/store.py` | HUD 与多维成本查询引擎 | `weakref.finalize` 延迟安全关库（避免热切换竞态）；渠道漏斗返回 `totalChannels` + Top4/Other 聚合；`zRisk` 空态归零且高风险可准确触达 `ASK ZONE`；`activeApps`/`totalConnectors` 以有界规范目录为分母；`query()` 与 `session_badges` 有界 LRU 缓存；`get_project_costs` 复用未截断看板链全集；`get_pricing_usage_stats` 提供价目页用量与未定价模型发现 |
| `dashboard/plugin_api.py` & `dashboard/_build_meta.py` | FastAPI 24 路由桥接与热重载契约 | 将 `agent_monitor_core` 置于 `dashboard/` 并以 `<__name__>_core` 挂载，100% 接入 Hermes 原生 `source_digest` / `api_module_names` 分阶段热重载与失败回滚；AST 直读 `_build_meta.py` 免疫同秒 `.pyc` 缓存；`/health`、`/query`、`/live-pulse`、`GET/PUT /settings` 统一返回 `pluginVersion`、`apiVersion`、`backendBuild`、`serverUiBuild`、`loadedAt` 支撑前端四态握手 |

---

## 4. REST API 契约（24 个端点，挂载于 `/api/plugins/agent-monitor/*`）

- **健康与实时原位接口**：`GET /health`、`GET /live-pulse`、`GET /badges/kanban`、`GET /badges/sessions`
- **HUD 与会话明细**：`GET /query`、`GET /facets`、`GET /sessions/{session_id}`（支持可选 `?profile=` 严格隔离）
- **成本账本与效能诊断**：`GET /costs/summary`、`GET /costs/projects`、`GET /costs/profiles`、`GET /costs/kanban`、`GET /costs/sessions`（支持 `?hint=` 与 `?excludeCron=`）、`GET /costs/diagnostics`、`GET /workflows`、`GET /workflows/detail`
- **设置、定价同步与控制动作**：`GET /settings`、`PUT /settings`、`GET /pricing`、`GET /pricing/export`、`PUT /pricing`、`POST /pricing/sync/fx`、`POST /pricing/sync/catalog`、`POST /approvals/{task_id}/decision`、`POST /admin/import/hermes`

---

## 5. 构建、零重启热更新与跨机开发链路

- `npm run build:ui`（`scripts/build-ui.mjs`）：以 `plugin.yaml` 为唯一版本源校验五处版本声明，零时间戳确定性生成 `desktop/plugin.js`、`dashboard/dist/index.js` 与 `dashboard/_build_meta.py`（12 位 LF 归一化 `UI_BUILD`）。
- `npm run dev:reload`（`scripts/dev-reload.sh`）：构建 + 语法/准入校验 + 清理 `__pycache__` + 调用 Hermes 原生 `reconcile_desktop_halves`（写入 `.hermes-package.json`）+ 遍历所有 Profile 调用 `activate_plugin_now(in_process=False)` 实现零重启热生效。
- `scripts/dev-sync-windows.ps1`（仅驻留开发仓 `scripts/`，永不进入发布插件目录）：在 Windows Hermes Desktop 端通过 SSH 拉取 `desktop/plugin.js`，SHA-256 变化时原地覆写触发 Electron 1–2 秒自动热重载。
- `npm run install:hermes`（`scripts/install-hermes-plugin.sh`）：构建 UI、软链并启用全部 profiles、通过 Hermes 官方 `reconcile_desktop_halves` 与 `activate_plugin_now` 免重启激活。
- `npm run release`（`scripts/release-plugin.sh`）：构建 UI → Desktop 准入 lint → JS/Python 语法校验 → 本地官方 reconcile 与热激活 → 同步发布仓（清理旧根目录 `agent_monitor_core/` 并同步 `dashboard/agent_monitor_core/` 与 `pyproject.toml`）→ 执行 `check-plugin-spec.py`、`hermes plugins validate` 与完整 `pytest` 门禁。
