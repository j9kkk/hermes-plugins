// Agent Telemetry Monitor & Cost Ledger — Hermes Web Dashboard Plugin Bundle
// Auto-generated from desktop/plugin.js by scripts/sync-web-plugin.mjs
// Registers via window.__HERMES_PLUGINS__.register('agent-monitor', ...) using window.__HERMES_PLUGIN_SDK__.
(function () {
  'use strict'

  const SDK = window.__HERMES_PLUGIN_SDK__
  if (!SDK || !SDK.React || !SDK.hooks) {
    console.error('[agent-monitor] window.__HERMES_PLUGIN_SDK__ not available')
    return
  }

  const React = SDK.React
  const { useCallback, useEffect, useMemo, useRef, useState } = SDK.hooks
  const API_PREFIX = '/api/plugins/agent-monitor'

  function jsx(type, props, key) {
    const p = props || {}
    const next = key !== undefined ? Object.assign({}, p, { key }) : Object.assign({}, p)
    if (!Object.prototype.hasOwnProperty.call(next, 'children')) {
      return React.createElement(type, next)
    }
    const c = next.children
    delete next.children
    return React.createElement(type, next, c)
  }

  function jsxs(type, props, key) {
    const p = props || {}
    const next = key !== undefined ? Object.assign({}, p, { key }) : Object.assign({}, p)
    if (!Object.prototype.hasOwnProperty.call(next, 'children')) {
      return React.createElement(type, next)
    }
    const c = next.children
    delete next.children
    return Array.isArray(c)
      ? React.createElement(type, next, ...c)
      : React.createElement(type, next, c)
  }

  const webCtx = {
    rest(reqPath, opts) {
      const clean = String(reqPath || '').startsWith('/') ? String(reqPath) : '/' + String(reqPath || '')
      const url = API_PREFIX + clean
      if (!opts) return SDK.fetchJSON(url)
      const init = { method: opts.method || 'GET' }
      if (opts.body !== undefined) {
        init.headers = { 'Content-Type': 'application/json' }
        init.body = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body)
      }
      return SDK.fetchJSON(url, init)
    }
  }

const ROUTE = '/agent-monitor'
const POLL_LIVE_MS = 2500
const STYLE_ID = 'agent-monitor-hud-style'
const THEME_STORAGE_KEY = 'am_desktop_theme'

const CLASSIC_PROVIDER_COLORS = {
  CLAUDE: '#ff7a33',
  GPT: '#f2d6b3',
  GEMINI: '#38bdf8',
  LOCAL: '#a78bfa',
}

const NATIVE_PROVIDER_COLORS = {
  CLAUDE: 'var(--am-chart-1)',
  GPT: 'var(--am-chart-2)',
  GEMINI: 'var(--am-chart-3)',
  LOCAL: 'var(--am-chart-4)',
}

const SCOPED_CSS = `
.am-root {
  --am-bg: var(--ui-bg-chrome, var(--dt-background, var(--ui-bg, #0b0d10)));
  --am-surface: var(--ui-bg-editor, var(--dt-card, var(--ui-bg-elevated, var(--ui-surface, #12151a))));
  --am-surface-2: var(--ui-bg-quinary, var(--ui-bg-tertiary, color-mix(in srgb, var(--am-text) 4%, var(--am-surface))));
  --am-surface-ctrl: var(--ui-bg-quaternary, var(--ui-bg-tertiary, var(--am-surface-2)));
  --am-surface-hover: var(--ui-control-hover-background, var(--ui-row-hover-background, color-mix(in srgb, var(--am-text) 6%, var(--am-surface))));
  --am-surface-active: var(--ui-control-active-background, var(--ui-row-active-background, color-mix(in srgb, var(--am-accent) 14%, var(--am-surface))));
  --am-border: var(--ui-stroke-tertiary, var(--ui-stroke-secondary, var(--dt-border, var(--ui-border, rgba(128, 138, 152, 0.2)))));
  --am-border-hi: var(--ui-stroke-secondary, var(--ui-stroke-primary, var(--dt-border, rgba(128, 138, 152, 0.34))));
  --am-row-divider: var(--ui-stroke-quaternary, color-mix(in srgb, var(--am-text) 7%, transparent));
  --am-bar-track: var(--ui-bg-tertiary, color-mix(in srgb, var(--am-text) 9%, transparent));
  --am-bar-fill: var(--am-accent);
  --am-text: var(--ui-text-primary, var(--dt-foreground, var(--ui-text, #e6e8ec)));
  --am-text-2: var(--ui-text-secondary, #a8b0bc);
  --am-text-dim: var(--ui-text-tertiary, #7a8390);
  --am-text-muted: var(--ui-text-quaternary, #5a6270);
  --am-accent: var(--ui-accent, var(--theme-primary, #4c9aff));
  --am-accent-soft: color-mix(in srgb, var(--am-accent) 12%, transparent);
  --am-accent-border: color-mix(in srgb, var(--am-accent) 36%, transparent);
  --am-green: var(--ui-green, var(--ui-success, #1f8a65));
  --am-green-soft: color-mix(in srgb, var(--am-green) 13%, transparent);
  --am-green-border: color-mix(in srgb, var(--am-green) 42%, transparent);
  --am-amber: var(--ui-status-warning, var(--ui-yellow, #b45309));
  --am-red: var(--ui-red, var(--dt-destructive, var(--destructive, #cf2d56)));
  --am-red-soft: color-mix(in srgb, var(--am-red) 11%, transparent);
  --am-red-border: color-mix(in srgb, var(--am-red) 42%, transparent);
  --am-chart-1: var(--ui-blue, var(--chart-1, var(--am-accent)));
  --am-chart-2: var(--ui-green, var(--chart-2, #1f8a65));
  --am-chart-3: var(--ui-orange, var(--chart-3, #db704b));
  --am-chart-4: var(--ui-purple, var(--chart-4, #9e94d5));
  --am-radius-panel: 8px;
  --am-radius-ctrl: 6px;
  --am-radius-chip: 4px;
  --am-mono: var(--dt-font-mono, "JetBrains Mono", "SF Mono", "Fira Code", ui-monospace, Menlo, monospace);
  --am-sans: var(--dt-font-sans, var(--portal-font-body, "Inter", "PingFang SC", "Noto Sans SC", -apple-system, BlinkMacSystemFont, sans-serif));
  --am-backdrop: rgba(0, 0, 0, 0.36);

  /* Semantic aliases */
  --bg: var(--am-bg);
  --bg-panel: var(--am-surface);
  --bg-panel-alt: var(--am-surface-2);
  --border: var(--am-border);
  --border-hi: var(--am-border-hi);
  --text: var(--am-text);
  --text-dim: var(--am-text-dim);
  --text-muted: var(--am-text-muted);
  --orange: var(--am-accent);
  --orange-bright: var(--am-accent);
  --amber: var(--am-amber);
  --sand: var(--am-text-2);
  --red: var(--am-red);
  --green: var(--am-green);
  --mono: var(--am-mono);
  --sans: var(--am-sans);

  background: var(--am-bg);
  color: var(--am-text);
  font-family: var(--am-sans);
  font-size: 12px;
  min-height: calc(100vh - 64px);
  width: 100%;
  overflow: hidden;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
}
.am-win-spacer {
  flex-shrink: 0;
  width: 100%;
  pointer-events: none;
}
.am-body {
  flex: 1;
  min-height: 0;
  width: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 12px 14px 16px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.am-root[data-has-win-spacer="1"] .am-body {
  padding-top: 6px;
}
.am-bar button, .am-bar input, .am-bar select, .am-bar .am-kpi-cost,
.am-filters button, .am-filters input, .am-filters select {
  -webkit-app-region: no-drag;
}

.am-root[data-theme="hud"] {
  --am-bg: #070606;
  --am-surface: #0d0b0a;
  --am-surface-2: #13100e;
  --am-surface-ctrl: #171311;
  --am-surface-hover: rgba(255, 107, 43, 0.14);
  --am-surface-active: rgba(255, 107, 43, 0.2);
  --am-border: #251f1b;
  --am-border-hi: #3d2e24;
  --am-row-divider: rgba(255, 255, 255, 0.045);
  --am-bar-track: #1a1512;
  --am-bar-fill: linear-gradient(90deg, #ea580c, #ff8c42);
  --am-text: #ece3da;
  --am-text-2: #d6c3b0;
  --am-text-dim: #8c7f75;
  --am-text-muted: #5a5049;
  --am-accent: #ff6b2b;
  --am-accent-soft: rgba(255, 107, 43, 0.1);
  --am-accent-border: rgba(255, 107, 43, 0.42);
  --am-green: #4ade80;
  --am-green-soft: rgba(74, 222, 128, 0.16);
  --am-green-border: rgba(74, 222, 128, 0.55);
  --am-amber: #f59e0b;
  --am-red: #f43f5e;
  --am-red-soft: rgba(244, 63, 94, 0.12);
  --am-red-border: rgba(244, 63, 94, 0.55);
  --am-radius-panel: 4px;
  --am-radius-ctrl: 2px;
  --am-radius-chip: 2px;
  --am-backdrop: rgba(5, 4, 4, 0.78);
  --orange-bright: #ff8c42;

  background: #070606;
  background-image:
    radial-gradient(circle at 28% 48%, rgba(255, 107, 43, 0.07), transparent 46%),
    linear-gradient(rgba(255, 255, 255, 0.015) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.015) 1px, transparent 1px);
  background-size: 100% 100%, 28px 28px, 28px 28px;
}

.am-root * { box-sizing: border-box; }
.am-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
  padding: 9px 12px; background: var(--am-surface); border: 1px solid var(--am-border); border-radius: var(--am-radius-panel);
}
.am-brand { display: flex; align-items: center; gap: 10px; }
.am-badge {
  width: 32px; height: 32px; border-radius: 7px;
  background: var(--am-accent-soft); color: var(--am-accent); border: 1px solid var(--am-accent-border);
  font-family: var(--am-mono); font-weight: 700; font-size: 12px;
  display: grid; place-items: center; flex-shrink: 0;
}
.am-root[data-theme="hud"] .am-badge {
  border-radius: 5px; border: none;
  background: linear-gradient(135deg, #ff7a33, #c2410c); color: #120905; font-weight: 800; font-size: 13px;
  box-shadow: 0 0 16px rgba(255, 107, 43, 0.32);
}
.am-sub { font-family: var(--am-sans); font-size: 10px; color: var(--am-text-dim); letter-spacing: .01em; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.am-root[data-theme="hud"] .am-sub { font-family: var(--am-mono); font-size: 9px; letter-spacing: .06em; }
.am-title { font-family: var(--am-sans); font-size: 15px; font-weight: 600; letter-spacing: -.01em; margin-top: 1px; color: var(--am-text); }
.am-root[data-theme="hud"] .am-title { font-family: var(--am-mono); font-weight: 700; letter-spacing: .04em; }
.am-kpis { display: flex; align-items: center; gap: 14px; font-family: var(--am-mono); font-variant-numeric: tabular-nums; flex-wrap: wrap; }
.am-kpi { text-align: right; }
.am-kpi-l { font-family: var(--am-sans); font-size: 10px; color: var(--am-text-dim); letter-spacing: .03em; }
.am-root[data-theme="hud"] .am-kpi-l { font-family: var(--am-mono); font-size: 9px; letter-spacing: .07em; }
.am-kpi-v { font-size: 14px; font-weight: 700; color: var(--am-text); }
.am-kpi-cost { cursor: pointer; padding: 3px 8px; border-radius: var(--am-radius-ctrl); border: 1px solid var(--am-accent-border); background: var(--am-accent-soft); transition: border-color .15s ease; }
.am-kpi-cost:hover { border-color: var(--am-accent); }
.am-vsw { display: inline-flex; border: 1px solid var(--am-border); border-radius: var(--am-radius-ctrl); overflow: hidden; background: var(--am-surface-2); padding: 2px; gap: 2px; }
.am-vsw button {
  background: transparent; border: none; color: var(--am-text-dim); font-family: var(--am-sans);
  font-size: 11px; font-weight: 600; padding: 4px 10px; border-radius: calc(var(--am-radius-ctrl) - 2px); cursor: pointer; transition: all .14s ease;
}
.am-vsw button:hover { color: var(--am-text); }
.am-vsw button.active { background: var(--am-surface); color: var(--am-text); box-shadow: inset 0 0 0 1px var(--am-border-hi); }
.am-root[data-theme="hud"] .am-vsw { padding: 0; gap: 0; border-color: var(--am-border-hi); background: #120e0c; }
.am-root[data-theme="hud"] .am-vsw button { font-family: var(--am-mono); font-size: 10px; font-weight: 700; padding: 5px 9px; border-radius: 0; }
.am-root[data-theme="hud"] .am-vsw button.active { background: var(--am-accent); color: #120905; box-shadow: none; }
.am-btn {
  background: var(--am-surface-ctrl); border: 1px solid var(--am-border); color: var(--am-text-2);
  font-family: var(--am-sans); font-size: 11px; font-weight: 500; padding: 4px 9px; border-radius: var(--am-radius-ctrl); cursor: pointer; transition: all .14s ease;
}
.am-btn:hover { border-color: var(--am-border-hi); color: var(--am-text); background: var(--am-surface-hover); }
.am-btn.active { background: var(--am-accent-soft); border-color: var(--am-accent-border); color: var(--am-accent); font-weight: 600; }
.am-root[data-theme="hud"] .am-btn { background: #171311; border-color: var(--am-border-hi); font-family: var(--am-mono); font-size: 10px; padding: 3px 8px; }
.am-root[data-theme="hud"] .am-btn:hover { border-color: var(--am-accent); color: #fff; background: rgba(255, 107, 43, 0.16); }
.am-root[data-theme="hud"] .am-btn.active { background: var(--am-accent); border-color: var(--am-accent); color: #120905; font-weight: 700; }
.am-filters {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  padding: 6px 10px; background: var(--am-surface); border: 1px solid var(--am-border); border-radius: var(--am-radius-panel);
}
.am-ranges { display: flex; gap: 3px; flex-wrap: wrap; }
.am-rbtn {
  background: transparent; border: 1px solid transparent; color: var(--am-text-dim);
  font-family: var(--am-mono); font-size: 10px; font-weight: 600; padding: 3px 8px; border-radius: var(--am-radius-ctrl); cursor: pointer; transition: all .14s ease;
}
.am-rbtn:hover { background: var(--am-surface-hover); color: var(--am-text); }
.am-rbtn.active { background: var(--am-accent-soft); border-color: var(--am-accent-border); color: var(--am-accent); }
.am-rbtn.live.active { background: var(--am-green-soft); border-color: var(--am-green-border); color: var(--am-green); }
.am-root[data-theme="hud"] .am-rbtn { background: #14100e; border-color: var(--am-border); }
.am-facets { display: flex; gap: 6px; flex: 1; min-width: 220px; flex-wrap: wrap; }
.am-select, .am-input {
  background: var(--am-surface); border: 1px solid var(--am-border); color: var(--am-text);
  font-family: var(--am-sans); font-size: 11px; padding: 4px 8px; border-radius: var(--am-radius-ctrl); outline: none; max-width: 180px;
}
.am-select option { background: var(--am-surface); color: var(--am-text); }
.am-select:focus, .am-input:focus { border-color: var(--am-accent); }
.am-root[data-theme="hud"] .am-select, .am-root[data-theme="hud"] .am-input {
  background: #130f0d; color: var(--am-text-2); font-family: var(--am-mono); font-size: 10px; padding: 3px 7px;
}
.am-grid {
  display: grid; grid-template-columns: repeat(12, 1fr);
  grid-template-rows: 174px 430px 236px; gap: 8px;
}
.am-panel {
  background: var(--am-surface); border: 1px solid var(--am-border); border-radius: var(--am-radius-panel);
  padding: 10px 12px; display: flex; flex-direction: column; min-height: 0; position: relative; overflow: hidden;
}
.am-phead {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; flex-shrink: 0;
}
.am-ptitle {
  font-family: var(--am-sans); font-size: 12px; font-weight: 600; letter-spacing: 0; color: var(--am-text);
  display: flex; align-items: center; gap: 6px;
}
.am-root[data-theme="hud"] .am-ptitle {
  font-family: var(--am-mono); font-size: 11px; font-weight: 700; letter-spacing: .05em; color: var(--am-text-2);
}
.am-dot { width: 6px; height: 6px; border-radius: 50%; display: inline-block; flex-shrink: 0; }
.am-dot-o { background: var(--am-accent); }
.am-dot-g { background: var(--am-green); }
.am-dot-r { background: var(--am-red); }
.am-root[data-theme="hud"] .am-dot-o { box-shadow: 0 0 6px var(--am-accent); }
.am-root[data-theme="hud"] .am-dot-g { box-shadow: 0 0 6px var(--am-green); }
.am-root[data-theme="hud"] .am-dot-r { box-shadow: 0 0 6px var(--am-red); }
.am-mono { font-family: var(--am-mono); font-size: 10px; color: var(--am-text-dim); font-variant-numeric: tabular-nums; }
.am-orange { color: var(--orange-bright) !important; }
.am-green { color: var(--am-green) !important; }
.am-red { color: var(--am-red) !important; }
.am-amber { color: var(--am-amber) !important; }
.am-p-worker { grid-column: 1 / 5; grid-row: 1; }
.am-p-tp { grid-column: 5 / 13; grid-row: 1; }
.am-p-funnel { grid-column: 1 / 8; grid-row: 2; }
.am-mid-right { grid-column: 8 / 13; grid-row: 2; display: flex; flex-direction: column; gap: 8px; min-height: 0; }
.am-p-trace { grid-column: 1 / 5; grid-row: 3; }
.am-p-conn { grid-column: 5 / 9; grid-row: 3; }
.am-p-sb { grid-column: 9 / 13; grid-row: 3; }
.am-cwrap { position: relative; flex: 1; width: 100%; min-height: 0; }
.am-cwrap canvas { display: block; width: 100%; height: 100%; }
.am-cwrap svg { display: block; width: 100%; height: 100%; user-select: none; -webkit-user-select: none; }
.am-chart-empty {
  width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;
  font-family: var(--am-mono); font-size: 10.5px; color: var(--am-text-muted);
}
.am-chart-axis {
  font-family: var(--am-mono); font-size: 10.5px; fill: var(--am-text-dim);
  font-variant-numeric: tabular-nums;
}
.am-chart-axis-r {
  font-family: var(--am-mono); font-size: 10.5px; fill: var(--am-text-2);
  font-variant-numeric: tabular-nums;
}
.am-chart-rowlbl {
  font-family: var(--am-mono); font-size: 10.5px; fill: var(--am-text-2);
  font-variant-numeric: tabular-nums; transition: fill .12s ease;
}
.am-chart-rowlbl.dim { fill: var(--am-text-muted); }
.am-chart-rowlbl.active { fill: var(--am-accent); font-weight: 700; }
.am-chart-grid { stroke: var(--am-row-divider); stroke-width: 1; shape-rendering: crispEdges; }
.am-chart-crosshair { stroke: var(--am-text-dim); stroke-width: 1; stroke-dasharray: 3 3; opacity: .72; pointer-events: none; }
.am-zone-badge {
  position: absolute; pointer-events: none; z-index: 2;
  display: inline-flex; align-items: center; gap: 4px;
  font-family: var(--am-sans); font-size: 10.5px; font-weight: 600; line-height: 1.2;
  padding: 2px 7px; border-radius: 999px; letter-spacing: .01em;
  backdrop-filter: blur(4px); white-space: nowrap;
}
.am-zone-badge.ask {
  color: var(--am-red);
  background: color-mix(in srgb, var(--am-surface) 82%, var(--am-red-soft));
  border: 1px solid var(--am-red-border);
}
.am-zone-badge.safe {
  color: var(--am-text-2);
  background: color-mix(in srgb, var(--am-surface) 84%, transparent);
  border: 1px solid var(--am-border);
}
.am-root[data-theme="hud"] .am-zone-badge.ask {
  background: rgba(24, 12, 14, 0.84); border-color: rgba(244, 63, 94, 0.48); color: #fb7185;
}
.am-root[data-theme="hud"] .am-zone-badge.safe {
  background: rgba(15, 12, 10, 0.84); border-color: var(--am-border-hi); color: var(--am-text-2);
}
.am-chart-bar { transition: opacity .12s ease; }
.am-chart-cell { transition: opacity .1s ease, stroke .1s ease; }
.am-chart-tip {
  position: fixed; z-index: 9500; min-width: 204px; max-width: 296px;
  padding: 9px 11px; border-radius: var(--am-radius-ctrl);
  background: color-mix(in srgb, var(--am-surface) 95%, transparent);
  backdrop-filter: blur(10px);
  border: 1px solid var(--am-border-hi);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.24);
  color: var(--am-text); font-family: var(--am-sans); font-size: 11px; line-height: 1.4;
  pointer-events: none;
}
.am-chart-tip.compact { min-width: 164px; max-width: 230px; padding: 7px 9px; }
.am-chart-tip.pinned {
  pointer-events: auto;
  border-color: var(--am-accent-border);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.3), 0 0 0 1px var(--am-accent-soft);
}
.am-root[data-theme="hud"] .am-chart-tip {
  background: rgba(14, 11, 10, 0.96);
  border-color: var(--am-border-hi);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.6);
}
.am-tip-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding-bottom: 5px; margin-bottom: 6px; border-bottom: 1px solid var(--am-row-divider);
}
.am-tip-title {
  font-family: var(--am-mono); font-size: 10.5px; font-weight: 700;
  color: var(--am-text); font-variant-numeric: tabular-nums;
}
.am-tip-badge {
  font-family: var(--am-mono); font-size: 9.5px; font-weight: 700;
  padding: 1px 5px; border-radius: 3px; white-space: nowrap; flex-shrink: 0;
}
.am-tip-badge.ok { color: var(--am-green); background: var(--am-green-soft); border: 1px solid var(--am-green-border); }
.am-tip-badge.warn { color: var(--am-red); background: var(--am-red-soft); border: 1px solid var(--am-red-border); }
.am-tip-badge.pin { color: var(--am-accent); background: var(--am-accent-soft); border: 1px solid var(--am-accent-border); cursor: pointer; }
.am-tip-rows { display: flex; flex-direction: column; gap: 4px; }
.am-tip-row {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  font-size: 11px;
}
.am-tip-k {
  display: inline-flex; align-items: center; gap: 5px;
  color: var(--am-text-dim); white-space: nowrap;
}
.am-tip-swatch { width: 7px; height: 7px; border-radius: 2px; flex-shrink: 0; display: inline-block; }
.am-tip-swatch.round { border-radius: 50%; }
.am-tip-v {
  font-family: var(--am-mono); font-size: 11px; font-weight: 600;
  color: var(--am-text); font-variant-numeric: tabular-nums; text-align: right;
}
.am-tip-div { height: 1px; background: var(--am-row-divider); margin: 5px 0; }
.am-tip-prov-bar {
  display: flex; height: 5px; border-radius: 3px; overflow: hidden;
  background: var(--am-bar-track); gap: 1px; margin-top: 3px;
}
.am-tip-prov-list {
  display: flex; flex-wrap: wrap; gap: 4px 8px; margin-top: 4px;
  font-family: var(--am-mono); font-size: 10px; color: var(--am-text-2);
}
.am-tip-foot {
  margin-top: 6px; padding-top: 4px; border-top: 1px solid var(--am-row-divider);
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  font-family: var(--am-mono); font-size: 9.5px; color: var(--am-text-muted);
}
.am-scroll { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 5px; min-height: 0; }
.am-task {
  background: var(--am-surface-2); border: 1px solid var(--am-border); border-left: 2px solid var(--am-accent);
  border-radius: var(--am-radius-ctrl); padding: 6px 8px;
}
.am-task.ASK { border-color: var(--am-red-border); border-left-color: var(--am-red); background: var(--am-red-soft); }
.am-chip {
  font-family: var(--am-mono); font-size: 9px; padding: 1px 6px; border-radius: var(--am-radius-chip);
  border: 1px solid var(--am-border); background: var(--am-surface-2); color: var(--am-text-2);
}
.am-root[data-theme="hud"] .am-chip { border-color: var(--am-border-hi); background: rgba(255, 107, 43, 0.08); }
.am-bar-track { height: 7px; background: var(--am-bar-track); border-radius: 3px; overflow: hidden; }
.am-bar-fill { height: 100%; background: var(--am-bar-fill); border-radius: 3px; }
.am-ftabs {
  display: inline-flex; gap: 2px; padding: 2px;
  border: 1px solid var(--am-border); border-radius: var(--am-radius-ctrl); background: var(--am-surface-2);
}
.am-ftabs button {
  background: transparent; border: none; color: var(--am-text-dim);
  font-family: var(--am-sans); font-size: 10px; font-weight: 600;
  padding: 2px 7px; border-radius: calc(var(--am-radius-ctrl) - 2px); cursor: pointer; transition: all .14s ease;
}
.am-ftabs button:hover { color: var(--am-text); }
.am-ftabs button.active { background: var(--am-surface); color: var(--am-accent); box-shadow: inset 0 0 0 1px var(--am-accent-border); }
.am-root[data-theme="hud"] .am-ftabs { background: #120e0c; border-color: var(--am-border-hi); }
.am-root[data-theme="hud"] .am-ftabs button { font-family: var(--am-mono); }
.am-root[data-theme="hud"] .am-ftabs button.active { background: var(--am-accent); color: #120905; box-shadow: none; }
.am-fstage {
  position: relative; flex: 1; width: 100%; min-height: 320px; cursor: grab; overflow: hidden;
}
.am-fstage:active { cursor: grabbing; }
.am-fstage canvas { display: block; width: 100%; height: 100%; }
.am-frail {
  position: absolute; top: 4px; bottom: 4px; width: clamp(166px, 27%, 224px);
  display: flex; flex-direction: column; justify-content: space-between; gap: 6px;
  pointer-events: none; z-index: 2;
}
.am-frail-l { left: 0; }
.am-frail-r { right: 0; width: clamp(174px, 28.5%, 236px); }
.am-fcard {
  background: color-mix(in srgb, var(--am-surface) 84%, transparent);
  backdrop-filter: blur(8px);
  border: 1px solid var(--am-border); border-radius: var(--am-radius-ctrl);
  padding: 6px 8px; pointer-events: auto;
  display: flex; flex-direction: column; gap: 4px;
}
.am-root[data-theme="hud"] .am-fcard {
  background: rgba(13, 11, 10, 0.84); border-color: var(--am-border-hi);
}
.am-fcard-h {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  font-family: var(--am-mono); font-size: 9px; font-weight: 700;
  color: var(--am-text-dim); letter-spacing: .04em;
}
.am-frow {
  display: flex; flex-direction: column; gap: 2px;
  padding: 2px 4px; margin: 0 -4px; border-radius: var(--am-radius-chip);
  transition: background .12s ease, box-shadow .12s ease;
}
.am-frow.am-fclick { cursor: pointer; }
.am-frow.am-fclick:hover { background: var(--am-surface-hover); }
.am-frow.am-factive { background: var(--am-surface-active); box-shadow: inset 0 0 0 1px var(--am-accent-border); }
.am-frow-top {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  font-family: var(--am-mono); font-size: 10px; font-variant-numeric: tabular-nums;
}
.am-fname {
  color: var(--am-text); font-weight: 500;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0;
}
.am-fval { color: var(--am-text-2); flex-shrink: 0; font-size: 9.5px; }
.am-fbar { height: 4px; background: var(--am-bar-track); border-radius: 2px; overflow: hidden; }
.am-fbar-fill { height: 100%; border-radius: 2px; background: var(--am-accent); transition: width .25s ease; }
.am-fstack { height: 6px; display: flex; border-radius: 3px; overflow: hidden; background: var(--am-bar-track); gap: 1px; }
.am-fkv {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  font-family: var(--am-mono); font-size: 10px; font-variant-numeric: tabular-nums;
}
.am-fdeliv {
  display: flex; flex-direction: column; gap: 2px;
  padding: 4px 6px; border-radius: var(--am-radius-chip);
  background: var(--am-surface-2); border: 1px solid var(--am-border);
  cursor: pointer; transition: border-color .12s ease, background .12s ease;
}
.am-fdeliv:hover { border-color: var(--am-accent-border); background: var(--am-surface-hover); }
.am-fdeliv-t {
  font-size: 10px; color: var(--am-text);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.am-fdeliv-go {
  background: transparent; border: 1px solid var(--am-border); color: var(--am-text-2);
  font-family: var(--am-mono); font-size: 9px; padding: 0 4px; border-radius: 3px; cursor: pointer; flex-shrink: 0;
}
.am-fdeliv-go:hover { border-color: var(--am-accent); color: var(--am-accent); }
.am-fbottom-hint {
  position: absolute; left: 50%; bottom: 4px; transform: translateX(-50%);
  font-family: var(--am-mono); font-size: 9.5px; color: var(--am-text-dim);
  background: color-mix(in srgb, var(--am-surface) 76%, transparent);
  backdrop-filter: blur(4px); padding: 2px 8px; border-radius: 999px;
  border: 1px solid var(--am-border); pointer-events: none; z-index: 2; white-space: nowrap;
}
.am-callout {
  position: relative; width: 100%; pointer-events: auto;
  background: color-mix(in srgb, var(--am-surface) 95%, transparent);
  backdrop-filter: blur(8px);
  border: 1px solid var(--am-red-border); border-radius: var(--am-radius-ctrl);
  padding: 8px 9px; z-index: 4; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18);
}
.am-root[data-theme="hud"] .am-callout {
  background: rgba(16, 10, 10, 0.94); border-color: rgba(244, 63, 94, 0.65); box-shadow: 0 0 22px rgba(244, 63, 94, 0.22);
}
.am-offline { border-color: var(--am-red-border) !important; background: var(--am-red-soft) !important; }
.am-gbtn {
  flex: 1; font-family: var(--am-sans); font-size: 10px; font-weight: 600; padding: 4px 7px;
  border-radius: var(--am-radius-chip); cursor: pointer; border: 1px solid transparent;
}
.am-gbtn-ok { background: var(--am-green-soft); border-color: var(--am-green-border); color: var(--am-green); }
.am-gbtn-no { background: var(--am-red-soft); border-color: var(--am-red-border); color: var(--am-red); }
.am-cost-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.am-cost-hero { font-family: var(--am-mono); font-size: 24px; font-weight: 800; font-variant-numeric: tabular-nums; margin: 4px 0; color: var(--am-text); }
.am-cost-charts { display: grid; grid-template-columns: 1.35fr 1fr; gap: 8px; height: 215px; }
.am-table { width: 100%; border-collapse: collapse; font-family: var(--am-mono); font-size: 11px; font-variant-numeric: tabular-nums; }
.am-table th { text-align: left; font-family: var(--am-sans); font-size: 11px; font-weight: 600; color: var(--am-text-dim); padding: 7px 8px; border-bottom: 1px solid var(--am-border-hi); white-space: nowrap; }
.am-root[data-theme="hud"] .am-table th { font-family: var(--am-mono); font-size: 10px; }
.am-table td { padding: 7px 8px; border-bottom: 1px solid var(--am-row-divider); color: var(--am-text-2); vertical-align: middle; }
.am-table tr.am-click { cursor: pointer; }
.am-table tr.am-click:hover td { background: var(--am-surface-hover); }
.am-chain-detail { background: var(--am-surface-2); padding: 8px 14px 12px; }
.am-chain-card { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 5px 8px; background: var(--am-surface); border: 1px solid var(--am-border); border-radius: var(--am-radius-chip); font-size: 10px; }
.am-num { text-align: right !important; white-space: nowrap; }
.am-rinput {
  width: 64px; background: var(--am-surface-2); border: 1px solid var(--am-border-hi); color: var(--orange-bright);
  font-family: var(--am-mono); font-size: 11px; padding: 2px 5px; border-radius: var(--am-radius-chip); text-align: right;
}
.am-modal-bg {
  position: fixed; inset: 0; background: var(--am-backdrop); backdrop-filter: blur(4px); z-index: 9999;
  display: grid; place-items: center; padding: max(16px, var(--am-win-inset-top, 0px)) 16px 16px;
}
.am-modal {
  width: min(860px, 94vw); max-height: 85vh; overflow-y: auto;
  background: var(--am-surface); border: 1px solid var(--am-border-hi); border-radius: 10px; padding: 14px 16px;
  box-shadow: 0 20px 56px rgba(0, 0, 0, 0.36);
}
@media (max-width: 1280px) {
  .am-frail { width: 162px; }
  .am-frail-r { width: 172px; }
}
@media (max-width: 1120px) {
  .am-grid { grid-template-columns: 1fr; grid-template-rows: auto; }
  .am-p-worker, .am-p-tp, .am-p-funnel, .am-mid-right, .am-p-trace, .am-p-conn, .am-p-sb { grid-column: 1 / -1; grid-row: auto; }
  .am-p-worker, .am-p-tp { min-height: 175px; }
  .am-p-funnel { min-height: 410px; }
  .am-cost-kpis { grid-template-columns: repeat(2, 1fr); }
  .am-cost-charts { grid-template-columns: 1fr; height: auto; }
}
@media (max-width: 780px) {
  .am-fstage { min-height: 240px; display: flex; flex-direction: column; gap: 6px; }
  .am-fstage canvas { height: 220px; }
  .am-frail { position: static; width: 100%; pointer-events: auto; }
  .am-fbottom-hint { display: none; }
}
`

// ---------------------------------------------------------------------------
// Formatting Helpers
// ---------------------------------------------------------------------------
function fmtNum(n) {
  const v = Number(n || 0)
  if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B'
  if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M'
  if (v >= 1e3) return (v / 1e3).toFixed(1) + 'K'
  return String(v)
}

function fmtMoney(usd, currency, fx) {
  const val = Number(usd || 0) * (currency === 'CNY' ? fx : 1)
  const sym = currency === 'CNY' ? '¥' : '$'
  if (val >= 10000) return sym + (val / 1000).toFixed(2) + 'K'
  if (val >= 100) return sym + val.toFixed(1)
  if (val >= 1) return sym + val.toFixed(2)
  if (val > 0) return sym + val.toFixed(4)
  return sym + '0.00'
}

function fmtTime(ts, withDate) {
  if (!ts) return '-'
  const d = new Date(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  if (!withDate) return `${hh}:${mm}`
  const mo = String(d.getMonth() + 1).padStart(2, '0')
  const da = String(d.getDate()).padStart(2, '0')
  return `${mo}-${da} ${hh}:${mm}`
}

function profileFromAgent(agent) {
  const s = String(agent || '')
  if (s.startsWith('hermes:')) {
    const p = s.slice(7)
    return p === 'default' ? undefined : p
  }
  return undefined
}

function openNativeSession(sessionId, profileOrAgent) {
  if (!sessionId) return
  const p = profileOrAgent && String(profileOrAgent).startsWith('hermes:')
    ? profileFromAgent(profileOrAgent)
    : (profileOrAgent && profileOrAgent !== 'default' ? profileOrAgent : undefined)
  const rawBase = typeof window !== 'undefined' && window.__HERMES_BASE_PATH__ ? String(window.__HERMES_BASE_PATH__) : ''
  const base = rawBase ? (rawBase.startsWith('/') ? rawBase : '/' + rawBase).replace(/\/+$/, '') : ''
  const params = new URLSearchParams({ resume: String(sessionId) })
  if (p) params.set('profile', p)
  window.location.assign(base + '/chat?' + params.toString())
}

// ---------------------------------------------------------------------------
// Theme-Aware Canvas Palette Resolver (resolves var(), color-mix(), oklch())
// ---------------------------------------------------------------------------
let _colorProbeCtx = null
let _colorProbeEl = null

function parseComputedRgb(colorStr, fallback) {
  const fb = fallback || { r: 76, g: 154, b: 255 }
  if (!colorStr) return fb
  const s = String(colorStr).trim()
  if (!s) return fb
  if (s[0] === '#') {
    let h = s.slice(1)
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
    if (h.length === 6) {
      const n = parseInt(h, 16)
      if (!Number.isNaN(n)) return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
    }
  }
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s)
  if (m) return { r: Math.round(Number(m[1])), g: Math.round(Number(m[2])), b: Math.round(Number(m[3])) }
  try {
    if (!_colorProbeCtx && typeof document !== 'undefined') {
      const c = document.createElement('canvas')
      c.width = 1
      c.height = 1
      _colorProbeCtx = c.getContext('2d', { willReadFrequently: true })
    }
    if (_colorProbeCtx) {
      _colorProbeCtx.clearRect(0, 0, 1, 1)
      _colorProbeCtx.fillStyle = '#000000'
      _colorProbeCtx.fillStyle = s
      _colorProbeCtx.fillRect(0, 0, 1, 1)
      const d = _colorProbeCtx.getImageData(0, 0, 1, 1).data
      if (d[3] > 0) return { r: d[0], g: d[1], b: d[2] }
    }
  } catch {
    // ignore probe failure
  }
  return fb
}

function resolveVarRgb(anchorEl, cssExpr, fallback) {
  try {
    const hostEl = (anchorEl && anchorEl.closest && anchorEl.closest('.am-root')) || (typeof document !== 'undefined' ? document.body : null)
    if (hostEl && typeof document !== 'undefined') {
      if (!_colorProbeEl) {
        _colorProbeEl = document.createElement('span')
        _colorProbeEl.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;'
      }
      if (_colorProbeEl.parentElement !== hostEl) hostEl.appendChild(_colorProbeEl)
      _colorProbeEl.style.color = ''
      _colorProbeEl.style.color = cssExpr
      const computed = getComputedStyle(_colorProbeEl).color
      if (computed) return parseComputedRgb(computed, fallback)
    }
  } catch {
    // ignore
  }
  return parseComputedRgb(cssExpr, fallback)
}

function rgbaOf(rgb, a) {
  return `rgba(${rgb.r},${rgb.g},${rgb.b},${Number(a).toFixed(3)})`
}

function mixRgb(a, b, t) {
  return {
    r: Math.round(a.r + (b.r - a.r) * t),
    g: Math.round(a.g + (b.g - a.g) * t),
    b: Math.round(a.b + (b.b - a.b) * t),
  }
}

function readCanvasTheme(canvas, themeMode) {
  const isHud = themeMode === 'hud'
  if (isHud) {
    return {
      isHud: true,
      isLight: false,
      accent: { r: 255, g: 107, b: 43 },
      accentBright: { r: 255, g: 140, b: 66 },
      red: { r: 244, g: 63, b: 94 },
      textPrimary: { r: 242, g: 231, b: 220 },
      textSecondary: { r: 200, g: 185, b: 171 },
      textDim: { r: 140, g: 127, b: 117 },
      textMuted: { r: 90, g: 80, b: 73 },
      gridLine: 'rgba(255,255,255,0.05)',
      heatEmpty: '#161210',
    }
  }
  let isLight = false
  if (typeof document !== 'undefined') {
    const hasDarkClass = document.documentElement.classList.contains('dark')
    const bgRgb = resolveVarRgb(canvas, 'var(--am-bg)', hasDarkClass ? { r: 13, g: 13, b: 14 } : { r: 245, g: 247, b: 252 })
    const lum = 0.299 * bgRgb.r + 0.587 * bgRgb.g + 0.114 * bgRgb.b
    isLight = lum > 140
  }
  const accent = resolveVarRgb(canvas, 'var(--am-accent)', isLight ? { r: 0, g: 83, b: 253 } : { r: 76, g: 154, b: 255 })
  const red = resolveVarRgb(canvas, 'var(--am-red)', isLight ? { r: 207, g: 45, b: 86 } : { r: 231, g: 94, b: 120 })
  const textPrimary = resolveVarRgb(canvas, 'var(--am-text)', isLight ? { r: 23, g: 23, b: 26 } : { r: 230, g: 232, b: 236 })
  const textSecondary = resolveVarRgb(canvas, 'var(--am-text-2)', isLight ? { r: 75, g: 85, b: 99 } : { r: 168, g: 176, b: 188 })
  const textDim = resolveVarRgb(canvas, 'var(--am-text-dim)', isLight ? { r: 107, g: 114, b: 128 } : { r: 122, g: 131, b: 144 })
  const textMuted = resolveVarRgb(canvas, 'var(--am-text-muted)', isLight ? { r: 156, g: 163, b: 175 } : { r: 90, g: 98, b: 112 })
  return {
    isHud: false,
    isLight,
    accent,
    accentBright: isLight ? mixRgb(accent, { r: 0, g: 0, b: 0 }, 0.12) : mixRgb(accent, { r: 255, g: 255, b: 255 }, 0.2),
    red,
    textPrimary,
    textSecondary,
    textDim,
    textMuted,
    gridLine: isLight ? 'rgba(15,23,42,0.07)' : 'rgba(255,255,255,0.06)',
    heatEmpty: isLight ? 'rgba(15,23,42,0.055)' : 'rgba(255,255,255,0.045)',
  }
}

// ---------------------------------------------------------------------------
// Canvas 2D Prep (for 3D Funnel) & Interactive Crisp SVG Chart Components
// ---------------------------------------------------------------------------
function prepCanvas(canvas) {
  if (!canvas) return null
  const dpr = Math.min(window.devicePixelRatio || 1, 4)
  const rect = canvas.getBoundingClientRect()
  const w = Math.max(40, rect.width)
  const h = Math.max(20, rect.height)
  const bw = Math.max(40, Math.round(w * dpr))
  const bh = Math.max(20, Math.round(h * dpr))
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw
    canvas.height = bh
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(bw / w, 0, 0, bh / h, 0, 0)
  ctx.clearRect(0, 0, w, h)
  return { ctx, w, h }
}

function niceAxisTicks(rawMax, targetCount = 4, integerOnly = false) {
  const safeMax = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : (integerOnly ? 4 : 1)
  const steps = Math.max(1, targetCount - 1)
  const rawStep = safeMax / steps
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)))
  const norm = rawStep / mag
  let niceMult = 1
  if (norm <= 1) niceMult = 1
  else if (norm <= 2) niceMult = 2
  else if (norm <= 2.5) niceMult = 2.5
  else if (norm <= 5) niceMult = 5
  else niceMult = 10
  let step = niceMult * mag
  if (integerOnly && step < 1) step = 1
  else if (integerOnly) step = Math.ceil(step)
  const max = Math.max(step, Math.ceil(safeMax / step) * step)
  const ticks = []
  const count = Math.round(max / step)
  for (let i = 0; i <= count; i++) {
    const val = +(i * step).toFixed(6)
    ticks.push(val)
  }
  return { max, step, ticks }
}

