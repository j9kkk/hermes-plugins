
const ROUTE = '/agent-monitor'
/* @build-const:PLUGIN_VERSION */ const PLUGIN_VERSION = '0.0.0-dev'
/* @build-const:UI_BUILD */ const UI_BUILD = 'dev'
const EXPECTED_API_VERSION = 2
const POLL_LIVE_MS = 5000
const PULSE_FALLBACK_MS = 12000
const BADGE_FALLBACK_MS = 30000
const SEARCH_DEBOUNCE_MS = 220
const DESKTOP_STALE_DEBOUNCE_MS = 2500
const DISMISSED_SYNC_STORAGE_KEY = 'am_dismissed_sync_pair'
const STYLE_ID = 'agent-monitor-hud-style'
const THEME_STORAGE_KEY = 'am_desktop_theme'
const CURRENCY_STORAGE_KEY = 'am_desktop_currency'
const DEFAULT_USD_TO_CNY = 7
const DEFAULT_VIEW = 'hud'
const DEFAULT_RANGE = '24h'
/* @web-flag:IS_WEB_DASHBOARD */ const IS_WEB_DASHBOARD = false

function readSavedCurrency() {
  try {
    return localStorage.getItem(CURRENCY_STORAGE_KEY) === 'CNY' ? 'CNY' : 'USD'
  } catch {
    return 'USD'
  }
}

// Shared reactive atoms synchronized across Statusbar Chip, Kanban Badges, Session Tags, and Full HUD.
const $pulse = atom(null)
const $pulseError = atom(null)
const $kanbanBadges = atom({ tasks: {}, usdToCny: DEFAULT_USD_TO_CNY })
const $sessionBadges = atom({ sessions: {}, usdToCny: DEFAULT_USD_TO_CNY })
const $currency = atom(readSavedCurrency())
const $requestedView = atom(null)
const $liveEventTick = atom(0)
const $facetsEventTick = atom(0)
const $settingsChangedTick = atom(0)
const $livePushConnected = atom(false)
const $backendMeta = atom(null)
const $backendHotReloaded = atom(null)
const $chartTip = atom(null)
const $pinnedChartTip = atom(null)
const $funnelSpin = atom({ dragging: false, deg: 0 })

let _lastFacetsTickAt = 0
function bumpFacetsEventTick(force = false) {
  const now = Date.now()
  if (!force && (now - _lastFacetsTickAt) < 15000) return
  _lastFacetsTickAt = now
  $facetsEventTick.set($facetsEventTick.get() + 1)
}

function bumpSettingsChangedTick() {
  $settingsChangedTick.set($settingsChangedTick.get() + 1)
}

function setSharedChartTip(next) {
  $chartTip.set(next || null)
  const prevPin = $pinnedChartTip.get()
  if (next && next.pinned) {
    const nextPin = { chartId: next.chartId, idx: next.idx ?? null, cell: next.cell || null }
    if (
      !prevPin ||
      prevPin.chartId !== nextPin.chartId ||
      prevPin.idx !== nextPin.idx ||
      prevPin.cell?.rIdx !== nextPin.cell?.rIdx ||
      prevPin.cell?.cIdx !== nextPin.cell?.cIdx
    ) {
      $pinnedChartTip.set(nextPin)
    }
  } else if (prevPin !== null) {
    $pinnedChartTip.set(null)
  }
}

function onKeyActivate(fn) {
  return (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (typeof fn === 'function') fn(e)
    }
  }
}

function setSharedCurrency(next) {
  const val = next === 'CNY' ? 'CNY' : 'USD'
  $currency.set(val)
  try { localStorage.setItem(CURRENCY_STORAGE_KEY, val) } catch {}
}

function toggleSharedCurrency() {
  setSharedCurrency($currency.get() === 'USD' ? 'CNY' : 'USD')
}

// ---------------------------------------------------------------------------
// Unified Formatting, Sanitization & API Contract Helpers
// ---------------------------------------------------------------------------
function formatCount(n, opts) {
  const v = Number(n || 0)
  const safe = Number.isFinite(v) ? v : 0
  const sign = safe < 0 ? '-' : ''
  const abs = Math.abs(safe)
  const compact = Boolean(opts && opts.compact)
  let str
  if (abs >= 1e9) str = `${sign}${(abs / 1e9).toFixed(2)}B`
  else if (abs >= 1e6) str = `${sign}${(abs / 1e6).toFixed(compact ? 1 : 2)}M`
  else if (abs >= 1e4) str = `${sign}${(abs / 1e3).toFixed(compact ? 0 : 1)}K`
  else if (abs >= 1e3) str = `${sign}${(abs / 1e3).toFixed(1)}K`
  else str = `${sign}${Math.round(abs)}`
  const unit = opts && opts.unit ? String(opts.unit) : ''
  return unit ? `${str} ${unit}` : str
}

