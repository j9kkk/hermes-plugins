# Changelog

All notable changes to the **Agent Monitor** Hermes plugin are documented in this file.

## [1.7.1] - 2026-12-24

### Architecture & Contract Hardening
- **Shared Core Primitives (`agent_monitor_core/paths.py`)**: Consolidated `PLUGIN_VERSION`, `API_VERSION = 2`, path resolution (`resolve_hermes_root` / `resolve_data_dir`), finite numeric coercion (`safe_float` / `safe_int`), unified workspace normalization, and session title sanitization into a single module shared across all backend components.
- **API Handshake & Strict Validation (`dashboard/plugin_api.py`, `config.py`, `pricing.py`)**: Exposed top-level `pluginVersion` and `apiVersion: 2` on `/health`, `/query`, `/live-pulse`, and `GET/PUT /settings` for frontend drift detection; added strict 400 validation for non-object JSON, negative/NaN/Inf values, invalid regexes, and illegal approval decisions; switched settings and pricing persistence to `RLock`-guarded PID+UUID atomic writes.
- **Bounded 18-Connector Catalog (`runtime_state.py`)**: Replaced unbounded tool-name connector expansion with a canonical 18-connector taxonomy (`CANONICAL_CONNECTORS`) so `activeApps / totalConnectors` stays bounded and meaningful.
- **Decoupled Frontend State Machine & Lean Web Bundle (`ui-src/`, `scripts/build-ui.mjs`)**: Replaced shared `offlineMsg` with per-resource request states (`idle`/`loading`/`ready`/`error` + `reqId` race guard) using `Promise.allSettled` across Settings, Cost Ledger, and native badges; stripped Desktop-only surface components (`07-surfaces.js`) from the Web Dashboard IIFE build.

### Fixed (Security, Pricing & Data Fidelity)
- **Strict Zero-Cost `LOCAL` Inference**: Forced `LOCAL` endpoints (`localhost`, `127.0.0.1`, `127.0.1.1`, `[::1]`, `host.docker.internal`, `.local`, `ollama/`, `lmstudio`) to resolve to `$0.00` cost and `$0.00` cache savings in both `PricingEngine` and `RawHermesReader` (overriding stale raw `actual_cost_usd`).
- **Model Pricing Edge Cases**: Fixed canonicalization and rate matching for `grok-4-fast`, Ollama/OpenRouter colon tags (`:32b`, `:free`, `:0`), Bedrock dot+colon IDs, and out-of-order `tiers` (`effectiveFrom` sorting); returned accurate `recalc.unmatched` counts on `PUT /pricing`.
- **Approval State Machine Safety**: Restricted `decide_approval` / `POST /approvals/{id}/decision` strictly to `'approve'` and `'deny'` (400 on invalid values) and ensured `wait_for_approval` returns `'timeout'` on both deadline expiration and `TIMEOUT` status (never auto-approving).
- **Raw Reader Isolation & Resilience (`raw_reader.py`)**: Filtered 0-call/0-token/0-cost SMU ghost rows and `ts <= 0` records; isolated cross-profile sessions sharing identical `session_id` via `(profile, sid)` keys while preserving cross-profile `parent_session_id` ancestor inheritance; preserved prior cache snapshots on transient `sqlite3.Error`; aligned long-range first-bucket boundaries and reset incremental watermarks when `db_max_id < last_id`.
- **Latency & Metric Accuracy**: Switched observed latency aggregation to outlier-resistant P50 median with a 5-minute ceiling, cleaned noisy `[ASYNC DELEGATION...]` / `@file:` / `(~home)` session titles, and ensured `retention_days = 0` still maintains bounded `runtime.db` ring-buffer caps.

### Fixed (Frontend UX, Charts, Layout & Bilingual Polish)
- **Isolated Settings & Statusbar Recovery**: Prevented `/settings` 404 from cascading onto `/pricing` or being wiped by concurrent `/query` 200 responses; protected unsaved Settings drafts with `isDirty` against live push refreshes; disabled Save buttons until valid/dirty; wired Retry to reload Settings; added `/live-pulse` 404 fallback to `/query?range=24h` and explicit offline diagnostics in the Statusbar popover.
- **Charts, Funnel & Responsive Layout**: Removed the hardcoded 34% red top band on `ThroughputChart` in favor of highlighting real `asked`/`blocked` hazard buckets; added `totalChannels` and Top-4 + `Other` channel aggregation with nowrap headers in `Funnel3D`; added `scrollbar-gutter: stable` and KPI range badges to eliminate topbar layout shift and cross-view confusion; unified `formatMoney` / `formatCount` / `sanitizeDisplayTitle`.
- **Complete EN/ZH Bilingual Parity**: Consolidated 276 aligned EN/ZH i18n keys with placeholder parity, updated Settings terminology and 404 troubleshooting paths, and fixed static child arrays in `06-page.js` to use `jsxs()`.

