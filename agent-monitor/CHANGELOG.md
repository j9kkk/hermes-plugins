# Changelog

All notable changes to the **Agent Monitor** Hermes plugin are documented in this file.

## [1.9.0] - 2026-12-29

### Workflow Diagnostics, Profile Swimlane Flow, Scoped Cross-Profile Semantics & Pagination Performance
- **Workflow Diagnostics API & Cost Optimization Hints (`plugin_api.py`, `diagnostics_analytics.py`, `workflow_attribution.py`, `cost_analytics.py`, `06c2-waste.js`, `06c3-workflow.js`)**:
  - Exposed `/costs/diagnostics`, `/workflows` (sortable by rework, cost, rejections, recent), and `/workflows/detail` alongside session-level `hint` (`long_session`, `low_cache`) and `excludeCron` filters on `/costs/sessions`.
  - Added the Workflows ledger tab, Cost Optimization Hints diagnostic breakdown card, and direct jump-to-workflow/session workflows across the Cost Ledger.
- **Workflow Profile Swimlane Flow Visualization (`06c4-workflow-swimlane.js`, `06c3-workflow.js`, `02-styles.js`, `01-i18n.js`)**:
  - Added a dual-view Workflow Detail switcher (`[ Swimlane Flow | Task Breakdown Tree ]`, defaulting to Swimlane Flow for workflows with runs and automatically falling back to Tree view for 0-run workflows).
  - Implemented a zero-DOM-measurement pure layout engine (`buildWorkflowSwimlaneLayout`) rendering horizontal Profile swimlanes across a compressed logical vertical timeline, with automatic stacking of consecutive same-task/same-lane/same-tone runs, `>1h` idle gap dividers, a collapsible 0-run task strip, multi-case SVG handoff/rejection/DAG edge routing, unselected overview mode with click-to-focus progressive DAG disclosure, and a fixed side inspection drawer showing subtask jumps, related DAG tasks, run timelines, and strict `profile_excluded` redaction.
- **Scoped Cross-Profile Isolation vs Historical External Exclusion (`workflow_attribution.py`, `diagnostics_analytics.py`, `06c-cost-view.js`, `06c2-waste.js`, `06c3-workflow.js`)**:
  - Split unauthorized DB exclusions into `isolation` (local sibling profiles under the same `hermes_root`, detected with zero sibling filesystem probing or unauthorized DB connections) vs `external` (migrated host paths or deleted profiles, sanitized without leaking host paths).
  - Scoped `crossProfileIncomplete`, `externalIncomplete`, `externalExcludedLabels`, and `wf_evidence` strictly to workflows matching the active time window (including `profile_excluded` runs overlapped via authorized `kanban.db` timestamps) and to each individual workflow on `/workflows/detail`, eliminating false isolation banners after enabling `include_all_profiles: true`, on empty 24H windows, and on clean workflows.
  - Stratified `CrossProfileBanner` into an actionable isolation warning vs a neutral informational banner (`am-info-banner`) for historical external runs, and added `wfFresh` / `diagFresh` query-string guards so stale responses never trigger misleading banners after switching time ranges.
- **Dual-Reader Heartbeat Debounce, Indexed Scans & Instant Workflow Pagination (`sqlite_utils.py`, `raw_reader.py`, `kanban_evidence.py`, `store.py`, `diagnostics_analytics.py`, `cost_analytics.py`, `06g-page.js`, `06c1-cost-tabs.js`, `06c3-workflow.js`)**:
  - Introduced a shared lossless Kanban `contentStamp` across `RawHermesReader` and `KanbanEvidenceReader` that excludes `last_heartbeat_at` and `heartbeat` events (while tracking `tasks.project_id` and all substantive mutations), preventing background heartbeats from invalidating snapshots, ledgers, or paginated workflow caches.
  - Rewrote non-heartbeat `task_events` queries to hit SQLite partial index `idx_events_non_heartbeat`, optimized `sanitize_excerpt` fast-path (cutting 11-board cold reads from ~254 ms to <100 ms), added a dedicated `_ledger_cache` immune to `_analytics_cache` eviction, switched `cost_analytics.py` from `id(ledger)` to `ledgerCacheKey` + object identity checks, and added adaptive time-bucketed list caching for `/workflows`.
  - Added in-flight loading feedback, disabled pagination buttons, `filters.offset`-anchored page labels, scroll-to-top on page change, empty-page Prev recovery, controlled epoch-gated frontend workflow page caching (`wfPageCacheRef` + `lastLiveEventTickRef` guard) with deduplicated next-page prefetch, and removed the obsolete `/costs/kanban` fetch.