function formatMoney(usd, currency, fx = DEFAULT_USD_TO_CNY, variant = 'standard') {
  const raw = Number(usd || 0)
  const safe = Number.isFinite(raw) ? raw : 0
  const rate = Number(fx) > 0 ? Number(fx) : DEFAULT_USD_TO_CNY
  const val = currency === 'CNY' ? safe * rate : safe
  const sym = currency === 'CNY' ? '¥' : '$'
  const sign = val < 0 ? '-' : ''
  const abs = Math.abs(val)

  if (variant === 'exact') {
    if (abs === 0) return `${sym}0.00`
    if (abs < 0.01) return `${sign}${sym}${abs.toFixed(4)}`
    if (abs >= 1000) return `${sign}${sym}${abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    return `${sign}${sym}${abs.toFixed(2)}`
  }

  if (variant === 'compact') {
    if (abs === 0) return `${sym}0`
    if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(1)}M`
    if (abs >= 1e4) return `${sign}${sym}${(abs / 1e3).toFixed(0)}K`
    if (abs >= 1e3) return `${sign}${sym}${(abs / 1e3).toFixed(1)}K`
    if (abs >= 10) return `${sign}${sym}${abs.toFixed(1)}`
    if (abs >= 0.01) return `${sign}${sym}${abs.toFixed(2)}`
    return `${sign}${sym}${abs.toFixed(3)}`
  }

  // standard: consistent precision ladder across KPIs, lists, and tables
  if (abs === 0) return `${sym}0.00`
  if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(2)}M`
  if (abs >= 1e4) return `${sign}${sym}${(abs / 1e3).toFixed(2)}K`
  if (abs >= 1000) return `${sign}${sym}${abs.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`
  if (abs >= 100) return `${sign}${sym}${abs.toFixed(1)}`
  if (abs >= 0.01) return `${sign}${sym}${abs.toFixed(2)}`
  return `${sign}${sym}${abs.toFixed(4)}`
}

function formatLatency(ms) {
  const v = Number(ms || 0)
  if (!Number.isFinite(v) || v <= 0) return '—'
  if (v >= 1000) return `${(v / 1000).toFixed(1)}s`
  return `${Math.round(v)}ms`
}

function formatDurationMs(ms) {
  const v = Number(ms || 0)
  if (!Number.isFinite(v) || v <= 0) return '—'
  if (v < 1000) return `${Math.round(v)}ms`
  const totalSec = v / 1000
  if (totalSec < 60) return `${totalSec.toFixed(1)}s`
  const mins = Math.floor(totalSec / 60)
  const remSec = Math.round(totalSec % 60)
  if (mins < 60) return remSec > 0 ? `${mins}m ${remSec}s` : `${mins}m`
  const hrs = Math.floor(mins / 60)
  const remMin = mins % 60
  if (hrs < 24) return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`
  const days = Math.floor(hrs / 24)
  const remHr = hrs % 24
  return remHr > 0 ? `${days}d ${remHr}h` : `${days}d`
}

function extractProfileParam(agentOrProfile) {
  const raw = String(agentOrProfile || '').trim()
  if (!raw) return ''
  if (raw.toLowerCase().startsWith('hermes:')) {
    return raw.slice(7).trim()
  }
  return raw
}

function computeWorkflowFocusKey(wfOrFocus) {
  if (!wfOrFocus || typeof wfOrFocus !== 'object') return ''
  const sk = String(wfOrFocus.sourceKey || '').trim()
  const bd = String(wfOrFocus.board || '').trim()
  const tid = String(wfOrFocus.taskId || wfOrFocus.rootTaskId || '').trim()
  if (!tid) return ''
  return `${sk}::${bd}::${tid}`
}

const BREAKDOWN_SEGMENT_DEFS = [
  { key: 'initialNormalUsd', labelKey: 'segInitial', color: 'var(--am-chart-1)' },
  { key: 'reworkNormalUsd', labelKey: 'segRework', color: 'var(--am-amber)' },
  { key: 'failureUsd', labelKey: 'segFailure', color: 'var(--am-red)' },
  { key: 'blockedUsd', labelKey: 'segBlocked', color: 'var(--am-chart-3)' },
  { key: 'otherUsd', labelKey: 'segOther', color: 'var(--am-text-dim)' },
]

