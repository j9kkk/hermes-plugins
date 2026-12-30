// ---------------------------------------------------------------------------
// Cost Ledger Dimension Tabs: Projects, Profiles, Sessions (with Diagnostic Hints)
// ---------------------------------------------------------------------------
function ProjectsTable({
  currency,
  lang,
  fx,
  setFilters,
  state,
  costProjects,
  onRetry,
}) {
  if (state?.status === 'loading' && !costProjects) {
    return jsx(PanelState, { status: 'loading', lang })
  }
  if (state?.status === 'error' && !costProjects) {
    return jsx(PanelState, { status: 'error', error: state.error, onRetry, lang })
  }
  const rows = costProjects?.projects || []
  if (rows.length === 0) {
    return jsx(PanelState, { status: 'empty', emptyText: tr('noProjectsData', lang), lang })
  }
  return jsx('div', {
    style: { overflow: 'auto', flex: 1 },
    children: jsxs('table', {
      className: 'am-table',
      children: [
        jsx('thead', {
          children: jsxs('tr', {
            children: [
              jsx('th', { children: tr('thProject', lang) }),
              jsx('th', { className: 'am-num', children: tr('thTotalCost', lang) }),
              jsx('th', { className: 'am-num', children: tr('thShare', lang) }),
              jsx('th', { className: 'am-num', children: tr('thCacheSaved', lang) }),
              jsx('th', { className: 'am-num', children: tr('thKanbanChains', lang) }),
              jsx('th', { className: 'am-num', children: tr('thDirectChat', lang) }),
              jsx('th', { className: 'am-num', children: tr('thCallsTokens', lang) }),
              jsx('th', { children: tr('thTopModel', lang) })
            ]
          })
        }),
        jsx('tbody', {
          children: rows.map(p => {
            const pKey = p.project || p.workspace
            const pLabel = p.displayName || formatWorkspaceLabel(pKey, lang)
            const pTitle = [
              pLabel !== pKey ? `${pLabel} (${pKey})` : pKey,
              p.primaryPath || '',
              p.profiles?.length ? `Profiles (${p.profiles.length}): ${p.profiles.join(', ')}` : '',
            ].filter(Boolean).join(' · ')
            return jsxs('tr', {
              className: 'am-click',
              role: 'button',
              tabIndex: 0,
              title: pTitle,
              onClick: () => setFilters(prev => ({ ...prev, workspace: prev.workspace === pKey ? '' : pKey })),
              onKeyDown: onKeyActivate(() => setFilters(prev => ({ ...prev, workspace: prev.workspace === pKey ? '' : pKey }))),
              children: [
                jsxs('td', { children: [jsx('strong', { children: pLabel }), jsx('span', { className: 'am-mono', children: ` (${p.sessions} ${tr('sessUnitShort', lang)})` })] }),
                jsx('td', { className: 'am-num am-orange', children: jsx('strong', { children: formatMoney(p.costUsd, currency, fx) }) }),
                jsx('td', { className: 'am-num', children: `${p.sharePct}%` }),
                jsx('td', { className: 'am-num am-green', children: formatMoney(p.cacheSavingsUsd, currency, fx) }),
                jsx('td', { className: 'am-num', children: `${formatMoney(p.kanbanCostUsd, currency, fx)} (${p.kanbanChains})` }),
                jsx('td', { className: 'am-num', children: formatMoney(p.directCostUsd, currency, fx) }),
                jsx('td', { className: 'am-num', children: `${formatCount(p.apiCalls)} / ${formatCount(p.tokens, { unit: 'tok' })}` }),
                jsx('td', { children: jsx('span', { className: 'am-chip', children: p.topModel }) })
              ]
            }, pKey)
          })
        })
      ]
    })
  })
}

