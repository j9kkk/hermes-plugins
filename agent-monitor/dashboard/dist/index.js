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

const PROVIDER_COLORS = {
  CLAUDE: '#ff7a33',
  GPT: '#f2d6b3',
  GEMINI: '#38bdf8',
  LOCAL: '#a78bfa',
}

const SCOPED_CSS = `
.am-root {
  --bg: #070606;
  --bg-panel: #0d0b0a;
  --bg-panel-alt: #13100e;
  --border: #251f1b;
  --border-hi: #3d2e24;
  --text: #ece3da;
  --text-dim: #8c7f75;
  --text-muted: #5a5049;
  --orange: #ff6b2b;
  --orange-bright: #ff8c42;
  --amber: #f59e0b;
  --sand: #d6c3b0;
  --red: #f43f5e;
  --green: #4ade80;
  --mono: "JetBrains Mono", "SF Mono", "Fira Code", ui-monospace, Menlo, monospace;
  --sans: "Inter", "PingFang SC", "Noto Sans SC", -apple-system, BlinkMacSystemFont, sans-serif;

  background: var(--bg);
  background-image:
    radial-gradient(circle at 28% 48%, rgba(255, 107, 43, 0.07), transparent 46%),
    linear-gradient(rgba(255, 255, 255, 0.015) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.015) 1px, transparent 1px);
  background-size: 100% 100%, 28px 28px, 28px 28px;
  color: var(--text);
  font-family: var(--sans);
  font-size: 12px;
  min-height: calc(100vh - 64px);
  width: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 10px 12px 14px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.am-root * { box-sizing: border-box; }
.am-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
  padding: 8px 11px; background: var(--bg-panel); border: 1px solid var(--border); border-radius: 4px;
}
.am-brand { display: flex; align-items: center; gap: 9px; }
.am-badge {
  width: 32px; height: 32px; border-radius: 5px;
  background: linear-gradient(135deg, #ff7a33, #c2410c); color: #120905;
  font-family: var(--mono); font-weight: 800; font-size: 13px;
  display: grid; place-items: center; box-shadow: 0 0 16px rgba(255,107,43,0.32);
}
.am-sub { font-family: var(--mono); font-size: 9px; color: var(--text-dim); letter-spacing: .06em; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.am-title { font-family: var(--mono); font-size: 15px; font-weight: 700; letter-spacing: .04em; margin-top: 1px; }
.am-kpis { display: flex; align-items: center; gap: 14px; font-family: var(--mono); font-variant-numeric: tabular-nums; flex-wrap: wrap; }
.am-kpi { text-align: right; }
.am-kpi-l { font-size: 9px; color: var(--text-dim); letter-spacing: .07em; }
.am-kpi-v { font-size: 14px; font-weight: 700; color: var(--text); }
.am-kpi-cost { cursor: pointer; padding: 2px 7px; border-radius: 3px; border: 1px solid rgba(255,107,43,0.3); background: rgba(255,107,43,0.07); }
.am-kpi-cost:hover { border-color: var(--orange); }
.am-vsw { display: inline-flex; border: 1px solid var(--border-hi); border-radius: 3px; overflow: hidden; background: #120e0c; }
.am-vsw button {
  background: transparent; border: none; color: var(--text-dim); font-family: var(--mono);
  font-size: 10px; font-weight: 700; padding: 5px 9px; cursor: pointer;
}
.am-vsw button.active { background: var(--orange); color: #120905; }
.am-btn {
  background: #171311; border: 1px solid var(--border-hi); color: var(--sand);
  font-family: var(--mono); font-size: 10px; padding: 3px 8px; border-radius: 2px; cursor: pointer;
}
.am-btn:hover { border-color: var(--orange); color: #fff; background: rgba(255,107,43,0.16); }
.am-btn.active { background: var(--orange); border-color: var(--orange); color: #120905; font-weight: 700; }
.am-filters {
  display: flex; align-items: center; justify-content: space-between; gap: 7px; flex-wrap: wrap;
  padding: 5px 9px; background: var(--bg-panel); border: 1px solid var(--border); border-radius: 4px;
}
.am-ranges { display: flex; gap: 3px; flex-wrap: wrap; }
.am-rbtn {
  background: #14100e; border: 1px solid var(--border); color: var(--text-dim);
  font-family: var(--mono); font-size: 10px; font-weight: 600; padding: 3px 7px; border-radius: 2px; cursor: pointer;
}
.am-rbtn.active { background: rgba(255,107,43,0.2); border-color: var(--orange); color: var(--orange-bright); }
.am-rbtn.live.active { background: rgba(74,222,128,0.16); border-color: rgba(74,222,128,0.55); color: var(--green); }
.am-facets { display: flex; gap: 6px; flex: 1; min-width: 220px; flex-wrap: wrap; }
.am-select, .am-input {
  background: #130f0d; border: 1px solid var(--border); color: var(--sand);
  font-family: var(--mono); font-size: 10px; padding: 3px 7px; border-radius: 2px; outline: none; max-width: 175px;
}
.am-select:focus, .am-input:focus { border-color: var(--orange); color: #fff; }
.am-grid {
  display: grid; grid-template-columns: repeat(12, 1fr);
  grid-template-rows: 172px 430px 235px; gap: 7px;
}
.am-panel {
  background: var(--bg-panel); border: 1px solid var(--border); border-radius: 4px;
  padding: 9px 11px; display: flex; flex-direction: column; min-height: 0; position: relative; overflow: hidden;
}
.am-phead {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; flex-shrink: 0;
}
.am-ptitle {
  font-family: var(--mono); font-size: 11px; font-weight: 700; letter-spacing: .05em; color: var(--sand);
  display: flex; align-items: center; gap: 6px;
}
.am-dot { width: 6px; height: 6px; border-radius: 50%; display: inline-block; }
.am-dot-o { background: var(--orange); box-shadow: 0 0 6px var(--orange); }
.am-dot-g { background: var(--green); box-shadow: 0 0 6px var(--green); }
.am-dot-r { background: var(--red); box-shadow: 0 0 6px var(--red); }
.am-mono { font-family: var(--mono); font-size: 10px; color: var(--text-dim); font-variant-numeric: tabular-nums; }
.am-orange { color: var(--orange-bright) !important; }
.am-green { color: var(--green) !important; }
.am-red { color: #fb7185 !important; }
.am-amber { color: var(--amber) !important; }
.am-p-worker { grid-column: 1 / 5; grid-row: 1; }
.am-p-tp { grid-column: 5 / 13; grid-row: 1; }
.am-p-funnel { grid-column: 1 / 8; grid-row: 2; }
.am-mid-right { grid-column: 8 / 13; grid-row: 2; display: flex; flex-direction: column; gap: 7px; min-height: 0; }
.am-p-trace { grid-column: 1 / 5; grid-row: 3; }
.am-p-conn { grid-column: 5 / 9; grid-row: 3; }
.am-p-sb { grid-column: 9 / 13; grid-row: 3; }
.am-cwrap { position: relative; flex: 1; width: 100%; min-height: 0; }
.am-cwrap canvas { display: block; width: 100%; height: 100%; }
.am-scroll { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 5px; min-height: 0; }
.am-task {
  background: var(--bg-panel-alt); border: 1px solid var(--border); border-left: 2px solid var(--orange);
  border-radius: 3px; padding: 6px 8px;
}
.am-task.ASK { border-color: rgba(244,63,94,0.5); border-left-color: var(--red); background: rgba(244,63,94,0.06); }
.am-chip {
  font-family: var(--mono); font-size: 9px; padding: 1px 5px; border-radius: 2px;
  border: 1px solid var(--border-hi); background: rgba(255,107,43,0.08); color: var(--sand);
}
.am-callout {
  position: absolute; right: 14px; top: 48%; transform: translateY(-50%); width: 235px;
  background: rgba(16,10,10,0.94); border: 1px solid rgba(244,63,94,0.65); border-radius: 3px;
  padding: 8px 10px; z-index: 4; box-shadow: 0 0 22px rgba(244,63,94,0.22);
}
.am-gbtn {
  flex: 1; font-family: var(--mono); font-size: 10px; font-weight: 700; padding: 3px 6px;
  border-radius: 2px; cursor: pointer; border: 1px solid transparent;
}
.am-gbtn-ok { background: rgba(74,222,128,0.18); border-color: rgba(74,222,128,0.55); color: var(--green); }
.am-gbtn-no { background: rgba(244,63,94,0.16); border-color: rgba(244,63,94,0.55); color: #fb7185; }
.am-cost-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.am-cost-hero { font-family: var(--mono); font-size: 24px; font-weight: 800; font-variant-numeric: tabular-nums; margin: 4px 0; }
.am-cost-charts { display: grid; grid-template-columns: 1.35fr 1fr; gap: 8px; height: 215px; }
.am-table { width: 100%; border-collapse: collapse; font-family: var(--mono); font-size: 11px; font-variant-numeric: tabular-nums; }
.am-table th { text-align: left; font-size: 10px; color: var(--text-dim); padding: 6px 8px; border-bottom: 1px solid var(--border-hi); white-space: nowrap; }
.am-table td { padding: 7px 8px; border-bottom: 1px solid rgba(255,255,255,0.04); color: var(--sand); vertical-align: middle; }
.am-table tr.am-click { cursor: pointer; }
.am-table tr.am-click:hover td { background: rgba(255,107,43,0.07); }
.am-num { text-align: right !important; white-space: nowrap; }
.am-rinput {
  width: 64px; background: #090807; border: 1px solid var(--border-hi); color: var(--orange-bright);
  font-family: var(--mono); font-size: 11px; padding: 2px 5px; border-radius: 2px; text-align: right;
}
.am-modal-bg {
  position: fixed; inset: 0; background: rgba(5,4,4,0.78); z-index: 9999;
  display: grid; place-items: center; padding: 16px;
}
.am-modal {
  width: min(860px, 94vw); max-height: 85vh; overflow-y: auto;
  background: #110e0c; border: 1px solid var(--border-hi); border-radius: 6px; padding: 14px 16px;
}
@media (max-width: 1120px) {
  .am-grid { grid-template-columns: 1fr; grid-template-rows: auto; }
  .am-p-worker, .am-p-tp, .am-p-funnel, .am-mid-right, .am-p-trace, .am-p-conn, .am-p-sb { grid-column: 1 / -1; grid-row: auto; }
  .am-p-worker, .am-p-tp { min-height: 175px; }
  .am-p-funnel { min-height: 390px; }
  .am-cost-kpis { grid-template-columns: repeat(2, 1fr); }
  .am-cost-charts { grid-template-columns: 1fr; height: auto; }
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
// Canvas 2D Renderers
// ---------------------------------------------------------------------------
function prepCanvas(canvas) {
  if (!canvas) return null
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const rect = canvas.getBoundingClientRect()
  const w = Math.max(40, Math.floor(rect.width))
  const h = Math.max(20, Math.floor(rect.height))
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr)
    canvas.height = Math.floor(h * dpr)
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  return { ctx, w, h }
}

function drawWorkerSpark(canvas, series) {
  const p = prepCanvas(canvas)
  if (!p || !series || series.length < 2) return
  const { ctx, w, h } = p
  const vals = series.map(b => b.tasks || 0)
  const max = Math.max(4, ...vals)
  const pts = vals.map((v, i) => ({ x: 2 + (i / (vals.length - 1)) * (w - 4), y: h - 4 - (v / max) * (h - 12) }))
  const grad = ctx.createLinearGradient(0, 6, 0, h)
  grad.addColorStop(0, 'rgba(255,107,43,0.34)')
  grad.addColorStop(1, 'rgba(255,107,43,0.02)')
  ctx.beginPath()
  ctx.moveTo(pts[0].x, h - 3)
  pts.forEach(pt => ctx.lineTo(pt.x, pt.y))
  ctx.lineTo(pts[pts.length - 1].x, h - 3)
  ctx.closePath()
  ctx.fillStyle = grad
  ctx.fill()
  ctx.beginPath()
  pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)))
  ctx.strokeStyle = '#ff7a33'
  ctx.lineWidth = 1.6
  ctx.stroke()
}

function drawThroughput(canvas, series) {
  const p = prepCanvas(canvas)
  if (!p || !series || series.length < 2) return
  const { ctx, w, h } = p
  const padL = 6, padR = 8, padT = 8, padB = 14
  const pw = w - padL - padR, ph = h - padT - padB
  const askH = ph * 0.34
  const askGrad = ctx.createLinearGradient(0, padT, 0, padT + askH)
  askGrad.addColorStop(0, 'rgba(244,63,94,0.14)')
  askGrad.addColorStop(1, 'rgba(255,107,43,0.03)')
  ctx.fillStyle = askGrad
  ctx.fillRect(padL, padT, pw, askH)

  ctx.save()
  ctx.setLineDash([4, 4])
  ctx.strokeStyle = 'rgba(255,107,43,0.4)'
  ctx.beginPath()
  ctx.moveTo(padL, padT + askH)
  ctx.lineTo(padL + pw, padT + askH)
  ctx.stroke()
  ctx.restore()

  ctx.font = '9px "JetBrains Mono", monospace'
  ctx.fillStyle = 'rgba(251,113,133,0.75)'
  ctx.fillText('ASK ZONE · RISKY 先问你', padL + 4, padT + 10)
  ctx.fillStyle = 'rgba(214,195,176,0.55)'
  ctx.fillText('AUTO ZONE · SAFE 直接做', padL + 4, padT + ph - 4)

  const vals = series.map(b => b.tasks || 0)
  const maxY = Math.max(8, ...vals)
  ctx.beginPath()
  vals.forEach((v, i) => {
    const x = padL + (i / (vals.length - 1)) * pw
    const y = padT + ph - (v / maxY) * ph * 0.9 - 2
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  })
  ctx.strokeStyle = '#f2e7dc'
  ctx.lineWidth = 1.7
  ctx.stroke()
}

function drawHeatmap(canvas, heatmap) {
  const p = prepCanvas(canvas)
  if (!p || !heatmap || !heatmap.rows || !heatmap.rows.length) return
  const { ctx, w, h } = p
  const rows = heatmap.rows
  const cols = heatmap.cols || 18
  const labelW = 48, gap = 3
  const cw = Math.max(5, (w - labelW - 4 - gap * (cols - 1)) / cols)
  const ch = Math.max(8, (h - gap * (rows.length - 1) - 4) / rows.length)
  let maxCell = 1
  for (const r of rows) for (const v of r.cells) if (v > maxCell) maxCell = v
  ctx.font = '9px "JetBrains Mono", monospace'
  ctx.textBaseline = 'middle'
  rows.forEach((row, rIdx) => {
    const y = 2 + rIdx * (ch + gap)
    ctx.fillStyle = row.calls > 0 ? '#c8b9ab' : '#5a5049'
    ctx.fillText(String(row.name || '').slice(0, 7), 0, y + ch / 2)
    row.cells.forEach((val, cIdx) => {
      const x = labelW + cIdx * (cw + gap)
      const t = val === 0 ? 0 : Math.min(1, 0.22 + (val / maxCell) * 0.78)
      ctx.fillStyle = t <= 0 ? '#161210' : t < 0.35 ? '#4a1f10' : t < 0.6 ? '#9a3412' : t < 0.85 ? '#f97316' : '#fed7aa'
      ctx.fillRect(x, y, cw, ch)
    })
  })
}

function drawCostTrend(canvas, series, mult, sym) {
  const p = prepCanvas(canvas)
  if (!p || !series || !series.length) return
  const { ctx, w, h } = p
  const padL = 46, padR = 10, padT = 12, padB = 18
  const pw = w - padL - padR, ph = h - padT - padB
  const vals = series.map(b => (b.costUsd || 0) * mult)
  const maxBar = Math.max(0.01, ...vals)

  ctx.font = '9px "JetBrains Mono", monospace'
  ctx.textBaseline = 'middle'
  for (let i = 0; i <= 3; i++) {
    const y = padT + (i / 3) * ph
    const v = maxBar * (1 - i / 3)
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'
    ctx.beginPath()
    ctx.moveTo(padL, y)
    ctx.lineTo(padL + pw, y)
    ctx.stroke()
    ctx.fillStyle = '#7c7067'
    ctx.fillText(v >= 100 ? `${sym}${Math.round(v)}` : `${sym}${v.toFixed(1)}`, 2, y)
  }

  const step = pw / series.length
  const bw = Math.max(3, step * 0.62)
  let cum = 0
  const cums = vals.map(v => (cum += v))
  const maxCum = Math.max(0.01, cum)

  vals.forEach((v, i) => {
    const x = padL + i * step + (step - bw) / 2
    const bh = (v / maxBar) * ph
    const y = padT + ph - bh
    const g = ctx.createLinearGradient(0, y, 0, padT + ph)
    g.addColorStop(0, 'rgba(255,122,51,0.9)')
    g.addColorStop(1, 'rgba(255,107,43,0.16)')
    ctx.fillStyle = g
    ctx.fillRect(x, y, bw, Math.max(1, bh))
  })

  ctx.beginPath()
  cums.forEach((cv, i) => {
    const x = padL + (i + 0.5) * step
    const y = padT + ph - (cv / maxCum) * ph * 0.92
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  })
  ctx.strokeStyle = '#f2e7dc'
  ctx.lineWidth = 1.5
  ctx.stroke()
}

// ---------------------------------------------------------------------------
// 3D Fiber Work Funnel Component
// ---------------------------------------------------------------------------
function Funnel3D({ pendingApproval, onDecision, lastDone, currency, fx, onSpinText }) {
  const canvasRef = useRef(null)
  const pendingRef = useRef(Boolean(pendingApproval))
  pendingRef.current = Boolean(pendingApproval)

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
    const parts = Array.from({ length: 120 }, () => ({
      y: Math.random() * 2 - 1,
      sp: 0.0045 + Math.random() * 0.008,
      a: Math.random() * Math.PI * 2,
      tw: (Math.random() > 0.5 ? 1 : -1) * 1.6,
      sz: 0.9 + Math.random() * 1.6,
    }))

    const onDown = (e) => { dragging = true; lx = e.clientX; ly = e.clientY }
    const onMove = (e) => {
      if (!dragging) return
      spin += (e.clientX - lx) * 0.008
      tilt = Math.max(-0.55, Math.min(0.65, tilt + (e.clientY - ly) * 0.005))
      lx = e.clientX; ly = e.clientY
    }
    const onUp = () => { dragging = false }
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
    const tick = () => {
      const prep = prepCanvas(canvas)
      if (prep) {
        const { w, h } = prep
        if (!dragging) spin += 0.0042
        const cx = w * 0.44, cy = h * 0.51, sc = Math.min(w * 0.42, h * 0.48)

        const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, sc * 0.54)
        halo.addColorStop(0, pendingRef.current ? 'rgba(255,190,140,0.42)' : 'rgba(255,220,175,0.34)')
        halo.addColorStop(0.35, pendingRef.current ? 'rgba(244,63,94,0.18)' : 'rgba(255,115,45,0.15)')
        halo.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = halo
        ctx.fillRect(0, 0, w, h)

        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        ctx.lineWidth = 0.72
        for (const s of strands) {
          const tA = s.a - s.twist * 0.5, bA = s.a + s.twist * 0.5
          const p1 = proj(Math.cos(tA) * rimR * s.rs, -0.95, Math.sin(tA) * rimR * s.rs, cx, cy, sc)
          const p2 = proj(Math.cos(bA) * rimR * s.rs, 0.95, Math.sin(bA) * rimR * s.rs, cx, cy, sc)
          const a = Math.max(0.05, Math.min(0.4, s.br * (1.15 - (p1.depth + p2.depth) * 0.2)))
          const g = ctx.createLinearGradient(p1.sx, p1.sy, p2.sx, p2.sy)
          g.addColorStop(0, `rgba(255,175,115,${(a * 0.45).toFixed(3)})`)
          g.addColorStop(0.5, `rgba(255,232,204,${Math.min(0.65, a * 1.6).toFixed(3)})`)
          g.addColorStop(1, `rgba(255,175,115,${(a * 0.45).toFixed(3)})`)
          ctx.beginPath()
          ctx.moveTo(p1.sx, p1.sy)
          ctx.lineTo(p2.sx, p2.sy)
          ctx.strokeStyle = g
          ctx.stroke()
        }
        for (const pt of parts) {
          pt.y += pt.sp
          if (pt.y > 1.04) { pt.y = -1.02; pt.a = Math.random() * Math.PI * 2 }
          const r = hRad(pt.y) * 0.95
          const th = pt.a + pt.tw * pt.y * 0.5
          const q = proj(Math.cos(th) * r, pt.y * 0.95, Math.sin(th) * r, cx, cy, sc)
          const nw = 1 - Math.min(1, Math.abs(pt.y))
          ctx.beginPath()
          ctx.arc(q.sx, q.sy, pt.sz * q.p, 0, Math.PI * 2)
          ctx.fillStyle = `rgba(255,215,165,${(0.25 + nw * 0.72).toFixed(2)})`
          ctx.fill()
        }
        const core = proj(0, 0, 0, cx, cy, sc)
        const cr = (16 + Math.sin(spin * 6) * 2.5) * core.p
        const cg = ctx.createRadialGradient(core.sx, core.sy, 1, core.sx, core.sy, cr * 2.5)
        cg.addColorStop(0, 'rgba(255,255,245,0.98)')
        cg.addColorStop(0.3, 'rgba(255,205,140,0.72)')
        cg.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.beginPath()
        ctx.arc(core.sx, core.sy, cr * 2.5, 0, Math.PI * 2)
        ctx.fillStyle = cg
        ctx.fill()
        ctx.restore()

        frameIdx += 1
        if (frameIdx % 6 === 0 && onSpinText) {
          const deg = (((spin * 180) / Math.PI) % 360 + 360) % 360
          onSpinText(`2,200 FIBERS · SPIN ${deg.toFixed(1)}°`)
        }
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
  }, [onSpinText])

  return jsxs('div', {
    className: 'am-cwrap',
    style: { minHeight: 320, cursor: 'grab' },
    children: [
      jsx('canvas', { ref: canvasRef }),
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
      lastDone ? jsxs('div', {
        style: {
          position: 'absolute', right: 12, bottom: 10, background: 'rgba(15,12,11,0.9)',
          border: '1px solid var(--border-hi)', borderRadius: 3, padding: '6px 9px', maxWidth: 240, pointerEvents: 'none'
        },
        children: [
          jsx('div', { className: 'am-mono am-orange', style: { fontWeight: 700 }, children: `${lastDone.workspace} · ${lastDone.canonicalModel || lastDone.model}` }),
          jsx('div', { className: 'am-mono', children: `${fmtMoney(lastDone.costUsd, currency, fx)} · ${fmtNum(lastDone.tokens)} tok` })
        ]
      }) : null
    ]
  })
}

// ---------------------------------------------------------------------------
// Main Native Hermes Desktop Page
// ---------------------------------------------------------------------------
function AgentMonitorPage({ ctx }) {
  const [view, setView] = useState('hud') // hud | cost
  const [costTab, setCostTab] = useState('projects') // projects | kanban | sessions | pricing
  const [currency, setCurrency] = useState(() => localStorage.getItem('am_desktop_currency') || 'USD')
  const [fx, setFx] = useState(7.25)

  const [filters, setFilters] = useState({ range: '7d', workspace: '', provider: '', model: '', agent: '', q: '' })
  const [searchDraft, setSearchDraft] = useState('')
  const [facets, setFacets] = useState(null)
  const [snap, setSnap] = useState(null)
  const [offlineMsg, setOfflineMsg] = useState('')
  const [syncText, setSyncText] = useState('↻ 同步 Hermes')
  const [spinText, setSpinText] = useState('2,200 FIBERS · SPIN 0.0°')
  const [clock, setClock] = useState('00:00:00.000')

  const [costSummary, setCostSummary] = useState(null)
  const [costProjects, setCostProjects] = useState(null)
  const [costKanban, setCostKanban] = useState(null)
  const [costSessions, setCostSessions] = useState(null)
  const [pricingCfg, setPricingCfg] = useState(null)
  const [pricingSaveMsg, setPricingSaveMsg] = useState('保存并全量重算历史成本')
  const [expandedChains, setExpandedChains] = useState(() => new Set())
  const [sessionModal, setSessionModal] = useState(null)

  const workerCanvasRef = useRef(null)
  const tpCanvasRef = useRef(null)
  const heatCanvasRef = useRef(null)
  const costTrendRef = useRef(null)

  // Inject scoped stylesheet
  useEffect(() => {
    let el = document.getElementById(STYLE_ID)
    if (!el) {
      el = document.createElement('style')
      el.id = STYLE_ID
      el.textContent = SCOPED_CSS
      document.head.appendChild(el)
    }
    return () => {
      const existing = document.getElementById(STYLE_ID)
      if (existing) existing.remove()
    }
  }, [])

  // Live clock
  useEffect(() => {
    const id = setInterval(() => {
      const d = new Date()
      setClock(
        `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}.${String(d.getMilliseconds()).padStart(3, '0')}`
      )
    }, 80)
    return () => clearInterval(id)
  }, [])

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

  // Redraw HUD charts whenever snap changes
  useEffect(() => {
    if (view !== 'hud' || !snap) return
    const raf = requestAnimationFrame(() => {
      drawWorkerSpark(workerCanvasRef.current, snap.series)
      drawThroughput(tpCanvasRef.current, snap.series)
      drawHeatmap(heatCanvasRef.current, snap.heatmap)
    })
    return () => cancelAnimationFrame(raf)
  }, [view, snap])

  // Redraw Cost Trend chart
  useEffect(() => {
    if (view !== 'cost' || !costSummary) return
    const raf = requestAnimationFrame(() => {
      drawCostTrend(costTrendRef.current, costSummary.series, currency === 'CNY' ? fx : 1, currency === 'CNY' ? '¥' : '$')
    })
    return () => cancelAnimationFrame(raf)
  }, [view, costSummary, currency, fx])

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
  const lastDone = (snap?.tasks || []).find(t => t.status === 'DONE' || t.status === 'SENT') || null

  return jsxs('div', {
    className: 'am-root',
    children: [
      // TOP HEADER BAR
      jsxs('div', {
        className: 'am-bar',
        children: [
          jsxs('div', {
            className: 'am-brand',
            children: [
              jsx('div', { className: 'am-badge', children: 'OW' }),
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
                      jsx('span', { style: { color: '#5a5049', margin: '0 5px' }, children: '//' }),
                      '监控看板'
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
                onClick: () => setView('cost'),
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
                  jsx('div', { style: { fontSize: 13, fontWeight: 700 }, children: clock }),
                  jsxs('div', {
                    style: { display: 'flex', gap: 5, marginTop: 2, justifyContent: 'flex-end' },
                    children: [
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
                  jsx('option', { value: '', children: '工作区: 全部' }),
                  ...(facets?.workspaces || []).map(w =>
                    jsx('option', { value: w.value, children: `${w.value} (${fmtMoney(w.costUsd || 0, currency, fx)})` }, w.value)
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

      // OFFLINE NOTICE IF 8787 STOPPED
      offlineMsg ? jsxs('div', {
        className: 'am-bar',
        style: { borderColor: 'rgba(244,63,94,0.6)', background: 'rgba(244,63,94,0.08)' },
        children: [
          jsx('span', { className: 'am-mono am-red', children: `监控后端未连接 (${offlineMsg}) · 请运行 systemctl --user start agent-telemetry-monitor.service` }),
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
              jsx('div', { className: 'am-cwrap', children: jsx('canvas', { ref: workerCanvasRef }) })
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
                  jsx('div', { className: 'am-cwrap', children: jsx('canvas', { ref: tpCanvasRef }) }),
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
                  jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), 'WORK FUNNEL · 工作漏斗'] }),
                  jsx('span', { className: 'am-mono', children: `→ IN ${k.inboundItems.toLocaleString()} · OUT ${k.outboundDeliverables.toLocaleString()}` })
                ]
              }),
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'space-between', marginBottom: 2 },
                className: 'am-mono',
                children: [
                  jsx('span', { children: 'IN notes · kanban · feishu · weixin · code' }),
                  jsx('span', { children: spinText })
                ]
              }),
              jsx(Funnel3D, {
                pendingApproval,
                onDecision: handleApproval,
                lastDone,
                currency,
                fx,
                onSpinText: setSpinText,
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
                            style: { height: 7, background: '#1a1512', borderRadius: 2, overflow: 'hidden' },
                            children: jsx('div', { style: { height: '100%', width: `${Math.max(p.pct, p.tokens > 0 ? 4 : 0)}%`, background: PROVIDER_COLORS[p.name] || '#ff7a33' } })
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
              jsx('div', { className: 'am-cwrap', children: jsx('canvas', { ref: heatCanvasRef }) }),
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
                  jsx('div', { className: 'am-cwrap', children: jsx('canvas', { ref: costTrendRef }) })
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
                            jsx('div', { style: { height: 7, background: '#1a1512', borderRadius: 2, overflow: 'hidden' }, children: jsx('div', { style: { height: '100%', width: `${Math.max(2, Math.round((m.costUsd / maxC) * 100))}%`, background: 'linear-gradient(90deg,#ea580c,#ff8c42)' } }) }),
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
                  jsx('span', { className: 'am-mono', children: '点击「对话 ↗」可直接跳转 Hermes Desktop 原对话' })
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
                          jsx('th', { children: '工作区 / 项目' }),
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
                      children: (costProjects?.projects || []).map(p =>
                        jsxs('tr', {
                          className: 'am-click',
                          onClick: () => setFilters(prev => ({ ...prev, workspace: p.workspace })),
                          children: [
                            jsxs('td', { children: [jsx('strong', { children: p.workspace }), jsx('span', { className: 'am-mono', children: ` (${p.sessions} sess)` })] }),
                            jsx('td', { className: 'am-num am-orange', children: jsx('strong', { children: fmtMoney(p.costUsd, currency, fx) }) }),
                            jsx('td', { className: 'am-num', children: `${p.sharePct}%` }),
                            jsx('td', { className: 'am-num am-green', children: fmtMoney(p.cacheSavingsUsd, currency, fx) }),
                            jsx('td', { className: 'am-num', children: `${fmtMoney(p.kanbanCostUsd, currency, fx)} (${p.kanbanChains})` }),
                            jsx('td', { className: 'am-num', children: fmtMoney(p.directCostUsd, currency, fx) }),
                            jsx('td', { className: 'am-num', children: `${fmtNum(p.apiCalls)} / ${fmtNum(p.tokens)}` }),
                            jsx('td', { children: jsx('span', { className: 'am-chip', children: p.topModel }) })
                          ]
                        }, p.workspace)
                      )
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
                            style: { background: '#0a0807', padding: '8px 14px 12px' },
                            children: jsxs('div', {
                              style: { display: 'flex', flexDirection: 'column', gap: 5, borderLeft: '2px solid var(--border-hi)', paddingLeft: 10 },
                              children: [
                                ...(c.children || []).map(ch =>
                                  jsxs('div', {
                                    style: { display: 'flex', justifyContent: 'space-between', gap: 8, padding: '4px 7px', background: '#120f0d', border: '1px solid var(--border)', borderRadius: 3, fontSize: 10 },
                                    children: [
                                      jsxs('div', { children: [jsx('span', { className: 'am-chip', children: ch.taskId }), ' ', jsx('strong', { children: ch.title }), jsx('span', { className: 'am-mono', children: ` (${ch.status})` })] }),
                                      jsx('div', { className: 'am-orange', children: `${fmtMoney(ch.costUsd, currency, fx)} · ${fmtNum(ch.tokens)} tok` })
                                    ]
                                  }, ch.taskId)
                                ),
                                ...(c.sessions || []).map(s =>
                                  jsxs('div', {
                                    style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '4px 7px', background: '#0f0c0b', border: '1px solid var(--border)', borderRadius: 3, fontSize: 10 },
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
      }) : null,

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
                                    style: { display: 'flex', flexDirection: 'column', gap: 2, padding: '4px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' },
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
                                    style: { display: 'flex', justifyContent: 'space-between', gap: 6, padding: '3px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' },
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
      }) : null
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