### Removed
- Deleted obsolete `agent_monitor_core/importers.py` (`sync_all_hermes_data`) and the deprecated `normalize_provider` alias.
- Removed unused legacy short CSS variable aliases (`--bg`, `--orange`, etc.), legacy `CLAUDE`/`GPT`/`GEMINI` bucket keys, dead `hostThemeTick` and `providerColors` state/props, and fixed `repaintKanbanBadges` disposer leaks.

## [1.7.0] - 2026-12-24

### Architecture & Raw Source-of-Truth Fidelity
- **Zero-Duplication Direct Read-Only Engine (`raw_reader.py`)**: Removed the duplicate historical `telemetry.db` ledger. All sessions, token metrics, costs, projects, and Kanban chains are now read directly from Hermes's native `state.db`, `projects.db`, and `kanban.db` strictly in `?mode=ro` with per-file `(mtime, size)` stat caching, indexed `<=14d` `messages` lookups, and in-memory `last_msg_id` incremental watermarks for long ranges.
- **Tiny Decoupled Runtime Control Plane (`runtime_state.py`)**: Moved ephemeral cross-process `gate` approvals, live Command Guard sandbox logs, live Decision Traces, and real observed latencies into a compact `runtime.db` (~100 KB vs 48 MB), completely isolated from historical cost ledgers.
- **Strict Raw Data Semantics**: Preserved the full 6-column `session_model_usage` primary key (including `billing_base_url` and `billing_mode`) to eliminate silent row overwrites; stopped inflating `0`-call sessions to `1`, duplicating session `tool_call_count` across model rows, fabricating `140ms` historical connector latencies or synthetic LLM latencies, and equally splitting multi-model Kanban costs.

### Added
- **Standalone Plugin Settings View (`SETTINGS`)**: Consolidated **Guard & Approvals** (`observe` / `gate` / `block` policy, timeout, fallback action, live regex editor with validation, log retention), **Model Pricing & FX** (live dynamic recalculation + add custom model), and **Surfaces & Data Source Diagnostics** into a dedicated top-level Settings page backed by `GET/PUT /settings` (`<data_dir>/settings.json`).
- **Dynamic Original Vendor Attribution (`resolve_vendor`)**: Replaced fixed 5-bucket heuristics with dynamic vendor resolution from raw `model`, `billing_base_url` (accurate `LOCAL` detection), and `pricing.json` (`DEEPSEEK`, `GOOGLE`, `OPENAI`, `ANTHROPIC`, `MINIMAX`, `ZHIPU`, `XIAOMI`, `QWEN`, `MOONSHOT`, `XAI`, `LOCAL`, etc.), with clickable vendor filtering, deterministic theme-aware colors, and dynamic `facets.providers` dropdowns.

### Fixed
- Fixed live hook `queue.Full` overflow leaking `unfinished_tasks` without `task_done()`.
- Fixed custom model `provider` and `note` fields being dropped on `PUT /pricing`, unobserved `connAvgLatencyMs` rendering as `nullms`, hardcoded `ASK BEFORE RISKY` / `LIVE` badges across modes and historical ranges, and stale pre-1.7.0 Sync/Pricing UI copy.

## [1.6.1] - 2026-12-24

### Architecture & Performance
- **100% Embedded Hermes-Native Architecture**: Removed legacy standalone external Node.js server, external HTTP proxy forwarding (`endpoint` / `AGENT_MONITOR_URL`), loopback Ollama HTTP probing (`127.0.0.1:11434`), `ctypes`/OS memory-load probing, legacy `config.json`, and unused admin routes (`/admin/reset`, `/admin/recalculate-costs`) — achieving zero network calls, zero hardware probes, and a single canonical SQLite WAL backend configured via Hermes native settings.
- **Incremental Watermark Sync (`sync_watermarks`)**: History and Kanban importers now skip unmodified SQLite sources, read only changed sessions and newer messages outside `store._lock`, and commit in short atomic transactions.
- **Modular UI Source & Deterministic Builder**: Split monolithic `desktop/plugin.js` into 7 focused modules under `ui-src/` compiled by `scripts/build-ui.mjs` into both `desktop/plugin.js` (ESM) and `dashboard/dist/index.js` (IIFE).
- **Zero-Overhead Background & Clock Performance**: Isolated `LiveClock` to stop 80ms Classic HUD ticks from re-rendering the entire page, paused `Funnel3D` `requestAnimationFrame` when the tab is hidden, cached `/badges/kanban`, `/badges/sessions`, and `get_kanban_chain_costs()` by SQLite `PRAGMA data_version`, added bounded LRU caps for in-memory hook maps, and added configurable `retention_days` log pruning.