function buildBreakdownSegments(breakdown, lang) {
  const bd = breakdown && typeof breakdown === 'object' ? breakdown : {}
  let totalUsd = 0
  const raw = BREAKDOWN_SEGMENT_DEFS.map(def => {
    const amount = Math.max(0, Number(bd[def.key] || 0))
    const safe = Number.isFinite(amount) ? amount : 0
    totalUsd += safe
    return {
      key: def.key,
      label: tr(def.labelKey, lang),
      color: def.color,
      amountUsd: safe,
      pct: 0,
    }
  })
  if (totalUsd > 0) {
    // Exact integer tenths (0..1000) Hamilton largest-remainder allocation -> guarantees 100.0% sum
    const parts = raw.map((seg, idx) => {
      if (seg.amountUsd <= 0) return { idx, tenths: 0, rem: -1 }
      const exact = (seg.amountUsd / totalUsd) * 1000
      const fl = Math.floor(exact)
      return { idx, tenths: fl, rem: exact - fl }
    })
    let remaining = 1000 - parts.reduce((acc, p) => acc + p.tenths, 0)
    const ranked = parts
      .filter(p => p.rem >= 0)
      .sort((a, b) => (b.rem - a.rem) || (a.idx - b.idx))
    for (let i = 0; i < ranked.length && remaining > 0; i++) {
      ranked[i].tenths += 1
      remaining -= 1
    }
    for (const p of parts) {
      raw[p.idx].pct = p.tenths / 10
    }
  }
  return { totalUsd, segments: raw }
}

function getDefaultCollapsedTaskIds(tasks, threshold = 25) {
  const list = Array.isArray(tasks) ? tasks : []
  if (list.length <= threshold) return new Set()
  const collapsed = new Set()
  for (let i = 0; i < list.length - 1; i++) {
    const cur = list[i]
    const next = list[i + 1]
    if (!cur || cur.sharedRef) continue
    if (Number(cur.depth || 0) >= 1 && Number(next?.depth || 0) > Number(cur.depth || 0)) {
      collapsed.add(cur.taskId)
    }
  }
  return collapsed
}

function buildWorkflowTreeDisplayRows(tasks, collapsedSet) {
  const list = Array.isArray(tasks) ? tasks : []
  const cSet = collapsedSet instanceof Set ? collapsedSet : new Set()
  const rows = []
  let hiddenUntilDepth = null
  for (let i = 0; i < list.length; i++) {
    const node = list[i]
    if (!node) continue
    const depth = Number(node.depth || 0)
    if (hiddenUntilDepth !== null) {
      if (depth > hiddenUntilDepth) {
        continue
      }
      hiddenUntilDepth = null
    }
    const nextDepth = i + 1 < list.length ? Number(list[i + 1]?.depth || 0) : -1
    const hasChildren = !node.sharedRef && nextDepth > depth
    const isCollapsed = hasChildren && cSet.has(node.taskId)
    rows.push({
      ...node,
      depth,
      hasChildren,
      isCollapsed,
    })
    if (isCollapsed) {
      hiddenUntilDepth = depth
    }
  }
  return rows
}

function fmtTime(ts, withDate) {
  if (!ts) return '-'
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return '-'
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  if (!withDate) return `${hh}:${mm}`
  const mo = String(d.getMonth() + 1).padStart(2, '0')
  const da = String(d.getDate()).padStart(2, '0')
  return `${mo}-${da} ${hh}:${mm}`
}

function sanitizeDisplayTitle(raw, fallback) {
  const fb = fallback !== undefined ? fallback : tr('untitledSession', $lang.get())
  let s = String(raw || '').trim()
  if (!s) return fb
  // Strip noisy internal orchestration / attachment wrappers if present
  s = s.replace(/^\[ASYNC DELEGATION[^\]]*\]\s*/i, '')
  s = s.replace(/^\[DELEGATION[^\]]*\]\s*/i, '')
  s = s.replace(/(?:^|\s)@file:[^\s]+/gi, ' ')
  s = s.replace(/\(\s*~home\s*\)/gi, '')
  s = s.replace(/\s+/g, ' ').trim()
  return s || fb
}

