// ---------------------------------------------------------------------------
// Isolated Live Clock (prevents 80ms Classic HUD ticks from re-rendering page)
// ---------------------------------------------------------------------------
function LiveClock({ themeMode }) {
  const [clock, setClock] = useState(() => {
    const d = new Date()
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
  })

  useEffect(() => {
    const updateClock = () => {
      if (typeof document !== 'undefined' && document.hidden) return
      const d = new Date()
      const base = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
      setClock(themeMode === 'hud' ? `${base}.${String(d.getMilliseconds()).padStart(3, '0')}` : base)
    }
    updateClock()
    const id = setInterval(updateClock, themeMode === 'hud' ? 80 : 1000)
    return () => clearInterval(id)
  }, [themeMode])

  return jsx('span', { className: 'am-hud-clock', children: clock })
}

// ---------------------------------------------------------------------------
// Unified View State Component (Loading / Error / Empty)
// ---------------------------------------------------------------------------
function PanelState({ status, error, onRetry, emptyText, loadingText, compact, lang, ctx }) {
  const [cmdCopied, setCmdCopied] = useState(false)
  if (status === 'loading') {
    return jsx('div', {
      className: `am-state-box${compact ? ' compact' : ''}`,
      children: jsx('div', { className: 'am-state-msg', children: loadingText || tr('loading', lang) })
    })
  }
  if (status === 'error') {
    const isNotEnabled = error?.code === '404'
    const enableCmd = isNotEnabled ? buildProfileEnableCommand(error?.profile) : ''
    const handleCopyCmd = () => {
      if (!enableCmd) return
      copyTextToClipboard(enableCmd, ctx).then(ok => {
        if (ok) {
          setCmdCopied(true)
          setTimeout(() => setCmdCopied(false), 1800)
        }
      })
    }
    return jsxs('div', {
      className: `am-state-box ${isNotEnabled ? 'warn' : 'error'}${compact ? ' compact' : ''}`,
      children: [
        jsx('div', { className: 'am-state-msg', children: formatApiErrorText(error, lang) }),
        enableCmd ? jsx('code', { className: 'am-state-cmd', children: enableCmd }) : null,
        (onRetry || enableCmd) ? jsxs('div', {
          className: 'am-state-actions',
          children: [
            enableCmd ? jsx('button', { type: 'button', className: 'am-btn', onClick: handleCopyCmd, children: tr(cmdCopied ? 'copiedCmd' : 'copyEnableCmd', lang) }) : null,
            onRetry ? jsx('button', { type: 'button', className: 'am-btn', onClick: onRetry, children: tr('retryConnect', lang) }) : null
          ]
        }) : null
      ]
    })
  }
  return jsx('div', {
    className: `am-state-box${compact ? ' compact' : ''}`,
    children: jsx('div', { className: 'am-state-msg', children: emptyText })
  })
}

function BackendErrorBanner({ error, onRetry, ctx, lang }) {
  const [cmdCopied, setCmdCopied] = useState(false)
  if (!error) return null
  const isNotEnabled = error.code === '404'
  const enableCmd = isNotEnabled ? buildProfileEnableCommand(error.profile) : ''
  const handleCopyCmd = () => {
    if (!enableCmd) return
    copyTextToClipboard(enableCmd, ctx).then(ok => {
      if (ok) {
        setCmdCopied(true)
        setTimeout(() => setCmdCopied(false), 1800)
      }
    })
  }
  return jsxs('div', {
    className: `am-bar ${isNotEnabled ? 'am-warn-banner' : 'am-offline'}${enableCmd ? ' am-err-banner' : ''}`,
    children: [
      jsxs('div', {
        className: 'am-err-banner-top',
        style: enableCmd ? undefined : { width: '100%' },
        children: [
          jsx('span', { className: `am-mono ${isNotEnabled ? 'am-amber' : 'am-red'}`, style: { flex: 1 }, children: formatApiErrorText(error, lang) }),
          jsxs('div', {
            style: { display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 },
            children: [
              enableCmd ? jsx('button', { type: 'button', className: 'am-btn', onClick: handleCopyCmd, children: tr(cmdCopied ? 'copiedCmd' : 'copyEnableCmd', lang) }) : null,
              jsx('button', { type: 'button', className: 'am-btn', onClick: onRetry, children: tr('retryConnect', lang) })
            ]
          })
        ]
      }),
      enableCmd ? jsx('code', { className: 'am-state-cmd', children: enableCmd }) : null
    ]
  })
}