### Fixed
- **Multi-Process ID Safety**: Replaced in-memory `TASK #seq` IDs with globally unique `t-<ts>-<rand>` IDs to prevent silent row overwrites across concurrent profiles, CLI sessions, and Kanban workers.
- **Auxiliary Double-Counting & Approval Protection**: Reconciled live `main` and `aux` records separately (`record_kind`) and strictly excluded `status = 'ASK'` / `record_kind = 'approval'` rows from history cleanup.
- **Ghost Pending Approvals Eliminated**: Resolved timed-out `gate` tasks via `expire_approval()` and enforced a 15-minute TTL on active `ASK` queries so interrupted CLI approvals never leave permanent red alerts.
- **Tiered Pricing Edit Fix**: Tracked dirty models in the Official Pricing editor and sent `clearTiers: true` for user-edited rows so custom rate edits always take effect.
- **First-Time & International UX**: Added `EN / 中文` bilingual i18n (auto-detected with instant toggle), enabled real-time event refreshes across all relative ranges (`7d`, `24h`, `all`, etc.), separated non-Big-3 cloud models into `OTHER` instead of `LOCAL`, added clear `AM` branding + offline indicator on the statusbar chip, and provided a 3-step 404 troubleshooting checklist.

## [1.6.0] - 2026-12-24

### Added
- **Statusbar Live Cost & Approval Chip (`STATUSBAR_AREAS.right`)**: Always-visible bottom-bar chip showing today's spend, focused-session spend, and pending approval badge (`ASK N`), with a click-to-open quick HUD popover supporting inline Approve/Deny, USD/CNY toggle, sync, and direct jumps to Live HUD / Cost Ledger.
- **Native Kanban Card Cost Badges (`KANBAN_CARD_AREAS.badges`)**: Paints color-graded per-card and recursive chain cost (`⛓ $X.XX`) plus token badges directly onto Hermes native Kanban board cards with rich plain-text tooltips.
- **Sidebar Session Row Cost Tags (`SESSION_ROW_AREAS.trailing`)**: Displays compact monospace spend or `ASK` indicators on sidebar conversation rows.
- **Command Palette Shortcuts (`PALETTE_AREA`)**: Added ⌘K commands to open Live HUD, open Cost Ledger, toggle USD/CNY currency across all surfaces, and sync Hermes history/Kanban.
- **Real-Time Event Broadcast Bridge (`agent_monitor_core/events.py`)**: Uses Hermes's public `broadcast_plugin_event` API (400ms throttled for telemetry updates, immediate for `approval.pending` / `approval.decided`) paired with Desktop `ctx.onEvent` subscriptions and native OS notifications (`ctx.os.notify`) when approvals arrive while unfocused.
- **Lightweight Native-Surface Endpoints**: Added `GET /live-pulse`, `GET /badges/kanban`, and `GET /badges/sessions` in `dashboard/plugin_api.py` and `TelemetryStore`, plus `show_statusbar_chip`, `show_kanban_badges`, and `show_session_badges` toggles in `plugin.yaml`.

## [1.5.2] - 2026-12-24

### Added
- Unified configuration loader (`agent_monitor_core/config.py`) supporting Hermes native plugin settings (`ctx.get_config` / `config.yaml -> plugins.entries.agent-monitor.settings`) alongside `config.json` and environment variable overrides (`AGENT_MONITOR_*`).
- Expanded official model pricing catalog (`pricing.py`) to cover mainstream Anthropic (Claude 3.5/3.7/4.x/4.5/Haiku), OpenAI (GPT-4o/4.1/5/5-mini/5-nano/o3/o4-mini), Google (Gemini 2.0/2.5/3), DeepSeek (V3/R1), Qwen3, Kimi K2, GLM-4.x, and Grok 3/4 models.
- Configurable `data_dir`, `project_aliases`, and `ignored_workspaces` fields in `plugin.yaml` `config_schema` and first-run empty-state onboarding banner in the Desktop/Web UI.