function formatWorkspaceLabel(ws, lang) {
  const s = String(ws || '').trim()
  if (!s || s === '~home' || s === '~tmp' || s.startsWith('~profile:')) {
    return tr('unmappedGeneral', lang)
  }
  return s
}

function isApprovalConflict(obj) {
  if (!obj) return false
  if (obj.alreadyResolved === true) return true
  if (Number(obj.status || obj.statusCode) === 409) return true
  const raw = String(obj?.message || obj?.error || obj || '')
  return /\b409\b|already\s*resolved|conflict/i.test(raw)
}

const _EMPTY_PROFILE_ATOM = atom('')

function getActiveDesktopProfile() {
  try {
    const pAtom = typeof host !== 'undefined' && host && host.state ? host.state.profile : null
    const raw = pAtom && typeof pAtom.get === 'function' ? pAtom.get() : ''
    return String(raw || '').trim()
  } catch {
    return ''
  }
}

function buildProfileEnableCommand(profile) {
  const p = String(profile || '').trim()
  if (!p || p === 'default' || !/^[a-zA-Z0-9._-]+$/.test(p)) return ''
  return `hermes --profile ${p} plugins install agent-monitor && hermes --profile ${p} plugins enable agent-monitor`
}

function classifyApiError(err, endpoint, profile) {
  const raw = String(err?.message || err || 'Unknown error')
  const ep = String(endpoint || '').split('?')[0] || '/api'
  const status = Number(err?.status || err?.statusCode || 0)
  const activeProfile = profile !== undefined ? String(profile || '').trim() : getActiveDesktopProfile()
  let code = 'error'
  if (status === 403 || /\b403\b|Forbidden/i.test(raw)) code = '403'
  else if (status === 404 || /\b404\b|Not Found/i.test(raw)) code = '404'
  else if (status === 409 || /\b409\b|Conflict/i.test(raw)) code = 'conflict'
  else if (status === 413 || /\b413\b|Payload Too Large|Request Entity Too Large/i.test(raw)) code = 'payload_too_large'
  else if (status === 415 || /\b415\b|Unsupported Media Type/i.test(raw)) code = 'unsupported_media_type'
  return {
    code,
    endpoint: ep,
    raw,
    profile: activeProfile,
  }
}

function copyTextToClipboard(text, ctx) {
  const s = String(text || '')
  if (!s) return Promise.resolve(false)
  try {
    if (ctx && ctx.os && typeof ctx.os.writeClipboard === 'function') {
      const r = ctx.os.writeClipboard(s)
      return Promise.resolve(r).then(v => v !== false).catch(() => false)
    }
  } catch {}
  try {
    if (typeof navigator !== 'undefined' && navigator?.clipboard?.writeText) {
      return navigator.clipboard.writeText(s).then(() => true).catch(() => false)
    }
  } catch {}
  return Promise.resolve(false)
}

function formatApiErrorText(errObj, lang) {
  if (!errObj) return ''
  if (errObj.code === '404') {
    if (errObj.profile && errObj.profile !== 'default') {
      return tr('err404Profile', lang, { profile: errObj.profile })
    }
    return tr('err404', lang)
  }
  if (errObj.code === 'conflict') {
    return `${tr('err409', lang, { endpoint: errObj.endpoint })} (${errObj.raw})`
  }
  if (errObj.code === 'payload_too_large') {
    return `${tr('err413', lang, { endpoint: errObj.endpoint })} (${errObj.raw})`
  }
  if (errObj.code === 'unsupported_media_type') {
    return `${tr('err415', lang, { endpoint: errObj.endpoint })} (${errObj.raw})`
  }
  return `${tr('errGeneric', lang, { endpoint: errObj.endpoint })} (${errObj.raw})`
}

function parseSemver(raw) {
  const s = String(raw || '').trim()
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(s)
  if (!m) return null
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    pre: m[4] || '',
  }
}

function compareSemver(a, b) {
  const pa = parseSemver(a)
  const pb = parseSemver(b)
  if (!pa || !pb) return null
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1
  if (pa.pre === pb.pre) return 0
  if (!pa.pre) return 1
  if (!pb.pre) return -1
  return pa.pre > pb.pre ? 1 : -1
}

