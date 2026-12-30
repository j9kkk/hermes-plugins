// ---------------------------------------------------------------------------
// Native Hermes Desktop Surfaces (Statusbar Chip, Kanban Badges, Session Tags)
// ---------------------------------------------------------------------------

function kanbanCostTone(costUsd) {
  const c = Number(costUsd) || 0
  if (c >= 15) return 'red'
  if (c >= 5) return 'orange'
  if (c >= 1) return 'yellow'
  if (c >= 0.2) return 'sky'
  return 'green'
}

function buildKanbanCardBadges(card) {
  if (!card || !card.id) return null
  const pulse = $pulse.get()
  if (pulse?.uiPrefs && pulse.uiPrefs.showKanbanBadges === false) return null

  const map = $kanbanBadges.get()
  const boardKey = card.board || card.boardName || card.boardId || ''
  const entry = (boardKey && map?.byBoardTask?.[`${boardKey}:${card.id}`]) || map?.tasks?.[card.id]
  if (!entry) return null

  const displayCost = entry.isChainRoot ? Number(entry.chainCostUsd || 0) : Number(entry.costUsd || 0)
  const tokens = Number(entry.tokens || 0)
  if (displayCost <= 0 && tokens <= 0) return null

  const cur = $currency.get()
  const lang = $lang.get()
  const fx = Number(map?.usdToCny || pulse?.usdToCny || DEFAULT_USD_TO_CNY)
  const badges = []

  if (displayCost > 0) {
    const prefix = entry.isChainRoot ? '⛓ ' : ''
    const tipParts = [
      entry.isChainRoot
        ? tr('kbChainTip', lang, {
            chain: formatMoney(entry.chainCostUsd, cur, fx),
            self: formatMoney(entry.costUsd, cur, fx),
            sub: entry.childCount || 0,
          })
        : tr('kbCostTip', lang, { cost: formatMoney(entry.costUsd, cur, fx) }),
      formatCount(tokens, { unit: 'tok' }),
      `${entry.sessions || 1} ${tr('sessUnitShort', lang)}`,
    ]
    if (Number(entry.cacheSavingsUsd || 0) > 0) {
      tipParts.push(tr('kbSavedTip', lang, { cost: formatMoney(entry.cacheSavingsUsd, cur, fx) }))
    }
    badges.push({
      label: `${prefix}${formatMoney(displayCost, cur, fx, 'compact')}`,
      tone: kanbanCostTone(displayCost),
      tooltip: tipParts.join(' · '),
    })
  }

  if (tokens >= 10000) {
    badges.push({
      label: formatCount(tokens, { unit: 'tok', compact: true }),
      tone: 'neutral',
      tooltip: tr('kbTokensAcross', lang, {
        tokens: formatCount(tokens, { unit: 'tok' }),
        calls: entry.apiCalls || 1,
      }),
    })
  }

  return badges.length > 0 ? badges : null
}

function AgentMonitorSessionTag({ sessionId }) {
  const pulse = useValue($pulse)
  const bag = useValue($sessionBadges)
  const cur = useValue($currency)
  const lang = useValue($lang)

  if (!sessionId) return null
  if (pulse?.uiPrefs && pulse.uiPrefs.showSessionBadges === false) return null

  const entry = bag?.sessions?.[sessionId]
  if (!entry) return null

  if (Number(entry.pendingAsk || 0) > 0) {
    return jsx('span', {
      title: tr('sessPendingApproval', lang, { n: entry.pendingAsk }),
      style: {
        fontFamily: 'var(--dt-font-mono, ui-monospace, Menlo, monospace)',
        fontSize: '9px',
        fontWeight: 700,
        lineHeight: 1,
        padding: '2px 4px',
        borderRadius: '3px',
        color: 'var(--ui-red, #cf2d56)',
        background: 'color-mix(in srgb, var(--ui-red, #cf2d56) 14%, transparent)',
        border: '1px solid color-mix(in srgb, var(--ui-red, #cf2d56) 40%, transparent)',
        flexShrink: 0,
      },
      children: 'ASK',
    })
  }

  const costUsd = Number(entry.costUsd || 0)
  if (costUsd < 0.005) return null
  const fx = Number(bag?.usdToCny || pulse?.usdToCny || DEFAULT_USD_TO_CNY)

  return jsx('span', {
    title: `Agent Monitor: ${formatMoney(costUsd, cur, fx)} · ${formatCount(entry.tokens || 0, { unit: 'tok' })} · ${tr('sessCacheShort', lang, { pct: entry.cachePct || 0 })}`,
    style: {
      fontFamily: 'var(--dt-font-mono, ui-monospace, Menlo, monospace)',
      fontSize: '10px',
      fontVariantNumeric: 'tabular-nums',
      color: 'var(--ui-text-tertiary, #7a8390)',
      padding: '0 3px',
      flexShrink: 0,
    },
    children: formatMoney(costUsd, cur, fx, 'compact'),
  })
}

const SdkPopover = typeof sdk !== 'undefined' ? sdk?.Popover : null
const SdkPopoverTrigger = typeof sdk !== 'undefined' ? sdk?.PopoverTrigger : null
const SdkPopoverContent = typeof sdk !== 'undefined' ? sdk?.PopoverContent : null
const hasSdkPopover = Boolean(SdkPopover && SdkPopoverTrigger && SdkPopoverContent)

