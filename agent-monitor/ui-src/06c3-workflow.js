// ---------------------------------------------------------------------------
// Multi-Bot Workflow Attribution: Master List & In-Place Full-Width Detail
// ---------------------------------------------------------------------------
const WORKFLOW_SORT_OPTIONS = [
  { id: 'rework', labelKey: 'wfSortRework' },
  { id: 'cost', labelKey: 'wfSortCost' },
  { id: 'rejections', labelKey: 'wfSortRejections' },
  { id: 'recent', labelKey: 'wfSortRecent' },
]

// Explicit literal i18n map covering all backend attributionStatus enum values
const RUN_ATTR_STATUS_META = {
  direct: { labelKey: 'wfAttrDirect', cls: 'am-chip am-chip-ok' },
  shared: { labelKey: 'wfAttrShared', cls: 'am-chip' },
  inherited: { labelKey: 'wfAttrInherited', cls: 'am-chip' },
  weak_workspace: { labelKey: 'wfAttrWeak', cls: 'am-chip' },
  local_free: { labelKey: 'wfAttrLocalFree', cls: 'am-chip' },
  unpriced: { labelKey: 'wfAttrUnpriced', cls: 'am-chip am-chip-warn' },
  profile_excluded: { labelKey: 'wfAttrExcluded', cls: 'am-chip am-chip-warn' },
  unresolved: { labelKey: 'wfAttrUnattributed', cls: 'am-chip' },
  unattributed: { labelKey: 'wfAttrUnattributed', cls: 'am-chip' },
}