function recordBackendMeta(payload) {
  if (!payload || typeof payload !== 'object' || payload.ok === false || payload.offline) {
    return $backendMeta.get()
  }
  const hasMeta = (
    payload.apiVersion !== undefined ||
    payload.pluginVersion !== undefined ||
    payload.backendBuild !== undefined ||
    payload.serverUiBuild !== undefined ||
    payload.serverDesktopUiBuild !== undefined ||
    payload.serverWebUiBuild !== undefined ||
    payload.loadedAt !== undefined
  )
  const isValidDataPayload = Boolean(
    payload.ok === true ||
    payload.kpis ||
    payload.config ||
    payload.today
  )
  if (!hasMeta && !isValidDataPayload) return $backendMeta.get()

  const prev = $backendMeta.get()
  const next = {
    pluginVersion: String(payload.pluginVersion || '').trim(),
    apiVersion: Number(payload.apiVersion || 0),
    backendBuild: String(payload.backendBuild || '').trim(),
    serverUiBuild: String(payload.serverUiBuild || '').trim(),
    serverDesktopUiBuild: String(payload.serverDesktopUiBuild || '').trim(),
    serverWebUiBuild: String(payload.serverWebUiBuild || '').trim(),
    loadedAt: Number(payload.loadedAt || 0),
  }

  if (prev) {
    const buildChanged = Boolean(prev.backendBuild && next.backendBuild && prev.backendBuild !== next.backendBuild)
    const loadedChanged = Boolean(prev.loadedAt && next.loadedAt && prev.loadedAt !== next.loadedAt)
    if (buildChanged || loadedChanged) {
      $backendHotReloaded.set({
        prevBuild: prev.backendBuild,
        nextBuild: next.backendBuild,
        prevLoadedAt: prev.loadedAt,
        nextLoadedAt: next.loadedAt,
        at: Date.now(),
      })
    }
    if (
      prev.pluginVersion === next.pluginVersion &&
      prev.apiVersion === next.apiVersion &&
      prev.backendBuild === next.backendBuild &&
      prev.serverUiBuild === next.serverUiBuild &&
      prev.serverDesktopUiBuild === next.serverDesktopUiBuild &&
      prev.serverWebUiBuild === next.serverWebUiBuild &&
      prev.loadedAt === next.loadedAt
    ) {
      return prev
    }
  }
  $backendMeta.set(next)
  return next
}

function evaluateVersionSyncState(meta, opts) {
  const isWeb = opts && opts.isWebDashboard !== undefined ? Boolean(opts.isWebDashboard) : IS_WEB_DASHBOARD
  const uiVersion = String((opts && opts.uiVersion) || PLUGIN_VERSION)
  const uiBuild = String((opts && opts.uiBuild) || UI_BUILD)
  const expectedApiVersion = Number((opts && opts.expectedApiVersion) || EXPECTED_API_VERSION)

  if (!meta || typeof meta !== 'object') {
    return { state: 'unknown', severity: 'none', uiVersion, uiBuild, serverVersion: '', backendBuild: '', serverUiBuild: '', pairKey: '' }
  }

  const serverVersion = String(meta.pluginVersion || '').trim()
  const actualApiVersion = Number(meta.apiVersion || 0)
  const backendBuild = String(meta.backendBuild || '').trim()
  const serverUiBuild = String(
    isWeb
      ? (meta.serverWebUiBuild || meta.serverUiBuild || '')
      : (meta.serverDesktopUiBuild || meta.serverUiBuild || '')
  ).trim()
  const cmp = serverVersion ? compareSemver(uiVersion, serverVersion) : null
  const pairKey = `${uiVersion}:${uiBuild}->${serverVersion || 'legacy'}:${serverUiBuild || backendBuild || actualApiVersion}`

  // State 4: Backend behind UI (older API contract or older semver)
  if ((actualApiVersion > 0 && actualApiVersion < expectedApiVersion) || (actualApiVersion === 0 && !serverVersion) || (cmp !== null && cmp > 0)) {
    return {
      state: 'backend-behind',
      severity: 'warn',
      uiVersion,
      uiBuild,
      serverVersion: serverVersion || 'legacy',
      backendBuild,
      serverUiBuild,
      actualApiVersion: actualApiVersion || 1,
      expectedApiVersion,
      pairKey,
    }
  }

  const uiBehindServer = (cmp !== null && cmp < 0) || Boolean(serverUiBuild && uiBuild && serverUiBuild !== uiBuild)
  if (uiBehindServer) {
    // State 2: Web Dashboard browser bundle stale
    if (isWeb) {
      return {
        state: 'web-stale',
        severity: 'info',
        uiVersion,
        uiBuild,
        serverVersion: serverVersion || uiVersion,
        backendBuild,
        serverUiBuild,
        actualApiVersion,
        expectedApiVersion,
        pairKey,
      }
    }
    // State 3: Native Desktop plugin.js copy stale
    return {
      state: 'desktop-stale',
      severity: 'info',
      isDevBuildDiff: cmp === 0 && Boolean(serverUiBuild && uiBuild && serverUiBuild !== uiBuild),
      uiVersion,
      uiBuild,
      serverVersion: serverVersion || uiVersion,
      backendBuild,
      serverUiBuild,
      actualApiVersion,
      expectedApiVersion,
      pairKey,
    }
  }

  // State 1: Synced
  return {
    state: 'synced',
    severity: 'ok',
    uiVersion,
    uiBuild,
    serverVersion: serverVersion || uiVersion,
    backendBuild,
    serverUiBuild,
    actualApiVersion,
    expectedApiVersion,
    pairKey,
  }
}