// ---------------------------------------------------------------------------
// Accessible Dialog Shell (Focus Trap, Focus Restoration, Global Escape)
// ---------------------------------------------------------------------------
const FOCUSABLE_SELECTOR = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function DialogShell({ open, onClose, titleId, widthStyle, children }) {
  const modalRef = useRef(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open || typeof document === 'undefined') return
    const prevFocus = document.activeElement
    const modalEl = modalRef.current
    if (modalEl) {
      const firstFocusable = modalEl.querySelector(FOCUSABLE_SELECTOR)
      if (firstFocusable && typeof firstFocusable.focus === 'function') {
        firstFocusable.focus()
      } else {
        modalEl.focus()
      }
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (typeof onCloseRef.current === 'function') onCloseRef.current()
        return
      }
      if (e.key === 'Tab' && modalEl) {
        const focusables = Array.from(modalEl.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
          el => el.offsetParent !== null || el === document.activeElement
        )
        if (focusables.length === 0) {
          e.preventDefault()
          modalEl.focus()
          return
        }
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey) {
          if (document.activeElement === first || !modalEl.contains(document.activeElement)) {
            e.preventDefault()
            last.focus()
          }
        } else if (document.activeElement === last || !modalEl.contains(document.activeElement)) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      if (prevFocus && typeof prevFocus.focus === 'function' && document.contains(prevFocus)) {
        try { prevFocus.focus() } catch {}
      }
    }
  }, [open])

  if (!open) return null

  return jsx('div', {
    className: 'am-modal-bg',
    onClick: e => { if (e.target === e.currentTarget && typeof onClose === 'function') onClose() },
    children: jsx('div', {
      ref: modalRef,
      className: 'am-modal',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': titleId || undefined,
      tabIndex: -1,
      style: widthStyle ? { width: widthStyle } : undefined,
      onClick: e => e.stopPropagation(),
      children,
    })
  })
}

const SESSIONS_PAGE_SIZE = 50
const WORKFLOWS_PAGE_SIZE = 30
const SYNC_DIFF_PAGE_SIZE = 100
const WEB_FALLBACK_POLL_MS = 15000

// ---------------------------------------------------------------------------
// Mutually-Exclusive Cost Share Bar (Workflow List & Detail)
// ---------------------------------------------------------------------------
function StackedShareBar({ breakdown, currency, fx, lang, showLegend = false, compact = false }) {
  const { totalUsd, segments } = buildBreakdownSegments(breakdown, lang)
  const nonZero = segments.filter(s => s.amountUsd > 0)
  const tip = nonZero.length > 0
    ? nonZero.map(s => `${s.label}: ${formatMoney(s.amountUsd, currency, fx)} (${s.pct}%)`).join(' · ')
    : formatMoney(0, currency, fx)

  return jsxs('div', {
    className: `am-share-wrap${compact ? ' compact' : ''}`,
    title: tip,
    children: [
      jsx('div', {
        className: 'am-share-track',
        role: 'img',
        'aria-label': tip,
        children: nonZero.length > 0
          ? nonZero.map(s =>
              jsx('div', {
                className: 'am-share-seg',
                style: { width: `${Math.max(2, s.pct)}%`, background: s.color },
              }, s.key)
            )
          : null
      }),
      showLegend && nonZero.length > 0 ? jsx('div', {
        className: 'am-share-legend',
        children: nonZero.map(s =>
          jsxs('span', {
            className: 'am-share-leg-item',
            children: [
              jsx('span', { className: 'am-share-dot', style: { background: s.color } }),
              jsx('span', { children: `${s.label} ${formatMoney(s.amountUsd, currency, fx)} (${s.pct}%)` })
            ]
          }, s.key)
        )
      }) : null
    ]
  })
}

// ---------------------------------------------------------------------------
// Main Native Hermes Desktop & Web Dashboard Page
// ---------------------------------------------------------------------------
let _amStyleMountCount = 0

function parseStrictNumber(raw, { allowZero = true, min = 0, max = 100000 } = {}) {
  if (raw === null || raw === undefined || typeof raw === 'boolean') return null
  const s = String(raw).trim()
  if (!s) return null
  const n = Number(s)
  if (!Number.isFinite(n)) return null
  if (allowZero ? n < min : n <= min) return null
  if (n > max) return null
  return n
}

function parseStrictInt(raw, { min = 0, max = 1000000 } = {}) {
  const n = parseStrictNumber(raw, { allowZero: true, min, max })
  if (n === null || !Number.isInteger(n)) return null
  return n
}

function formatCnyPreview(usdVal, fxRate) {
  const n = parseStrictNumber(usdVal, { allowZero: true, min: 0, max: 100000 })
  const r = parseStrictNumber(fxRate, { allowZero: false, min: 0, max: 1000 }) || DEFAULT_USD_TO_CNY
  if (n === null) return '—'
  const cny = n * r
  if (cny === 0) return '¥0'
  if (cny < 0.01) return `¥${cny.toFixed(4)}`
  if (cny < 1) return `¥${cny.toFixed(3)}`
  return `¥${cny.toFixed(2)}`
}