function fmtCompactMoney(val, sym) {
  const v = Number(val || 0)
  if (v === 0) return `${sym}0`
  if (v >= 10000) return `${sym}${(v / 1000).toFixed(0)}k`
  if (v >= 1000) return `${sym}${(v / 1000).toFixed(1)}k`
  if (v >= 10) return `${sym}${Math.round(v)}`
  if (v >= 1) return `${sym}${v.toFixed(1)}`
  return `${sym}${v.toFixed(2)}`
}

function fmtExactMoney(val, sym) {
  const v = Number(val || 0)
  if (v === 0) return `${sym}0.00`
  if (v > 0 && v < 0.01) return `${sym}${v.toFixed(4)}`
  if (v >= 1000) return `${sym}${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  return `${sym}${v.toFixed(2)}`
}

function fmtCompactCount(val) {
  const v = Number(val || 0)
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`
  if (v >= 1e3) return `${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)}k`
  return String(Math.round(v))
}

function resolveBucketMs(series, explicitBucketMs) {
  if (Number(explicitBucketMs) > 0) return Number(explicitBucketMs)
  if (series && series.length >= 2) {
    const diff = Number(series[1].ts) - Number(series[0].ts)
    if (diff > 0) return diff
  }
  return 60_000
}

function pad2(n) { return String(n).padStart(2, '0') }