## [1.8.4] - 2026-12-28

### Gate-Mode Exact-Command Fallback Hardening & Fail-Closed Invalid-Input Guard
- **Full Verbatim Safe Preview & Exact-Action `rule_key` on Native Escalations (`__init__.py`)**:
  - Replaced all abbreviated or empty `{"action": "approve"}` fallback returns in `gate` mode (timeout escalation, `wait_error` escalation, and approval-store-unavailable fallback) with `_build_native_approval_fallback()`, which always renders the **full untruncated verbatim command** (plus optional `workdir`/`cwd`) and attaches a deterministic command-specific SHA-256 `rule_key` (`agent-monitor:<tool>:<24-hex>`) so native `[s]ession` / `[a]lways` grants stay strictly scoped to that exact action and never widen to unrelated commands on the same tool.
- **Fail-Closed Decline for Unpreviewable & Invalid Shell Inputs (`__init__.py`)**:
  - Expanded `_UNSAFE_DISPLAY_CTRL_RE` to catch carriage return (`\r`), C1 controls (`\x80-\x9f`, including 8-bit CSI `\x9b`), Arabic/zero-width/line-separator/BOM invisibles, and lone surrogates alongside C0 escapes and bidi overrides, without stripping leading/trailing control bytes before validation.
  - Changed oversized (`> 16 KiB`) or control/bidi-character high-risk commands in `gate` mode from returning an empty `approve` directive to **declining fail-closed** (`{"action": "block"}`) with `BLOCKED` sandbox and `lock` trace records.
  - Hardened shell command parsing (`_inspect_shell_command_input` & `_extract_safe_workdir`) so malformed or empty shell arguments (non-dict `args`, missing/null/whitespace-only command, non-scalar/boolean/NaN argv elements, NUL bytes, or unsafe/non-string `workdir`/`cwd`) are declined fail-closed in `gate` and `block` modes rather than silently bypassed or partially truncated.
- **Regression Tests (`tests/test_hooks_lifecycle.py`, `agent-monitor/tests/test_plugin.py`)**:
  - Added tests covering `gate` timeout escalation, `wait_error` escalation, store-unavailable fallback (verifying full multi-line command preview and exact-action `rule_key` scoping including `workdir`), oversized/control/CR/C1/bidi/empty decline, and malformed shell argument rejection.

## [1.8.3] - 2026-12-28

### Overlay Positioning, Settings UX, External Links, FX Default & Derived Dirty Tracking
- **Containing-Block-Aware Overlay & Modal Positioning (`03-state.js`, `04-charts.js`, `07-surfaces.js`, `06f-modals.js`, `02-styles.js`)**:
  - Added a zero-dependency fixed-frame coordinate probe (`measureFixedFrame` + `computeFixedTooltipPos` / `computeFixedBottomRightPos`) so chart hover/pinned tooltips across all 4 charts (`ThroughputChart`, `WorkerSparkChart`, `ConnectorHeatmapChart`, `CostTrendChart`) and the non-SDK Statusbar fallback popover align accurately inside Hermes Desktop's sidebar-offset / transformed route panes, keep vertical placement close to the hovered data point without covering the top header bar, prevent initial-render flash and shrink-wrap distortion, and re-clamp on resize.
  - Updated modal widths (`DialogShell`, `PricingImportModal`, `UnsavedNavModal`) from `94vw/92vw` to container-relative `100%` (`max-height: min(85vh, 100%)`) to prevent narrow-pane clipping.
