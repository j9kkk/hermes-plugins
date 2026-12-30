const CLASSIC_PROVIDER_COLORS = {
  ANTHROPIC: '#ff7a33',
  OPENAI: '#f2d6b3',
  GOOGLE: '#38bdf8',
  DEEPSEEK: '#6366f1',
  MINIMAX: '#f472b6',
  ZHIPU: '#22d3ee',
  XIAOMI: '#fb923c',
  QWEN: '#a855f7',
  MOONSHOT: '#34d399',
  XAI: '#facc15',
  META: '#60a5fa',
  MISTRAL: '#f97316',
  OTHER: '#14b8a6',
  LOCAL: '#a78bfa',
}

const NATIVE_PROVIDER_COLORS = {
  ANTHROPIC: 'var(--am-chart-3)',
  OPENAI: 'var(--am-chart-2)',
  GOOGLE: 'var(--am-chart-1)',
  DEEPSEEK: '#5b6cf9',
  MINIMAX: '#e0569c',
  ZHIPU: '#0ea5e9',
  XIAOMI: '#f97316',
  QWEN: '#8b5cf6',
  MOONSHOT: '#10b981',
  XAI: '#eab308',
  META: '#3b82f6',
  MISTRAL: '#ea580c',
  OTHER: 'var(--am-chart-5)',
  LOCAL: 'var(--am-chart-4)',
}

const FALLBACK_VENDOR_PALETTE = [
  '#4c9aff', '#1f8a65', '#db704b', '#8b5cf6', '#14b8a6', '#e0569c', '#eab308', '#0ea5e9',
]