function AgentMonitorStatusChip({ ctx, onRefreshAll }) {
  const pulse = useValue($pulse)
  const pulseErr = useValue($pulseError)
  const backendMeta = useValue($backendMeta)
  const cur = useValue($currency)
  const lang = useValue($lang)
  const livePush = useValue($livePushConnected)
  const [open, setOpen] = useState(false)
  const [popPos, setPopPos] = useState({ right: 12, bottom: 34, maxWidth: 324, maxHeight: 520 })
  const [busyId, setBusyId] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [popActionErr, setPopActionErr] = useState('')
  const [debouncedStalePairKey, setDebouncedStalePairKey] = useState('')
  const popRef = useRef(null)
  const btnRef = useRef(null)
  const frameRef = useRef(null)

  useEffect(() => {
    if (!open) setPopActionErr('')
  }, [open])

  useEffect(() => {
    if (hasSdkPopover || !open || typeof window === 'undefined') return
    const updatePos = () => {
      const rect = btnRef.current?.getBoundingClientRect()
      if (!rect) return
      const frame = measureFixedFrame(frameRef.current, null)
      setPopPos(computeFixedBottomRightPos({ anchorRect: rect, frame, popW: 324, margin: 8, gap: 8 }))
    }
    updatePos()
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    const onDown = (e) => {
      if (popRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return
      setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('resize', updatePos)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('resize', updatePos)
    }
  }, [open])

  const versionSync = evaluateVersionSyncState(backendMeta, {
    isWebDashboard: false,
    uiVersion: PLUGIN_VERSION,
    uiBuild: UI_BUILD,
    expectedApiVersion: EXPECTED_API_VERSION,
  })
  const dualBuildSummary = formatDualBuildSummary(backendMeta)

  useEffect(() => {
    if (versionSync.state !== 'desktop-stale' || !versionSync.pairKey) {
      setDebouncedStalePairKey('')
      return
    }
    const targetKey = versionSync.pairKey
    const id = setTimeout(() => setDebouncedStalePairKey(targetKey), DESKTOP_STALE_DEBOUNCE_MS)
    return () => clearTimeout(id)
  }, [versionSync.state, versionSync.pairKey])

  if (pulse?.uiPrefs && pulse.uiPrefs.showStatusbarChip === false) return null

  const fx = Number(pulse?.usdToCny || DEFAULT_USD_TO_CNY)
  const today = pulse?.today || { costUsd: 0, cacheSavingsUsd: 0, tokens: 0, apiCalls: 0, cacheHitPct: 0, activeSessions: 0 }
  const sess = pulse?.session || null
  const pending = Array.isArray(pulse?.pendingApprovals) ? pulse.pendingApprovals : []
  const hasAsk = pending.length > 0
  const isOnline = Boolean(pulse?.ok)
  const isDegraded = Boolean(pulse?.degraded)
  const modeLabel = String(pulse?.uiPrefs?.approvalMode || 'observe').toUpperCase()

  const openRoute = (targetView) => {
    $requestedView.set(targetView)
    setOpen(false)
    if (host && typeof host.navigate === 'function') {
      host.navigate(ROUTE)
    }
  }

  const decideInline = async (taskId, decision) => {
    if (!taskId || busyId === taskId) return
    setBusyId(taskId)
    setPopActionErr('')
    try {
      const out = await ctx.rest('/approvals/' + encodeURIComponent(taskId) + '/decision', {
        method: 'POST',
        body: { decision },
      })
      if (out && out.ok === false) {
        if (isApprovalConflict(out)) {
          if (typeof onRefreshAll === 'function') onRefreshAll(true)
          if (host && typeof host.notify === 'function') {
            host.notify({
              kind: 'info',
              title: 'Agent Monitor',
              message: tr('approvalAlreadyResolved', lang),
            })
          }
        } else {
          const msg = String(out.error || tr('sbApprovalFailed', lang))
          setPopActionErr(msg)
          if (host && typeof host.notifyError === 'function') {
            host.notifyError(new Error(msg), tr('sbApprovalFailed', lang))
          }
        }
      } else {
        if (typeof onRefreshAll === 'function') onRefreshAll(true)
      }
    } catch (err) {
      if (isApprovalConflict(err)) {
        if (typeof onRefreshAll === 'function') onRefreshAll(true)
        if (host && typeof host.notify === 'function') {
          host.notify({
            kind: 'info',
            title: 'Agent Monitor',
            message: tr('approvalAlreadyResolved', lang),
          })
        }
      } else {
        setPopActionErr(String(err?.message || err || tr('sbApprovalFailed', lang)))
        if (host && typeof host.notifyError === 'function') {
          host.notifyError(err, tr('sbApprovalFailed', lang))
        }
      }
    } finally {
      setBusyId('')
    }
  }

  const triggerSync = async () => {
    if (syncing) return
    setSyncing(true)
    setPopActionErr('')
    try {
      const out = await ctx.rest('/admin/import/hermes', { method: 'POST', body: {} })
      if (typeof onRefreshAll === 'function') onRefreshAll(true)
      if (host && typeof host.notify === 'function') {
        host.notify({
          kind: out?.ok ? 'success' : 'warning',
          title: 'Agent Monitor',
          message: out?.ok
            ? tr('sbRefreshedMsg', lang, { calls: formatCount(out.importedApiCalls || 0), ms: out.durationMs || 0 })
            : tr('sbRefreshDone', lang),
        })
      }
    } catch (err) {
      setPopActionErr(String(err?.message || err || tr('sbSyncFailed', lang)))
      if (host && typeof host.notifyError === 'function') {
        host.notifyError(err, tr('sbSyncFailed', lang))
      }
    } finally {
      setSyncing(false)
    }
  }

  const dotColor = hasAsk
    ? 'var(--ui-red, #cf2d56)'
    : !isOnline
      ? 'var(--ui-text-tertiary, #7a8390)'
      : isDegraded
        ? 'var(--ui-status-warning, var(--ui-yellow, #b45309))'
        : 'var(--ui-green, #1f8a65)'

  const statusBadgeText = !isOnline
    ? tr('statusOfflineShort', lang)
    : isDegraded
      ? tr('statusDegraded', lang)
      : (livePush ? `${modeLabel} · LIVE` : modeLabel)

  const chipButton = jsxs('button', {
    ...(hasSdkPopover ? {} : { ref: btnRef, onClick: () => setOpen(v => !v), 'aria-expanded': open }),
    type: 'button',
    title: !isOnline
      ? `Agent Monitor: ${tr('statusOffline', lang)}`
      : isDegraded
        ? `Agent Monitor: ${tr('statusLegacyFallback', lang)}`
        : hasAsk
          ? `Agent Monitor: ${pending.length} pending · ${tr('statusReady', lang)} ${formatMoney(today.costUsd, cur, fx)}`
          : `Agent Monitor · ${tr('statusReady', lang)} ${formatMoney(today.costUsd, cur, fx)} (${Number(today.cacheHitPct || 0).toFixed(1)}% cache)`,
    style: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '5px',
      height: '20px',
      padding: '0 7px',
      borderRadius: '4px',
      border: hasAsk
        ? '1px solid color-mix(in srgb, var(--ui-red, #cf2d56) 45%, transparent)'
        : '1px solid transparent',
      background: hasAsk
        ? 'color-mix(in srgb, var(--ui-red, #cf2d56) 13%, transparent)'
        : open
          ? 'var(--ui-control-active-background, color-mix(in srgb, var(--ui-accent, #4c9aff) 14%, transparent))'
          : 'transparent',
      color: hasAsk ? 'var(--ui-red, #cf2d56)' : 'var(--ui-text-secondary, #a8b0bc)',
      fontFamily: 'var(--dt-font-mono, ui-monospace, Menlo, monospace)',
      fontSize: '11px',
      fontVariantNumeric: 'tabular-nums',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
    },
    children: [
      jsx('span', {
        style: {
          width: '6px',
          height: '6px',
          borderRadius: '50%',
          background: dotColor,
          flexShrink: 0,
        },
      }),
      !isOnline
        ? jsx('span', { style: { opacity: 0.72 }, children: 'AM --' })
        : hasAsk
          ? jsx('span', { style: { fontWeight: 700 }, children: `AM ASK ${pending.length} · ${formatMoney(today.costUsd, cur, fx, 'compact')}` })
          : jsxs('span', {
              children: [
                `AM ${isDegraded ? '~' : ''}${formatMoney(today.costUsd, cur, fx, 'compact')}`,
                sess && Number(sess.costUsd || 0) > 0
                  ? ` · ${tr('statusSession', lang)} ${formatMoney(sess.costUsd, cur, fx, 'compact')}`
                  : '',
              ],
            }),
    ],
  })

  const popoverBody = jsxs('div', {
    style: {
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
    },
    children: [
          jsxs('div', {
            style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' },
            children: [
              jsxs('div', {
                style: { display: 'flex', alignItems: 'center', gap: '6px' },
                children: [
                  jsx('span', { style: { width: '7px', height: '7px', borderRadius: '50%', background: dotColor } }),
                  jsx('strong', { style: { fontSize: '12px' }, children: 'Agent Monitor' }),
                  jsx('span', {
                    title: livePush ? tr('ariaLivePushTip', lang) : undefined,
                    style: {
                      fontSize: '9px',
                      fontFamily: 'var(--dt-font-mono, ui-monospace, monospace)',
                      padding: '1px 5px',
                      borderRadius: '3px',
                      background: !isOnline
                        ? 'color-mix(in srgb, var(--ui-red, #cf2d56) 14%, transparent)'
                        : isDegraded
                          ? 'color-mix(in srgb, var(--ui-status-warning, #b45309) 16%, transparent)'
                          : 'var(--ui-bg-tertiary, rgba(128,138,152,0.14))',
                      color: !isOnline
                        ? 'var(--ui-red, #cf2d56)'
                        : isDegraded
                          ? 'var(--ui-status-warning, #b45309)'
                          : 'var(--ui-text-tertiary, #7a8390)',
                    },
                    children: statusBadgeText,
                  }),
                ],
              }),
              jsxs('div', {
                style: { display: 'flex', alignItems: 'center', gap: '4px' },
                children: [
                  jsx('button', {
                    type: 'button',
                    onClick: toggleSharedCurrency,
                    style: {
                      fontSize: '10px',
                      fontFamily: 'var(--dt-font-mono, ui-monospace, monospace)',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      border: '1px solid var(--ui-stroke-tertiary, rgba(128,138,152,0.25))',
                      background: 'var(--ui-bg-quaternary, transparent)',
                      color: 'var(--ui-text-secondary, #a8b0bc)',
                      cursor: 'pointer',
                    },
                    children: cur === 'CNY' ? 'CNY ¥' : 'USD $',
                  }),
                  jsx('button', {
                    type: 'button',
                    onClick: () => setOpen(false),
                    'aria-label': tr('ariaClosePopover', lang),
                    title: tr('ariaClosePopover', lang),
                    style: {
                      fontSize: '11px',
                      padding: '1px 5px',
                      borderRadius: '4px',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--ui-text-tertiary, #7a8390)',
                      cursor: 'pointer',
                    },
                    children: '✕',
                  }),
                ],
              }),
            ],
          }),

          // Inline dismissible action error banner (visible even when host.notifyError is unavailable)
          popActionErr ? jsxs('div', {
            style: {
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '6px',
              padding: '6px 8px',
              borderRadius: '5px',
              border: '1px solid color-mix(in srgb, var(--ui-red, #cf2d56) 42%, transparent)',
              background: 'color-mix(in srgb, var(--ui-red, #cf2d56) 10%, transparent)',
              fontFamily: 'var(--dt-font-mono, ui-monospace, monospace)',
              fontSize: '10px',
              lineHeight: 1.4,
              color: 'var(--ui-red, #cf2d56)',
            },
            children: [
              jsx('span', { style: { flex: 1, wordBreak: 'break-word' }, children: popActionErr }),
              jsx('button', {
                type: 'button',
                onClick: () => setPopActionErr(''),
                title: tr('dismissBtn', lang),
                'aria-label': tr('dismissBtn', lang),
                style: {
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--ui-red, #cf2d56)',
                  cursor: 'pointer',
                  padding: '0 2px',
                  fontSize: '11px',
                  lineHeight: 1,
                  flexShrink: 0,
                },
                children: '✕',
              }),
            ],
          }) : null,

          // Offline diagnostic panel (never show misleading zero KPIs when offline)
          !isOnline ? jsxs('div', {
            style: {
              display: 'flex',
              flexDirection: 'column',
              gap: '7px',
              padding: '9px 10px',
              borderRadius: '6px',
              border: '1px solid color-mix(in srgb, var(--ui-red, #cf2d56) 40%, transparent)',
              background: 'color-mix(in srgb, var(--ui-red, #cf2d56) 10%, transparent)',
              fontFamily: 'var(--dt-font-mono, ui-monospace, monospace)',
              fontSize: '10.5px',
              lineHeight: 1.45,
              color: 'var(--ui-red, #cf2d56)',
            },
            children: [
              jsx('div', { children: tr('sbOfflineBanner', lang, { detail: pulseErr ? `${pulseErr.endpoint} (${pulseErr.code})` : '404' }) }),
              jsx('button', {
                type: 'button',
                onClick: () => { if (typeof onRefreshAll === 'function') onRefreshAll(true) },
                style: {
                  alignSelf: 'flex-start',
                  fontSize: '10px',
                  fontWeight: 600,
                  padding: '3px 8px',
                  borderRadius: '4px',
                  border: '1px solid color-mix(in srgb, var(--ui-red, #cf2d56) 50%, transparent)',
                  background: 'transparent',
                  color: 'var(--ui-red, #cf2d56)',
                  cursor: 'pointer',
                },
                children: tr('retryConnect', lang),
              }),
            ],
          }) : jsxs(React.Fragment, {
            children: [
              isDegraded ? jsx('div', {
                style: {
                  padding: '6px 8px',
                  borderRadius: '5px',
                  border: '1px solid color-mix(in srgb, var(--ui-status-warning, #b45309) 42%, transparent)',
                  background: 'color-mix(in srgb, var(--ui-status-warning, #b45309) 12%, transparent)',
                  fontFamily: 'var(--dt-font-mono, ui-monospace, monospace)',
                  fontSize: '10px',
                  color: 'var(--ui-status-warning, #b45309)',
                },
                children: tr('sbLegacyBanner', lang),
              }) : null,

              jsxs('div', {
                style: {
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: '6px',
                  padding: '7px 8px',
                  borderRadius: '6px',
                  background: 'var(--ui-bg-quinary, color-mix(in srgb, var(--ui-text-primary, #fff) 4%, transparent))',
                  fontFamily: 'var(--dt-font-mono, ui-monospace, monospace)',
                  fontVariantNumeric: 'tabular-nums',
                },
                children: [
                  jsxs('div', {
                    children: [
                      jsx('div', { style: { fontSize: '9px', color: 'var(--ui-text-tertiary, #7a8390)' }, children: tr('sbTodayCost', lang) }),
                      jsx('div', { style: { fontSize: '13px', fontWeight: 700, color: 'var(--ui-accent, #4c9aff)' }, children: formatMoney(today.costUsd, cur, fx) }),
                    ],
                  }),
                  jsxs('div', {
                    children: [
                      jsx('div', { style: { fontSize: '9px', color: 'var(--ui-text-tertiary, #7a8390)' }, children: tr('sbCacheSaved', lang) }),
                      jsx('div', { style: { fontSize: '13px', fontWeight: 700, color: 'var(--ui-green, #1f8a65)' }, children: formatMoney(today.cacheSavingsUsd, cur, fx) }),
                    ],
                  }),
                  jsxs('div', {
                    title: tr('cacheHitFormulaTip', lang),
                    children: [
                      jsx('div', { style: { fontSize: '9px', color: 'var(--ui-text-tertiary, #7a8390)' }, children: tr('sbCacheHit', lang) }),
                      jsx('div', { style: { fontSize: '13px', fontWeight: 700 }, children: `${Number(today.cacheHitPct || 0).toFixed(1)}%` }),
                    ],
                  }),
                  jsxs('div', {
                    children: [
                      jsx('div', { style: { fontSize: '9px', color: 'var(--ui-text-tertiary, #7a8390)' }, children: tr('sbTokens', lang) }),
                      jsx('div', { style: { fontSize: '11px', fontWeight: 600 }, children: formatCount(today.tokens || 0) }),
                    ],
                  }),
                  jsxs('div', {
                    children: [
                      jsx('div', { style: { fontSize: '9px', color: 'var(--ui-text-tertiary, #7a8390)' }, children: tr('sbApiCalls', lang) }),
                      jsx('div', { style: { fontSize: '11px', fontWeight: 600 }, children: formatCount(today.apiCalls || 0) }),
                    ],
                  }),
                  jsxs('div', {
                    children: [
                      jsx('div', { style: { fontSize: '9px', color: 'var(--ui-text-tertiary, #7a8390)' }, children: tr('sbSessions', lang) }),
                      jsx('div', { style: { fontSize: '11px', fontWeight: 600 }, children: String(today.activeSessions || 0) }),
                    ],
                  }),
                ],
              }),

              sess ? jsxs('div', {
                style: {
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '5px 8px',
                  borderRadius: '5px',
                  border: '1px solid var(--ui-stroke-tertiary, rgba(128,138,152,0.2))',
                  fontFamily: 'var(--dt-font-mono, ui-monospace, monospace)',
                  fontSize: '10px',
                },
                children: [
                  jsx('span', {
                    style: { color: 'var(--ui-text-secondary, #a8b0bc)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
                    children: `${tr('currentSession', lang)} · ${sess.model || 'active'}`,
                  }),
                  jsx('strong', {
                    style: { color: 'var(--ui-accent, #4c9aff)', flexShrink: 0, whiteSpace: 'nowrap' },
                    children: `${formatMoney(sess.costUsd, cur, fx)} · ${formatCount(sess.tokens || 0, { unit: 'tok' })}`,
                  }),
                ],
              }) : null,

              hasAsk ? jsxs('div', {
                style: {
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '5px',
                  padding: '7px 8px',
                  borderRadius: '6px',
                  border: '1px solid color-mix(in srgb, var(--ui-red, #cf2d56) 42%, transparent)',
                  background: 'color-mix(in srgb, var(--ui-red, #cf2d56) 10%, transparent)',
                },
                children: [
                  jsx('div', {
                    style: { fontSize: '10px', fontWeight: 700, color: 'var(--ui-red, #cf2d56)', fontFamily: 'var(--dt-font-mono, ui-monospace, monospace)' },
                    children: `${tr('pendingApprovalsHeader', lang)} (${pending.length})`,
                  }),
                  ...pending.slice(0, 3).map(item => {
                    const canDecide = item.kind === 'gate' && item.actionable === true && Boolean(item.command)
                    const exactCmd = item.command || item.title || ''
                    return jsxs('div', {
                      style: { display: 'flex', flexDirection: 'column', gap: '4px', paddingTop: '4px', borderTop: '1px solid color-mix(in srgb, var(--ui-red, #cf2d56) 20%, transparent)' },
                      children: [
                        jsxs('div', {
                          style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', fontSize: '9.5px', fontFamily: 'var(--dt-font-mono, ui-monospace, monospace)', color: 'var(--ui-text-secondary, #a8b0bc)' },
                          children: [
                            jsx('span', { children: `[${item.workspace || 'shell'}] ${canDecide ? tr('exactCommandLabel', lang) : tr('nativeMirrorBadge', lang)}` }),
                            !canDecide ? jsx('span', { style: { color: 'var(--ui-status-warning, #b45309)', fontWeight: 600 }, children: tr('nativeMirrorBadge', lang) }) : null,
                          ],
                        }),
                        jsx('pre', {
                          style: {
                            margin: 0,
                            padding: '5px 7px',
                            maxHeight: '140px',
                            overflowY: 'auto',
                            borderRadius: '4px',
                            border: '1px solid color-mix(in srgb, var(--ui-red, #cf2d56) 35%, transparent)',
                            background: 'var(--ui-bg-chrome, rgba(0,0,0,0.22))',
                            color: 'var(--ui-text-primary, #e6e8ec)',
                            fontSize: '10.5px',
                            lineHeight: 1.4,
                            fontFamily: 'var(--dt-font-mono, ui-monospace, Menlo, monospace)',
                            whiteSpace: 'pre-wrap',
                            wordBreak: 'break-all',
                            userSelect: 'text',
                          },
                          children: exactCmd,
                        }),
                        canDecide ? jsxs('div', {
                          style: { display: 'flex', gap: '5px' },
                          children: [
                            jsx('button', {
                              type: 'button',
                              disabled: busyId === item.id,
                              onClick: () => decideInline(item.id, 'approve'),
                              style: {
                                flex: 1,
                                fontSize: '10px',
                                fontWeight: 600,
                                padding: '3px 6px',
                                borderRadius: '4px',
                                border: '1px solid color-mix(in srgb, var(--ui-green, #1f8a65) 50%, transparent)',
                                background: 'color-mix(in srgb, var(--ui-green, #1f8a65) 16%, transparent)',
                                color: 'var(--ui-green, #1f8a65)',
                                cursor: 'pointer',
                              },
                              children: busyId === item.id ? tr('submitting', lang) : tr('approvePass', lang),
                            }),
                            jsx('button', {
                              type: 'button',
                              disabled: busyId === item.id,
                              onClick: () => decideInline(item.id, 'deny'),
                              style: {
                                flex: 1,
                                fontSize: '10px',
                                fontWeight: 600,
                                padding: '3px 6px',
                                borderRadius: '4px',
                                border: '1px solid color-mix(in srgb, var(--ui-red, #cf2d56) 50%, transparent)',
                                background: 'color-mix(in srgb, var(--ui-red, #cf2d56) 14%, transparent)',
                                color: 'var(--ui-red, #cf2d56)',
                                cursor: 'pointer',
                              },
                              children: busyId === item.id ? tr('submitting', lang) : tr('denyBlock', lang),
                            }),
                          ],
                        }) : jsx('div', {
                          style: { fontSize: '9.5px', fontFamily: 'var(--dt-font-mono, ui-monospace, monospace)', color: 'var(--ui-status-warning, #b45309)' },
                          children: tr('nativeMirrorHint', lang),
                        }),
                      ],
                    }, item.id)
                  }),
                ],
              }) : null,
            ],
          }),

          jsxs('div', {
            style: { display: 'flex', gap: '5px', paddingTop: '2px' },
            children: [
              jsx('button', {
                type: 'button',
                onClick: () => openRoute('hud'),
                style: {
                  flex: 1,
                  fontSize: '11px',
                  fontWeight: 600,
                  padding: '5px 8px',
                  borderRadius: '5px',
                  border: '1px solid color-mix(in srgb, var(--ui-accent, #4c9aff) 42%, transparent)',
                  background: 'color-mix(in srgb, var(--ui-accent, #4c9aff) 14%, transparent)',
                  color: 'var(--ui-text-primary, #e6e8ec)',
                  cursor: 'pointer',
                },
                children: tr('openHudLink', lang),
              }),
              jsx('button', {
                type: 'button',
                onClick: () => openRoute('cost'),
                style: {
                  flex: 1,
                  fontSize: '11px',
                  fontWeight: 600,
                  padding: '5px 8px',
                  borderRadius: '5px',
                  border: '1px solid var(--ui-stroke-tertiary, rgba(128,138,152,0.25))',
                  background: 'var(--ui-bg-quaternary, transparent)',
                  color: 'var(--ui-text-primary, #e6e8ec)',
                  cursor: 'pointer',
                },
                children: tr('openCostLink', lang),
              }),
              jsx('button', {
                type: 'button',
                onClick: () => openRoute('settings'),
                style: {
                  fontSize: '11px',
                  fontWeight: 600,
                  padding: '5px 8px',
                  borderRadius: '5px',
                  border: '1px solid var(--ui-stroke-tertiary, rgba(128,138,152,0.25))',
                  background: 'var(--ui-bg-quaternary, transparent)',
                  color: 'var(--ui-text-secondary, #a8b0bc)',
                  cursor: 'pointer',
                },
                children: tr('openSettingsLink', lang),
              }),
              jsx('button', {
                type: 'button',
                disabled: syncing,
                onClick: triggerSync,
                title: tr('ariaRefreshNow', lang),
                'aria-label': tr('ariaRefreshNow', lang),
                style: {
                  fontSize: '11px',
                  padding: '5px 8px',
                  borderRadius: '5px',
                  border: '1px solid var(--ui-stroke-tertiary, rgba(128,138,152,0.25))',
                  background: 'var(--ui-bg-quaternary, transparent)',
                  color: 'var(--ui-text-secondary, #a8b0bc)',
                  cursor: 'pointer',
                },
                children: syncing ? '…' : '↻',
              }),
            ],
          }),

          jsxs('div', {
            title: dualBuildSummary,
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '6px',
              paddingTop: '4px',
              borderTop: '1px solid var(--ui-stroke-tertiary, rgba(128,138,152,0.16))',
              fontFamily: 'var(--dt-font-mono, ui-monospace, monospace)',
              fontSize: '9.5px',
              color: 'var(--ui-text-tertiary, #7a8390)',
            },
            children: [
              jsx('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, children: dualBuildSummary }),
              versionSync.state === 'synced'
                ? jsx('span', {
                    style: { color: 'var(--ui-green, #1f8a65)', fontWeight: 600, flexShrink: 0 },
                    children: tr('syncSyncedBadge', lang),
                  })
                : (versionSync.state === 'desktop-stale' && debouncedStalePairKey === versionSync.pairKey)
                  ? jsx('span', {
                      title: tr('sbUiStaleHint', lang, { serverUiBuild: versionSync.serverUiBuild || 'latest' }),
                      style: { color: 'var(--ui-accent, #4c9aff)', fontWeight: 600, flexShrink: 0 },
                      children: tr('statusUiUpdate', lang),
                    })
                  : versionSync.state === 'backend-behind'
                    ? jsx('span', {
                        style: { color: 'var(--ui-status-warning, #b45309)', fontWeight: 600, flexShrink: 0 },
                        children: tr('statusVersionOld', lang),
                      })
                    : null,
            ],
          }),
        ],
  })

  if (hasSdkPopover) {
    return jsxs(SdkPopover, {
      open,
      onOpenChange: setOpen,
      children: [
        jsx(SdkPopoverTrigger, { asChild: true, children: chipButton }),
        jsx(SdkPopoverContent, {
          side: 'top',
          align: 'end',
          sideOffset: 8,
          style: {
            width: '324px',
            maxWidth: 'calc(100vw - 16px)',
            height: 'auto',
            padding: '10px 12px',
            boxSizing: 'border-box',
            fontFamily: 'var(--dt-font-sans, Inter, sans-serif)',
            fontSize: '12px',
            color: 'var(--ui-text-primary, #e6e8ec)',
          },
          children: jsx('div', {
            style: {
              maxHeight: 'min(520px, calc(100vh - 72px))',
              overflowY: 'auto',
            },
            children: popoverBody,
          }),
        }),
      ],
    })
  }

  return jsxs(React.Fragment, {
    children: [
      chipButton,
      open ? jsx('div', {
        ref: frameRef,
        'aria-hidden': 'true',
        style: { position: 'fixed', inset: 0, pointerEvents: 'none', visibility: 'hidden', zIndex: -1 },
      }) : null,
      open ? jsx('div', {
        ref: popRef,
        style: {
          position: 'fixed',
          right: `${popPos.right}px`,
          bottom: `${popPos.bottom}px`,
          width: '324px',
          maxWidth: `${popPos.maxWidth}px`,
          height: 'auto',
          maxHeight: `${popPos.maxHeight}px`,
          overflowY: 'auto',
          boxSizing: 'border-box',
          zIndex: 9999,
          background: 'var(--ui-bg-editor, var(--ui-bg-elevated, #12151a))',
          color: 'var(--ui-text-primary, #e6e8ec)',
          border: '1px solid var(--ui-stroke-secondary, rgba(128, 138, 152, 0.3))',
          borderRadius: '8px',
          boxShadow: '0 10px 30px rgba(0, 0, 0, 0.36)',
          padding: '10px 12px',
          fontFamily: 'var(--dt-font-sans, Inter, sans-serif)',
          fontSize: '12px',
        },
        children: popoverBody,
      }) : null,
    ],
  })
}

export default {
  id: 'agent-monitor',
  name: 'Agent Monitor',
  register(ctx) {
    let disposed = false
    let pulseTimer = null
    let badgeTimer = null
    let lastBadgeFetchAt = 0
    let kanbanBadgeDisposer = null
    let lastKanbanBadgeSig = ''
    let pulseSeq = 0
    let badgeSeq = 0
    const notifiedApprovalIds = new Set()

    const getFocusedSessionId = () => {
      try {
        const st = host?.state
        if (!st) return ''
        return (
          (st.focusedStoredSessionId && typeof st.focusedStoredSessionId.get === 'function' ? st.focusedStoredSessionId.get() : '') ||
          (st.focusedSessionId && typeof st.focusedSessionId.get === 'function' ? st.focusedSessionId.get() : '') ||
          (st.activeSessionId && typeof st.activeSessionId.get === 'function' ? st.activeSessionId.get() : '') ||
          ''
        )
      } catch {
        return ''
      }
    }

    const computeKanbanBadgeSig = () => {
      const map = $kanbanBadges.get()
      const tasks = map?.tasks || {}
      const keys = Object.keys(tasks).sort()
      const showKb = $pulse.get()?.uiPrefs?.showKanbanBadges !== false ? '1' : '0'
      const fx = Number(map?.usdToCny || $pulse.get()?.usdToCny || DEFAULT_USD_TO_CNY)
      const parts = [showKb, $currency.get(), $lang.get(), fx]
      for (const k of keys) {
        const t = tasks[k]
        parts.push(
          `${k}:${t.isChainRoot ? 1 : 0}:${Number(t.chainCostUsd || 0).toFixed(4)}:${Number(t.costUsd || 0).toFixed(4)}:${t.tokens || 0}:${t.childCount || 0}:${t.sessions || 0}:${t.apiCalls || 0}:${Number(t.cacheSavingsUsd || 0).toFixed(4)}`
        )
      }
      return parts.join('|')
    }

    const repaintKanbanBadges = (force = false) => {
      if (disposed || !KANBAN_CARD_AREAS?.badges) return
      const sig = computeKanbanBadgeSig()
      if (!force && sig === lastKanbanBadgeSig && kanbanBadgeDisposer) return
      lastKanbanBadgeSig = sig
      const prev = kanbanBadgeDisposer
      kanbanBadgeDisposer = null
      if (typeof prev === 'function') {
        try { prev() } catch {}
      }
      kanbanBadgeDisposer = ctx.register({
        id: 'kanban-cost-badges',
        area: KANBAN_CARD_AREAS.badges,
        data: { decorate: buildKanbanCardBadges },
      })
    }

    const pruneResolvedNotifiedIds = (activeItems) => {
      if (notifiedApprovalIds.size <= 200) return
      const activeSet = new Set()
      if (Array.isArray(activeItems)) {
        for (const item of activeItems) {
          const id = String(item?.id || item?.taskId || '')
          if (id) activeSet.add(id)
        }
      }
      for (const id of Array.from(notifiedApprovalIds)) {
        if (!activeSet.has(id)) {
          notifiedApprovalIds.delete(id)
        }
      }
    }

    const notifyPendingApprovals = (items, activeSnapshotItems = null) => {
      if (Array.isArray(items) && ctx?.os && typeof ctx.os.notify === 'function') {
        for (const item of items) {
          const id = String(item?.id || item?.taskId || '')
          if (!id || notifiedApprovalIds.has(id)) continue
          notifiedApprovalIds.add(id)
          try {
            const isMirror = item.kind === 'native_mirror' || item.readOnlyMirror === true || item.actionable === false
            const curLang = $lang.get()
            ctx.os.notify({
              title: isMirror ? tr('notifMirrorTitle', curLang) : tr('notifTitle', curLang),
              body: `[${item.workspace || 'shell'}] ${item.command || item.title || id}`,
              activate: ROUTE,
            })
          } catch {}
        }
      }
      if (notifiedApprovalIds.size > 200) {
        const currentPending = Array.isArray(activeSnapshotItems)
          ? activeSnapshotItems
          : [...($pulse.get()?.pendingApprovals || []), ...(Array.isArray(items) ? items : [])]
        pruneResolvedNotifiedIds(currentPending)
      }
    }

    const fetchPulse = async () => {
      if (disposed) return
      const seq = ++pulseSeq
      try {
        const sid = getFocusedSessionId()
        const sp = new URLSearchParams()
        if (sid) sp.set('sessionId', sid)
        sp.set('tzOffsetMin', String(new Date().getTimezoneOffset()))
        const res = await ctx.rest('/live-pulse?' + sp.toString())
        if (disposed || seq !== pulseSeq || !res || res.offline) return
        recordBackendMeta(res)
        const prevShowKb = $pulse.get()?.uiPrefs?.showKanbanBadges
        $pulseError.set(null)
        $pulse.set(res)
        const pendingList = Array.isArray(res.pendingApprovals) ? res.pendingApprovals : []
        if (pendingList.length > 0) {
          notifyPendingApprovals(pendingList, pendingList)
        } else {
          pruneResolvedNotifiedIds(pendingList)
        }
        if (prevShowKb !== res?.uiPrefs?.showKanbanBadges) {
          repaintKanbanBadges()
        }
      } catch (err) {
        if (disposed || seq !== pulseSeq) return
        const classified = classifyApiError(err, '/live-pulse')
        $pulseError.set(classified)
        // Graceful degradation when backend is older (404 on /live-pulse) but /query works
        if (classified.code === '404') {
          try {
            const fallback = await ctx.rest('/query?range=24h')
            if (disposed || seq !== pulseSeq || !fallback?.kpis) return
            recordBackendMeta(fallback)
            const fk = fallback.kpis
            $pulse.set({
              ok: true,
              degraded: true,
              usdToCny: fallback.usdToCny || DEFAULT_USD_TO_CNY,
              today: {
                costUsd: fk.totalCostUsd || 0,
                cacheSavingsUsd: fk.totalCacheSavingsUsd || 0,
                tokens: fk.totalTokens || 0,
                apiCalls: fk.totalTasks || 0,
                cacheHitPct: fk.cacheHitPct || fallback.funnel?.tokens?.cacheHitPct || 0,
                activeSessions: fk.activeSessions || fallback.funnel?.activeSessions || 0,
              },
              pendingApprovals: fallback.pendingApprovals || [],
              uiPrefs: { approvalMode: fallback.approvalMode || 'observe' },
            })
            return
          } catch {
            // both /live-pulse and /query failed -> mark offline
          }
        }
        if (disposed || seq !== pulseSeq) return
        $pulse.set(null)
      }
    }

    const fetchBadges = async (force = false) => {
      if (disposed) return
      const now = Date.now()
      if (!force && (now - lastBadgeFetchAt) < 3500) return
      lastBadgeFetchAt = now
      const seq = ++badgeSeq
      const [kbRes, sessRes] = await Promise.allSettled([
        ctx.rest('/badges/kanban'),
        ctx.rest('/badges/sessions?limit=200'),
      ])
      if (disposed || seq !== badgeSeq) return
      if (kbRes.status === 'fulfilled' && kbRes.value?.ok && kbRes.value.tasks) {
        $kanbanBadges.set(kbRes.value)
        repaintKanbanBadges()
      }
      if (sessRes.status === 'fulfilled' && sessRes.value?.ok && sessRes.value.sessions) {
        $sessionBadges.set(sessRes.value)
      }
    }

    const schedulePulseRefresh = (delayMs = 350, includeBadges = false) => {
      if (disposed) return
      if (pulseTimer) clearTimeout(pulseTimer)
      pulseTimer = setTimeout(() => {
        pulseTimer = null
        void fetchPulse()
        $liveEventTick.set($liveEventTick.get() + 1)
      }, delayMs)
      if (includeBadges) {
        if (badgeTimer) clearTimeout(badgeTimer)
        badgeTimer = setTimeout(() => {
          badgeTimer = null
          void fetchBadges(false)
        }, Math.max(delayMs + 400, 1000))
      }
    }

    const refreshAllNow = (forceBadges = true) => {
      void fetchPulse()
      void fetchBadges(forceBadges)
      $liveEventTick.set($liveEventTick.get() + 1)
      bumpFacetsEventTick(true)
    }

    // Core page & sidebar navigation
    const regs = [
      { id: 'page', area: ROUTES_AREA, data: { path: ROUTE }, render: () => jsx(AgentMonitorPage, { ctx }) },
      { id: 'nav', area: SIDEBAR_NAV_AREA, data: { path: ROUTE, label: 'Agent Monitor', codicon: 'pulse' } },
    ]

    // Statusbar live cost & approval chip
    if (STATUSBAR_AREAS?.right) {
      regs.push({
        id: 'statusbar-chip',
        area: STATUSBAR_AREAS.right,
        order: 118,
        render: () => jsx(AgentMonitorStatusChip, { ctx, onRefreshAll: refreshAllNow }),
      })
    }

    // Sidebar session row trailing cost tag
    if (SESSION_ROW_AREAS?.trailing) {
      regs.push({
        id: 'session-cost-tag',
        area: SESSION_ROW_AREAS.trailing,
        data: {
          render: ({ sessionId }) => jsx(AgentMonitorSessionTag, { sessionId }),
        },
      })
    }

    ctx.registerMany(regs)

    // ⌘K Command Palette shortcuts (localized & re-registered cleanly on $lang switch)
    let paletteDisposer = null
    const registerPaletteCommands = () => {
      if (disposed || !PALETTE_AREA) return
      const prev = paletteDisposer
      paletteDisposer = null
      if (typeof prev === 'function') {
        try { prev() } catch {}
      }
      const l = $lang.get()
      const paletteItems = [
        {
          id: 'cmd-open-hud',
          area: PALETTE_AREA,
          data: {
            id: 'agent-monitor.open-hud',
            label: tr('cmdOpenHud', l),
            keywords: ['agent', 'monitor', 'hud', 'telemetry', 'tokens'],
            run: () => {
              $requestedView.set('hud')
              host?.navigate?.(ROUTE)
            },
          },
        },
        {
          id: 'cmd-open-cost',
          area: PALETTE_AREA,
          data: {
            id: 'agent-monitor.open-cost',
            label: tr('cmdOpenCost', l),
            keywords: ['agent', 'monitor', 'cost', 'ledger', 'billing', 'kanban'],
            run: () => {
              $requestedView.set('cost')
              host?.navigate?.(ROUTE)
            },
          },
        },
        {
          id: 'cmd-open-settings',
          area: PALETTE_AREA,
          data: {
            id: 'agent-monitor.open-settings',
            label: tr('cmdOpenSettings', l),
            keywords: ['agent', 'monitor', 'settings', 'config', 'pricing', 'guard', 'approval'],
            run: () => {
              $requestedView.set('settings')
              host?.navigate?.(ROUTE)
            },
          },
        },
        {
          id: 'cmd-toggle-currency',
          area: PALETTE_AREA,
          data: {
            id: 'agent-monitor.toggle-currency',
            label: tr('cmdToggleCurrency', l),
            keywords: ['agent', 'monitor', 'currency', 'usd', 'cny'],
            run: () => {
              toggleSharedCurrency()
              host?.notify?.({
                kind: 'info',
                title: 'Agent Monitor',
                message: tr('sbCurrencySwitched', $lang.get(), { cur: $currency.get() }),
              })
            },
          },
        },
        {
          id: 'cmd-toggle-lang',
          area: PALETTE_AREA,
          data: {
            id: 'agent-monitor.toggle-lang',
            label: tr('cmdToggleLang', l),
            keywords: ['agent', 'monitor', 'language', 'i18n', 'en', 'zh', 'chinese', 'english'],
            run: () => {
              toggleSharedLang()
              host?.notify?.({
                kind: 'info',
                title: 'Agent Monitor',
                message: tr('sbLangSwitched', $lang.get(), { lang: $lang.get().toUpperCase() }),
              })
            },
          },
        },
        {
          id: 'cmd-sync-hermes',
          area: PALETTE_AREA,
          data: {
            id: 'agent-monitor.sync-hermes',
            label: tr('cmdSyncHermes', l),
            keywords: ['agent', 'monitor', 'refresh', 'sync', 'kanban'],
            run: async () => {
              try {
                const out = await ctx.rest('/admin/import/hermes', { method: 'POST', body: {} })
                refreshAllNow(true)
                const curLang = $lang.get()
                host?.notify?.({
                  kind: out?.ok ? 'success' : 'warning',
                  title: 'Agent Monitor',
                  message: out?.ok
                    ? tr('sbRefreshedMsg', curLang, { calls: formatCount(out.importedApiCalls || 0), ms: out.durationMs || 0 })
                    : tr('sbRefreshDone', curLang),
                })
              } catch (err) {
                host?.notifyError?.(err, tr('sbSyncFailed', $lang.get()))
              }
            },
          },
        },
      ]
      const disposers = paletteItems.map(item => ctx.register(item))
      paletteDisposer = () => {
        for (const d of disposers) {
          if (typeof d === 'function') {
            try { d() } catch {}
          }
        }
      }
    }

    registerPaletteCommands()
    repaintKanbanBadges()

    // Re-paint Kanban badges & re-localize palette automatically whenever currency or language changes
    const unsubCurrency = typeof $currency.listen === 'function'
      ? $currency.listen(() => repaintKanbanBadges())
      : null
    const unsubLang = typeof $lang.listen === 'function'
      ? $lang.listen(() => {
          repaintKanbanBadges()
          registerPaletteCommands()
        })
      : null

    // Track focused session switches so Statusbar chip updates session cost live
    const unsubFocus = []
    for (const stAtom of [host?.state?.focusedStoredSessionId, host?.state?.focusedSessionId, host?.state?.activeSessionId]) {
      if (stAtom && typeof stAtom.listen === 'function') {
        unsubFocus.push(stAtom.listen(() => schedulePulseRefresh(150, false)))
      }
    }

    // Real-time event bridge subscriptions (plugin events + native Hermes turn/tool lifecycle)
    const onEvt = typeof ctx.onEvent === 'function'
      ? ctx.onEvent.bind(ctx)
      : (typeof host?.onEvent === 'function' ? host.onEvent.bind(host) : null)

    const eventDisposers = []
    if (onEvt) {
      let subscribedOk = true
      const subscriptions = [
        ['plugin.agent-monitor.telemetry.updated', () => schedulePulseRefresh(300, true)],
        ['plugin.agent-monitor.approval.pending', (evt) => {
          const p = evt?.payload || evt || {}
          const curProf = $pulse.get()?.activeProfile
          const evtProf = p.profile
          if (p.taskId && (!curProf || !evtProf || String(evtProf).toLowerCase() === String(curProf).toLowerCase())) {
            notifyPendingApprovals([p])
          }
          schedulePulseRefresh(60, false)
        }],
        ['plugin.agent-monitor.approval.decided', () => schedulePulseRefresh(60, false)],
        ['plugin.agent-monitor.settings.changed', () => {
          bumpSettingsChangedTick()
          refreshAllNow(true)
        }],
        ['message.complete', () => {
          schedulePulseRefresh(500, true)
          bumpFacetsEventTick(false)
        }],
        ['turn.complete', () => {
          schedulePulseRefresh(500, true)
          bumpFacetsEventTick(false)
        }],
        ['tool.complete', () => schedulePulseRefresh(700, false)],
      ]
      try {
        for (const [evtName, handler] of subscriptions) {
          const disp = onEvt(evtName, handler)
          eventDisposers.push(disp)
        }
      } catch {
        subscribedOk = false
      }
      $livePushConnected.set(subscribedOk && eventDisposers.length > 0)
    } else {
      $livePushConnected.set(false)
    }

    // Initial hydration + visibility-aware calm fallback intervals
    void fetchPulse()
    void fetchBadges(true)
    const setInt = typeof ctx.setInterval === 'function' ? ctx.setInterval.bind(ctx) : setInterval
    const pulsePollHandle = setInt(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      void fetchPulse()
    }, PULSE_FALLBACK_MS)
    const badgePollHandle = setInt(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      void fetchBadges(false)
    }, BADGE_FALLBACK_MS)

    let hiddenAt = 0
    const onVisibilityChange = () => {
      if (typeof document === 'undefined' || disposed) return
      if (document.hidden) {
        hiddenAt = Date.now()
      } else if (hiddenAt > 0 && (Date.now() - hiddenAt) > 5000) {
        hiddenAt = 0
        schedulePulseRefresh(250, true)
      }
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange)
    }

    if (typeof ctx.onDispose === 'function') {
      ctx.onDispose(() => {
        disposed = true
        if (pulseTimer) clearTimeout(pulseTimer)
        if (badgeTimer) clearTimeout(badgeTimer)
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', onVisibilityChange)
        }
        if (typeof ctx.setInterval !== 'function') {
          clearInterval(pulsePollHandle)
          clearInterval(badgePollHandle)
        }
        if (typeof unsubCurrency === 'function') unsubCurrency()
        if (typeof unsubLang === 'function') unsubLang()
        for (const fn of unsubFocus) {
          if (typeof fn === 'function') fn()
        }
        for (const d of eventDisposers) {
          if (typeof d === 'function') d()
        }
        if (typeof paletteDisposer === 'function') {
          try { paletteDisposer() } catch {}
          paletteDisposer = null
        }
        if (typeof kanbanBadgeDisposer === 'function') {
          kanbanBadgeDisposer()
          kanbanBadgeDisposer = null
        }
        $livePushConnected.set(false)
        if (typeof document !== 'undefined') {
          _amStyleMountCount = 0
          const el = document.getElementById(STYLE_ID)
          if (el) el.remove()
        }
        cleanupColorProbe()
      })
    }
  }
}