- **Navigation Deduplication, Zero-Jitter Header & Unified Control Heights (`06g-page.js`, `06c-cost-view.js`, `04-charts.js`, `02-styles.js`, `01-i18n.js`)**:
  - Removed the redundant Settings gear toggle button and separator in the Settings page header (keeping `← Back to {view} · Plugin Settings` as the single explicit exit action), made the active Diagnostics version pill non-navigating, aligned Estimated Cost KPI highlight to the Cost Ledger view (hover-only cue on Live HUD) with identical box-model sizing and fixed `54px` header `min-height` to eliminate view-switch jitter, and deduplicated pinned chart tooltip close buttons to a single bottom-right Close button across all 4 charts.
  - Introduced `--am-ctrl-h: 26px` across `.am-input`, `.am-select`, `.am-ftabs`, `.am-btn`, `.am-rbtn`, `.am-gbtn`, and toolbar `.am-rinput` (plus `28px` `.am-vsw` alignment), top-aligned multi-row toolbars (`.am-pr-toolbar`, `.am-filters`), made sticky pricing table headers fully opaque over scrolling rows, and balanced the FX and Channel Multiplier cards into a symmetrical 3-row layout.
- **Desktop External Pricing Links (`03-state.js`, `06e-settings-pricing.js`, `06g-page.js`)**:
  - Added cross-platform `openExternalUrl(ctx, url)` routing Desktop official pricing `↗` links through `@hermes/plugin-sdk`'s `ctx.os.openExternal` (with clipboard copy + notice fallback when unavailable) while preserving native `<a target="_blank">` behavior in Web Dashboard.
- **Default FX Rate `7`, Compact FX/Toolbar Layout & Default `LIVE HUD + 24H` (`pricing_catalog.py`, `pricing.py`, `03-state.js`, `06e-settings-pricing.js`, `06g-page.js`)**:
  - Updated default `USD → CNY` FX rate to `7.0` via unified backend/frontend constants (`DEFAULT_USD_TO_CNY = 7`), automatically migrating unmodified `builtin` persisted/imported `pricing.json` entries while preserving manual or live-synced rates.
  - Shortened FX card copy/buttons and adjusted `.am-pr-top-grid` / `.am-pr-toolbar` / channel card header spacing to prevent button wrapping and orphan sort-dropdown wrapping.
  - Changed plugin initial defaults to `DEFAULT_VIEW = 'hud'` and `DEFAULT_RANGE = '24h'`.
- **Derived `A → B → A` Dirty-State Tracking (`06a-shared-ui.js`, `06e-settings-pricing.js`, `06g-page.js`)**:
  - Replaced sticky dirty flags across Guard/Surfaces and Model Pricing settings with baseline-isolated pure diff helpers (`areSettingsDraftsEqual`, `computePricingDiff`) using strict integer/float validation, `resetModels` vs `dirtyModels` meta preservation for synced/tiered models, and stable memoized row signatures so reverting edits (`A → B → A`) immediately clears unsaved-change banners and leave confirmations without risking background-refresh baseline drift.

## [1.8.2] - 2026-12-28

### Multi-Profile Gateway Isolation & Full-Command Disclosure
- **Context-Local `get_hermes_home()` Resolution (`paths.py`, `config.py`, `projects.py`, `__init__.py`, `plugin_api.py`)**:
  - Updated `resolve_active_profile_home()`, `resolve_hermes_root()`, `detect_active_profile_name()`, and `resolve_data_dir()` to resolve `hermes_constants.get_hermes_home()` dynamically instead of relying on process-wide `HERMES_HOME`.
  - Resolved `get_hermes_home()` inside every lifecycle hook and every FastAPI route handler, capturing the active profile's target `data_dir` and retention window synchronously before background writer enqueueing and maintaining per-profile config/store/session/approval caches so multiple profiles running on one Hermes gateway keep settings, audit logs, and command approvals strictly isolated.
  - Added end-to-end two-profile-on-one-gateway isolation tests covering hooks, background writer, guard policy enforcement, settings, analytics, and approval decisions.
- **Full-Command Handling Disclosure (`catalog.yaml`, `README.md`, `07-surfaces.js`)**:
  - Explicitly disclosed that full verbatim shell commands (up to 16 KiB) for pending `gate` approvals and native approval mirrors are stored locally in `<active_profile_home>/agent-monitor/runtime.db`, broadcast over Hermes's plugin event bus (`plugin.agent-monitor.approval.pending`) to connected clients, and shown in local Desktop OS notifications (`ctx.os.notify`); added active-profile filtering on Desktop OS approval notifications.

