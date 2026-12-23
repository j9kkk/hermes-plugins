# Agent Monitor

Real-time AI Agent telemetry HUD and multi-dimensional cost ledger for **Hermes Agent**, **Hermes Web Dashboard**, and **Hermes Desktop**. Observe live LLM calls, five-bucket token accounting, 3D work/token funnels, sandbox command audits, and project/Kanban cost attribution from a single native Hermes pane.

![Agent Monitor cover banner](assets/banner.webp)

[Changelog](CHANGELOG.md) · [MIT License](LICENSE)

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
- **Three-State High-Risk Command Policy**: Run in non-blocking `observe` mode by default, or switch to `gate` (live operator approve/deny with safe fallback to Hermes native approval) or `block` (immediate deny with sandbox audit log).
- **Multi-Dimensional Cost Ledger (USD / CNY)**:
  - **Projects**: Pure project-level aggregation across all Hermes profiles.
  - **Profiles**: Spend distribution by Hermes agent profile (`default`, `research`, `devops`, etc.).
  - **Kanban Chains**: Recursive parent-child Kanban card cost rollup with automatic session deduplication.
  - **Sessions**: Per-session call timeline drill-down with one-click jump back to the native Hermes conversation.
  - **Official Pricing Editor**: Inspect and customize provider rates and channel discounts with instant historical recalculation.
- **Three Surfaces, Zero External Services**:
  - **Built-in Embedded Backend (`agent_monitor_core/`)**: Zero-dependency Python stdlib SQLite (WAL) store, official pricing engine, and automatic read-only Hermes history / Kanban importer — works immediately after Git install with no separate daemon or Node.js process required.
  - **Hermes Desktop (`desktop/plugin.js`)**: Native ESM plugin built exclusively on `@hermes/plugin-sdk` and React.
  - **Hermes Web Dashboard (`dashboard/dist/index.js`)**: Auto-synced IIFE bundle using `window.__HERMES_PLUGIN_SDK__`.
  - **Dashboard API (`dashboard/plugin_api.py`)**: FastAPI `APIRouter` serving the embedded store directly (reusing Hermes authentication so remote SSH hosts work out-of-the-box from local Desktop), with optional external URL forwarding via `AGENT_MONITOR_URL`.

---

## Get Started

No external server or extra packages are required — Agent Monitor ships with a built-in SQLite (WAL) backend and automatically imports your existing Hermes session history and Kanban boards on first open.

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

### Install via Hermes Desktop (Local & Remote SSH)

1. Open **Settings -> Plugins -> Install from Git** (or install directly from **Hermes Market** once listed).
2. Enter `https://github.com/j9kkk/hermes-plugins/tree/main/agent-monitor` (or `j9kkk/hermes-plugins#agent-monitor`).
3. Select **Agent** and/or **Desktop** targets, then open **Agent Monitor** from the sidebar — live telemetry and your historical cost ledger appear immediately. When connected to a remote Hermes server over SSH, the Desktop UI queries the remote host's embedded `dashboard/plugin_api.py` over Hermes's authenticated connection.

---

## Reading the Interface

- **LIVE HUD vs COST Ledger**: Switch between live operational telemetry (`LIVE HUD`) and historical cost analytics (`COST 成本账本`) from the top bar, or click the `EST. COST` KPI pill.
- **Time Range & Facets**: Filter by `LIVE` (rolling 15m stream), `15m`, `1h`, `6h`, `24h`, `7d`, `30d`, `ALL`, or custom timestamps, combined with Workspace, Provider (`CLAUDE` / `GPT` / `GEMINI` / `LOCAL`), Model, Agent profile, and full-text search.
- **Theme & Currency**: Cycle between **Hermes Dark**, **Hermes Light**, and **Classic HUD** themes, and toggle currency display between **USD ($)** and **CNY (¥)**.
- **Approval Callout (`ASK` status)**: In `gate` mode, commands matching configured high-risk patterns appear at the top of Live Tasks and beside the 3D funnel core with **Approve** and **Deny** actions.

---

## Configuration

Configure defaults in `config.json` (or via Hermes plugin settings), with optional environment variable overrides:

| Setting | Env Override | Default | Description |
| --- | --- | --- | --- |
| `endpoint` | `AGENT_MONITOR_URL` | `""` (embedded) | Optional external Agent Monitor HTTP URL; leave empty to use the built-in embedded SQLite backend |
| `data_dir` | `AGENT_MONITOR_DATA_DIR` | `~/.hermes/agent-monitor` | Storage directory for embedded `telemetry.db` and `pricing.json` |
| `approval_mode` | `AGENT_MONITOR_APPROVAL_MODE` | `observe` | High-risk command policy: `observe` (read-only), `gate` (interactive approval), or `block` (deny) |
| `approval_timeout_ms` | — | `25000` | Wait timeout in `gate` mode (ms); kept strictly below Hermes's 30s hook limit |
| `on_timeout` | — | `escalate` | Action on `gate` timeout: `escalate` (defer to Hermes native approval), `allow`, or `block` |
| `high_risk_patterns` | — | See `config.json` | Regular expressions matching destructive shell commands (recursive force deletes, force pushes, unsafe permission changes, piped remote shell scripts, etc.) |

---

## Data, Network & Permissions (Disclosure)

Before installing, please review what this plugin reads, stores, and communicates with:

- **Local Embedded Storage Only**: By default, both the Python hooks (`__init__.py`) and the Dashboard API (`dashboard/plugin_api.py`) store telemetry locally in `~/.hermes/agent-monitor/telemetry.db` (SQLite WAL) and `pricing.json`, and read Hermes's own `state.db`, `projects.db`, and `kanban/boards/*/kanban.db` strictly in read-only mode. The plugin makes **no calls to external third-party servers** and collects **no remote analytics or telemetry** (optional local loopback probe to `http://127.0.0.1:11434` detects local Ollama status; optional external forwarding only happens if the user explicitly configures `endpoint` or `AGENT_MONITOR_URL`).
- **Hook Observation**: Registers 11 Hermes Agent lifecycle hooks (`on_session_start`, `on_session_end`, `pre_llm_call`, `post_llm_call`, `post_api_request`, `post_auxiliary_call`, `api_request_error`, `pre_tool_call`, `post_tool_call`, `pre_approval_request`, `post_approval_response`) to emit session metadata, token usage counts, latency, tool names, and shell command audit summaries asynchronously on a background queue.
- **Approval Respect**: Defaults to read-only `observe` mode and never auto-approves or bypasses Hermes's native approval system. In optional `gate` mode, timeouts default to `escalate`, handing control back to Hermes native approval.
- **Credentials**: Never reads `.env`, `auth.json`, API keys, OAuth tokens, or external credential stores.
- **Desktop Storage**: The Desktop UI (`desktop/plugin.js`) uses only `@hermes/plugin-sdk` (`ctx.rest`, `ROUTES_AREA`, `SIDEBAR_NAV_AREA`, `host`) and saves only UI display preferences (selected theme) in local storage.
- **Screenshots**: All screenshots in this README and catalog listing were captured using synthetic sample data.

---

## Development & Validation

When editing `desktop/plugin.js`, regenerate the Web Dashboard bundle and run the full validation suite:

```bash
node scripts/sync-web-plugin.mjs
node --check desktop/plugin.js
node --check dashboard/dist/index.js
python3 ../scripts/check-plugin-spec.py agent-monitor
hermes plugins validate .
pytest tests -q
```