function formatDualBuildSummary(meta) {
  const uiPart = `UI v${PLUGIN_VERSION} (${UI_BUILD})`
  if (!meta) return `${uiPart} · API —`
  const apiVer = meta.pluginVersion
    ? `v${meta.pluginVersion}`
    : (meta.apiVersion > 0 ? `v${meta.apiVersion}` : 'legacy')
  const targetBuild = IS_WEB_DASHBOARD
    ? (meta.serverWebUiBuild || meta.serverUiBuild)
    : (meta.serverDesktopUiBuild || meta.serverUiBuild)
  const apiBuild = meta.backendBuild || targetBuild || 'legacy'
  return `${uiPart} · API ${apiVer} (${apiBuild})`
}

function profileFromAgent(agent) {
  const s = String(agent || '')
  if (s.startsWith('hermes:')) {
    const p = s.slice(7)
    return p === 'default' ? undefined : p
  }
  return undefined
}

/* @web-replace-start:openNativeSession */
function openNativeSession(sessionId, profileOrAgent) {
  if (!sessionId || !host || typeof host.openSession !== 'function') return
  const p = profileOrAgent && String(profileOrAgent).startsWith('hermes:')
    ? profileFromAgent(profileOrAgent)
    : (profileOrAgent && profileOrAgent !== 'default' ? profileOrAgent : undefined)
  try {
    host.openSession(sessionId, p ? { profile: p } : {})
  } catch {
    // ignore if host lacks session
  }
}
/* @web-replace-end:openNativeSession */

// ---------------------------------------------------------------------------
// Theme-Aware Canvas Palette Resolver (resolves var(), color-mix(), oklch())
// ---------------------------------------------------------------------------
let _colorProbeCtx = null
let _colorProbeEl = null

function cleanupColorProbe() {
  try {
    if (_colorProbeEl && _colorProbeEl.parentNode) {
      _colorProbeEl.parentNode.removeChild(_colorProbeEl)
    }
  } catch {
    // ignore probe cleanup failure
  }
  _colorProbeEl = null
  _colorProbeCtx = null
}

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
// Standard Window Controls Overlay (WCO) Safe-Area Detector
// Uses only navigator.windowControlsOverlay — never inspects Desktop shell DOM
// ---------------------------------------------------------------------------
function measureWindowControlsTopInset(rootEl) {
  if (!rootEl || typeof window === 'undefined') return 0
  const wco = typeof navigator !== 'undefined' ? navigator.windowControlsOverlay : null
  if (!wco || !wco.visible || typeof wco.getTitlebarAreaRect !== 'function') return 0
  try {
    const rootRect = rootEl.getBoundingClientRect()
    if (rootRect.width <= 0 || rootRect.height <= 0) return 0
    const trRect = wco.getTitlebarAreaRect()
    const rightGap = window.innerWidth - (trRect.x + trRect.width)
    if (rightGap <= 24 || trRect.height <= 0) return 0
    const controlsBottom = trRect.y + trRect.height
    const controlsLeft = trRect.x + trRect.width
    const overlapsRight = rootRect.right > controlsLeft + 2
    const overlapTop = controlsBottom - rootRect.top
    if (!overlapsRight || overlapTop <= 2) return 0
    return Math.min(72, Math.ceil(overlapTop))
  } catch {
    return 0
  }
}