function getProviderColor(name, themeMode) {
  const key = String(name || 'OTHER').trim().toUpperCase()
  const map = themeMode === 'hud' ? CLASSIC_PROVIDER_COLORS : NATIVE_PROVIDER_COLORS
  if (map[key]) return map[key]
  let h = 0
  for (let i = 0; i < key.length; i++) h = ((h << 5) - h + key.charCodeAt(i)) | 0
  return FALLBACK_VENDOR_PALETTE[Math.abs(h) % FALLBACK_VENDOR_PALETTE.length]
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
  --am-accent-bright: var(--am-accent);
  --am-accent-soft: color-mix(in srgb, var(--am-accent) 12%, transparent);
  --am-accent-border: color-mix(in srgb, var(--am-accent) 36%, transparent);
  --am-green: var(--ui-green, var(--ui-success, #1f8a65));
  --am-green-soft: color-mix(in srgb, var(--am-green) 13%, transparent);
  --am-green-border: color-mix(in srgb, var(--am-green) 42%, transparent);
  --am-amber: var(--ui-status-warning, var(--ui-yellow, #b45309));
  --am-amber-soft: color-mix(in srgb, var(--am-amber) 13%, transparent);
  --am-amber-border: color-mix(in srgb, var(--am-amber) 42%, transparent);
  --am-red: var(--ui-red, var(--dt-destructive, var(--destructive, #cf2d56)));
  --am-red-soft: color-mix(in srgb, var(--am-red) 11%, transparent);
  --am-red-border: color-mix(in srgb, var(--am-red) 42%, transparent);
  --am-chart-1: var(--ui-blue, var(--chart-1, var(--am-accent)));
  --am-chart-2: var(--ui-green, var(--chart-2, #1f8a65));
  --am-chart-3: var(--ui-orange, var(--chart-3, #db704b));
  --am-chart-4: var(--ui-purple, var(--chart-4, #9e94d5));
  --am-chart-5: var(--ui-cyan, var(--chart-5, #14b8a6));
  --am-radius-panel: 8px;
  --am-radius-ctrl: 6px;
  --am-radius-chip: 4px;
  --am-ctrl-h: 26px;
  --am-mono: var(--dt-font-mono, "JetBrains Mono", "SF Mono", "Fira Code", ui-monospace, Menlo, monospace);
  --am-sans: var(--dt-font-sans, "Inter", "PingFang SC", "Noto Sans SC", -apple-system, BlinkMacSystemFont, sans-serif);
  --am-backdrop: rgba(0, 0, 0, 0.36);

  background: var(--am-bg);
  color: var(--am-text);
  font-family: var(--am-sans);
  font-size: 12px;
  /* @web-root-height */ height: 100%; overflow: hidden;
  width: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
}
.am-root button:focus-visible,
.am-root a:focus-visible,
.am-root [role="button"]:focus-visible,
.am-root [tabindex="0"]:focus-visible,
.am-root select:focus-visible,
.am-root input:focus-visible,
.am-root textarea:focus-visible {
  outline: 2px solid var(--am-accent);
  outline-offset: 2px;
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
  scrollbar-gutter: stable;
  padding: 10px 14px 14px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.am-root[data-has-win-spacer="1"] .am-body {
  padding-top: 6px;
}
.am-bar button, .am-bar input, .am-bar select, .am-bar .am-kpi-cost, .am-bar .am-brand-home,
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
  --am-accent-bright: #ff8c42;
  --am-accent-soft: rgba(255, 107, 43, 0.1);
  --am-accent-border: rgba(255, 107, 43, 0.42);
  --am-green: #4ade80;
  --am-green-soft: rgba(74, 222, 128, 0.16);
  --am-green-border: rgba(74, 222, 128, 0.55);
  --am-amber: #f59e0b;
  --am-amber-soft: rgba(245, 158, 11, 0.14);
  --am-amber-border: rgba(245, 158, 11, 0.48);
  --am-red: #f43f5e;
  --am-red-soft: rgba(244, 63, 94, 0.12);
  --am-red-border: rgba(244, 63, 94, 0.55);
  --am-radius-panel: 4px;
  --am-radius-ctrl: 2px;
  --am-radius-chip: 2px;
  --am-backdrop: rgba(5, 4, 4, 0.78);

  background: #070606;
  background-image:
    radial-gradient(circle at 28% 48%, rgba(255, 107, 43, 0.07), transparent 46%),
    linear-gradient(rgba(255, 255, 255, 0.015) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.015) 1px, transparent 1px);
  background-size: 100% 100%, 28px 28px, 28px 28px;
}

.am-root * { box-sizing: border-box; }
.am-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: nowrap;
  padding: 6px 12px; min-height: 54px; background: var(--am-surface); border: 1px solid var(--am-border); border-radius: var(--am-radius-panel);
  flex-shrink: 0; position: relative;
}
.am-brand { display: flex; align-items: center; gap: 9px; min-width: 0; flex: 1 1 auto; }
.am-brand-home {
  display: inline-flex; align-items: center; gap: 9px; min-width: 0;
  background: transparent; border: none; padding: 0; margin: 0; text-align: left; color: inherit;
  font: inherit; line-height: inherit; appearance: none; -webkit-appearance: none;
}
.am-brand-home.clickable { cursor: pointer; }
.am-brand-home.clickable:hover .am-title { color: var(--am-accent); }
.am-brand-text { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.am-brand-row { display: flex; align-items: center; gap: 6px; min-width: 0; min-height: 18px; flex-wrap: nowrap; }
.am-badge {
  width: 30px; height: 30px; border-radius: 7px;
  background: var(--am-accent-soft); color: var(--am-accent); border: 1px solid var(--am-accent-border);
  font-family: var(--am-mono); font-weight: 700; font-size: 12px;
  display: grid; place-items: center; flex-shrink: 0; transition: border-color .14s ease, background .14s ease;
}
.am-brand-home.clickable:hover .am-badge { border-color: var(--am-accent); }
.am-root[data-theme="hud"] .am-badge {
  border-radius: 5px; border: none;
  background: linear-gradient(135deg, #ff7a33, #c2410c); color: #120905; font-weight: 800; font-size: 13px;
  box-shadow: 0 0 16px rgba(255, 107, 43, 0.32);
}
.am-title {
  font-family: var(--am-sans); font-size: 13.5px; font-weight: 700; letter-spacing: -.015em; line-height: 1.2; color: var(--am-text);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: color .14s ease;
}
.am-root[data-theme="hud"] .am-title { font-family: var(--am-mono); font-weight: 700; letter-spacing: .04em; }
.am-ver-pill {
  display: inline-flex; align-items: center; gap: 4px; height: 18px; padding: 0 6px;
  border-radius: 999px; border: 1px solid var(--am-border); background: var(--am-surface-2); color: var(--am-text-2);
  font-family: var(--am-mono); font-size: 10px; font-weight: 600; line-height: 1; font-variant-numeric: tabular-nums;
  cursor: pointer; white-space: nowrap; flex-shrink: 0; transition: all .14s ease;
}
.am-ver-pill:hover { border-color: var(--am-border-hi); color: var(--am-text); background: var(--am-surface-hover); }
.am-ver-pill.is-static { cursor: default; }
.am-ver-pill.is-static:hover { border-color: var(--am-border); color: var(--am-text-2); background: var(--am-surface-2); }
.am-ver-pill.is-err { border-color: var(--am-red-border); background: var(--am-red-soft); color: var(--am-red); }
.am-ver-pill.is-warn { border-color: var(--am-amber-border); background: var(--am-amber-soft); color: var(--am-amber); }
.am-ver-pill.is-info { border-color: var(--am-accent-border); background: var(--am-accent-soft); color: var(--am-accent); }
.am-root[data-theme="hud"] .am-ver-pill { border-radius: 2px; border-color: var(--am-border-hi); background: rgba(255, 107, 43, 0.08); }
.am-sub {
  font-family: var(--am-mono); font-size: 10px; color: var(--am-text-dim); letter-spacing: .01em; line-height: 1.25;
  display: flex; align-items: center; gap: 5px; flex-wrap: nowrap; min-width: 0;
}
.am-sub-host { color: var(--am-accent-bright); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.am-sub-txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.am-hud-clock { color: var(--am-text-2); font-variant-numeric: tabular-nums; white-space: nowrap; flex-shrink: 0; }
.am-root[data-theme="hud"] .am-sub { font-size: 9.5px; letter-spacing: .04em; }
.am-bar-right {
  display: flex; align-items: center; gap: 12px; font-family: var(--am-mono); font-variant-numeric: tabular-nums;
  flex-wrap: nowrap; flex-shrink: 0;
}
.am-kpis {
  display: flex; align-items: center; gap: 10px; font-family: var(--am-mono); font-variant-numeric: tabular-nums;
  flex-wrap: nowrap; flex-shrink: 0;
}
.am-kpi-group {
  display: flex; align-items: center; gap: 10px; flex-shrink: 0;
}
.am-kpi { text-align: right; flex-shrink: 0; }
.am-kpi-l { font-family: var(--am-sans); font-size: 9.5px; color: var(--am-text-dim); letter-spacing: .03em; white-space: nowrap; }
.am-root[data-theme="hud"] .am-kpi-l { font-family: var(--am-mono); font-size: 9px; letter-spacing: .06em; }
.am-kpi-v { font-size: 13.5px; font-weight: 700; color: var(--am-text); white-space: nowrap; }
.am-kpi-cost, .am-kpi-cost-active { padding: 3px 8px; border-radius: var(--am-radius-ctrl); border: 1px solid transparent; transition: border-color .15s ease, background-color .15s ease; }
.am-kpi-cost { cursor: pointer; }
.am-kpi-cost:hover { border-color: var(--am-accent-border); background: var(--am-accent-soft); }
.am-kpi-cost-active { border-color: var(--am-accent-border); background: var(--am-accent-soft); }
.am-settings-nav {
  display: flex; align-items: center; gap: 8px; flex-shrink: 0; font-family: var(--am-sans);
}
.am-settings-crumb {
  font-size: 12px; font-weight: 600; color: var(--am-text); white-space: nowrap;
}
.am-bar-tools {
  border-left: 1px solid var(--am-border); padding-left: 10px; flex-shrink: 0;
  display: flex; align-items: center; gap: 5px; position: relative;
}
.am-tool-sep { width: 1px; height: 16px; background: var(--am-border); margin: 0 1px; flex-shrink: 0; }
.am-icon-btn {
  position: relative; width: 28px; height: 28px; padding: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--am-surface-ctrl); border: 1px solid var(--am-border); border-radius: var(--am-radius-ctrl);
  color: var(--am-text-2); cursor: pointer; transition: all .14s ease; flex-shrink: 0;
}
.am-icon-btn:hover:not(:disabled) { border-color: var(--am-border-hi); color: var(--am-text); background: var(--am-surface-hover); }
.am-icon-btn.active { background: var(--am-accent-soft); border-color: var(--am-accent-border); color: var(--am-accent); }
.am-icon-btn.is-ok { border-color: var(--am-green-border); color: var(--am-green); }
.am-icon-btn.is-err { border-color: var(--am-red-border); color: var(--am-red); }
.am-root[data-theme="hud"] .am-icon-btn { background: #171311; border-color: var(--am-border-hi); }
.am-root[data-theme="hud"] .am-icon-btn:hover:not(:disabled) { border-color: var(--am-accent); color: #fff; background: rgba(255, 107, 43, 0.16); }
.am-root[data-theme="hud"] .am-icon-btn.active { background: var(--am-accent); border-color: var(--am-accent); color: #120905; }
.am-dirty-dot {
  position: absolute; top: 3px; right: 3px; width: 6px; height: 6px; border-radius: 50%;
  background: var(--am-amber); box-shadow: 0 0 0 1.5px var(--am-surface); pointer-events: none;
}
@keyframes am-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
.am-spin { animation: am-spin .85s linear infinite; }
.am-popover-wrap { position: relative; display: inline-flex; }
.am-prefs-pop {
  position: absolute; top: calc(100% + 7px); right: 0; width: 252px; z-index: 9600;
  background: var(--am-surface); border: 1px solid var(--am-border-hi); border-radius: var(--am-radius-panel);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.24); padding: 10px 12px;
  display: flex; flex-direction: column; gap: 9px; font-family: var(--am-sans); text-align: left;
}
.am-root[data-theme="hud"] .am-prefs-pop { background: #110d0b; border-color: var(--am-border-hi); box-shadow: 0 14px 36px rgba(0, 0, 0, 0.6); }
.am-prefs-head {
  font-family: var(--am-mono); font-size: 9.5px; font-weight: 700; letter-spacing: .05em; color: var(--am-text-dim);
  padding-bottom: 6px; border-bottom: 1px solid var(--am-row-divider);
}
.am-prefs-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.am-prefs-label { font-size: 11px; font-weight: 500; color: var(--am-text-2); white-space: nowrap; }
.am-prefs-seg {
  display: inline-flex; padding: 2px; gap: 2px;
  background: var(--am-surface-2); border: 1px solid var(--am-border); border-radius: var(--am-radius-ctrl);
}
.am-prefs-seg button {
  background: transparent; border: none; color: var(--am-text-dim); font-family: var(--am-sans);
  font-size: 10.5px; font-weight: 600; padding: 3px 8px; border-radius: calc(var(--am-radius-ctrl) - 2px);
  cursor: pointer; transition: all .12s ease; white-space: nowrap;
}
.am-prefs-seg button:hover { color: var(--am-text); }
.am-prefs-seg button.active { background: var(--am-surface); color: var(--am-accent); box-shadow: inset 0 0 0 1px var(--am-accent-border); }
.am-root[data-theme="hud"] .am-prefs-seg { padding: 0; gap: 0; background: #16110e; border-color: var(--am-border-hi); }
.am-root[data-theme="hud"] .am-prefs-seg button { font-family: var(--am-mono); font-size: 10px; padding: 4px 8px; border-radius: 0; }
.am-root[data-theme="hud"] .am-prefs-seg button.active { background: var(--am-accent); color: #120905; box-shadow: none; }
.am-vsw { display: inline-flex; align-items: stretch; height: 28px; border: 1px solid var(--am-border); border-radius: var(--am-radius-ctrl); overflow: hidden; background: var(--am-surface-2); padding: 2px; gap: 2px; flex-shrink: 0; }
.am-vsw button {
  display: inline-flex; align-items: center; justify-content: center; height: 100%; line-height: 1;
  background: transparent; border: none; color: var(--am-text-dim); font-family: var(--am-sans);
  font-size: 11px; font-weight: 600; padding: 0 9px; border-radius: calc(var(--am-radius-ctrl) - 2px);
  cursor: pointer; transition: all .14s ease; white-space: nowrap;
}
.am-vsw button:hover { color: var(--am-text); }
.am-vsw button.active { background: var(--am-surface); color: var(--am-text); box-shadow: inset 0 0 0 1px var(--am-border-hi); }
.am-root[data-theme="hud"] .am-vsw { padding: 0; gap: 0; border-color: var(--am-border-hi); background: #120e0c; }
.am-root[data-theme="hud"] .am-vsw button { font-family: var(--am-mono); font-size: 10px; font-weight: 700; height: 100%; padding: 0 9px; line-height: 1; border-radius: 0; }
.am-root[data-theme="hud"] .am-vsw button.active { background: var(--am-accent); color: #120905; box-shadow: none; }
.am-btn {
  display: inline-flex; align-items: center; justify-content: center; height: var(--am-ctrl-h); line-height: 1;
  background: var(--am-surface-ctrl); border: 1px solid var(--am-border); color: var(--am-text-2);
  font-family: var(--am-sans); font-size: 11px; font-weight: 500; padding: 0 9px; border-radius: var(--am-radius-ctrl);
  cursor: pointer; transition: all .14s ease; white-space: nowrap;
}
.am-btn.am-btn-tab { height: 28px; padding: 0 11px; font-size: 11px; }
.am-btn:hover:not(:disabled) { border-color: var(--am-border-hi); color: var(--am-text); background: var(--am-surface-hover); }
.am-btn.active { background: var(--am-accent-soft); border-color: var(--am-accent-border); color: var(--am-accent); font-weight: 600; }
.am-btn:disabled, .am-gbtn:disabled, .am-radio-card:disabled { opacity: 0.45; cursor: not-allowed; }
.am-root[data-theme="hud"] .am-btn { background: #171311; border-color: var(--am-border-hi); font-family: var(--am-mono); font-size: 10px; height: var(--am-ctrl-h); padding: 0 8px; }
.am-root[data-theme="hud"] .am-btn.am-btn-tab { height: 28px; padding: 0 11px; }
.am-root[data-theme="hud"] .am-btn:hover:not(:disabled) { border-color: var(--am-accent); color: #fff; background: rgba(255, 107, 43, 0.16); }
.am-root[data-theme="hud"] .am-btn.active { background: var(--am-accent); border-color: var(--am-accent); color: #120905; font-weight: 700; }
.am-filters {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  padding: 6px 10px; background: var(--am-surface); border: 1px solid var(--am-border); border-radius: var(--am-radius-panel);
  flex-shrink: 0;
}
.am-ranges { display: flex; gap: 3px; flex-wrap: wrap; flex-shrink: 0; align-items: center; }
.am-rbtn {
  display: inline-flex; align-items: center; justify-content: center; height: var(--am-ctrl-h); line-height: 1;
  background: transparent; border: 1px solid transparent; color: var(--am-text-dim);
  font-family: var(--am-mono); font-size: 10px; font-weight: 600; padding: 0 8px; border-radius: var(--am-radius-ctrl); cursor: pointer; transition: all .14s ease;
}
.am-rbtn:hover { background: var(--am-surface-hover); color: var(--am-text); }
.am-rbtn.active { background: var(--am-accent-soft); border-color: var(--am-accent-border); color: var(--am-accent); }
.am-rbtn.live.active { background: var(--am-green-soft); border-color: var(--am-green-border); color: var(--am-green); }
.am-root[data-theme="hud"] .am-rbtn { background: #14100e; border-color: var(--am-border); }
.am-facets { display: flex; align-items: center; gap: 6px; flex: 1 1 320px; min-width: 220px; flex-wrap: wrap; }
.am-select, .am-input, .am-field-input, .am-field-select {
  background-color: var(--am-surface-ctrl); border: 1px solid var(--am-border); color: var(--am-text);
  font-family: var(--am-sans); font-size: 11px; border-radius: var(--am-radius-ctrl); outline: none;
  transition: border-color .14s ease, background-color .14s ease;
}
.am-select, .am-field-select {
  appearance: none; -webkit-appearance: none; -moz-appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 12 12'%3E%3Cpath fill='%238c95a3' d='M2.5 4.2L6 7.8l3.5-3.6' stroke='%238c95a3' stroke-width='1.2' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat; background-position: right 8px center; background-size: 10px 10px;
  cursor: pointer;
}
.am-select {
  height: var(--am-ctrl-h); padding: 0 24px 0 9px; max-width: 175px; min-width: 104px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.am-input {
  height: var(--am-ctrl-h); padding: 0 9px; max-width: 220px;
}
.am-search-input {
  flex: 1 1 190px; min-width: 150px; max-width: 340px;
}
.am-field-input, .am-field-select {
  width: 100%; max-width: none; height: 30px; padding: 0 10px; background-color: var(--am-surface);
  border-color: var(--am-border-hi);
}
.am-field-select { padding-right: 26px; }
.am-select:hover, .am-input:hover, .am-field-input:hover, .am-field-select:hover { border-color: var(--am-border-hi); }
.am-select option, .am-field-select option { background: var(--am-surface); color: var(--am-text); }
.am-select:focus, .am-input:focus, .am-field-input:focus, .am-field-select:focus { border-color: var(--am-accent); }
.am-root[data-theme="hud"] .am-select,
.am-root[data-theme="hud"] .am-input,
.am-root[data-theme="hud"] .am-field-input,
.am-root[data-theme="hud"] .am-field-select {
  background-color: #130f0d; color: var(--am-text-2); font-family: var(--am-mono); font-size: 10.5px;
}
.am-grid {
  display: grid; grid-template-columns: repeat(12, 1fr);
  grid-template-rows: minmax(152px, 18.5vh) minmax(308px, 41.5vh) minmax(182px, 23vh); gap: 8px;
}
.am-panel {
  background: var(--am-surface); border: 1px solid var(--am-border); border-radius: var(--am-radius-panel);
  padding: 9px 11px; display: flex; flex-direction: column; min-height: 0; position: relative; overflow: hidden;
}
.am-phead {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 5px; flex-shrink: 0;
}
.am-ptitle {
  font-family: var(--am-sans); font-size: 12px; font-weight: 600; letter-spacing: 0; color: var(--am-text);
  display: flex; align-items: center; gap: 6px; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.am-root[data-theme="hud"] .am-ptitle {
  font-family: var(--am-mono); font-size: 11px; font-weight: 700; letter-spacing: .05em; color: var(--am-text-2);
}
.am-dot { width: 6px; height: 6px; border-radius: 50%; display: inline-block; flex-shrink: 0; }
.am-dot-o { background: var(--am-accent); }
.am-dot-g { background: var(--am-green); }
.am-dot-a { background: var(--am-amber); }
.am-dot-r { background: var(--am-red); }
.am-root[data-theme="hud"] .am-dot-o { box-shadow: 0 0 6px var(--am-accent); }
.am-root[data-theme="hud"] .am-dot-g { box-shadow: 0 0 6px var(--am-green); }
.am-root[data-theme="hud"] .am-dot-r { box-shadow: 0 0 6px var(--am-red); }
.am-mono { font-family: var(--am-mono); font-size: 10px; color: var(--am-text-dim); font-variant-numeric: tabular-nums; }
.am-orange { color: var(--am-accent-bright) !important; }
.am-green { color: var(--am-green) !important; }
.am-red { color: var(--am-red) !important; }
.am-amber { color: var(--am-amber) !important; }
.am-ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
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
.am-chart-bar { transition: opacity .12s ease; }
.am-chart-cell { transition: opacity .1s ease, stroke .1s ease; }
.am-fixed-frame {
  position: fixed; inset: 0; pointer-events: none; visibility: hidden; z-index: -1;
}
.am-chart-tip {
  position: fixed; z-index: 9500; width: max-content; min-width: 204px; max-width: min(296px, calc(100% - 24px));
  padding: 9px 11px; border-radius: var(--am-radius-ctrl);
  background: var(--am-surface);
  background: color-mix(in srgb, var(--am-surface) 96%, transparent);
  border: 1px solid var(--am-border-hi);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.24);
  color: var(--am-text); font-family: var(--am-sans); font-size: 11px; line-height: 1.4;
  pointer-events: none;
}
.am-chart-tip.compact { min-width: 164px; max-width: min(230px, calc(100% - 24px)); padding: 7px 9px; }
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
  white-space: nowrap; flex-shrink: 0;
}
.am-chip.am-chip-err { border-color: var(--am-red-border); background: var(--am-red-soft); color: var(--am-red); }
.am-chip.am-chip-warn { border-color: var(--am-amber-border); background: var(--am-amber-soft); color: var(--am-amber); }
.am-chip.am-chip-ok { border-color: var(--am-green-border); background: var(--am-green-soft); color: var(--am-green); }
.am-root[data-theme="hud"] .am-chip { border-color: var(--am-border-hi); background: rgba(255, 107, 43, 0.08); }
.am-bar-track { height: 7px; background: var(--am-bar-track); border-radius: 3px; overflow: hidden; }
.am-bar-fill { height: 100%; background: var(--am-bar-fill); border-radius: 3px; }
.am-ftabs {
  display: inline-flex; align-items: stretch; height: var(--am-ctrl-h); gap: 2px; padding: 2px;
  border: 1px solid var(--am-border); border-radius: var(--am-radius-ctrl); background: var(--am-surface-2);
}
.am-ftabs button {
  display: inline-flex; align-items: center; justify-content: center; height: 100%; line-height: 1;
  background: transparent; border: none; color: var(--am-text-dim);
  font-family: var(--am-sans); font-size: 10px; font-weight: 600;
  padding: 0 8px; border-radius: calc(var(--am-radius-ctrl) - 2px); cursor: pointer; transition: all .14s ease; white-space: nowrap;
}
.am-phead .am-ftabs { height: 22px; }
.am-phead .am-ftabs button { padding: 0 7px; }
.am-ftabs button:hover { color: var(--am-text); }
.am-ftabs button.active { background: var(--am-surface); color: var(--am-accent); box-shadow: inset 0 0 0 1px var(--am-accent-border); }
.am-root[data-theme="hud"] .am-ftabs { background: #120e0c; border-color: var(--am-border-hi); }
.am-root[data-theme="hud"] .am-ftabs button { font-family: var(--am-mono); }
.am-root[data-theme="hud"] .am-ftabs button.active { background: var(--am-accent); color: #120905; box-shadow: none; }
.am-fstage {
  position: relative; flex: 1; width: 100%; min-height: 256px; cursor: grab; overflow: hidden;
}
.am-fstage:active { cursor: grabbing; }
.am-fstage canvas { display: block; width: 100%; height: 100%; }
.am-frail {
  position: absolute; top: 4px; bottom: 4px; width: clamp(168px, 27.5%, 226px);
  display: flex; flex-direction: column; justify-content: space-between; gap: 6px;
  pointer-events: none; z-index: 2;
}
.am-frail-l { left: 0; }
.am-frail-r { right: 0; width: clamp(182px, 29.5%, 244px); }
.am-fcard {
  background: var(--am-surface);
  background: color-mix(in srgb, var(--am-surface) 92%, transparent);
  border: 1px solid var(--am-border-hi); border-radius: var(--am-radius-ctrl);
  padding: 6px 8px; pointer-events: auto;
  display: flex; flex-direction: column; gap: 3px;
}
.am-root[data-theme="hud"] .am-fcard {
  background: rgba(13, 11, 10, 0.92); border-color: var(--am-border-hi);
}
.am-fcard-h {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  font-family: var(--am-mono); font-size: 9px; font-weight: 700;
  color: var(--am-text-dim); letter-spacing: .03em; white-space: nowrap;
}
.am-fcard-h > span:first-child {
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.am-fcard-h > span:last-child {
  flex-shrink: 0; white-space: nowrap;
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
.am-fval { color: var(--am-text-2); flex-shrink: 0; font-size: 9.5px; white-space: nowrap; }
.am-fbar { height: 4px; background: var(--am-bar-track); border-radius: 2px; overflow: hidden; }
.am-fbar-fill { height: 100%; border-radius: 2px; background: var(--am-accent); transition: width .25s ease; }
.am-fstack { height: 6px; display: flex; border-radius: 3px; overflow: hidden; background: var(--am-bar-track); gap: 1px; }
.am-fstack-thin { height: 4px; display: flex; border-radius: 2px; overflow: hidden; background: var(--am-bar-track); gap: 1px; }
.am-fstack-thin > div { height: 100%; transition: width .25s ease; }
@keyframes amPanelFlash {
  0% { box-shadow: 0 0 0 2px var(--am-accent); }
  100% { box-shadow: 0 0 0 0 transparent; }
}
.am-panel-flash { animation: amPanelFlash 1.1s ease-out; }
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
  background: var(--am-surface);
  background: color-mix(in srgb, var(--am-surface) 90%, transparent);
  padding: 2px 8px; border-radius: 999px;
  border: 1px solid var(--am-border); pointer-events: none; z-index: 2; white-space: nowrap;
}
.am-callout {
  position: relative; width: 100%; pointer-events: auto;
  background: var(--am-surface);
  background: color-mix(in srgb, var(--am-surface) 96%, transparent);
  border: 1px solid var(--am-red-border); border-radius: var(--am-radius-ctrl);
  padding: 8px 9px; z-index: 4; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.22);
}
.am-root[data-theme="hud"] .am-callout {
  background: rgba(16, 10, 10, 0.96); border-color: rgba(244, 63, 94, 0.65); box-shadow: 0 0 22px rgba(244, 63, 94, 0.22);
}
.am-offline { border-color: var(--am-red-border) !important; background: var(--am-red-soft) !important; }
.am-warn-banner { border-color: var(--am-amber-border) !important; background: var(--am-amber-soft) !important; }
.am-info-banner { border-color: var(--am-accent-border) !important; background: var(--am-accent-soft) !important; }
.am-table-fetching { opacity: 0.58; pointer-events: none; transition: opacity 120ms ease; }
.am-toast-chip {
  font-family: var(--am-mono); font-size: 9.5px; padding: 1px 6px; border-radius: var(--am-radius-chip);
  border: 1px solid var(--am-green-border); background: var(--am-green-soft); color: var(--am-green);
  white-space: nowrap; flex-shrink: 0;
}
.am-state-box {
  flex: 1; min-height: 110px; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 8px; padding: 20px 16px; text-align: center; border-radius: var(--am-radius-ctrl);
  background: var(--am-surface-2); border: 1px dashed var(--am-border); color: var(--am-text-dim);
}
.am-state-box.compact { min-height: 64px; padding: 12px 10px; border: none; background: transparent; }
.am-state-box.error {
  background: var(--am-red-soft); border: 1px solid var(--am-red-border); color: var(--am-red);
}
.am-state-box.warn {
  background: var(--am-amber-soft); border: 1px solid var(--am-amber-border); color: var(--am-amber);
}
.am-state-msg { max-width: 560px; font-family: var(--am-mono); font-size: 11px; line-height: 1.5; }
.am-state-cmd {
  display: inline-block; max-width: 100%; padding: 5px 9px; border-radius: var(--am-radius-ctrl);
  border: 1px solid var(--am-border-hi); background: var(--am-surface); color: var(--am-text);
  font-family: var(--am-mono); font-size: 10.5px; word-break: break-all; user-select: all; -webkit-user-select: all;
}
.am-state-actions { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; }
.am-err-banner {
  flex-direction: column; align-items: stretch !important; gap: 7px !important; padding: 9px 12px !important;
}
.am-err-banner-top {
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
}
.am-gbtn {
  flex: 1; display: inline-flex; align-items: center; justify-content: center; height: var(--am-ctrl-h); line-height: 1;
  font-family: var(--am-sans); font-size: 10px; font-weight: 600; padding: 0 7px;
  border-radius: var(--am-radius-chip); cursor: pointer; border: 1px solid transparent;
}
.am-gbtn-ok { background: var(--am-green-soft); border-color: var(--am-green-border); color: var(--am-green); }
.am-gbtn-no { background: var(--am-red-soft); border-color: var(--am-red-border); color: var(--am-red); }
.am-cost-wrap {
  display: flex; flex-direction: column; gap: 8px; flex: 1; min-width: 0;
  container-type: inline-size;
}
.am-cost-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.am-cost-hero { font-family: var(--am-mono); font-size: 23px; font-weight: 800; font-variant-numeric: tabular-nums; margin: 4px 0; color: var(--am-text); }
.am-cost-charts { display: grid; grid-template-columns: 1.35fr 1fr; gap: 8px; height: 215px; }
.am-hint-card {
  cursor: pointer; text-align: left; width: 100%; font: inherit; color: inherit;
  transition: border-color .14s ease, background-color .14s ease;
}
.am-hint-card:hover { border-color: var(--am-accent-border); background: var(--am-surface-hover); }
.am-hint-card.is-open { border-color: var(--am-accent); box-shadow: inset 0 0 0 1px var(--am-accent-border); }
.am-waste-strip {
  display: flex; flex-direction: column; gap: 8px;
  padding: 10px 12px; border-radius: var(--am-radius-panel);
  background: var(--am-surface); border: 1px solid var(--am-border-hi);
}
.am-waste-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
}
.am-waste-grid {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px;
}
.am-waste-seg {
  display: flex; flex-direction: column; gap: 5px; padding: 8px 10px;
  border-radius: var(--am-radius-ctrl); border: 1px solid var(--am-border);
  background: var(--am-surface-2); min-width: 0;
  transition: border-color .14s ease, background-color .14s ease;
}
.am-waste-seg.is-clickable { cursor: pointer; }
.am-waste-seg.is-clickable:hover { border-color: var(--am-accent-border); background: var(--am-surface-hover); }
.am-waste-seg-top {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
}
.am-waste-val {
  font-family: var(--am-mono); font-size: 16px; font-weight: 700; font-variant-numeric: tabular-nums;
}
.am-waste-meta {
  font-family: var(--am-mono); font-size: 10px; color: var(--am-text-dim); line-height: 1.35;
}
.am-waste-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: auto; padding-top: 3px;
  border-top: 1px solid var(--am-row-divider); font-family: var(--am-mono); font-size: 10px;
}
.am-share-wrap { display: flex; flex-direction: column; gap: 4px; min-width: 72px; }
.am-share-wrap.compact { gap: 2px; }
.am-share-track {
  display: flex; height: 6px; width: 100%; border-radius: 3px; overflow: hidden;
  background: var(--am-bar-track); gap: 1px;
}
.am-share-seg { height: 100%; min-width: 2px; border-radius: 1px; }
.am-share-legend { display: flex; flex-wrap: wrap; gap: 8px; font-family: var(--am-mono); font-size: 10px; color: var(--am-text-2); }
.am-share-leg-item { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.am-share-dot { width: 7px; height: 7px; border-radius: 2px; flex-shrink: 0; }
.am-ev-badge {
  display: inline-flex; align-items: center; padding: 1px 6px; border-radius: var(--am-radius-chip);
  font-family: var(--am-mono); font-size: 9.5px; font-weight: 600; white-space: nowrap;
  border: 1px solid var(--am-border); background: var(--am-surface-2); color: var(--am-text-dim);
}
.am-ev-badge.ev-full { border-color: var(--am-green-border); background: var(--am-green-soft); color: var(--am-green); }
.am-ev-badge.ev-partial { border-color: var(--am-amber-border); background: var(--am-amber-soft); color: var(--am-amber); }
.am-ev-badge.ev-none { border-color: var(--am-border-hi); background: var(--am-surface-2); color: var(--am-text-muted); }
.am-wf-row-partial td { opacity: 0.78; }
.am-wf-toolbar {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  margin-bottom: 8px;
}
.am-wf-detail {
  display: flex; flex-direction: column; gap: 10px; flex: 1; min-width: 0;
  container-type: inline-size;
}
.am-wf-det-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  padding-bottom: 8px; border-bottom: 1px solid var(--am-border);
}
.am-wf-det-kpis {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px;
}
.am-wf-det-card {
  background: var(--am-surface-2); border: 1px solid var(--am-border); border-radius: var(--am-radius-ctrl);
  padding: 8px 10px; display: flex; flex-direction: column; gap: 3px; min-width: 0;
}
.am-wf-det-val { font-family: var(--am-mono); font-size: 16px; font-weight: 700; font-variant-numeric: tabular-nums; }
.am-wf-det-body {
  display: grid; grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr); gap: 10px; align-items: start;
}
.am-wf-pane {
  background: var(--am-surface-2); border: 1px solid var(--am-border); border-radius: var(--am-radius-ctrl);
  padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; min-width: 0;
}
.am-wf-tree-row { cursor: pointer; }
.am-wf-tree-row.is-selected td { background: var(--am-surface-active); }
.am-wf-tree-row.is-shared td { opacity: 0.72; }
.am-wf-chevron {
  display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px;
  padding: 0; margin-right: 3px; border: none; background: transparent; color: var(--am-text-dim);
  cursor: pointer; font-size: 11px; flex-shrink: 0;
}
.am-wf-chevron:hover { color: var(--am-text); }
.am-run-list { display: flex; flex-direction: column; gap: 6px; max-height: 460px; overflow-y: auto; }
.am-run-card {
  padding: 8px 10px; border-radius: var(--am-radius-ctrl);
  border: 1px solid var(--am-border); background: var(--am-surface);
  display: flex; flex-direction: column; gap: 5px;
}
.am-run-card.is-rejected { border-left: 3px solid var(--am-amber); }
.am-run-card.is-failed { border-left: 3px solid var(--am-red); }
.am-run-card.is-blocked { border-left: 3px solid var(--am-chart-3); }
.am-run-card.is-excluded { opacity: 0.72; border-style: dashed; }
.am-run-card.is-outside { opacity: 0.78; }
.am-run-top {
  display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap;
}
.am-run-reason {
  font-family: var(--am-mono); font-size: 10px; color: var(--am-text-2); line-height: 1.45;
  padding: 5px 7px; border-radius: var(--am-radius-chip); background: var(--am-surface-2);
  border: 1px solid var(--am-border); white-space: pre-wrap; word-break: break-word;
}
.am-wf-view-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
}
.am-sl-root { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.am-sl-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
}
.am-sl-legend {
  display: inline-flex; align-items: center; gap: 10px; flex-wrap: wrap;
  font-family: var(--am-mono); font-size: 9.5px; color: var(--am-text-dim);
}
.am-sl-leg-item { display: inline-flex; align-items: center; gap: 5px; }
.am-sl-leg-line { display: inline-block; width: 16px; height: 0; border-top: 2px solid var(--am-accent); }
.am-sl-leg-line.is-rejection { border-top-style: dashed; border-top-color: var(--am-amber); }
.am-sl-leg-line.is-dag { border-top-style: dotted; border-top-color: var(--am-chart-3); }
.am-sl-main {
  display: grid; grid-template-columns: minmax(0, 1fr) 330px; gap: 10px; align-items: start;
}
.am-sl-canvas-pane {
  background: var(--am-surface-2); border: 1px solid var(--am-border); border-radius: var(--am-radius-ctrl);
  display: flex; flex-direction: column; min-width: 0; overflow: hidden;
}
.am-sl-scroll { overflow: auto; max-height: 540px; position: relative; }
.am-sl-head {
  position: sticky; top: 0; z-index: 4; height: 38px;
  background: var(--am-surface); border-bottom: 1px solid var(--am-border-hi);
  box-shadow: 0 1px 0 var(--am-border);
}
.am-sl-time-col-head {
  position: absolute; left: 0; top: 0; bottom: 0;
  display: flex; align-items: center; justify-content: flex-end; padding-right: 10px;
  font-size: 9.5px; color: var(--am-text-muted); letter-spacing: 0.04em;
}
.am-sl-lane-head {
  position: absolute; top: 4px; bottom: 4px; padding: 0 8px;
  border-radius: var(--am-radius-chip); background: var(--am-surface-2); border: 1px solid var(--am-border);
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  font-size: 11px; color: var(--am-text);
}
.am-sl-canvas { position: relative; flex-shrink: 0; }
.am-sl-lane-track {
  position: absolute; top: 0; border-left: 1px dashed var(--am-border); border-right: 1px dashed var(--am-border);
  background: linear-gradient(180deg, rgba(128,128,128,0.03), transparent 40%, rgba(128,128,128,0.02));
  pointer-events: none;
}
.am-sl-row-time {
  position: absolute; left: 4px; text-align: right; font-size: 9.5px; color: var(--am-text-dim);
  line-height: 1.2; pointer-events: none;
}
.am-sl-gap {
  position: absolute; left: 0; height: 26px; display: flex; align-items: center; gap: 8px;
  padding: 0 10px; z-index: 2; pointer-events: none;
}
.am-sl-gap-line { flex: 1; height: 0; border-top: 1px dashed var(--am-border-hi); }
.am-sl-gap-label {
  font-size: 9.5px; color: var(--am-text-dim); background: var(--am-surface);
  border: 1px solid var(--am-border); border-radius: var(--am-radius-chip); padding: 1px 7px; white-space: nowrap;
}
.am-sl-svg { position: absolute; left: 0; top: 0; z-index: 1; pointer-events: none; overflow: visible; }
.am-sl-edge { fill: none; stroke-width: 1.6; transition: opacity 120ms ease; }
.am-sl-edge.is-handoff { stroke: var(--am-accent); opacity: 0.72; }
.am-sl-edge.is-rejection { stroke: var(--am-amber); stroke-width: 2; stroke-dasharray: 5 3; opacity: 0.92; }
.am-sl-edge.is-dag { stroke: var(--am-chart-3); stroke-width: 1.8; stroke-dasharray: 2 3; opacity: 0.9; }
.am-sl-edge.is-dimmed { opacity: 0.16; }
.am-sl-node {
  position: absolute; z-index: 2; box-sizing: border-box;
  padding: 6px 8px; border-radius: var(--am-radius-ctrl);
  border: 1px solid var(--am-border-hi); border-left-width: 3px; border-left-color: var(--am-accent);
  background: var(--am-surface); cursor: pointer;
  display: flex; flex-direction: column; justify-content: space-between; gap: 3px;
  transition: border-color 120ms ease, box-shadow 120ms ease, opacity 120ms ease, transform 100ms ease;
}
.am-sl-node:hover { border-color: var(--am-accent); transform: translateY(-1px); }
.am-sl-node.tone-rework { border-left-color: var(--am-amber); }
.am-sl-node.tone-rejected { border-left-color: var(--am-amber); background: var(--am-surface); background: color-mix(in srgb, var(--am-amber) 13%, var(--am-surface)); }
.am-sl-node.tone-failure { border-left-color: var(--am-red); background: var(--am-surface); background: color-mix(in srgb, var(--am-red) 13%, var(--am-surface)); }
.am-sl-node.tone-blocked { border-left-color: var(--am-chart-3); }
.am-sl-node.tone-excluded { border-style: dashed; opacity: 0.72; }
.am-sl-node.is-stack { box-shadow: 0 3px 0 -1px var(--am-surface), 0 4px 0 -1px var(--am-border-hi); }
.am-sl-node.is-selected { border-color: var(--am-accent-bright); box-shadow: 0 0 0 2px var(--am-accent-soft); z-index: 3; }
.am-sl-node.is-related { border-color: var(--am-chart-3); }
.am-sl-node.is-dimmed { opacity: 0.34; }
.am-sl-node-top, .am-sl-node-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0;
}
.am-sl-node-title { font-size: 11px; font-weight: 600; color: var(--am-text); line-height: 1.25; }
.am-sl-stack-btn {
  border: 1px solid var(--am-border-hi); background: var(--am-surface-2); color: var(--am-text);
  border-radius: var(--am-radius-chip); padding: 0 5px; height: 16px; line-height: 14px;
  font-family: var(--am-mono); font-size: 9px; font-weight: 700; cursor: pointer; flex-shrink: 0;
}
.am-sl-stack-btn:hover { border-color: var(--am-accent); color: var(--am-accent-bright); }
.am-sl-zero-strip {
  border-top: 1px solid var(--am-border); background: var(--am-surface); padding: 6px 10px;
  display: flex; flex-direction: column; gap: 6px;
}
.am-sl-zero-toggle {
  display: inline-flex; align-items: center; gap: 6px; align-self: flex-start;
  background: transparent; border: none; padding: 2px 0; cursor: pointer;
  font-family: var(--am-mono); font-size: 10px; color: var(--am-text-dim);
}
.am-sl-zero-toggle:hover { color: var(--am-text); }
.am-sl-zero-list { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
.am-sl-drawer {
  background: var(--am-surface-2); border: 1px solid var(--am-border); border-radius: var(--am-radius-ctrl);
  padding: 10px; display: flex; flex-direction: column; gap: 8px; min-width: 0;
  max-height: 590px; overflow-y: auto;
}
.am-sl-drawer-head {
  display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap;
}
.am-sl-rel-box {
  display: flex; flex-direction: column; gap: 4px; padding: 7px 8px;
  border-radius: var(--am-radius-ctrl); background: var(--am-surface); border: 1px solid var(--am-border);
}
.am-sl-rel-list { display: flex; flex-direction: column; gap: 4px; max-height: 150px; overflow-y: auto; }
.am-sl-rel-item {
  display: flex; align-items: center; gap: 6px; width: 100%; padding: 4px 6px;
  border-radius: var(--am-radius-chip); border: 1px solid var(--am-border); background: var(--am-surface-2);
  color: var(--am-text); font-size: 10.5px; cursor: pointer; min-width: 0;
}
.am-sl-rel-item:hover { border-color: var(--am-accent); background: var(--am-surface-hover); }
.am-sess-toolbar {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  margin-bottom: 8px;
}
.am-chip-err { border-color: var(--am-red-border); background: var(--am-red-soft); color: var(--am-red); }
.am-chip-warn { border-color: var(--am-amber-border); background: var(--am-amber-soft); color: var(--am-amber); }
.am-chip-ok { border-color: var(--am-green-border); background: var(--am-green-soft); color: var(--am-green); }
@container (max-width: 1060px) {
  .am-cost-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .am-waste-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .am-cost-charts { grid-template-columns: 1fr; height: auto; }
  .am-wf-det-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .am-wf-det-body { grid-template-columns: 1fr; }
  .am-sl-main { grid-template-columns: 1fr; }
}
@container (max-width: 640px) {
  .am-waste-grid { grid-template-columns: 1fr; }
  .am-wf-det-kpis { grid-template-columns: 1fr; }
}
.am-table { width: 100%; border-collapse: collapse; font-family: var(--am-mono); font-size: 11px; font-variant-numeric: tabular-nums; }
.am-table th { text-align: left; font-family: var(--am-sans); font-size: 11px; font-weight: 600; color: var(--am-text-dim); padding: 7px 8px; border-bottom: 1px solid var(--am-border-hi); white-space: nowrap; }
.am-root[data-theme="hud"] .am-table th { font-family: var(--am-mono); font-size: 10px; }
.am-table td { padding: 7px 8px; border-bottom: 1px solid var(--am-row-divider); color: var(--am-text-2); vertical-align: middle; }
.am-table tr.am-click { cursor: pointer; }
.am-table tr.am-click:hover td { background: var(--am-surface-hover); }
.am-cell-title { max-width: 280px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.am-chain-detail { background: var(--am-surface-2); padding: 8px 14px 12px; }
.am-chain-card { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 5px 8px; background: var(--am-surface); border: 1px solid var(--am-border); border-radius: var(--am-radius-chip); font-size: 10px; }
.am-num { text-align: right !important; white-space: nowrap; }
.am-rinput {
  width: 72px; height: var(--am-ctrl-h); line-height: 1; background: var(--am-surface-2); border: 1px solid var(--am-border-hi); color: var(--am-accent-bright);
  font-family: var(--am-mono); font-size: 11px; padding: 0 6px; border-radius: var(--am-radius-chip); text-align: right;
  transition: border-color .14s ease, background-color .14s ease;
}
.am-table .am-rinput { height: 24px; }
.am-rinput:focus { outline: none; border-color: var(--am-accent); background: var(--am-surface); }
.am-rinput.is-dirty { border-color: var(--am-amber-border); background: var(--am-amber-soft); }
.am-pr-top-grid {
  display: grid; grid-template-columns: minmax(305px, 1.15fr) minmax(360px, 1.7fr); gap: 10px; flex-shrink: 0;
}
.am-pr-card {
  background: var(--am-surface-2); border: 1px solid var(--am-border); border-radius: var(--am-radius-panel);
  padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; min-width: 0;
}
.am-pr-card-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; min-height: var(--am-ctrl-h);
}
.am-pr-card-sub {
  font-family: var(--am-mono); font-size: 9.5px; line-height: 1.35; color: var(--am-text-dim);
  font-variant-numeric: tabular-nums;
}
.am-pr-ch-grid {
  display: flex; flex-wrap: wrap; gap: 6px; align-items: center; min-height: 28px;
}
.am-pr-fx-row {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; min-height: 28px;
}
.am-pr-ch-pill {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 3px 6px 3px 8px; border-radius: var(--am-radius-ctrl);
  border: 1px solid var(--am-border); background: var(--am-surface);
  font-family: var(--am-mono); font-size: 10px; color: var(--am-text-2);
}
.am-pr-ch-pill.is-observed { border-color: var(--am-accent-border); }
.am-pr-ch-pill.is-modified { border-color: var(--am-amber-border); background: var(--am-amber-soft); }
.am-pr-ch-pill .am-rinput { width: 54px; height: 20px; padding: 0 5px; font-size: 10.5px; }
.am-pr-ch-del {
  background: transparent; border: none; color: var(--am-text-dim); cursor: pointer;
  padding: 0 2px; font-size: 11px; line-height: 1;
}
.am-pr-ch-del:hover { color: var(--am-red); }
.am-pr-unmatched {
  display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
  padding: 7px 10px; border-radius: var(--am-radius-panel);
  border: 1px solid var(--am-amber-border); background: var(--am-amber-soft);
  flex-shrink: 0;
}
.am-pr-unmatched-chip {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 2px 7px; border-radius: var(--am-radius-ctrl);
  border: 1px solid var(--am-amber-border); background: var(--am-surface);
  color: var(--am-text); font-family: var(--am-mono); font-size: 10px; cursor: pointer;
  transition: border-color .12s ease, background-color .12s ease;
}
.am-pr-unmatched-chip:hover { border-color: var(--am-accent); background: var(--am-surface-hover); }
.am-pr-toolbar {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  padding: 7px 10px; background: var(--am-surface-2); border: 1px solid var(--am-border);
  border-radius: var(--am-radius-panel); flex-shrink: 0;
}
.am-pr-toolbar-left, .am-pr-toolbar-right {
  display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
}
.am-pr-toolbar-left { flex: 1 1 480px; min-width: 0; }
.am-pr-toolbar-right { flex-shrink: 0; margin-left: auto; }
.am-pr-search-wrap {
  position: relative; display: inline-flex; align-items: center; min-width: 150px; flex: 1 1 150px; max-width: 210px;
}
.am-pr-search-wrap .am-input { width: 100%; max-width: none; padding-right: 24px; }
.am-pr-search-clr {
  position: absolute; right: 5px; background: transparent; border: none; color: var(--am-text-dim);
  cursor: pointer; font-size: 12px; line-height: 1; padding: 2px 4px;
}
.am-pr-search-clr:hover { color: var(--am-text); }
.am-pr-add-grid {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; align-items: end;
}
.am-pr-table-wrap {
  flex: 1; min-height: 240px; max-height: 58vh; overflow: auto;
  border: 1px solid var(--am-border); border-radius: var(--am-radius-panel);
  background: var(--am-surface);
}
.am-pr-table-wrap .am-table thead th {
  position: sticky; top: 0; z-index: 3;
  background-color: var(--am-surface);
  background-image: linear-gradient(var(--am-surface-2), var(--am-surface-2));
  box-shadow: inset 0 -1px 0 var(--am-border-hi);
}
.am-th-sort {
  user-select: none; transition: color .12s ease;
}
.am-th-sort-btn {
  display: inline-flex; align-items: center; gap: 3px; width: 100%;
  background: transparent; border: none; padding: 0; margin: 0;
  font: inherit; color: inherit; cursor: pointer; text-align: inherit; justify-content: flex-start;
}
.am-num .am-th-sort-btn { justify-content: flex-end; }
.am-th-sort-btn:hover { color: var(--am-text); }
.am-th-sort.active { color: var(--am-accent); }
.am-pr-row-dirty td {
  background: var(--am-amber-soft);
  background: color-mix(in srgb, var(--am-amber) 6%, transparent);
}
.am-pr-row-override td:first-child { box-shadow: inset 3px 0 0 var(--am-accent); }
.am-pr-row-custom td:first-child { box-shadow: inset 3px 0 0 var(--am-chart-4); }
.am-pr-row-synced td:first-child { box-shadow: inset 3px 0 0 var(--am-green); }
.am-pr-cell-stack {
  display: inline-flex; flex-direction: column; align-items: flex-end; gap: 1px;
}
.am-pr-cny-sub {
  font-family: var(--am-mono); font-size: 9px; color: var(--am-text-dim); line-height: 1.1;
}
.am-pr-model-cell {
  display: flex; align-items: center; gap: 5px; flex-wrap: wrap;
}
.am-pr-ext-link {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 18px; height: 18px; border-radius: 3px;
  color: var(--am-text-dim); text-decoration: none; font-size: 11px; line-height: 1;
  transition: color .12s ease, background-color .12s ease;
}
.am-pr-ext-link:hover { color: var(--am-accent); background: var(--am-surface-hover); }
.am-pr-row-act {
  background: transparent; border: 1px solid var(--am-border); color: var(--am-text-dim);
  border-radius: var(--am-radius-chip); cursor: pointer; font-family: var(--am-mono); font-size: 10px;
  padding: 2px 5px; line-height: 1.1; transition: all .12s ease;
}
.am-pr-row-act:hover { border-color: var(--am-accent); color: var(--am-text); background: var(--am-surface-hover); }
.am-pr-row-act.danger:hover { border-color: var(--am-red-border); color: var(--am-red); background: var(--am-red-soft); }
.am-pr-diff-list {
  max-height: 340px; overflow: auto; border: 1px solid var(--am-border);
  border-radius: var(--am-radius-ctrl); background: var(--am-surface);
}
.am-pr-diff-table {
  min-width: 780px; width: 100%; border-collapse: collapse;
  font-family: var(--am-mono); font-size: 10.5px;
}
.am-pr-diff-table thead th {
  position: sticky; top: 0; z-index: 3;
  padding: 6px 8px;
  background-color: var(--am-surface);
  background-image: linear-gradient(var(--am-surface-2), var(--am-surface-2));
  box-shadow: inset 0 -1px 0 var(--am-border-hi);
}
.am-pr-diff-table tbody td {
  padding: 6px 8px;
  border-bottom: 1px solid var(--am-row-divider);
  vertical-align: middle;
}
.am-pr-diff-table tbody tr:last-child td { border-bottom: none; }
.am-pr-diff-col-chk { width: 32px; text-align: center !important; }
.am-pr-diff-col-model { min-width: 190px; }
.am-pr-diff-col-vendor { width: 92px; max-width: 112px; }
.am-pr-diff-table td .am-chip.am-ellipsis { display: inline-block; max-width: 100%; vertical-align: middle; }
.am-pr-diff-col-rate { width: 96px; }
.am-pr-diff-col-chg { width: 124px; }
.am-pr-diff-tr { cursor: pointer; transition: background-color .1s ease; }
.am-pr-diff-tr:hover td { background: var(--am-surface-hover); }
.am-pr-diff-tr.is-selected td {
  background: var(--am-accent-soft);
  background: color-mix(in srgb, var(--am-accent) 7%, transparent);
}
.am-pr-diff-tr.is-selected:hover td {
  background: var(--am-surface-hover);
  background: color-mix(in srgb, var(--am-accent) 12%, var(--am-surface-hover));
}
.am-pr-diff-tr.is-disabled { cursor: not-allowed; opacity: 0.58; }
.am-pr-diff-tr.is-disabled:hover td { background: transparent; }
.am-pr-diff-chk-cell { width: 32px; text-align: center; }
.am-pr-diff-chk-cell input[type="checkbox"] { margin: 0; vertical-align: middle; cursor: inherit; }
.am-pr-diff-model-cell {
  display: flex; align-items: center; gap: 4px; flex-wrap: wrap; min-width: 0;
}
.am-pr-diff-model-cell strong { color: var(--am-text); font-weight: 600; max-width: 260px; }
.am-pr-diff-locked-chip { border-color: var(--am-accent-border); color: var(--am-accent); }
.am-pr-diff-unchanged { color: var(--am-text-dim); opacity: 0.72; }
.am-pr-diff-rate-plain { color: var(--am-text); }
.am-pr-diff-cell-chg {
  display: inline-flex; flex-direction: column; align-items: flex-end; gap: 1px; line-height: 1.2;
}
.am-pr-diff-old {
  font-size: 9.5px; color: var(--am-text-dim); text-decoration: line-through; opacity: 0.8;
}
.am-pr-diff-new { font-size: 10.5px; font-weight: 600; }
.am-pr-diff-chg-stack {
  display: inline-flex; flex-direction: column; align-items: flex-end; gap: 1px; line-height: 1.2;
}
.am-pr-diff-chg-main { font-size: 10.5px; font-weight: 600; }
.am-pr-diff-chg-sub { font-size: 9.5px; font-weight: 500; opacity: 0.92; }
.am-pr-diff-chg-more { font-size: 9px; color: var(--am-text-dim); margin-left: 3px; }
.am-pr-diff-more {
  display: flex; justify-content: center; align-items: center; gap: 8px;
  padding: 6px 8px; border: 1px solid var(--am-border); border-radius: var(--am-radius-ctrl);
  background: var(--am-surface-2);
}
.am-pr-src-grid {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px;
}
.am-modal-bg {
  position: fixed; inset: 0; background: var(--am-backdrop); backdrop-filter: blur(4px); z-index: 9999;
  display: grid; place-items: center; padding: max(16px, var(--am-win-inset-top, 0px)) 16px 16px;
}
.am-modal {
  width: min(860px, 100%); max-height: min(85vh, 100%); overflow-y: auto;
  background: var(--am-surface); border: 1px solid var(--am-border-hi); border-radius: 10px; padding: 14px 16px;
  box-shadow: 0 20px 56px rgba(0, 0, 0, 0.36);
}
.am-modal-grid { display: grid; grid-template-columns: 1.35fr 1fr; gap: 10px; }
.am-set-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.am-set-card {
  background: var(--am-surface-2); border: 1px solid var(--am-border); border-radius: var(--am-radius-panel);
  padding: 12px 14px; display: flex; flex-direction: column; gap: 10px;
}
.am-radio-group { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.am-radio-card {
  text-align: left; padding: 9px 10px; border-radius: var(--am-radius-ctrl); cursor: pointer;
  border: 1px solid var(--am-border-hi); background: var(--am-surface); color: var(--am-text);
  display: flex; flex-direction: column; gap: 4px; transition: border-color .12s ease, background .12s ease;
}
.am-radio-card:hover:not(:disabled) { background: var(--am-surface-hover); }
.am-radio-card.active { border-color: var(--am-accent-border); background: var(--am-accent-soft); }
.am-radio-card strong { font-size: 11px; color: var(--am-text); }
.am-radio-card span { font-size: 10px; color: var(--am-text-dim); line-height: 1.35; }
.am-field { display: flex; flex-direction: column; gap: 4px; }
.am-field-label { font-family: var(--am-mono); font-size: 10px; color: var(--am-text-dim); text-transform: uppercase; letter-spacing: 0.04em; }
.am-textarea {
  width: 100%; box-sizing: border-box; min-height: 140px; resize: vertical;
  background: var(--am-surface); border: 1px solid var(--am-border-hi); border-radius: var(--am-radius-ctrl);
  color: var(--am-text); font-family: var(--am-mono); font-size: 11px; line-height: 1.5; padding: 8px 10px;
}
.am-textarea:focus { outline: none; border-color: var(--am-accent); }
.am-toggle-row {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 8px 10px; border-radius: var(--am-radius-ctrl); border: 1px solid var(--am-border); background: var(--am-surface);
  cursor: pointer; user-select: none; -webkit-user-select: none;
  transition: border-color .14s ease, background .14s ease;
}
.am-toggle-row:hover { border-color: var(--am-border-hi); background: var(--am-surface-hover); }
.am-toggle-label { font-size: 11px; color: var(--am-text); line-height: 1.35; }
.am-switch {
  position: relative; display: inline-flex; align-items: center; flex-shrink: 0;
  width: 34px; height: 18px; cursor: pointer;
}
.am-switch-input {
  position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer;
}
.am-switch-track {
  position: relative; display: block; width: 34px; height: 18px; border-radius: 999px;
  background: var(--am-bar-track);
  background: color-mix(in srgb, var(--am-text) 16%, var(--am-surface-2));
  border: 1px solid var(--am-border-hi);
  transition: background-color .16s ease, border-color .16s ease, box-shadow .16s ease, filter .14s ease;
}
.am-switch-track::after {
  content: ''; position: absolute; top: 1px; left: 1px; width: 14px; height: 14px; border-radius: 999px;
  background: #ffffff; box-shadow: 0 1px 2.5px rgba(0, 0, 0, 0.24);
  transition: transform .18s cubic-bezier(0.22, 1, 0.36, 1), width .14s ease, background-color .16s ease;
}
.am-switch-input:checked + .am-switch-track {
  background: var(--am-accent); border-color: var(--am-accent);
}
.am-switch-input:checked + .am-switch-track::after {
  transform: translateX(16px);
}
.am-toggle-row:hover .am-switch-input:checked + .am-switch-track {
  filter: brightness(1.06);
}
.am-toggle-row:active .am-switch-input:not(:disabled) + .am-switch-track::after {
  width: 16px;
}
.am-toggle-row:active .am-switch-input:not(:disabled):checked + .am-switch-track::after {
  transform: translateX(14px);
}
.am-switch-input:focus-visible + .am-switch-track {
  outline: 2px solid var(--am-accent); outline-offset: 2px;
}
.am-switch-input:disabled { cursor: not-allowed; }
.am-switch-input:disabled + .am-switch-track { opacity: 0.45; cursor: not-allowed; }
.am-root[data-theme="hud"] .am-switch-track {
  background: #1d1714; border-color: var(--am-border-hi);
}
.am-root[data-theme="hud"] .am-switch-track::after {
  background: var(--am-text-2);
}
.am-root[data-theme="hud"] .am-switch-input:checked + .am-switch-track {
  background: var(--am-accent); border-color: var(--am-accent);
  box-shadow: 0 0 10px rgba(255, 107, 43, 0.32);
}
.am-root[data-theme="hud"] .am-switch-input:checked + .am-switch-track::after {
  background: #ffffff;
}
.am-diag-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.am-diag-box {
  padding: 8px 10px; border-radius: var(--am-radius-ctrl); border: 1px solid var(--am-border);
  background: var(--am-surface); font-family: var(--am-mono);
}
.am-cmd-exact {
  margin: 4px 0 6px; padding: 6px 8px; max-height: 160px; overflow: auto;
  border-radius: var(--am-radius-ctrl); border: 1px solid var(--am-red-border);
  background: var(--am-bg); color: var(--am-text);
  font-family: var(--am-mono); font-size: 10.5px; line-height: 1.45;
  white-space: pre-wrap; word-break: break-all; user-select: text; -webkit-user-select: text;
}
.am-mirror-note {
  font-family: var(--am-mono); font-size: 9.5px; color: var(--am-amber); line-height: 1.35;
}
.am-prov-row {
  display: grid; grid-template-columns: 74px 1fr 34px 66px; align-items: center; gap: 7px;
  padding: 2px 4px; border-radius: 4px; cursor: pointer; transition: background .12s ease;
}
.am-prov-row:hover { background: var(--am-surface-hover); }
.am-prov-row.active { background: var(--am-accent-soft); outline: 1px solid var(--am-accent-border); }
@media (max-width: 1280px) {
  .am-frail { width: 164px; }
  .am-frail-r { width: 178px; }
}
@media (max-width: 1120px) {
  .am-pr-top-grid { grid-template-columns: 1fr; }
  .am-pr-add-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .am-pr-src-grid { grid-template-columns: 1fr; }
  .am-grid { grid-template-columns: 1fr; grid-template-rows: auto; }
  .am-p-worker, .am-p-tp, .am-p-funnel, .am-mid-right, .am-p-trace, .am-p-conn, .am-p-sb { grid-column: 1 / -1; grid-row: auto; }
  .am-p-worker, .am-p-tp { min-height: 172px; }
  .am-p-funnel { min-height: 380px; }
  .am-cost-kpis { grid-template-columns: repeat(2, 1fr); }
  .am-cost-charts { grid-template-columns: 1fr; height: auto; }
  .am-set-grid { grid-template-columns: 1fr; }
  .am-radio-group { grid-template-columns: 1fr; }
  .am-diag-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 1020px) {
  .am-bar { flex-wrap: wrap; row-gap: 8px; }
  .am-bar-right { width: 100%; justify-content: space-between; flex-wrap: wrap; }
  .am-kpis { flex-wrap: wrap; }
  .am-bar-tools { border-left: none; padding-left: 0; }
}
@media (max-width: 860px) {
  .am-sub-txt, .am-sub-sep { display: none; }
}
@media (max-width: 780px) {
  .am-fstage { min-height: 240px; display: flex; flex-direction: column; gap: 6px; }
  .am-fstage canvas { height: 220px; }
  .am-frail { position: static; width: 100%; pointer-events: auto; }
  .am-fbottom-hint { display: none; }
  .am-modal-grid { grid-template-columns: 1fr; }
}
`