function WorkflowTable({
  currency,
  lang,
  fx,
  workflowsState,
  workflowsData,
  workflowSort = 'rework',
  setWorkflowSort,
  workflowsOffset = 0,
  setWorkflowsOffset,
  onRetry,
  onSelectWorkflow,
}) {
  const tableWrapRef = useRef(null)
  const isFetching = Boolean(workflowsState?.fetching || workflowsState?.status === 'loading')
  const rows = workflowsData?.workflows || []
  const rawDisplayedOffset = workflowsData?.filters?.offset
  const displayedOffset = (rawDisplayedOffset !== undefined && rawDisplayedOffset !== null && Number.isFinite(Number(rawDisplayedOffset)))
    ? Math.max(0, Number(rawDisplayedOffset))
    : workflowsOffset

  useEffect(() => {
    if (tableWrapRef.current) tableWrapRef.current.scrollTop = 0
  }, [displayedOffset, workflowSort])

  const toolbar = jsxs('div', {
    className: 'am-wf-toolbar',
    children: [
      jsx('div', {
        style: { display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' },
        children: WORKFLOW_SORT_OPTIONS.map(opt =>
          jsx('button', {
            type: 'button',
            className: `am-btn ${workflowSort === opt.id ? 'active' : ''}`,
            onClick: () => {
              if (typeof setWorkflowSort === 'function') setWorkflowSort(opt.id)
              if (typeof setWorkflowsOffset === 'function') setWorkflowsOffset(0)
            },
            children: tr(opt.labelKey, lang)
          }, opt.id)
        )
      }),
      workflowsData?.evidenceSummary ? jsx('span', {
        className: 'am-mono',
        children: tr('wfSummaryNote', lang, {
          total: workflowsData.total ?? 0,
          full: workflowsData.evidenceSummary.fullChains ?? 0,
          partial: workflowsData.evidenceSummary.partialChains ?? 0,
        })
      }) : null
    ]
  })

  if (workflowsState?.status === 'loading' && !workflowsData) {
    return jsxs('div', {
      style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 },
      children: [toolbar, jsx(PanelState, { status: 'loading', lang })]
    })
  }
  if (workflowsState?.status === 'error' && !workflowsData) {
    return jsxs('div', {
      style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 },
      children: [toolbar, jsx(PanelState, { status: 'error', error: workflowsState.error, onRetry, lang })]
    })
  }

  const total = Number(workflowsData?.total ?? rows.length)
  const hasMore = Boolean(workflowsData?.hasMore ?? (displayedOffset + rows.length < total))
  const pageFrom = rows.length > 0 ? displayedOffset + 1 : 0
  const pageTo = Math.min(total, displayedOffset + rows.length)
  const pagerEl = total > WORKFLOWS_PAGE_SIZE || workflowsOffset > 0 || displayedOffset > 0 ? jsxs('div', {
    style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingTop: 6, borderTop: '1px solid var(--am-border)', flexShrink: 0 },
    children: [
      jsxs('span', {
        className: 'am-mono',
        style: { display: 'inline-flex', alignItems: 'center', gap: 8 },
        children: [
          tr('sessionsPageRange', lang, { from: pageFrom, to: pageTo, total }),
          isFetching ? jsx('span', { className: 'am-chip', children: tr('pageLoadingTag', lang) }) : null
        ]
      }),
      jsxs('div', {
        style: { display: 'flex', gap: 6 },
        children: [
          jsx('button', {
            type: 'button',
            className: 'am-btn',
            disabled: (workflowsOffset <= 0 && displayedOffset <= 0) || isFetching,
            onClick: () => setWorkflowsOffset(prev => Math.max(0, prev - WORKFLOWS_PAGE_SIZE)),
            children: tr('prevPageBtn', lang)
          }),
          jsx('button', {
            type: 'button',
            className: 'am-btn',
            disabled: !hasMore || isFetching,
            onClick: () => setWorkflowsOffset(prev => prev + WORKFLOWS_PAGE_SIZE),
            children: tr('nextPageBtn', lang)
          })
        ]
      })
    ]
  }) : null

  if (rows.length === 0) {
    return jsxs('div', {
      style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: 6 },
      children: [toolbar, jsx(PanelState, { status: 'empty', emptyText: tr('noWorkflowsData', lang), lang }), pagerEl]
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
                  jsx('th', { children: tr('thWorkflow', lang) }),
                  jsx('th', { children: tr('thStatus', lang) }),
                  jsx('th', { children: tr('thCostSplit', lang) }),
                  jsx('th', { className: 'am-num', children: tr('thReworkAnom', lang) }),
                  jsx('th', { className: 'am-num', children: tr('thTasksRuns', lang) }),
                  jsx('th', { children: tr('thRoles', lang) }),
                  jsx('th', { className: 'am-num', children: tr('thEvidence', lang) })
                ]
              })
            }),
            jsx('tbody', {
              children: rows.map(wf => {
                const cleanTitle = sanitizeDisplayTitle(wf.title || wf.rootTaskId)
                const isPartialRow = wf.evidence === 'partial' || (wf.coverage?.excludedProfileRuns || 0) > 0
                const handleOpen = () => {
                  if (typeof onSelectWorkflow === 'function') {
                    onSelectWorkflow({
                      sourceKey: wf.sourceKey || '',
                      board: wf.board || '',
                      taskId: wf.rootTaskId,
                      selectedTaskId: '',
                    })
                  }
                }
                return jsxs('tr', {
                  className: `am-click${isPartialRow ? ' am-wf-row-partial' : ''}`,
                  role: 'button',
                  tabIndex: 0,
                  onClick: handleOpen,
                  onKeyDown: onKeyActivate(handleOpen),
                  children: [
                    jsxs('td', {
                      className: 'am-cell-title',
                      title: `${wf.rootTaskId} · ${cleanTitle}`,
                      children: [
                        jsxs('div', {
                          style: { display: 'flex', alignItems: 'center', gap: 5 },
                          children: [
                            jsx('span', { className: 'am-chip', children: formatWorkspaceLabel(wf.workspace || wf.board, lang) }),
                            jsx('span', { className: 'am-mono', style: { fontSize: 10 }, children: wf.rootTaskId }),
                            jsx('strong', { className: 'am-ellipsis', children: cleanTitle })
                          ]
                        }),
                        wf.windowTruncated ? jsx('div', {
                          className: 'am-mono',
                          style: { fontSize: 9.5, color: 'var(--am-text-dim)', marginTop: 2 },
                          children: tr('wfWindowTruncTag', lang, { cost: formatMoney(wf.lifecycleCostUsd, currency, fx) })
                        }) : null
                      ]
                    }),
                    jsx('td', { children: jsx('span', { className: 'am-chip', children: wf.status || '—' }) }),
                    jsx('td', {
                      style: { minWidth: 150 },
                      children: jsxs('div', {
                        style: { display: 'flex', flexDirection: 'column', gap: 3 },
                        children: [
                          jsxs('div', {
                            style: { display: 'flex', justifyContent: 'space-between', gap: 6 },
                            children: [
                              jsx('strong', { className: 'am-orange', children: formatMoney(wf.totalCostUsd, currency, fx) }),
                              jsx('span', { className: 'am-mono', style: { fontSize: 9.5 }, children: formatCount(wf.tokens, { unit: 'tok' }) })
                            ]
                          }),
                          jsx(StackedShareBar, { breakdown: wf.breakdown, currency, fx, lang, compact: true })
                        ]
                      })
                    }),
                    jsx('td', {
                      className: 'am-num',
                      children: jsxs('div', {
                        style: { display: 'inline-flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' },
                        children: [
                          wf.rejectionCount > 0
                            ? jsx('span', { className: 'am-chip am-chip-warn', children: `${wf.rejectionCount} ${tr('wfRejectedTag', lang)}` })
                            : null,
                          wf.failureRunCount > 0
                            ? jsx('span', { className: 'am-chip am-chip-err', children: `${wf.failureRunCount} ${tr('segFailure', lang)}` })
                            : null,
                          wf.blockedRunCount > 0
                            ? jsx('span', { className: 'am-chip', children: `${wf.blockedRunCount} ${tr('segBlocked', lang)}` })
                            : null,
                          (wf.rejectionCount === 0 && wf.failureRunCount === 0 && wf.blockedRunCount === 0)
                            ? jsx('span', { className: 'am-mono', children: '—' })
                            : null
                        ]
                      })
                    }),
                    jsxs('td', {
                      className: 'am-num',
                      children: [
                        jsx('div', { children: `${wf.taskCount} / ${wf.runCount}` }),
                        jsx('div', { className: 'am-mono', style: { fontSize: 9.5, color: 'var(--am-text-dim)' }, children: formatDurationMs(wf.activeDurationMs || wf.wallDurationMs) })
                      ]
                    }),
                    jsx('td', {
                      children: jsx('div', {
                        style: { display: 'flex', gap: 4, flexWrap: 'wrap' },
                        children: (wf.roles || []).slice(0, 4).map(r =>
                          jsx('span', { className: 'am-chip', children: r }, r)
                        )
                      })
                    }),
                    jsx('td', {
                      className: 'am-num',
                      children: jsx(EvidenceBadge, { evidence: wf.evidence, coverage: wf.coverage, lang })
                    })
                  ]
                }, wf.workflowKey || `${wf.sourceKey}:${wf.rootTaskId}`)
              })
            })
          ]
        })
      }),
      pagerEl
    ]
  })
}