// ---------------------------------------------------------------------------
// Fixed Containing-Block Geometry & Safe External Link Helpers
// Compensates for host ancestors that establish a position:fixed containing
// block (e.g. transform / contain / backdrop-filter on Desktop route panes).
// ---------------------------------------------------------------------------
function intersectRects(a, b) {
  if (!a || !b) return null
  const left = Math.max(a.left, b.left)
  const top = Math.max(a.top, b.top)
  const right = Math.min(a.right, b.right)
  const bottom = Math.min(a.bottom, b.bottom)
  if (right <= left || bottom <= top) return null
  return { left, top, right, bottom, width: right - left, height: bottom - top }
}

function clampBetween(val, lo, hi) {
  if (hi < lo) return lo
  return Math.max(lo, Math.min(hi, val))
}

function measureFixedFrame(frameEl, rootEl) {
  const vw = (typeof window !== 'undefined' && window.innerWidth) || 1280
  const vh = (typeof window !== 'undefined' && window.innerHeight) || 800
  const viewport = { left: 0, top: 0, right: vw, bottom: vh, width: vw, height: vh }
  if (!frameEl || typeof frameEl.getBoundingClientRect !== 'function') {
    const rootRect = rootEl && typeof rootEl.getBoundingClientRect === 'function' ? rootEl.getBoundingClientRect() : null
    return {
      originX: 0,
      originY: 0,
      scaleX: 1,
      scaleY: 1,
      frameCssW: vw,
      frameCssH: vh,
      frameRect: viewport,
      vpBounds: viewport,
      rootBounds: rootRect ? intersectRects(viewport, rootRect) : null,
    }
  }
  const fRect = frameEl.getBoundingClientRect()
  const cssW = frameEl.offsetWidth > 0 ? frameEl.offsetWidth : (fRect.width > 0 ? fRect.width : vw)
  const cssH = frameEl.offsetHeight > 0 ? frameEl.offsetHeight : (fRect.height > 0 ? fRect.height : vh)
  const scaleX = frameEl.offsetWidth > 0 && fRect.width > 0 ? (fRect.width / frameEl.offsetWidth) : 1
  const scaleY = frameEl.offsetHeight > 0 && fRect.height > 0 ? (fRect.height / frameEl.offsetHeight) : 1
  const frameRect = {
    left: fRect.left,
    top: fRect.top,
    right: fRect.right,
    bottom: fRect.bottom,
    width: fRect.width > 0 ? fRect.width : vw,
    height: fRect.height > 0 ? fRect.height : vh,
  }
  const vpBounds = intersectRects(frameRect, viewport) || viewport
  const rootRect = rootEl && typeof rootEl.getBoundingClientRect === 'function' ? rootEl.getBoundingClientRect() : null
  const rootBounds = rootRect ? intersectRects(vpBounds, rootRect) : null
  return {
    originX: frameRect.left,
    originY: frameRect.top,
    scaleX: Number.isFinite(scaleX) && scaleX > 0 ? scaleX : 1,
    scaleY: Number.isFinite(scaleY) && scaleY > 0 ? scaleY : 1,
    frameCssW: cssW,
    frameCssH: cssH,
    frameRect,
    vpBounds,
    rootBounds,
  }
}

function computeFixedTooltipPos({ clientX, clientY, tipW, tipH, frame, margin = 12, offset = 14 }) {
  const f = frame || {
    originX: 0,
    originY: 0,
    scaleX: 1,
    scaleY: 1,
    vpBounds: { left: 0, top: 0, right: 1280, bottom: 800, width: 1280, height: 800 },
    rootBounds: null,
  }
  const sx = Number.isFinite(f.scaleX) && f.scaleX > 0 ? f.scaleX : 1
  const sy = Number.isFinite(f.scaleY) && f.scaleY > 0 ? f.scaleY : 1
  const w = Math.max(0, Number(tipW || 0))
  const h = Math.max(0, Number(tipH || 0))
  const cx = Number(clientX || 0)
  const cy = Number(clientY || 0)
  const mX = margin * sx
  const mY = margin * sy
  const offX = offset * sx
  const offY = offset * sy

  const vpB = f.vpBounds || { left: 0, top: 0, right: 1280, bottom: 800, width: 1280, height: 800 }
  const rb = f.rootBounds
  const b = (rb && rb.width >= w + mX * 2 && rb.height >= h + mY * 2) ? rb : vpB

  // Prefer right of cursor; flip left when overflowing right bound
  let vx = cx + offX
  if (vx + w > b.right - mX) {
    vx = cx - w - offX
  }
  vx = clampBetween(vx, b.left + mX, b.right - w - mX)

  // If horizontally clear of cursor, stay vertically close to hovered point;
  // only flip above/below cursor when container is too narrow to avoid horizontal overlap.
  const overlapsX = cx >= vx - 4 * sx && cx <= vx + w + 4 * sx
  let vy
  if (!overlapsX) {
    vy = clampBetween(cy - 18 * sy, b.top + mY, b.bottom - h - mY)
  } else {
    vy = cy + offY
    if (vy + h > b.bottom - mY) {
      vy = cy - h - offY
    }
    vy = clampBetween(vy, b.top + mY, b.bottom - h - mY)
  }

  return {
    left: Math.round((vx - f.originX) / sx),
    top: Math.round((vy - f.originY) / sy),
  }
}

