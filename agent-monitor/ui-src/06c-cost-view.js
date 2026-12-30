// ---------------------------------------------------------------------------
// Cost Ledger View Orchestrator
// Hero 4 Cards (with Deduplicated Optimization Hints) + Expandable Waste Strip
// + Cost Trend & Model Mix + 4 Tabs (Workflows | Projects | Profiles | Sessions)
// ---------------------------------------------------------------------------
function resolvePricingSourcesLabel(sources, lang) {
  if (!Array.isArray(sources) || sources.length === 0) return tr('officialList', lang)
  if (sources.length > 1) return tr('pricingSourceMixed', lang)
  const src = String(sources[0] || '')
  if (src === 'actual') return tr('pricingSourceActual', lang)
  if (src === 'included') return tr('pricingSourceIncluded', lang)
  if (src === 'local') return tr('pricingSourceLocal', lang)
  if (src === 'hermes_estimate') return tr('pricingSourceEstimate', lang)
  if (src === 'unpriced') return tr('pricingSourceUnpriced', lang)
  return tr('officialList', lang)
}

function CostLedgerView({
  costTab,
  setCostTab,
  currency,
  lang,
  themeMode,
  fx,
  filters,
  setFilters,
  costSummaryState,
  costKanbanState,
  costDiagnosticsState,
  workflowsState,
  workflowDetailState,
  costTabStates,
  sessionsOffset,
  setSessionsOffset,
  workflowsOffset = 0,
  setWorkflowsOffset,
  workflowSort = 'rework',
  setWorkflowSort,
  sessionHint = '',
  setSessionHint,
  excludeCron = false,
  setExcludeCron,
  wasteExpanded = false,
  setWasteExpanded,
  costFocus = null,
  setCostFocus,
  loadCostBase,
  loadCostTab,
  loadWorkflowDetail,
  openSessionSafe,
  openSessionModal,
  openSurfacesSettings,
  jumpToWorkflow,
  jumpToSessionHint,
  costSummary,
  costKanban,
  costDiagnostics,
  workflowsData,
  costProjects,
  costProfiles,
  costSessions,
  currentQs = '',
  includeAllProfiles,
}) {
  const activeTab = costTab === 'kanban' ? 'workflows' : (costTab || 'workflows')

  if (costSummaryState?.status === 'loading' && !costSummary) {
    return jsx(PanelState, { status: 'loading', lang })
  }

  const wfFresh = Boolean(workflowsData && (!currentQs || !workflowsState?.qs || workflowsState.qs === currentQs))
  const diagFresh = Boolean(costDiagnostics && (!currentQs || !costDiagnosticsState?.qs || costDiagnosticsState.qs === currentQs))
  const wfGen = Number(workflowsState?.gen || 0)
  const diagGen = Number(costDiagnosticsState?.gen || 0)
  const wfSummary = wfFresh ? (workflowsData?.summary || null) : null
  const diagEv = diagFresh ? (costDiagnostics?.evidenceSummary || null) : null
  // Prefer whichever fresh aggregate arrived more recently (prevents stale Workflows tab cache overriding live Diagnostics)
  const preferDiag = diagFresh && (!wfFresh || diagGen > wfGen)

  const wfCount = preferDiag
    ? (diagEv?.totalChains ?? 0)
    : ((wfFresh ? workflowsData?.total : undefined) ?? diagEv?.totalChains ?? 0)
  const wfTotalCost = preferDiag
    ? (diagEv?.totalCostUsd ?? 0)
    : (wfSummary?.totalCostUsd ?? diagEv?.totalCostUsd ?? 0)
  const wfTotalTasks = preferDiag
    ? (diagEv?.totalTasks ?? 0)
    : (wfSummary?.totalTasks ?? diagEv?.totalTasks ?? 0)
  const wfTotalRej = preferDiag
    ? (diagEv?.totalRejections ?? 0)
    : (wfSummary?.totalRejections ?? diagEv?.totalRejections ?? 0)

  const detailData = workflowDetailState?.data || null
  const detailShowingBanner = Boolean(
    activeTab === 'workflows' &&
    costFocus &&
    detailData &&
    (
      detailData.crossProfileIncomplete ||
      detailData.externalIncomplete ||
      (detailData.coverage?.isolationExcludedRuns || 0) > 0 ||
      (detailData.coverage?.externalExcludedRuns || 0) > 0 ||
      (detailData.coverage?.excludedProfileRuns || 0) > 0
    )
  )
  const freshDiag = diagFresh ? costDiagnostics : null
  const freshWf = wfFresh ? workflowsData : null
  const showTopIsolationBanner = Boolean(
    !detailShowingBanner && (freshDiag?.crossProfileIncomplete || freshWf?.crossProfileIncomplete)
  )
  const showTopExternalBanner = Boolean(
    !detailShowingBanner && !showTopIsolationBanner && (freshDiag?.externalIncomplete || freshWf?.externalIncomplete)
  )
  const topExcludedProfiles = (
    (freshDiag?.excludedProfiles && freshDiag.excludedProfiles.length > 0)
      ? freshDiag.excludedProfiles
      : (freshWf?.excludedProfiles || [])
  )
  const topExternalLabels = (
    (freshDiag?.externalExcludedLabels && freshDiag.externalExcludedLabels.length > 0)
      ? freshDiag.externalExcludedLabels
      : (freshWf?.externalExcludedLabels || [])
  )

  return jsxs('div', {
    className: 'am-cost-wrap',
    children: [
      // 4 HERO COST CARDS
      jsxs('div', {
        className: 'am-cost-kpis',
        children: [
          jsxs('div', {
            className: 'am-panel',
            children: [
              jsxs('div', {
                className: 'am-phead',
                children: [
                  jsx('div', { className: 'am-ptitle', children: tr('costTotalTitle', lang) }),
                  jsx('span', {
                    className: 'am-mono',
                    children: costSummary?.totals?.pricedCoveragePct != null
                      ? tr('pricedSuffix', lang, { pct: costSummary.totals.pricedCoveragePct })
                      : '—',
                  })
                ]
              }),
              jsx('div', { className: 'am-cost-hero am-orange', children: formatMoney(costSummary?.totals?.totalCostUsd, currency, fx) }),
              jsx('div', {
                className: 'am-mono',
                children: `${formatCount(costSummary?.totals?.apiCalls, { unit: 'calls' })} · ${tr('dailyBurnPrefix', lang, { cost: formatMoney(costSummary?.totals?.dailyBurnUsd, currency, fx), n: costSummary?.totals?.sessions || 0 })}`
              })
            ]
          }),
          jsxs('div', {
            className: 'am-panel',
            title: tr('cacheSavingsEstTip', lang),
            children: [
              jsxs('div', {
                className: 'am-phead',
                children: [
                  jsx('div', { className: 'am-ptitle', children: tr('costCacheSavingsTitle', lang) }),
                  jsx('span', { className: 'am-mono', children: tr('promptCacheBadge', lang) })
                ]
              }),
              jsx('div', { className: 'am-cost-hero am-green', children: formatMoney(costSummary?.totals?.totalCacheSavingsUsd, currency, fx) }),
              jsx('div', { className: 'am-mono', children: tr('cacheReadPrefix', lang, { tokens: formatCount(costSummary?.totals?.cacheReadTokens, { unit: 'tok' }) }) })
            ]
          }),
          jsxs('div', {
            className: 'am-panel',
            children: [
              jsxs('div', {
                className: 'am-phead',
                children: [
                  jsx('div', { className: 'am-ptitle', children: tr('costWorkflowsTitle', lang) }),
                  jsx('span', { className: 'am-mono', children: tr('workflowsSuffix', lang, { n: wfCount }) })
                ]
              }),
              jsx('div', { className: 'am-cost-hero', children: formatMoney(wfTotalCost, currency, fx) }),
              jsx('div', { className: 'am-mono', children: tr('workflowTasksNote', lang, { tasks: wfTotalTasks, rej: wfTotalRej }) })
            ]
          }),
          jsx(OptimizationHintsCard, {
            diagnostics: costDiagnostics,
            diagnosticsState: costDiagnosticsState,
            currency,
            fx,
            lang,
            wasteExpanded,
            onToggleExpand: () => {
              if (typeof setWasteExpanded === 'function') setWasteExpanded(v => !v)
            },
          })
        ]
      }),

      // EXPANDABLE 4-CATEGORY DIAGNOSTIC WASTE STRIP
      wasteExpanded ? jsx(WasteStrip, {
        diagnostics: costDiagnostics,
        diagnosticsState: costDiagnosticsState,
        currency,
        fx,
        lang,
        excludeCron,
        setExcludeCron,
        onRetry: loadCostBase,
        jumpToWorkflow,
        jumpToSessionHint,
        openSessionModal,
      }) : null,

      // CROSS-PROFILE ISOLATION OR HISTORICAL EXTERNAL NOTICE
      showTopIsolationBanner ? jsx(CrossProfileBanner, {
        mode: 'isolation',
        excludedProfiles: topExcludedProfiles,
        lang,
        onOpenSettings: openSurfacesSettings,
      }) : (showTopExternalBanner ? jsx(CrossProfileBanner, {
        mode: 'external',
        externalLabels: topExternalLabels,
        lang,
      }) : null),

      // COST TREND + MODEL BREAKDOWN
      jsxs('div', {
        className: 'am-cost-charts',
        children: [
          jsxs('div', {
            className: 'am-panel',
            children: [
              jsxs('div', {
                className: 'am-phead',
                children: [
                  jsx('div', { className: 'am-ptitle', children: tr('costTrendTitle', lang) }),
                  jsx('span', { className: 'am-mono', children: tr('costTrendLegend', lang) })
                ]
              }),
              jsx(CostTrendChart, {
                series: costSummary?.series,
                bucketMs: costSummary?.filters?.bucketMs,
                range: filters.range,
                currency,
                fx,
                totalCostUsd: costSummary?.totals?.totalCostUsd,
              })
            ]
          }),
          jsxs('div', {
            className: 'am-panel',
            children: [
              jsxs('div', {
                className: 'am-phead',
                children: [
                  jsx('div', { className: 'am-ptitle', children: tr('modelCostTitle', lang) }),
                  jsx('span', { className: 'am-mono', children: resolvePricingSourcesLabel(costSummary?.totals?.pricingSources, lang) })
                ]
              }),
              jsxs('div', {
                className: 'am-scroll',
                style: { fontFamily: 'var(--am-mono)', fontSize: 10 },
                children: (() => {
                  const models = costSummary?.byModel || []
                  if (models.length === 0) {
                    return [jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('noModelCostData', lang), lang }, 'models-empty')]
                  }
                  const maxC = Math.max(0.01, ...models.map(m => m.costUsd || 0))
                  const totC = costSummary?.totals?.totalCostUsd || 0
                  return [
                    ...models.slice(0, 12).map(m =>
                      jsxs('div', {
                        style: { display: 'grid', gridTemplateColumns: '136px 1fr 72px 48px', alignItems: 'center', gap: 7 },
                        title: `${m.model} (${m.provider}) · ${formatCount(m.apiCalls, { unit: 'calls' })} · ${formatCount(m.tokens, { unit: 'tok' })} · ${formatMoney(m.costUsd, currency, fx)}`,
                        children: [
                          jsx('span', { className: 'am-ellipsis', children: m.model }),
                          jsx('div', { className: 'am-bar-track', children: jsx('div', { className: 'am-bar-fill', style: { width: `${Math.max(2, Math.round((m.costUsd / maxC) * 100))}%`, background: getProviderColor(m.provider, themeMode) } }) }),
                          jsx('span', { className: 'am-num am-orange', children: formatMoney(m.costUsd, currency, fx) }),
                          jsx('span', { className: 'am-num am-mono', children: totC > 0 ? ((m.costUsd / totC) * 100).toFixed(1) + '%' : '0%' })
                        ]
                      }, m.model + m.provider)
                    ),
                    models.length > 12
                      ? jsx('div', { className: 'am-mono', style: { textAlign: 'center', padding: '3px 0', fontSize: 9.5 }, children: tr('showingTopOf', lang, { shown: 12, total: models.length }) }, 'models-trunc')
                      : null
                  ]
                })()
              })
            ]
          })
        ]
      }),

      // 4 DIMENSION TABS (Workflows | Projects | Profiles | Sessions)
      jsxs('div', {
        className: 'am-panel',
        style: { flex: 1, minHeight: 360 },
        children: [
          jsxs('div', {
            style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingBottom: 8, marginBottom: 8, borderBottom: '1px solid var(--am-border)', flexWrap: 'wrap' },
            children: [
              jsx('div', {
                style: { display: 'flex', gap: 5, flexWrap: 'wrap' },
                role: 'tablist',
                children: [
                  ['workflows', tr('tabWorkflows', lang)],
                  ['projects', tr('tabProjects', lang)],
                  ['profiles', tr('tabProfiles', lang)],
                  ['sessions', tr('tabSessions', lang)],
                ].map(([id, label]) =>
                  jsx('button', {
                    type: 'button',
                    role: 'tab',
                    'aria-selected': activeTab === id,
                    className: `am-btn am-btn-tab ${activeTab === id ? 'active' : ''}`,
                    onClick: () => setCostTab(id),
                    children: label
                  }, id)
                )
              }),
              jsx('span', {
                className: 'am-mono',
                children: activeTab === 'projects'
                  ? tr(
                      Boolean(includeAllProfiles ?? freshDiag?.includeAllProfiles ?? freshWf?.includeAllProfiles ?? false)
                        ? 'crossProfileNote'
                        : 'projectDimSingleNote',
                      lang,
                      {
                        n: costProjects?.projects?.length || 0,
                        extra: costProjects?.unassignedCostUsd > 0 ? tr('unassignedExcluded', lang, { cost: formatMoney(costProjects.unassignedCostUsd, currency, fx) }) : '',
                      }
                    )
                  : activeTab === 'profiles'
                    ? tr('profileDimNote', lang, { n: (costProfiles?.profiles || costSummary?.byAgent || []).length })
                    : tr('clickChatHint', lang)
              })
            ]
          }),

          // TAB 1: WORKFLOWS (Two-level in-place full-width master-detail)
          activeTab === 'workflows' ? (
            costFocus
              ? jsx(WorkflowDetail, {
                  currency,
                  lang,
                  fx,
                  filters,
                  costFocus,
                  setCostFocus,
                  detailState: workflowDetailState,
                  onBack: () => { if (typeof setCostFocus === 'function') setCostFocus(null) },
                  onRetry: loadWorkflowDetail,
                  openSessionSafe,
                  openSessionModal,
                  openSurfacesSettings,
                })
              : jsx(WorkflowTable, {
                  currency,
                  lang,
                  fx,
                  workflowsState,
                  workflowsData,
                  workflowSort,
                  setWorkflowSort,
                  workflowsOffset,
                  setWorkflowsOffset,
                  onRetry: loadCostTab,
                  onSelectWorkflow: focus => {
                    if (typeof setCostFocus === 'function') setCostFocus(focus)
                  },
                })
          ) : null,

          // TAB 2: PROJECTS
          activeTab === 'projects' ? jsx(ProjectsTable, {
            currency,
            lang,
            fx,
            setFilters,
            state: costTabStates?.projects,
            costProjects,
            onRetry: loadCostTab,
          }) : null,

          // TAB 3: PROFILES
          activeTab === 'profiles' ? jsx(ProfilesTable, {
            currency,
            lang,
            fx,
            setFilters,
            state: costTabStates?.profiles,
            costProfiles,
            costSummary,
            onRetry: loadCostTab,
          }) : null,

          // TAB 4: SESSIONS
          activeTab === 'sessions' ? jsx(SessionsTable, {
            currency,
            lang,
            fx,
            state: costTabStates?.sessions,
            costSessions,
            sessionsOffset,
            setSessionsOffset,
            sessionHint,
            setSessionHint,
            excludeCron,
            setExcludeCron,
            onRetry: loadCostTab,
            openSessionSafe,
            openSessionModal,
            jumpToWorkflow,
          }) : null
        ]
      })
    ]
  })
}