function WorkflowDetail({
  currency,
  lang,
  fx,
  filters,
  costFocus,
  setCostFocus,
  detailState,
  onBack,
  onRetry,
  openSessionSafe,
  openSessionModal,
  openSurfacesSettings,
  defaultViewMode,
}) {
  const isAccessError = detailState?.status === 'error' && (detailState.error?.code === '404' || detailState.error?.code === '403')
  const detail = isAccessError ? null : (detailState?.data || null)
  const hydratedKey = detail?.workflowKey || ''

  const [collapsedTasks, setCollapsedTasks] = useState(() => getDefaultCollapsedTaskIds(detail?.tasks))
  const [expandedReasons, setExpandedReasons] = useState(() => new Set())
  const [showAllTaskRuns, setShowAllTaskRuns] = useState(false)
  const [detailViewMode, setDetailViewMode] = useState(() => {
    if (defaultViewMode === 'tree' || defaultViewMode === 'swimlane') return defaultViewMode
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('am_wf_detail_view') : ''
      if (saved === 'tree' || saved === 'swimlane') return saved
    } catch {}
    return 'swimlane'
  })
  const prevHydratedKeyRef = useRef(hydratedKey)

  useEffect(() => {
    if (hydratedKey && hydratedKey !== prevHydratedKeyRef.current) {
      prevHydratedKeyRef.current = hydratedKey
      setCollapsedTasks(getDefaultCollapsedTaskIds(detail?.tasks))
      setExpandedReasons(new Set())
      setShowAllTaskRuns(false)
    }
  }, [hydratedKey, detail?.tasks])

  const changeDetailViewMode = useCallback((nextMode) => {
    const val = nextMode === 'tree' ? 'tree' : 'swimlane'
    setDetailViewMode(val)
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem('am_wf_detail_view', val)
    } catch {}
  }, [])

  const backBar = jsxs('div', {
    className: 'am-wf-det-head',
    children: [
      jsxs('div', {
        style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 },
        children: [
          jsx('button', { type: 'button', className: 'am-btn', onClick: onBack, children: tr('wfBackBtn', lang) }),
          detail ? jsx('span', { className: 'am-chip', children: formatWorkspaceLabel(detail.workspace || detail.board, lang) }) : null,
          detail ? jsx('span', { className: 'am-mono', children: detail.rootTaskId }) : null,
          detail ? jsx('strong', { style: { fontSize: 13 }, children: sanitizeDisplayTitle(detail.title || detail.rootTaskId) }) : null,
          detail ? jsx('span', { className: 'am-chip', children: detail.status || '—' }) : null,
          detail ? jsx(EvidenceBadge, { evidence: detail.evidence, coverage: detail.coverage, lang }) : null
        ]
      }),
      detail?.originSession && detail.originSession.canOpenSession && detail.originSession.sessionId ? jsxs('div', {
        style: { display: 'inline-flex', gap: 5, flexShrink: 0 },
        children: [
          jsx('button', {
            type: 'button',
            className: 'am-btn active',
            onClick: () => openSessionSafe(detail.originSession.sessionId, detail.originSession.profile),
            children: tr('wfOriginSessionBtn', lang)
          }),
          jsx('button', {
            type: 'button',
            className: 'am-btn',
            onClick: () => openSessionModal(detail.originSession.sessionId, detail.originSession.profile, { scoped: false, contextNote: 'workflow' }),
            children: tr('detailBtn', lang)
          })
        ]
      }) : null
    ]
  })

  if (isAccessError) {
    return jsxs('div', {
      className: 'am-wf-detail',
      children: [
        backBar,
        jsx(PanelState, { status: 'empty', emptyText: tr('wfDetailNotFound', lang), lang })
      ]
    })
  }
  if (detailState?.status === 'loading' && !detail) {
    return jsxs('div', { className: 'am-wf-detail', children: [backBar, jsx(PanelState, { status: 'loading', lang })] })
  }
  if (detailState?.status === 'error' && !detail) {
    return jsxs('div', {
      className: 'am-wf-detail',
      children: [
        backBar,
        jsx(PanelState, { status: 'error', error: detailState.error, onRetry, lang })
      ]
    })
  }
  if (!detail) return null

  const allTasks = Array.isArray(detail.tasks) ? detail.tasks : []
  const displayRows = buildWorkflowTreeDisplayRows(allTasks, collapsedTasks)
  const explicitSelectedTaskId = String(costFocus?.selectedTaskId || '')
  const selectedTaskId = explicitSelectedTaskId || detail.requestedTaskId || detail.rootTaskId
  const selectedTask = allTasks.find(t => !t.sharedRef && t.taskId === selectedTaskId) || allTasks.find(t => !t.sharedRef) || null
  const swimlaneSelectedTaskId = explicitSelectedTaskId && allTasks.some(t => !t.sharedRef && t.taskId === explicitSelectedTaskId)
    ? explicitSelectedTaskId
    : ''

  const visibleRuns = showAllTaskRuns
    ? allTasks.filter(t => !t.sharedRef).flatMap(t => (t.runs || []).map(r => ({ ...r, _taskId: t.taskId, _taskTitle: t.title })))
        .sort((a, b) => Number(a.startedAt || 0) - Number(b.startedAt || 0) || Number(a.runId || 0) - Number(b.runId || 0))
    : (selectedTask?.runs || []).map(r => ({ ...r, _taskId: selectedTask.taskId, _taskTitle: selectedTask.title }))

  const toggleCollapseTask = (tid) => {
    setCollapsedTasks(prev => {
      const next = new Set(prev)
      if (next.has(tid)) next.delete(tid)
      else next.add(tid)
      return next
    })
  }

  const toggleReason = (rk) => {
    setExpandedReasons(prev => {
      const next = new Set(prev)
      if (next.has(rk)) next.delete(rk)
      else next.add(rk)
      return next
    })
  }

  const hasIsoExcluded = Boolean(
    detail.crossProfileIncomplete ||
    (detail.coverage?.isolationExcludedRuns || 0) > 0 ||
    (
      detail.crossProfileIncomplete !== false &&
      detail.includeAllProfiles !== true &&
      !detail.externalIncomplete &&
      (detail.coverage?.externalExcludedRuns || 0) === 0 &&
      (detail.coverage?.excludedProfileRuns || 0) > 0
    )
  )
  const hasExtExcluded = Boolean(
    !hasIsoExcluded && (
      detail.externalIncomplete ||
      (detail.coverage?.externalExcludedRuns || 0) > 0 ||
      (detail.includeAllProfiles === true && (detail.coverage?.excludedProfileRuns || 0) > 0) ||
      (detail.crossProfileIncomplete === false && (detail.coverage?.excludedProfileRuns || 0) > 0)
    )
  )

  const totalRunCount = allTasks.reduce((acc, t) => acc + (!t.sharedRef && Array.isArray(t.runs) ? t.runs.length : 0), 0)
  const effectiveViewMode = (detailViewMode === 'swimlane' && totalRunCount > 0) ? 'swimlane' : 'tree'
  const selectTaskId = (tid) => {
    setShowAllTaskRuns(false)
    if (typeof setCostFocus === 'function') {
      setCostFocus(prev => (prev ? { ...prev, selectedTaskId: tid } : prev))
    }
  }

  return jsxs('div', {
    className: 'am-wf-detail',
    children: [
      backBar,
      !detail.inFilterWindow ? jsx('div', {
        className: 'am-bar am-info-banner',
        children: jsx('span', {
          className: 'am-mono',
          style: { color: 'var(--am-text)' },
          children: tr('wfOutOfWindowNotice', lang, { range: String(filters?.range || '7d').toUpperCase() })
        })
      }) : null,
      hasIsoExcluded ? jsx(CrossProfileBanner, {
        mode: 'isolation',
        excludedProfiles: detail.excludedProfiles,
        lang,
        onOpenSettings: openSurfacesSettings,
      }) : (hasExtExcluded ? jsx(CrossProfileBanner, {
        mode: 'external',
        externalLabels: detail.externalExcludedLabels?.length ? detail.externalExcludedLabels : detail.excludedProfiles,
        lang,
      }) : null),

      // KPI Strip
      jsxs('div', {
        className: 'am-wf-det-kpis',
        children: [
          jsxs('div', {
            className: 'am-wf-det-card',
            children: [
              jsx('div', { className: 'am-ptitle', children: tr('wfKpiLifecycle', lang) }),
              jsx('div', { className: 'am-wf-det-val am-orange', children: formatMoney(detail.totalCostUsd, currency, fx) }),
              jsx('div', { className: 'am-mono', children: tr('wfKpiWindowSub', lang, { cost: formatMoney(detail.windowCostUsd, currency, fx) }) })
            ]
          }),
          jsxs('div', {
            className: 'am-wf-det-card',
            children: [
              jsx('div', { className: 'am-ptitle', children: tr('wfKpiPostRej', lang) }),
              jsx('div', { className: `am-wf-det-val ${(detail.diagnostics?.postRejectionUsd || 0) > 0 ? 'am-amber' : ''}`, children: formatMoney(detail.diagnostics?.postRejectionUsd || 0, currency, fx) }),
              jsx('div', { className: 'am-mono', children: tr('wfKpiPostRejSub', lang, { rej: detail.rejectionCount || 0, failRew: formatMoney(detail.diagnostics?.failureDuringReworkUsd || 0, currency, fx) }) })
            ]
          }),
          jsxs('div', {
            className: 'am-wf-det-card',
            children: [
              jsx('div', { className: 'am-ptitle', children: tr('wfKpiDuration', lang) }),
              jsx('div', { className: 'am-wf-det-val', children: `${formatDurationMs(detail.wallDurationMs)} / ${formatDurationMs(detail.activeDurationMs)}` }),
              jsx('div', { className: 'am-mono', children: `${detail.taskCount || 0} tasks · ${detail.runCount || 0} runs` })
            ]
          }),
          jsxs('div', {
            className: 'am-wf-det-card',
            children: [
              jsx('div', { className: 'am-ptitle', children: tr('wfKpiCacheTok', lang) }),
              jsx('div', { className: 'am-wf-det-val am-green', children: formatMoney(detail.cacheSavingsUsd, currency, fx) }),
              jsx('div', { className: 'am-mono', children: `${formatCount(detail.tokens, { unit: 'tok' })} · ${formatCount(detail.apiCalls)}c` })
            ]
          })
        ]
      }),

      // Breakdown Stacked Bar + Legend
      jsx(StackedShareBar, { breakdown: detail.breakdown, currency, fx, lang, showLegend: true }),

      // View Mode Switcher: [ Swimlane Flow | Task Tree ]
      jsxs('div', {
        className: 'am-wf-view-bar',
        children: [
          jsxs('div', {
            style: { display: 'inline-flex', gap: 5, flexWrap: 'wrap' },
            role: 'tablist',
            children: [
              jsx('button', {
                type: 'button',
                role: 'tab',
                'aria-selected': effectiveViewMode === 'swimlane',
                disabled: totalRunCount === 0,
                className: `am-btn am-btn-tab ${effectiveViewMode === 'swimlane' ? 'active' : ''}`,
                onClick: () => changeDetailViewMode('swimlane'),
                children: tr('wfViewSwimlane', lang),
              }),
              jsx('button', {
                type: 'button',
                role: 'tab',
                'aria-selected': effectiveViewMode === 'tree',
                className: `am-btn am-btn-tab ${effectiveViewMode === 'tree' ? 'active' : ''}`,
                onClick: () => changeDetailViewMode('tree'),
                children: tr('wfViewTree', lang),
              }),
            ],
          }),
          effectiveViewMode === 'swimlane' ? jsx('span', {
            className: 'am-mono',
            style: { fontSize: 10, color: 'var(--am-text-dim)' },
            children: tr('wfSwimlaneHint', lang),
          }) : null,
        ],
      }),

      effectiveViewMode === 'swimlane'
        ? jsx(WorkflowSwimlaneView, {
            detail,
            currency,
            lang,
            fx,
            selectedTaskId: swimlaneSelectedTaskId,
            onSelectTask: selectTaskId,
            onSwitchToTree: () => changeDetailViewMode('tree'),
            expandedReasons,
            toggleReason,
            openSessionSafe,
            openSessionModal,
          })
        : jsxs('div', {
            className: 'am-wf-det-body',
            children: [
          // Left pane: Indented TaskTreeTable
          jsxs('div', {
            className: 'am-wf-pane',
            children: [
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
                children: [
                  jsx('div', { className: 'am-ptitle', children: tr('wfTaskTreeTitle', lang, { n: allTasks.length }) }),
                  allTasks.length > 5 ? jsxs('div', {
                    style: { display: 'inline-flex', gap: 4 },
                    children: [
                      jsx('button', { type: 'button', className: 'am-btn', onClick: () => setCollapsedTasks(new Set()), children: tr('wfExpandAllBtn', lang) }),
                      jsx('button', { type: 'button', className: 'am-btn', onClick: () => setCollapsedTasks(getDefaultCollapsedTaskIds(allTasks, 0)), children: tr('wfCollapseDeepBtn', lang) })
                    ]
                  }) : null
                ]
              }),
              jsx('div', {
                style: { overflow: 'auto', maxHeight: 460 },
                children: jsxs('table', {
                  className: 'am-table',
                  children: [
                    jsx('thead', {
                      children: jsxs('tr', {
                        children: [
                          jsx('th', { children: tr('thWorkflow', lang) }),
                          jsx('th', { className: 'am-num', children: tr('thTotalCost', lang) }),
                          jsx('th', { className: 'am-num', children: tr('thEvidence', lang) })
                        ]
                      })
                    }),
                    jsx('tbody', {
                      children: displayRows.map((node, idx) => {
                        const isSelected = !showAllTaskRuns && !node.sharedRef && selectedTask && selectedTask.taskId === node.taskId
                        const rowTitle = sanitizeDisplayTitle(node.title || node.taskId)
                        const selectNode = () => {
                          setShowAllTaskRuns(false)
                          if (typeof setCostFocus === 'function') {
                            setCostFocus(prev => (prev ? { ...prev, selectedTaskId: node.taskId } : prev))
                          }
                        }
                        return jsxs('tr', {
                          className: `am-wf-tree-row${isSelected ? ' is-selected' : ''}${node.sharedRef ? ' is-shared' : ''}`,
                          role: 'button',
                          tabIndex: 0,
                          onClick: selectNode,
                          onKeyDown: onKeyActivate(selectNode),
                          children: [
                            jsx('td', {
                              style: { paddingLeft: 8 + Math.min(node.depth, 6) * 14 },
                              children: jsxs('div', {
                                style: { display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
                                children: [
                                  node.hasChildren ? jsx('button', {
                                    type: 'button',
                                    className: 'am-wf-chevron',
                                    'aria-expanded': !node.isCollapsed,
                                    onClick: e => {
                                      e.stopPropagation()
                                      toggleCollapseTask(node.taskId)
                                    },
                                    children: node.isCollapsed ? '▸' : '▾'
                                  }) : jsx('span', { style: { display: 'inline-block', width: 16 } }),
                                  jsx('span', { className: 'am-mono', style: { fontSize: 10 }, children: node.taskId }),
                                  jsx('strong', { style: { fontSize: 11 }, children: rowTitle }),
                                  node.sharedRef ? jsx('span', {
                                    className: 'am-chip',
                                    title: tr('wfSharedRefTip', lang),
                                    children: tr('wfSharedRefBadge', lang)
                                  }) : null,
                                  !node.sharedRef && node.rejectionCount > 0 ? jsx('span', {
                                    className: 'am-chip am-chip-warn',
                                    children: `${node.rejectionCount} ${tr('wfRejectedTag', lang)}`
                                  }) : null,
                                  !node.sharedRef && node.failureRunCount > 0 ? jsx('span', {
                                    className: 'am-chip am-chip-err',
                                    children: `${node.failureRunCount} ${tr('segFailure', lang)}`
                                  }) : null
                                ]
                              })
                            }),
                            jsx('td', {
                              className: 'am-num am-orange',
                              title: node.sharedRef ? tr('wfSharedRefTip', lang) : undefined,
                              children: node.sharedRef ? '—' : formatMoney(node.costUsd, currency, fx)
                            }),
                            jsx('td', {
                              className: 'am-num',
                              children: node.sharedRef ? '—' : jsx(EvidenceBadge, { evidence: node.evidence, coverage: node.coverage, lang })
                            })
                          ]
                        }, `${node.taskId}-${idx}`)
                      })
                    })
                  ]
                })
              })
            ]
          }),

          // Right pane: Ordered RunList
          jsxs('div', {
            className: 'am-wf-pane',
            children: [
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
                children: [
                  jsx('div', {
                    className: 'am-ptitle',
                    children: tr('wfRunTimelineTitle', lang, { n: visibleRuns.length })
                  }),
                  allTasks.length > 1 ? jsx('button', {
                    type: 'button',
                    className: `am-btn ${showAllTaskRuns ? 'active' : ''}`,
                    onClick: () => setShowAllTaskRuns(v => !v),
                    children: tr('wfShowAllRunsBtn', lang)
                  }) : null
                ]
              }),
              visibleRuns.length === 0
                ? jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('wfNoRuns', lang), lang })
                : jsx('div', {
                    className: 'am-run-list',
                    children: visibleRuns.map((run, idx) => {
                      const isExcl = run.attributionStatus === 'profile_excluded'
                      const attrMeta = RUN_ATTR_STATUS_META[run.attributionStatus] || RUN_ATTR_STATUS_META.unattributed
                      const cardCls = [
                        'am-run-card',
                        run.isRejection ? 'is-rejected' : '',
                        run.resultAxis === 'failure' ? 'is-failed' : '',
                        run.resultAxis === 'blocked' ? 'is-blocked' : '',
                        isExcl ? 'is-excluded' : '',
                        !run.inFilterWindow ? 'is-outside' : '',
                      ].filter(Boolean).join(' ')

                      const reasonKey = `${run._taskId}:${run.runId}:${idx}`
                      const reasonText = isExcl ? '' : String(run.reasonExcerpt || '').trim()
                      const longReason = reasonText.length > 140
                      const reasonOpen = expandedReasons.has(reasonKey)
                      const canOpen = !isExcl && Boolean(run.canOpenSession && run.sessionId)
                      const targetProf = run.resolvedProfile || run.profile
                      const hasCache = run.cacheHitPct !== null && run.cacheHitPct !== undefined

                      return jsxs('div', {
                        className: cardCls,
                        children: [
                          jsxs('div', {
                            className: 'am-run-top',
                            children: [
                              jsxs('div', {
                                style: { display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
                                children: [
                                  jsx('span', { className: 'am-mono', style: { fontWeight: 700 }, children: `#${idx + 1}` }),
                                  showAllTaskRuns ? jsx('span', { className: 'am-chip', children: run._taskId }) : null,
                                  jsx('span', { className: 'am-chip', children: run.profile || run.stepKey || 'agent' }),
                                  run.stepKey ? jsx('span', { className: 'am-mono', style: { fontSize: 10 }, children: run.stepKey }) : null,
                                  jsx('span', {
                                    className: `am-chip ${run.isRejection ? 'am-chip-warn' : (run.resultAxis === 'failure' ? 'am-chip-err' : (run.status === 'completed' || run.outcome === 'approved' ? 'am-chip-ok' : ''))}`,
                                    children: run.outcome || run.status || '—'
                                  }),
                                  run.workStage === 'rework' ? jsx('span', { className: 'am-chip am-chip-warn', children: tr('wfReworkStageTag', lang) }) : null,
                                  !run.inFilterWindow ? jsx('span', { className: 'am-chip', children: tr('wfOutsideWindowTag', lang) }) : null,
                                  jsx('span', { className: attrMeta.cls, children: tr(attrMeta.labelKey, lang) })
                                ]
                              }),
                              jsx('strong', { className: 'am-orange am-mono', children: isExcl ? '—' : formatMoney(run.costUsd, currency, fx) })
                            ]
                          }),
                          jsxs('div', {
                            style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 10 },
                            children: [
                              jsx('span', {
                                className: 'am-mono',
                                style: { color: 'var(--am-text-dim)' },
                                children: `${fmtTime(run.startedAt, true)} · ${formatDurationMs(run.durationMs)}${!isExcl ? ` · ${formatCount(run.tokens, { unit: 'tok' })} (${formatCount(run.apiCalls)}c)${hasCache ? ` · ${tr('sessCacheShort', lang, { pct: run.cacheHitPct })}` : ''}` : ''}`
                              }),
                              canOpen ? jsxs('div', {
                                style: { display: 'inline-flex', gap: 4, flexShrink: 0 },
                                children: [
                                  jsx('button', { type: 'button', className: 'am-btn', onClick: () => openSessionSafe(run.sessionId, targetProf), children: tr('openChat', lang) }),
                                  jsx('button', { type: 'button', className: 'am-btn', onClick: () => openSessionModal(run.sessionId, targetProf, { scoped: false, contextNote: 'workflow' }), children: tr('detailBtn', lang) })
                                ]
                              }) : null
                            ]
                          }),
                          reasonText ? jsxs('div', {
                            style: { display: 'flex', flexDirection: 'column', gap: 4 },
                            children: [
                              (!longReason || reasonOpen) ? jsx('div', { className: 'am-run-reason', children: reasonText }) : null,
                              longReason ? jsx('button', {
                                type: 'button',
                                className: 'am-btn',
                                style: { alignSelf: 'flex-start', height: 20, fontSize: 9.5, padding: '0 6px' },
                                onClick: () => toggleReason(reasonKey),
                                children: tr(reasonOpen ? 'wfHideReasonBtn' : 'wfShowReasonBtn', lang)
                              }) : null
                            ]
                          }) : null
                        ]
                      }, reasonKey)
                    })
                  })
            ]
          })
        ]
      })
    ]
  })
}
