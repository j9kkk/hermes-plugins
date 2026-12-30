# Agent Monitor (`v1.9.0`)

Real-time AI Agent telemetry HUD and multi-dimensional cost ledger for **Hermes Agent**, **Hermes Web Dashboard**, and **Hermes Desktop**. Observe live LLM calls, five-bucket token accounting, 3D work/token funnels, sandbox command audits, and project/Kanban cost attribution from a single native Hermes pane.

![Agent Monitor cover banner](assets/banner.webp)

[Changelog](CHANGELOG.md) · [Architecture](docs/ARCHITECTURE.md) · [MIT License](LICENSE)

---

## Screenshots

Screenshots use sample data across four demo workspaces (`hermes-core`, `web-portal`, `data-pipeline`, `docs-engine`).

### Live Telemetry HUD (Hermes Dark Theme)

Real-time host health, dual-zone throughput (`AUTO ZONE` vs `ASK ZONE`), interactive 3D hyperboloid Work Funnel, live approval callout, task stream, and multi-provider Model Mix:

![Live Telemetry HUD in Hermes Dark theme](assets/screenshots/01-live-hud-dark.png)

### Classic Cyber-HUD & Token Funnel Perspective

Switch between **Work Flow** and **Token Funnel** perspectives in the 3D funnel to inspect prompt cache hit ratio, five-bucket token composition (`Cache Read`, `Uncached Input`, `Output`, `Reasoning`), unit cost per 1M tokens, and top models:

![Classic HUD theme showing 3D Token Funnel view](assets/screenshots/02-classic-hud-token-funnel.png)

### Multi-Dimensional Cost Ledger (Projects & Model Breakdown)

Track 30-day spend trends, prompt cache savings, Kanban chain totals, daily burn rate, official list-price breakdown across providers, and cross-profile project totals with USD / CNY switching:

![Multi-dimensional Cost Ledger in Hermes Dark theme](assets/screenshots/03-cost-ledger-projects.png)

### Kanban Task Chains & Hermes Native Light Theme

Full native **Hermes Light** theme support with expandable Kanban task chains showing parent/child cards, linked sessions, shared-session deduplication, and per-profile role cost split:

![Kanban Task Chain cost attribution in Hermes Light theme](assets/screenshots/04-cost-kanban-light.png)

---

## Core Features

- **11-Hook Lifecycle Telemetry (`__init__.py`)**: Captures session start/end, LLM requests/responses, five-bucket token metrics (`input`, `output`, `cache_read`, `cache_write`, `reasoning`), auxiliary calls, API errors, tool invocations, and native approval events.
- **Interactive 3D Work & Token Funnel**: Pure Canvas 3D doubly-ruled fiber hyperboloid with drag-to-rotate, live particle pulses, Work Flow vs Token Funnel toggle, and central Approval Gate callout.
- **Three-State High-Risk Command Policy**: Run in non-blocking `observe` mode by default, or switch to `gate` (live operator approve/deny showing the exact verbatim command — declining oversized `> 16 KiB`, malformed/empty, or control/bidi-character commands fail-closed, and escalating timeouts or store-unavailable fallbacks with the full safe command preview plus an exact-action SHA-256 `rule_key`, while keeping native approval mirrors strictly notification-only) or `block` (immediate deny with sandbox audit log).
- **Multi-Dimensional Cost Ledger (USD / CNY)**:
  - **Projects**: Project-level aggregation scoped to the active profile by default (with opt-in `include_all_profiles` cross-profile analytics).
  - **Profiles**: Spend distribution by Hermes agent profile (`default`, `research`, `devops`, etc.).
  - **Workflows & Profile Swimlane Flow**: End-to-end Kanban workflow attribution and rework diagnostics (`/costs/diagnostics`, `/workflows`, `/workflows/detail`) with a dual-view detail pane (`Profile Swimlane Flow` showing horizontal Profile lanes × vertical logical timeline, auto-stacked consecutive runs, `>1h` idle dividers, progressive DAG disclosure & inspection drawer, plus the full `Task Breakdown Tree`), scoped cross-profile isolation vs historical external exclusion notices, and instant cached/prefetched pagination.
  - **Sessions**: Per-session call timeline drill-down with one-click jump back to the native Hermes conversation.