function fmtAxisTime(ts, bucketMs, range) {
  if (!ts) return ''
  const d = new Date(ts)
  if (range === 'live' || bucketMs < 120_000) {
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
  }
  if (range === '24h' || bucketMs < 6 * 3600_000) {
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
  }
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

function fmtBucketRange(ts, bucketMs, range) {
  if (!ts) return '—'
  const start = new Date(ts)
  const end = new Date(ts + Math.max(1000, bucketMs || 60_000))
  const sDate = `${pad2(start.getMonth() + 1)}-${pad2(start.getDate())}`
  const eDate = `${pad2(end.getMonth() + 1)}-${pad2(end.getDate())}`
  if (bucketMs >= 20 * 3600_000) {
    const endInc = new Date(ts + bucketMs - 1000)
    const eIncDate = `${pad2(endInc.getMonth() + 1)}-${pad2(endInc.getDate())}`
    return sDate === eIncDate ? `${start.getFullYear()}-${sDate}` : `${sDate} ~ ${eIncDate}`
  }
  if (range === 'live' || bucketMs < 120_000) {
    return `${pad2(start.getHours())}:${pad2(start.getMinutes())}:${pad2(start.getSeconds())} – ${pad2(end.getHours())}:${pad2(end.getMinutes())}:${pad2(end.getSeconds())}`
  }
  const sHm = `${pad2(start.getHours())}:${pad2(start.getMinutes())}`
  const eHm = `${pad2(end.getHours())}:${pad2(end.getMinutes())}`
  return sDate === eDate ? `${sDate} ${sHm} – ${eHm}` : `${sDate} ${sHm} – ${eDate} ${eHm}`
}

function pickTickIndices(n, maxTicks) {
  if (n <= 0) return []
  if (n === 1) return [0]
  const count = Math.max(2, Math.min(n, maxTicks))
  const set = new Set([0, n - 1])
  for (let i = 1; i < count - 1; i++) {
    set.add(Math.round((i / (count - 1)) * (n - 1)))
  }
  return Array.from(set).sort((a, b) => a - b)
}

function useChartSize(ref) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let rafId = 0
    const measure = () => {
      const rect = el.getBoundingClientRect()
      const w = Math.max(0, Math.round(rect.width))
      const h = Math.max(0, Math.round(rect.height))
      setSize(prev => (prev.w === w && prev.h === h ? prev : { w, h }))
    }
    const schedule = () => {
      if (rafId) cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(measure)
    }
    measure()
    rafId = requestAnimationFrame(measure)
    let ro = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(schedule)
      ro.observe(el)
    }
    window.addEventListener('resize', schedule)
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(schedule).catch(() => {})
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      if (ro) ro.disconnect()
      window.removeEventListener('resize', schedule)
    }
  }, [ref])
  return size
}

function ChartTooltipOverlay({ tip, onUnpin }) {
  const tipRef = useRef(null)
  const [pos, setPos] = useState({ left: -9999, top: -9999 })

  useEffect(() => {
    if (!tip) return
    const el = tipRef.current
    const vw = window.innerWidth || 1280
    const vh = window.innerHeight || 800
    const tw = el ? el.offsetWidth : (tip.compact ? 190 : 256)
    const th = el ? el.offsetHeight : (tip.compact ? 72 : 165)
    const margin = 12
    const offset = 14
    let left = (tip.clientX || 0) + offset
    if (left + tw > vw - margin) {
      left = (tip.clientX || 0) - tw - offset
    }
    left = Math.max(margin, Math.min(vw - tw - margin, left))
    let top = (tip.clientY || 0) - th - 10
    if (top < margin) {
      top = (tip.clientY || 0) + offset
    }
    top = Math.max(margin, Math.min(vh - th - margin, top))
    setPos({ left: Math.round(left), top: Math.round(top) })
  }, [tip])

  if (!tip) return null

  return jsxs('div', {
    ref: tipRef,
    className: `am-chart-tip${tip.compact ? ' compact' : ''}${tip.pinned ? ' pinned' : ''}`,
    style: { left: pos.left, top: pos.top },
    onClick: e => e.stopPropagation(),
    children: [
      jsxs('div', {
        className: 'am-tip-head',
        children: [
          jsx('span', { className: 'am-tip-title', children: tip.title }),
          tip.badge
            ? jsx('span', { className: `am-tip-badge ${tip.badge.tone || 'ok'}`, children: tip.badge.text })
            : (tip.pinned ? jsx('span', { className: 'am-tip-badge pin', onClick: onUnpin, title: '点击解除锁定', children: '已锁定 ×' }) : null)
        ]
      }),
      jsx('div', {
        className: 'am-tip-rows',
        children: (tip.rows || []).map((r, i) =>
          r.divider
            ? jsx('div', { className: 'am-tip-div' }, 'div-' + i)
            : jsxs('div', {
                className: 'am-tip-row',
                children: [
                  jsxs('span', {
                    className: 'am-tip-k',
                    children: [
                      r.color ? jsx('span', { className: `am-tip-swatch${r.round ? ' round' : ''}`, style: { background: r.color } }) : null,
                      r.label
                    ]
                  }),
                  jsx('span', { className: `am-tip-v${r.tone ? ' ' + r.tone : ''}`, children: r.value })
                ]
              }, 'row-' + i)
        )
      }),
      tip.providers && tip.providers.length > 0 ? jsxs('div', {
        children: [
          jsx('div', { className: 'am-tip-div' }),
          jsx('div', {
            className: 'am-tip-prov-bar',
            children: tip.providers.map(p =>
              jsx('div', { style: { width: `${Math.max(4, p.pct)}%`, background: p.color } }, p.name)
            )
          }),
          jsx('div', {
            className: 'am-tip-prov-list',
            children: tip.providers.map(p =>
              jsxs('span', {
                style: { display: 'inline-flex', alignItems: 'center', gap: 4 },
                children: [
                  jsx('span', { className: 'am-tip-swatch round', style: { background: p.color } }),
                  `${p.name} ${fmtNum(p.tokens)} (${p.pct}%)`
                ]
              }, p.name)
            )
          })
        ]
      }) : null,
      jsxs('div', {
        className: 'am-tip-foot',
        children: [
          jsx('span', { children: tip.pinned ? '已锁定 · 点击图表或按 ESC 取消' : '点击可锁定明细' }),
          tip.pinned ? jsx('span', { className: 'am-tip-badge pin', onClick: onUnpin, children: '关闭' }) : null
        ]
      })
    ]
  })
}

function WorkerSparkChart({ series, bucketMs, range, currency, fx, onTip, pinnedTip }) {
  const wrapRef = useRef(null)
  const { w, h } = useChartSize(wrapRef)
  const [hoverIdx, setHoverIdx] = useState(null)
  const mult = currency === 'CNY' ? fx : 1
  const sym = currency === 'CNY' ? '¥' : '$'
  const bMs = resolveBucketMs(series, bucketMs)
  const pinnedIdx = pinnedTip && pinnedTip.chartId === 'worker' ? pinnedTip.idx : null
  const activeIdx = pinnedIdx !== null ? pinnedIdx : hoverIdx

  if (!series || series.length < 2) {
    return jsx('div', { ref: wrapRef, className: 'am-cwrap', children: jsx('div', { className: 'am-chart-empty', children: '等待吞吐数据...' }) })
  }

  const padL = 3, padR = 4, padT = 6, padB = 4
  const pw = Math.max(10, w - padL - padR)
  const ph = Math.max(10, h - padT - padB)
  const vals = series.map(b => Number(b.tasks || 0))
  const maxVal = Math.max(4, ...vals)
  const pts = vals.map((v, i) => ({
    x: padL + (i / (vals.length - 1)) * pw,
    y: padT + ph - (v / maxVal) * ph,
  }))
  const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')
  const areaD = `${lineD} L${pts[pts.length - 1].x.toFixed(2)},${(padT + ph).toFixed(2)} L${pts[0].x.toFixed(2)},${(padT + ph).toFixed(2)} Z`

  const buildPayload = (idx, clientX, clientY, pinned) => {
    const b = series[idx]
    return {
      chartId: 'worker',
      idx,
      pinned,
      compact: true,
      clientX,
      clientY,
      title: fmtBucketRange(b.ts, bMs, range),
      rows: [
        { label: '调用次数', value: `${fmtNum(b.tasks || 0)} calls`, color: 'var(--am-accent)', round: true },
        { label: '时段成本', value: fmtExactMoney((b.costUsd || 0) * mult, sym), tone: 'am-orange' },
      ]
    }
  }

  const resolveIdx = (e) => {
    const rect = wrapRef.current?.getBoundingClientRect()
    if (!rect) return 0
    const rx = e.clientX - rect.left
    return Math.max(0, Math.min(series.length - 1, Math.round(((rx - padL) / Math.max(1, pw)) * (series.length - 1))))
  }

  const onMove = (e) => {
    if (pinnedTip) return
    const idx = resolveIdx(e)
    setHoverIdx(idx)
    onTip(buildPayload(idx, e.clientX, e.clientY, false))
  }
  const onLeave = () => {
    setHoverIdx(null)
    if (!pinnedTip) onTip(null)
  }
  const onClick = (e) => {
    e.stopPropagation()
    const idx = resolveIdx(e)
    if (pinnedIdx === idx) {
      onTip(null)
    } else {
      onTip(buildPayload(idx, e.clientX, e.clientY, true))
    }
  }

  const activePt = activeIdx !== null && pts[activeIdx] ? pts[activeIdx] : null
  const lastPt = pts[pts.length - 1]

  return jsx('div', {
    ref: wrapRef,
    className: 'am-cwrap',
    children: w > 20 && h > 12 ? jsxs('svg', {
      width: w,
      height: h,
      viewBox: `0 0 ${w} ${h}`,
      children: [
        jsx('defs', {
          children: jsxs('linearGradient', {
            id: 'am-worker-grad', x1: '0', y1: '0', x2: '0', y2: '1',
            children: [
              jsx('stop', { offset: '0%', stopColor: 'var(--am-accent)', stopOpacity: '0.32' }),
              jsx('stop', { offset: '100%', stopColor: 'var(--am-accent)', stopOpacity: '0.02' }),
            ]
          })
        }),
        jsx('path', { d: areaD, fill: 'url(#am-worker-grad)' }),
        jsx('path', { d: lineD, fill: 'none', stroke: 'var(--am-accent)', strokeWidth: '1.7', strokeLinejoin: 'round', strokeLinecap: 'round' }),
        activePt ? jsxs(React.Fragment, {
          children: [
            jsx('line', { className: 'am-chart-crosshair', x1: Math.round(activePt.x) + 0.5, y1: padT, x2: Math.round(activePt.x) + 0.5, y2: padT + ph }),
            jsx('circle', { cx: activePt.x, cy: activePt.y, r: 5.5, fill: 'var(--am-accent)', fillOpacity: '0.24' }),
            jsx('circle', { cx: activePt.x, cy: activePt.y, r: 2.8, fill: 'var(--am-accent)', stroke: 'var(--am-surface)', strokeWidth: '1.3' }),
          ]
        }) : jsx('circle', { cx: lastPt.x, cy: lastPt.y, r: 2.6, fill: 'var(--am-accent)' }),
        jsx('rect', {
          x: 0, y: 0, width: w, height: h, fill: 'transparent', style: { cursor: 'crosshair' },
          onPointerMove: onMove, onPointerLeave: onLeave, onClick
        })
      ]
    }) : null
  })
}

function ThroughputChart({ series, bucketMs, range, currency, fx, providerColors, themeMode, onTip, pinnedTip }) {
  const wrapRef = useRef(null)
  const { w, h } = useChartSize(wrapRef)
  const [hoverIdx, setHoverIdx] = useState(null)
  const mult = currency === 'CNY' ? fx : 1
  const sym = currency === 'CNY' ? '¥' : '$'
  const bMs = resolveBucketMs(series, bucketMs)
  const pinnedIdx = pinnedTip && pinnedTip.chartId === 'throughput' ? pinnedTip.idx : null
  const activeIdx = pinnedIdx !== null ? pinnedIdx : hoverIdx

  if (!series || series.length < 2) {
    return jsx('div', { ref: wrapRef, className: 'am-cwrap', children: jsx('div', { className: 'am-chart-empty', children: '等待吞吐序列数据...' }) })
  }

  const vals = series.map(b => Number(b.tasks || 0))
  const riskVals = series.map(b => Number((b.asked || 0) * 2 + (b.blocked || 0) * 3))
  const hasRisk = riskVals.some(v => v > 0)
  const yScale = niceAxisTicks(Math.max(4, ...vals, ...(hasRisk ? riskVals : [0])), 3, true)

  const padL = 34, padR = 10, padT = 8, padB = 20
  const pw = Math.max(20, w - padL - padR)
  const ph = Math.max(20, h - padT - padB)
  const askH = ph * 0.34
  const threshY = Math.round(padT + askH) + 0.5

  const toX = (i) => padL + (i / (series.length - 1)) * pw
  const toY = (v) => padT + ph - (Math.min(yScale.max, v) / Math.max(1, yScale.max)) * ph

  const mainPts = vals.map((v, i) => ({ x: toX(i), y: toY(v) }))
  const mainD = mainPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')
  const areaD = `${mainD} L${mainPts[mainPts.length - 1].x.toFixed(2)},${(padT + ph).toFixed(2)} L${mainPts[0].x.toFixed(2)},${(padT + ph).toFixed(2)} Z`
  const riskPts = riskVals.map((v, i) => ({ x: toX(i), y: toY(v) }))
  const riskD = riskPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')
  const xTickIdxs = pickTickIndices(series.length, Math.max(3, Math.floor(pw / 86)))

  const buildPayload = (idx, clientX, clientY, pinned) => {
    const b = series[idx]
    const risky = (b.asked || 0) > 0 || (b.blocked || 0) > 0 || mainPts[idx].y < threshY
    const tokMap = b.tokens || {}
    const totalTok = Object.values(tokMap).reduce((s, n) => s + Number(n || 0), 0)
    const providers = ['CLAUDE', 'GPT', 'GEMINI', 'LOCAL']
      .map(name => ({
        name,
        tokens: Number(tokMap[name] || 0),
        pct: totalTok > 0 ? Math.round((Number(tokMap[name] || 0) / totalTok) * 100) : 0,
        color: providerColors?.[name] || 'var(--am-accent)',
      }))
      .filter(p => p.tokens > 0)
      .sort((a, b2) => b2.tokens - a.tokens)

    return {
      chartId: 'throughput',
      idx,
      pinned,
      clientX,
      clientY,
      title: fmtBucketRange(b.ts, bMs, range),
      badge: risky ? { text: 'ASK ZONE', tone: 'warn' } : { text: 'AUTO SAFE', tone: 'ok' },
      rows: [
        { label: '吞吐调用', value: `${fmtNum(b.tasks || 0)} calls`, color: themeMode === 'hud' ? 'var(--am-text)' : 'var(--am-accent)', round: true },
        { label: '需确认 / 拦截', value: `${b.asked || 0} 问询 · ${b.blocked || 0} 拦截`, color: 'var(--am-red)', round: true, tone: ((b.asked || 0) + (b.blocked || 0)) > 0 ? 'am-red' : '' },
        { divider: true },
        { label: '时段成本', value: fmtExactMoney((b.costUsd || 0) * mult, sym), tone: 'am-orange' },
        { label: '时段 Token', value: fmtNum(totalTok) },
      ],
      providers,
    }
  }

  const resolveIdx = (e) => {
    const rect = wrapRef.current?.getBoundingClientRect()
    if (!rect) return 0
    const rx = e.clientX - rect.left
    return Math.max(0, Math.min(series.length - 1, Math.round(((rx - padL) / Math.max(1, pw)) * (series.length - 1))))
  }

  const onMove = (e) => {
    if (pinnedTip) return
    const idx = resolveIdx(e)
    setHoverIdx(idx)
    onTip(buildPayload(idx, e.clientX, e.clientY, false))
  }
  const onLeave = () => {
    setHoverIdx(null)
    if (!pinnedTip) onTip(null)
  }
  const onClick = (e) => {
    e.stopPropagation()
    const idx = resolveIdx(e)
    if (pinnedIdx === idx) onTip(null)
    else onTip(buildPayload(idx, e.clientX, e.clientY, true))
  }

  const activeMain = activeIdx !== null ? mainPts[activeIdx] : null
  const activeRisk = activeIdx !== null && hasRisk ? riskPts[activeIdx] : null
  const lineStroke = themeMode === 'hud' ? 'var(--am-text)' : 'var(--am-accent)'

  return jsxs('div', {
    ref: wrapRef,
    className: 'am-cwrap',
    children: [
      w > 60 && h > 40 ? jsxs(React.Fragment, {
        children: [
          jsx('div', { className: 'am-zone-badge ask', style: { left: padL + 6, top: padT + 4 }, children: 'ASK ZONE · RISKY 先问你' }),
          jsx('div', { className: 'am-zone-badge safe', style: { left: padL + 6, bottom: padB + 4 }, children: 'AUTO ZONE · SAFE 直接做' }),
          jsxs('svg', {
            width: w,
            height: h,
            viewBox: `0 0 ${w} ${h}`,
            children: [
              jsxs('defs', {
                children: [
                  jsxs('linearGradient', {
                    id: 'am-tp-ask', x1: '0', y1: '0', x2: '0', y2: '1',
                    children: [
                      jsx('stop', { offset: '0%', stopColor: 'var(--am-red)', stopOpacity: '0.16' }),
                      jsx('stop', { offset: '100%', stopColor: 'var(--am-red)', stopOpacity: '0.01' }),
                    ]
                  }),
                  jsxs('linearGradient', {
                    id: 'am-tp-area', x1: '0', y1: '0', x2: '0', y2: '1',
                    children: [
                      jsx('stop', { offset: '0%', stopColor: lineStroke, stopOpacity: '0.16' }),
                      jsx('stop', { offset: '100%', stopColor: lineStroke, stopOpacity: '0.0' }),
                    ]
                  }),
                ]
              }),
              // Ask zone danger band
              jsx('rect', { x: padL, y: padT, width: pw, height: askH, fill: 'url(#am-tp-ask)' }),
              // Y-axis grid & labels
              yScale.ticks.map(tv => {
                const gy = Math.round(toY(tv)) + 0.5
                return jsxs('g', {
                  children: [
                    jsx('line', { className: 'am-chart-grid', x1: padL, y1: gy, x2: padL + pw, y2: gy }),
                    jsx('text', { className: 'am-chart-axis', x: padL - 6, y: gy + 3.5, textAnchor: 'end', children: fmtCompactCount(tv) })
                  ]
                }, 'yt-' + tv)
              }),
              // Threshold dashed line
              jsx('line', {
                x1: padL, y1: threshY, x2: padL + pw, y2: threshY,
                stroke: 'var(--am-accent)', strokeOpacity: '0.42', strokeWidth: '1', strokeDasharray: '4 4', shapeRendering: 'crispEdges'
              }),
              // Area + secondary risk line + main line
              jsx('path', { d: areaD, fill: 'url(#am-tp-area)' }),
              hasRisk ? jsx('path', {
                d: riskD, fill: 'none', stroke: 'var(--am-red)', strokeOpacity: '0.72',
                strokeWidth: '1.35', strokeLinejoin: 'round', strokeLinecap: 'round'
              }) : null,
              jsx('path', {
                d: mainD, fill: 'none', stroke: lineStroke, strokeWidth: '1.9',
                strokeLinejoin: 'round', strokeLinecap: 'round'
              }),
              // X-axis ticks
              xTickIdxs.map((idx, posIdx) => {
                const tx = toX(idx)
                const anchor = posIdx === 0 ? 'start' : posIdx === xTickIdxs.length - 1 ? 'end' : 'middle'
                return jsx('text', {
                  className: 'am-chart-axis',
                  x: tx,
                  y: h - 4,
                  textAnchor: anchor,
                  children: fmtAxisTime(series[idx].ts, bMs, range)
                }, 'xt-' + idx)
              }),
              // Active crosshair & points
              activeMain ? jsxs(React.Fragment, {
                children: [
                  jsx('line', { className: 'am-chart-crosshair', x1: Math.round(activeMain.x) + 0.5, y1: padT, x2: Math.round(activeMain.x) + 0.5, y2: padT + ph }),
                  activeRisk && riskVals[activeIdx] > 0 ? jsx('circle', { cx: activeRisk.x, cy: activeRisk.y, r: 3, fill: 'var(--am-red)', stroke: 'var(--am-surface)', strokeWidth: '1.3' }) : null,
                  jsx('circle', { cx: activeMain.x, cy: activeMain.y, r: 6.5, fill: lineStroke, fillOpacity: '0.22' }),
                  jsx('circle', { cx: activeMain.x, cy: activeMain.y, r: 3.3, fill: lineStroke, stroke: 'var(--am-surface)', strokeWidth: '1.5' }),
                ]
              }) : jsxs(React.Fragment, {
                children: [
                  jsx('circle', { cx: mainPts[mainPts.length - 1].x, cy: mainPts[mainPts.length - 1].y, r: 5, fill: lineStroke, fillOpacity: '0.22' }),
                  jsx('circle', { cx: mainPts[mainPts.length - 1].x, cy: mainPts[mainPts.length - 1].y, r: 2.6, fill: lineStroke }),
                ]
              }),
              jsx('rect', {
                x: padL, y: padT, width: pw, height: ph, fill: 'transparent', style: { cursor: 'crosshair' },
                onPointerMove: onMove, onPointerLeave: onLeave, onClick
              })
            ]
          })
        ]
      }) : null
    ]
  })
}