## [1.8.1] - 2026-12-28

### Profile Isolation, Approval Transparency & Desktop Shell Compliance
- **Per-Profile Storage Isolation & Opt-In Cross-Profile Analytics (`paths.py`, `config.py`, `sqlite_utils.py`, `projects.py`, `raw_reader.py`, `store.py`, `plugin_api.py`)**:
  - Updated `resolve_data_dir()` to default to `<active_profile_home>/agent-monitor` (instead of unwrapping to shared `~/.hermes/agent-monitor`), isolating `settings.json`, `pricing.json`, and `runtime.db` per active Hermes profile.
  - Scoped read-only analytics (`state.db`, `projects.db`, `kanban.db`) strictly to the active profile by default; added explicit opt-in `include_all_profiles: false` setting (`plugin.yaml`, `GET/PUT /settings`, and Settings UI) for broader cross-profile read-only analytics while keeping settings and approval decisions strictly isolated to the active profile (`profile`-scoped queries and decision checks in `runtime.db`).
- **Exact Command Display Before Approval & Notification-Only Native Mirrors (`__init__.py`, `runtime_state.py`, `plugin_api.py`, `hud_analytics.py`, `ui-src/*`)**:
  - Added schema v3 (`command`, `kind`, `profile` columns with automatic migration) in `runtime.db` so `gate` approvals store and display the **exact, verbatim, untruncated command** in a scrollable monospace block across the 3D Funnel callout, Live Tasks stream, and Statusbar popover before Approve/Deny.
  - Commands exceeding the exact-display ceiling (`16,384` chars) or containing terminal/bidi control characters automatically defer to Hermes native approval instead of truncating.
  - Marked Hermes `pre_approval_request` mirrors as `kind = 'native_mirror'` (strictly notification-only): removed dashboard Approve/Deny buttons on native mirrors, enforced HTTP `400` (`readOnlyMirror: true`) on `POST /approvals/{id}/decision` for mirrors, and synchronized mirror closure exclusively via `post_approval_response`.
- **Standard `windowControlsOverlay` Layout (`ui-src/03-state.js`, `06g-page.js`, `02-styles.js`)**:
  - Removed all Desktop shell DOM/CSS markup inspection (`[data-window-controls]`, `data-shell`, `data-window-controls-end`, `data-portal-sheet`, `--window-*`, `--portal-*`) in favor of standard `navigator.windowControlsOverlay` and plugin layout.

## [1.8.0] - 2026-12-25

### Security, Concurrency & Pricing Accuracy
- **Transactional Approval State Machine (`runtime_state.py`, `__init__.py`, `plugin_api.py`)**: Wrapped `decide_approval()` and `expire_approval()` in `BEGIN IMMEDIATE` with atomic `WHERE id = ? AND status = 'ASK'`, replay-safe `create_approval()`, and HTTP `409 Conflict` (`alreadyResolved: true`) on duplicate resolution; hardened `gate` mode to honor boundary operator decisions on timeout, fail safe on DB errors, log timeout sandbox audits, scope native approvals by `(session_id, pattern_key)`, and fix negation-safe approval keyword classification.
- **API & Sync Security Hardening (`plugin_api.py`, `pricing_sync.py`, `config.py`, `paths.py`)**: Enforced `Content-Type: application/json` (`415`), streamed `2 MiB` body cap (`413`), strict boolean validation (`400`), `:path`/note sanitization, and redacted 500/404 responses on mutating endpoints; blocked SSRF ambient proxy bypass (`ProxyHandler({})`) and DNS rebinding across redirects (`_PinnedHTTPSHandler` + per-flow pinned IP map) with bounded DNS & wall-clock timeouts; added ReDoS & empty-pattern rejection under `gate`/`block`, `process_manage` + list argv extraction, override-only `settings.json` persistence, and `high_risk_patterns` schema declaration.
- **Exact/Bare Model Pricing & Proxy Fidelity (`pricing.py`, `pricing_sync.py`, `raw_reader.py`)**: Resolved exact/bare catalog entries (returning matched `canonical`) before tightened family canonicalization so custom and synced models (`qwen3-max-custom`, `gpt-5-pro`, `glm-4-flash`, `claude-opus-4-9`) bill accurately; prevented paid localhost reverse proxies (`actual_cost_usd > 0` or cloud models) from being zeroed as `LOCAL`; fixed Bedrock cross-region IDs (`us.anthropic.*`), anchored `_O_MODEL_RE`, corrupt `pricing.json` `.bak` backups, and `userOverrides > customModels` precedence.
- **Cache & Watermark Integrity (`raw_reader.py`, `projects.py`, `store.py`, `plugin_api.py`)**: Eliminated in-place `_hud_cache` dict mutation, prevented transient SQLite lock errors from poisoning snapshot/tool/project caches, fixed long-window `messages` incremental double-counting (`BEGIN DEFERRED` + `id <= db_max_id` + deletion reset), upgraded `_stat_sqlite_pair` to a 5-tuple ignoring 0-byte WAL mtime jitter, and added defensive `PRAGMA table_info` schema introspection.