function ProfilesTable({
  currency,
  lang,
  fx,
  setFilters,
  state,
  costProfiles,
  costSummary,
  onRetry,
}) {
  if (state?.status === 'loading' && !costProfiles) {
    return jsx(PanelState, { status: 'loading', lang })
  }
  const rows = costProfiles?.profiles || costSummary?.byAgent || []
  if (state?.status === 'error' && rows.length === 0) {
    return jsx(PanelState, { status: 'error', error: state.error, onRetry, lang })
  }
  if (rows.length === 0) {
    return jsx(PanelState, { status: 'empty', emptyText: tr('noProfilesData', lang), lang })
  }
  return jsx('div', {
    style: { overflow: 'auto', flex: 1 },
    children: jsxs('table', {
      className: 'am-table',
      children: [
        jsx('thead', {
          children: jsxs('tr', {
            children: [
              jsx('th', { children: tr('thProfile', lang) }),
              jsx('th', { className: 'am-num', children: tr('thTotalCost', lang) }),
              jsx('th', { className: 'am-num', children: tr('thShare', lang) }),
              jsx('th', { className: 'am-num', children: tr('thCacheSaved', lang) }),
              jsx('th', { className: 'am-num', children: tr('thProjectCost', lang) }),
              jsx('th', { className: 'am-num', children: tr('thGeneralCost', lang) }),
              jsx('th', { className: 'am-num', children: tr('thCallsTokens', lang) }),
              jsx('th', { children: tr('thTopModel', lang) }),
              jsx('th', { children: tr('thTopProjects', lang) })
            ]
          })
        }),
        jsx('tbody', {
          children: rows.map(pr => {
            const agentKey = pr.agent
            const profName = pr.profile || (String(agentKey || '').startsWith('hermes:') ? String(agentKey).slice(7) : agentKey)
            const topProjs = pr.topProjects || []
            return jsxs('tr', {
              className: 'am-click',
              role: 'button',
              tabIndex: 0,
              title: `${agentKey} · ${tr('avgPerSession', lang)} ${formatMoney(pr.avgCostPerSessionUsd || 0, currency, fx)}`,
              onClick: () => setFilters(prev => ({ ...prev, agent: prev.agent === agentKey ? '' : agentKey })),
              onKeyDown: onKeyActivate(() => setFilters(prev => ({ ...prev, agent: prev.agent === agentKey ? '' : agentKey }))),
              children: [
                jsxs('td', { children: [jsx('strong', { children: profName }), jsx('span', { className: 'am-mono', children: ` (${pr.sessions || 0} ${tr('sessUnitShort', lang)})` })] }),
                jsx('td', { className: 'am-num am-orange', children: jsx('strong', { children: formatMoney(pr.costUsd, currency, fx) }) }),
                jsx('td', { className: 'am-num', children: `${pr.sharePct ?? 0}%` }),
                jsx('td', { className: 'am-num am-green', children: formatMoney(pr.cacheSavingsUsd, currency, fx) }),
                jsx('td', { className: 'am-num', children: `${formatMoney(pr.projectCostUsd || 0, currency, fx)} (${pr.projectCount || 0})` }),
                jsx('td', { className: 'am-num', children: formatMoney(pr.generalCostUsd || 0, currency, fx) }),
                jsx('td', { className: 'am-num', children: `${formatCount(pr.apiCalls)} / ${formatCount(pr.tokens, { unit: 'tok' })}` }),
                jsx('td', { children: jsx('span', { className: 'am-chip', children: pr.topModel || '-' }) }),
                jsx('td', {
                  children: topProjs.length > 0
                    ? jsx('div', {
                        style: { display: 'flex', gap: 4, flexWrap: 'wrap' },
                        children: topProjs.map(tp =>
                          jsx('span', {
                            className: 'am-chip',
                            role: 'button',
                            tabIndex: 0,
                            style: { cursor: 'pointer' },
                            title: `${tp.displayName} · ${tr('clickToFilter', lang)}`,
                            onClick: e => {
                              e.stopPropagation()
                              setFilters(prev => ({ ...prev, workspace: prev.workspace === tp.project ? '' : tp.project }))
                            },
                            onKeyDown: onKeyActivate(e => {
                              e.stopPropagation()
                              setFilters(prev => ({ ...prev, workspace: prev.workspace === tp.project ? '' : tp.project }))
                            }),
                            children: `${tp.displayName} ${formatMoney(tp.costUsd, currency, fx)}`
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
  })
}

function SessionsTable({
  currency,
  lang,
  fx,
  state,
  costSessions,
  sessionsOffset,
  setSessionsOffset,
  sessionHint = '',
  setSessionHint,
  excludeCron = false,
  setExcludeCron,
  onRetry,
  openSessionSafe,
  openSessionModal,
  jumpToWorkflow,
}) {
  const tableWrapRef = useRef(null)
  const isFetching = Boolean(state?.fetching || state?.status === 'loading')
  const sessList = costSessions?.sessions || []
  const rawDisplayedOffset = costSessions?.filters?.offset
  const displayedOffset = (rawDisplayedOffset !== undefined && rawDisplayedOffset !== null && Number.isFinite(Number(rawDisplayedOffset)))
    ? Math.max(0, Number(rawDisplayedOffset))
    : sessionsOffset

  useEffect(() => {
    if (tableWrapRef.current) tableWrapRef.current.scrollTop = 0
  }, [displayedOffset, sessionHint, excludeCron])

  const hintChips = [
    ['', tr('sessHintAll', lang)],
    ['longSession', tr('sessHintLong', lang)],
    ['lowCache', tr('sessHintLowCache', lang)],
  ]

  const toolbar = jsxs('div', {
    className: 'am-sess-toolbar',
    children: [
      jsx('div', {
        style: { display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' },
        children: hintChips.map(([id, label]) =>
          jsx('button', {
            type: 'button',
            className: `am-btn ${sessionHint === id ? 'active' : ''}`,
            onClick: () => {
              if (typeof setSessionHint === 'function') setSessionHint(id)
              if (typeof setSessionsOffset === 'function') setSessionsOffset(0)
            },
            children: label
          }, id || 'all')
        )
      }),
      jsxs('label', {
        style: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--am-text-2)', cursor: 'pointer' },
        children: [
          jsx('input', {
            type: 'checkbox',
            checked: Boolean(excludeCron),
            onChange: e => {
              if (typeof setExcludeCron === 'function') setExcludeCron(Boolean(e.target.checked))
              if (typeof setSessionsOffset === 'function') setSessionsOffset(0)
            }
          }),
          jsx('span', { children: tr('excludeCronLabel', lang) })
        ]
      })
    ]
  })

  if (state?.status === 'loading' && !costSessions) {
    return jsxs('div', {
      style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 },
      children: [toolbar, jsx(PanelState, { status: 'loading', lang })]
    })
  }
  if (state?.status === 'error' && !costSessions) {
    return jsxs('div', {
      style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 },
      children: [toolbar, jsx(PanelState, { status: 'error', error: state.error, onRetry, lang })]
    })
  }
  const totalSess = Number(costSessions?.total ?? sessList.length)
  const hasMoreSess = Boolean(costSessions?.hasMore ?? (displayedOffset + sessList.length < totalSess))
  const pageFrom = sessList.length > 0 ? displayedOffset + 1 : 0
  const pageTo = Math.min(totalSess, displayedOffset + sessList.length)
  const pagerEl = totalSess > SESSIONS_PAGE_SIZE || sessionsOffset > 0 || displayedOffset > 0 ? jsxs('div', {
    style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingTop: 6, borderTop: '1px solid var(--am-border)', flexShrink: 0 },
    children: [
      jsxs('span', {
        className: 'am-mono',
        style: { display: 'inline-flex', alignItems: 'center', gap: 8 },
        children: [
          tr('sessionsPageRange', lang, { from: pageFrom, to: pageTo, total: totalSess }),
          isFetching ? jsx('span', { className: 'am-chip', children: tr('pageLoadingTag', lang) }) : null
        ]
      }),
      jsxs('div', {
        style: { display: 'flex', gap: 6 },
        children: [
          jsx('button', {
            type: 'button',
            className: 'am-btn',
            disabled: (sessionsOffset <= 0 && displayedOffset <= 0) || isFetching,
            onClick: () => setSessionsOffset(prev => Math.max(0, prev - SESSIONS_PAGE_SIZE)),
            children: tr('prevPageBtn', lang)
          }),
          jsx('button', {
            type: 'button',
            className: 'am-btn',
            disabled: !hasMoreSess || isFetching,
            onClick: () => setSessionsOffset(prev => prev + SESSIONS_PAGE_SIZE),
            children: tr('nextPageBtn', lang)
          })
        ]
      })
    ]
  }) : null

  if (sessList.length === 0) {
    return jsxs('div', {
      style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: 6 },
      children: [toolbar, jsx(PanelState, { status: 'empty', emptyText: tr('noSessionsData', lang), lang }), pagerEl]
    })
  }

  return jsxs('div', {
    style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: 6 },
    children: [
      toolbar,
      jsx('div', {
        ref: tableWrapRef,
        className: isFetching ? 'am-table-fetching' : undefined,
        style: { overflow: 'auto', flex: 1 },
        children: jsxs('table', {
          className: 'am-table',
          children: [
            jsx('thead', {
              children: jsxs('tr', {
                children: [
                  jsx('th', { children: tr('thSessionTitle', lang) }),
                  jsx('th', { children: tr('thProjectRole', lang) }),
                  jsx('th', { children: tr('thKanbanCard', lang) }),
                  jsx('th', { className: 'am-num', children: tr('thTreeCost', lang) }),
                  jsx('th', { className: 'am-num', children: tr('thDirectSessionCost', lang) }),
                  jsx('th', { className: 'am-num', title: tr('sessCacheColTip', lang), children: tr('thTokensCalls', lang) }),
                  jsx('th', { className: 'am-num', children: tr('thActions', lang) })
                ]
              })
            }),
            jsx('tbody', {
              children: sessList.map(s => {
                const cleanTitle = sanitizeDisplayTitle(s.title || s.sessionId)
                const hints = Array.isArray(s.hints) ? s.hints : []
                const profileTarget = s.profile || s.agent
                const hasCachePct = s.cachePct !== null && s.cachePct !== undefined
                const displayCachePct = hasCachePct
                  ? (hints.includes('lowCache') && Number(s.cachePct) >= 80 ? '79.9' : s.cachePct)
                  : null
                const lowCacheChipText = displayCachePct !== null ? `${displayCachePct}%` : '<80%'
                return jsxs('tr', {
                  children: [
                    jsxs('td', {
                      className: 'am-cell-title',
                      title: cleanTitle,
                      children: [
                        jsxs('div', {
                          style: { display: 'flex', alignItems: 'center', gap: 5 },
                          children: [
                            jsx('strong', { className: 'am-ellipsis', children: cleanTitle }),
                            hints.includes('longSession') ? jsx('span', { className: 'am-chip am-chip-warn', children: '≥60c' }) : null,
                            hints.includes('lowCache') ? jsx('span', { className: 'am-chip am-chip-err', children: lowCacheChipText }) : null,
                            s.channel === 'cron' ? jsx('span', { className: 'am-chip', children: 'cron' }) : null,
                          ]
                        }),
                        jsx('div', {
                          className: 'am-mono',
                          children: `${fmtTime(s.lastTs, true)}${s.subagentCount ? ` · +${s.subagentCount} ${tr('subUnitShort', lang)}` : ''}${displayCachePct !== null ? ` · ${tr('sessCacheShort', lang, { pct: displayCachePct })}` : ''}`
                        })
                      ]
                    }),
                    jsxs('td', { children: [jsx('span', { className: 'am-chip', children: formatWorkspaceLabel(s.workspace, lang) }), ' ', jsx('span', { className: 'am-mono', children: s.agent })] }),
                    jsx('td', {
                      children: s.kanbanTask
                        ? jsx('button', {
                            type: 'button',
                            className: 'am-chip',
                            style: { cursor: typeof jumpToWorkflow === 'function' ? 'pointer' : 'default' },
                            title: s.kanbanTask.title || s.kanbanTask.taskId,
                            onClick: () => {
                              if (typeof jumpToWorkflow === 'function') {
                                jumpToWorkflow({
                                  sourceKey: s.kanbanTask.sourceKey || '',
                                  board: s.kanbanTask.board || '',
                                  taskId: s.kanbanTask.taskId,
                                })
                              }
                            },
                            children: s.kanbanTask.taskId
                          })
                        : jsx('span', { className: 'am-mono', children: '—' })
                    }),
                    jsx('td', { className: 'am-num am-orange', children: jsx('strong', { children: formatMoney(s.treeCostUsd, currency, fx) }) }),
                    jsx('td', { className: 'am-num', children: formatMoney(s.directCostUsd, currency, fx) }),
                    jsx('td', { className: 'am-num', children: `${formatCount(s.tokens, { unit: 'tok' })} (${formatCount(s.apiCalls)}c)` }),
                    jsx('td', {
                      className: 'am-num',
                      children: jsxs('div', {
                        style: { display: 'inline-flex', gap: 4 },
                        children: [
                          jsx('button', { type: 'button', className: 'am-btn', onClick: () => openSessionSafe(s.sessionId, profileTarget), children: tr('openChat', lang) }),
                          jsx('button', { type: 'button', className: 'am-btn', onClick: () => openSessionModal(s.sessionId, profileTarget), children: tr('detailBtn', lang) })
                        ]
                      })
                    })
                  ]
                }, `${s.profile || ''}:${s.sessionId}:${s.agent || ''}`)
              })
            })
          ]
        })
      }),
      pagerEl
    ]
  })
}