### Fixed
- Resolved arbitrary Git repository roots (`git_repo_root`) and common developer workspace directories (`code`, `dev`, `src`, `workspace`, `git`, `github`, `gitlab`) into canonical projects so external users outside `/projects/` see populated project filters, HUD cards, and Cost Ledger project tables.
- Fixed `TelemetryStore.recalculate_all_costs()` so unmatched models preserve their existing `cost_usd` (e.g. Hermes `actual_cost_usd`) instead of overwriting costs with `0.0`.
- Aligned all 11 live hooks in `__init__.py` to report the active profile tag (`hermes:<profile>`), record five-bucket token costs for `post_auxiliary_call`, forward explicit `actual_cost_usd`, and stop hardcoding `CLAUDE` on `pre_approval_request`.
- Removed personal project aliases and private path rules from core modules; added Windows drive-prefix path handling, cross-platform macOS/Windows memory detection, Web Dashboard subpath (`__HERMES_BASE_PATH__`) API prefix support, guarded `localStorage` access, approval button double-click protection, pricing save error recovery, and `ctx.onDispose` style cleanup.

## [1.5.1] - 2026-12-24

### Fixed
- Filtered top workspace selector facets (`/api/facets`) and HUD funnel top-workspace cards strictly to canonical projects (`project != ''`), excluding non-project workspaces such as `~home`, `~profile:*`, `.hermes`, `desktop`, and `local`.
- Enriched project selector options and funnel cards with registered Hermes project display names while preserving canonical project key filtering.

## [1.5.0] - 2026-12-23

### Added
- Built-in zero-dependency embedded Python backend (`agent_monitor_core/`) using SQLite WAL mode, official pricing engine, cross-profile project registry, and automatic read-only Hermes history & Kanban board importers.
- Out-of-the-box experience after Git install: no separate Node.js server or background daemon is required (`endpoint` now defaults to `""` for embedded mode, while retaining optional external HTTP forwarding via `AGENT_MONITOR_URL`).
- Cross-process SQLite WAL approval gating in `gate` mode and route-level exception protection in `dashboard/plugin_api.py`.

## [1.4.1] - 2026-12-23

### Added
- Standardized plugin presentation assets for Hermes Market & Desktop: 2:1 cover banner (`assets/banner.webp`) and 4 sanitized UI screenshots (`assets/screenshots/*.png`).
- Upgraded `plugin.yaml` to `manifest_version: 2` with `requires_hermes: ">=1.0.1"`, `license: MIT`, explicit capability declarations, and `config_schema`.
- Added `catalog.yaml` aligned with `NousResearch/hermes-agent/plugin-catalog` schema (banner, screenshots, disclosure, known issues, and capabilities).
- Expanded `README.md` with visual showcase, indicator guide, configuration reference, and Admission Rule #13 Data & Permissions disclosure.

### Fixed
- Disabled `setuptools` flat-layout package auto-discovery in `pyproject.toml` (`[tool.uv] package = false`) and clarified 404 API bridge hints.

## [1.4.0] - 2026-12-22

### Added
- Crisp SVG charts across Throughput, Model Mix, and Cost Trend with interactive hover and click-to-pin tooltips in Hermes Desktop & Web Dashboard.

## [1.3.0] - 2026-12-21

### Added
- Dual-perspective 3D Fiber Funnel (Work Flow / Token Funnel) in the HUD view.
- Multi-dimensional Cost Ledger views: cross-profile Projects, Profiles, Kanban Chains (with shared-session deduplication), Sessions drill-down, and Official Pricing table.
- Unified **Agent Monitor** branding across Desktop, Web Dashboard, and standalone server.

## [1.2.0] - 2026-12-20

### Added
- Adopted Hermes Desktop native theme tokens (`--ui-*`) with seamless **Hermes Dark**, **Hermes Light**, and **Classic HUD** theme switching.

## [1.0.0] - 2026-12-19

### Added
- Initial release with 11 Hermes Agent lifecycle hooks, five-bucket token tracking (`input`, `output`, `cache_read`, `cache_write`, `reasoning`), FastAPI `dashboard/plugin_api.py` bridge, and native Desktop/Web Dashboard panes.