function computeFixedBottomRightPos({ anchorRect, frame, popW = 324, margin = 8, gap = 8 }) {
  const f = frame || {
    originX: 0,
    originY: 0,
    scaleX: 1,
    scaleY: 1,
    frameCssW: 1280,
    frameCssH: 800,
    frameRect: { left: 0, top: 0, right: 1280, bottom: 800, width: 1280, height: 800 },
  }
  const sx = Number.isFinite(f.scaleX) && f.scaleX > 0 ? f.scaleX : 1
  const sy = Number.isFinite(f.scaleY) && f.scaleY > 0 ? f.scaleY : 1
  const fr = f.frameRect || { left: f.originX, top: f.originY, right: f.originX + f.frameCssW * sx, bottom: f.originY + f.frameCssH * sy }
  const maxWidth = Math.max(200, Math.round(f.frameCssW - margin * 2))
  const effW = Math.min(popW, maxWidth)
  const rawRight = Math.round((fr.right - Number(anchorRect?.right ?? fr.right)) / sx)
  const right = Math.round(clampBetween(rawRight, margin, Math.max(margin, f.frameCssW - effW - margin)))
  const rawBottom = Math.round((fr.bottom - Number(anchorRect?.top ?? fr.bottom)) / sy + gap)
  const bottom = Math.max(28, rawBottom)
  const maxHeight = Math.max(160, Math.min(520, Math.round(f.frameCssH - bottom - 12)))
  return { right, bottom, maxWidth, maxHeight }
}

function isSafeHttpsUrl(raw) {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  if (!trimmed) return false
  try {
    const u = new URL(trimmed)
    return u.protocol === 'https:' && Boolean(u.hostname)
  } catch {
    return false
  }
}

function hasNativeExternalOpener(ctx) {
  if (typeof ctx?.os?.openExternal === 'function') return true
  if (typeof host !== 'undefined' && typeof host?.openExternal === 'function') return true
  return false
}

function shouldInterceptExternalLink(ctx) {
  return !IS_WEB_DASHBOARD || hasNativeExternalOpener(ctx)
}

async function copyTextFallback(ctx, text) {
  if (typeof ctx?.os?.writeClipboard === 'function') {
    try {
      const res = await ctx.os.writeClipboard(text)
      if (res !== false) return true
    } catch {}
  }
  if (typeof navigator !== 'undefined' && typeof navigator?.clipboard?.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {}
  }
  return false
}

async function openExternalUrl(ctx, rawUrl, onFallbackNotice) {
  if (!isSafeHttpsUrl(rawUrl)) return { ok: false, action: 'invalid' }
  const safeUrl = rawUrl.trim()
  const osOpen = typeof ctx?.os?.openExternal === 'function' ? ctx.os.openExternal.bind(ctx.os) : null
  const hostOpen = (typeof host !== 'undefined' && typeof host?.openExternal === 'function')
    ? host.openExternal.bind(host)
    : null
  const opener = osOpen || hostOpen

  if (opener) {
    try {
      const res = await opener(safeUrl)
      if (res !== false) return { ok: true, action: 'opened' }
    } catch {
      // fall through to clipboard fallback
    }
  } else if (IS_WEB_DASHBOARD) {
    return { ok: true, action: 'browser' }
  }

  const copied = await copyTextFallback(ctx, safeUrl)
  if (typeof onFallbackNotice === 'function') {
    try { onFallbackNotice(copied, safeUrl) } catch {}
  } else if (typeof host !== 'undefined' && typeof host?.notify === 'function') {
    try {
      host.notify({
        kind: copied ? 'info' : 'warning',
        title: 'Agent Monitor',
        message: copied ? safeUrl : 'Unable to open external link',
      })
    } catch {}
  }
  return { ok: copied, action: copied ? 'copied' : 'failed' }
}
