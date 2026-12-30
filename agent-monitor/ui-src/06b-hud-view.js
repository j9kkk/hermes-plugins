// ---------------------------------------------------------------------------
// Live HUD View (Worker, Throughput, 3D Funnel, Tasks, Traces, Heatmap, Sandbox)
// ---------------------------------------------------------------------------
function HudView({
  setView,
  setSettingsTab,
  openCostSessions,
  currency,
  lang,
  themeMode,
  fx,
  filters,
  setFilters,
  decidingTaskId,
  funnelMode,
  setFunnelMode,
  openSessionSafe,
  handleApproval,
  openSessionModal,
  snap,
  k,
  isHistory,
  pendingApproval,
  recentDone,
  funnelData,
  hudInitialLoading,
}) {
  const connPanelRef = useRef(null)
  const sandboxPanelRef = useRef(null)
  const focusPanel = (ref) => {
    const el = ref?.current
    if (!el) return
    try { el.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }) } catch {}
    if (el.classList) {
      el.classList.remove('am-panel-flash')
      void el.offsetWidth
      el.classList.add('am-panel-flash')
    }
  }

  return (
  hudInitialLoading
    ? jsx(PanelState, { status: 'loading', lang })
    : jsxs('div', {
        className: 'am-grid',
        children: [
          // WORKER CARD
          jsxs('div', {
            className: 'am-panel am-p-worker',
            children: [
              jsxs('div', {
                className: 'am-phead',
                children: [
                  jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), `${tr('workerLabel', lang)} · ${(snap?.host?.hostname || 'LOCAL').toUpperCase()}`] }),
                  jsx('span', { className: 'am-mono am-green', children: isHistory ? filters.range.toUpperCase() : tr('liveBadge', lang) })
                ]
              }),
              jsxs('div', {
                style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 4, flexWrap: 'wrap' },
                children: [
                  jsxs('div', {
                    style: { display: 'flex', alignItems: 'baseline', gap: 6 },
                    title: tr('hoursSavedTooltip', lang),
                    children: [
                      jsx('span', { className: 'am-orange', style: { fontFamily: 'var(--am-mono)', fontSize: 21, fontWeight: 800 }, children: `+${Number(k.hoursSaved || 0).toFixed(1)} h` }),
                      jsx('span', { className: 'am-mono', style: { fontSize: 9.5 }, children: tr('estHoursSaved', lang) })
                    ]
                  }),
                  jsx('span', { className: 'am-mono am-amber', children: `${formatMoney(k.totalCostUsd, currency, fx)} · ${tr('savedLabel', lang)} ${formatMoney(k.totalCacheSavingsUsd, currency, fx)}` })
                ]
              }),
              jsxs('div', {
                style: { display: 'flex', gap: 16, marginBottom: 4, fontFamily: 'var(--am-mono)' },
                children: [
                  jsxs('div', { children: [jsx('div', { className: 'am-kpi-l', children: tr('callsPerHr', lang) }), jsx('div', { style: { fontWeight: 700 }, children: formatCount(k.tasksPerHour) })] }),
                  jsxs('div', { children: [jsx('div', { className: 'am-kpi-l', children: tr('autoOk', lang) }), jsx('div', { className: 'am-orange', style: { fontWeight: 700 }, children: Number(k.autoRate ?? 100).toFixed(1) + '%' })] }),
                  jsxs('div', { children: [jsx('div', { className: 'am-kpi-l', children: tr('askedLabel', lang) }), jsx('div', { style: { fontWeight: 700 }, children: String(k.askedCount || 0) })] })
                ]
              }),
              jsx(WorkerSparkChart, {
                series: snap?.series,
                bucketMs: snap?.filters?.bucketMs,
                range: filters.range,
                currency,
                fx,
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
                  jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), tr('throughputTitle', lang)] }),
                  jsxs('span', {
                    className: 'am-mono',
                    style: { display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 },
                    children: [
                      `${tr('zRiskLabel', lang)} ${Number(k.zRisk || 0).toFixed(2)}`,
                      jsx('span', {
                        className: Number(k.zRisk || 0) >= 0.55 || Number(k.askedCount || 0) > 0 || Number(k.blockedSandbox || 0) > 0 ? 'am-chip am-chip-err' : 'am-chip am-chip-ok',
                        children: (!k.zone || k.zone === 'AUTO ZONE') ? tr('autoZoneBadge', lang) : k.zone
                      })
                    ]
                  })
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
                    themeMode,
                  }),
                  jsxs('div', {
                    style: { width: 96, borderLeft: '1px solid var(--am-border)', paddingLeft: 10, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', fontFamily: 'var(--am-mono)', flexShrink: 0 },
                    children: [
                      jsxs('div', { children: [jsx('div', { className: 'am-kpi-l', children: tr('autoAskLabel', lang) }), jsx('div', { className: 'am-orange', style: { fontSize: 13, fontWeight: 700 }, children: Number(k.autoRate ?? 100).toFixed(1) + '%' })] }),
                      jsxs('div', { children: [jsx('div', { className: 'am-kpi-l', children: tr('callsPerMinLabel', lang) }), jsx('div', { style: { fontSize: 13, fontWeight: 700 }, children: String(k.recentTasksPerMin || 0) })] }),
                      jsxs('div', { children: [jsx('div', { className: 'am-kpi-l', children: tr('avgLatLabel', lang) }), jsx('div', { style: { fontSize: 13, fontWeight: 700 }, children: formatLatency(k.avgLatencyMs) })] })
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
                    style: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 },
                    children: [
                      jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), tr('funnelTitle', lang)] }),
                      jsxs('div', {
                        className: 'am-ftabs',
                        role: 'tablist',
                        children: [
                          jsx('button', { type: 'button', role: 'tab', 'aria-selected': funnelMode === 'flow', className: funnelMode === 'flow' ? 'active' : '', onClick: () => setFunnelMode('flow'), children: tr('funnelFlow', lang) }),
                          jsx('button', { type: 'button', role: 'tab', 'aria-selected': funnelMode === 'tokens', className: funnelMode === 'tokens' ? 'active' : '', onClick: () => setFunnelMode('tokens'), children: tr('funnelTokens', lang) })
                        ]
                      })
                    ]
                  }),
                  jsx(FunnelSpinReadout, {
                    activeSessions: funnelData?.activeSessions ?? k.activeSessions ?? 0,
                    cacheHitPct: funnelData?.tokens?.cacheHitPct ?? k.cacheHitPct ?? 0,
                    toolsPerCall: funnelData?.toolsPerCall ?? 0,
                  })
                ]
              }),
              jsx(Funnel3D, {
                pendingApproval,
                decidingTaskId,
                onDecision: handleApproval,
                recentDone,
                funnel: funnelData,
                funnelMode,
                kpis: k,
                filters,
                currency,
                fx,
                onToggleWorkspace: ws => setFilters(prev => ({ ...prev, workspace: prev.workspace === ws ? '' : ws })),
                onToggleModel: m => setFilters(prev => ({ ...prev, model: prev.model === m ? '' : m })),
                onOpenSession: openSessionSafe,
                onOpenDetail: openSessionModal,
                onNavigateSessions: () => (openCostSessions ? openCostSessions() : setView('cost')),
                onFocusConnectors: () => focusPanel(connPanelRef),
                onFocusGuard: (hasGuardActivity) => {
                  if (hasGuardActivity) {
                    focusPanel(sandboxPanelRef)
                  } else {
                    setView('settings')
                    setSettingsTab('guard')
                  }
                },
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
                      jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), tr('liveTasksTitle', lang)] }),
                      (() => {
                        const mode = String(snap?.approvalMode || 'observe').toLowerCase()
                        const cls = mode === 'block' ? 'am-mono am-red' : mode === 'gate' ? 'am-mono am-amber' : 'am-mono am-green'
                        const lbl = mode === 'block' ? tr('guardBadgeBlock', lang) : mode === 'gate' ? tr('guardBadgeGate', lang) : tr('guardBadgeObserve', lang)
                        const openGuard = () => { setView('settings'); setSettingsTab('guard') }
                        return jsx('span', { className: cls, role: 'button', tabIndex: 0, style: { cursor: 'pointer', flexShrink: 0 }, onClick: openGuard, onKeyDown: onKeyActivate(openGuard), title: tr('settingsTabGuard', lang), children: lbl })
                      })()
                    ]
                  }),
                  jsxs('div', {
                    className: 'am-scroll',
                    children: (snap?.tasks || []).length > 0
                      ? [
                          ...(snap?.tasks || []).slice(0, 14).map(t => {
                            const isAsk = t.status === 'ASK'
                            const isActionableGate = isAsk && t.kind === 'gate' && t.actionable === true && Boolean(t.command)
                            const isNativeMirror = isAsk && !isActionableGate
                            const cleanTitle = sanitizeDisplayTitle(t.title)
                            const wsLabel = formatWorkspaceLabel(t.workspace, lang)
                            const auxCalls = Number(t.auxCalls || 0)
                            const auxTitle = Array.isArray(t.auxTasks) && t.auxTasks.length > 0 ? t.auxTasks.join(', ') : undefined
                            return jsxs('div', {
                              className: `am-task ${t.status}`,
                              children: [
                                jsxs('div', {
                                  style: { display: 'flex', justifyContent: 'space-between', gap: 6, fontFamily: 'var(--am-mono)', fontSize: 10 },
                                  children: [
                                    jsxs('div', {
                                      style: { display: 'flex', gap: 5, alignItems: 'center', minWidth: 0 },
                                      children: [
                                        jsx('span', { className: 'am-chip', children: wsLabel }),
                                        isNativeMirror ? jsx('span', { className: 'am-chip am-chip-warn', children: tr('nativeMirrorBadge', lang) }) : null,
                                        !isAsk && auxCalls > 0 ? jsx('span', { className: 'am-chip', title: auxTitle, children: tr('sessAuxBadge', lang, { n: auxCalls }) }) : null,
                                        !isAsk && t.windowClipped ? jsx('span', { className: 'am-chip am-chip-warn', title: tr('sessWindowClippedTip', lang, { allCost: formatMoney(t.allTimeCostUsd, currency, fx) }), children: tr('sessWindowClippedBadge', lang) }) : null,
                                        !isAsk && t.reasoningAnomaly ? jsx('span', { className: 'am-chip am-chip-warn', title: tr('sessReasoningAnomalyTip', lang), children: tr('sessReasoningAnomalyBadge', lang) }) : null,
                                        jsx('span', { className: 'am-mono am-ellipsis', children: `${t.agent} · ${fmtTime(t.ts, isHistory)}` })
                                      ]
                                    }),
                                    jsx('span', {
                                      className: 'am-mono',
                                      style: { flexShrink: 0, whiteSpace: 'nowrap' },
                                      children: jsxs(React.Fragment, {
                                        children: [
                                          jsx('strong', { className: 'am-orange', children: formatMoney(t.costUsd, currency, fx) }),
                                          ` · ${formatCount(t.tokens, { unit: 'tok' })}`
                                        ]
                                      })
                                    })
                                  ]
                                }),
                                isAsk && (t.command || t.title) ? jsx('pre', { className: 'am-cmd-exact', children: t.command || t.title }) : null,
                                jsxs('div', {
                                  style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 3 },
                                  children: [
                                    isAsk
                                      ? jsx('div', { className: isNativeMirror ? 'am-mirror-note' : 'am-mono', style: { minWidth: 0 }, children: isNativeMirror ? tr('nativeMirrorHint', lang) : tr('exactCommandLabel', lang) })
                                      : jsx('div', { className: 'am-ellipsis', style: { fontSize: 11, fontWeight: 500, minWidth: 0 }, title: cleanTitle, children: cleanTitle }),
                                    jsxs('div', {
                                      style: { display: 'flex', gap: 4, flexShrink: 0 },
                                      children: [
                                        isActionableGate ? jsx('button', { type: 'button', className: 'am-gbtn am-gbtn-ok', disabled: decidingTaskId === t.id, onClick: () => handleApproval(t.id, 'approve'), children: decidingTaskId === t.id ? '...' : tr('approvePass', lang) }) : null,
                                        isActionableGate ? jsx('button', { type: 'button', className: 'am-gbtn am-gbtn-no', disabled: decidingTaskId === t.id, onClick: () => handleApproval(t.id, 'deny'), children: decidingTaskId === t.id ? '...' : tr('denyBlock', lang) }) : null,
                                        t.sessionId ? jsx('button', { type: 'button', className: 'am-btn', onClick: () => openSessionSafe(t.sessionId, t.agent), title: tr('openInHermes', lang), children: tr('openChat', lang) }) : null,
                                        t.sessionId ? jsx('button', { type: 'button', className: 'am-btn', onClick: () => openSessionModal(t.sessionId, t.agent), children: tr('detailBtn', lang) }) : null
                                      ]
                                    })
                                  ]
                                })
                              ]
                            }, t.id)
                          }),
                          (() => {
                            const totalTasksCount = Number(snap?.tasksTotal ?? snap?.tasks?.length ?? 0)
                            const shownTasksCount = Math.min(14, (snap?.tasks || []).length)
                            return totalTasksCount > shownTasksCount
                              ? jsx('div', { className: 'am-mono', style: { textAlign: 'center', padding: '4px 0', fontSize: 9.5 }, children: tr('showingTopOf', lang, { shown: shownTasksCount, total: totalTasksCount }) }, 'tasks-trunc')
                              : null
                          })()
                        ]
                      : [jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('noTasksData', lang), lang }, 'tasks-empty')]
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
                      jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), tr('modelMixTitle', lang)] }),
                      jsx('span', { className: 'am-mono', children: tr('tokensAndCost', lang) })
                    ]
                  }),
                  jsx('div', {
                    className: 'am-scroll',
                    style: { display: 'flex', flexDirection: 'column', gap: 5, flex: 1, justifyContent: (snap?.providerMix?.length || 0) <= 5 ? 'center' : 'flex-start', fontFamily: 'var(--am-mono)', fontSize: 10 },
                    children: (snap?.providerMix || []).length > 0
                      ? (snap?.providerMix || []).map(p => {
                          const isActive = filters.provider === p.name
                          return jsxs('div', {
                            className: `am-prov-row ${isActive ? 'active' : ''}`,
                            role: 'button',
                            tabIndex: 0,
                            onClick: () => setFilters(prev => ({ ...prev, provider: prev.provider === p.name ? '' : p.name })),
                            onKeyDown: onKeyActivate(() => setFilters(prev => ({ ...prev, provider: prev.provider === p.name ? '' : p.name }))),
                            title: `${p.name} · ${formatCount(p.tokens, { unit: 'tok' })} (${p.pct}%) · ${formatMoney(p.costUsd || 0, currency, fx)}${p.costPct != null ? ` (${p.costPct}%)` : ''}`,
                            children: [
                              jsx('span', { className: 'am-ellipsis', style: { fontWeight: isActive ? 700 : 500 }, children: p.name }),
                              jsx('div', {
                                className: 'am-bar-track',
                                children: jsx('div', { style: { height: '100%', borderRadius: 3, width: `${Math.max(p.pct, p.tokens > 0 ? 4 : 0)}%`, background: getProviderColor(p.name, themeMode) } })
                              }),
                              jsx('span', { className: 'am-num', children: `${p.pct}%` }),
                              jsx('span', { className: 'am-num am-orange', children: formatMoney(p.costUsd || 0, currency, fx) })
                            ]
                          }, p.name)
                        })
                      : jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('noProviderData', lang), lang })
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
                  jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), tr('decisionTraceTitle', lang)] }),
                  jsx('span', { className: 'am-mono am-green', children: isHistory ? filters.range.toUpperCase() : tr('liveBadge', lang) })
                ]
              }),
              jsxs('div', {
                className: 'am-scroll',
                style: { fontFamily: 'var(--am-mono)', fontSize: 10 },
                children: (snap?.traces || []).length > 0
                  ? [
                      ...(snap?.traces || []).slice(0, 16).map(trItem =>
                        jsxs('div', {
                          style: { display: 'grid', gridTemplateColumns: '68px 42px 1fr', gap: 6 },
                          children: [
                            jsx('span', { className: 'am-mono', children: fmtTime(trItem.ts, isHistory) }),
                            jsx('span', { className: trItem.action === 'lock' || trItem.action === 'ask' ? 'am-red' : 'am-orange', style: { fontWeight: 700 }, children: trItem.action }),
                            jsx('span', { className: 'am-ellipsis', style: { color: 'var(--am-text-2)' }, title: trItem.message, children: trItem.message })
                          ]
                        }, trItem.id)
                      ),
                      (snap?.traces?.length || 0) > 16
                        ? jsx('div', { className: 'am-mono', style: { textAlign: 'center', padding: '3px 0', fontSize: 9.5 }, children: tr('showingTopOf', lang, { shown: 16, total: snap.traces.length }) }, 'tr-trunc')
                        : null
                    ]
                  : [jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('noTracesData', lang), lang }, 'traces-empty')]
              })
            ]
          }),

          // CONNECTOR HEATMAP
          jsxs('div', {
            ref: connPanelRef,
            className: 'am-panel am-p-conn',
            children: [
              jsxs('div', {
                className: 'am-phead',
                children: [
                  jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), tr('connectorCallsTitle', lang)] }),
                  jsx('span', { className: 'am-mono', children: `${k.activeApps || 0}/${k.totalConnectors || 0} ${tr('appsUnit', lang)}` })
                ]
              }),
              jsx(ConnectorHeatmapChart, {
                heatmap: snap?.heatmap,
                range: filters.range,
                themeMode,
              }),
              jsxs('div', {
                className: 'am-mono',
                style: { display: 'flex', justifyContent: 'space-between', marginTop: 5, paddingTop: 4, borderTop: '1px solid var(--am-border)' },
                children: [
                  jsx('span', { children: `${tr('callsPerMinShort', lang)}: ${k.connCallsPerMin || 0}` }),
                  jsx('span', { children: `${tr('avgLatShort', lang)}: ${formatLatency(k.connAvgLatencyMs)}` })
                ]
              })
            ]
          }),

          // SANDBOX AUDIT
          jsxs('div', {
            ref: sandboxPanelRef,
            className: 'am-panel am-p-sb',
            children: [
              jsxs('div', {
                className: 'am-phead',
                children: [
                  jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), tr('sandboxAuditTitle', lang)] }),
                  jsx('span', { className: 'am-mono am-red', children: tr('blockedCountBadge', lang, { n: k.blockedSandbox || 0 }) })
                ]
              }),
              jsxs('div', {
                className: 'am-scroll',
                style: { fontFamily: 'var(--am-mono)', fontSize: 10 },
                children: (snap?.sandboxLogs || []).length > 0
                  ? [
                      ...(snap?.sandboxLogs || []).slice(0, 12).map(sb =>
                        jsxs('div', {
                          style: { display: 'flex', justifyContent: 'space-between', gap: 8 },
                          children: [
                            jsx('span', { className: 'am-ellipsis', style: { color: 'var(--am-text-2)' }, title: sb.command, children: '$ ' + sb.command }),
                            jsx('span', { className: sb.verdict === 'BLOCKED' ? 'am-red' : sb.verdict === 'SBOX' ? 'am-amber' : 'am-green', style: { fontWeight: 700, flexShrink: 0 }, children: sb.verdict })
                          ]
                        }, sb.id)
                      ),
                      (snap?.sandboxLogs?.length || 0) > 12
                        ? jsx('div', { className: 'am-mono', style: { textAlign: 'center', padding: '3px 0', fontSize: 9.5 }, children: tr('showingTopOf', lang, { shown: 12, total: snap.sandboxLogs.length }) }, 'sb-trunc')
                        : null
                    ]
                  : [jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('noSandboxData', lang), lang }, 'sb-empty')]
              })
            ]
          })
        ]
      })
  )
}