function ConnectorHeatmapChart({ heatmap, range, themeMode, onTip, pinnedTip }) {
  const wrapRef = useRef(null)
  const { w, h } = useChartSize(wrapRef)
  const [hoverCell, setHoverCell] = useState(null)

  const rows = heatmap?.rows || []
  const cols = heatmap?.cols || 18
  const fromTs = heatmap?.from || 0
  const bMs = heatmap?.bucketMs || 0
  const pinnedCell = pinnedTip && pinnedTip.chartId === 'heatmap' ? pinnedTip.cell : null
  const activeCell = pinnedCell || hoverCell

  if (!rows.length) {
    return jsx('div', { ref: wrapRef, className: 'am-cwrap', children: jsx('div', { className: 'am-chart-empty', children: '暂无连接器调用矩阵' }) })
  }

  let maxCell = 1
  for (const r of rows) {
    for (const v of (r.cells || [])) {
      if (v > maxCell) maxCell = v
    }
  }

  const labelW = 58
  const padT = 2
  const padB = fromTs > 0 && bMs > 0 ? 16 : 4
  const padR = 4
  const gap = 3
  const gridW = Math.max(20, w - labelW - padR)
  const gridH = Math.max(20, h - padT - padB)
  const cw = Math.max(4, (gridW - gap * (cols - 1)) / cols)
  const ch = Math.max(7, (gridH - gap * (rows.length - 1)) / rows.length)

  const cellFill = (val) => {
    const t = val <= 0 ? 0 : Math.min(1, 0.22 + (val / maxCell) * 0.78)
    if (themeMode === 'hud') {
      if (t <= 0) return '#161210'
      if (t < 0.35) return '#4a1f10'
      if (t < 0.6) return '#9a3412'
      if (t < 0.85) return '#f97316'
      return '#fed7aa'
    }
    if (t <= 0) return 'var(--am-bar-track)'
    return 'var(--am-accent)'
  }

  const cellOpacity = (val) => {
    if (themeMode === 'hud') return 1
    const t = val <= 0 ? 0 : Math.min(1, 0.22 + (val / maxCell) * 0.78)
    if (t <= 0) return 0.72
    if (t < 0.35) return 0.28
    if (t < 0.6) return 0.5
    if (t < 0.85) return 0.75
    return 0.96
  }

  const buildPayload = (rIdx, cIdx, clientX, clientY, pinned) => {
    const row = rows[rIdx]
    const val = Number(row?.cells?.[cIdx] || 0)
    const share = row?.calls > 0 ? ((val / row.calls) * 100).toFixed(1) + '%' : '0%'
    const slotTs = fromTs > 0 && bMs > 0 ? fromTs + cIdx * bMs : 0
    const slotTitle = slotTs > 0 ? fmtBucketRange(slotTs, bMs, range) : `时段 #${cIdx + 1} / ${cols}`
    return {
      chartId: 'heatmap',
      cell: { rIdx, cIdx },
      pinned,
      clientX,
      clientY,
      title: `${row.name} · ${slotTitle}`,
      rows: [
        { label: '该时段调用', value: `${fmtNum(val)} calls`, color: val > 0 ? 'var(--am-accent)' : 'var(--am-text-muted)' },
        { label: '连接器总调用', value: `${fmtNum(row.calls || 0)} calls (${share})` },
        ...(row.avgLatencyMs ? [{ label: '平均响应延迟', value: `${row.avgLatencyMs} ms` }] : []),
      ]
    }
  }

  return jsx('div', {
    ref: wrapRef,
    className: 'am-cwrap',
    children: w > 60 && h > 30 ? jsxs('svg', {
      width: w,
      height: h,
      viewBox: `0 0 ${w} ${h}`,
      children: [
        rows.map((row, rIdx) => {
          const y = padT + rIdx * (ch + gap)
          const isRowActive = activeCell && activeCell.rIdx === rIdx
          const lbl = String(row.name || '')
          const shortLbl = lbl.length > 8 ? lbl.slice(0, 7) + '…' : lbl
          return jsxs('g', {
            children: [
              jsx('text', {
                className: `am-chart-rowlbl${isRowActive ? ' active' : (row.calls > 0 ? '' : ' dim')}`,
                x: 0,
                y: y + ch / 2 + 3.5,
                children: shortLbl
              }),
              (row.cells || []).map((val, cIdx) => {
                const x = labelW + cIdx * (cw + gap)
                const isActive = activeCell && activeCell.rIdx === rIdx && activeCell.cIdx === cIdx
                return jsx('rect', {
                  className: 'am-chart-cell',
                  x: x.toFixed(2),
                  y: y.toFixed(2),
                  width: cw.toFixed(2),
                  height: ch.toFixed(2),
                  rx: themeMode === 'hud' ? 1 : 2.5,
                  fill: cellFill(val),
                  fillOpacity: cellOpacity(val),
                  stroke: isActive ? 'var(--am-text)' : 'transparent',
                  strokeWidth: isActive ? 1.5 : 0,
                  style: { cursor: 'pointer' },
                  onPointerMove: e => {
                    if (pinnedTip) return
                    setHoverCell({ rIdx, cIdx })
                    onTip(buildPayload(rIdx, cIdx, e.clientX, e.clientY, false))
                  },
                  onPointerLeave: () => {
                    setHoverCell(null)
                    if (!pinnedTip) onTip(null)
                  },
                  onClick: e => {
                    e.stopPropagation()
                    if (pinnedCell && pinnedCell.rIdx === rIdx && pinnedCell.cIdx === cIdx) onTip(null)
                    else onTip(buildPayload(rIdx, cIdx, e.clientX, e.clientY, true))
                  }
                }, `c-${rIdx}-${cIdx}`)
              })
            ]
          }, `r-${row.name}-${rIdx}`)
        }),
        fromTs > 0 && bMs > 0 ? jsxs(React.Fragment, {
          children: [
            jsx('text', { className: 'am-chart-axis', x: labelW, y: h - 2, textAnchor: 'start', children: fmtAxisTime(fromTs, bMs, range) }),
            jsx('text', { className: 'am-chart-axis', x: labelW + gridW / 2, y: h - 2, textAnchor: 'middle', children: fmtAxisTime(fromTs + Math.floor(cols / 2) * bMs, bMs, range) }),
            jsx('text', { className: 'am-chart-axis', x: labelW + gridW, y: h - 2, textAnchor: 'end', children: fmtAxisTime(fromTs + cols * bMs, bMs, range) }),
          ]
        }) : null
      ]
    }) : null
  })
}

function CostTrendChart({ series, bucketMs, range, currency, fx, totalCostUsd, onTip, pinnedTip }) {
  const wrapRef = useRef(null)
  const { w, h } = useChartSize(wrapRef)
  const [hoverIdx, setHoverIdx] = useState(null)
  const mult = currency === 'CNY' ? fx : 1
  const sym = currency === 'CNY' ? '¥' : '$'
  const bMs = resolveBucketMs(series, bucketMs)
  const pinnedIdx = pinnedTip && pinnedTip.chartId === 'costTrend' ? pinnedTip.idx : null
  const activeIdx = pinnedIdx !== null ? pinnedIdx : hoverIdx

  if (!series || series.length === 0) {
    return jsx('div', { ref: wrapRef, className: 'am-cwrap', children: jsx('div', { className: 'am-chart-empty', children: '暂无成本时间序列数据' }) })
  }

  const vals = series.map(b => Number(b.costUsd || 0) * mult)
  let running = 0
  const cums = vals.map(v => (running += v))
  const totalDisplayed = Math.max(running, Number(totalCostUsd || 0) * mult)

  const barScale = niceAxisTicks(Math.max(0.01, ...vals), 4, false)
  const cumScale = niceAxisTicks(Math.max(0.01, running), 4, false)

  const padL = 48, padR = 50, padT = 12, padB = 22
  const pw = Math.max(20, w - padL - padR)
  const ph = Math.max(20, h - padT - padB)
  const step = pw / series.length
  const bw = Math.max(3, Math.min(28, step * 0.64))

  const toBarY = (v) => padT + ph - (v / Math.max(0.0001, barScale.max)) * ph
  const toCumY = (cv) => padT + ph - (cv / Math.max(0.0001, cumScale.max)) * ph
  const toCenterX = (i) => padL + (i + 0.5) * step

  const linePts = cums.map((cv, i) => ({ x: toCenterX(i), y: toCumY(cv) }))
  const lineD = linePts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')
  const xTickIdxs = pickTickIndices(series.length, Math.max(3, Math.floor(pw / 82)))

  const buildPayload = (idx, clientX, clientY, pinned) => {
    const b = series[idx]
    const segCost = vals[idx]
    const cumCost = cums[idx]
    const saveCost = Number(b.cacheSavingsUsd || 0) * mult
    const share = totalDisplayed > 0 ? ((segCost / totalDisplayed) * 100).toFixed(1) + '%' : '0%'
    const calls = Number(b.apiCalls || 0)
    const avgPerCall = calls > 0 ? fmtExactMoney(segCost / calls, sym) : '—'
    return {
      chartId: 'costTrend',
      idx,
      pinned,
      clientX,
      clientY,
      title: fmtBucketRange(b.ts, bMs, range),
      rows: [
        { label: '分段成本 (Bar)', value: `${fmtExactMoney(segCost, sym)} (${share})`, color: 'var(--am-accent)', tone: 'am-orange' },
        { label: '累计成本 (Line)', value: fmtExactMoney(cumCost, sym), color: 'var(--am-text)', round: true },
        { divider: true },
        { label: '缓存节省', value: fmtExactMoney(saveCost, sym), color: 'var(--am-green)', round: true, tone: saveCost > 0 ? 'am-green' : '' },
        { label: 'API 调用', value: `${fmtNum(calls)} calls (均 ${avgPerCall})` },
        { label: 'Token 总量', value: fmtNum(b.tokens || 0) },
      ]
    }
  }

  const resolveIdx = (e) => {
    const rect = wrapRef.current?.getBoundingClientRect()
    if (!rect) return 0
    const rx = e.clientX - rect.left
    return Math.max(0, Math.min(series.length - 1, Math.floor((rx - padL) / Math.max(1, step))))
  }

  const onMove = (e) => {
    if (pinnedTip) return
    const idx = resolveIdx(e)
    setHoverIdx(idx)
    onTip(buildPayload(idx, e.clientX, e.clientY, false))
  }
  const onLeave = () => {
    setHoverIdx(null)
    if (!pinnedTip) onTip(null)
  }
  const onClick = (e) => {
    e.stopPropagation()
    const idx = resolveIdx(e)
    if (pinnedIdx === idx) onTip(null)
    else onTip(buildPayload(idx, e.clientX, e.clientY, true))
  }

  const activePt = activeIdx !== null ? linePts[activeIdx] : null

  return jsx('div', {
    ref: wrapRef,
    className: 'am-cwrap',
    children: w > 80 && h > 40 ? jsxs('svg', {
      width: w,
      height: h,
      viewBox: `0 0 ${w} ${h}`,
      children: [
        jsx('defs', {
          children: jsxs('linearGradient', {
            id: 'am-cost-bar-grad', x1: '0', y1: '0', x2: '0', y2: '1',
            children: [
              jsx('stop', { offset: '0%', stopColor: 'var(--am-accent)', stopOpacity: '0.88' }),
              jsx('stop', { offset: '100%', stopColor: 'var(--am-accent)', stopOpacity: '0.2' }),
            ]
          })
        }),
        // Horizontal gridlines + Left Y (Bar) + Right Y (Cumulative)
        barScale.ticks.map((tv, i) => {
          const ratio = i / Math.max(1, barScale.ticks.length - 1)
          const gy = Math.round(padT + ph - ratio * ph) + 0.5
          const rVal = cumScale.max * ratio
          return jsxs('g', {
            children: [
              jsx('line', { className: 'am-chart-grid', x1: padL, y1: gy, x2: padL + pw, y2: gy }),
              jsx('text', { className: 'am-chart-axis', x: padL - 6, y: gy + 3.5, textAnchor: 'end', children: fmtCompactMoney(tv, sym) }),
              jsx('text', { className: 'am-chart-axis-r', x: padL + pw + 6, y: gy + 3.5, textAnchor: 'start', children: fmtCompactMoney(rVal, sym) }),
            ]
          }, 'cg-' + i)
        }),
        // Cost bars
        vals.map((v, i) => {
          const x = padL + i * step + (step - bw) / 2
          const bh = Math.max(v > 0 ? 2 : 0, (v / Math.max(0.0001, barScale.max)) * ph)
          const y = padT + ph - bh
          const isActive = activeIdx === i
          const isDimmed = activeIdx !== null && activeIdx !== i
          return jsx('rect', {
            className: 'am-chart-bar',
            x: x.toFixed(2),
            y: y.toFixed(2),
            width: bw.toFixed(2),
            height: bh.toFixed(2),
            rx: 2,
            fill: 'url(#am-cost-bar-grad)',
            opacity: isDimmed ? 0.42 : 1,
            stroke: isActive ? 'var(--am-accent)' : 'none',
            strokeWidth: isActive ? 1.2 : 0,
          }, 'cb-' + i)
        }),
        // Cumulative line
        series.length > 1 ? jsx('path', {
          d: lineD, fill: 'none', stroke: 'var(--am-text)', strokeOpacity: '0.88',
          strokeWidth: '1.75', strokeLinejoin: 'round', strokeLinecap: 'round'
        }) : null,
        // X-axis labels
        xTickIdxs.map((idx, posIdx) => {
          const tx = toCenterX(idx)
          const anchor = posIdx === 0 ? 'start' : posIdx === xTickIdxs.length - 1 ? 'end' : 'middle'
          return jsx('text', {
            className: 'am-chart-axis',
            x: posIdx === 0 ? padL : (posIdx === xTickIdxs.length - 1 ? padL + pw : tx),
            y: h - 4,
            textAnchor: anchor,
            children: fmtAxisTime(series[idx].ts, bMs, range)
          }, 'cxt-' + idx)
        }),
        // Active hover crosshair + cumulative dot
        activePt ? jsxs(React.Fragment, {
          children: [
            jsx('line', { className: 'am-chart-crosshair', x1: Math.round(activePt.x) + 0.5, y1: padT, x2: Math.round(activePt.x) + 0.5, y2: padT + ph }),
            jsx('circle', { cx: activePt.x, cy: activePt.y, r: 6, fill: 'var(--am-text)', fillOpacity: '0.18' }),
            jsx('circle', { cx: activePt.x, cy: activePt.y, r: 3.2, fill: 'var(--am-text)', stroke: 'var(--am-surface)', strokeWidth: '1.5' }),
          ]
        }) : null,
        jsx('rect', {
          x: padL, y: padT, width: pw, height: ph, fill: 'transparent', style: { cursor: 'crosshair' },
          onPointerMove: onMove, onPointerLeave: onLeave, onClick
        })
      ]
    }) : null
  })
}

