# Changelog

All notable changes to the **Agent Monitor** Hermes plugin are documented in this file.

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