- **Standalone Plugin Settings (`SETTINGS`)**:
  - **Guard & Approvals**: Switch between `observe`, `gate`, and `block`, customize approval timeout, fallback action, log retention, and high-risk shell regex patterns with live validation.
  - **Model Pricing & FX**: Layered v2 pricing (`defaults < synced < user overrides & custom models`), custom USD/CNY rate & channel multipliers, unpriced model discovery from Hermes history, instant search/filter/multi-column sorting, sticky headers, CNY preview, JSON import/export, and explicit opt-in online sync for FX & model catalogs (defaulting to official vendor rates from Models.dev) with tabular Diff preview confirmation.
  - **Surfaces & Data Sources**: Toggle native Desktop surfaces, configure project aliases/ignored workspaces, and inspect direct read-only raw DB diagnostics.
- **Three Surfaces, Zero External Services & Zero Ledger Duplication**:
  - **Direct Read-Only Analytics (`dashboard/agent_monitor_core/raw_reader.py`)**: Reads Hermes's native `state.db`, `projects.db`, and `kanban.db` strictly in `?mode=ro` with per-file stat caching and dynamic original-vendor resolution — zero duplicate historical database.
  - **Lightweight Runtime Control Plane (`dashboard/agent_monitor_core/runtime_state.py`)**: Stores only ephemeral cross-process `gate` approvals, live Command Guard sandbox logs, live Decision Traces, and observed hook latencies in a compact `runtime.db`.
  - **Hermes Desktop (`desktop/plugin.js`)**: Native ESM plugin built exclusively on `@hermes/plugin-sdk` and React.
  - **Hermes Web Dashboard (`dashboard/dist/index.js`)**: Auto-synced IIFE bundle using `window.__HERMES_PLUGIN_SDK__`.
  - **Dashboard API (`dashboard/plugin_api.py`)**: FastAPI `APIRouter` serving direct raw-DB analytics and `GET/PUT /settings` (reusing Hermes authentication so remote SSH hosts work out-of-the-box from local Desktop), with zero background network calls and native Hermes zero-restart hot-reload.

---

## Get Started

No external server or extra packages are required — Agent Monitor reads your existing Hermes `state.db`, `projects.db`, and Kanban boards directly in read-only mode (`?mode=ro`) on first open, with zero historical ledger duplication.

### Install via Hermes CLI

```bash
hermes plugins install j9kkk/hermes-plugins#agent-monitor
```

Or with the full GitHub directory URL:

```bash
hermes plugins install https://github.com/j9kkk/hermes-plugins/tree/main/agent-monitor
```

Enable the plugin if not automatically enabled:

```bash
hermes plugins enable agent-monitor
```

### Install & Zero-Restart Updates via Hermes Desktop (Local & Remote SSH)

1. Open **Settings -> Plugins -> Install from Git** (or install directly from **Hermes Market** once listed).
2. Enter the branch-tracking URL `https://github.com/j9kkk/hermes-plugins/tree/main/agent-monitor` (or `j9kkk/hermes-plugins#agent-monitor`) — avoid pinning a 40-character commit SHA so one-click Git updates stay enabled.
3. Select **Agent** and/or **Desktop** targets, then open **Agent Monitor** from the sidebar — live telemetry and your historical cost ledger appear immediately. When connected to a remote Hermes server over SSH, the Desktop UI queries the remote host's embedded `dashboard/plugin_api.py` over Hermes's authenticated connection.
   - **Not visible in the sidebar after installing on a new machine / remote backend?** Because Agent Monitor is a unified **Agent + Desktop** package, Hermes Desktop loads its local desktop half (`~/.hermes/desktop-plugins/agent-monitor/`, marked by `.hermes-package.json`) as **disabled by default (opt-in)** under Hermes's security posture (`GHSA-mcfc-hp25-cjv7`). If you installed via CLI, installed only the **Desktop** target, or connected a new Desktop client (macOS / Windows / Linux) to a remote backend that already has the Agent half installed, open **Library / Capabilities -> Plugins** (or **Hermes Market -> Plugins**) and toggle the **Desktop** switch on for **Agent Monitor** once (if it is not listed yet, run `⌘K` / `Ctrl+K` -> `Reload desktop plugins`). Hermes persists this choice locally across restarts and updates.
   - **Using multiple Hermes profiles?** Hermes enforces per-profile `plugins.enabled` consent for backend plugin APIs. While the Desktop UI entry is global, opening Agent Monitor while focused on a secondary profile requires installing and enabling `agent-monitor` for that profile via CLI (`hermes --profile <name> plugins install agent-monitor && hermes --profile <name> plugins enable agent-monitor`) or in Desktop via **Plugins -> `+` -> Install from Git** using `j9kkk/hermes-plugins#agent-monitor` targeting that profile.