### Performance, Data Fidelity, UX & Accessibility
- **Zero-Deepcopy Pricing & Two-Stage Incremental Snapshots (`pricing.py`, `raw_reader.py`, `store.py`, `plugin_api.py`)**: Eliminated `copy.deepcopy` on snapshot cache hits and FX reads (`get_version()`, `get_fx_rate()`, `get_readonly_snapshot()`, pre-parsed tiers); split `RawHermesReader` into two-stage per-profile incremental caching (preserving cross-profile `parent_session_id` inheritance); added stat-keyed API config caching, non-blocking background pruning, `PRAGMA user_version = 2` DDL skip, fast `(ts, rowid)` ring-buffer pruning, PEP 562 lazy core exports, and bounded LRU query caches.
- **Unified Metrics & Kanban Accuracy (`store.py`, `projects.py`, `runtime_state.py`)**: Standardized `cachePct`/`cacheHitPct` on prompt cache hit rate across all 6 endpoints; eliminated future zero buckets on `live`/`15m` cost series; switched `pricedCoveragePct` to `pricingMatched`; separated `byModel.reasoningTokens`; fixed Kanban cycle traversal, task/session `q` search, post-filter totals, single-pass rounding, and multi-level intermediate card badges; added `(profile, pid)`/`(profile, sid)` isolation, profile-named project preservation, JS-convention `?tzOffsetMin=` local midnight on `/live-pulse`, and SQL `LIKE` escaping.
- **High-FPS 3D Funnel, Memoized Charts & Full A11y/i18n (`ui-src/*`)**: Removed per-frame `getComputedStyle`/`getBoundingClientRect`/`backdrop-filter` overhead in `Funnel3D` (event-driven `MutationObserver` theme cache, `ResizeObserver`, DPR cap `2`, 4-bucket shared gradients, `$funnelSpin` drag isolation); moved tooltips to `$chartTip` atom with `memo` charts & delegated heatmap; added visibility-gated polling, throttled `$facetsEventTick`, memoized `PricingModelRow`, paginated Sync Diff & `/costs/sessions` (`limit=50&offset`), accessible `DialogShell` focus traps, `:focus-visible`, descending `@media`, Web `ctx.onEvent`/fallback parity, and 100% EN/ZH parity with 0 dead keys.

### Architecture, Build & Automated Test Suite
- **Flat Backend & Frontend Modularization**: Split `store.py` (2,383 → 420 LOC facade + `analytics_common`, `cost_analytics`, `kanban_analytics`, `hud_analytics`), `pricing.py` (1,996 → 1,032 LOC + `pricing_catalog`, `pricing_normalize`), shared `sqlite_utils.py`, and split `ui-src/06-page.js` (4,897 LOC) into `06a-shared-ui.js`..`06g-page.js` while keeping zero third-party dependencies and full Hermes hot-reload compatibility.
- **Dual Build Fingerprints, Unified Scripts & 81 Automated Tests**: Split `SERVER_DESKTOP_UI_BUILD` and `SERVER_WEB_UI_BUILD` in `scripts/build-ui.mjs`; consolidated shell scripts into `scripts/lib-hermes.sh` & `scripts/run-pytest.sh`; fixed `scripts/release-plugin.sh` to enforce both Python pytest (58 tests across 8 suites) and zero-dependency Node UI tests (23 tests across 4 suites) via `npm test` before publishing.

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