function buildSettingsDraftFromConfig(cfg) {
  return {
  approval_mode: cfg.approval_mode || 'observe',
  approval_timeout_ms: String(Number(cfg.approval_timeout_ms || 25000)),
  on_timeout: cfg.on_timeout || 'escalate',
  retention_days: String(Number(cfg.retention_days ?? 90)),
  patternsText: Array.isArray(cfg.high_risk_patterns) ? cfg.high_risk_patterns.join('\n') : '',
  include_all_profiles: Boolean(cfg.include_all_profiles),
  show_statusbar_chip: cfg.show_statusbar_chip !== false,
  show_kanban_badges: cfg.show_kanban_badges !== false,
  show_session_badges: cfg.show_session_badges !== false,
  aliasesText: Object.entries(cfg.project_aliases || {}).map(([k, v]) => `${k}=${v}`).join('\n'),
  ignoredText: Array.isArray(cfg.ignored_workspaces) ? cfg.ignored_workspaces.join(', ') : '',
  }
}

function parseAliasesForCompare(rawText) {
  const lines = String(rawText || '').split('\n').map(s => s.trim()).filter(Boolean)
  const map = new Map()
  for (const line of lines) {
    const eq = line.indexOf('=')
    if (eq <= 0) return { valid: false, raw: lines }
    const k = line.slice(0, eq).trim()
    const v = line.slice(eq + 1).trim()
    if (!k || !v) return { valid: false, raw: lines }
    map.set(k, v)
  }
  return { valid: true, entries: Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0])) }
}

function normalizeSettingsDraftForCompare(draft) {
  const timeoutInt = parseStrictInt(draft?.approval_timeout_ms, { min: 2000, max: 26000 })
  const retentionInt = parseStrictInt(draft?.retention_days, { min: 0, max: 3650 })
  return {
    approval_mode: String(draft?.approval_mode || 'observe'),
    approval_timeout_ms: timeoutInt !== null ? timeoutInt : `INVALID:${String(draft?.approval_timeout_ms ?? '')}`,
    on_timeout: String(draft?.on_timeout || 'escalate'),
    retention_days: retentionInt !== null ? retentionInt : `INVALID:${String(draft?.retention_days ?? '')}`,
    high_risk_patterns: String(draft?.patternsText || '').split('\n').map(s => s.trim()).filter(Boolean),
    include_all_profiles: Boolean(draft?.include_all_profiles),
    show_statusbar_chip: Boolean(draft?.show_statusbar_chip),
    show_kanban_badges: Boolean(draft?.show_kanban_badges),
    show_session_badges: Boolean(draft?.show_session_badges),
    project_aliases: parseAliasesForCompare(draft?.aliasesText),
    ignored_workspaces: String(draft?.ignoredText || '').split(/[\n,;]+/).map(s => s.trim()).filter(Boolean),
  }
}

function areSettingsDraftsEqual(draft, baselineConfig) {
  if (!draft || !baselineConfig) return true
  const a = normalizeSettingsDraftForCompare(draft)
  const b = normalizeSettingsDraftForCompare(buildSettingsDraftFromConfig(baselineConfig))
  if (
    a.approval_mode !== b.approval_mode ||
    a.approval_timeout_ms !== b.approval_timeout_ms ||
    a.on_timeout !== b.on_timeout ||
    a.retention_days !== b.retention_days ||
    a.include_all_profiles !== b.include_all_profiles ||
    a.show_statusbar_chip !== b.show_statusbar_chip ||
    a.show_kanban_badges !== b.show_kanban_badges ||
    a.show_session_badges !== b.show_session_badges
  ) {
    return false
  }
  if (a.high_risk_patterns.length !== b.high_risk_patterns.length) return false
  for (let i = 0; i < a.high_risk_patterns.length; i++) {
    if (a.high_risk_patterns[i] !== b.high_risk_patterns[i]) return false
  }
  if (a.ignored_workspaces.length !== b.ignored_workspaces.length) return false
  for (let i = 0; i < a.ignored_workspaces.length; i++) {
    if (a.ignored_workspaces[i] !== b.ignored_workspaces[i]) return false
  }
  if (!a.project_aliases.valid || !b.project_aliases.valid) return false
  if (a.project_aliases.entries.length !== b.project_aliases.entries.length) return false
  for (let i = 0; i < a.project_aliases.entries.length; i++) {
    if (
      a.project_aliases.entries[i][0] !== b.project_aliases.entries[i][0] ||
      a.project_aliases.entries[i][1] !== b.project_aliases.entries[i][1]
    ) {
      return false
    }
  }
  return true
}