// ---------------------------------------------------------------------------
// 3D Fiber Work Funnel Component (Preserves luminous 3D hyperboloid centerpiece
// with real telemetry left/right HUD rails and workflow/token mode switching)
// ---------------------------------------------------------------------------
function Funnel3D({
  pendingApproval,
  onDecision,
  recentDone,
  funnel,
  funnelMode,
  kpis,
  filters,
  providerColors,
  currency,
  fx,
  onSpinState,
  onToggleWorkspace,
  onToggleModel,
  onOpenSession,
  onOpenDetail,
  themeMode,
}) {
  const canvasRef = useRef(null)
  const pendingRef = useRef(Boolean(pendingApproval))
  const themeModeRef = useRef(themeMode)
  const modeRef = useRef(funnelMode)
  const flowMetaRef = useRef({ tpm: 0, cacheRatio: 0 })
  pendingRef.current = Boolean(pendingApproval)
  themeModeRef.current = themeMode
  modeRef.current = funnelMode
  flowMetaRef.current = {
    tpm: Number(kpis?.recentTasksPerMin || 0),
    cacheRatio: Math.max(0, Math.min(1, Number(funnel?.tokens?.cacheHitPct || kpis?.cacheHitPct || 0) / 100)),
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    let raf = 0
    let spin = 0.4
    let tilt = 0.24
    let dragging = false
    let lx = 0, ly = 0

    const strands = Array.from({ length: 220 }, (_, i) => ({
      a: (i / 220) * Math.PI * 2,
      twist: (i % 2 === 0 ? 1 : -1) * (1.55 + (i % 7) * 0.06),
      rs: 0.9 + (i % 9) * 0.02,
      br: 0.16 + ((i * 37) % 100) / 260,
    }))
    const parts = Array.from({ length: 120 }, (_, i) => ({
      y: Math.random() * 2 - 1,
      sp: 0.0045 + Math.random() * 0.0075,
      a: Math.random() * Math.PI * 2,
      tw: (Math.random() > 0.5 ? 1 : -1) * 1.6,
      sz: 0.9 + Math.random() * 1.6,
      slot: i / 120,
    }))

    const emitSpin = (isDragging) => {
      if (!onSpinState) return
      const deg = (((spin * 180) / Math.PI) % 360 + 360) % 360
      onSpinState({ dragging: isDragging, deg })
    }

    const onDown = (e) => { dragging = true; lx = e.clientX; ly = e.clientY; emitSpin(true) }
    const onMove = (e) => {
      if (!dragging) return
      spin += (e.clientX - lx) * 0.008
      tilt = Math.max(-0.55, Math.min(0.65, tilt + (e.clientY - ly) * 0.005))
      lx = e.clientX; ly = e.clientY
      emitSpin(true)
    }
    const onUp = () => {
      if (!dragging) return
      dragging = false
      emitSpin(false)
    }
    canvas.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)

    const proj = (x, y, z, cx, cy, sc) => {
      const cy1 = Math.cos(spin), sy1 = Math.sin(spin)
      const x1 = x * cy1 - z * sy1, z1 = x * sy1 + z * cy1
      const cx1 = Math.cos(tilt), sx1 = Math.sin(tilt)
      const y2 = y * cx1 - z1 * sx1, z2 = y * sx1 + z1 * cx1
      const p = 3.6 / (5.0 + z2)
      return { sx: cx + x1 * sc * p, sy: cy + y2 * sc * p, depth: z2, p }
    }
    const hRad = (yn) => Math.sqrt(0.085 * 0.085 + 0.72 * 0.72 * yn * yn)
    const rimR = hRad(1)

    let frameIdx = 0
    let pal = readCanvasTheme(canvas, themeModeRef.current)
    let greenRgb = resolveVarRgb(canvas, 'var(--am-green)', { r: 31, g: 138, b: 101 })
    let lastMode = themeModeRef.current
    const tick = () => {
      const prep = prepCanvas(canvas)
      if (prep) {
        const { w, h } = prep
        if (frameIdx % 20 === 0 || lastMode !== themeModeRef.current) {
          pal = readCanvasTheme(canvas, themeModeRef.current)
          greenRgb = resolveVarRgb(canvas, 'var(--am-green)', { r: 31, g: 138, b: 101 })
          lastMode = themeModeRef.current
        }
        const meta = flowMetaRef.current
        const speedMult = Math.min(1.55, 0.85 + Math.log1p(Math.max(0, meta.tpm)) * 0.22)
        if (!dragging) spin += 0.0042 * (0.9 + (speedMult - 0.85) * 0.25)

        // Centered cleanly between left and right HUD rails
        const cx = w * 0.5
        const cy = h * 0.49
        const sc = Math.min(w * 0.34, h * 0.47)
        const baseColor = pal.isHud ? { r: 255, g: 175, b: 115 } : pal.accent
        const midColor = pal.isHud
          ? { r: 255, g: 232, b: 204 }
          : pal.isLight
            ? mixRgb(pal.accent, { r: 15, g: 23, b: 42 }, 0.35)
            : mixRgb(pal.accent, { r: 245, g: 249, b: 255 }, 0.65)
        const coreCenter = pal.isHud
          ? { r: 255, g: 255, b: 245 }
          : pal.isLight
            ? pal.accent
            : { r: 240, g: 248, b: 255 }

        const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, sc * 0.54)
        if (pal.isLight) {
          halo.addColorStop(0, rgbaOf(pendingRef.current ? pal.red : pal.accent, 0.16))
          halo.addColorStop(0.45, rgbaOf(pendingRef.current ? pal.red : pal.accent, 0.05))
          halo.addColorStop(1, 'rgba(0,0,0,0)')
        } else {
          halo.addColorStop(0, pendingRef.current ? rgbaOf(pal.red, 0.32) : rgbaOf(midColor, 0.28))
          halo.addColorStop(0.38, pendingRef.current ? rgbaOf(pal.red, 0.14) : rgbaOf(pal.accent, 0.14))
          halo.addColorStop(1, 'rgba(0,0,0,0)')
        }
        ctx.fillStyle = halo
        ctx.fillRect(0, 0, w, h)

        ctx.save()
        ctx.globalCompositeOperation = pal.isLight ? 'source-over' : 'lighter'
        ctx.lineWidth = pal.isLight ? 0.68 : 0.72
        for (const s of strands) {
          const tA = s.a - s.twist * 0.5, bA = s.a + s.twist * 0.5
          const p1 = proj(Math.cos(tA) * rimR * s.rs, -0.95, Math.sin(tA) * rimR * s.rs, cx, cy, sc)
          const p2 = proj(Math.cos(bA) * rimR * s.rs, 0.95, Math.sin(bA) * rimR * s.rs, cx, cy, sc)
          const a = Math.max(0.05, Math.min(pal.isLight ? 0.28 : 0.4, s.br * (1.15 - (p1.depth + p2.depth) * 0.2)))
          const g = ctx.createLinearGradient(p1.sx, p1.sy, p2.sx, p2.sy)
          g.addColorStop(0, rgbaOf(baseColor, a * (pal.isLight ? 0.55 : 0.45)))
          g.addColorStop(0.5, rgbaOf(midColor, Math.min(pal.isLight ? 0.48 : 0.65, a * (pal.isLight ? 1.25 : 1.6))))
          g.addColorStop(1, rgbaOf(baseColor, a * (pal.isLight ? 0.55 : 0.45)))
          ctx.beginPath()
          ctx.moveTo(p1.sx, p1.sy)
          ctx.lineTo(p2.sx, p2.sy)
          ctx.strokeStyle = g
          ctx.stroke()
        }
        const isTokenView = modeRef.current === 'tokens'
        for (const pt of parts) {
          pt.y += pt.sp * speedMult
          if (pt.y > 1.04) { pt.y = -1.02; pt.a = Math.random() * Math.PI * 2 }
          const r = hRad(pt.y) * 0.95
          const th = pt.a + pt.tw * pt.y * 0.5
          const q = proj(Math.cos(th) * r, pt.y * 0.95, Math.sin(th) * r, cx, cy, sc)
          const nw = 1 - Math.min(1, Math.abs(pt.y))
          const isCachedPt = isTokenView && pt.slot < meta.cacheRatio
          const ptColor = isCachedPt
            ? (pal.isLight ? greenRgb : mixRgb(greenRgb, { r: 220, g: 255, b: 235 }, 0.35))
            : (pal.isLight ? midColor : (pal.isHud ? { r: 255, g: 215, b: 165 } : midColor))
          ctx.beginPath()
          ctx.arc(q.sx, q.sy, pt.sz * q.p, 0, Math.PI * 2)
          ctx.fillStyle = rgbaOf(ptColor, (pal.isLight ? 0.28 : 0.25) + nw * (pal.isLight ? 0.58 : 0.72))
          ctx.fill()
        }
        const core = proj(0, 0, 0, cx, cy, sc)
        const cr = (16 + Math.sin(spin * 6) * 2.5) * core.p
        const cg = ctx.createRadialGradient(core.sx, core.sy, 1, core.sx, core.sy, cr * 2.5)
        cg.addColorStop(0, rgbaOf(coreCenter, pal.isLight ? 0.9 : 0.96))
        cg.addColorStop(0.32, rgbaOf(pendingRef.current ? pal.red : pal.accent, pal.isLight ? 0.42 : 0.62))
        cg.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.beginPath()
        ctx.arc(core.sx, core.sy, cr * 2.5, 0, Math.PI * 2)
        ctx.fillStyle = cg
        ctx.fill()
        ctx.restore()

        frameIdx += 1
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      canvas.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [onSpinState])

  const channels = funnel?.channels || []
  const topWs = funnel?.topWorkspaces || []
  const topModels = funnel?.topModels || []
  const stages = funnel?.stages || {
    signals: kpis?.inboundItems || 0,
    apiCalls: kpis?.totalTasks || 0,
    autoPassed: Math.max(0, (kpis?.totalTasks || 0) - (kpis?.askedCount || 0)),
    asked: kpis?.askedCount || 0,
    blocked: kpis?.blockedSandbox || 0,
    delivered: kpis?.outboundDeliverables || 0,
  }
  const tok = funnel?.tokens || {
    total: kpis?.totalTokens || 0,
    input: 0,
    cacheRead: kpis?.totalCacheTokens || 0,
    cacheWrite: 0,
    output: 0,
    reasoning: 0,
    cacheHitPct: kpis?.cacheHitPct || 0,
    cacheSavingsUsd: kpis?.totalCacheSavingsUsd || 0,
  }

  const maxChanCalls = Math.max(1, ...channels.map(c => c.calls || 0))
  const maxWsCost = Math.max(0.0001, ...topWs.map(w => w.costUsd || 0))
  const maxWsCalls = Math.max(1, ...topWs.map(w => w.calls || 0))
  const maxModelCost = Math.max(0.0001, ...topModels.map(m => m.costUsd || 0))

  const tokSum = Math.max(1, tok.cacheRead + tok.input + tok.cacheWrite + tok.output + tok.reasoning)
  const cacheShare = Math.round((tok.cacheRead / tokSum) * 100)
  const inputShare = Math.round(((tok.input + tok.cacheWrite) / tokSum) * 100)
  const outputShare = Math.max(0, 100 - cacheShare - inputShare)

  const sigBase = Math.max(1, stages.signals)
  const callBarPct = stages.apiCalls > 0 ? Math.max(22, Math.min(86, Math.round((stages.apiCalls / sigBase) * 100))) : 0
  const gateBarPct = stages.apiCalls > 0 ? Math.max(18, Math.round((stages.autoPassed / Math.max(1, stages.apiCalls)) * callBarPct)) : 0
  const delivBarPct = stages.delivered > 0 ? Math.max(16, Math.round((stages.delivered / Math.max(1, stages.apiCalls)) * callBarPct)) : 0

  const tokenBreakdown = [
    { key: 'cacheRead', label: 'Cache 读', val: tok.cacheRead, color: 'var(--am-green)' },
    { key: 'input', label: '新输入 In', val: tok.input, color: 'var(--am-accent)' },
    { key: 'output', label: '输出 Out', val: tok.output, color: 'var(--am-chart-3)' },
    tok.reasoning > 0
      ? { key: 'reasoning', label: '推理 Reas', val: tok.reasoning, color: 'var(--am-chart-4)' }
      : { key: 'cacheWrite', label: 'Cache 写', val: tok.cacheWrite, color: 'var(--am-chart-4)' },
  ]

  return jsxs('div', {
    className: 'am-fstage',
    children: [
      jsx('canvas', { ref: canvasRef }),

      // LEFT RAIL: INTAKE (Channels + Top Workspaces | Token Composition + Top Models)
      jsxs('div', {
        className: 'am-frail am-frail-l',
        children: funnelMode === 'tokens'
          ? [
              jsxs('div', {
                className: 'am-fcard',
                children: [
                  jsxs('div', {
                    className: 'am-fcard-h',
                    children: [
                      jsx('span', { children: 'IN · TOKEN 构成' }),
                      jsx('span', { className: 'am-orange', children: fmtNum(tok.total) })
                    ]
                  }),
                  ...tokenBreakdown.map(item => {
                    const pct = tokSum > 0 ? ((item.val / tokSum) * 100) : 0
                    const w = item.val > 0 ? Math.max(3, Math.round(pct)) : 0
                    return jsxs('div', {
                      className: 'am-frow',
                      children: [
                        jsxs('div', {
                          className: 'am-frow-top',
                          children: [
                            jsx('span', { className: 'am-fname', children: item.label }),
                            jsx('span', { className: 'am-fval', children: `${fmtNum(item.val)} · ${pct >= 1 ? pct.toFixed(0) : pct.toFixed(1)}%` })
                          ]
                        }),
                        jsx('div', {
                          className: 'am-fbar',
                          children: jsx('div', { className: 'am-fbar-fill', style: { width: `${w}%`, background: item.color } })
                        })
                      ]
                    }, item.key)
                  })
                ]
              }),
              jsxs('div', {
                className: 'am-fcard',
                children: [
                  jsxs('div', {
                    className: 'am-fcard-h',
                    children: [
                      jsx('span', { children: 'TOP 模型' }),
                      jsx('span', { children: '点击筛选' })
                    ]
                  }),
                  ...(topModels.length > 0
                    ? topModels.slice(0, 4).map(m => {
                        const active = filters?.model === m.name
                        const w = m.costUsd > 0 ? Math.max(6, Math.round((m.costUsd / maxModelCost) * 100)) : 8
                        return jsxs('div', {
                          className: `am-frow am-fclick ${active ? 'am-factive' : ''}`,
                          onClick: () => onToggleModel && onToggleModel(m.name),
                          title: `${m.name} · ${fmtNum(m.calls)} calls · ${fmtNum(m.tokens)} tok`,
                          children: [
                            jsxs('div', {
                              className: 'am-frow-top',
                              children: [
                                jsx('span', { className: 'am-fname', children: m.name }),
                                jsx('span', { className: 'am-fval am-orange', children: `${fmtMoney(m.costUsd, currency, fx)} · ${m.pct}%` })
                              ]
                            }),
                            jsx('div', {
                              className: 'am-fbar',
                              children: jsx('div', { className: 'am-fbar-fill', style: { width: `${w}%`, background: providerColors?.[m.provider] || 'var(--am-accent)' } })
                            })
                          ]
                        }, m.name)
                      })
                    : [jsx('div', { className: 'am-mono', style: { padding: '4px 0' }, children: '暂无模型数据' })])
                ]
              })
            ]
          : [
              jsxs('div', {
                className: 'am-fcard',
                children: [
                  jsxs('div', {
                    className: 'am-fcard-h',
                    children: [
                      jsx('span', { children: 'IN · 真实入口渠道' }),
                      jsx('span', { children: `${channels.length} 源` })
                    ]
                  }),
                  ...(channels.length > 0
                    ? channels.slice(0, 4).map(c => {
                        const w = Math.max(6, Math.round(((c.calls || 0) / maxChanCalls) * 100))
                        return jsxs('div', {
                          className: 'am-frow',
                          title: `${c.name}: ${c.calls.toLocaleString()} calls · ${fmtMoney(c.costUsd, currency, fx)}`,
                          children: [
                            jsxs('div', {
                              className: 'am-frow-top',
                              children: [
                                jsx('span', { className: 'am-fname', children: c.name }),
                                jsx('span', { className: 'am-fval', children: `${fmtNum(c.calls)} · ${c.pct}%` })
                              ]
                            }),
                            jsx('div', {
                              className: 'am-fbar',
                              children: jsx('div', { className: 'am-fbar-fill', style: { width: `${w}%` } })
                            })
                          ]
                        }, c.name)
                      })
                    : [jsx('div', { className: 'am-mono', style: { padding: '4px 0' }, children: '等待流量接入...' })])
                ]
              }),
              jsxs('div', {
                className: 'am-fcard',
                children: [
                  jsxs('div', {
                    className: 'am-fcard-h',
                    children: [
                      jsx('span', { children: 'TOP 项目' }),
                      jsx('span', { children: filters?.workspace ? '已筛选' : '点击筛选' })
                    ]
                  }),
                  ...(topWs.length > 0
                    ? topWs.slice(0, 4).map(ws => {
                        const active = filters?.workspace === ws.name
                        const useCost = maxWsCost > 0.001 && ws.costUsd > 0
                        const w = useCost
                          ? Math.max(6, Math.round((ws.costUsd / maxWsCost) * 100))
                          : Math.max(6, Math.round(((ws.calls || 0) / maxWsCalls) * 100))
                        const wsLabel = ws.displayName || ws.name
                        return jsxs('div', {
                          className: `am-frow am-fclick ${active ? 'am-factive' : ''}`,
                          onClick: () => onToggleWorkspace && onToggleWorkspace(ws.name),
                          title: `${wsLabel} · ${ws.sessions} sessions · ${fmtNum(ws.calls)} calls`,
                          children: [
                            jsxs('div', {
                              className: 'am-frow-top',
                              children: [
                                jsx('span', { className: 'am-fname', children: wsLabel }),
                                jsx('span', { className: 'am-fval am-orange', children: useCost ? fmtMoney(ws.costUsd, currency, fx) : `${fmtNum(ws.calls)} calls` })
                              ]
                            }),
                            jsx('div', {
                              className: 'am-fbar',
                              children: jsx('div', { className: 'am-fbar-fill', style: { width: `${w}%`, background: active ? 'var(--am-green)' : 'var(--am-accent)' } })
                            })
                          ]
                        }, ws.name)
                      })
                    : [jsx('div', { className: 'am-mono', style: { padding: '4px 0' }, children: '暂无项目记录' })])
                ]
              })
            ]
      }),

      // RIGHT RAIL: PIPELINE & DELIVERABLES (or Approval Gate Callout when waiting)
      jsxs('div', {
        className: 'am-frail am-frail-r',
        children: [
          pendingApproval ? jsxs('div', {
            className: 'am-callout',
            children: [
              jsxs('div', {
                className: 'am-mono am-red',
                style: { fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5, marginBottom: 4 },
                children: [jsx('span', { className: 'am-dot am-dot-r' }), 'APPROVAL · WAITING 等你点头']
              }),
              jsx('div', { style: { fontSize: 11, marginBottom: 7 }, children: `${pendingApproval.id} · ${pendingApproval.title}` }),
              jsxs('div', {
                style: { display: 'flex', gap: 6 },
                children: [
                  jsx('button', { className: 'am-gbtn am-gbtn-ok', onClick: () => onDecision(pendingApproval.id, 'approve'), children: '批准放行' }),
                  jsx('button', { className: 'am-gbtn am-gbtn-no', onClick: () => onDecision(pendingApproval.id, 'deny'), children: '拒绝拦截' })
                ]
              })
            ]
          }) : null,

          ...(funnelMode === 'tokens'
            ? [
                jsxs('div', {
                  className: 'am-fcard',
                  children: [
                    jsxs('div', {
                      className: 'am-fcard-h',
                      children: [
                        jsx('span', { children: 'CACHE · 缓存压缩核心' }),
                        jsx('span', { className: 'am-green', children: `省 ${fmtMoney(tok.cacheSavingsUsd, currency, fx)}` })
                      ]
                    }),
                    jsxs('div', {
                      style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', margin: '1px 0 2px' },
                      children: [
                        jsx('span', { className: 'am-green', style: { fontFamily: 'var(--mono)', fontSize: 19, fontWeight: 800 }, children: `${Number(tok.cacheHitPct || 0).toFixed(1)}%` }),
                        jsx('span', { className: 'am-mono', children: 'PROMPT CACHE HIT' })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-fstack',
                      children: [
                        jsx('div', { style: { width: `${cacheShare}%`, background: 'var(--am-green)' }, title: `Cache Read ${cacheShare}%` }),
                        jsx('div', { style: { width: `${inputShare}%`, background: 'var(--am-accent)' }, title: `Input ${inputShare}%` }),
                        jsx('div', { style: { width: `${outputShare}%`, background: 'var(--am-chart-3)' }, title: `Output ${outputShare}%` })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-fkv',
                      style: { fontSize: 9, color: 'var(--am-text-dim)' },
                      children: [
                        jsx('span', { children: `Cache ${cacheShare}%` }),
                        jsx('span', { children: `In ${inputShare}%` }),
                        jsx('span', { children: `Out ${outputShare}%` })
                      ]
                    })
                  ]
                }),
                jsxs('div', {
                  className: 'am-fcard',
                  children: [
                    jsxs('div', {
                      className: 'am-fcard-h',
                      children: [
                        jsx('span', { children: 'UNIT COST · 单价效率' }),
                        jsx('span', { children: `${fmtNum(funnel?.activeSessions || 0)} SESS` })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-fkv',
                      children: [
                        jsx('span', { className: 'am-mono', children: '有效均价 / 1M tok' }),
                        jsx('strong', { className: 'am-orange', children: fmtMoney(funnel?.effectiveUsdPerMTok || 0, currency, fx) })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-fkv',
                      children: [
                        jsx('span', { className: 'am-mono', children: '均次 API 调用' }),
                        jsx('strong', { children: fmtMoney(funnel?.avgCostPerCallUsd || 0, currency, fx) })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-fkv',
                      children: [
                        jsx('span', { className: 'am-mono', children: '单会话均耗' }),
                        jsx('strong', { children: fmtMoney(funnel?.avgCostPerSessionUsd || 0, currency, fx) })
                      ]
                    })
                  ]
                }),
                jsxs('div', {
                  className: 'am-fcard',
                  children: [
                    jsxs('div', {
                      className: 'am-fcard-h',
                      children: [
                        jsx('span', { children: 'TOP 消耗项目' }),
                        jsx('span', { children: '点击筛选' })
                      ]
                    }),
                    ...(topWs.length > 0
                      ? topWs.slice(0, 3).map(ws => {
                          const active = filters?.workspace === ws.name
                          return jsxs('div', {
                            className: `am-frow am-fclick ${active ? 'am-factive' : ''}`,
                            onClick: () => onToggleWorkspace && onToggleWorkspace(ws.name),
                            children: [
                              jsxs('div', {
                                className: 'am-frow-top',
                                children: [
                                  jsx('span', { className: 'am-fname', children: ws.displayName || ws.name }),
                                  jsx('span', { className: 'am-fval am-orange', children: `${fmtMoney(ws.costUsd, currency, fx)} · ${ws.pct}%` })
                                ]
                              })
                            ]
                          }, ws.name)
                        })
                      : [jsx('div', { className: 'am-mono', children: '暂无项目花费' })])
                  ]
                })
              ]
            : [
                !pendingApproval ? jsxs('div', {
                  className: 'am-fcard',
                  children: [
                    jsxs('div', {
                      className: 'am-fcard-h',
                      children: [
                        jsx('span', { children: 'PIPELINE · 漏斗转化' }),
                        jsx('span', { className: 'am-orange', children: `${(funnel?.toolsPerCall || 0).toFixed(1)} tools/call` })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-frow',
                      children: [
                        jsxs('div', { className: 'am-frow-top', children: [jsx('span', { className: 'am-fname', children: '① 输入信号' }), jsx('span', { className: 'am-fval', children: fmtNum(stages.signals) })] }),
                        jsx('div', { className: 'am-fbar', children: jsx('div', { className: 'am-fbar-fill', style: { width: stages.signals > 0 ? '100%' : '0%' } }) })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-frow',
                      children: [
                        jsxs('div', { className: 'am-frow-top', children: [jsx('span', { className: 'am-fname', children: '② 模型调用' }), jsx('span', { className: 'am-fval', children: fmtNum(stages.apiCalls) })] }),
                        jsx('div', { className: 'am-fbar', children: jsx('div', { className: 'am-fbar-fill', style: { width: `${callBarPct}%` } }) })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-frow',
                      children: [
                        jsxs('div', { className: 'am-frow-top', children: [jsx('span', { className: 'am-fname', children: '③ 安全门控' }), jsx('span', { className: 'am-fval am-green', children: `${Number(kpis?.autoRate ?? 100).toFixed(1)}% · 拦 ${stages.blocked}` })] }),
                        jsx('div', { className: 'am-fbar', children: jsx('div', { className: 'am-fbar-fill', style: { width: `${gateBarPct}%`, background: stages.blocked > 0 ? 'var(--am-amber)' : 'var(--am-green)' } }) })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-frow',
                      children: [
                        jsxs('div', { className: 'am-frow-top', children: [jsx('span', { className: 'am-fname', children: '④ 完成交付' }), jsx('span', { className: 'am-fval am-orange', children: fmtNum(stages.delivered) })] }),
                        jsx('div', { className: 'am-fbar', children: jsx('div', { className: 'am-fbar-fill', style: { width: `${delivBarPct}%`, background: 'var(--am-chart-3)' } }) })
                      ]
                    })
                  ]
                }) : null,

                jsxs('div', {
                  className: 'am-fcard',
                  children: [
                    jsxs('div', {
                      className: 'am-fcard-h',
                      children: [
                        jsx('span', { children: `CACHE 命中 ${Number(tok.cacheHitPct || 0).toFixed(1)}%` }),
                        jsx('span', { className: 'am-green', children: `省 ${fmtMoney(tok.cacheSavingsUsd, currency, fx)}` })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-fstack',
                      children: [
                        jsx('div', { style: { width: `${cacheShare}%`, background: 'var(--am-green)' }, title: `Cache Read ${cacheShare}%` }),
                        jsx('div', { style: { width: `${inputShare}%`, background: 'var(--am-accent)' }, title: `Input ${inputShare}%` }),
                        jsx('div', { style: { width: `${outputShare}%`, background: 'var(--am-chart-3)' }, title: `Output ${outputShare}%` })
                      ]
                    })
                  ]
                }),

                jsxs('div', {
                  className: 'am-fcard',
                  children: [
                    jsxs('div', {
                      className: 'am-fcard-h',
                      children: [
                        jsx('span', { children: 'OUT · 最近交付' }),
                        jsx('span', { children: '点击看明细' })
                      ]
                    }),
                    ...(recentDone && recentDone.length > 0
                      ? recentDone.slice(0, 2).map(item =>
                          jsxs('div', {
                            className: 'am-fdeliv',
                            onClick: () => item.sessionId && onOpenDetail && onOpenDetail(item.sessionId, item.agent),
                            title: `${item.title}\n${item.workspace} · ${item.canonicalModel || item.model}`,
                            children: [
                              jsxs('div', {
                                className: 'am-frow-top',
                                children: [
                                  jsx('span', { className: 'am-fname am-orange', children: `${item.workspace} · ${item.canonicalModel || item.model}` }),
                                  item.sessionId
                                    ? jsx('button', {
                                        className: 'am-fdeliv-go',
                                        onClick: e => { e.stopPropagation(); onOpenSession && onOpenSession(item.sessionId, item.agent) },
                                        title: '打开原对话',
                                        children: '↗'
                                      })
                                    : null
                                ]
                              }),
                              jsx('div', { className: 'am-fdeliv-t', children: item.title }),
                              jsx('div', { className: 'am-mono', style: { fontSize: 9 }, children: `${fmtMoney(item.costUsd, currency, fx)} · ${fmtNum(item.tokens)} tok` })
                            ]
                          }, item.id)
                        )
                      : [jsx('div', { className: 'am-mono', style: { padding: '3px 0' }, children: '当前窗口暂无交付记录' })])
                  ]
                })
              ])
        ]
      }),

      jsx('div', {
        className: 'am-fbottom-hint',
        children: `IN ${fmtNum(stages.signals)} → OUT ${fmtNum(stages.delivered)} · 拖拽旋转 3D 漏斗`
      })
    ]
  })
}

// ---------------------------------------------------------------------------
// Desktop Native Window Controls Safe-Area Detector
// Clears Windows/Linux/WSLg top-right (- □ ×) caption controls when the host
// shell does not already inset the plugin page, without double-padding newer
// Portal shells, macOS (left traffic lights), fullscreen, or Web Dashboard.
// ---------------------------------------------------------------------------
function resolveCssLengthPx(hostEl, cssExpr) {
  if (!cssExpr || typeof document === 'undefined') return 0
  const trimmed = String(cssExpr).trim()
  if (!trimmed) return 0
  const directPx = /^(-?[\d.]+)px$/i.exec(trimmed)
  if (directPx) return Number(directPx[1]) || 0
  try {
    const parent = hostEl || document.body || document.documentElement
    const probe = document.createElement('div')
    probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;height:0;overflow:hidden;'
    probe.style.width = trimmed
    parent.appendChild(probe)
    const w = probe.getBoundingClientRect().width
    probe.remove()
    return Number.isFinite(w) ? w : 0
  } catch {
    return 0
  }
}

function measureWindowControlsTopInset(rootEl) {
  if (!rootEl || typeof window === 'undefined' || typeof document === 'undefined') return 0
  const rootRect = rootEl.getBoundingClientRect()
  if (rootRect.width <= 0 || rootRect.height <= 0) return 0

  let controlsBottom = 0
  let controlsLeft = window.innerWidth

  // 1. Exact DOM measurement for Hermes Desktop self-drawn caption cluster (- □ ×)
  const ctrlEl = document.querySelector('[data-window-controls]')
  if (ctrlEl) {
    const cr = ctrlEl.getBoundingClientRect()
    if (cr.width > 0 && cr.height > 0) {
      controlsBottom = Math.max(controlsBottom, cr.bottom)
      controlsLeft = Math.min(controlsLeft, cr.left)
    }
  }

  // 2. Native Electron / Chromium Window Controls Overlay (Windows/Linux titleBarOverlay)
  const wco = typeof navigator !== 'undefined' ? navigator.windowControlsOverlay : null
  if (wco && wco.visible && typeof wco.getTitlebarAreaRect === 'function') {
    try {
      const tr = wco.getTitlebarAreaRect()
      const rightGap = window.innerWidth - (tr.x + tr.width)
      if (rightGap > 24 && tr.height > 0) {
        controlsBottom = Math.max(controlsBottom, tr.y + tr.height)
        controlsLeft = Math.min(controlsLeft, tr.x + tr.width)
      }
    } catch {
      // ignore WCO probe failure
    }
  }

  // 3. Fallback to Hermes Desktop root CSS variables / attribute
  const docEl = document.documentElement
  if (controlsBottom === 0 && docEl) {
    const hasEndAttr = docEl.hasAttribute('data-window-controls-end')
    const cs = getComputedStyle(docEl)
    const rightPx = resolveCssLengthPx(docEl, cs.getPropertyValue('--window-controls-right'))
    if (hasEndAttr || rightPx > 24) {
      const topNativePx = resolveCssLengthPx(docEl, cs.getPropertyValue('--window-native-top'))
      const portalTopPx = docEl.getAttribute('data-shell') === 'portal' && window.innerWidth >= 640
        ? resolveCssLengthPx(docEl, cs.getPropertyValue('--portal-workspace-inset-top')) +
          resolveCssLengthPx(docEl, cs.getPropertyValue('--portal-chat-bar-height'))
        : 0
      controlsBottom = Math.max(topNativePx, portalTopPx, 36)
      controlsLeft = Math.min(controlsLeft, window.innerWidth - Math.max(rightPx, 138))
    }
  }

  // 4. Last-resort fallback for non-macOS Electron desktop builds that paint native
  //    titleBarOverlay without exposing [data-window-controls] or --window-controls-right
  if (controlsBottom === 0 && docEl) {
    const explicitRight = docEl.style.getPropertyValue('--window-controls-right').trim()
    const isDesktopHost = docEl.hasAttribute('data-shell') ||
      (typeof navigator !== 'undefined' && /electron/i.test(navigator.userAgent || ''))
    const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent || '')
    const isFullscreen = Boolean(document.fullscreenElement)
    if (isDesktopHost && !isMac && !isFullscreen && explicitRight !== '0px' && rootRect.top < 36 && rootRect.right > window.innerWidth - 150) {
      controlsBottom = docEl.getAttribute('data-shell') === 'portal' && window.innerWidth >= 640 ? 54 : 38
      controlsLeft = window.innerWidth - 148
    }
  }

  if (controlsBottom <= 0) return 0

  // Only add top inset if .am-root actually overlaps the top-right controls footprint
  const overlapsRight = rootRect.right > controlsLeft + 2
  const overlapTop = controlsBottom - rootRect.top
  if (!overlapsRight || overlapTop <= 2) return 0

  return Math.min(72, Math.ceil(overlapTop))
}

// ---------------------------------------------------------------------------
// Main Native Hermes Desktop Page
// ---------------------------------------------------------------------------
function AgentMonitorPage({ ctx }) {
  const [view, setView] = useState('hud') // hud | cost
  const [costTab, setCostTab] = useState('projects') // projects | kanban | sessions | pricing
  const [currency, setCurrency] = useState(() => localStorage.getItem('am_desktop_currency') || 'USD')
  const [themeMode, setThemeMode] = useState(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY)
      return saved === 'hud' ? 'hud' : 'hermes'
    } catch {
      return 'hermes'
    }
  })
  const [hostThemeTick, setHostThemeTick] = useState(0)
  const [fx, setFx] = useState(7.25)

  const [filters, setFilters] = useState({ range: '7d', workspace: '', provider: '', model: '', agent: '', q: '' })
  const [searchDraft, setSearchDraft] = useState('')
  const [facets, setFacets] = useState(null)
  const [snap, setSnap] = useState(null)
  const [offlineMsg, setOfflineMsg] = useState('')
  const [syncText, setSyncText] = useState('↻ 同步 Hermes')
  const [funnelMode, setFunnelMode] = useState('flow') // flow | tokens
  const [spinState, setSpinState] = useState({ dragging: false, deg: 0 })
  const [clock, setClock] = useState(() => {
    const d = new Date()
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
  })

  const [costSummary, setCostSummary] = useState(null)
  const [costProjects, setCostProjects] = useState(null)
  const [costProfiles, setCostProfiles] = useState(null)
  const [costKanban, setCostKanban] = useState(null)
  const [costSessions, setCostSessions] = useState(null)
  const [pricingCfg, setPricingCfg] = useState(null)
  const [pricingSaveMsg, setPricingSaveMsg] = useState('保存并全量重算历史成本')
  const [expandedChains, setExpandedChains] = useState(() => new Set())
  const [sessionModal, setSessionModal] = useState(null)
  const [winTopInset, setWinTopInset] = useState(0)
  const [chartTip, setChartTip] = useState(null)

  const rootRef = useRef(null)
  const pinnedTip = chartTip && chartTip.pinned ? chartTip : null
  const handleChartTip = useCallback((next) => setChartTip(next), [])
  const clearChartTip = useCallback(() => setChartTip(null), [])

  // Inject/update scoped stylesheet
  useEffect(() => {
    let el = document.getElementById(STYLE_ID)
    if (!el) {
      el = document.createElement('style')
      el.id = STYLE_ID
      document.head.appendChild(el)
    }
    el.textContent = SCOPED_CSS
    return () => {
      const existing = document.getElementById(STYLE_ID)
      if (existing) existing.remove()
    }
  }, [])

  // Watch host theme class/style changes so Canvas charts follow Dark/Light & accent swaps immediately
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return
    const obs = new MutationObserver(() => setHostThemeTick(t => t + 1))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] })
    return () => obs.disconnect()
  }, [])

  // Detect native/self-drawn Desktop window controls (- □ ×) overlapping the top-right corner
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return
    let rafId = 0
    const updateInset = () => {
      const next = measureWindowControlsTopInset(rootRef.current)
      setWinTopInset(prev => (prev === next ? prev : next))
    }
    const scheduleUpdate = () => {
      if (rafId) cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(updateInset)
    }
    updateInset()
    rafId = requestAnimationFrame(updateInset)

    window.addEventListener('resize', scheduleUpdate)
    const wco = typeof navigator !== 'undefined' ? navigator.windowControlsOverlay : null
    if (wco && typeof wco.addEventListener === 'function') {
      wco.addEventListener('geometrychange', scheduleUpdate)
    }
    let ro = null
    if (typeof ResizeObserver !== 'undefined' && rootRef.current) {
      ro = new ResizeObserver(scheduleUpdate)
      ro.observe(rootRef.current)
    }
    let mo = null
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(scheduleUpdate)
      mo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class', 'style', 'data-shell', 'data-window-controls-end', 'data-portal-sheet'],
      })
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      window.removeEventListener('resize', scheduleUpdate)
      if (wco && typeof wco.removeEventListener === 'function') {
        wco.removeEventListener('geometrychange', scheduleUpdate)
      }
      if (ro) ro.disconnect()
      if (mo) mo.disconnect()
    }
  }, [])

  // Live clock: calm 1s cadence in Hermes Native mode, high-frequency ms cadence in Classic HUD mode
  useEffect(() => {
    const updateClock = () => {
      const d = new Date()
      const base = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
      setClock(themeMode === 'hud' ? `${base}.${String(d.getMilliseconds()).padStart(3, '0')}` : base)
    }
    updateClock()
    const id = setInterval(updateClock, themeMode === 'hud' ? 80 : 1000)
    return () => clearInterval(id)
  }, [themeMode])

  const qs = useMemo(() => {
    const sp = new URLSearchParams()
    sp.set('range', filters.range || '7d')
    if (filters.workspace) sp.set('workspace', filters.workspace)
    if (filters.provider) sp.set('provider', filters.provider)
    if (filters.model) sp.set('model', filters.model)
    if (filters.agent) sp.set('agent', filters.agent)
    if (filters.q) sp.set('q', filters.q)
    return sp.toString()
  }, [filters])

  const loadFacets = useCallback(async () => {
    try {
      const f = await ctx.rest('/facets?range=all')
      if (f && f.offline) {
        setOfflineMsg(f.error || 'Agent Monitor 服务未启动')
        return
      }
      setFacets(f)
      setOfflineMsg('')
    } catch (err) {
      setOfflineMsg(String(err?.message || err))
    }
  }, [ctx])

  const loadHud = useCallback(async () => {
    try {
      const data = await ctx.rest('/query?' + qs)
      if (data && data.offline) {
        setOfflineMsg(data.error || 'Agent Monitor 服务未启动')
        return
      }
      setOfflineMsg('')
      if (data?.usdToCny) setFx(data.usdToCny)
      setSnap(data)
    } catch (err) {
      setOfflineMsg(String(err?.message || err))
    }
  }, [ctx, qs])

  const loadCost = useCallback(async () => {
    try {
      const [sum, kb] = await Promise.all([
        ctx.rest('/costs/summary?' + qs),
        ctx.rest('/costs/kanban?' + qs),
      ])
      if (sum?.offline) { setOfflineMsg(sum.error || '服务离线'); return }
      setOfflineMsg('')
      if (sum?.usdToCny) setFx(sum.usdToCny)
      setCostSummary(sum)
      setCostKanban(kb)

      if (costTab === 'projects') {
        setCostProjects(await ctx.rest('/costs/projects?' + qs))
      } else if (costTab === 'profiles') {
        try {
          const profRes = await ctx.rest('/costs/profiles?' + qs)
          if (profRes && Array.isArray(profRes.profiles)) {
            setCostProfiles(profRes)
          } else {
            setCostProfiles({ profiles: sum?.byAgent || [], totalCostUsd: sum?.totals?.totalCostUsd || 0 })
          }
        } catch {
          setCostProfiles({ profiles: sum?.byAgent || [], totalCostUsd: sum?.totals?.totalCostUsd || 0 })
        }
      } else if (costTab === 'sessions') {
        setCostSessions(await ctx.rest('/costs/sessions?' + qs + '&limit=60'))
      } else if (costTab === 'pricing') {
        setPricingCfg(await ctx.rest('/pricing'))
      }
    } catch (err) {
      setOfflineMsg(String(err?.message || err))
    }
  }, [ctx, qs, costTab])

  useEffect(() => { loadFacets() }, [loadFacets])

  useEffect(() => {
    loadHud()
    if (filters.range === 'live' && view === 'hud') {
      const t = setInterval(loadHud, POLL_LIVE_MS)
      return () => clearInterval(t)
    }
  }, [loadHud, filters.range, view])

  useEffect(() => {
    if (view === 'cost') loadCost()
  }, [view, loadCost])

  // Dismiss chart tooltips on ESC, outside click, scroll, or view/filter change
  useEffect(() => {
    setChartTip(null)
  }, [view, filters, currency])

  useEffect(() => {
    if (!chartTip) return
    const onKey = (e) => { if (e.key === 'Escape') setChartTip(null) }
    const onOutside = () => { if (chartTip.pinned) setChartTip(null) }
    const onScroll = () => { setChartTip(null) }
    window.addEventListener('keydown', onKey)
    window.addEventListener('click', onOutside)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('click', onOutside)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [chartTip])

  const handleApproval = useCallback(async (taskId, decision) => {
    try {
      await ctx.rest('/approvals/' + encodeURIComponent(taskId) + '/decision', {
        method: 'POST',
        body: { decision },
      })
      loadHud()
    } catch {
      // ignore
    }
  }, [ctx, loadHud])

  const handleSyncHermes = useCallback(async () => {
    setSyncText('↻ 同步中...')
    try {
      const out = await ctx.rest('/admin/import/hermes', { method: 'POST', body: {} })
      setSyncText(out?.ok ? `✓ ${fmtNum(out.importedApiCalls || 0)} calls` : '同步失败')
      await loadFacets()
      await loadHud()
      if (view === 'cost') await loadCost()
      setTimeout(() => setSyncText('↻ 同步 Hermes'), 2500)
    } catch {
      setSyncText('同步失败')
      setTimeout(() => setSyncText('↻ 同步 Hermes'), 2500)
    }
  }, [ctx, loadFacets, loadHud, loadCost, view])

  const openSessionModal = useCallback(async (sessionId, agentOrProfile) => {
    if (!sessionId) return
    setSessionModal({ loading: true, sessionId, agent: agentOrProfile })
    try {
      const data = await ctx.rest('/sessions/' + encodeURIComponent(sessionId))
      setSessionModal({ loading: false, sessionId, agent: agentOrProfile, data })
    } catch (err) {
      setSessionModal({ loading: false, sessionId, agent: agentOrProfile, error: String(err?.message || err) })
    }
  }, [ctx])

  const handleSavePricing = useCallback(async () => {
    if (!pricingCfg) return
    setPricingSaveMsg('重算中...')
    try {
      const out = await ctx.rest('/pricing', {
        method: 'PUT',
        body: {
          usdToCny: Number(pricingCfg.usdToCny) || 7.25,
          channelMultipliers: pricingCfg.channelMultipliers,
          models: Object.fromEntries(
            Object.entries(pricingCfg.models || {}).map(([k, m]) => [
              k,
              { input: Number(m.input), output: Number(m.output), cacheRead: Number(m.cacheRead), cacheWrite: Number(m.cacheWrite), clearTiers: false },
            ])
          ),
        },
      })
      if (out?.ok) {
        setFx(out.config.usdToCny)
        setPricingSaveMsg(`✓ 已重算 ${out.recalc?.updated || 0} 条`)
        await loadFacets()
        await loadHud()
        await loadCost()
        setTimeout(() => setPricingSaveMsg('保存并全量重算历史成本'), 2600)
      }
    } catch {
      setPricingSaveMsg('保存失败')
    }
  }, [ctx, pricingCfg, loadFacets, loadHud, loadCost])

  const toggleCurrency = () => {
    const next = currency === 'USD' ? 'CNY' : 'USD'
    setCurrency(next)
    try { localStorage.setItem('am_desktop_currency', next) } catch {}
  }

  const toggleThemeMode = () => {
    const next = themeMode === 'hermes' ? 'hud' : 'hermes'
    setThemeMode(next)
    try { localStorage.setItem(THEME_STORAGE_KEY, next) } catch {}
  }

  const providerColors = themeMode === 'hud' ? CLASSIC_PROVIDER_COLORS : NATIVE_PROVIDER_COLORS

  const k = snap?.kpis || {
    totalTasks: 0, completedTasks: 0, totalTokens: 0, totalCacheTokens: 0,
    totalCostUsd: 0, totalCacheSavingsUsd: 0, activeApps: 0, totalConnectors: 7,
    approvedPct: 100, autoRate: 100, askRate: 0, askedCount: 0, blockedSandbox: 0,
    hoursSaved: 0, tasksPerHour: 0, recentTasksPerMin: 0, avgLatencyMs: 0,
    zRisk: 0.08, zone: 'AUTO ZONE', inboundItems: 0, outboundDeliverables: 0,
    connCallsPerMin: 0, connAvgLatencyMs: 0,
  }
  const isHistory = filters.range !== 'live'
  const pendingApproval = snap?.pendingApprovals?.[0] || null
  const recentDone = (snap?.tasks || []).filter(t => t.status === 'DONE' || t.status === 'SENT').slice(0, 3)
  const funnelData = snap?.funnel || null
  const funnelSummaryText = spinState.dragging
    ? `SPIN ${spinState.deg.toFixed(1)}°`
    : `${fmtNum(funnelData?.activeSessions ?? k.activeSessions ?? 0)} SESS · ${Number(funnelData?.tokens?.cacheHitPct ?? k.cacheHitPct ?? 0).toFixed(1)}% CACHE · ${(funnelData?.toolsPerCall ?? 0).toFixed(1)} TOOLS/CALL`

  return jsxs('div', {
    ref: rootRef,
    className: 'am-root',
    'data-theme': themeMode,
    'data-has-win-spacer': winTopInset > 0 ? '1' : undefined,
    style: winTopInset > 0 ? { '--am-win-inset-top': `${winTopInset + 6}px` } : undefined,
    children: [
      winTopInset > 0 ? jsx('div', { className: 'am-win-spacer', style: { height: winTopInset }, 'aria-hidden': 'true' }) : null,
      jsxs('div', {
        className: 'am-body',
        children: [
          // TOP HEADER BAR
      jsxs('div', {
        className: 'am-bar',
        children: [
          jsxs('div', {
            className: 'am-brand',
            children: [
              jsx('div', {
                className: 'am-badge',
                children: themeMode === 'hud'
                  ? 'OW'
                  : jsx('svg', {
                      viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 2.1, strokeLinecap: 'round', strokeLinejoin: 'round',
                      children: jsx('polyline', { points: '22 12 18 12 15 21 9 3 6 12 2 12' })
                    })
              }),
              jsxs('div', {
                children: [
                  jsxs('div', {
                    className: 'am-sub',
                    children: [
                      jsx('span', { className: 'am-dot am-dot-o' }),
                      'HERMES DESKTOP NATIVE · REAL TELEMETRY & COST LEDGER',
                      jsx('span', { className: 'am-chip', children: snap?.ollama?.reachable ? `OLLAMA ONLINE (${snap.ollama.models?.length || 0})` : 'SQLITE WAL' })
                    ]
                  }),
                  jsxs('div', {
                    className: 'am-title',
                    children: [
                      jsx('span', { className: 'am-orange', children: snap?.host?.hostname || 'hermes' }),
                      jsx('span', { style: { color: 'var(--am-text-muted)', margin: '0 6px' }, children: '·' }),
                      'Agent Monitor'
                    ]
                  })
                ]
              })
            ]
          }),
          jsxs('div', {
            className: 'am-kpis',
            children: [
              jsxs('div', {
                className: 'am-vsw',
                children: [
                  jsx('button', { className: view === 'hud' ? 'active' : '', onClick: () => setView('hud'), children: 'LIVE HUD' }),
                  jsx('button', { className: view === 'cost' ? 'active' : '', onClick: () => setView('cost'), children: 'COST 成本账本' })
                ]
              }),
              jsxs('div', { className: 'am-kpi', children: [jsx('div', { className: 'am-kpi-l', children: 'CALLS' }), jsx('div', { className: 'am-kpi-v', children: fmtNum(k.totalTasks) })] }),
              jsxs('div', { className: 'am-kpi', children: [jsx('div', { className: 'am-kpi-l', children: 'TOKENS' }), jsx('div', { className: 'am-kpi-v', children: fmtNum(k.totalTokens) })] }),
              jsxs('div', {
                className: 'am-kpi am-kpi-cost',
                role: 'button',
                tabIndex: 0,
                onClick: () => setView('cost'),
                onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setView('cost') } },
                title: '点击切换多维成本账本',
                children: [
                  jsx('div', { className: 'am-kpi-l', children: 'EST. COST' }),
                  jsx('div', { className: 'am-kpi-v am-orange', children: fmtMoney(k.totalCostUsd, currency, fx) })
                ]
              }),
              jsxs('div', { className: 'am-kpi', children: [jsx('div', { className: 'am-kpi-l', children: 'APPROVED' }), jsx('div', { className: 'am-kpi-v am-amber', children: k.approvedPct.toFixed(1) + '%' })] }),
              jsxs('div', {
                style: { borderLeft: '1px solid var(--border)', paddingLeft: 10, textAlign: 'right' },
                children: [
                  jsx('div', { style: { fontSize: 12, fontWeight: 600, color: 'var(--am-text-2)' }, children: clock }),
                  jsxs('div', {
                    style: { display: 'flex', gap: 5, marginTop: 3, justifyContent: 'flex-end' },
                    children: [
                      jsx('button', {
                        className: 'am-btn',
                        onClick: toggleThemeMode,
                        title: themeMode === 'hermes' ? '当前跟随 Hermes 主题，点击切换为经典暗橙 HUD' : '当前为经典暗橙 HUD，点击切回跟随 Hermes 主题',
                        children: themeMode === 'hermes' ? '◐ 跟随主题' : '◈ 经典 HUD'
                      }),
                      jsx('button', { className: 'am-btn', onClick: toggleCurrency, children: currency === 'CNY' ? 'CNY ¥' : 'USD $' }),
                      jsx('button', { className: 'am-btn', onClick: handleSyncHermes, children: syncText })
                    ]
                  })
                ]
              })
            ]
          })
        ]
      }),

      // FILTER CONTROL BAR
      jsxs('div', {
        className: 'am-filters',
        children: [
          jsx('div', {
            className: 'am-ranges',
            children: ['live', '15m', '1h', '6h', '24h', '7d', '30d', 'all'].map(r =>
              jsx('button', {
                className: `am-rbtn ${r === 'live' ? 'live' : ''} ${filters.range === r ? 'active' : ''}`,
                onClick: () => setFilters(prev => ({ ...prev, range: r })),
                children: r === 'live' ? '● LIVE' : r.toUpperCase()
              }, r)
            )
          }),
          jsxs('div', {
            className: 'am-facets',
            children: [
              jsxs('select', {
                className: 'am-select',
                value: filters.workspace,
                onChange: e => setFilters(prev => ({ ...prev, workspace: e.target.value })),
                children: [
                  jsx('option', { value: '', children: '项目: 全部' }),
                  ...(facets?.projects || facets?.workspaces || []).map(w =>
                    jsx('option', { value: w.value, children: `${w.displayName || w.value} (${fmtMoney(w.costUsd || 0, currency, fx)})` }, w.value)
                  )
                ]
              }),
              jsxs('select', {
                className: 'am-select',
                value: filters.provider,
                onChange: e => setFilters(prev => ({ ...prev, provider: e.target.value })),
                children: [
                  jsx('option', { value: '', children: '厂商: 全部' }),
                  jsx('option', { value: 'GEMINI', children: 'GEMINI' }),
                  jsx('option', { value: 'CLAUDE', children: 'CLAUDE' }),
                  jsx('option', { value: 'GPT', children: 'GPT' }),
                  jsx('option', { value: 'LOCAL', children: 'LOCAL' })
                ]
              }),
              jsxs('select', {
                className: 'am-select',
                value: filters.model,
                onChange: e => setFilters(prev => ({ ...prev, model: e.target.value })),
                children: [
                  jsx('option', { value: '', children: '模型: 全部' }),
                  ...(facets?.models || []).map(m =>
                    jsx('option', { value: m.value, children: `${m.value} (${fmtMoney(m.costUsd || 0, currency, fx)})` }, m.value)
                  )
                ]
              }),
              jsxs('select', {
                className: 'am-select',
                value: filters.agent,
                onChange: e => setFilters(prev => ({ ...prev, agent: e.target.value })),
                children: [
                  jsx('option', { value: '', children: 'Agent: 全部' }),
                  ...(facets?.agents || []).map(a =>
                    jsx('option', { value: a.value, children: `${a.value} (${fmtMoney(a.costUsd || 0, currency, fx)})` }, a.value)
                  )
                ]
              }),
              jsx('input', {
                className: 'am-input',
                type: 'search',
                placeholder: '搜索任务 / 需求 / 命令...',
                value: searchDraft,
                onChange: e => {
                  const val = e.target.value
                  setSearchDraft(val)
                  setFilters(prev => ({ ...prev, q: val.trim() }))
                }
              }),
              (filters.workspace || filters.provider || filters.model || filters.agent || filters.q)
                ? jsx('button', {
                    className: 'am-btn',
                    onClick: () => {
                      setSearchDraft('')
                      setFilters(prev => ({ ...prev, workspace: '', provider: '', model: '', agent: '', q: '' }))
                    },
                    children: '重置筛选'
                  })
                : null
            ]
          })
        ]
      }),

      // OFFLINE / ROUTE-UNMOUNTED NOTICE
      offlineMsg ? jsxs('div', {
        className: 'am-bar am-offline',
        children: [
          jsx('span', {
            className: 'am-mono am-red',
            children: /404|Not Found/i.test(String(offlineMsg))
              ? `Hermes 插件 API 未挂载 (${offlineMsg}) · 请确认已安装并启用 agent-monitor 插件，然后重启 hermes-dashboard.service`
              : `监控后端请求失败 (${offlineMsg}) · 请确认已启用 agent-monitor 插件（如配置了外部 AGENT_MONITOR_URL 请检查目标服务）`
          }),
          jsx('button', { className: 'am-btn', onClick: () => { loadFacets(); loadHud(); if (view === 'cost') loadCost() }, children: '重试连接' })
        ]
      }) : null,

      // VIEW 1: LIVE HUD
      view === 'hud' ? jsxs('div', {
        className: 'am-grid',
        children: [
          // WORKER CARD
          jsxs('div', {
            className: 'am-panel am-p-worker',
            children: [
              jsxs('div', {
                className: 'am-phead',
                children: [
                  jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), `WORKER · ${(snap?.host?.hostname || 'LOCAL').toUpperCase()}`] }),
                  jsx('span', { className: 'am-mono am-green', children: isHistory ? filters.range.toUpperCase() : '● LIVE' })
                ]
              }),
              jsxs('div', {
                style: { display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 4 },
                children: [
                  jsx('span', { className: 'am-orange', style: { fontFamily: 'var(--mono)', fontSize: 23, fontWeight: 800 }, children: `+${k.hoursSaved.toFixed(1)} h` }),
                  jsx('span', { className: 'am-mono am-amber', children: `${fmtMoney(k.totalCostUsd, currency, fx)} · 省 ${fmtMoney(k.totalCacheSavingsUsd, currency, fx)}` })
                ]
              }),
              jsxs('div', {
                style: { display: 'flex', gap: 16, marginBottom: 4, fontFamily: 'var(--mono)' },
                children: [
                  jsxs('div', { children: [jsx('div', { className: 'am-kpi-l', children: 'CALLS/HR' }), jsx('div', { style: { fontWeight: 700 }, children: fmtNum(k.tasksPerHour) })] }),
                  jsxs('div', { children: [jsx('div', { className: 'am-kpi-l', children: 'AUTO OK' }), jsx('div', { className: 'am-orange', style: { fontWeight: 700 }, children: k.autoRate.toFixed(1) + '%' })] }),
                  jsxs('div', { children: [jsx('div', { className: 'am-kpi-l', children: 'ASKED' }), jsx('div', { style: { fontWeight: 700 }, children: String(k.askedCount) })] })
                ]
              }),
              jsx(WorkerSparkChart, {
                series: snap?.series,
                bucketMs: snap?.filters?.bucketMs,
                range: filters.range,
                currency,
                fx,
                onTip: handleChartTip,
                pinnedTip,
              })
            ]
          }),

          // THROUGHPUT CARD
          jsxs('div', {
            className: 'am-panel am-p-tp',
            children: [
              jsxs('div', {
                className: 'am-phead',
                children: [
                  jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), 'THROUGHPUT · CALLS / BUCKET'] }),
                  jsxs('span', { className: 'am-mono', children: [`Z-RISK ${k.zRisk.toFixed(2)} · `, jsx('span', { className: k.zRisk >= 0.55 ? 'am-red' : 'am-orange', children: k.zone })] })
                ]
              }),
              jsxs('div', {
                style: { flex: 1, display: 'flex', gap: 10, minHeight: 0 },
                children: [
                  jsx(ThroughputChart, {
                    series: snap?.series,
                    bucketMs: snap?.filters?.bucketMs,
                    range: filters.range,
                    currency,
                    fx,
                    providerColors,
                    themeMode,
                    onTip: handleChartTip,
                    pinnedTip,
                  }),
                  jsxs('div', {
                    style: { width: 94, borderLeft: '1px solid var(--border)', paddingLeft: 10, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', fontFamily: 'var(--mono)' },
                    children: [
                      jsxs('div', { children: [jsx('div', { className: 'am-kpi-l', children: 'AUTO / ASK' }), jsx('div', { className: 'am-orange', style: { fontSize: 13, fontWeight: 700 }, children: k.autoRate.toFixed(1) + '%' })] }),
                      jsxs('div', { children: [jsx('div', { className: 'am-kpi-l', children: 'CALLS / MIN' }), jsx('div', { style: { fontSize: 13, fontWeight: 700 }, children: String(k.recentTasksPerMin) })] }),
                      jsxs('div', { children: [jsx('div', { className: 'am-kpi-l', children: 'AVG LAT' }), jsx('div', { style: { fontSize: 13, fontWeight: 700 }, children: (k.avgLatencyMs / 1000).toFixed(1) + 's' })] })
                    ]
                  })
                ]
              })
            ]
          }),

          // 3D WORK FUNNEL
          jsxs('div', {
            className: 'am-panel am-p-funnel',
            children: [
              jsxs('div', {
                className: 'am-phead',
                children: [
                  jsxs('div', {
                    style: { display: 'flex', alignItems: 'center', gap: 10 },
                    children: [
                      jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), 'WORK FUNNEL · 工作漏斗'] }),
                      jsxs('div', {
                        className: 'am-ftabs',
                        children: [
                          jsx('button', { className: funnelMode === 'flow' ? 'active' : '', onClick: () => setFunnelMode('flow'), children: '工作流' }),
                          jsx('button', { className: funnelMode === 'tokens' ? 'active' : '', onClick: () => setFunnelMode('tokens'), children: 'Token 漏斗' })
                        ]
                      })
                    ]
                  }),
                  jsx('span', { className: 'am-mono', children: funnelSummaryText })
                ]
              }),
              jsx(Funnel3D, {
                pendingApproval,
                onDecision: handleApproval,
                recentDone,
                funnel: funnelData,
                funnelMode,
                kpis: k,
                filters,
                providerColors,
                currency,
                fx,
                onSpinState: setSpinState,
                onToggleWorkspace: ws => setFilters(prev => ({ ...prev, workspace: prev.workspace === ws ? '' : ws })),
                onToggleModel: m => setFilters(prev => ({ ...prev, model: prev.model === m ? '' : m })),
                onOpenSession: openNativeSession,
                onOpenDetail: openSessionModal,
                themeMode,
              })
            ]
          }),

          // MID RIGHT: LIVE TASKS + MODEL MIX
          jsxs('div', {
            className: 'am-mid-right',
            children: [
              jsxs('div', {
                className: 'am-panel',
                style: { flex: 1.3 },
                children: [
                  jsxs('div', {
                    className: 'am-phead',
                    children: [
                      jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), 'LIVE TASKS · 点击可跳转会话'] }),
                      jsx('span', { className: 'am-mono am-red', children: 'ASK BEFORE RISKY' })
                    ]
                  }),
                  jsx('div', {
                    className: 'am-scroll',
                    children: (snap?.tasks || []).slice(0, 14).map(t =>
                      jsxs('div', {
                        className: `am-task ${t.status}`,
                        children: [
                          jsxs('div', {
                            style: { display: 'flex', justifyContent: 'space-between', gap: 6, fontFamily: 'var(--mono)', fontSize: 10 },
                            children: [
                              jsxs('div', {
                                style: { display: 'flex', gap: 5, alignItems: 'center', minWidth: 0 },
                                children: [
                                  jsx('span', { className: 'am-chip', children: t.workspace }),
                                  jsx('span', { className: 'am-mono', children: `${t.agent} · ${fmtTime(t.ts, isHistory)}` })
                                ]
                              }),
                              jsx('span', { className: 'am-mono', children: jsxs(React.Fragment, { children: [jsx('strong', { className: 'am-orange', children: fmtMoney(t.costUsd, currency, fx) }), ` · ${fmtNum(t.tokens)}`] }) })
                            ]
                          }),
                          jsxs('div', {
                            style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 3 },
                            children: [
                              jsx('div', { style: { fontSize: 11, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: t.title, children: t.title }),
                              jsxs('div', {
                                style: { display: 'flex', gap: 4, flexShrink: 0 },
                                children: [
                                  t.status === 'ASK' ? jsx('button', { className: 'am-gbtn am-gbtn-ok', onClick: () => handleApproval(t.id, 'approve'), children: '批准' }) : null,
                                  t.status === 'ASK' ? jsx('button', { className: 'am-gbtn am-gbtn-no', onClick: () => handleApproval(t.id, 'deny'), children: '拒绝' }) : null,
                                  t.sessionId ? jsx('button', { className: 'am-btn', onClick: () => openNativeSession(t.sessionId, t.agent), title: '在 Hermes Desktop 打开原对话', children: '对话 ↗' }) : null,
                                  t.sessionId ? jsx('button', { className: 'am-btn', onClick: () => openSessionModal(t.sessionId, t.agent), children: '明细' }) : null
                                ]
                              })
                            ]
                          })
                        ]
                      }, t.id)
                    )
                  })
                ]
              }),

              jsxs('div', {
                className: 'am-panel',
                style: { flex: 0.85 },
                children: [
                  jsxs('div', {
                    className: 'am-phead',
                    children: [
                      jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), 'MODEL MIX · PROVIDER'] }),
                      jsx('span', { className: 'am-mono', children: 'TOKENS & COST' })
                    ]
                  }),
                  jsx('div', {
                    style: { display: 'flex', flexDirection: 'column', gap: 7, flex: 1, justifyContent: 'center', fontFamily: 'var(--mono)', fontSize: 10 },
                    children: (snap?.providerMix || []).map(p =>
                      jsxs('div', {
                        style: { display: 'grid', gridTemplateColumns: '52px 1fr 34px 66px', alignItems: 'center', gap: 7 },
                        children: [
                          jsx('span', { children: p.name }),
                          jsx('div', {
                            className: 'am-bar-track',
                            children: jsx('div', { style: { height: '100%', borderRadius: 3, width: `${Math.max(p.pct, p.tokens > 0 ? 4 : 0)}%`, background: providerColors[p.name] || 'var(--am-accent)' } })
                          }),
                          jsx('span', { className: 'am-num', children: `${p.pct}%` }),
                          jsx('span', { className: 'am-num am-orange', children: fmtMoney(p.costUsd || 0, currency, fx) })
                        ]
                      }, p.name)
                    )
                  })
                ]
              })
            ]
          }),

          // DECISION TRACE
          jsxs('div', {
            className: 'am-panel am-p-trace',
            children: [
              jsxs('div', {
                className: 'am-phead',
                children: [
                  jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), 'DECISION TRACE 决策日志'] }),
                  jsx('span', { className: 'am-mono am-green', children: 'LIVE' })
                ]
              }),
              jsx('div', {
                className: 'am-scroll',
                style: { fontFamily: 'var(--mono)', fontSize: 10 },
                children: (snap?.traces || []).slice(0, 16).map(tr =>
                  jsxs('div', {
                    style: { display: 'grid', gridTemplateColumns: '68px 42px 1fr', gap: 6 },
                    children: [
                      jsx('span', { className: 'am-mono', children: fmtTime(tr.ts, isHistory) }),
                      jsx('span', { className: tr.action === 'lock' || tr.action === 'ask' ? 'am-red' : 'am-orange', style: { fontWeight: 700 }, children: tr.action }),
                      jsx('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--sand)' }, title: tr.message, children: tr.message })
                    ]
                  }, tr.id)
                )
              })
            ]
          }),

          // CONNECTOR HEATMAP
          jsxs('div', {
            className: 'am-panel am-p-conn',
            children: [
              jsxs('div', {
                className: 'am-phead',
                children: [
                  jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), 'CONNECTOR CALLS 连接器'] }),
                  jsx('span', { className: 'am-mono', children: `${k.activeApps}/${k.totalConnectors} APPS` })
                ]
              }),
              jsx(ConnectorHeatmapChart, {
                heatmap: snap?.heatmap,
                range: filters.range,
                themeMode,
                onTip: handleChartTip,
                pinnedTip,
              }),
              jsxs('div', {
                className: 'am-mono',
                style: { display: 'flex', justifyContent: 'space-between', marginTop: 6, paddingTop: 5, borderTop: '1px solid var(--border)' },
                children: [
                  jsx('span', { children: `calls/m: ${k.connCallsPerMin}` }),
                  jsx('span', { children: `avg lat: ${k.connAvgLatencyMs}ms` })
                ]
              })
            ]
          }),

          // SANDBOX AUDIT
          jsxs('div', {
            className: 'am-panel am-p-sb',
            children: [
              jsxs('div', {
                className: 'am-phead',
                children: [
                  jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), 'SANDBOX 沙箱审计'] }),
                  jsx('span', { className: 'am-mono am-red', children: `${k.blockedSandbox} BLK` })
                ]
              }),
              jsx('div', {
                className: 'am-scroll',
                style: { fontFamily: 'var(--mono)', fontSize: 10 },
                children: (snap?.sandboxLogs || []).slice(0, 12).map(sb =>
                  jsxs('div', {
                    style: { display: 'flex', justifyContent: 'space-between', gap: 8 },
                    children: [
                      jsx('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--sand)' }, title: sb.command, children: '$ ' + sb.command }),
                      jsx('span', { className: sb.verdict === 'BLOCKED' ? 'am-red' : sb.verdict === 'SBOX' ? 'am-amber' : 'am-green', style: { fontWeight: 700, flexShrink: 0 }, children: sb.verdict })
                    ]
                  }, sb.id)
                )
              })
            ]
          })
        ]
      }) : null,

      // VIEW 2: COST LEDGER
      view === 'cost' ? jsxs('div', {
        style: { display: 'flex', flexDirection: 'column', gap: 8, flex: 1 },
        children: [
          // 4 HERO COST CARDS
          jsxs('div', {
            className: 'am-cost-kpis',
            children: [
              jsxs('div', {
                className: 'am-panel',
                children: [
                  jsxs('div', { className: 'am-phead', children: [jsx('div', { className: 'am-ptitle', children: 'TOTAL COST · 总成本' }), jsx('span', { className: 'am-mono', children: `${costSummary?.totals?.pricedCoveragePct ?? 100}% PRICED` })] }),
                  jsx('div', { className: 'am-cost-hero am-orange', children: fmtMoney(costSummary?.totals?.totalCostUsd, currency, fx) }),
                  jsx('div', { className: 'am-mono', children: `${fmtNum(costSummary?.totals?.apiCalls)} calls · ${fmtNum(costSummary?.totals?.totalTokens)} tok` })
                ]
              }),
              jsxs('div', {
                className: 'am-panel',
                children: [
                  jsxs('div', { className: 'am-phead', children: [jsx('div', { className: 'am-ptitle', children: 'CACHE SAVINGS · 缓存节省' }), jsx('span', { className: 'am-mono', children: 'PROMPT CACHE' })] }),
                  jsx('div', { className: 'am-cost-hero am-green', children: fmtMoney(costSummary?.totals?.totalCacheSavingsUsd, currency, fx) }),
                  jsx('div', { className: 'am-mono', children: `缓存读 ${fmtNum(costSummary?.totals?.cacheReadTokens)} tok` })
                ]
              }),
              jsxs('div', {
                className: 'am-panel',
                children: [
                  jsxs('div', { className: 'am-phead', children: [jsx('div', { className: 'am-ptitle', children: 'KANBAN CHAINS · 任务链' }), jsx('span', { className: 'am-mono', children: `${costKanban?.matchedChains || 0} CHAINS` })] }),
                  jsx('div', { className: 'am-cost-hero', children: fmtMoney(costKanban?.totalChainCostUsd, currency, fx) }),
                  jsx('div', { className: 'am-mono', children: `${costKanban?.totalChainSessions || 0} 关联会话 · 均摊去重` })
                ]
              }),
              jsxs('div', {
                className: 'am-panel',
                children: [
                  jsxs('div', { className: 'am-phead', children: [jsx('div', { className: 'am-ptitle', children: 'BURN RATE · 均价/日耗' }), jsx('span', { className: 'am-mono', children: 'AVG / SESSION' })] }),
                  jsx('div', { className: 'am-cost-hero am-amber', children: fmtMoney(costSummary?.totals?.avgCostPerSessionUsd, currency, fx) }),
                  jsx('div', { className: 'am-mono', children: `日均 ${fmtMoney(costSummary?.totals?.dailyBurnUsd, currency, fx)} · ${costSummary?.totals?.sessions || 0} sess` })
                ]
              })
            ]
          }),

          // COST TREND + MODEL BREAKDOWN
          jsxs('div', {
            className: 'am-cost-charts',
            children: [
              jsxs('div', {
                className: 'am-panel',
                children: [
                  jsxs('div', { className: 'am-phead', children: [jsx('div', { className: 'am-ptitle', children: 'COST TREND · 成本时间分布' }), jsx('span', { className: 'am-mono', children: 'BAR=分段 · LINE=累计' })] }),
                  jsx(CostTrendChart, {
                    series: costSummary?.series,
                    bucketMs: costSummary?.filters?.bucketMs,
                    range: filters.range,
                    currency,
                    fx,
                    totalCostUsd: costSummary?.totals?.totalCostUsd,
                    onTip: handleChartTip,
                    pinnedTip,
                  })
                ]
              }),
              jsxs('div', {
                className: 'am-panel',
                children: [
                  jsxs('div', { className: 'am-phead', children: [jsx('div', { className: 'am-ptitle', children: 'MODEL COST · 模型花费占比' }), jsx('span', { className: 'am-mono', children: 'OFFICIAL LIST' })] }),
                  jsx('div', {
                    className: 'am-scroll',
                    style: { fontFamily: 'var(--mono)', fontSize: 10 },
                    children: (() => {
                      const models = costSummary?.byModel || []
                      const maxC = Math.max(0.01, ...models.map(m => m.costUsd || 0))
                      const totC = costSummary?.totals?.totalCostUsd || 0
                      return models.slice(0, 12).map(m =>
                        jsxs('div', {
                          style: { display: 'grid', gridTemplateColumns: '136px 1fr 72px 48px', alignItems: 'center', gap: 7 },
                          children: [
                            jsx('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, children: m.model }),
                            jsx('div', { className: 'am-bar-track', children: jsx('div', { className: 'am-bar-fill', style: { width: `${Math.max(2, Math.round((m.costUsd / maxC) * 100))}%` } }) }),
                            jsx('span', { className: 'am-num am-orange', children: fmtMoney(m.costUsd, currency, fx) }),
                            jsx('span', { className: 'am-num am-mono', children: totC > 0 ? ((m.costUsd / totC) * 100).toFixed(1) + '%' : '0%' })
                          ]
                        }, m.model + m.provider)
                      )
                    })()
                  })
                ]
              })
            ]
          }),

          // 4 DIMENSION TABS
          jsxs('div', {
            className: 'am-panel',
            style: { flex: 1, minHeight: 340 },
            children: [
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingBottom: 8, marginBottom: 8, borderBottom: '1px solid var(--border)', flexWrap: 'wrap' },
                children: [
                  jsx('div', {
                    style: { display: 'flex', gap: 5, flexWrap: 'wrap' },
                    children: [
                      ['projects', '项目累计成本'],
                      ['profiles', 'Profile 成本分布'],
                      ['kanban', '需求看板任务链成本'],
                      ['sessions', '单会话成本排行'],
                      ['pricing', '官方定价表 & 渠道折扣'],
                    ].map(([id, label]) =>
                      jsx('button', {
                        className: `am-btn ${costTab === id ? 'active' : ''}`,
                        style: { padding: '5px 10px', fontSize: 11 },
                        onClick: () => setCostTab(id),
                        children: label
                      }, id)
                    )
                  }),
                  jsx('span', {
                    className: 'am-mono',
                    children: costTab === 'projects'
                      ? `按项目跨 Profile 汇总（${costProjects?.projects?.length || 0} 个项目${costProjects?.unassignedCostUsd > 0 ? ` · 非项目对话 ${fmtMoney(costProjects.unassignedCostUsd, currency, fx)} 已排除` : ''}）· 点击行筛选`
                      : costTab === 'profiles'
                        ? `按 Agent / Profile 维度统计（${(costProfiles?.profiles || costSummary?.byAgent || []).length} 个 Profile）· 点击行筛选`
                        : '点击「对话 ↗」可直接跳转 Hermes Desktop 原对话'
                  })
                ]
              }),

              // TAB: PROJECTS
              costTab === 'projects' ? jsx('div', {
                style: { overflow: 'auto', flex: 1 },
                children: jsxs('table', {
                  className: 'am-table',
                  children: [
                    jsx('thead', {
                      children: jsxs('tr', {
                        children: [
                          jsx('th', { children: '项目' }),
                          jsx('th', { className: 'am-num', children: '累计总成本' }),
                          jsx('th', { className: 'am-num', children: '占比' }),
                          jsx('th', { className: 'am-num', children: '缓存节省' }),
                          jsx('th', { className: 'am-num', children: '看板任务链' }),
                          jsx('th', { className: 'am-num', children: '直接对话' }),
                          jsx('th', { className: 'am-num', children: '调用 / Token' }),
                          jsx('th', { children: '主力模型' })
                        ]
                      })
                    }),
                    jsx('tbody', {
                      children: (costProjects?.projects || []).map(p => {
                        const pKey = p.project || p.workspace
                        const pLabel = p.displayName || pKey
                        const pTitle = [
                          pLabel !== pKey ? `${pLabel} (${pKey})` : pKey,
                          p.primaryPath || '',
                          p.profiles?.length ? `跨 ${p.profiles.length} 个 Profile: ${p.profiles.join(', ')}` : '',
                        ].filter(Boolean).join(' · ')
                        return jsxs('tr', {
                          className: 'am-click',
                          title: pTitle,
                          onClick: () => setFilters(prev => ({ ...prev, workspace: prev.workspace === pKey ? '' : pKey })),
                          children: [
                            jsxs('td', { children: [jsx('strong', { children: pLabel }), jsx('span', { className: 'am-mono', children: ` (${p.sessions} sess)` })] }),
                            jsx('td', { className: 'am-num am-orange', children: jsx('strong', { children: fmtMoney(p.costUsd, currency, fx) }) }),
                            jsx('td', { className: 'am-num', children: `${p.sharePct}%` }),
                            jsx('td', { className: 'am-num am-green', children: fmtMoney(p.cacheSavingsUsd, currency, fx) }),
                            jsx('td', { className: 'am-num', children: `${fmtMoney(p.kanbanCostUsd, currency, fx)} (${p.kanbanChains})` }),
                            jsx('td', { className: 'am-num', children: fmtMoney(p.directCostUsd, currency, fx) }),
                            jsx('td', { className: 'am-num', children: `${fmtNum(p.apiCalls)} / ${fmtNum(p.tokens)}` }),
                            jsx('td', { children: jsx('span', { className: 'am-chip', children: p.topModel }) })
                          ]
                        }, pKey)
                      })
                    })
                  ]
                })
              }) : null,

              // TAB: PROFILES
              costTab === 'profiles' ? jsx('div', {
                style: { overflow: 'auto', flex: 1 },
                children: jsxs('table', {
                  className: 'am-table',
                  children: [
                    jsx('thead', {
                      children: jsxs('tr', {
                        children: [
                          jsx('th', { children: 'Profile' }),
                          jsx('th', { className: 'am-num', children: '累计总成本' }),
                          jsx('th', { className: 'am-num', children: '占比' }),
                          jsx('th', { className: 'am-num', children: '缓存节省' }),
                          jsx('th', { className: 'am-num', children: '项目内成本' }),
                          jsx('th', { className: 'am-num', children: '非项目对话' }),
                          jsx('th', { className: 'am-num', children: '调用 / Token' }),
                          jsx('th', { children: '主力模型' }),
                          jsx('th', { children: '主要投入项目' })
                        ]
                      })
                    }),
                    jsx('tbody', {
                      children: (costProfiles?.profiles || costSummary?.byAgent || []).map(pr => {
                        const agentKey = pr.agent
                        const profName = pr.profile || (String(agentKey || '').startsWith('hermes:') ? String(agentKey).slice(7) : agentKey)
                        const topProjs = pr.topProjects || []
                        return jsxs('tr', {
                          className: 'am-click',
                          title: `${agentKey} · 单会话均耗 ${fmtMoney(pr.avgCostPerSessionUsd || 0, currency, fx)} · 点击按此 Profile 筛选`,
                          onClick: () => setFilters(prev => ({ ...prev, agent: prev.agent === agentKey ? '' : agentKey })),
                          children: [
                            jsxs('td', { children: [jsx('strong', { children: profName }), jsx('span', { className: 'am-mono', children: ` (${pr.sessions || 0} sess)` })] }),
                            jsx('td', { className: 'am-num am-orange', children: jsx('strong', { children: fmtMoney(pr.costUsd, currency, fx) }) }),
                            jsx('td', { className: 'am-num', children: `${pr.sharePct ?? 0}%` }),
                            jsx('td', { className: 'am-num am-green', children: fmtMoney(pr.cacheSavingsUsd, currency, fx) }),
                            jsx('td', { className: 'am-num', children: `${fmtMoney(pr.projectCostUsd || 0, currency, fx)} (${pr.projectCount || 0})` }),
                            jsx('td', { className: 'am-num', children: fmtMoney(pr.generalCostUsd || 0, currency, fx) }),
                            jsx('td', { className: 'am-num', children: `${fmtNum(pr.apiCalls)} / ${fmtNum(pr.tokens)}` }),
                            jsx('td', { children: jsx('span', { className: 'am-chip', children: pr.topModel || '-' }) }),
                            jsx('td', {
                              children: topProjs.length > 0
                                ? jsx('div', {
                                    style: { display: 'flex', gap: 4, flexWrap: 'wrap' },
                                    children: topProjs.map(tp =>
                                      jsx('span', {
                                        className: 'am-chip',
                                        style: { cursor: 'pointer' },
                                        title: `点击按项目 ${tp.displayName} 筛选`,
                                        onClick: e => {
                                          e.stopPropagation()
                                          setFilters(prev => ({ ...prev, workspace: prev.workspace === tp.project ? '' : tp.project }))
                                        },
                                        children: `${tp.displayName} ${fmtMoney(tp.costUsd, currency, fx)}`
                                      }, tp.project)
                                    )
                                  })
                                : jsx('span', { className: 'am-mono', children: '-' })
                            })
                          ]
                        }, agentKey)
                      })
                    })
                  ]
                })
              }) : null,

              // TAB: KANBAN CHAINS
              costTab === 'kanban' ? jsx('div', {
                style: { overflow: 'auto', flex: 1 },
                children: jsxs('table', {
                  className: 'am-table',
                  children: [
                    jsx('thead', {
                      children: jsxs('tr', {
                        children: [
                          jsx('th', { children: '项目 / 需求ID' }),
                          jsx('th', { children: '需求看板标题' }),
                          jsx('th', { children: '状态' }),
                          jsx('th', { className: 'am-num', children: '任务链成本' }),
                          jsx('th', { className: 'am-num', children: '子卡 / 会话' }),
                          jsx('th', { children: '角色成本拆解' })
                        ]
                      })
                    }),
                    jsx('tbody', {
                      children: (costKanban?.chains || []).flatMap(c => {
                        const key = `${c.board}::${c.taskId}`
                        const open = expandedChains.has(key)
                        const mainRow = jsxs('tr', {
                          className: 'am-click',
                          onClick: () => {
                            const next = new Set(expandedChains)
                            if (next.has(key)) next.delete(key)
                            else next.add(key)
                            setExpandedChains(next)
                          },
                          children: [
                            jsxs('td', { children: [jsx('span', { className: 'am-mono', children: open ? '▾ ' : '▸ ' }), jsx('span', { className: 'am-chip', children: c.workspace }), ' ', jsx('span', { className: 'am-mono', children: c.taskId })] }),
                            jsx('td', { title: c.title, children: jsx('strong', { children: c.title.slice(0, 50) }) }),
                            jsx('td', { children: jsx('span', { className: 'am-chip', children: c.status }) }),
                            jsx('td', { className: 'am-num am-orange', children: jsx('strong', { children: fmtMoney(c.chainCostUsd, currency, fx) }) }),
                            jsx('td', { className: 'am-num', children: `${c.childCount} / ${c.sessionCount}` }),
                            jsx('td', {
                              children: jsx('div', {
                                style: { display: 'flex', gap: 4, flexWrap: 'wrap' },
                                children: Object.entries(c.byRole || {}).sort((a, b) => b[1] - a[1]).map(([role, amt]) =>
                                  jsx('span', { className: 'am-chip', children: `${role}: ${fmtMoney(amt, currency, fx)}` }, role)
                                )
                              })
                            })
                          ]
                        }, key)

                        if (!open) return [mainRow]

                        const detailRow = jsx('tr', {
                          children: jsx('td', {
                            colSpan: 6,
                            className: 'am-chain-detail',
                            children: jsxs('div', {
                              style: { display: 'flex', flexDirection: 'column', gap: 5, borderLeft: '2px solid var(--border-hi)', paddingLeft: 10 },
                              children: [
                                ...(c.children || []).map(ch =>
                                  jsxs('div', {
                                    className: 'am-chain-card',
                                    children: [
                                      jsxs('div', { children: [jsx('span', { className: 'am-chip', children: ch.taskId }), ' ', jsx('strong', { children: ch.title }), jsx('span', { className: 'am-mono', children: ` (${ch.status})` })] }),
                                      jsx('div', { className: 'am-orange', children: `${fmtMoney(ch.costUsd, currency, fx)} · ${fmtNum(ch.tokens)} tok` })
                                    ]
                                  }, ch.taskId)
                                ),
                                ...(c.sessions || []).map(s =>
                                  jsxs('div', {
                                    className: 'am-chain-card',
                                    children: [
                                      jsxs('div', { children: [jsx('span', { className: 'am-chip', children: s.profile }), ' ', s.title || s.sessionId, s.sharedBy ? jsx('span', { className: 'am-mono', children: ` (共享均摊 1/${s.sharedBy})` }) : null] }),
                                      jsxs('div', {
                                        style: { display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 },
                                        children: [
                                          jsx('strong', { className: 'am-orange', children: fmtMoney(s.costUsd, currency, fx) }),
                                          jsx('button', { className: 'am-btn', onClick: e => { e.stopPropagation(); openNativeSession(s.sessionId, s.profile) }, children: '对话 ↗' }),
                                          jsx('button', { className: 'am-btn', onClick: e => { e.stopPropagation(); openSessionModal(s.sessionId, s.profile) }, children: '明细' })
                                        ]
                                      })
                                    ]
                                  }, s.sessionId + s.profile)
                                )
                              ]
                            })
                          })
                        }, key + '-detail')

                        return [mainRow, detailRow]
                      })
                    })
                  ]
                })
              }) : null,

              // TAB: SESSIONS
              costTab === 'sessions' ? jsx('div', {
                style: { overflow: 'auto', flex: 1 },
                children: jsxs('table', {
                  className: 'am-table',
                  children: [
                    jsx('thead', {
                      children: jsxs('tr', {
                        children: [
                          jsx('th', { children: '会话标题' }),
                          jsx('th', { children: '项目 / 角色' }),
                          jsx('th', { children: '需求卡' }),
                          jsx('th', { className: 'am-num', children: '含子Agent总成本' }),
                          jsx('th', { className: 'am-num', children: '本会话成本' }),
                          jsx('th', { className: 'am-num', children: 'Token / 调用' }),
                          jsx('th', { className: 'am-num', children: '操作' })
                        ]
                      })
                    }),
                    jsx('tbody', {
                      children: (costSessions?.sessions || []).map(s =>
                        jsxs('tr', {
                          children: [
                            jsxs('td', { title: s.title, children: [jsx('strong', { children: (s.title || s.sessionId).slice(0, 40) }), jsx('div', { className: 'am-mono', children: `${fmtTime(s.lastTs, true)}${s.subagentCount ? ` · +${s.subagentCount} sub` : ''}` })] }),
                            jsxs('td', { children: [jsx('span', { className: 'am-chip', children: s.workspace }), ' ', jsx('span', { className: 'am-mono', children: s.agent })] }),
                            jsx('td', { children: s.kanbanTask ? jsx('span', { className: 'am-chip', title: s.kanbanTask.title, children: s.kanbanTask.taskId }) : jsx('span', { className: 'am-mono', children: '—' }) }),
                            jsx('td', { className: 'am-num am-orange', children: jsx('strong', { children: fmtMoney(s.treeCostUsd, currency, fx) }) }),
                            jsx('td', { className: 'am-num', children: fmtMoney(s.directCostUsd, currency, fx) }),
                            jsx('td', { className: 'am-num', children: `${fmtNum(s.tokens)} (${fmtNum(s.apiCalls)}c)` }),
                            jsx('td', {
                              className: 'am-num',
                              children: jsxs('div', {
                                style: { display: 'inline-flex', gap: 4 },
                                children: [
                                  jsx('button', { className: 'am-btn', onClick: () => openNativeSession(s.sessionId, s.agent), children: '对话 ↗' }),
                                  jsx('button', { className: 'am-btn', onClick: () => openSessionModal(s.sessionId, s.agent), children: '明细' })
                                ]
                              })
                            })
                          ]
                        }, s.sessionId + s.agent)
                      )
                    })
                  ]
                })
              }) : null,

              // TAB: PRICING
              costTab === 'pricing' && pricingCfg ? jsxs('div', {
                style: { overflow: 'auto', flex: 1 },
                children: [
                  jsxs('div', {
                    className: 'am-bar',
                    style: { marginBottom: 8 },
                    children: [
                      jsxs('div', {
                        style: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', fontFamily: 'var(--mono)', fontSize: 10 },
                        children: [
                          jsxs('label', {
                            children: [
                              '汇率 USD→CNY: ',
                              jsx('input', {
                                className: 'am-rinput', type: 'number', step: '0.01',
                                value: pricingCfg.usdToCny,
                                onChange: e => setPricingCfg(prev => ({ ...prev, usdToCny: e.target.value }))
                              })
                            ]
                          }),
                          ...Object.entries(pricingCfg.channelMultipliers || {}).map(([ch, mv]) =>
                            jsxs('label', {
                              children: [
                                `${ch}: `,
                                jsx('input', {
                                  className: 'am-rinput', type: 'number', step: '0.05', value: mv,
                                  onChange: e => setPricingCfg(prev => ({
                                    ...prev,
                                    channelMultipliers: { ...prev.channelMultipliers, [ch]: e.target.value }
                                  }))
                                })
                              ]
                            }, ch)
                          )
                        ]
                      }),
                      jsx('button', { className: 'am-btn active', onClick: handleSavePricing, children: pricingSaveMsg })
                    ]
                  }),
                  jsxs('table', {
                    className: 'am-table',
                    children: [
                      jsx('thead', {
                        children: jsxs('tr', {
                          children: [
                            jsx('th', { children: '标准模型名' }),
                            jsx('th', { children: '厂商' }),
                            jsx('th', { className: 'am-num', children: 'Input ($/1M)' }),
                            jsx('th', { className: 'am-num', children: 'Output ($/1M)' }),
                            jsx('th', { className: 'am-num', children: 'Cache Read' }),
                            jsx('th', { className: 'am-num', children: 'Cache Write' }),
                            jsx('th', { children: '说明' })
                          ]
                        })
                      }),
                      jsx('tbody', {
                        children: Object.entries(pricingCfg.models || {}).map(([mk, m]) =>
                          jsxs('tr', {
                            children: [
                              jsx('td', { children: jsx('strong', { children: mk }) }),
                              jsx('td', { children: jsx('span', { className: 'am-chip', children: m.provider || '-' }) }),
                              ...['input', 'output', 'cacheRead', 'cacheWrite'].map(field =>
                                jsx('td', {
                                  className: 'am-num',
                                  children: jsx('input', {
                                    className: 'am-rinput',
                                    type: 'number',
                                    step: field === 'cacheRead' ? '0.001' : '0.01',
                                    value: m[field],
                                    onChange: e => setPricingCfg(prev => ({
                                      ...prev,
                                      models: { ...prev.models, [mk]: { ...prev.models[mk], [field]: e.target.value } }
                                    }))
                                  })
                                }, field)
                              ),
                              jsx('td', { className: 'am-mono', children: m.note || '' })
                            ]
                          }, mk)
                        )
                      })
                    ]
                  })
                ]
              }) : null
            ]
          })
        ]
      }) : null
        ]
      }),

      // SESSION DETAIL MODAL
      sessionModal ? jsx('div', {
        className: 'am-modal-bg',
        onClick: e => { if (e.target === e.currentTarget) setSessionModal(null) },
        children: jsxs('div', {
          className: 'am-modal',
          children: [
            jsxs('div', {
              style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 10, marginBottom: 10, borderBottom: '1px solid var(--border)' },
              children: [
                jsx('strong', { className: 'am-mono', children: `Session 明细 · ${sessionModal.sessionId}` }),
                jsxs('div', {
                  style: { display: 'flex', gap: 6 },
                  children: [
                    jsx('button', { className: 'am-btn active', onClick: () => openNativeSession(sessionModal.sessionId, sessionModal.agent), children: '在 Hermes 打开对话 ↗' }),
                    jsx('button', { className: 'am-btn', onClick: () => setSessionModal(null), children: '✕ 关闭' })
                  ]
                })
              ]
            }),
            sessionModal.loading
              ? jsx('div', { className: 'am-mono', children: '加载中...' })
              : sessionModal.error
                ? jsx('div', { className: 'am-mono am-red', children: sessionModal.error })
                : jsxs('div', {
                    style: { display: 'flex', flexDirection: 'column', gap: 10 },
                    children: [
                      jsxs('div', {
                        className: 'am-bar',
                        children: [
                          jsx('span', { className: 'am-mono', children: jsxs(React.Fragment, { children: ['本会话直接成本: ', jsx('strong', { className: 'am-orange', children: fmtMoney(sessionModal.data?.totalCostUsd, currency, fx) })] }) }),
                          jsx('span', { className: 'am-mono', children: jsxs(React.Fragment, { children: ['总 Token: ', jsx('strong', { children: fmtNum(sessionModal.data?.totalTokens || 0) }), ` (${fmtNum(sessionModal.data?.totalApiCalls || 0)}c · in ${fmtNum(sessionModal.data?.totalInputTokens || 0)} / cache ${fmtNum(sessionModal.data?.totalCacheReadTokens || 0)} / out ${fmtNum(sessionModal.data?.totalOutputTokens || 0)})`] }) }),
                          jsx('span', { className: 'am-mono', children: jsxs(React.Fragment, { children: ['缓存节省: ', jsx('strong', { className: 'am-green', children: fmtMoney(sessionModal.data?.totalCacheSavingsUsd, currency, fx) })] }) })
                        ]
                      }),
                      jsxs('div', {
                        style: { display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: 10 },
                        children: [
                          jsxs('div', {
                            className: 'am-panel',
                            style: { maxHeight: 320 },
                            children: [
                              jsx('div', { className: 'am-ptitle', style: { marginBottom: 6 }, children: `MODEL CALLS (${sessionModal.data?.tasks?.length || 0}${(sessionModal.data?.totalTaskRows || 0) > (sessionModal.data?.tasks?.length || 0) ? ` / ${sessionModal.data.totalTaskRows}` : ''})` }),
                              jsx('div', {
                                className: 'am-scroll',
                                style: { fontFamily: 'var(--mono)', fontSize: 10 },
                                children: (sessionModal.data?.tasks || []).map(t =>
                                  jsxs('div', {
                                    style: { display: 'flex', flexDirection: 'column', gap: 2, padding: '4px 0', borderBottom: '1px solid var(--am-row-divider)' },
                                    children: [
                                      jsxs('div', {
                                        style: { display: 'flex', justifyContent: 'space-between', gap: 6 },
                                        children: [
                                          jsx('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, children: `${fmtTime(t.ts, true)} [${t.canonicalModel || t.model}] ${t.title}` }),
                                          jsx('span', { className: 'am-orange', style: { flexShrink: 0 }, children: `${fmtMoney(t.costUsd, currency, fx)} · ${fmtNum(t.tokens)}` })
                                        ]
                                      }),
                                      jsxs('div', {
                                        style: { display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 9, color: 'var(--text-dim)' },
                                        children: [
                                          jsx('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, children: t.detail || '' }),
                                          jsx('span', { style: { flexShrink: 0 }, children: `in ${fmtNum(t.inputTokens || 0)} / cache ${fmtNum(t.cacheReadTokens || 0)} / out ${fmtNum(t.outputTokens || 0)}` })
                                        ]
                                      })
                                    ]
                                  }, t.id)
                                )
                              })
                            ]
                          }),
                          jsxs('div', {
                            className: 'am-panel',
                            style: { maxHeight: 320 },
                            children: [
                              jsx('div', { className: 'am-ptitle', style: { marginBottom: 6 }, children: `TOOLS (${sessionModal.data?.connectorCalls?.length || 0})` }),
                              jsx('div', {
                                className: 'am-scroll',
                                style: { fontFamily: 'var(--mono)', fontSize: 10 },
                                children: (sessionModal.data?.connectorCalls || []).slice(0, 60).map(c =>
                                  jsxs('div', {
                                    style: { display: 'flex', justifyContent: 'space-between', gap: 6, padding: '3px 0', borderBottom: '1px solid var(--am-row-divider)' },
                                    children: [
                                      jsx('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, children: `${fmtTime(c.ts, true)} · ${c.connector} · ${c.action}` }),
                                      jsx('span', { className: 'am-mono', style: { flexShrink: 0 }, children: `×${c.call_count || 1}` })
                                    ]
                                  }, c.id)
                                )
                              })
                            ]
                          })
                        ]
                      })
                    ]
                  })
          ]
        })
      }) : null,

      // GLOBAL CHART HOVER / PINNED TOOLTIP OVERLAY
      jsx(ChartTooltipOverlay, { tip: chartTip, onUnpin: clearChartTip })
    ]
  })
}

  function WebAgentMonitorPage() {
    return jsx(AgentMonitorPage, { ctx: webCtx })
  }

  if (window.__HERMES_PLUGINS__ && typeof window.__HERMES_PLUGINS__.register === 'function') {
    window.__HERMES_PLUGINS__.register('agent-monitor', WebAgentMonitorPage)
  }
})()