4. **Updating without restarting Hermes Gateway**:
   - Updating the plugin via **Settings -> Plugins -> Update** (or `hermes plugins update agent-monitor`) hot-reloads the backend hooks and `dashboard/plugin_api.py` automatically — **no Hermes Gateway restart is required**.
   - **Web Dashboard**: If the UI bundle changed, Agent Monitor shows a gentle top banner with **Reload Page** to load the latest frontend bundle.
   - **Hermes Desktop**: On the same machine, click **Use vX in the app** in Settings -> Plugins (or press `Ctrl+K` -> `Reload desktop plugins`). When Desktop runs on a separate machine over SSH, update the Desktop target copy as well. You can verify both ends match at a glance in **Settings -> UI Surfaces & Data Sources** (`UI vX (uiBuild) · API vY (backendBuild)`).

---

## Reading the Interface

- **LIVE HUD / COST Ledger / SETTINGS**: Switch between live operational telemetry (`LIVE HUD`), historical cost analytics (`COST 成本账本`), and plugin configuration (`SETTINGS 插件配置`) from the top bar, statusbar popover, or `⌘K` command palette.
- **Time Range & Facets**: Filter by `LIVE` (rolling 15m stream), `15m`, `1h`, `6h`, `24h`, `7d`, `30d`, `ALL`, or custom timestamps, combined with Project, dynamic Original Vendor (`DEEPSEEK` / `GOOGLE` / `OPENAI` / `ANTHROPIC` / `MINIMAX` / `ZHIPU` / `LOCAL` / ...), Model, Agent profile, and full-text search.
- **Theme & Currency**: Cycle between **Hermes Dark**, **Hermes Light**, and **Classic HUD** themes, and toggle currency display between **USD ($)** and **CNY (¥)**.
- **Approval Callout (`ASK` status)**: In `gate` mode, commands matching configured high-risk patterns appear at the top of Live Tasks and beside the 3D funnel core with **Approve** and **Deny** actions.

---

## Configuration

Configure defaults via Hermes native plugin settings (`plugin.yaml` `config_schema` / `~/.hermes/config.yaml`), with optional environment variable overrides:

| Setting | Env Override | Default | Description |
| --- | --- | --- | --- |
| `data_dir` | `AGENT_MONITOR_DATA_DIR` | `<active_profile_home>/agent-monitor` | Per-profile storage directory for `settings.json`, `pricing.json`, and lightweight `runtime.db` |
| `include_all_profiles` | — | `false` | Opt-in toggle to aggregate read-only analytics across all local Hermes profiles under `~/.hermes/profiles/*` (settings and approval decisions always remain isolated to the active profile) |
| `approval_mode` | `AGENT_MONITOR_APPROVAL_MODE` | `observe` | High-risk command policy: `observe` (read-only), `gate` (interactive approval), or `block` (deny) |
| `approval_timeout_ms` | — | `25000` | Wait timeout in `gate` mode (ms); kept strictly below Hermes's 30s hook limit |
| `on_timeout` | — | `escalate` | Action on `gate` timeout: `escalate` (defer to Hermes native approval), `allow`, or `block` |
| `retention_days` | — | `90` | Retention window in days for live traces, sandbox audit logs, and observed latencies in `runtime.db` (`0` disables age-based pruning while still enforcing bounded ring-buffer caps; raw Hermes history is never modified) |
| `high_risk_patterns` | — | Built-in defaults | Regular expressions matching destructive shell commands (recursive force deletes, force pushes, unsafe permission changes, piped remote shell scripts, etc.) |
| `show_statusbar_chip` | — | `true` | Show the live cost/approval chip and quick popover in the Hermes Desktop status bar |
| `show_kanban_badges` | — | `true` | Paint per-card and chain cost/token badges on native Hermes Kanban board cards |
| `show_session_badges` | — | `true` | Show compact per-session cost or pending approval tags on sidebar session rows |

---

## Data, Network & Permissions (Disclosure)

Before installing, please review what this plugin reads, stores, and communicates with:

- **Per-Profile Isolation & Direct Read-Only Analytics**: Resolves the active profile dynamically via `hermes_constants.get_hermes_home()` inside every hook and API request (never falling back to launch-profile `HERMES_HOME` across profiles on multi-profile gateways). Analytics read only the active profile's native `state.db`, `projects.db`, and `kanban/boards/*/kanban.db` strictly in read-only mode (`?mode=ro`) by default — zero duplicate historical `telemetry.db` is created. Broader cross-profile read-only analytics require explicit opt-in (`include_all_profiles: true`). Only `settings.json`, `pricing.json`, and a tiny `runtime.db` (pending/historical `gate` approvals, live Decision Traces, Command Guard sandbox logs, and real observed latencies) are persisted under `<active_profile_home>/agent-monitor`, keeping settings, audit logs, and command approval decisions strictly isolated per profile. The plugin sends **zero background/startup network requests**, **zero telemetry**, **no local HTTP probes**, and **no OS hardware/memory probing**. Optional pricing & FX sync (`POST /pricing/sync/fx` and `POST /pricing/sync/catalog`) runs strictly when manually triggered by the operator in Settings, making explicit HTTPS requests to public no-key endpoints (Frankfurter ECB / jsDelivr Currency API / ExchangeRate-API for FX; Models.dev by default / OpenRouter / LiteLLM / user-specified public HTTPS URL with SSRF, redirect, and 15 MiB size protection) with tabular Diff preview before applying.
- **Full-Command Handling (Storage, Client Broadcasts & OS Notifications)**: In optional `gate` mode and for notification-only Hermes native approval mirrors (`pre_approval_request`), the **full verbatim shell command** (up to 16 KiB; larger commands, malformed/empty inputs, or commands containing terminal/CR/C1/bidi control characters are declined fail-closed in `gate` mode rather than truncated or silently bypassed) is:
  1. **Stored locally** in `<active_profile_home>/agent-monitor/runtime.db` (`approvals.command`) so the dashboard renders the exact untruncated command before approval (subject to configured `retention_days` / ring-buffer pruning);
  2. **Emitted over Hermes's gateway plugin event broadcast** (`plugin.agent-monitor.approval.pending`) to connected authenticated Dashboard/Desktop clients for live approval updates; and
  3. **Included in local Desktop OS notifications** (`ctx.os.notify`) for the active profile so operators can see the exact pending command immediately.
  Commands never leave your Hermes host/connected clients and are never sent to any third-party service.
- **Hook Observation**: Registers 11 Hermes Agent lifecycle hooks (`on_session_start`, `on_session_end`, `pre_llm_call`, `post_llm_call`, `post_api_request`, `post_auxiliary_call`, `api_request_error`, `pre_tool_call`, `post_tool_call`, `pre_approval_request`, `post_approval_response`) to emit session metadata, token usage counts, latency, tool names, and shell command audit records asynchronously into the active profile's `runtime.db`.
- **Approval Respect**: Defaults to read-only `observe` mode and never auto-approves or bypasses Hermes's native approval system. In optional `gate` mode, operators always inspect the exact verbatim command before approving/denying; commands that cannot be safely previewed (empty/malformed, oversized `> 16 KiB`, or containing control/bidi characters) are declined fail-closed, and timeout or store-unavailable escalations include the full verbatim safe command preview plus an exact-action SHA-256 `rule_key` so native session/always grants cannot widen to unrelated commands. Hermes native approval mirrors (`pre_approval_request`) are strictly notification-only with no dashboard Approve/Deny controls.
- **Credentials**: Never reads `.env`, `auth.json`, API keys, OAuth tokens, or external credential stores.
- **Desktop Storage & Layout**: The Desktop UI (`desktop/plugin.js`) uses only `@hermes/plugin-sdk` (`ctx.rest`, `ctx.onEvent`, `ctx.os.notify`, `ctx.os.openExternal`, `ctx.os.writeClipboard`, `ROUTES_AREA`, `SIDEBAR_NAV_AREA`, `STATUSBAR_AREAS`, `KANBAN_CARD_AREAS`, `SESSION_ROW_AREAS`, `PALETTE_AREA`, `atom`, `useValue`, `host`) and standard `navigator.windowControlsOverlay` (never inspecting Desktop shell markup), and saves only UI display preferences (selected theme, USD/CNY currency, and EN/ZH language) in local storage.
- **Screenshots**: All screenshots in this README and catalog listing were captured using synthetic sample data.

---

## Development & Validation

When editing `ui-src/*.js`, regenerate both Desktop ESM and Web Dashboard IIFE bundles and run the full validation suite:

```bash
node scripts/build-ui.mjs
node --test tests/ui/*.test.mjs
python3 ../scripts/check-plugin-spec.py agent-monitor
hermes plugins validate . --install-deps
pytest tests -q
```