function pricingModelsMatch(curM, refM) {
  if (!curM || !refM) return false
  if (String(curM.provider || 'Custom').trim() !== String(refM.provider || 'Custom').trim()) return false
  if (String(curM.note || '').trim() !== String(refM.note || '').trim()) return false
  for (const field of ['input', 'output', 'cacheRead', 'cacheWrite']) {
    const cv = parseStrictNumber(curM[field], { allowZero: true, min: 0, max: 100000 })
    const rv = parseStrictNumber(refM[field], { allowZero: true, min: 0, max: 100000 })
    if (cv === null || rv === null) return false
    if (Math.abs(cv - rv) > 1e-6) return false
  }
  return true
}

function computePricingDiff(pricingCfg, baselineCfg, stagedFxMeta = null) {
  if (!pricingCfg || !baselineCfg) {
    return {
      fxChanged: false,
      fxMeta: null,
      dirtyModels: [],
      resetModels: [],
      deleteModels: [],
      dirtyChannels: [],
      deleteChannels: [],
      changeCount: 0,
      dirtyModelSet: new Set(),
      dirtySig: '',
    }
  }

  const curFx = parseStrictNumber(pricingCfg.usdToCny, { allowZero: false, min: 0, max: 1000 })
  const baseFx = parseStrictNumber(baselineCfg.usdToCny, { allowZero: false, min: 0, max: 1000 }) ?? DEFAULT_USD_TO_CNY
  const baseFxSrc = String(baselineCfg.fxMeta?.source || 'builtin')
  const curFxSrc = String((stagedFxMeta || pricingCfg.fxMeta)?.source || baseFxSrc)
  const fxChanged = (
    curFx === null ||
    Math.abs(curFx - baseFx) > 1e-6 ||
    (stagedFxMeta !== null && curFxSrc !== baseFxSrc)
  )

  const curCh = pricingCfg.channelMultipliers || {}
  const baseCh = baselineCfg.channelMultipliers || {}
  const dirtyChannels = []
  const deleteChannels = []
  for (const ch of Object.keys(curCh).sort()) {
    const cv = parseStrictNumber(curCh[ch], { allowZero: true, min: 0, max: 100 })
    if (!(ch in baseCh)) {
      dirtyChannels.push(ch)
    } else {
      const bv = parseStrictNumber(baseCh[ch], { allowZero: true, min: 0, max: 100 })
      if (cv === null || bv === null || Math.abs(cv - bv) > 1e-6) {
        dirtyChannels.push(ch)
      }
    }
  }
  for (const ch of Object.keys(baseCh).sort()) {
    if (!(ch in curCh)) deleteChannels.push(ch)
  }

  const curModels = pricingCfg.models || {}
  const baseModels = baselineCfg.models || {}
  const curMetaMap = pricingCfg.modelMeta || {}
  const baseMetaMap = baselineCfg.modelMeta || {}
  const dirtyModels = []
  const resetModels = []
  const deleteModels = []

  for (const mk of Object.keys(curModels).sort()) {
    const curM = curModels[mk]
    if (!(mk in baseModels)) {
      dirtyModels.push(mk)
      continue
    }
    const baseM = baseModels[mk]
    const curMeta = curMetaMap[mk]
    const baseMeta = baseMetaMap[mk]
    const isExplicitBuiltinReset = Boolean(
      baseMeta?.isBuiltin &&
      baseMeta.origin !== 'builtin' &&
      curMeta?.origin === 'builtin' &&
      baseMeta.defaultValues &&
      pricingModelsMatch(curM, baseMeta.defaultValues)
    )
    if (isExplicitBuiltinReset) {
      resetModels.push(mk)
    } else if (!pricingModelsMatch(curM, baseM)) {
      dirtyModels.push(mk)
    }
  }
  for (const mk of Object.keys(baseModels).sort()) {
    if (!(mk in curModels)) deleteModels.push(mk)
  }

  const changeCount = (
    (fxChanged ? 1 : 0) +
    dirtyModels.length +
    resetModels.length +
    deleteModels.length +
    dirtyChannels.length +
    deleteChannels.length
  )
  const dirtyModelSet = new Set([...dirtyModels, ...resetModels])
  const dirtySig = [...dirtyModels, '|', ...resetModels].join('\0')

  return {
    fxChanged,
    fxMeta: fxChanged ? stagedFxMeta : null,
    dirtyModels,
    resetModels,
    deleteModels,
    dirtyChannels,
    deleteChannels,
    changeCount,
    dirtyModelSet,
    dirtySig,
  }
}
