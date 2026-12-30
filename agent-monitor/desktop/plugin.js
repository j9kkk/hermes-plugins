// Agent Telemetry Monitor & Cost Ledger — Native Hermes Desktop Plugin
// Auto-generated from ui-src/*.js by scripts/build-ui.mjs (zero external build dependencies).
// Loaded uncompiled by Hermes Desktop using @hermes/plugin-sdk, react, and react/jsx-runtime.

import sdk, {
  KANBAN_CARD_AREAS,
  PALETTE_AREA,
  ROUTES_AREA,
  SESSION_ROW_AREAS,
  SIDEBAR_NAV_AREA,
  STATUSBAR_AREAS,
  atom,
  host,
  useValue,
} from '@hermes/plugin-sdk'
import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

// === module: ui-src/01-i18n.js ===
// Bilingual i18n dictionary (en / zh) for Hermes Agent Monitor.
// Auto-detects host language (navigator.language / saved preference) with instant toggle.

const LANG_STORAGE_KEY = 'am_desktop_lang'

function detectInitialLang() {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY)
    if (saved === 'en' || saved === 'zh') return saved
  } catch {}
  try {
    const nav = typeof navigator !== 'undefined' ? String(navigator.language || '') : ''
    if (/^zh\b/i.test(nav)) return 'zh'
  } catch {}
  return 'en'
}

const $lang = atom(detectInitialLang())

function setSharedLang(next) {
  const val = next === 'zh' ? 'zh' : 'en'
  $lang.set(val)
  try { localStorage.setItem(LANG_STORAGE_KEY, val) } catch {}
}

function toggleSharedLang() {
  setSharedLang($lang.get() === 'zh' ? 'en' : 'zh')
}

const I18N = {
  en: {
    rawDbTag: 'Raw DB',
    viewHud: 'LIVE HUD',
    viewCost: 'COST LEDGER',
    viewSettings: 'Settings',
    backToView: '← Back to {view}',
    settingsPageTitle: 'Plugin Settings',
    prefsBtnTitle: 'Display preferences (Theme · Currency · Language)',
    prefsPopoverTitle: 'DISPLAY PREFERENCES',
    prefsThemeLabel: 'Theme',
    prefsThemeNative: 'Follow Host',
    prefsThemeHud: 'Classic HUD',
    prefsCurrencyLabel: 'Currency',
    prefsLangLabel: 'Language',
    settingsBtnTitle: 'Plugin Settings',
    settingsUnsavedTip: 'Unsaved changes in Settings',
    versionBadgeTip: '{summary} · Click for version & build diagnostics',
    brandHomeTip: 'Return to {view}',
    refreshTooltip: 'Refresh raw Hermes DB cache',
    syncBtn: '↻ Refresh',
    syncing: '↻ Refreshing...',
    syncFailed: 'Refresh failed',
    statusApi404: 'Not Enabled',
    statusVersionOld: 'BACKEND OUTDATED',
    statusUiUpdate: 'UI UPDATE',
    statusOfflineShort: 'OFFLINE',
    statusDegraded: 'DEGRADED',
    syncSyncedBadge: 'SYNCED',
    hotReloadToast: 'Backend hot-reloaded ({build})',
    reloadPageBtn: 'Reload Page',
    syncWebStale: 'Server plugin updated to v{serverVer} ({serverUiBuild}), while this page is running v{uiVer} ({uiBuild}). Click Reload Page to load the latest UI.',
    syncDesktopStaleRelease: 'Server is running v{serverVer} ({serverUiBuild}), while this Desktop copy is v{uiVer} ({uiBuild}). On the same machine, click "Use v{serverVer} in the app" or run Ctrl+K → Reload desktop plugins; on a remote Desktop, update the local plugin copy.',
    syncDesktopStaleDev: 'Server UI build ({serverUiBuild}) differs from this Desktop copy ({uiBuild}) on v{uiVer}. Wait 1–2s for auto-reload, run Ctrl+K → Reload desktop plugins, or sync your remote Desktop copy.',
    syncBackendBehind: 'Backend plugin ({serverVer}, API v{actual}) is older than this UI (v{uiVer}, API v{expected}). Update Agent Monitor in Hermes Plugins (hot-reloads automatically without restarting Hermes Gateway), then click Retry.',
    buildIdentityTitle: 'PLUGIN VERSION & BUILD SYNC',
    uiBuildLabel: 'UI BUILD',
    apiBuildLabel: 'BACKEND BUILD',
    backendLoadedAtLabel: 'BACKEND LOADED',
    syncStatusLabel: 'SYNC STATUS',
    kpiScopeTip: 'Metrics reflect selected range ({range})',
    kpiCalls: 'CALLS',
    kpiTokens: 'TOKENS',
    kpiEstCost: 'EST. COST',
    kpiApproved: 'APPROVED',
    kpiPriced: 'PRICED',
    costKpiTooltip: 'Switch to multi-dimensional Cost Ledger',
    workerLabel: 'WORKER',
    liveBadge: '● LIVE',
    autoZoneBadge: 'AUTO ZONE',
    callsPerMinShort: 'calls/m',
    avgLatShort: 'avg lat',
    blockedCountBadge: '{n} BLK',
    untitledSession: 'Untitled session',
    projectAll: 'Project: All',
    providerAll: 'Vendor: All',
    modelAll: 'Model: All',
    agentAll: 'Agent: All',
    searchPlaceholder: 'Search tasks, prompts, commands...',
    resetFilters: 'Reset',
    retryConnect: 'Retry',
    dismissBtn: 'Dismiss',
    err404: 'Agent Monitor is not enabled for this profile yet. Open Hermes Plugins to enable Agent Monitor (hot-reloads automatically, no restart needed), then click Retry.',
    err404Profile: 'Agent Monitor is not enabled for profile "{profile}" yet. Run the command below in your terminal (or use Plugins → "+" Install from Git with j9kkk/hermes-plugins#agent-monitor), or switch back to the default profile.',
    copyEnableCmd: 'Copy Enable Command',
    copiedCmd: 'Copied',
    err409: 'Request conflict on {endpoint}: resource state has already changed.',
    err413: 'Request payload to {endpoint} exceeds the 2 MiB size limit.',
    err415: 'Unsupported media type on {endpoint} (expected application/json).',
    errGeneric: 'Monitor backend request failed ({endpoint}). Verify Agent Monitor is enabled in Hermes Plugins and the Dashboard API is reachable, then click Retry.',
    emptyGuide: 'Agent Monitor is ready (direct read-only raw Hermes DBs · zero duplication). Start any Hermes conversation or adjust the time range to inspect telemetry and costs.',
    gotIt: 'Dismiss',
    savedLabel: 'saved',
    estHoursSaved: 'Est. time saved',
    hoursSavedTooltip: 'Estimated operator hours saved across completed calls in this window',
    callsPerHr: 'CALLS/HR',
    autoOk: 'AUTO OK',
    askedLabel: 'ASKED',
    throughputTitle: 'THROUGHPUT · CALLS / BUCKET',
    zRiskLabel: 'Z-RISK',
    autoAskLabel: 'AUTO / ASK',
    callsPerMinLabel: 'CALLS / MIN',
    avgLatLabel: 'AVG LAT',
    funnelTitle: 'WORK FUNNEL',
    funnelFlow: 'Work Flow',
    funnelTokens: 'Token Funnel',
    approvePass: 'Approve',
    denyBlock: 'Deny',
    submitting: 'Sending...',
    approvalWaiting: 'APPROVAL · WAITING FOR DECISION',
    exactCommandLabel: 'Exact command',
    nativeMirrorBadge: 'NATIVE APPROVAL · NOTICE ONLY',
    nativeMirrorHint: 'Respond in Hermes native prompt (notification-only mirror)',
    notifMirrorTitle: 'Agent Monitor · Hermes Native Approval (Notice)',
    approvalFailed: 'Approval submission failed',
    approvalAlreadyResolved: 'This approval was already resolved. List refreshed.',
    liveTasksTitle: 'LIVE TASKS & APPROVALS',
    modelMixTitle: 'MODEL MIX · VENDOR',
    tokensAndCost: 'TOKENS & COST',
    decisionTraceTitle: 'DECISION TRACE',
    connectorCallsTitle: 'CONNECTOR CALLS',
    sandboxAuditTitle: 'SANDBOX AUDIT',
    appsUnit: 'APPS',
    openChat: 'Chat ↗',
    detailBtn: 'Detail',
    showingTopOf: 'Showing {shown} of {total}',
    tabProjects: 'Projects',
    tabProfiles: 'Profiles',
    tabWorkflows: 'Workflows',
    tabSessions: 'Sessions',
    settingsTabGuard: 'Guard & Approvals',
    settingsTabPricing: 'Model Pricing & FX',
    settingsTabSurfaces: 'UI Surfaces & Data Sources',
    saveBtn: 'Save',
    saving: 'Saving...',
    savedOk: '✓ Saved',
    recalculating: 'Applying...',
    saveFailed: 'Save failed',
    resetPatternsBtn: 'Reset Defaults',
    settingsStaleNotice: 'Backend settings changed while you were editing. Your unsaved edits were preserved.',
    reloadNow: 'Reload Latest',
    errInvalidNumber: 'Please enter valid non-negative numbers for all rate and FX fields.',
    errTimeoutRange: 'Gate approval timeout must be between 2000 and 26000 ms.',
    errRetentionRange: 'Retention days must be between 0 and 3650.',
    sessionDetailTitle: 'Session Detail',
    openInHermes: 'Open in Hermes ↗',
    closeBtn: '✕ Close',
    loading: 'Loading...',
    directCost: 'Session Direct Cost:',
    totalTokens: 'Total Tokens:',
    cacheSaved: 'Cache Saved:',
    modelCallsTitle: 'MODEL USAGE SUMMARY',
    toolsTitle: 'TOOLS',
    sessScopeFiltered: 'Filtered Scope',
    sessScopeAllTime: 'All-Time Session',
    sessWindowClippedBadge: 'Clipped',
    sessWindowClippedTip: 'Showing usage within active filter range only (all-time: {allCost})',
    sessWorkflowScopeNote: 'Opened from Workflow Run — showing full session usage (Workflow Run cost may be an allocated share)',
    sessAuxBadge: '+{n} aux',
    sessMainLoopTag: 'main',
    sessGroupsCallsMeta: '{groups} groups · {calls} calls',
    sessCacheWritePart: ' / write {writeTok}',
    sessReasoningSubPart: ' (incl. {reasTok} reas)',
    sessReasoningAnomalyBadge: 'Reasoning anomaly',
    sessReasoningAnomalyTip: 'Stored reasoning_tokens exceeded output_tokens (historical provider quirk); billed strictly by output_tokens',
    sessToolDeniedTag: 'ERR',
    noModelCalls: 'No model calls recorded for this session',
    noToolCalls: 'No tool calls recorded for this session',
    currentSession: 'Focused session',
    pendingApprovalsHeader: 'Pending High-Risk Approvals',
    statusOffline: 'Backend offline · Enable Agent Monitor in Plugins',
    statusLegacyFallback: 'Older backend (no /live-pulse) · Showing 24h fallback',
    statusReady: 'Today',
    statusSession: 'Sess',
    openHudLink: 'LIVE HUD ↗',
    openCostLink: 'Cost ↗',
    openSettingsLink: 'Settings',
    notifTitle: 'Agent Monitor · Approval Required',
    modeObserveTitle: 'Observe (Read-only Audit)',
    modeObserveDesc: 'Record high-risk shell commands in Sandbox logs without interrupting execution.',
    modeGateTitle: 'Gate (Interactive Approval)',
    modeGateDesc: 'Pause high-risk shell commands and wait for operator Approve/Deny in Dashboard or Statusbar.',
    modeBlockTitle: 'Block (Strict Deny)',
    modeBlockDesc: 'Immediately block shell commands matching high-risk regex patterns.',
    envLockedHint: 'Overridden by environment variable',
    envLockedDisabledHint: 'Locked by environment variable ({val}). Unset the env var to change via UI.',
    noProviderData: 'No vendor usage in selected range',
    noTasksData: 'No tasks or approvals in selected range',
    noTracesData: 'No decision traces in selected range',
    noSandboxData: 'Waiting for live shell commands (Command Guard hook)',
    guardBadgeObserve: 'OBSERVE · AUDIT ONLY',
    guardBadgeGate: 'GATE · ASK BEFORE RISKY',
    guardBadgeBlock: 'BLOCK · STRICT DENY',
    // Charts (04-charts.js)
    waitingThroughput: 'Waiting for throughput data...',
    waitingSeries: 'Waiting for series data...',
    noConnectorHeatmap: 'No connector activity matrix in range',
    noCostSeries: 'No cost time-series in range',
    pinnedHint: 'Pinned · Click chart or press ESC to dismiss',
    clickToPin: 'Click to pin details',
    closeShort: 'Close',
    tipCalls: 'Calls',
    tipPeriodCost: 'Period Cost',
    tipThroughputCalls: 'Throughput Calls',
    tipAskBlock: 'Asked / Blocked',
    tipAskBlockVal: '{asked} asked · {blocked} blocked',
    tipPeriodTokens: 'Period Tokens',
    tipSlotCalls: 'Slot Calls',
    tipConnectorTotal: 'Connector Total',
    tipAvgLatency: 'Avg Latency',
    tipSlotNum: 'Slot #{idx} / {total}',
    tipBarCost: 'Bucket Cost (Bar)',
    tipCumCost: 'Cumulative (Line)',
    tipCacheSaved: 'Cache Savings',
    tipApiCalls: 'API Calls',
    tipAvgShort: 'avg',
    tipTotalTokens: 'Total Tokens',
    badgeAutoSafe: 'AUTO SAFE',
    badgeRisky: 'RISK EVENT',
    // 3D Funnel (05-funnel3d.js)
    tokCacheRead: 'Cache Read',
    tokNewInput: 'New Input',
    tokOutput: 'Output',
    tokReasoning: 'Reasoning',
    tokCacheWrite: 'Cache Write',
    funnelInTokens: 'IN · TOKEN MIX',
    funnelTopModels: 'TOP MODELS',
    clickToFilter: 'Click to filter',
    filteredTag: 'Filtered',
    noModelData: 'No model usage',
    funnelInChannels: 'IN · SOURCES',
    sourcesCount: '{n} sources',
    waitingTraffic: 'Waiting for traffic...',
    funnelTopProjects: 'TOP PROJECTS',
    noProjectData: 'No project records',
    funnelOtherChannels: 'Other (+{n})',
    funnelCacheCore: 'CACHE · COMPRESSION',
    funnelPromptCacheHit: 'PROMPT CACHE HIT',
    funnelUnitCost: 'UNIT COST · EFFICIENCY',
    funnelEffPerMTok: 'Effective / 1M tok',
    funnelAvgPerCall: 'Avg / API call',
    funnelAvgPerSess: 'Avg / session',
    funnelTopCostProjects: 'TOP COST PROJECTS',
    noProjectCost: 'No project spend',
    funnelPipeline: 'PIPELINE · EXECUTION',
    funnelToolsPerCall: '{n} tools/call',
    stageSessions: '① Sessions',
    stageApiCalls: '② Model Calls',
    stageTools: '③ Tool Execs',
    stageGuard: '④ Guard Gate',
    askedShort: 'ask',
    blockedShort: 'blk',
    stageSessEndedShort: '{n} done',
    stageSessRunningShort: '{n} active',
    stageSessTip: '{total} sessions ({root} root, {sub} sub · {done} ended, {run} active) · Click to view sessions',
    stageCallsAuxShort: '{n} aux',
    stageCallsPerSess: '{n}/sess',
    stageCallsTip: '{total} model API calls ({main} main, {aux} aux · avg {perSess}/session)',
    stageCallsClippedNote: ' · incl. cumulative calls from window-spanning sessions',
    stageToolsTip: '{tools} tool executions ({tools}/{calls} = {rate} tools/call){breakdown} · Click to locate connector heatmap',
    stageGuardNoTools: 'No tool executions evaluated in window · Click to open guard settings',
    stageGuardTip: 'Auto-passed {auto}/{total} ({pct}%) · Approvals {asked} ({approved} ok / {denied} denied / {pending} pending) · Policy blocked {policy} · Click to inspect',
    funnelCacheHit: 'CACHE HIT {pct}%',
    funnelOutRecent: 'OUT · RECENT',
    clickForDetail: 'Click for detail',
    openOriginalChat: 'Open original chat',
    noDeliverables: 'No deliverables in window',
    funnelDragHint: '{sess} sess → {calls} calls · {tools} tools · Drag to rotate 3D funnel',
    funnelCacheShort: 'Cache {pct}%',
    funnelInShort: 'In {pct}%',
    funnelOutShort: 'Out {pct}%',
    funnelSessUnit: 'SESS',
    funnelSpinReadout: 'SPIN {deg}°',
    funnelSummaryLine: '{sess} SESS · {pct}% CACHE · {tools} TOOLS/CALL',
    funnelOutInclReas: '{out} (incl. {reas} reas)',
    cacheHitFormulaTip: 'Prompt cache hit ratio: cacheRead / (input + cacheRead + cacheWrite)',
    cacheSavingsEstTip: 'Estimated prompt cache read discount savings (cacheRead × (inputRate − cacheReadRate))',
    promptCacheBadge: 'PROMPT CACHE',
    sessUnitShort: 'sess',
    subUnitShort: 'sub',
    sessionsPageRange: 'Showing {from}–{to} of {total}',
    prevPageBtn: '← Prev',
    nextPageBtn: 'Next →',
    // Cost Ledger (06-page.js)
    costTotalTitle: 'TOTAL COST',
    pricedSuffix: '{pct}% PRICED',
    costCacheSavingsTitle: 'CACHE SAVINGS',
    cacheReadPrefix: 'Cache read {tokens}',
    costWorkflowsTitle: 'WORKFLOWS',
    workflowsSuffix: '{n} FLOWS',
    workflowTasksNote: '{tasks} tasks · {rej} rej',
    costHintsTitle: 'OPTIMIZATION HINTS',
    hintsShareSuffix: '{pct}% OF SPEND',
    hintsExpandAction: 'Inspect 4 categories ▾',
    hintsCollapseAction: 'Hide breakdown ▴',
    hintsDedupNote: 'Deduplicated across categories (individual buckets may overlap — do not sum)',
    hintsNoSpend: 'No spend recorded in window',
    wasteReworkTitle: 'Rework',
    wasteReworkTip: 'Normal runs executed after a rejection (changes_requested)',
    wasteReworkMeta: '{tasks} tasks · {rej} rej',
    wasteAnomalyTitle: 'Failures & Blocked',
    wasteAnomalyTip: 'Runs ended in failed, cancelled, timed_out, crashed, or blocked',
    wasteAnomalyMeta: '{fail} fail · {blk} blk',
    wasteLongTitle: 'Long Sessions (≥60c)',
    wasteLongTip: 'Sessions with ≥60 API calls where growing context inflates prompt cost',
    wasteLongMeta: '{sess} sess · avg {tok}/c',
    wasteLowCacheTitle: 'Low Cache (<80%)',
    wasteLowCacheTip: 'Sessions with ≥50K prompt tokens and prompt cache hit ratio <80%',
    wasteLowCacheMeta: '{sess} sess · {ch}',
    wasteWorstPrefix: 'Top: {name}',
    wasteFilterSessionsBtn: 'View Sessions →',
    wasteInspectWorkflowBtn: 'Open Workflow →',
    excludeCronLabel: 'Exclude cron',
    cronExcludedTip: 'Excluded {n} cron sess ({cost})',
    evFull: 'Full',
    evPartial: 'Partial',
    evNone: 'None',
    evTip: 'Runs: {attr}/{total} attributed · {excl} excluded · {unres} unresolved',
    crossProfileWarn: 'Some workflow runs belong to other profiles ({profiles}) excluded by active-profile isolation. Displayed workflow costs may be partial.',
    externalHistoryNotice: 'Some historical workflow runs reference another host path or removed profile ({profiles}) and cannot be read on this host.',
    openSurfacesBtn: 'Enable in Settings →',
    pageLoadingTag: 'Loading page…',
    segInitial: 'Initial',
    segRework: 'Rework',
    segFailure: 'Failure',
    segBlocked: 'Blocked',
    segOther: 'Other',
    avgPerSession: 'AVG / SESSION',
    dailyBurnPrefix: 'Daily {cost} · {n} sess',
    costTrendTitle: 'COST TREND',
    costTrendLegend: 'BAR=Bucket · LINE=Cumulative',
    modelCostTitle: 'MODEL COST SHARE',
    officialList: 'OFFICIAL LIST',
    pricingSourceMixed: 'MIXED SOURCES',
    pricingSourceActual: 'PROVIDER ACTUAL',
    pricingSourceIncluded: 'SUBSCRIPTION',
    pricingSourceLocal: 'LOCAL FREE',
    pricingSourceEstimate: 'HERMES ESTIMATE',
    pricingSourceUnpriced: 'UNPRICED',
    noModelCostData: 'No model spend in selected range',
    crossProfileNote: 'Cross-profile project totals ({n} projects{extra}) · Click row to filter',
    projectDimSingleNote: 'Active-profile project totals ({n} projects{extra}) · Click row to filter',
    unassignedExcluded: ' · non-project {cost} excluded',
    profileDimNote: 'Grouped by Agent / Profile ({n} profiles) · Click row to filter',
    clickChatHint: 'Click "Chat ↗" to jump directly to the Hermes session',
    thProject: 'Project',
    thTotalCost: 'Total Cost',
    thShare: 'Share',
    thCacheSaved: 'Cache Saved',
    thKanbanChains: 'Kanban Chains',
    thDirectChat: 'Direct Chat',
    thCallsTokens: 'Calls / Tokens',
    thTopModel: 'Top Model',
    thProfile: 'Profile',
    thProjectCost: 'Project Cost',
    thGeneralCost: 'Non-Project',
    thTopProjects: 'Top Projects',
    wfSortRework: 'Rework',
    wfSortCost: 'Total Cost',
    wfSortRejections: 'Rejections',
    wfSortRecent: 'Recent',
    wfSummaryNote: '{total} workflows · {full} full / {partial} partial evidence',
    thWorkflow: 'Workflow',
    thStatus: 'Status',
    thCostSplit: 'Cost & Split',
    thReworkAnom: 'Rework / Anomalies',
    thTasksRuns: 'Tasks / Runs',
    thRoles: 'Roles',
    thEvidence: 'Evidence',
    noWorkflowsData: 'No attributed Kanban workflows in selected range',
    wfBackBtn: '← Workflows',
    wfOriginSessionBtn: 'Origin Chat ↗',
    wfOutOfWindowNotice: 'No runs in active range ({range}). Showing full-lifecycle attribution.',
    wfWindowTruncTag: 'window partial · life {cost}',
    wfKpiLifecycle: 'LIFECYCLE COST',
    wfKpiWindowSub: 'In window: {cost}',
    wfKpiPostRej: 'POST-REJECTION',
    wfKpiPostRejSub: '{rej} rej · {failRew} fail in rework',
    wfKpiDuration: 'WALL / ACTIVE',
    wfKpiCacheTok: 'CACHE & TOKENS',
    wfTaskTreeTitle: 'TASK TREE ({n})',
    wfExpandAllBtn: 'Expand All',
    wfCollapseDeepBtn: 'Collapse Deep',
    wfShowAllRunsBtn: 'All Tasks',
    wfRunTimelineTitle: 'RUN TIMELINE ({n})',
    wfSharedRefBadge: 'Shared ref',
    wfSharedRefTip: 'Shared dependency reference — cost is counted once under its primary node (not double-counted)',
    wfNoRuns: 'No recorded runs for this selection',
    wfOutsideWindowTag: 'Outside window',
    wfReworkStageTag: 'Rework',
    wfRejectedTag: 'Rejected',
    wfAttrDirect: 'Direct',
    wfAttrShared: 'Shared',
    wfAttrInherited: 'Inherited',
    wfAttrWeak: 'Weak match',
    wfAttrLocalFree: 'Local free',
    wfAttrUnpriced: 'Unpriced',
    wfAttrExcluded: 'Profile excluded',
    wfAttrUnattributed: 'Unresolved',
    wfShowReasonBtn: 'Show reason',
    wfHideReasonBtn: 'Hide reason',
    wfViewSwimlane: 'Swimlane Flow',
    wfViewTree: 'Task Tree',
    wfFilterAllRuns: 'All Runs',
    wfFilterIssuesOnly: 'Rework & Anomalies',
    wfSwimlaneGap: 'Idle {dur}',
    wfSwimlaneStackBadge: '×{n} runs',
    wfSwimlaneExpandStack: 'Expand {n} stacked runs',
    wfSwimlaneCollapseStack: 'Collapse stack',
    wfSwimlaneZeroRunsToggle: '{n} unexecuted (0-run) related tasks',
    wfSwimlaneNoVisibleRuns: 'No matching runs under current filter',
    wfSwimlaneHint: 'Click any node to inspect runs, DAG links & subtasks',
    wfSwimlaneClearSel: 'Clear focus',
    wfDrawerRelatedTitle: 'Related & Subtasks ({n})',
    wfRelUpstream: 'Upstream',
    wfRelSubtask: 'Subtask',
    wfRelDownstream: 'Downstream',
    wfLegendHandoff: 'Handoff',
    wfLegendRejection: 'Rejection Loop',
    wfLegendDag: 'Selected DAG',
    wfLaneOther: 'other',
    wfDetailNotFound: 'Workflow not found or unavailable under current profile scope.',
    sessHintAll: 'All Sessions',
    sessHintLong: 'High Calls ≥60c',
    sessHintLowCache: 'Low Cache <80%',
    sessCacheColTip: 'Prompt cache hit ratio',
    thSessionTitle: 'Session Title',
    thProjectRole: 'Project / Agent',
    thKanbanCard: 'Kanban Card',
    thTreeCost: 'Tree Cost (incl. Sub)',
    thDirectSessionCost: 'Session Cost',
    thTokensCalls: 'Tokens / Calls',
    thActions: 'Actions',
    noProjectsData: 'No project costs in selected range',
    noProfilesData: 'No profile usage in selected range',
    noSessionsData: 'No sessions found in selected range',
    // Settings (06-page.js)
    guardPolicyTitle: 'HIGH-RISK COMMAND GUARD POLICY',
    timeoutRetentionTitle: 'TIMEOUT & LOG RETENTION',
    timeoutLabel: 'Gate Approval Timeout (ms, 2000–26000)',
    fallbackTimeoutLabel: 'Fallback on Timeout (on_timeout)',
    timeoutEscalate: 'escalate — Hand back to Hermes native prompt',
    timeoutAllow: 'allow — Allow command on timeout',
    timeoutBlock: 'block — Block command on timeout',
    retentionLabel: 'Live Trace & Sandbox Retention (days, raw ledger unaffected)',
    regexPatternsTitle: 'HIGH-RISK REGEX PATTERNS (ONE PER LINE)',
    thCanonicalModel: 'Canonical Model',
    thVendor: 'Vendor',
    thUsage: 'History Usage',
    thInputRate: 'Input ($/1M)',
    thOutputRate: 'Output ($/1M)',
    thCacheRead: 'Cache Read',
    thCacheWrite: 'Cache Write',
    thNote: 'Note',
    thRowActions: 'Actions',
    // Pricing v2 UI
    prSaveCountBtn: 'Save Pricing ({n})',
    prNoPendingChanges: 'No Unsaved Changes',
    prDiscardChanges: 'Discard',
    prFxCardTitle: 'EXCHANGE RATE (USD → CNY)',
    prFxPreviewHint: 'Base conversion: $1 / 1M tok ≈ ¥{cny} / 1M tok',
    prFxFetchBtn: '↻ Live FX',
    prFxFetching: 'Fetching...',
    prFxFetchedBanner: 'Live rate: 1 USD = ¥{rate} ({source})',
    prFxApplyNow: 'Apply Now',
    prFxStageToDraft: 'Stage in Draft',
    prFxResetBtn: 'Reset',
    prFxSrcBuiltin: 'Built-in Default',
    prFxSrcManual: 'Manual',
    prChCardTitle: 'CHANNEL MULTIPLIERS',
    prChHelpText: 'Billing factor (1.0 = list price, 0.5 = 50% off, 0 = free; matched by billing_provider)',
    prChExpandAll: 'Show All ({n})',
    prChCollapse: 'Compact',
    prChAddBtn: '+ Channel',
    prChResetAll: 'Reset 1.0',
    prChNamePh: 'channel (e.g. oneapi)',
    prChObservedTip: 'Observed in Hermes history',
    prUnmatchedBanner: 'Found {n} model(s) used in history with no pricing (currently $0):',
    prSearchPh: 'Search model / vendor / note (press /)...',
    prVendorAll: 'All Vendors ({n})',
    prFilterAll: 'All ({n})',
    prFilterUsed: 'Used ({n})',
    prFilterCustom: 'Custom ({n})',
    prSortUsage: 'Sort: Usage / Spend',
    prSortModel: 'Sort: Model (A–Z)',
    prSortVendor: 'Sort: Vendor',
    prSortInput: 'Sort: Input Rate',
    prSortOutput: 'Sort: Output Rate',
    prSortCacheRead: 'Sort: Cache Read',
    prSortCacheWrite: 'Sort: Cache Write',
    prShowCnySub: '¥ Preview',
    prAddModelToggle: '+ Add Model',
    prSyncCatalogBtn: '↻ Sync Catalog',
    prExportBtn: 'Export',
    prImportBtn: 'Import',
    prResetAllBtn: 'Reset All',
    prResetAllConfirm: 'Confirm Reset All?',
    prCancelBtn: 'Cancel',
    prAddCardTitle: 'ADD / OVERRIDE CUSTOM MODEL',
    prAddHint: 'Added models join your unsaved draft — click Save Pricing in the top-right to persist and recalculate history.',
    prFieldModelKey: 'Canonical Model Key',
    prFieldVendor: 'Vendor',
    prFieldNote: 'Note',
    prFieldInput: 'Input ($/1M)',
    prFieldOutput: 'Output ($/1M)',
    prFieldCacheRead: 'Cache Read ($/1M)',
    prFieldCacheWrite: 'Cache Write ($/1M)',
    prAddConfirmBtn: 'Add to Catalog',
    prBadgeOverride: 'Modified',
    prBadgeCustom: 'Custom',
    prBadgeSynced: 'Synced',
    prBadgeDirty: 'Unsaved',
    prOfficialLinkTip: 'Open official pricing documentation',
    extLinkCopied: 'Copied pricing link to clipboard: {url}',
    extLinkOpenFailed: 'Unable to open external link: {url}',
    prRowResetTip: 'Reset this model to built-in default',
    prRowDeleteTip: 'Delete custom/synced model',
    prEmptyMatch: 'No models match your search or filter criteria.',
    prFooterSummary: 'Showing {shown} of {total} models · Base unit: USD / 1M tokens',
    prSyncModalTitle: 'Sync Model Pricing Catalog',
    prSyncSourceLabel: 'Select Pricing Data Source',
    prSrcModelsDev: 'Models.dev API (Recommended · Official List)',
    prSrcOpenRouter: 'OpenRouter API (Fastest New Models)',
    prSrcLiteLLM: 'LiteLLM Catalog (Widest Coverage)',
    prSrcCustomUrl: 'Custom HTTPS JSON URL',
    prCustomUrlPh: 'https://example.com/pricing.json',
    prSyncThModel: 'Model',
    prSyncThChange: 'Change',
    prSyncPreviewBtn: 'Fetch & Preview Diff',
    prSyncPreviewing: 'Fetching & comparing...',
    prSyncSummary: 'Fetched {fetched} · Price updates {updated} · New {added} · Locked {locked} · Unchanged {unchanged}',
    prSyncTabUpdated: 'Updates ({n})',
    prSyncTabAdded: 'New Models ({n})',
    prSyncTabLocked: 'User Locked ({n})',
    prSyncSearchPh: 'Filter diff by model or vendor...',
    prSyncSelectVisible: 'Select Visible',
    prSyncClearSelection: 'Clear Selection',
    prSyncOverwriteLocked: 'Also overwrite user-locked models',
    prSyncLockedDisabledTip: 'Enable "Also overwrite user-locked models" below to select locked entries',
    prSyncDirtyWarn: 'You have {n} unsaved edit(s) in the pricing table. Save or discard them before applying a catalog sync so nothing is lost.',
    prSyncApplyBtn: 'Apply Selected ({n})',
    prSyncApplying: 'Applying...',
    prSyncNoItems: 'No items in this category.',
    prSyncDoneMsg: 'Synced {applied} model(s) (skipped {skipped} locked)',
    prSyncUsedBadge: 'Used',
    prSyncUnmatchedBadge: 'Unpriced',
    prSyncShowMore: 'Show +{n} more ({remaining} left)',
    prSyncShowAll: 'Show all ({total})',
    prSyncNewBadge: 'NEW',
    prSyncMetaLabel: 'Sync: {source} ({count}) · {date}',
    diagSourceOfTruth: 'SOURCE OF TRUTH · ZERO TELEMETRY.DB',
    diagProfiles: 'PROFILES (state.db)',
    diagKanbanBoards: 'KANBAN BOARDS',
    diagUsageRows: '{n} usage rows',
    diagRawDbSize: 'RAW HERMES DB SIZE',
    diagBuildMs: 'build {ms} ms',
    diagRuntimeDb: 'RUNTIME.DB (CONTROL)',
    diagRuntimeCounts: 'ask:{ask} tr:{tr} sb:{sb}',
    sessTokenBreakdown: 'in {inTok} / cache {cacheTok} / out {outTok}',
    unsavedNavTitle: 'Unsaved Changes in Settings',
    unsavedNavMsg: 'You have unsaved edits in Settings. Leave without saving or stay to save them?',
    unsavedNavStay: 'Stay & Edit',
    unsavedNavLeave: 'Discard & Leave',
    ariaClosePopover: 'Close',
    ariaRefreshNow: 'Refresh raw Hermes data',
    ariaFilterProject: 'Filter by project',
    ariaFilterVendor: 'Filter by vendor',
    ariaFilterModel: 'Filter by model',
    ariaFilterAgent: 'Filter by agent',
    ariaSearchFilter: 'Search tasks, prompts, commands',
    ariaFxRate: 'USD to CNY exchange rate',
    ariaLivePushTip: 'Event bridge subscription active',
    cmdOpenHud: 'Agent Monitor: Open Live HUD',
    cmdOpenCost: 'Agent Monitor: Open Cost Ledger',
    cmdOpenSettings: 'Agent Monitor: Open Settings (Guard & Pricing)',
    cmdToggleCurrency: 'Agent Monitor: Toggle Currency (USD / CNY)',
    cmdToggleLang: 'Agent Monitor: Switch Language (EN / ZH)',
    cmdSyncHermes: 'Agent Monitor: Refresh Raw Hermes Data',
    prImportModalTitle: 'Import Pricing JSON',
    prImportHint: 'Choose a previously exported pricing JSON file or paste JSON below. Existing pricing will be replaced after strict validation.',
    prImportChooseFile: 'Choose .json File',
    prImportApplyBtn: 'Validate & Import',
    prImportErrJson: 'Invalid JSON syntax.',
    prImportErrRead: 'Failed to read the selected JSON file.',
    prImportErrSize: 'Selected file exceeds the 2 MiB size limit.',
    prExportDone: 'Exported pricing JSON',
    prErrChannelEmpty: 'Channel name must be non-empty.',
    prErrDuplicateChannel: 'Channel "{name}" already exists.',
    prErrNoBuiltinChannels: 'Built-in channel list unavailable; reload pricing settings before resetting.',
    prErrModelKeyEmpty: 'Please enter a valid model key.',
    desktopSurfacesCardTitle: 'HERMES DESKTOP UI SURFACES',
    webSurfacesHiddenHint: 'Desktop statusbar, Kanban badges, and sidebar session tags are available in Hermes Desktop.',
    toggleStatusbarChip: 'Statusbar live cost & approval chip',
    toggleKanbanBadges: 'Kanban card & chain cost badges',
    toggleSessionBadges: 'Sidebar session row cost tags',
    analyticsScopeCardTitle: 'ANALYTICS SCOPE & PROFILE ISOLATION',
    toggleIncludeAllProfiles: 'Aggregate read-only analytics across all local profiles (opt-in)',
    includeAllProfilesHint: 'Off by default: only the active profile is read. Settings, pricing, and approval decisions always stay isolated to the active profile.',
    diagScopeActiveOnly: 'ACTIVE PROFILE: {profile}',
    diagScopeAllProfiles: 'ALL PROFILES (OPT-IN) · ACTIVE: {profile}',
    projectAliasesCardTitle: 'PROJECT ALIASES & IGNORED WORKSPACES',
    projectAliasesLabel: 'Project Aliases (alias=project-key per line)',
    ignoredWorkspacesLabel: 'Ignored Workspaces (comma-separated)',
    rawSourcesDiagTitle: 'DIRECT READ-ONLY SOURCE DIAGNOSTICS',
    // Surfaces (07-surfaces.js)
    sbTodayCost: 'TODAY COST',
    sbCacheSaved: 'CACHE SAVED',
    sbCacheHit: 'CACHE HIT',
    sbTokens: 'TOKENS',
    sbApiCalls: 'API CALLS',
    sbSessions: 'SESSIONS',
    sbOfflineBanner: 'Backend unreachable ({detail}). Enable or update Agent Monitor in Plugins (hot-reloads automatically, no Gateway restart needed).',
    sbLegacyBanner: 'Backend API is older than this UI — showing 24h fallback. Update Agent Monitor in Plugins (no Gateway restart needed).',
    sbUiStaleHint: 'UI build differs from server ({serverUiBuild}). Reload desktop plugins or sync your local copy.',
    sbApprovalFailed: 'Approval submission failed',
    sbSyncFailed: 'Agent Monitor refresh failed',
    sbRefreshedMsg: 'Refreshed {calls} API calls ({ms}ms)',
    sbRefreshDone: 'Refresh completed',
    sbCurrencySwitched: 'Currency switched to {cur}',
    sbLangSwitched: 'Language switched to {lang}',
    kbChainTip: 'Chain {chain} (self {self}, +{sub} sub)',
    kbCostTip: 'Cost {cost}',
    kbSavedTip: 'saved {cost}',
    kbTokensAcross: '{tokens} across {calls} API calls',
    sessPendingApproval: 'Agent Monitor: {n} pending approval(s)',
    sessCacheShort: '{pct}% cache',
    unmappedGeneral: 'General',
  },
  zh: {
    rawDbTag: '原始库直读',
    viewHud: '实时看板',
    viewCost: '成本账本',
    viewSettings: '插件设置',
    backToView: '← 返回{view}',
    settingsPageTitle: '插件设置',
    prefsBtnTitle: '显示偏好（主题 · 货币 · 语言）',
    prefsPopoverTitle: '显示偏好',
    prefsThemeLabel: '外观主题',
    prefsThemeNative: '跟随主题',
    prefsThemeHud: '经典 HUD',
    prefsCurrencyLabel: '计价货币',
    prefsLangLabel: '界面语言',
    settingsBtnTitle: '插件设置',
    settingsUnsavedTip: '设置中有未保存的修改',
    versionBadgeTip: '{summary} · 点击查看版本与双端构建诊断',
    brandHomeTip: '返回{view}',
    refreshTooltip: '刷新原始库缓存',
    syncBtn: '↻ 刷新缓存',
    syncing: '↻ 刷新中...',
    syncFailed: '刷新失败',
    statusApi404: '未启用',
    statusVersionOld: '后端版本滞后',
    statusUiUpdate: '界面有更新',
    statusOfflineShort: '后端离线',
    statusDegraded: '降级模式',
    syncSyncedBadge: '已同步',
    hotReloadToast: '后端已热更新 ({build})',
    reloadPageBtn: '立即刷新',
    syncWebStale: '服务端插件已更新至 v{serverVer}（{serverUiBuild}），当前页面仍为 v{uiVer}（{uiBuild}）。点击「立即刷新」即可加载最新界面。',
    syncDesktopStaleRelease: '服务端已运行 v{serverVer}（{serverUiBuild}），当前 Desktop 前端为 v{uiVer}（{uiBuild}）。本机可在插件页点击「Use v{serverVer} in the app」或按 Ctrl+K 执行 Reload desktop plugins；跨机 Desktop 请同步更新本地插件副本。',
    syncDesktopStaleDev: '同版本 v{uiVer} 下服务端前端构建（{serverUiBuild}）与当前 Desktop 副本（{uiBuild}）不一致。本地可等待 1–2 秒自动热重载或按 Ctrl+K → Reload desktop plugins；跨机开发请运行同步脚本。',
    syncBackendBehind: '后端插件（{serverVer}，API v{actual}）低于当前前端所需版本（v{uiVer}，API v{expected}）。请在 Hermes 插件页更新 Agent Monitor（自动热重载生效，无需重启 Hermes Gateway），完成后点击重试。',
    buildIdentityTitle: '插件版本与双端构建指纹',
    uiBuildLabel: '前端构建 (UI)',
    apiBuildLabel: '后端构建 (API)',
    backendLoadedAtLabel: '后端热加载时间',
    syncStatusLabel: '双端同步状态',
    kpiScopeTip: '当前顶栏汇总口径：{range}',
    kpiCalls: '调用次数',
    kpiTokens: 'TOKEN 量',
    kpiEstCost: '估算成本',
    kpiApproved: '审批通过率',
    kpiPriced: '已定价率',
    costKpiTooltip: '点击切换多维成本账本',
    workerLabel: '工作节点',
    liveBadge: '● 实时',
    autoZoneBadge: '自动放行区',
    callsPerMinShort: '调用/分',
    avgLatShort: '均延迟',
    blockedCountBadge: '{n} 拦截',
    untitledSession: '未命名会话',
    projectAll: '项目: 全部',
    providerAll: '厂商: 全部',
    modelAll: '模型: 全部',
    agentAll: 'Agent: 全部',
    searchPlaceholder: '搜索任务 / 需求 / 命令...',
    resetFilters: '重置筛选',
    retryConnect: '重试连接',
    dismissBtn: '关闭',
    err404: '当前尚未启用 Agent Monitor。请在 Hermes「插件」页开启 Agent Monitor（开启后自动生效，无需重启），然后点击重试。',
    err404Profile: '当前 Profile「{profile}」尚未启用 Agent Monitor。请在终端复制执行下方命令安装并启用（或在插件页右上角「+」通过 Git 地址 j9kkk/hermes-plugins#agent-monitor 安装到该 Profile），也可切回 default 查看。',
    copyEnableCmd: '复制启用命令',
    copiedCmd: '已复制',
    err409: '接口 {endpoint} 请求冲突：目标状态已发生变更。',
    err413: '发送到 {endpoint} 的请求体超过 2 MiB 大小限制。',
    err415: '接口 {endpoint} 不支持的媒体类型（需要 application/json）。',
    errGeneric: '监控后端请求失败（{endpoint}），请确认 Agent Monitor 插件已启用且 Dashboard API 可达后点击重试。',
    emptyGuide: 'Agent Monitor 已就绪（直读 Hermes 原始 SQLite · 零历史数据副本）。发起任意对话或切换时间范围即可实时查看遥测与成本账本。',
    gotIt: '知道了',
    savedLabel: '省',
    estHoursSaved: '估算节省工时',
    hoursSavedTooltip: '基于当前窗口已完成调用估算节省的人工耗时',
    callsPerHr: '调用/小时',
    autoOk: '自动放行',
    askedLabel: '需确认',
    throughputTitle: 'THROUGHPUT · 吞吐与安全',
    zRiskLabel: 'Z-RISK',
    autoAskLabel: '自动放行率',
    callsPerMinLabel: '调用 / 分',
    avgLatLabel: '平均延迟',
    funnelTitle: 'WORK FUNNEL · 工作漏斗',
    funnelFlow: '工作流',
    funnelTokens: 'Token 漏斗',
    approvePass: '批准放行',
    denyBlock: '拒绝拦截',
    submitting: '提交中...',
    approvalWaiting: 'APPROVAL · 等待确认',
    exactCommandLabel: '完整执行命令',
    nativeMirrorBadge: '原生审批 · 仅通知',
    nativeMirrorHint: '请在 Hermes 原生弹窗或终端中确认（此处为只读镜像通知）',
    notifMirrorTitle: 'Agent Monitor · Hermes 原生审批通知',
    approvalFailed: '审批提交失败',
    approvalAlreadyResolved: '该审批已被其他端处理或超时，已自动刷新列表。',
    liveTasksTitle: 'LIVE TASKS · 任务流与审批',
    modelMixTitle: 'MODEL MIX · 厂商分布',
    tokensAndCost: 'TOKEN 与费用',
    decisionTraceTitle: 'DECISION TRACE · 决策日志',
    connectorCallsTitle: 'CONNECTOR CALLS · 连接器',
    sandboxAuditTitle: 'SANDBOX · 沙箱审计',
    appsUnit: '连接器',
    openChat: '对话 ↗',
    detailBtn: '明细',
    showingTopOf: '显示前 {shown} / 共 {total}',
    tabProjects: '按项目',
    tabProfiles: '按 Profile',
    tabWorkflows: '工作流',
    tabSessions: '会话明细',
    settingsTabGuard: '审批与安全守护',
    settingsTabPricing: '模型价目与汇率',
    settingsTabSurfaces: '界面集成与数据源',
    saveBtn: '保存',
    saving: '保存中...',
    savedOk: '✓ 已保存生效',
    recalculating: '实时生效中...',
    saveFailed: '保存失败',
    resetPatternsBtn: '恢复默认规则',
    settingsStaleNotice: '编辑期间检测到后端配置变更，已保留你的未保存修改。',
    reloadNow: '重新加载',
    errInvalidNumber: '汇率与各项单价必须为有效的非负数字。',
    errTimeoutRange: 'Gate 等待超时须在 2000–26000 ms 之间。',
    errRetentionRange: '日志留存天数须在 0–3650 之间。',
    sessionDetailTitle: 'Session 明细',
    openInHermes: '在 Hermes 打开对话 ↗',
    closeBtn: '✕ 关闭',
    loading: '加载中...',
    directCost: '本会话直接成本:',
    totalTokens: '总 Token:',
    cacheSaved: '缓存节省:',
    modelCallsTitle: '模型用量汇总',
    toolsTitle: '工具调用记录',
    sessScopeFiltered: '当前筛选范围',
    sessScopeAllTime: '会话全周期',
    sessWindowClippedBadge: '窗口截断',
    sessWindowClippedTip: '当前仅统计所选时间/筛选范围内的用量（全周期：{allCost}）',
    sessWorkflowScopeNote: '从工作流 Run 进入 — 下方展示该会话完整用量（工作流节点成本可能为按次/按段分摊值）',
    sessAuxBadge: '+{n} 辅助',
    sessMainLoopTag: '主循环',
    sessGroupsCallsMeta: '{groups} 组 · {calls} 次调用',
    sessCacheWritePart: ' / 缓存写 {writeTok}',
    sessReasoningSubPart: ' (含思考 {reasTok})',
    sessReasoningAnomalyBadge: '思考计数异常',
    sessReasoningAnomalyTip: '原始库 reasoning_tokens 大于 output_tokens（历史模型回报异常）；已严格按 output_tokens 计费，不重复放大',
    sessToolDeniedTag: '异常',
    noModelCalls: '该会话暂无模型调用记录',
    noToolCalls: '该会话暂无工具调用记录',
    currentSession: '当前会话',
    pendingApprovalsHeader: '待审批高危命令',
    statusOffline: '后端未挂载 · 请在插件页启用 Agent Monitor',
    statusLegacyFallback: '后端版本较旧（无 /live-pulse）· 展示 24h 降级数据',
    statusReady: '今日',
    statusSession: '会话',
    openHudLink: 'HUD ↗',
    openCostLink: '账本 ↗',
    openSettingsLink: '配置',
    notifTitle: 'Agent Monitor · 待审批高危命令',
    modeObserveTitle: 'Observe · 仅观测审计',
    modeObserveDesc: '命中高危正则时仅写入 Sandbox 审计日志，不阻断命令执行。',
    modeGateTitle: 'Gate · 交互式拦截审批',
    modeGateDesc: '命中高危命令时暂停执行，在看板/状态栏弹窗等待人工批准或拒绝。',
    modeBlockTitle: 'Block · 严格拦截',
    modeBlockDesc: '命中高危命令时立即拒绝执行并写入安全拦截记录。',
    envLockedHint: '当前被环境变量覆盖',
    envLockedDisabledHint: '该项已被环境变量锁定（{val}），需移除对应环境变量后才能在界面修改。',
    noProviderData: '当前筛选范围内暂无厂商用量',
    noTasksData: '当前范围内暂无任务或审批记录',
    noTracesData: '当前范围内暂无决策日志',
    noSandboxData: '等待实时 Shell 命令审计（由 Command Guard Hook 记录）',
    guardBadgeObserve: 'OBSERVE · 仅审计',
    guardBadgeGate: 'GATE · 高危需审批',
    guardBadgeBlock: 'BLOCK · 高危直拦',
    // Charts (04-charts.js)
    waitingThroughput: '等待吞吐数据...',
    waitingSeries: '等待吞吐序列数据...',
    noConnectorHeatmap: '当前范围内暂无连接器调用矩阵',
    noCostSeries: '当前范围内暂无成本时间序列数据',
    pinnedHint: '已锁定 · 点击图表或按 ESC 取消',
    clickToPin: '点击可锁定明细',
    closeShort: '关闭',
    tipCalls: '调用次数',
    tipPeriodCost: '时段成本',
    tipThroughputCalls: '吞吐调用',
    tipAskBlock: '需确认 / 拦截',
    tipAskBlockVal: '{asked} 问询 · {blocked} 拦截',
    tipPeriodTokens: '时段 Token',
    tipSlotCalls: '该时段调用',
    tipConnectorTotal: '连接器总调用',
    tipAvgLatency: '平均响应延迟',
    tipSlotNum: '时段 #{idx} / {total}',
    tipBarCost: '分段成本 (Bar)',
    tipCumCost: '累计成本 (Line)',
    tipCacheSaved: '缓存节省',
    tipApiCalls: 'API 调用',
    tipAvgShort: '均',
    tipTotalTokens: 'Token 总量',
    badgeAutoSafe: 'AUTO SAFE',
    badgeRisky: '风险事件',
    // 3D Funnel (05-funnel3d.js)
    tokCacheRead: 'Cache 读',
    tokNewInput: '新输入 In',
    tokOutput: '输出 Out',
    tokReasoning: '推理 Reas',
    tokCacheWrite: 'Cache 写',
    funnelInTokens: 'IN · TOKEN 构成',
    funnelTopModels: 'TOP 模型',
    clickToFilter: '点击筛选',
    filteredTag: '已筛选',
    noModelData: '暂无模型数据',
    funnelInChannels: 'IN · 入口渠道',
    sourcesCount: '{n} 源',
    waitingTraffic: '等待流量接入...',
    funnelTopProjects: 'TOP 项目',
    noProjectData: '暂无项目记录',
    funnelOtherChannels: '其他 (+{n} 源)',
    funnelCacheCore: 'CACHE · 缓存压缩',
    funnelPromptCacheHit: 'PROMPT CACHE HIT',
    funnelUnitCost: 'UNIT COST · 单价效率',
    funnelEffPerMTok: '有效均价 / 1M tok',
    funnelAvgPerCall: '均次 API 调用',
    funnelAvgPerSess: '单会话均耗',
    funnelTopCostProjects: 'TOP 消耗项目',
    noProjectCost: '暂无项目花费',
    funnelPipeline: 'PIPELINE · 执行链路',
    funnelToolsPerCall: '{n} tools/call',
    stageSessions: '① 活跃会话',
    stageApiCalls: '② 模型推理',
    stageTools: '③ 工具执行',
    stageGuard: '④ 安全门控',
    askedShort: '审',
    blockedShort: '拦',
    stageSessEndedShort: '已结束 {n}',
    stageSessRunningShort: '运行中 {n}',
    stageSessTip: '共 {total} 会话（主 {root} · 子 {sub}；已结束 {done} · 进行中 {run}）· 点击查看会话明细',
    stageCallsAuxShort: '辅 {n}',
    stageCallsPerSess: '{n}/会话',
    stageCallsTip: '共 {total} 次模型推理（主循环 {main} · 辅助调用 {aux}；均 {perSess} 次/会话）',
    stageCallsClippedNote: ' · 含跨窗口会话累计调用',
    stageToolsTip: '共 {tools} 次工具执行（{tools}/{calls} = {rate} 工具/次）{breakdown} · 点击定位连接器热力图',
    stageGuardNoTools: '当前窗口无工具执行门控记录 · 点击打开安全护栏设置',
    stageGuardTip: '自动放行 {auto}/{total} ({pct}%) · 审批 {asked}（通过 {approved} / 拒绝 {denied} / 待审 {pending}）· 策略直拦 {policy} · 点击查看',
    funnelCacheHit: 'CACHE 命中 {pct}%',
    funnelOutRecent: 'OUT · 最近交付',
    clickForDetail: '点击看明细',
    openOriginalChat: '打开原对话',
    noDeliverables: '当前窗口暂无交付记录',
    funnelDragHint: '{sess} 会话 → {calls} 推理 · {tools} 工具 · 拖拽旋转 3D 漏斗',
    funnelCacheShort: '缓存 {pct}%',
    funnelInShort: '输入 {pct}%',
    funnelOutShort: '输出 {pct}%',
    funnelSessUnit: '会话',
    funnelSpinReadout: '旋转 {deg}°',
    funnelSummaryLine: '{sess} 会话 · {pct}% 缓存 · {tools} 工具/次',
    funnelOutInclReas: '{out} (含思考 {reas})',
    cacheHitFormulaTip: '提示词缓存命中率：cacheRead / (input + cacheRead + cacheWrite)',
    cacheSavingsEstTip: '估算提示词缓存读取折扣节省（缓存读取 × (输入单价 − 缓存读单价)）',
    promptCacheBadge: '提示词缓存',
    sessUnitShort: '会话',
    subUnitShort: '子卡',
    sessionsPageRange: '显示第 {from}–{to} 条 / 共 {total} 条',
    prevPageBtn: '← 上一页',
    nextPageBtn: '下一页 →',
    // Cost Ledger (06-page.js)
    costTotalTitle: 'TOTAL COST · 总成本',
    pricedSuffix: '{pct}% 已定价',
    costCacheSavingsTitle: 'CACHE SAVINGS · 缓存节省',
    cacheReadPrefix: '缓存读 {tokens}',
    costWorkflowsTitle: 'WORKFLOWS · 工作流',
    workflowsSuffix: '{n} 条工作流',
    workflowTasksNote: '{tasks} 任务 · {rej} 次打回',
    costHintsTitle: '成本优化线索',
    hintsShareSuffix: '占总耗 {pct}%',
    hintsExpandAction: '展开 4 类诊断 ▾',
    hintsCollapseAction: '收起诊断条 ▴',
    hintsDedupNote: '顶栏总计已按消费明细去重（下方四类存在重叠，勿直接相加）',
    hintsNoSpend: '当前窗口暂无花费记录',
    wasteReworkTitle: '返工修复',
    wasteReworkTip: '任务被打回（changes_requested）之后执行的正常返工消耗',
    wasteReworkMeta: '{tasks} 任务 · {rej} 次打回',
    wasteAnomalyTitle: '失败与阻塞',
    wasteAnomalyTip: '以 failed / cancelled / timed_out / crashed / blocked 结束的 Run 消耗',
    wasteAnomalyMeta: '{fail} 失败 · {blk} 阻塞',
    wasteLongTitle: '超长会话（≥60轮）',
    wasteLongTip: '单会话 API 调用 ≥60 次，长上下文持续推高输入成本',
    wasteLongMeta: '{sess} 会话 · 均 {tok}/次',
    wasteLowCacheTitle: '低缓存命中（<80%）',
    wasteLowCacheTip: '单会话提示词 ≥50K Token 且提示词缓存命中率 <80%',
    wasteLowCacheMeta: '{sess} 会话 · {ch}',
    wasteWorstPrefix: '最高: {name}',
    wasteFilterSessionsBtn: '筛选会话 →',
    wasteInspectWorkflowBtn: '查看工作流 →',
    excludeCronLabel: '排除定时任务 (cron)',
    cronExcludedTip: '已排除 {n} 个定时会话（{cost}）',
    evFull: '完整',
    evPartial: '部分',
    evNone: '无证据',
    evTip: 'Run 覆盖：{attr}/{total} 已归因 · {excl} 跨 Profile 排除 · {unres} 未归因',
    crossProfileWarn: '部分工作流 Run 属于其他 Profile（{profiles}），当前单 Profile 隔离模式下已排除，展示成本可能不完整。',
    externalHistoryNotice: '部分历史工作流 Run 关联旧主机路径或已移除 Profile（{profiles}），当前主机无法读取其原始成本。',
    openSurfacesBtn: '前往设置开启 →',
    pageLoadingTag: '翻页加载中…',
    segInitial: '首次执行',
    segRework: '返工修复',
    segFailure: '失败异常',
    segBlocked: '阻塞',
    segOther: '其他',
    avgPerSession: '单会话均耗',
    dailyBurnPrefix: '日均 {cost} · {n} 会话',
    costTrendTitle: 'COST TREND · 成本时间分布',
    costTrendLegend: 'BAR=分段 · LINE=累计',
    modelCostTitle: 'MODEL COST · 模型花费占比',
    officialList: '官方目录价',
    pricingSourceMixed: '混合计价来源',
    pricingSourceActual: '服务商实付',
    pricingSourceIncluded: '订阅包含',
    pricingSourceLocal: '本地免费',
    pricingSourceEstimate: 'Hermes 估算',
    pricingSourceUnpriced: '未定价',
    noModelCostData: '当前范围内暂无模型花费',
    crossProfileNote: '按项目跨 Profile 汇总（{n} 个项目{extra}）· 点击行筛选',
    projectDimSingleNote: '当前 Profile 按项目汇总（{n} 个项目{extra}）· 点击行筛选',
    unassignedExcluded: ' · 非项目对话 {cost} 已排除',
    profileDimNote: '按 Agent / Profile 维度统计（{n} 个 Profile）· 点击行筛选',
    clickChatHint: '点击「对话 ↗」可直接跳转 Hermes Desktop 原对话',
    thProject: '项目',
    thTotalCost: '累计总成本',
    thShare: '占比',
    thCacheSaved: '缓存节省',
    thKanbanChains: '看板任务链',
    thDirectChat: '直接对话',
    thCallsTokens: '调用 / Token',
    thTopModel: '主力模型',
    thProfile: 'Profile',
    thProjectCost: '项目内成本',
    thGeneralCost: '非项目对话',
    thTopProjects: '主要投入项目',
    wfSortRework: '按返工',
    wfSortCost: '按总成本',
    wfSortRejections: '按打回数',
    wfSortRecent: '按最近',
    wfSummaryNote: '共 {total} 条工作流 · {full} 完整 / {partial} 部分证据',
    thWorkflow: '工作流',
    thStatus: '状态',
    thCostSplit: '成本与构成',
    thReworkAnom: '返工 / 异常',
    thTasksRuns: '任务 / 轮次',
    thRoles: '参与角色',
    thEvidence: '证据',
    noWorkflowsData: '当前筛选范围内暂无可归因的看板工作流',
    wfBackBtn: '← 返回工作流列表',
    wfOriginSessionBtn: '入口对话 ↗',
    wfOutOfWindowNotice: '该工作流在当前时间窗口（{range}）内无运行记录，当前展示完整生命周期归因。',
    wfWindowTruncTag: '窗口截断 · 全周期 {cost}',
    wfKpiLifecycle: '全周期成本',
    wfKpiWindowSub: '当前窗口: {cost}',
    wfKpiPostRej: '打回后消耗',
    wfKpiPostRejSub: '{rej} 次打回 · 返工失败 {failRew}',
    wfKpiDuration: '总耗时 / 活跃耗时',
    wfKpiCacheTok: '缓存与 TOKEN',
    wfTaskTreeTitle: '任务拆解树 ({n})',
    wfExpandAllBtn: '展开全部',
    wfCollapseDeepBtn: '折叠深层',
    wfShowAllRunsBtn: '全部任务',
    wfRunTimelineTitle: '执行轮次时间线 ({n})',
    wfSharedRefBadge: '共享引用',
    wfSharedRefTip: '共享依赖引用 —— 成本仅在主节点计入一次，不重复计费',
    wfNoRuns: '当前选中任务暂无 Run 记录',
    wfOutsideWindowTag: '窗口外',
    wfReworkStageTag: '返工',
    wfRejectedTag: '被打回',
    wfAttrDirect: '直接归因',
    wfAttrShared: '共享分摊',
    wfAttrInherited: '委派继承',
    wfAttrWeak: '工作区弱归因',
    wfAttrLocalFree: '本地零费',
    wfAttrUnpriced: '未定价',
    wfAttrExcluded: '其他 Profile 已隔离',
    wfAttrUnattributed: '未归因',
    wfShowReasonBtn: '展开原因',
    wfHideReasonBtn: '收起原因',
    wfViewSwimlane: '泳道流程图',
    wfViewTree: '任务拆解树',
    wfFilterAllRuns: '全部轮次',
    wfFilterIssuesOnly: '仅看返工与异常',
    wfSwimlaneGap: '间隔 {dur}',
    wfSwimlaneStackBadge: '×{n} 轮',
    wfSwimlaneExpandStack: '展开 {n} 轮折叠',
    wfSwimlaneCollapseStack: '收起叠卡',
    wfSwimlaneZeroRunsToggle: '另有 {n} 个未执行（0-run）关联任务',
    wfSwimlaneNoVisibleRuns: '当前筛选下无匹配执行轮次',
    wfSwimlaneHint: '点击节点展开明细、上下游依赖与子任务',
    wfSwimlaneClearSel: '清除选中',
    wfDrawerRelatedTitle: '上下游与子任务 ({n})',
    wfRelUpstream: '前置',
    wfRelSubtask: '子任务',
    wfRelDownstream: '下游',
    wfLegendHandoff: '角色交接',
    wfLegendRejection: '打回返工',
    wfLegendDag: '选中任务依赖',
    wfLaneOther: '其他',
    wfDetailNotFound: '未找到该工作流，或在当前 Profile 隔离范围下不可见。',
    sessHintAll: '全部会话',
    sessHintLong: '高频调用 ≥60c',
    sessHintLowCache: '低缓存 <80%',
    sessCacheColTip: '提示词缓存命中率',
    thSessionTitle: '会话标题',
    thProjectRole: '项目 / 角色',
    thKanbanCard: '需求卡',
    thTreeCost: '含子Agent总成本',
    thDirectSessionCost: '本会话成本',
    thTokensCalls: 'Token / 调用',
    thActions: '操作',
    noProjectsData: '当前范围内暂无项目花费记录',
    noProfilesData: '当前范围内暂无 Profile 用量记录',
    noSessionsData: '当前范围内暂无会话记录',
    // Settings (06-page.js)
    guardPolicyTitle: '高危命令守护模式（APPROVAL MODE）',
    timeoutRetentionTitle: '审批超时与日志留存',
    timeoutLabel: 'Gate 等待超时 (ms, 2000–26000)',
    fallbackTimeoutLabel: '超时后回退动作 (on_timeout)',
    timeoutEscalate: 'escalate — 交回 Hermes 原生确认',
    timeoutAllow: 'allow — 超时默认放行',
    timeoutBlock: 'block — 超时默认拒绝',
    retentionLabel: '实时日志留存天数（Trace / Sandbox，不影响原始账本）',
    regexPatternsTitle: '高危命令正则规则（每行一条）',
    thCanonicalModel: '标准模型名',
    thVendor: '厂商',
    thUsage: '历史用量',
    thInputRate: 'Input ($/1M)',
    thOutputRate: 'Output ($/1M)',
    thCacheRead: 'Cache Read',
    thCacheWrite: 'Cache Write',
    thNote: '说明',
    thRowActions: '操作',
    // Pricing v2 UI
    prSaveCountBtn: '保存价目表 ({n})',
    prNoPendingChanges: '无未保存修改',
    prDiscardChanges: '放弃修改',
    prFxCardTitle: '汇率配置（USD → CNY）',
    prFxPreviewHint: '基准换算：$1 / 1M tok ≈ ¥{cny} / 1M tok',
    prFxFetchBtn: '↻ 获取汇率',
    prFxFetching: '获取中...',
    prFxFetchedBanner: '实时汇率：1 USD = ¥{rate}（{source}）',
    prFxApplyNow: '立即应用',
    prFxStageToDraft: '填入草稿',
    prFxResetBtn: '重置',
    prFxSrcBuiltin: '内置默认',
    prFxSrcManual: '手动设置',
    prChCardTitle: '渠道价格倍率（Channel Multipliers）',
    prChHelpText: '计费系数（1.0 = 原价，0.5 = 5折，0 = 免费；按 billing_provider 匹配）',
    prChExpandAll: '展开全部 ({n})',
    prChCollapse: '收起次要',
    prChAddBtn: '+ 渠道',
    prChResetAll: '全部重置 1.0',
    prChNamePh: '渠道名 (如 oneapi)',
    prChObservedTip: '历史调用中出现过该渠道',
    prUnmatchedBanner: '发现 {n} 个历史已使用但未定价的模型（当前按 $0 计费）：',
    prSearchPh: '搜索模型名 / 厂商 / 说明（按 / 聚焦）...',
    prVendorAll: '全部厂商 ({n})',
    prFilterAll: '全部 ({n})',
    prFilterUsed: '已使用 ({n})',
    prFilterCustom: '已改/自定义 ({n})',
    prSortUsage: '排序：常用 / 花费优先',
    prSortModel: '排序：模型名 (A–Z)',
    prSortVendor: '排序：厂商',
    prSortInput: '排序：Input 单价',
    prSortOutput: '排序：Output 单价',
    prSortCacheRead: '排序：Cache Read',
    prSortCacheWrite: '排序：Cache Write',
    prShowCnySub: '¥ 折算',
    prAddModelToggle: '+ 添加模型',
    prSyncCatalogBtn: '↻ 同步价目',
    prExportBtn: '导出',
    prImportBtn: '导入',
    prResetAllBtn: '重置全部',
    prResetAllConfirm: '确认重置全部？',
    prCancelBtn: '取消',
    prAddCardTitle: '添加 / 覆盖自定义模型',
    prAddHint: '添加后将进入待保存草稿，点击右上角「保存价目表」立即持久化并重算历史成本。',
    prFieldModelKey: '标准模型 Key',
    prFieldVendor: '厂商 Vendor',
    prFieldNote: '说明备注',
    prFieldInput: 'Input ($/1M)',
    prFieldOutput: 'Output ($/1M)',
    prFieldCacheRead: 'Cache Read ($/1M)',
    prFieldCacheWrite: 'Cache Write ($/1M)',
    prAddConfirmBtn: '添加到价目表',
    prBadgeOverride: '已修改',
    prBadgeCustom: '自定义',
    prBadgeSynced: '已同步',
    prBadgeDirty: '待保存',
    prOfficialLinkTip: '打开官方定价文档核对',
    extLinkCopied: '已复制官方链接到剪贴板：{url}',
    extLinkOpenFailed: '无法打开外部链接：{url}',
    prRowResetTip: '恢复该模型为内置官方默认价',
    prRowDeleteTip: '删除该自定义/同步模型',
    prEmptyMatch: '没有符合当前搜索或筛选条件的模型。',
    prFooterSummary: '当前显示 {shown} / 共 {total} 个模型 · 基准价单位：USD / 1M tokens',
    prSyncModalTitle: '同步模型价目表',
    prSyncSourceLabel: '选择价目数据源',
    prSrcModelsDev: 'Models.dev API（推荐 · 各渠道官价）',
    prSrcOpenRouter: 'OpenRouter API（新模型最快）',
    prSrcLiteLLM: 'LiteLLM Catalog（覆盖最广）',
    prSrcCustomUrl: '自定义 HTTPS JSON 地址',
    prCustomUrlPh: 'https://example.com/pricing.json',
    prSyncThModel: '模型',
    prSyncThChange: '变更',
    prSyncPreviewBtn: '拉取并预览差异',
    prSyncPreviewing: '正在拉取并对比...',
    prSyncSummary: '拉取 {fetched} 条 · 价格更新 {updated} · 新增 {added} · 用户锁定 {locked} · 无变化 {unchanged}',
    prSyncTabUpdated: '价格更新 ({n})',
    prSyncTabAdded: '新增模型 ({n})',
    prSyncTabLocked: '用户锁定跳过 ({n})',
    prSyncSearchPh: '按模型名或厂商筛选差异项...',
    prSyncSelectVisible: '全选当前列表',
    prSyncClearSelection: '清空勾选',
    prSyncOverwriteLocked: '同时覆盖用户手动锁定的模型',
    prSyncLockedDisabledTip: '请先勾选下方「同时覆盖用户手动锁定的模型」后再选择锁定项',
    prSyncDirtyWarn: '当前价目表存在 {n} 项未保存草稿。请先保存或放弃草稿后再应用同步，避免本地修改丢失。',
    prSyncApplyBtn: '应用已勾选 ({n} 项)',
    prSyncApplying: '正在应用...',
    prSyncNoItems: '当前分类下暂无差异项。',
    prSyncDoneMsg: '已同步 {applied} 个模型（跳过 {skipped} 个锁定项）',
    prSyncUsedBadge: '已使用',
    prSyncUnmatchedBadge: '未定价',
    prSyncShowMore: '加载更多 +{n} 项（剩余 {remaining}）',
    prSyncShowAll: '显示全部 ({total})',
    prSyncNewBadge: '新增',
    prSyncMetaLabel: '同步来源：{source}（{count} 项）· {date}',
    diagSourceOfTruth: '单一真相源 · 零冗余库',
    diagProfiles: 'PROFILES（state.db）',
    diagKanbanBoards: '看板数量',
    diagUsageRows: '{n} 条用量记录',
    diagRawDbSize: '原始库体积',
    diagBuildMs: '构建耗时 {ms} ms',
    diagRuntimeDb: '控制库 (runtime.db)',
    diagRuntimeCounts: '审批:{ask} 追踪:{tr} 沙箱:{sb}',
    sessTokenBreakdown: '输入 {inTok} / 缓存 {cacheTok} / 输出 {outTok}',
    unsavedNavTitle: '设置中有未保存的修改',
    unsavedNavMsg: '当前设置包含未保存的修改，要放弃并离开，还是留在当前页面继续编辑？',
    unsavedNavStay: '留下继续编辑',
    unsavedNavLeave: '放弃并离开',
    ariaClosePopover: '关闭',
    ariaRefreshNow: '刷新 Hermes 原始数据',
    ariaFilterProject: '按项目筛选',
    ariaFilterVendor: '按厂商筛选',
    ariaFilterModel: '按模型筛选',
    ariaFilterAgent: '按 Agent 筛选',
    ariaSearchFilter: '搜索任务、提示词或命令',
    ariaFxRate: 'USD 到 CNY 汇率',
    ariaLivePushTip: '实时事件桥接已订阅',
    cmdOpenHud: 'Agent Monitor：打开实时看板',
    cmdOpenCost: 'Agent Monitor：打开成本账本',
    cmdOpenSettings: 'Agent Monitor：打开插件设置（守护与价目）',
    cmdToggleCurrency: 'Agent Monitor：切换货币（USD / CNY）',
    cmdToggleLang: 'Agent Monitor：切换语言（EN / ZH）',
    cmdSyncHermes: 'Agent Monitor：刷新 Hermes 原始数据',
    prImportModalTitle: '导入价目表 JSON',
    prImportHint: '选择此前导出的价目表 JSON 文件，或在下方粘贴 JSON。经严格校验后将替换当前配置并重算历史成本。',
    prImportChooseFile: '选择 .json 文件',
    prImportApplyBtn: '校验并导入',
    prImportErrJson: 'JSON 格式解析失败，请检查语法。',
    prImportErrRead: '读取所选 JSON 文件失败。',
    prImportErrSize: '所选文件超过 2 MiB 大小限制。',
    prExportDone: '已导出价目表 JSON',
    prErrChannelEmpty: '渠道名称不能为空。',
    prErrDuplicateChannel: '渠道「{name}」已存在。',
    prErrNoBuiltinChannels: '内置渠道列表不可用，请重新加载价目表后再重置。',
    prErrModelKeyEmpty: '请输入有效的标准模型 Key。',
    desktopSurfacesCardTitle: 'HERMES 桌面原生界面集成开关',
    webSurfacesHiddenHint: '状态栏胶囊、看板成本徽章与侧边栏会话标签仅在 Hermes Desktop 客户端生效。',
    toggleStatusbarChip: '底部状态栏实时花费胶囊',
    toggleKanbanBadges: 'Kanban 卡片成本与任务链徽章',
    toggleSessionBadges: '侧边栏会话列表花费标签',
    analyticsScopeCardTitle: '分析范围与 Profile 隔离',
    toggleIncludeAllProfiles: '跨 Profile 只读聚合统计（需手动开启）',
    includeAllProfilesHint: '默认关闭，仅读取当前激活 Profile。插件设置、价目表与命令审批决策始终按当前 Profile 独立隔离。',
    diagScopeActiveOnly: '仅当前 Profile：{profile}',
    diagScopeAllProfiles: '跨 Profile 聚合（已开启）· 当前：{profile}',
    projectAliasesCardTitle: '项目归属别名与忽略列表',
    projectAliasesLabel: '项目别名（每行 alias=project-key）',
    ignoredWorkspacesLabel: '忽略的工作区名（逗号分隔）',
    rawSourcesDiagTitle: '原始数据源直读状态（零重复存储）',
    // Surfaces (07-surfaces.js)
    sbTodayCost: '今日成本',
    sbCacheSaved: '缓存节省',
    sbCacheHit: '缓存命中',
    sbTokens: 'TOKEN',
    sbApiCalls: 'API 调用',
    sbSessions: '活跃会话',
    sbOfflineBanner: '后端暂不可达（{detail}）。请在插件页启用或更新 Agent Monitor（自动热重载，无需重启 Hermes Gateway）。',
    sbLegacyBanner: '后端 API 版本较旧，当前展示 24h 降级快照。请在插件页更新 Agent Monitor（无需重启 Gateway）。',
    sbUiStaleHint: '前端构建与服务端（{serverUiBuild}）不一致，可执行 Reload desktop plugins 或同步本地副本。',
    sbApprovalFailed: '审批提交失败',
    sbSyncFailed: 'Agent Monitor 刷新失败',
    sbRefreshedMsg: '已刷新 {calls} 次 API 调用 ({ms}ms)',
    sbRefreshDone: '刷新完成',
    sbCurrencySwitched: '货币已切换为 {cur}',
    sbLangSwitched: '语言已切换为 {lang}',
    kbChainTip: '任务链 {chain}（本卡 {self}，+{sub} 子卡）',
    kbCostTip: '成本 {cost}',
    kbSavedTip: '省 {cost}',
    kbTokensAcross: '{tokens} · 共 {calls} 次 API 调用',
    sessPendingApproval: 'Agent Monitor: {n} 条待审批高危命令',
    sessCacheShort: '{pct}% 缓存',
    unmappedGeneral: '通用对话',
  },
}

function tr(key, lang, vars) {
  const dict = I18N[lang === 'zh' ? 'zh' : 'en'] || I18N.en
  let text = dict[key] ?? I18N.en[key] ?? key
  if (vars && typeof vars === 'object') {
    for (const [k, v] of Object.entries(vars)) {
      text = text.split(`{${k}}`).join(String(v ?? ''))
    }
  }
  return text
}

// === module: ui-src/02-styles.js ===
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

// === module: ui-src/03-state.js ===
const ROUTE = '/agent-monitor'
const PLUGIN_VERSION = "1.9.0"
const UI_BUILD = "cbd845394d77"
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

// === module: ui-src/04-charts.js ===
// ---------------------------------------------------------------------------
// Canvas 2D Prep (for 3D Funnel) & Interactive Crisp SVG Chart Components
// ---------------------------------------------------------------------------
let _svgGradSeq = 0
function useSvgId(prefix) {
  const ref = useRef(null)
  if (!ref.current) {
    _svgGradSeq += 1
    ref.current = `${prefix}-${_svgGradSeq}`
  }
  return ref.current
}

function prepCanvas(canvas) {
  if (!canvas) return null
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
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

function niceStep(rawStep, integerOnly = false) {
  const safe = Number.isFinite(rawStep) && rawStep > 0 ? rawStep : 1
  const mag = Math.pow(10, Math.floor(Math.log10(safe)))
  const norm = safe / mag
  let niceMult = 1
  if (norm <= 1) niceMult = 1
  else if (norm <= 2) niceMult = 2
  else if (norm <= 2.5) niceMult = 2.5
  else if (norm <= 5) niceMult = 5
  else niceMult = 10
  let step = niceMult * mag
  if (integerOnly && step < 1) step = 1
  else if (integerOnly) step = Math.ceil(step)
  return step
}

function niceAxisTicks(rawMax, targetCount = 4, integerOnly = false) {
  const safeMax = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : (integerOnly ? 4 : 1)
  const steps = Math.max(1, targetCount - 1)
  const step = niceStep(safeMax / steps, integerOnly)
  const max = Math.max(step, Math.ceil(safeMax / step) * step)
  const ticks = []
  const count = Math.round(max / step)
  for (let i = 0; i <= count; i++) {
    ticks.push(+(i * step).toFixed(6))
  }
  return { max, step, ticks }
}

function niceAlignedAxis(rawMax, intervalCount) {
  const n = Math.max(1, intervalCount)
  const safeMax = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : 1
  const step = niceStep(safeMax / n, false)
  const max = step * n
  const ticks = []
  for (let i = 0; i <= n; i++) {
    ticks.push(+(i * step).toFixed(6))
  }
  return { max, step, ticks }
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
  if (Number.isNaN(d.getTime())) return ''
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
  if (Number.isNaN(start.getTime())) return '—'
  const end = new Date(start.getTime() + Math.max(1000, bucketMs || 60_000))
  if (Number.isNaN(end.getTime())) return '—'
  const sDate = `${pad2(start.getMonth() + 1)}-${pad2(start.getDate())}`
  const eDate = `${pad2(end.getMonth() + 1)}-${pad2(end.getDate())}`
  if (bucketMs >= 20 * 3600_000) {
    const endInc = new Date(start.getTime() + bucketMs - 1000)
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
    let mounted = true
    let rafId = 0
    const measure = () => {
      if (!mounted) return
      const rect = el.getBoundingClientRect()
      const w = Math.max(0, Math.round(rect.width))
      const h = Math.max(0, Math.round(rect.height))
      setSize(prev => (prev.w === w && prev.h === h ? prev : { w, h }))
    }
    const schedule = () => {
      if (!mounted) return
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
      document.fonts.ready.then(() => {
        if (mounted) schedule()
      }).catch(() => {})
    }
    return () => {
      mounted = false
      if (rafId) cancelAnimationFrame(rafId)
      if (ro) ro.disconnect()
      window.removeEventListener('resize', schedule)
    }
  }, [ref])
  return size
}

function ChartTooltipOverlay() {
  const tip = useValue($chartTip)
  const lang = useValue($lang)
  const tipElRef = useRef(null)
  const frameRef = useRef(null)
  const tipDataRef = useRef(tip)
  tipDataRef.current = tip
  const hasTip = Boolean(tip)
  const [pos, setPos] = useState({ left: -9999, top: -9999, ready: false })

  const handleUnpin = useCallback(() => {
    setSharedChartTip(null)
  }, [])

  const recomputePos = useCallback(() => {
    const curTip = tipDataRef.current
    if (!curTip) return
    const el = tipElRef.current
    const rootEl = el && typeof el.closest === 'function' ? el.closest('.am-root') : null
    const frame = measureFixedFrame(frameRef.current, rootEl)
    const tipRect = el && typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null
    const tipW = (tipRect && tipRect.width > 0)
      ? tipRect.width
      : (el ? el.offsetWidth * frame.scaleX : (curTip.compact ? 190 : 256))
    const tipH = (tipRect && tipRect.height > 0)
      ? tipRect.height
      : (el ? el.offsetHeight * frame.scaleY : (curTip.compact ? 72 : 165))
    const next = computeFixedTooltipPos({
      clientX: curTip.clientX,
      clientY: curTip.clientY,
      tipW,
      tipH,
      frame,
    })
    setPos(prev => (
      prev.ready && prev.left === next.left && prev.top === next.top
        ? prev
        : { left: next.left, top: next.top, ready: true }
    ))
  }, [])

  // Attach global dismiss & resize listeners once while any tooltip is visible (zero per-pixel churn)
  useEffect(() => {
    if (!hasTip) {
      setPos(prev => (prev.ready ? { left: -9999, top: -9999, ready: false } : prev))
      return
    }
    if (typeof window === 'undefined') return
    const onKey = (e) => {
      if (e.key === 'Escape') setSharedChartTip(null)
    }
    const onOutsideClick = (e) => {
      if (!tipDataRef.current?.pinned) return
      if (tipElRef.current && tipElRef.current.contains(e.target)) return
      setSharedChartTip(null)
    }
    const onScroll = () => {
      // Never dismiss a pinned tooltip when scrolling an unrelated inner table
      if (!tipDataRef.current?.pinned) {
        setSharedChartTip(null)
      }
    }
    const onResize = () => {
      if (tipDataRef.current?.pinned) {
        recomputePos()
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('click', onOutsideClick)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('click', onOutsideClick)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [hasTip, recomputePos])

  useLayoutEffect(() => {
    if (!tip) return
    recomputePos()
  }, [tip, recomputePos])

  if (!tip) return null

  return jsxs(React.Fragment, {
    children: [
      jsx('div', { ref: frameRef, className: 'am-fixed-frame', 'aria-hidden': 'true' }),
      jsxs('div', {
        ref: tipElRef,
        className: `am-chart-tip${tip.compact ? ' compact' : ''}${tip.pinned ? ' pinned' : ''}`,
        style: { left: pos.left, top: pos.top, visibility: pos.ready ? 'visible' : 'hidden' },
        onClick: e => e.stopPropagation(),
        children: [
          jsxs('div', {
            className: 'am-tip-head',
            children: [
              jsx('span', { className: 'am-tip-title', children: tip.title }),
              tip.badge
                ? jsx('span', { className: `am-tip-badge ${tip.badge.tone || 'ok'}`, children: tip.badge.text })
                : null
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
                      `${p.name} ${formatCount(p.tokens, { unit: 'tok' })} (${p.pct}%)`
                    ]
                  }, p.name)
                )
              })
            ]
          }) : null,
          jsxs('div', {
            className: 'am-tip-foot',
            children: [
              jsx('span', { children: tip.pinned ? tr('pinnedHint', lang) : tr('clickToPin', lang) }),
              tip.pinned ? jsx('button', { type: 'button', className: 'am-tip-badge pin', onClick: handleUnpin, 'aria-label': tr('closeShort', lang), children: tr('closeShort', lang) }) : null
            ]
          })
        ]
      })
    ]
  })
}

const WorkerSparkChart = memo(function WorkerSparkChart({ series, bucketMs, range, currency, fx }) {
  const lang = useValue($lang)
  const pinnedTip = useValue($pinnedChartTip)
  const wrapRef = useRef(null)
  const lastHoverRef = useRef({ idx: -1, x: -1, y: -1 })
  const gradId = useSvgId('am-worker-grad')
  const { w, h } = useChartSize(wrapRef)
  const [hoverIdx, setHoverIdx] = useState(null)
  const bMs = resolveBucketMs(series, bucketMs)
  const pinnedIdx = pinnedTip && pinnedTip.chartId === 'worker' ? pinnedTip.idx : null
  const activeIdx = pinnedIdx !== null ? pinnedIdx : hoverIdx

  const padL = 3, padR = 4, padT = 6, padB = 4
  const pw = Math.max(10, w - padL - padR)
  const ph = Math.max(10, h - padT - padB)

  const geom = useMemo(() => {
    if (!series || series.length < 2) return null
    const vals = series.map(b => Number(b.tasks || 0))
    const maxVal = Math.max(4, ...vals)
    const pts = vals.map((v, i) => ({
      x: padL + (i / (vals.length - 1)) * pw,
      y: padT + ph - (v / maxVal) * ph,
    }))
    const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')
    const areaD = `${lineD} L${pts[pts.length - 1].x.toFixed(2)},${(padT + ph).toFixed(2)} L${pts[0].x.toFixed(2)},${(padT + ph).toFixed(2)} Z`
    return { pts, lineD, areaD }
  }, [series, pw, ph])

  if (!geom) {
    return jsx('div', { ref: wrapRef, className: 'am-cwrap', children: jsx('div', { className: 'am-chart-empty', children: tr('waitingThroughput', lang) }) })
  }

  const { pts, lineD, areaD } = geom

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
        { label: tr('tipCalls', lang), value: formatCount(b.tasks || 0, { unit: 'calls' }), color: 'var(--am-accent)', round: true },
        { label: tr('tipPeriodCost', lang), value: formatMoney(b.costUsd || 0, currency, fx, 'exact'), tone: 'am-orange' },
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
    if ($pinnedChartTip.get()) return
    const idx = resolveIdx(e)
    const rx = Math.round(e.clientX / 4)
    const ry = Math.round(e.clientY / 4)
    const last = lastHoverRef.current
    if (last.idx === idx && last.x === rx && last.y === ry) return
    lastHoverRef.current = { idx, x: rx, y: ry }
    setHoverIdx(prev => (prev === idx ? prev : idx))
    setSharedChartTip(buildPayload(idx, e.clientX, e.clientY, false))
  }
  const onLeave = () => {
    lastHoverRef.current = { idx: -1, x: -1, y: -1 }
    setHoverIdx(null)
    if (!$pinnedChartTip.get()) setSharedChartTip(null)
  }
  const onClick = (e) => {
    e.stopPropagation()
    const idx = resolveIdx(e)
    if (pinnedIdx === idx) setSharedChartTip(null)
    else setSharedChartTip(buildPayload(idx, e.clientX, e.clientY, true))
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
            id: gradId, x1: '0', y1: '0', x2: '0', y2: '1',
            children: [
              jsx('stop', { offset: '0%', stopColor: 'var(--am-accent)', stopOpacity: '0.32' }),
              jsx('stop', { offset: '100%', stopColor: 'var(--am-accent)', stopOpacity: '0.02' }),
            ]
          })
        }),
        jsx('path', { d: areaD, fill: `url(#${gradId})` }),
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
})

const ThroughputChart = memo(function ThroughputChart({ series, bucketMs, range, currency, fx, themeMode }) {
  const lang = useValue($lang)
  const pinnedTip = useValue($pinnedChartTip)
  const wrapRef = useRef(null)
  const lastHoverRef = useRef({ idx: -1, x: -1, y: -1 })
  const areaGradId = useSvgId('am-tp-area')
  const { w, h } = useChartSize(wrapRef)
  const [hoverIdx, setHoverIdx] = useState(null)
  const bMs = resolveBucketMs(series, bucketMs)
  const pinnedIdx = pinnedTip && pinnedTip.chartId === 'throughput' ? pinnedTip.idx : null
  const activeIdx = pinnedIdx !== null ? pinnedIdx : hoverIdx

  const padL = 36, padR = 10, padT = 8, padB = 20
  const pw = Math.max(20, w - padL - padR)
  const ph = Math.max(20, h - padT - padB)

  const geom = useMemo(() => {
    if (!series || series.length < 2) return null
    const vals = series.map(b => Number(b.tasks || 0))
    const riskCounts = series.map(b => Number(b.asked || 0) + Number(b.blocked || 0))
    const hasRisk = riskCounts.some(v => v > 0)
    const yScale = niceAxisTicks(Math.max(4, ...vals), 3, true)
    const slotW = Math.max(4, pw / Math.max(1, series.length - 1))
    const toX = (i) => padL + (i / (series.length - 1)) * pw
    const toY = (v) => padT + ph - (Math.min(yScale.max, v) / Math.max(1, yScale.max)) * ph
    const mainPts = vals.map((v, i) => ({ x: toX(i), y: toY(v) }))
    const mainD = mainPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')
    const areaD = `${mainD} L${mainPts[mainPts.length - 1].x.toFixed(2)},${(padT + ph).toFixed(2)} L${mainPts[0].x.toFixed(2)},${(padT + ph).toFixed(2)} Z`
    const xTickIdxs = pickTickIndices(series.length, Math.max(3, Math.floor(pw / 86)))
    return { riskCounts, hasRisk, yScale, slotW, toX, toY, mainPts, mainD, areaD, xTickIdxs }
  }, [series, pw, ph])

  if (!geom) {
    return jsx('div', { ref: wrapRef, className: 'am-cwrap', children: jsx('div', { className: 'am-chart-empty', children: tr('waitingSeries', lang) }) })
  }

  const { riskCounts, hasRisk, yScale, slotW, toX, toY, mainPts, mainD, areaD, xTickIdxs } = geom

  const buildPayload = (idx, clientX, clientY, pinned) => {
    const b = series[idx]
    const asked = Number(b.asked || 0)
    const blocked = Number(b.blocked || 0)
    const risky = asked > 0 || blocked > 0
    const tokMap = b.tokens || {}
    const totalTok = Object.values(tokMap).reduce((s, n) => s + Number(n || 0), 0)
    const providers = Object.entries(tokMap)
      .map(([name, rawVal]) => ({
        name,
        tokens: Number(rawVal || 0),
        pct: totalTok > 0 ? Math.round((Number(rawVal || 0) / totalTok) * 100) : 0,
        color: getProviderColor(name, themeMode),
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
      badge: risky ? { text: tr('badgeRisky', lang), tone: 'warn' } : { text: tr('badgeAutoSafe', lang), tone: 'ok' },
      rows: [
        { label: tr('tipThroughputCalls', lang), value: formatCount(b.tasks || 0, { unit: 'calls' }), color: themeMode === 'hud' ? 'var(--am-text)' : 'var(--am-accent)', round: true },
        { label: tr('tipAskBlock', lang), value: tr('tipAskBlockVal', lang, { asked, blocked }), color: 'var(--am-red)', round: true, tone: risky ? 'am-red' : '' },
        { divider: true },
        { label: tr('tipPeriodCost', lang), value: formatMoney(b.costUsd || 0, currency, fx, 'exact'), tone: 'am-orange' },
        { label: tr('tipPeriodTokens', lang), value: formatCount(totalTok, { unit: 'tok' }) },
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
    if ($pinnedChartTip.get()) return
    const idx = resolveIdx(e)
    const rx = Math.round(e.clientX / 4)
    const ry = Math.round(e.clientY / 4)
    const last = lastHoverRef.current
    if (last.idx === idx && last.x === rx && last.y === ry) return
    lastHoverRef.current = { idx, x: rx, y: ry }
    setHoverIdx(prev => (prev === idx ? prev : idx))
    setSharedChartTip(buildPayload(idx, e.clientX, e.clientY, false))
  }
  const onLeave = () => {
    lastHoverRef.current = { idx: -1, x: -1, y: -1 }
    setHoverIdx(null)
    if (!$pinnedChartTip.get()) setSharedChartTip(null)
  }
  const onClick = (e) => {
    e.stopPropagation()
    const idx = resolveIdx(e)
    if (pinnedIdx === idx) setSharedChartTip(null)
    else setSharedChartTip(buildPayload(idx, e.clientX, e.clientY, true))
  }

  const activeMain = activeIdx !== null ? mainPts[activeIdx] : null
  const activeHasRisk = activeIdx !== null && riskCounts[activeIdx] > 0
  const lineStroke = themeMode === 'hud' ? 'var(--am-text)' : 'var(--am-accent)'

  return jsx('div', {
    ref: wrapRef,
    className: 'am-cwrap',
    children: w > 60 && h > 40 ? jsxs('svg', {
      width: w,
      height: h,
      viewBox: `0 0 ${w} ${h}`,
      children: [
        jsx('defs', {
          children: jsxs('linearGradient', {
            id: areaGradId, x1: '0', y1: '0', x2: '0', y2: '1',
            children: [
              jsx('stop', { offset: '0%', stopColor: lineStroke, stopOpacity: '0.18' }),
              jsx('stop', { offset: '100%', stopColor: lineStroke, stopOpacity: '0.0' }),
            ]
          })
        }),
        // Y-axis grid & labels
        yScale.ticks.map(tv => {
          const gy = Math.round(toY(tv)) + 0.5
          return jsxs('g', {
            children: [
              jsx('line', { className: 'am-chart-grid', x1: padL, y1: gy, x2: padL + pw, y2: gy }),
              jsx('text', { className: 'am-chart-axis', x: padL - 6, y: gy + 3.5, textAnchor: 'end', children: formatCount(tv, { compact: true }) })
            ]
          }, 'yt-' + tv)
        }),
        // Real risk-event bucket highlights (only when asked > 0 or blocked > 0)
        hasRisk ? riskCounts.map((rc, i) => {
          if (rc <= 0) return null
          const x = mainPts[i].x
          const bandW = Math.min(18, Math.max(4, slotW * 0.65))
          return jsxs('g', {
            children: [
              jsx('rect', {
                x: Math.max(padL, x - bandW / 2),
                y: padT,
                width: bandW,
                height: ph,
                fill: 'var(--am-red)',
                fillOpacity: '0.14',
                rx: 2,
              }),
              jsx('circle', {
                cx: x,
                cy: mainPts[i].y,
                r: 3.2,
                fill: 'var(--am-red)',
                stroke: 'var(--am-surface)',
                strokeWidth: '1.3',
              })
            ]
          }, 'rk-' + i)
        }) : null,
        // Area + main throughput line
        jsx('path', { d: areaD, fill: `url(#${areaGradId})` }),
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
            jsx('circle', { cx: activeMain.x, cy: activeMain.y, r: 6.5, fill: activeHasRisk ? 'var(--am-red)' : lineStroke, fillOpacity: '0.24' }),
            jsx('circle', { cx: activeMain.x, cy: activeMain.y, r: 3.4, fill: activeHasRisk ? 'var(--am-red)' : lineStroke, stroke: 'var(--am-surface)', strokeWidth: '1.5' }),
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
    }) : null
  })
})

const ConnectorHeatmapChart = memo(function ConnectorHeatmapChart({ heatmap, range, themeMode }) {
  const lang = useValue($lang)
  const pinnedTip = useValue($pinnedChartTip)
  const wrapRef = useRef(null)
  const lastHoverRef = useRef({ r: -1, c: -1, x: -1, y: -1 })
  const { w, h } = useChartSize(wrapRef)
  const [hoverCell, setHoverCell] = useState(null)

  const rows = heatmap?.rows || []
  const cols = heatmap?.cols || 18
  const fromTs = heatmap?.from || 0
  const bMs = heatmap?.bucketMs || 0
  const pinnedCell = pinnedTip && pinnedTip.chartId === 'heatmap' ? pinnedTip.cell : null
  const activeCell = pinnedCell || hoverCell

  const maxCell = useMemo(() => {
    let mx = 1
    for (const r of rows) {
      for (const v of (r.cells || [])) {
        if (v > mx) mx = v
      }
    }
    return mx
  }, [rows])

  if (!rows.length) {
    return jsx('div', { ref: wrapRef, className: 'am-cwrap', children: jsx('div', { className: 'am-chart-empty', children: tr('noConnectorHeatmap', lang) }) })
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
    const slotTitle = slotTs > 0 ? fmtBucketRange(slotTs, bMs, range) : tr('tipSlotNum', lang, { idx: cIdx + 1, total: cols })
    return {
      chartId: 'heatmap',
      cell: { rIdx, cIdx },
      pinned,
      clientX,
      clientY,
      title: `${row.name} · ${slotTitle}`,
      rows: [
        { label: tr('tipSlotCalls', lang), value: formatCount(val, { unit: 'calls' }), color: val > 0 ? 'var(--am-accent)' : 'var(--am-text-muted)' },
        { label: tr('tipConnectorTotal', lang), value: `${formatCount(row.calls || 0, { unit: 'calls' })} (${share})` },
        ...(row.avgLatencyMs ? [{ label: tr('tipAvgLatency', lang), value: formatLatency(row.avgLatencyMs) }] : []),
      ]
    }
  }

  const resolveCell = (e) => {
    const rect = wrapRef.current?.getBoundingClientRect()
    if (!rect) return null
    const rx = e.clientX - rect.left - labelW
    const ry = e.clientY - rect.top - padT
    if (rx < 0 || ry < 0 || rx > gridW || ry > gridH) return null
    const cIdx = Math.max(0, Math.min(cols - 1, Math.floor(rx / (cw + gap))))
    const rIdx = Math.max(0, Math.min(rows.length - 1, Math.floor(ry / (ch + gap))))
    return { rIdx, cIdx }
  }

  const onOverlayMove = (e) => {
    if ($pinnedChartTip.get()) return
    const cell = resolveCell(e)
    if (!cell) {
      if (lastHoverRef.current.r !== -1) {
        lastHoverRef.current = { r: -1, c: -1, x: -1, y: -1 }
        setHoverCell(null)
        setSharedChartTip(null)
      }
      return
    }
    const rx = Math.round(e.clientX / 4)
    const ry = Math.round(e.clientY / 4)
    const last = lastHoverRef.current
    if (last.r === cell.rIdx && last.c === cell.cIdx && last.x === rx && last.y === ry) return
    lastHoverRef.current = { r: cell.rIdx, c: cell.cIdx, x: rx, y: ry }
    setHoverCell(prev => (prev && prev.rIdx === cell.rIdx && prev.cIdx === cell.cIdx ? prev : cell))
    setSharedChartTip(buildPayload(cell.rIdx, cell.cIdx, e.clientX, e.clientY, false))
  }

  const onOverlayLeave = () => {
    lastHoverRef.current = { r: -1, c: -1, x: -1, y: -1 }
    setHoverCell(null)
    if (!$pinnedChartTip.get()) setSharedChartTip(null)
  }

  const onOverlayClick = (e) => {
    e.stopPropagation()
    const cell = resolveCell(e)
    if (!cell) return
    if (pinnedCell && pinnedCell.rIdx === cell.rIdx && pinnedCell.cIdx === cell.cIdx) {
      setSharedChartTip(null)
    } else {
      setSharedChartTip(buildPayload(cell.rIdx, cell.cIdx, e.clientX, e.clientY, true))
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
                  style: { pointerEvents: 'none' },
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
        }) : null,
        jsx('rect', {
          x: labelW,
          y: padT,
          width: gridW,
          height: gridH,
          fill: 'transparent',
          style: { cursor: 'pointer' },
          onPointerMove: onOverlayMove,
          onPointerLeave: onOverlayLeave,
          onClick: onOverlayClick,
        })
      ]
    }) : null
  })
})

const CostTrendChart = memo(function CostTrendChart({ series, bucketMs, range, currency, fx, totalCostUsd }) {
  const lang = useValue($lang)
  const pinnedTip = useValue($pinnedChartTip)
  const wrapRef = useRef(null)
  const lastHoverRef = useRef({ idx: -1, x: -1, y: -1 })
  const barGradId = useSvgId('am-cost-bar-grad')
  const { w, h } = useChartSize(wrapRef)
  const [hoverIdx, setHoverIdx] = useState(null)
  const mult = currency === 'CNY' ? (Number(fx) || DEFAULT_USD_TO_CNY) : 1
  const bMs = resolveBucketMs(series, bucketMs)
  const pinnedIdx = pinnedTip && pinnedTip.chartId === 'costTrend' ? pinnedTip.idx : null
  const activeIdx = pinnedIdx !== null ? pinnedIdx : hoverIdx

  const padL = 50, padR = 52, padT = 12, padB = 22
  const pw = Math.max(20, w - padL - padR)
  const ph = Math.max(20, h - padT - padB)

  const geom = useMemo(() => {
    if (!series || series.length === 0) return null
    const usdVals = series.map(b => Number(b.costUsd || 0))
    const displayVals = usdVals.map(v => v * mult)
    let runningUsd = 0
    const cumUsds = usdVals.map(v => (runningUsd += v))
    const runningDisp = runningUsd * mult
    const totalDisplayedUsd = Math.max(runningUsd, Number(totalCostUsd || 0))

    const barScale = niceAxisTicks(Math.max(0.01, ...displayVals), 4, false)
    const intervalCount = Math.max(1, barScale.ticks.length - 1)
    const cumScale = niceAlignedAxis(Math.max(0.01, runningDisp), intervalCount)

    const step = pw / series.length
    const bw = Math.max(3, Math.min(28, step * 0.64))
    const toCumY = (cvDisp) => padT + ph - (cvDisp / Math.max(0.0001, cumScale.max)) * ph
    const toCenterX = (i) => padL + (i + 0.5) * step
    const linePts = cumUsds.map((cvUsd, i) => ({ x: toCenterX(i), y: toCumY(cvUsd * mult) }))
    const lineD = linePts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')
    const xTickIdxs = pickTickIndices(series.length, Math.max(3, Math.floor(pw / 82)))
    return { usdVals, displayVals, cumUsds, totalDisplayedUsd, barScale, intervalCount, cumScale, step, bw, toCenterX, linePts, lineD, xTickIdxs }
  }, [series, mult, totalCostUsd, pw, ph])

  if (!geom) {
    return jsx('div', { ref: wrapRef, className: 'am-cwrap', children: jsx('div', { className: 'am-chart-empty', children: tr('noCostSeries', lang) }) })
  }

  const { usdVals, displayVals, cumUsds, totalDisplayedUsd, barScale, intervalCount, cumScale, step, bw, toCenterX, linePts, lineD, xTickIdxs } = geom
  const fmtTickMoney = (dispVal) => formatMoney(dispVal / mult, currency, fx, 'compact')

  const buildPayload = (idx, clientX, clientY, pinned) => {
    const b = series[idx]
    const segUsd = usdVals[idx]
    const cumUsd = cumUsds[idx]
    const saveUsd = Number(b.cacheSavingsUsd || 0)
    const share = totalDisplayedUsd > 0 ? ((segUsd / totalDisplayedUsd) * 100).toFixed(1) + '%' : '0%'
    const calls = Number(b.apiCalls || 0)
    const avgPerCall = calls > 0 ? formatMoney(segUsd / calls, currency, fx, 'exact') : '—'
    return {
      chartId: 'costTrend',
      idx,
      pinned,
      clientX,
      clientY,
      title: fmtBucketRange(b.ts, bMs, range),
      rows: [
        { label: tr('tipBarCost', lang), value: `${formatMoney(segUsd, currency, fx, 'exact')} (${share})`, color: 'var(--am-accent)', tone: 'am-orange' },
        { label: tr('tipCumCost', lang), value: formatMoney(cumUsd, currency, fx, 'exact'), color: 'var(--am-text)', round: true },
        { divider: true },
        { label: tr('tipCacheSaved', lang), value: formatMoney(saveUsd, currency, fx, 'exact'), color: 'var(--am-green)', round: true, tone: saveUsd > 0 ? 'am-green' : '' },
        { label: tr('tipApiCalls', lang), value: `${formatCount(calls, { unit: 'calls' })} (${tr('tipAvgShort', lang)} ${avgPerCall})` },
        { label: tr('tipTotalTokens', lang), value: formatCount(b.tokens || 0, { unit: 'tok' }) },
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
    if ($pinnedChartTip.get()) return
    const idx = resolveIdx(e)
    const rx = Math.round(e.clientX / 4)
    const ry = Math.round(e.clientY / 4)
    const last = lastHoverRef.current
    if (last.idx === idx && last.x === rx && last.y === ry) return
    lastHoverRef.current = { idx, x: rx, y: ry }
    setHoverIdx(prev => (prev === idx ? prev : idx))
    setSharedChartTip(buildPayload(idx, e.clientX, e.clientY, false))
  }
  const onLeave = () => {
    lastHoverRef.current = { idx: -1, x: -1, y: -1 }
    setHoverIdx(null)
    if (!$pinnedChartTip.get()) setSharedChartTip(null)
  }
  const onClick = (e) => {
    e.stopPropagation()
    const idx = resolveIdx(e)
    if (pinnedIdx === idx) setSharedChartTip(null)
    else setSharedChartTip(buildPayload(idx, e.clientX, e.clientY, true))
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
            id: barGradId, x1: '0', y1: '0', x2: '0', y2: '1',
            children: [
              jsx('stop', { offset: '0%', stopColor: 'var(--am-accent)', stopOpacity: '0.88' }),
              jsx('stop', { offset: '100%', stopColor: 'var(--am-accent)', stopOpacity: '0.2' }),
            ]
          })
        }),
        // Horizontal gridlines + Left Y (Bar) + Right Y (Aligned nice Cumulative ticks)
        barScale.ticks.map((tv, i) => {
          const ratio = i / intervalCount
          const gy = Math.round(padT + ph - ratio * ph) + 0.5
          const rVal = cumScale.ticks[i] ?? (cumScale.max * ratio)
          return jsxs('g', {
            children: [
              jsx('line', { className: 'am-chart-grid', x1: padL, y1: gy, x2: padL + pw, y2: gy }),
              jsx('text', { className: 'am-chart-axis', x: padL - 6, y: gy + 3.5, textAnchor: 'end', children: fmtTickMoney(tv) }),
              jsx('text', { className: 'am-chart-axis-r', x: padL + pw + 6, y: gy + 3.5, textAnchor: 'start', children: fmtTickMoney(rVal) }),
            ]
          }, 'cg-' + i)
        }),
        // Cost bars
        displayVals.map((v, i) => {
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
            fill: `url(#${barGradId})`,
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
})

// === module: ui-src/05-funnel3d.js ===
// ---------------------------------------------------------------------------
// 3D Fiber Work Funnel Component (Preserves luminous 3D hyperboloid centerpiece
// with real telemetry left/right HUD rails and workflow/token mode switching)
// ---------------------------------------------------------------------------
const FunnelSpinReadout = memo(function FunnelSpinReadout({ activeSessions, cacheHitPct, toolsPerCall }) {
  const spin = useValue($funnelSpin)
  const lang = useValue($lang)
  if (spin && spin.dragging) {
    return jsx('span', { className: 'am-mono am-ellipsis', children: tr('funnelSpinReadout', lang, { deg: Number(spin.deg || 0).toFixed(1) }) })
  }
  return jsx('span', {
    className: 'am-mono am-ellipsis',
    title: tr('cacheHitFormulaTip', lang),
    children: tr('funnelSummaryLine', lang, {
      sess: formatCount(activeSessions || 0),
      pct: Number(cacheHitPct || 0).toFixed(1),
      tools: Number(toolsPerCall || 0).toFixed(1),
    })
  })
})

function Funnel3D({
  pendingApproval,
  decidingTaskId,
  onDecision,
  recentDone,
  funnel,
  funnelMode,
  kpis,
  filters,
  currency,
  fx,
  onToggleWorkspace,
  onToggleModel,
  onOpenSession,
  onOpenDetail,
  onNavigateSessions,
  onFocusConnectors,
  onFocusGuard,
  themeMode,
}) {
  const lang = useValue($lang)
  const canvasRef = useRef(null)
  const pendingRef = useRef(Boolean(pendingApproval))
  const themeModeRef = useRef(themeMode)
  const modeRef = useRef(funnelMode)
  const flowMetaRef = useRef({ tpm: 0, cacheRatio: 0 })
  const refreshThemeRef = useRef(null)
  const redrawRef = useRef(null)
  pendingRef.current = Boolean(pendingApproval)
  themeModeRef.current = themeMode
  modeRef.current = funnelMode
  flowMetaRef.current = {
    tpm: Number(kpis?.recentTasksPerMin || 0),
    cacheRatio: Math.max(0, Math.min(1, Number(funnel?.tokens?.cacheHitPct || kpis?.cacheHitPct || 0) / 100)),
  }

  useEffect(() => {
    if (typeof refreshThemeRef.current === 'function') {
      refreshThemeRef.current()
    }
    if (typeof redrawRef.current === 'function') {
      redrawRef.current()
    }
  }, [themeMode, funnelMode, Boolean(pendingApproval)])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    let raf = 0
    let spinEmitRaf = 0
    let pendingSpinPayload = null
    let spin = 0.4
    let tilt = 0.24
    let dragging = false
    let activePointerId = null
    let inView = true
    let lx = 0, ly = 0
    const reducedMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false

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
      const deg = (((spin * 180) / Math.PI) % 360 + 360) % 360
      pendingSpinPayload = { dragging: isDragging, deg }
      if (!isDragging) {
        if (spinEmitRaf) {
          cancelAnimationFrame(spinEmitRaf)
          spinEmitRaf = 0
        }
        $funnelSpin.set(pendingSpinPayload)
        pendingSpinPayload = null
        return
      }
      if (!spinEmitRaf) {
        spinEmitRaf = requestAnimationFrame(() => {
          spinEmitRaf = 0
          if (pendingSpinPayload) {
            $funnelSpin.set(pendingSpinPayload)
            pendingSpinPayload = null
          }
        })
      }
    }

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

    // Cached canvas metrics (updated via ResizeObserver / window.resize — zero getBoundingClientRect in rAF)
    let cw = 0
    let ch = 0
    let cbw = 0
    let cbh = 0

    // Event-driven theme palette & depth-bucketed fiber gradient cache (zero getComputedStyle in rAF)
    let pal = readCanvasTheme(canvas, themeModeRef.current)
    let greenRgb = resolveVarRgb(canvas, 'var(--am-green)', { r: 31, g: 138, b: 101 })
    let themeRevision = 0
    let cachedGradKey = ''
    let bucketGrads = null
    const bucketSegs = [[], [], [], []]

    const refreshTheme = () => {
      pal = readCanvasTheme(canvas, themeModeRef.current)
      greenRgb = resolveVarRgb(canvas, 'var(--am-green)', { r: 31, g: 138, b: 101 })
      themeRevision += 1
      cachedGradKey = ''
    }
    refreshThemeRef.current = refreshTheme

    const syncCanvasSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const rect = canvas.getBoundingClientRect()
      const w = Math.max(40, rect.width)
      const h = Math.max(20, rect.height)
      const bw = Math.max(40, Math.round(w * dpr))
      const bh = Math.max(20, Math.round(h * dpr))
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw
        canvas.height = bh
      }
      if (cw !== w || ch !== h) {
        cachedGradKey = ''
      }
      cw = w
      ch = h
      cbw = bw
      cbh = bh
    }

    const ensureBucketGradients = (w, h, baseColor, midColor) => {
      const key = `${Math.round(w)}:${Math.round(h)}:${themeRevision}`
      if (bucketGrads && cachedGradKey === key) return bucketGrads
      cachedGradKey = key
      const cy = h * 0.49
      const sc = Math.min(w * 0.34, h * 0.47)
      const yTop = Math.max(0, cy - sc * 0.96)
      const yBot = Math.min(h, cy + sc * 0.96)
      // 4 depth-alpha tiers preserving luminous hyperboloid depth perception with 4 stroke passes
      const alphas = pal.isLight ? [0.09, 0.145, 0.205, 0.27] : [0.10, 0.175, 0.265, 0.37]
      const endMul = pal.isLight ? 0.55 : 0.45
      const midMul = pal.isLight ? 1.25 : 1.6
      const midCap = pal.isLight ? 0.48 : 0.65
      bucketGrads = alphas.map(a => {
        const g = ctx.createLinearGradient(0, yTop, 0, yBot)
        g.addColorStop(0, rgbaOf(baseColor, a * endMul))
        g.addColorStop(0.5, rgbaOf(midColor, Math.min(midCap, a * midMul)))
        g.addColorStop(1, rgbaOf(baseColor, a * endMul))
        return g
      })
      return bucketGrads
    }

    syncCanvasSize()

    const drawFrame = (advance) => {
      if (cw <= 0 || ch <= 0) syncCanvasSize()
      const w = cw
      const h = ch
      if (w <= 0 || h <= 0) return
      ctx.setTransform(cbw / w, 0, 0, cbh / h, 0, 0)
      ctx.clearRect(0, 0, w, h)

      const meta = flowMetaRef.current
      const speedMult = Math.min(1.55, 0.85 + Math.log1p(Math.max(0, meta.tpm)) * 0.22)
      if (advance && !dragging && !reducedMotion) {
        spin += 0.0042 * (0.9 + (speedMult - 0.85) * 0.25)
      }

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

      // 4 depth-bucketed fiber passes sharing cached vertical gradients
      const grads = ensureBucketGradients(w, h, baseColor, midColor)
      bucketSegs[0].length = 0
      bucketSegs[1].length = 0
      bucketSegs[2].length = 0
      bucketSegs[3].length = 0
      const maxAlpha = pal.isLight ? 0.28 : 0.4
      for (const s of strands) {
        const tA = s.a - s.twist * 0.5, bA = s.a + s.twist * 0.5
        const p1 = proj(Math.cos(tA) * rimR * s.rs, -0.95, Math.sin(tA) * rimR * s.rs, cx, cy, sc)
        const p2 = proj(Math.cos(bA) * rimR * s.rs, 0.95, Math.sin(bA) * rimR * s.rs, cx, cy, sc)
        const a = Math.max(0.05, Math.min(maxAlpha, s.br * (1.15 - (p1.depth + p2.depth) * 0.2)))
        const norm = (a - 0.05) / Math.max(0.01, maxAlpha - 0.05)
        const bIdx = norm < 0.25 ? 0 : norm < 0.5 ? 1 : norm < 0.75 ? 2 : 3
        bucketSegs[bIdx].push(p1.sx, p1.sy, p2.sx, p2.sy)
      }
      for (let bIdx = 0; bIdx < 4; bIdx++) {
        const segs = bucketSegs[bIdx]
        if (segs.length === 0) continue
        ctx.beginPath()
        for (let k = 0; k < segs.length; k += 4) {
          ctx.moveTo(segs[k], segs[k + 1])
          ctx.lineTo(segs[k + 2], segs[k + 3])
        }
        ctx.strokeStyle = grads[bIdx]
        ctx.stroke()
      }

      const isTokenView = modeRef.current === 'tokens'
      for (const pt of parts) {
        if (advance && !reducedMotion) {
          pt.y += pt.sp * speedMult
          if (pt.y > 1.04) { pt.y = -1.02; pt.a = Math.random() * Math.PI * 2 }
        }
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
    }
    redrawRef.current = () => {
      if (reducedMotion) drawFrame(false)
    }

    const tick = () => {
      if ((typeof document !== 'undefined' && document.hidden) || !inView) {
        raf = 0
        return
      }
      drawFrame(true)
      if (!reducedMotion) {
        raf = requestAnimationFrame(tick)
      } else {
        raf = 0
      }
    }

    const ensureLoop = () => {
      if (reducedMotion) {
        drawFrame(false)
        return
      }
      if (!raf && inView && (typeof document === 'undefined' || !document.hidden)) {
        raf = requestAnimationFrame(tick)
      }
    }

    const onDown = (e) => {
      dragging = true
      activePointerId = e.pointerId
      lx = e.clientX
      ly = e.clientY
      try { canvas.setPointerCapture?.(e.pointerId) } catch {}
      emitSpin(true)
    }
    const onMove = (e) => {
      if (!dragging) return
      spin += (e.clientX - lx) * 0.008
      tilt = Math.max(-0.55, Math.min(0.65, tilt + (e.clientY - ly) * 0.005))
      lx = e.clientX
      ly = e.clientY
      emitSpin(true)
      if (reducedMotion) drawFrame(false)
    }
    const endDrag = () => {
      if (!dragging) return
      dragging = false
      if (activePointerId !== null) {
        try { canvas.releasePointerCapture?.(activePointerId) } catch {}
        activePointerId = null
      }
      emitSpin(false)
    }
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointercancel', endDrag)
    canvas.addEventListener('lostpointercapture', endDrag)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', endDrag)
    window.addEventListener('blur', endDrag)

    const onVisibility = () => {
      if (typeof document === 'undefined') return
      if (document.hidden) {
        if (raf) { cancelAnimationFrame(raf); raf = 0 }
      } else {
        ensureLoop()
      }
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility)
    }

    let io = null
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver((entries) => {
        const entry = entries[0]
        inView = !entry || entry.isIntersecting
        if (!inView && raf) {
          cancelAnimationFrame(raf)
          raf = 0
        } else if (inView) {
          ensureLoop()
        }
      }, { threshold: 0.05 })
      io.observe(canvas)
    }

    const onResize = () => {
      syncCanvasSize()
      if (reducedMotion) drawFrame(false)
    }
    let ro = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onResize)
      ro.observe(canvas)
    }
    window.addEventListener('resize', onResize)

    let themeMo = null
    if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
      themeMo = new MutationObserver(() => {
        refreshTheme()
        if (reducedMotion) drawFrame(false)
      })
      themeMo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class', 'style', 'data-theme'],
      })
    }

    ensureLoop()
    return () => {
      refreshThemeRef.current = null
      redrawRef.current = null
      if (raf) cancelAnimationFrame(raf)
      if (spinEmitRaf) cancelAnimationFrame(spinEmitRaf)
      if (io) io.disconnect()
      if (ro) ro.disconnect()
      if (themeMo) themeMo.disconnect()
      window.removeEventListener('resize', onResize)
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility)
      }
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointercancel', endDrag)
      canvas.removeEventListener('lostpointercapture', endDrag)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', endDrag)
      window.removeEventListener('blur', endDrag)
      if (typeof _amStyleMountCount !== 'undefined' && _amStyleMountCount === 0) {
        cleanupColorProbe()
      }
    }
  }, [])

  const rawChannels = funnel?.channels || []
  const totalChannels = Number(funnel?.totalChannels || rawChannels.length)
  // Support backend Top 4 + aggregated other item, and also gracefully aggregate legacy >4 lists
  const displayChannels = useMemo(() => {
    const hasBackendOther = rawChannels.some(c => c.isOther)
    if (hasBackendOther || rawChannels.length <= 4) {
      return rawChannels.slice(0, 5)
    }
    const head = rawChannels.slice(0, 4)
    const tail = rawChannels.slice(4)
    const mergedCalls = tail.reduce((s, c) => s + Number(c.calls || 0), 0)
    const mergedCost = tail.reduce((s, c) => s + Number(c.costUsd || 0), 0)
    const mergedPct = Math.round(tail.reduce((s, c) => s + Number(c.pct || 0), 0))
    return [
      ...head,
      {
        name: 'other',
        isOther: true,
        mergedCount: tail.length,
        calls: mergedCalls,
        costUsd: mergedCost,
        pct: mergedPct,
      },
    ]
  }, [rawChannels])

  const topWs = funnel?.topWorkspaces || []
  const topModels = funnel?.topModels || []
  const rawStages = funnel?.stages || {}
  const sessionsCount = Number(rawStages.sessions ?? funnel?.activeSessions ?? kpis?.activeSessions ?? 0)
  const endedSessions = Number(rawStages.endedSessions ?? sessionsCount)
  const runningSessions = Number(rawStages.runningSessions ?? Math.max(0, sessionsCount - endedSessions))
  const rootSessions = Number(rawStages.rootSessions ?? sessionsCount)
  const subSessions = Number(rawStages.subSessions ?? Math.max(0, sessionsCount - rootSessions))
  const windowClippedSessions = Number(rawStages.windowClippedSessions ?? 0)

  const apiCallsCount = Number(rawStages.apiCalls ?? kpis?.totalTasks ?? 0)
  const auxCallsCount = Number(rawStages.auxCalls ?? 0)
  const mainCallsCount = Number(rawStages.mainCalls ?? Math.max(0, apiCallsCount - auxCallsCount))
  const callsPerSession = rawStages.callsPerSession != null
    ? Number(rawStages.callsPerSession)
    : (sessionsCount > 0 ? Math.round((apiCallsCount / sessionsCount) * 10) / 10 : 0)

  const toolCallsCount = Number(
    rawStages.toolCalls ?? Math.max(0, Number(rawStages.signals ?? kpis?.inboundItems ?? 0) - apiCallsCount)
  )
  const topToolConnectors = Array.isArray(rawStages.topConnectors) ? rawStages.topConnectors : []
  const toolsPerCallVal = Number(funnel?.toolsPerCall ?? (apiCallsCount > 0 ? toolCallsCount / apiCallsCount : 0))

  const askedCount = Number(rawStages.asked ?? kpis?.askedCount ?? 0)
  const blockedCount = Number(rawStages.blocked ?? kpis?.blockedSandbox ?? 0)
  const approvalApproved = Number(rawStages.approvalApproved ?? 0)
  const approvalDenied = Number(rawStages.approvalDenied ?? 0)
  const pendingAskCount = Number(rawStages.pendingAsk ?? 0)
  const policyBlocked = Number(rawStages.policyBlocked ?? Math.max(0, blockedCount - approvalDenied))
  const hasGuardActionsField = rawStages.guardActions !== undefined && rawStages.guardActions !== null
  const guardActions = hasGuardActionsField
    ? Number(rawStages.guardActions)
    : (Math.max(toolCallsCount, approvalApproved) + blockedCount + pendingAskCount)
  const autoPassedCount = Number(
    rawStages.autoPassed ?? Math.max(0, Math.max(toolCallsCount, approvalApproved) - approvalApproved)
  )
  const guardAutoRate = rawStages.guardAutoRate !== undefined
    ? rawStages.guardAutoRate
    : (guardActions > 0 ? Math.round((autoPassedCount / guardActions) * 1000) / 10 : null)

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

  const maxChanCalls = Math.max(1, ...displayChannels.map(c => c.calls || 0))
  const maxWsCost = Math.max(0.0001, ...topWs.map(w => w.costUsd || 0))
  const maxWsCalls = Math.max(1, ...topWs.map(w => w.calls || 0))
  const maxModelCost = Math.max(0.0001, ...topModels.map(m => m.costUsd || 0))

  // 4 disjoint token buckets (Hermes output_tokens already includes reasoning_tokens)
  const rawTokSum = Number(tok.cacheRead || 0) + Number(tok.input || 0) + Number(tok.cacheWrite || 0) + Number(tok.output || 0)
  const hasTokens = rawTokSum > 0
  const tokSum = hasTokens ? rawTokSum : 0
  const cacheShare = hasTokens ? Math.round((Number(tok.cacheRead || 0) / tokSum) * 100) : 0
  const inputShare = hasTokens ? Math.round(((Number(tok.input || 0) + Number(tok.cacheWrite || 0)) / tokSum) * 100) : 0
  const outputShare = hasTokens ? Math.max(0, 100 - cacheShare - inputShare) : 0

  // Exact proportional stack helper (strictly [0, 100], sum <= 100, zero artificial clamping)
  const toStackPcts = (vals) => {
    const clean = vals.map(v => Math.max(0, Number(v || 0)))
    const sum = clean.reduce((a, b) => a + b, 0)
    if (sum <= 0) return clean.map(() => 0)
    const out = clean.map(v => Math.round((v / sum) * 1000) / 10)
    const total = out.reduce((a, b) => a + b, 0)
    if (total > 100 && out.length > 0) {
      let maxIdx = 0
      for (let i = 1; i < out.length; i++) {
        if (out[i] > out[maxIdx]) maxIdx = i
      }
      out[maxIdx] = Math.max(0, Math.round((out[maxIdx] - (total - 100)) * 10) / 10)
    }
    return out
  }

  const [sessEndedPct, sessRunningPct] = toStackPcts([endedSessions, runningSessions])
  const [callsMainPct, callsAuxPct] = toStackPcts([mainCallsCount, auxCallsCount])
  const toolConnColors = ['var(--am-chart-3)', 'var(--am-accent)', 'var(--am-text-dim)']
  const toolConnPcts = topToolConnectors.length > 0
    ? toStackPcts(topToolConnectors.map(c => c.calls))
    : (toolCallsCount > 0 ? [100] : [])
  const [guardAutoPct, guardAskPct, guardBlkPct] = guardActions > 0
    ? toStackPcts([autoPassedCount, approvalApproved + pendingAskCount, blockedCount])
    : [0, 0, 0]

  const sessSubLabel = sessionsCount > 0
    ? (runningSessions > 0
        ? `${formatCount(sessionsCount)} · ${tr('stageSessRunningShort', lang, { n: runningSessions })}`
        : `${formatCount(sessionsCount)} · ${tr('stageSessEndedShort', lang, { n: endedSessions })}`)
    : '0'
  const callsSubLabel = apiCallsCount > 0
    ? (auxCallsCount > 0
        ? `${formatCount(apiCallsCount)} · ${tr('stageCallsAuxShort', lang, { n: formatCount(auxCallsCount) })}`
        : `${formatCount(apiCallsCount)} · ${tr('stageCallsPerSess', lang, { n: callsPerSession.toFixed(1) })}`)
    : '0'
  const toolsSubLabel = toolCallsCount > 0
    ? (topToolConnectors.length > 0
        ? `${formatCount(toolCallsCount)} · ${topToolConnectors[0].name} ${Math.round(topToolConnectors[0].pct)}%`
        : formatCount(toolCallsCount))
    : '0'
  const guardSubLabel = guardAutoRate === null
    ? '—'
    : (askedCount > 0
        ? `${Number(guardAutoRate).toFixed(1)}% · ${tr('askedShort', lang)} ${askedCount} · ${tr('blockedShort', lang)} ${blockedCount}`
        : `${Number(guardAutoRate).toFixed(1)}% · ${tr('blockedShort', lang)} ${blockedCount}`)
  const guardValClass = guardAutoRate === null
    ? 'am-fval'
    : (blockedCount > 0 ? 'am-fval am-red' : (askedCount > 0 || Number(guardAutoRate) < 100 ? 'am-fval am-amber' : 'am-fval am-green'))

  const sessTip = tr('stageSessTip', lang, {
    total: formatCount(sessionsCount),
    root: formatCount(rootSessions),
    sub: formatCount(subSessions),
    done: formatCount(endedSessions),
    run: formatCount(runningSessions),
  })
  const callsTip = tr('stageCallsTip', lang, {
    total: formatCount(apiCallsCount),
    main: formatCount(mainCallsCount),
    aux: formatCount(auxCallsCount),
    perSess: callsPerSession.toFixed(1),
  }) + (windowClippedSessions > 0 ? tr('stageCallsClippedNote', lang) : '')
  const toolsBreakdownStr = topToolConnectors.length > 0
    ? ' · ' + topToolConnectors.map(c => `${c.name} ${formatCount(c.calls)} (${Math.round(c.pct)}%)`).join(' / ')
    : ''
  const toolsTip = tr('stageToolsTip', lang, {
    tools: formatCount(toolCallsCount),
    calls: formatCount(apiCallsCount),
    rate: toolsPerCallVal.toFixed(1),
    breakdown: toolsBreakdownStr,
  })
  const guardTip = guardAutoRate === null
    ? tr('stageGuardNoTools', lang)
    : tr('stageGuardTip', lang, {
        auto: formatCount(autoPassedCount),
        total: formatCount(guardActions),
        pct: Number(guardAutoRate).toFixed(1),
        asked: formatCount(askedCount),
        approved: formatCount(approvalApproved),
        denied: formatCount(approvalDenied),
        pending: formatCount(pendingAskCount),
        policy: formatCount(policyBlocked),
      })
  const hasGuardActivity = askedCount > 0 || blockedCount > 0

  const tokenBreakdown = [
    { key: 'cacheRead', label: tr('tokCacheRead', lang), val: Number(tok.cacheRead || 0), color: 'var(--am-green)' },
    { key: 'input', label: tr('tokNewInput', lang), val: Number(tok.input || 0), color: 'var(--am-accent)' },
    { key: 'cacheWrite', label: tr('tokCacheWrite', lang), val: Number(tok.cacheWrite || 0), color: 'var(--am-chart-4)' },
    {
      key: 'output',
      label: tr('tokOutput', lang),
      val: Number(tok.output || 0),
      reasoning: Number(tok.reasoning || 0),
      color: 'var(--am-chart-3)',
    },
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
                      jsx('span', { children: tr('funnelInTokens', lang) }),
                      jsx('span', { className: 'am-orange', children: formatCount(tok.total, { unit: 'tok' }) })
                    ]
                  }),
                  ...tokenBreakdown.map(item => {
                    const pct = tokSum > 0 ? ((item.val / tokSum) * 100) : 0
                    const w = item.val > 0 ? Math.max(3, Math.round(pct)) : 0
                    const valDisplay = item.key === 'output' && item.reasoning > 0
                      ? tr('funnelOutInclReas', lang, { out: formatCount(item.val), reas: formatCount(item.reasoning) })
                      : formatCount(item.val)
                    const rowTip = item.key === 'output' && item.reasoning > 0
                      ? `${item.label}: ${formatCount(item.val)} · ${tr('tokReasoning', lang)}: ${formatCount(item.reasoning)}`
                      : undefined
                    return jsxs('div', {
                      className: 'am-frow',
                      title: rowTip,
                      children: [
                        jsxs('div', {
                          className: 'am-frow-top',
                          children: [
                            jsx('span', { className: 'am-fname', children: item.label }),
                            jsx('span', { className: 'am-fval', children: `${valDisplay} · ${pct >= 1 ? pct.toFixed(0) : pct.toFixed(1)}%` })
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
              }, 'tok-breakdown'),
              jsxs('div', {
                className: 'am-fcard',
                children: [
                  jsxs('div', {
                    className: 'am-fcard-h',
                    children: [
                      jsx('span', { children: tr('funnelTopModels', lang) }),
                      jsx('span', { children: filters?.model ? tr('filteredTag', lang) : tr('clickToFilter', lang) })
                    ]
                  }),
                  ...(topModels.length > 0
                    ? topModels.slice(0, 4).map(m => {
                        const active = filters?.model === m.name
                        const w = m.costUsd > 0 ? Math.max(6, Math.round((m.costUsd / maxModelCost) * 100)) : 8
                        return jsxs('div', {
                          className: `am-frow am-fclick ${active ? 'am-factive' : ''}`,
                          role: 'button',
                          tabIndex: 0,
                          onClick: () => onToggleModel && onToggleModel(m.name),
                          onKeyDown: onKeyActivate(() => onToggleModel && onToggleModel(m.name)),
                          title: `${m.name} · ${formatCount(m.calls, { unit: 'calls' })} · ${formatCount(m.tokens, { unit: 'tok' })}`,
                          children: [
                            jsxs('div', {
                              className: 'am-frow-top',
                              children: [
                                jsx('span', { className: 'am-fname', children: m.name }),
                                jsx('span', { className: 'am-fval am-orange', children: `${formatMoney(m.costUsd, currency, fx)} · ${m.pct}%` })
                              ]
                            }),
                            jsx('div', {
                              className: 'am-fbar',
                              children: jsx('div', { className: 'am-fbar-fill', style: { width: `${w}%`, background: getProviderColor(m.provider, themeMode) } })
                            })
                          ]
                        }, m.name)
                      })
                    : [jsx('div', { className: 'am-mono', style: { padding: '4px 0' }, children: tr('noModelData', lang) }, 'tok-models-empty')])
                ]
              }, 'tok-models')
            ]
          : [
              jsxs('div', {
                className: 'am-fcard',
                children: [
                  jsxs('div', {
                    className: 'am-fcard-h',
                    children: [
                      jsx('span', { children: tr('funnelInChannels', lang) }),
                      jsx('span', { children: tr('sourcesCount', lang, { n: totalChannels }) })
                    ]
                  }),
                  ...(displayChannels.length > 0
                    ? displayChannels.map(c => {
                        const w = Math.max(6, Math.round(((c.calls || 0) / maxChanCalls) * 100))
                        const label = c.isOther
                          ? tr('funnelOtherChannels', lang, { n: c.mergedCount || 1 })
                          : c.name
                        return jsxs('div', {
                          className: 'am-frow',
                          title: `${label}: ${Number(c.calls || 0).toLocaleString()} calls · ${formatMoney(c.costUsd, currency, fx)}`,
                          children: [
                            jsxs('div', {
                              className: 'am-frow-top',
                              children: [
                                jsx('span', { className: 'am-fname', style: c.isOther ? { color: 'var(--am-text-dim)' } : undefined, children: label }),
                                jsx('span', { className: 'am-fval', children: `${formatCount(c.calls)} · ${c.pct}%` })
                              ]
                            }),
                            jsx('div', {
                              className: 'am-fbar',
                              children: jsx('div', { className: 'am-fbar-fill', style: { width: `${w}%`, background: c.isOther ? 'var(--am-text-dim)' : undefined } })
                            })
                          ]
                        }, c.isOther ? '__other__' : c.name)
                      })
                    : [jsx('div', { className: 'am-mono', style: { padding: '4px 0' }, children: tr('waitingTraffic', lang) }, 'flow-channels-empty')])
                ]
              }, 'flow-channels'),
              jsxs('div', {
                className: 'am-fcard',
                children: [
                  jsxs('div', {
                    className: 'am-fcard-h',
                    children: [
                      jsx('span', { children: tr('funnelTopProjects', lang) }),
                      jsx('span', { children: filters?.workspace ? tr('filteredTag', lang) : tr('clickToFilter', lang) })
                    ]
                  }),
                  ...(topWs.length > 0
                    ? topWs.slice(0, 4).map(ws => {
                        const active = filters?.workspace === ws.name
                        const useCost = maxWsCost > 0.001 && ws.costUsd > 0
                        const w = useCost
                          ? Math.max(6, Math.round((ws.costUsd / maxWsCost) * 100))
                          : Math.max(6, Math.round(((ws.calls || 0) / maxWsCalls) * 100))
                        const wsLabel = ws.displayName || formatWorkspaceLabel(ws.name, lang)
                        return jsxs('div', {
                          className: `am-frow am-fclick ${active ? 'am-factive' : ''}`,
                          role: 'button',
                          tabIndex: 0,
                          onClick: () => onToggleWorkspace && onToggleWorkspace(ws.name),
                          onKeyDown: onKeyActivate(() => onToggleWorkspace && onToggleWorkspace(ws.name)),
                          title: `${wsLabel} · ${ws.sessions} ${tr('sessUnitShort', lang)} · ${formatCount(ws.calls, { unit: 'calls' })}`,
                          children: [
                            jsxs('div', {
                              className: 'am-frow-top',
                              children: [
                                jsx('span', { className: 'am-fname', children: wsLabel }),
                                jsx('span', { className: 'am-fval am-orange', children: useCost ? formatMoney(ws.costUsd, currency, fx) : formatCount(ws.calls, { unit: 'calls' }) })
                              ]
                            }),
                            jsx('div', {
                              className: 'am-fbar',
                              children: jsx('div', { className: 'am-fbar-fill', style: { width: `${w}%`, background: active ? 'var(--am-green)' : 'var(--am-accent)' } })
                            })
                          ]
                        }, ws.name)
                      })
                    : [jsx('div', { className: 'am-mono', style: { padding: '4px 0' }, children: tr('noProjectData', lang) }, 'flow-projects-empty')])
                ]
              }, 'flow-projects')
            ]
      }),

      // RIGHT RAIL: PIPELINE & DELIVERABLES (or Approval Gate Callout / Native Mirror Notice when waiting)
      jsxs('div', {
        className: 'am-frail am-frail-r',
        children: [
          pendingApproval ? (() => {
            const canDecide = pendingApproval.kind === 'gate' && pendingApproval.actionable === true && Boolean(pendingApproval.command)
            const exactCmd = pendingApproval.command || pendingApproval.title || ''
            return jsxs('div', {
              className: 'am-callout',
              children: [
                jsxs('div', {
                  className: canDecide ? 'am-mono am-red' : 'am-mono am-amber',
                  style: { fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5, marginBottom: 4 },
                  children: [
                    jsx('span', { className: canDecide ? 'am-dot am-dot-r' : 'am-dot am-dot-a' }),
                    canDecide ? tr('approvalWaiting', lang) : tr('nativeMirrorBadge', lang),
                  ]
                }),
                jsx('div', { className: 'am-mono', style: { fontSize: 9.5, marginBottom: 3 }, children: `${pendingApproval.id} · ${tr('exactCommandLabel', lang)}` }),
                jsx('pre', { className: 'am-cmd-exact', children: exactCmd }),
                canDecide ? jsxs('div', {
                  style: { display: 'flex', gap: 6 },
                  children: [
                    jsx('button', {
                      type: 'button',
                      className: 'am-gbtn am-gbtn-ok',
                      disabled: decidingTaskId === pendingApproval.id,
                      onClick: () => onDecision(pendingApproval.id, 'approve'),
                      children: decidingTaskId === pendingApproval.id ? tr('submitting', lang) : tr('approvePass', lang),
                    }),
                    jsx('button', {
                      type: 'button',
                      className: 'am-gbtn am-gbtn-no',
                      disabled: decidingTaskId === pendingApproval.id,
                      onClick: () => onDecision(pendingApproval.id, 'deny'),
                      children: decidingTaskId === pendingApproval.id ? tr('submitting', lang) : tr('denyBlock', lang),
                    })
                  ]
                }) : jsx('div', { className: 'am-mirror-note', children: tr('nativeMirrorHint', lang) })
              ]
            }, 'ask-callout')
          })() : null,

          ...(funnelMode === 'tokens'
            ? [
                jsxs('div', {
                  className: 'am-fcard',
                  children: [
                    jsxs('div', {
                      className: 'am-fcard-h',
                      children: [
                        jsx('span', { children: tr('funnelCacheCore', lang) }),
                        jsx('span', { className: 'am-green', children: `${tr('savedLabel', lang)} ${formatMoney(tok.cacheSavingsUsd, currency, fx)}` })
                      ]
                    }),
                    jsxs('div', {
                      style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', margin: '1px 0 2px' },
                      title: tr('cacheHitFormulaTip', lang),
                      children: [
                        jsx('span', { className: 'am-green', style: { fontFamily: 'var(--am-mono)', fontSize: 19, fontWeight: 800 }, children: hasTokens ? `${Number(tok.cacheHitPct || 0).toFixed(1)}%` : '—' }),
                        jsx('span', { className: 'am-mono', children: tr('funnelPromptCacheHit', lang) })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-fstack',
                      children: [
                        jsx('div', { style: { width: `${cacheShare}%`, background: 'var(--am-green)' }, title: `${tr('tokCacheRead', lang)} ${cacheShare}%` }),
                        jsx('div', { style: { width: `${inputShare}%`, background: 'var(--am-accent)' }, title: `${tr('tokNewInput', lang)} ${inputShare}%` }),
                        jsx('div', { style: { width: `${outputShare}%`, background: 'var(--am-chart-3)' }, title: `${tr('tokOutput', lang)} ${outputShare}%` })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-fkv',
                      style: { fontSize: 9, color: 'var(--am-text-dim)' },
                      children: [
                        jsx('span', { children: tr('funnelCacheShort', lang, { pct: cacheShare }) }),
                        jsx('span', { children: tr('funnelInShort', lang, { pct: inputShare }) }),
                        jsx('span', { children: tr('funnelOutShort', lang, { pct: outputShare }) })
                      ]
                    })
                  ]
                }, 'tok-cache'),
                jsxs('div', {
                  className: 'am-fcard',
                  children: [
                    jsxs('div', {
                      className: 'am-fcard-h',
                      children: [
                        jsx('span', { children: tr('funnelUnitCost', lang) }),
                        jsx('span', { children: `${formatCount(funnel?.activeSessions || 0)} ${tr('funnelSessUnit', lang)}` })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-fkv',
                      children: [
                        jsx('span', { className: 'am-mono', children: tr('funnelEffPerMTok', lang) }),
                        jsx('strong', { className: 'am-orange', children: formatMoney(funnel?.effectiveUsdPerMTok || 0, currency, fx) })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-fkv',
                      children: [
                        jsx('span', { className: 'am-mono', children: tr('funnelAvgPerCall', lang) }),
                        jsx('strong', { children: formatMoney(funnel?.avgCostPerCallUsd || 0, currency, fx) })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-fkv',
                      children: [
                        jsx('span', { className: 'am-mono', children: tr('funnelAvgPerSess', lang) }),
                        jsx('strong', { children: formatMoney(funnel?.avgCostPerSessionUsd || 0, currency, fx) })
                      ]
                    })
                  ]
                }, 'tok-unit'),
                jsxs('div', {
                  className: 'am-fcard',
                  children: [
                    jsxs('div', {
                      className: 'am-fcard-h',
                      children: [
                        jsx('span', { children: tr('funnelTopCostProjects', lang) }),
                        jsx('span', { children: tr('clickToFilter', lang) })
                      ]
                    }),
                    ...(topWs.length > 0
                      ? topWs.slice(0, 3).map(ws => {
                          const active = filters?.workspace === ws.name
                          return jsxs('div', {
                            className: `am-frow am-fclick ${active ? 'am-factive' : ''}`,
                            role: 'button',
                            tabIndex: 0,
                            onClick: () => onToggleWorkspace && onToggleWorkspace(ws.name),
                            onKeyDown: onKeyActivate(() => onToggleWorkspace && onToggleWorkspace(ws.name)),
                            children: [
                              jsxs('div', {
                                className: 'am-frow-top',
                                children: [
                                  jsx('span', { className: 'am-fname', children: ws.displayName || formatWorkspaceLabel(ws.name, lang) }),
                                  jsx('span', { className: 'am-fval am-orange', children: `${formatMoney(ws.costUsd, currency, fx)} · ${ws.pct}%` })
                                ]
                              })
                            ]
                          }, ws.name)
                        })
                      : [jsx('div', { className: 'am-mono', children: tr('noProjectCost', lang) }, 'tok-cost-ws-empty')])
                  ]
                }, 'tok-cost-ws')
              ]
            : [
                !pendingApproval ? jsxs('div', {
                  className: 'am-fcard',
                  children: [
                    jsxs('div', {
                      className: 'am-fcard-h',
                      children: [
                        jsx('span', { title: tr('funnelPipeline', lang), children: tr('funnelPipeline', lang) }),
                        jsx('span', { className: 'am-orange', title: toolsTip, children: tr('funnelToolsPerCall', lang, { n: toolsPerCallVal.toFixed(1) }) })
                      ]
                    }),
                    jsxs('div', {
                      className: onNavigateSessions ? 'am-frow am-fclick' : 'am-frow',
                      role: onNavigateSessions ? 'button' : undefined,
                      tabIndex: onNavigateSessions ? 0 : undefined,
                      onClick: onNavigateSessions ? () => onNavigateSessions() : undefined,
                      onKeyDown: onNavigateSessions ? onKeyActivate(() => onNavigateSessions()) : undefined,
                      title: sessTip,
                      children: [
                        jsxs('div', { className: 'am-frow-top', children: [jsx('span', { className: 'am-fname', children: tr('stageSessions', lang) }), jsx('span', { className: 'am-fval', children: sessSubLabel })] }),
                        jsxs('div', {
                          className: 'am-fstack-thin',
                          children: [
                            sessEndedPct > 0 ? jsx('div', { className: 'am-fbar-fill', style: { width: `${sessEndedPct}%`, background: 'var(--am-green)' } }) : null,
                            sessRunningPct > 0 ? jsx('div', { className: 'am-fbar-fill', style: { width: `${sessRunningPct}%`, background: 'var(--am-accent)' } }) : null,
                          ]
                        })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-frow',
                      title: callsTip,
                      children: [
                        jsxs('div', { className: 'am-frow-top', children: [jsx('span', { className: 'am-fname', children: tr('stageApiCalls', lang) }), jsx('span', { className: 'am-fval', children: callsSubLabel })] }),
                        jsxs('div', {
                          className: 'am-fstack-thin',
                          children: [
                            callsMainPct > 0 ? jsx('div', { className: 'am-fbar-fill', style: { width: `${callsMainPct}%`, background: 'var(--am-accent)' } }) : null,
                            callsAuxPct > 0 ? jsx('div', { className: 'am-fbar-fill', style: { width: `${callsAuxPct}%`, background: 'var(--am-chart-4)' } }) : null,
                          ]
                        })
                      ]
                    }),
                    jsxs('div', {
                      className: onFocusConnectors ? 'am-frow am-fclick' : 'am-frow',
                      role: onFocusConnectors ? 'button' : undefined,
                      tabIndex: onFocusConnectors ? 0 : undefined,
                      onClick: onFocusConnectors ? () => onFocusConnectors() : undefined,
                      onKeyDown: onFocusConnectors ? onKeyActivate(() => onFocusConnectors()) : undefined,
                      title: toolsTip,
                      children: [
                        jsxs('div', { className: 'am-frow-top', children: [jsx('span', { className: 'am-fname', children: tr('stageTools', lang) }), jsx('span', { className: 'am-fval am-orange', children: toolsSubLabel })] }),
                        jsx('div', {
                          className: 'am-fstack-thin',
                          children: toolConnPcts.map((pct, idx) =>
                            pct > 0
                              ? jsx('div', {
                                  className: 'am-fbar-fill',
                                  style: { width: `${pct}%`, background: toolConnColors[idx] || 'var(--am-text-dim)' },
                                }, `tc-${idx}`)
                              : null
                          )
                        })
                      ]
                    }),
                    jsxs('div', {
                      className: onFocusGuard ? 'am-frow am-fclick' : 'am-frow',
                      role: onFocusGuard ? 'button' : undefined,
                      tabIndex: onFocusGuard ? 0 : undefined,
                      onClick: onFocusGuard ? () => onFocusGuard(hasGuardActivity) : undefined,
                      onKeyDown: onFocusGuard ? onKeyActivate(() => onFocusGuard(hasGuardActivity)) : undefined,
                      title: guardTip,
                      children: [
                        jsxs('div', { className: 'am-frow-top', children: [jsx('span', { className: 'am-fname', children: tr('stageGuard', lang) }), jsx('span', { className: guardValClass, children: guardSubLabel })] }),
                        jsxs('div', {
                          className: 'am-fstack-thin',
                          children: [
                            guardAutoPct > 0 ? jsx('div', { className: 'am-fbar-fill', style: { width: `${guardAutoPct}%`, background: 'var(--am-green)' } }) : null,
                            guardAskPct > 0 ? jsx('div', { className: 'am-fbar-fill', style: { width: `${guardAskPct}%`, background: 'var(--am-amber)' } }) : null,
                            guardBlkPct > 0 ? jsx('div', { className: 'am-fbar-fill', style: { width: `${guardBlkPct}%`, background: 'var(--am-red)' } }) : null,
                          ]
                        })
                      ]
                    })
                  ]
                }, 'flow-pipeline') : null,

                jsxs('div', {
                  className: 'am-fcard',
                  title: tr('cacheHitFormulaTip', lang),
                  children: [
                    jsxs('div', {
                      className: 'am-fcard-h',
                      children: [
                        jsx('span', { children: tr('funnelCacheHit', lang, { pct: Number(tok.cacheHitPct || 0).toFixed(1) }) }),
                        jsx('span', { className: 'am-green', children: `${tr('savedLabel', lang)} ${formatMoney(tok.cacheSavingsUsd, currency, fx)}` })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-fstack',
                      children: [
                        jsx('div', { style: { width: `${cacheShare}%`, background: 'var(--am-green)' }, title: `${tr('tokCacheRead', lang)} ${cacheShare}%` }),
                        jsx('div', { style: { width: `${inputShare}%`, background: 'var(--am-accent)' }, title: `${tr('tokNewInput', lang)} ${inputShare}%` }),
                        jsx('div', { style: { width: `${outputShare}%`, background: 'var(--am-chart-3)' }, title: `${tr('tokOutput', lang)} ${outputShare}%` })
                      ]
                    })
                  ]
                }, 'flow-cache'),

                jsxs('div', {
                  className: 'am-fcard',
                  children: [
                    jsxs('div', {
                      className: 'am-fcard-h',
                      children: [
                        jsx('span', { children: tr('funnelOutRecent', lang) }),
                        jsx('span', { children: tr('clickForDetail', lang) })
                      ]
                    }),
                    ...(recentDone && recentDone.length > 0
                      ? recentDone.slice(0, 2).map(item => {
                          const cleanTitle = sanitizeDisplayTitle(item.title)
                          const wsLbl = formatWorkspaceLabel(item.workspace, lang)
                          return jsxs('div', {
                            className: 'am-fdeliv',
                            role: 'button',
                            tabIndex: 0,
                            onClick: () => item.sessionId && onOpenDetail && onOpenDetail(item.sessionId, item.agent),
                            onKeyDown: onKeyActivate(() => item.sessionId && onOpenDetail && onOpenDetail(item.sessionId, item.agent)),
                            title: `${cleanTitle}\n${wsLbl} · ${item.canonicalModel || item.model}`,
                            children: [
                              jsxs('div', {
                                className: 'am-frow-top',
                                children: [
                                  jsx('span', { className: 'am-fname am-orange', children: `${wsLbl} · ${item.canonicalModel || item.model}` }),
                                  item.sessionId
                                    ? jsx('button', {
                                        className: 'am-fdeliv-go',
                                        onClick: e => { e.stopPropagation(); onOpenSession && onOpenSession(item.sessionId, item.agent) },
                                        title: tr('openOriginalChat', lang),
                                        children: '↗'
                                      })
                                    : null
                                ]
                              }),
                              jsx('div', { className: 'am-fdeliv-t', children: cleanTitle }),
                              jsx('div', { className: 'am-mono', style: { fontSize: 9 }, children: `${formatMoney(item.costUsd, currency, fx)} · ${formatCount(item.tokens, { unit: 'tok' })}` })
                            ]
                          }, item.id)
                        })
                      : [jsx('div', { className: 'am-mono', style: { padding: '3px 0' }, children: tr('noDeliverables', lang) }, 'flow-recent-empty')])
                  ]
                }, 'flow-recent')
              ])
        ]
      }),

      jsx('div', {
        className: 'am-fbottom-hint',
        children: tr('funnelDragHint', lang, {
          sess: formatCount(sessionsCount),
          calls: formatCount(apiCallsCount),
          tools: formatCount(toolCallsCount),
        })
      })
    ]
  })
}

// === module: ui-src/06a-shared-ui.js ===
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

// === module: ui-src/06b-hud-view.js ===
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

// === module: ui-src/06c-cost-view.js ===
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

// === module: ui-src/06c1-cost-tabs.js ===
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

// === module: ui-src/06c2-waste.js ===
// ---------------------------------------------------------------------------
// Cost Efficiency Diagnostics: Hero Card 4, Expandable Waste Strip, Evidence Badge
// ---------------------------------------------------------------------------
const EVIDENCE_LABEL_KEYS = {
  full: 'evFull',
  partial: 'evPartial',
  none: 'evNone',
}

function EvidenceBadge({ evidence, coverage, lang }) {
  const ev = evidence === 'full' || evidence === 'partial' ? evidence : 'none'
  const label = tr(EVIDENCE_LABEL_KEYS[ev], lang)
  const tip = coverage
    ? tr('evTip', lang, {
        attr: coverage.attributedRuns ?? 0,
        total: coverage.totalRuns ?? 0,
        excl: coverage.excludedProfileRuns ?? 0,
        unres: coverage.unresolvedRuns ?? 0,
      })
    : label
  return jsx('span', {
    className: `am-ev-badge ev-${ev}`,
    title: tip,
    children: label,
  })
}

function CrossProfileBanner({ mode = 'isolation', excludedProfiles, externalLabels, lang, onOpenSettings }) {
  if (mode === 'external') {
    const extList = Array.isArray(externalLabels) && externalLabels.length > 0
      ? externalLabels.join(', ')
      : (Array.isArray(excludedProfiles) && excludedProfiles.length > 0 ? excludedProfiles.join(', ') : 'external')
    return jsx('div', {
      className: 'am-bar am-info-banner',
      children: jsx('span', {
        className: 'am-mono',
        style: { flex: 1, color: 'var(--am-text-2)' },
        children: tr('externalHistoryNotice', lang, { profiles: extList }),
      }),
    })
  }
  const list = Array.isArray(excludedProfiles) && excludedProfiles.length > 0
    ? excludedProfiles.join(', ')
    : 'other'
  return jsxs('div', {
    className: 'am-bar am-warn-banner',
    children: [
      jsx('span', {
        className: 'am-mono am-amber',
        style: { flex: 1 },
        children: tr('crossProfileWarn', lang, { profiles: list }),
      }),
      typeof onOpenSettings === 'function' ? jsx('button', {
        type: 'button',
        className: 'am-btn',
        onClick: onOpenSettings,
        children: tr('openSurfacesBtn', lang),
      }) : null
    ]
  })
}

function OptimizationHintsCard({
  diagnostics,
  diagnosticsState,
  currency,
  fx,
  lang,
  wasteExpanded,
  onToggleExpand,
}) {
  const hasData = Boolean(diagnostics)
  const dedupCost = Number(diagnostics?.dedupHintCostUsd || 0)
  const sharePct = diagnostics?.dedupHintSharePct
  const totalCost = Number(diagnostics?.totalCostUsd || 0)
  const hasShare = sharePct !== null && sharePct !== undefined && totalCost > 0
  const isPartial = Boolean(diagnostics?.crossProfileIncomplete || diagnostics?.externalIncomplete)

  return jsxs('button', {
    type: 'button',
    className: `am-panel am-hint-card${wasteExpanded ? ' is-open' : ''}`,
    'aria-expanded': Boolean(wasteExpanded),
    onClick: onToggleExpand,
    children: [
      jsxs('div', {
        className: 'am-phead',
        children: [
          jsx('div', { className: 'am-ptitle', children: tr('costHintsTitle', lang) }),
          jsxs('div', {
            style: { display: 'inline-flex', alignItems: 'center', gap: 4 },
            children: [
              isPartial ? jsx(EvidenceBadge, { evidence: 'partial', lang }) : null,
              jsx('span', {
                className: 'am-mono',
                children: hasShare
                  ? tr('hintsShareSuffix', lang, { pct: sharePct })
                  : (diagnosticsState?.status === 'loading' && !hasData ? tr('loading', lang) : '0%')
              })
            ]
          })
        ]
      }),
      jsx('div', {
        className: `am-cost-hero ${dedupCost > 0 ? 'am-amber' : ''}`,
        children: hasData ? formatMoney(dedupCost, currency, fx) : '—',
      }),
      jsxs('div', {
        style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
        children: [
          jsx('span', {
            className: 'am-mono',
            children: totalCost > 0
              ? tr(wasteExpanded ? 'hintsCollapseAction' : 'hintsExpandAction', lang)
              : tr('hintsNoSpend', lang)
          })
        ]
      })
    ]
  })
}

// Explicit literal i18n keys for the 4 diagnostic categories (satisfies static dead-key gate)
const WASTE_CATEGORY_META = [
  {
    id: 'rework',
    titleKey: 'wasteReworkTitle',
    tipKey: 'wasteReworkTip',
    accentCls: 'am-amber',
  },
  {
    id: 'anomaly',
    titleKey: 'wasteAnomalyTitle',
    tipKey: 'wasteAnomalyTip',
    accentCls: 'am-red',
  },
  {
    id: 'longSession',
    titleKey: 'wasteLongTitle',
    tipKey: 'wasteLongTip',
    accentCls: 'am-orange',
  },
  {
    id: 'lowCache',
    titleKey: 'wasteLowCacheTitle',
    tipKey: 'wasteLowCacheTip',
    accentCls: 'am-orange',
  },
]

function WasteStrip({
  diagnostics,
  diagnosticsState,
  currency,
  fx,
  lang,
  excludeCron,
  setExcludeCron,
  onRetry,
  jumpToWorkflow,
  jumpToSessionHint,
  openSessionModal,
}) {
  if (diagnosticsState?.status === 'loading' && !diagnostics) {
    return jsx('div', { className: 'am-waste-strip', children: jsx(PanelState, { status: 'loading', compact: true, lang }) })
  }
  if (diagnosticsState?.status === 'error' && !diagnostics) {
    return jsx('div', { className: 'am-waste-strip', children: jsx(PanelState, { status: 'error', compact: true, error: diagnosticsState.error, onRetry, lang }) })
  }
  if (!diagnostics) return null

  const cats = diagnostics.categories || {}
  const cronExcludedCount = diagnostics.cronExcluded?.sessions
    ?? Math.max(Number(cats.lowCache?.cronExcludedSessions || 0), Number(cats.longSession?.cronExcludedSessions || 0))
  const cronExcludedUsd = diagnostics.cronExcluded?.costUsd
    ?? Math.max(Number(cats.lowCache?.cronExcludedCostUsd || 0), Number(cats.longSession?.cronExcludedCostUsd || 0))

  return jsxs('div', {
    className: 'am-waste-strip',
    children: [
      jsxs('div', {
        className: 'am-waste-head',
        children: [
          jsx('span', { className: 'am-mono', children: tr('hintsDedupNote', lang) }),
          jsxs('div', {
            style: { display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
            children: [
              excludeCron && cronExcludedCount > 0 ? jsx('span', {
                className: 'am-mono',
                children: tr('cronExcludedTip', lang, { n: cronExcludedCount, cost: formatMoney(cronExcludedUsd, currency, fx) })
              }) : null,
              jsxs('label', {
                style: { display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--am-text-2)', cursor: 'pointer' },
                children: [
                  jsx('input', {
                    type: 'checkbox',
                    checked: Boolean(excludeCron),
                    onChange: e => {
                      if (typeof setExcludeCron === 'function') setExcludeCron(Boolean(e.target.checked))
                    }
                  }),
                  jsx('span', { children: tr('excludeCronLabel', lang) })
                ]
              })
            ]
          })
        ]
      }),
      jsx('div', {
        className: 'am-waste-grid',
        children: WASTE_CATEGORY_META.map(meta => {
          const item = cats[meta.id] || {}
          const costUsd = Number(item.costUsd || 0)
          const share = item.sharePct !== null && item.sharePct !== undefined ? `${item.sharePct}%` : '—'
          const worst = item.worstTarget || null

          let metaLine = ''
          if (meta.id === 'rework') {
            metaLine = tr('wasteReworkMeta', lang, { tasks: item.affectedTasks || 0, rej: item.totalRejections || 0 })
          } else if (meta.id === 'anomaly') {
            metaLine = tr('wasteAnomalyMeta', lang, { fail: item.failureRuns || 0, blk: item.blockedRuns || 0 })
          } else if (meta.id === 'longSession') {
            metaLine = tr('wasteLongMeta', lang, {
              sess: item.affectedSessions || 0,
              tok: item.avgInputPerCall != null ? formatCount(item.avgInputPerCall) : '—',
            })
          } else {
            const topCh = (item.byChannel || [])[0]
            metaLine = tr('wasteLowCacheMeta', lang, {
              sess: item.affectedSessions || 0,
              ch: topCh ? `${topCh.channel} ${formatMoney(topCh.costUsd, currency, fx)}` : '—',
            })
          }

          const isWorkflowCat = meta.id === 'rework' || meta.id === 'anomaly'
          const handleCardClick = () => {
            if (isWorkflowCat) {
              if (worst && typeof jumpToWorkflow === 'function') {
                jumpToWorkflow({ sourceKey: worst.sourceKey || '', board: worst.board || '', taskId: worst.taskId })
              }
            } else if (typeof jumpToSessionHint === 'function') {
              jumpToSessionHint(meta.id)
            }
          }

          const canClick = isWorkflowCat ? Boolean(worst) : true
          const worstLabel = worst ? sanitizeDisplayTitle(worst.title || worst.taskId || worst.sessionId) : ''

          return jsxs('div', {
            className: `am-waste-seg${canClick ? ' is-clickable' : ''}`,
            role: canClick ? 'button' : undefined,
            tabIndex: canClick ? 0 : undefined,
            title: tr(meta.tipKey, lang),
            onClick: canClick ? handleCardClick : undefined,
            onKeyDown: canClick ? onKeyActivate(handleCardClick) : undefined,
            children: [
              jsxs('div', {
                className: 'am-waste-seg-top',
                children: [
                  jsx('strong', { style: { fontSize: 11 }, children: tr(meta.titleKey, lang) }),
                  jsx(EvidenceBadge, { evidence: item.evidence, lang })
                ]
              }),
              jsxs('div', {
                style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 6 },
                children: [
                  jsx('span', { className: `am-waste-val ${costUsd > 0 ? meta.accentCls : ''}`, children: formatMoney(costUsd, currency, fx) }),
                  jsx('span', { className: 'am-mono', children: share })
                ]
              }),
              jsx('div', { className: 'am-waste-meta', children: metaLine }),
              jsxs('div', {
                className: 'am-waste-foot',
                children: [
                  worst
                    ? jsx('span', {
                        className: 'am-ellipsis',
                        style: { minWidth: 0, flex: 1 },
                        title: worstLabel,
                        children: tr('wasteWorstPrefix', lang, { name: worstLabel })
                      })
                    : jsx('span', { className: 'am-mono', children: '—' }),
                  isWorkflowCat
                    ? (worst ? jsx('span', { style: { color: 'var(--am-accent)', flexShrink: 0 }, children: tr('wasteInspectWorkflowBtn', lang) }) : null)
                    : jsxs('div', {
                        style: { display: 'inline-flex', gap: 4, flexShrink: 0 },
                        children: [
                          worst && typeof openSessionModal === 'function' ? jsx('button', {
                            type: 'button',
                            className: 'am-btn',
                            style: { height: 20, padding: '0 5px', fontSize: 9.5 },
                            onClick: e => {
                              e.stopPropagation()
                              openSessionModal(worst.sessionId, worst.profile)
                            },
                            children: tr('detailBtn', lang)
                          }) : null,
                          jsx('span', { style: { color: 'var(--am-accent)' }, children: tr('wasteFilterSessionsBtn', lang) })
                        ]
                      })
                ]
              })
            ]
          }, meta.id)
        })
      })
    ]
  })
}

// === module: ui-src/06c3-workflow.js ===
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

// === module: ui-src/06c4-workflow-swimlane.js ===
// ---------------------------------------------------------------------------
// Workflow Detail: Full-Width Profile Swimlane Timeline & Progressive Drawer
// Pure-function grid layout engine (zero DOM measurement) + native SVG arrows
// ---------------------------------------------------------------------------
const SWIMLANE_ROLE_ORDER = ['pm', 'ops', 'designer', 'coder', 'reviewer', 'default']
const SWIMLANE_GAP_THRESHOLD_MS = 3600 * 1000 // >1h idle gap inserts a visual divider
const SWIMLANE_PARALLEL_WINDOW_MS = 10 * 60 * 1000 // 10m start-time proximity for cross-lane parallel packing
const SWIMLANE_TIME_GUTTER = 74
const SWIMLANE_LANE_GAP = 14
const SWIMLANE_ROW_H = 78
const SWIMLANE_ROW_GAP = 16
const SWIMLANE_GAP_BAND_H = 26
const SWIMLANE_PAD_TOP = 12
const SWIMLANE_PAD_BOTTOM = 16
let _swimlaneSvgSeq = 0

function normalizeSwimlaneRole(raw) {
  const s = String(raw || '').trim().toLowerCase()
  if (!s) return 'other'
  return s.startsWith('hermes:') ? (s.slice(7).trim() || 'other') : s
}

function compareSwimlaneRoles(a, b) {
  if (a === b) return 0
  if (a === 'other') return 1
  if (b === 'other') return -1
  const ia = SWIMLANE_ROLE_ORDER.indexOf(a)
  const ib = SWIMLANE_ROLE_ORDER.indexOf(b)
  if (ia >= 0 && ib >= 0) return ia - ib
  if (ia >= 0) return -1
  if (ib >= 0) return 1
  return a.localeCompare(b)
}

function classifySwimlaneRunTone(run) {
  if (run.attributionStatus === 'profile_excluded') return 'excluded'
  if (run.isRejection) return 'rejected'
  if (run.resultAxis === 'failure') return 'failure'
  if (run.resultAxis === 'blocked') return 'blocked'
  if (run.workStage === 'rework') return 'rework'
  return 'normal'
}

function isSwimlaneIssueRun(run) {
  return Boolean(
    run.isRejection ||
    run.workStage === 'rework' ||
    run.resultAxis === 'failure' ||
    run.resultAxis === 'blocked' ||
    run.attributionStatus === 'profile_excluded'
  )
}

/**
 * Pure deterministic layout engine for Profile Swimlane Timeline (Proposal D).
 * Zero DOM measurement: emits exact SVG & CSS pixel coordinates so cards and
 * bezier handoff/rejection/DAG arrows align sub-pixel accurately on all widths.
 */
function buildWorkflowSwimlaneLayout(detail, opts) {
  const filterMode = opts?.filterMode === 'issues' ? 'issues' : 'all'
  const expandedStacks = (opts?.expandedStacks && typeof opts.expandedStacks.has === 'function')
    ? opts.expandedStacks
    : new Set()
  const selectedTaskId = String(opts?.selectedTaskId || '')

  const rawTasks = Array.isArray(detail?.tasks) ? detail.tasks : []
  const rawEdges = Array.isArray(detail?.edges) ? detail.edges : []

  const uniqueTasks = []
  const taskById = new Map()
  for (const t of rawTasks) {
    if (!t || t.sharedRef || !t.taskId || taskById.has(t.taskId)) continue
    taskById.set(t.taskId, t)
    uniqueTasks.push(t)
  }

  // Deduplicated DAG adjacency (supports both decomposition and dependency edges)
  const parentsByTask = new Map()
  const childrenByTask = new Map()
  const seenEdgeKeys = new Set()
  for (const e of rawEdges) {
    const fromId = String(e?.from || '')
    const toId = String(e?.to || '')
    if (!fromId || !toId || fromId === toId) continue
    if (!taskById.has(fromId) || !taskById.has(toId)) continue
    const relType = e?.type === 'decomposition' ? 'decomposition' : 'dependency'
    const ek = `${relType}|${fromId}|${toId}`
    if (seenEdgeKeys.has(ek)) continue
    seenEdgeKeys.add(ek)
    if (!childrenByTask.has(fromId)) childrenByTask.set(fromId, [])
    childrenByTask.get(fromId).push({ taskId: toId, type: relType })
    if (!parentsByTask.has(toId)) parentsByTask.set(toId, [])
    parentsByTask.get(toId).push({ taskId: fromId, type: relType })
  }

  const zeroRunTasks = []
  const flatRuns = []
  for (const t of uniqueTasks) {
    const runs = Array.isArray(t.runs) ? t.runs : []
    if (runs.length === 0) {
      zeroRunTasks.push(t)
      continue
    }
    for (let i = 0; i < runs.length; i++) {
      const r = runs[i]
      const lane = normalizeSwimlaneRole(r.profile || r.resolvedProfile || t.assignee)
      const startTs = Number(r.startedAt || 0)
      const endTs = Number(r.endedAt || startTs || 0)
      const sortTs = startTs || endTs || Number(t.createdAt || 0)
      flatRuns.push({
        ...r,
        _taskId: t.taskId,
        _taskTitle: t.title || t.taskId,
        _taskStatus: t.status || '',
        _lane: lane,
        _tone: classifySwimlaneRunTone(r),
        _startTs: startTs,
        _endTs: endTs,
        _sortTs: sortTs,
        _taskRunIdx: i,
      })
    }
  }
  zeroRunTasks.sort((a, b) => (Number(a.createdAt || 0) - Number(b.createdAt || 0)) || String(a.taskId).localeCompare(String(b.taskId)))

  // Sort globally by chronological start time, deterministic tie-breakers
  flatRuns.sort((a, b) =>
    (a._sortTs - b._sortTs) ||
    (Number(a.runId || 0) - Number(b.runId || 0)) ||
    String(a._taskId).localeCompare(String(b._taskId))
  )

  // Issue filter: keep issue runs AND their immediate same-task predecessor so rejection/rework handoff arrows remain connected
  let visibleRuns = flatRuns
  if (filterMode === 'issues') {
    const keepKeys = new Set()
    const runsByTask = new Map()
    for (const r of flatRuns) {
      if (!runsByTask.has(r._taskId)) runsByTask.set(r._taskId, [])
      runsByTask.get(r._taskId).push(r)
    }
    for (const [, list] of runsByTask.entries()) {
      for (let i = 0; i < list.length; i++) {
        if (isSwimlaneIssueRun(list[i])) {
          keepKeys.add(`${list[i]._taskId}:${list[i].runId}:${list[i]._taskRunIdx}`)
          if (i > 0) {
            keepKeys.add(`${list[i - 1]._taskId}:${list[i - 1].runId}:${list[i - 1]._taskRunIdx}`)
          }
        }
      }
    }
    visibleRuns = flatRuns.filter(r => keepKeys.has(`${r._taskId}:${r.runId}:${r._taskRunIdx}`))
  }

  // Active lanes only (sorted in canonical workflow order)
  const laneSet = new Set()
  for (const r of visibleRuns) laneSet.add(r._lane)
  const lanes = Array.from(laneSet).sort(compareSwimlaneRoles)
  const laneIndexById = new Map(lanes.map((id, idx) => [id, idx]))

  // Auto-stack consecutive runs sharing identical (taskId, lane, tone) without crossing a >1h idle gap
  const rawUnits = []
  let idx = 0
  while (idx < visibleRuns.length) {
    const first = visibleRuns[idx]
    let end = idx + 1
    while (
      end < visibleRuns.length &&
      visibleRuns[end]._taskId === first._taskId &&
      visibleRuns[end]._lane === first._lane &&
      visibleRuns[end]._tone === first._tone &&
      !first.isRejection &&
      !visibleRuns[end].isRejection
    ) {
      const prevEndTs = visibleRuns[end - 1]._endTs || visibleRuns[end - 1]._sortTs
      const curStartTs = visibleRuns[end]._startTs || visibleRuns[end]._sortTs
      if (prevEndTs > 0 && curStartTs > prevEndTs && (curStartTs - prevEndTs) >= SWIMLANE_GAP_THRESHOLD_MS) {
        break
      }
      end++
    }
    const group = visibleRuns.slice(idx, end)
    const stackKey = `${first._taskId}:${first._lane}:${first.runId}:${first._taskRunIdx}`
    if (group.length > 1 && !expandedStacks.has(stackKey)) {
      let sumCost = 0
      let hasCost = false
      let sumDur = 0
      let sumTok = 0
      let sumCalls = 0
      let anyOutside = false
      for (const g of group) {
        if (g.attributionStatus !== 'profile_excluded' && g.costUsd !== null && g.costUsd !== undefined) {
          sumCost += Number(g.costUsd)
          hasCost = true
        }
        sumDur += Number(g.durationMs || 0)
        sumTok += Number(g.tokens || 0)
        sumCalls += Number(g.apiCalls || 0)
        if (!g.inFilterWindow) anyOutside = true
      }
      rawUnits.push({
        id: `stack:${stackKey}`,
        kind: 'stack',
        stackKey,
        taskId: first._taskId,
        taskTitle: first._taskTitle,
        lane: first._lane,
        tone: first._tone,
        runCount: group.length,
        runs: group,
        firstRun: first,
        lastRun: group[group.length - 1],
        startTs: first._startTs,
        endTs: group[group.length - 1]._endTs || first._endTs,
        sortTs: first._sortTs,
        costUsd: first._tone === 'excluded' ? null : (hasCost ? sumCost : null),
        durationMs: sumDur,
        tokens: sumTok,
        apiCalls: sumCalls,
        isRejection: false,
        workStage: first.workStage,
        outcome: group[group.length - 1].outcome || first.outcome || first.status || '',
        inFilterWindow: !anyOutside,
        expandedFromStackKey: '',
      })
    } else {
      const fromKey = group.length > 1 ? stackKey : ''
      for (const g of group) {
        const safeCost = (g.attributionStatus === 'profile_excluded' || g.costUsd === null || g.costUsd === undefined)
          ? null
          : Number(g.costUsd)
        rawUnits.push({
          id: `run:${g._taskId}:${g.runId}:${g._taskRunIdx}`,
          kind: 'run',
          stackKey: fromKey,
          taskId: g._taskId,
          taskTitle: g._taskTitle,
          lane: g._lane,
          tone: g._tone,
          runCount: 1,
          runs: [g],
          firstRun: g,
          lastRun: g,
          startTs: g._startTs,
          endTs: g._endTs,
          sortTs: g._sortTs,
          costUsd: safeCost,
          durationMs: Number(g.durationMs || 0),
          tokens: Number(g.tokens || 0),
          apiCalls: Number(g.apiCalls || 0),
          isRejection: Boolean(g.isRejection),
          workStage: g.workStage,
          outcome: g.outcome || g.status || '',
          inFilterWindow: Boolean(g.inFilterWindow),
          expandedFromStackKey: fromKey,
        })
      }
    }
    idx = end
  }

  // Assign vertical rows with >1h idle gap markers & safe cross-lane parallel packing
  const rows = [] // each row: { rowIndex, ts, nodes: [], occupiedLanes: Set, taskIds: Set, maxEndTs }
  const gaps = [] // { beforeRowIndex, gapMs, fromTs, toTs, y }
  let prevMaxEndTs = 0

  for (const unit of rawUnits) {
    const uStart = unit.startTs || unit.sortTs
    const uEnd = unit.endTs || uStart
    const laneIdx = laneIndexById.get(unit.lane) ?? 0

    let placedInExisting = false
    const lastRow = rows.length > 0 ? rows[rows.length - 1] : null

    const gapFromPrev = (uStart > 0 && prevMaxEndTs > 0 && uStart > prevMaxEndTs)
      ? (uStart - prevMaxEndTs)
      : 0

    if (
      lastRow &&
      gapFromPrev < SWIMLANE_GAP_THRESHOLD_MS &&
      !lastRow.occupiedLanes.has(laneIdx) &&
      !lastRow.taskIds.has(unit.taskId) &&
      uStart > 0 &&
      lastRow.ts > 0 &&
      uStart < lastRow.maxEndTs &&
      (uStart - lastRow.ts) <= SWIMLANE_PARALLEL_WINDOW_MS
    ) {
      lastRow.occupiedLanes.add(laneIdx)
      lastRow.taskIds.add(unit.taskId)
      lastRow.nodes.push({ ...unit, laneIdx, rowIndex: lastRow.rowIndex })
      if (uEnd > lastRow.maxEndTs) lastRow.maxEndTs = uEnd
      placedInExisting = true
    }

    if (!placedInExisting) {
      if (lastRow && gapFromPrev >= SWIMLANE_GAP_THRESHOLD_MS) {
        gaps.push({
          beforeRowIndex: rows.length,
          gapMs: gapFromPrev,
          fromTs: prevMaxEndTs,
          toTs: uStart,
          y: 0,
        })
      }
      const nextRowIndex = rows.length
      rows.push({
        rowIndex: nextRowIndex,
        ts: uStart,
        maxEndTs: uEnd,
        occupiedLanes: new Set([laneIdx]),
        taskIds: new Set([unit.taskId]),
        nodes: [{ ...unit, laneIdx, rowIndex: nextRowIndex }],
      })
    }

    if (uEnd > prevMaxEndTs) prevMaxEndTs = uEnd
  }

  // Deterministic pixel coordinate calculation (zero DOM measurement)
  const laneCount = Math.max(1, lanes.length)
  const laneW = Math.max(176, Math.min(248, Math.floor((880 - SWIMLANE_TIME_GUTTER - (laneCount - 1) * SWIMLANE_LANE_GAP) / laneCount)))
  const canvasW = SWIMLANE_TIME_GUTTER + laneCount * laneW + (laneCount - 1) * SWIMLANE_LANE_GAP

  const gapByBeforeRow = new Map(gaps.map(g => [g.beforeRowIndex, g]))
  const rowY = []
  let cursorY = SWIMLANE_PAD_TOP
  for (let r = 0; r < rows.length; r++) {
    const gap = gapByBeforeRow.get(r)
    if (gap) {
      gap.y = cursorY
      cursorY += SWIMLANE_GAP_BAND_H + 8
    }
    rowY.push(cursorY)
    cursorY += SWIMLANE_ROW_H + SWIMLANE_ROW_GAP
  }
  const canvasH = rows.length > 0 ? (cursorY - SWIMLANE_ROW_GAP + SWIMLANE_PAD_BOTTOM) : 120

  const nodes = []
  const nodesByTask = new Map()
  for (let r = 0; r < rows.length; r++) {
    rows[r].y = rowY[r]
    for (const n of rows[r].nodes) {
      const x = SWIMLANE_TIME_GUTTER + n.laneIdx * (laneW + SWIMLANE_LANE_GAP)
      const y = rowY[r]
      const placed = {
        ...n,
        x,
        y,
        w: laneW,
        h: SWIMLANE_ROW_H,
        cx: x + laneW / 2,
        cy: y + SWIMLANE_ROW_H / 2,
      }
      nodes.push(placed)
      if (!nodesByTask.has(placed.taskId)) nodesByTask.set(placed.taskId, [])
      nodesByTask.get(placed.taskId).push(placed)
    }
  }

  // Layer 1: Default same-task handoff & rejection loop edges (clean, bounded, no spaghetti)
  const handoffEdges = []
  for (const [tid, list] of nodesByTask.entries()) {
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1]
      const cur = list[i]
      const isRejEdge = Boolean(prev.isRejection || (cur.workStage === 'rework' && prev.workStage !== 'rework'))
      handoffEdges.push({
        id: `ho:${tid}:${i}`,
        taskId: tid,
        kind: isRejEdge ? 'rejection' : 'handoff',
        fromNode: prev,
        toNode: cur,
      })
    }
  }

  // Layer 2: Progressive DAG disclosure edges ONLY for selectedTaskId (direct upstream + downstream)
  const dagEdges = []
  const relatedTaskIds = new Set()
  if (selectedTaskId && taskById.has(selectedTaskId)) {
    relatedTaskIds.add(selectedTaskId)
    const selNodes = nodesByTask.get(selectedTaskId) || []
    const selFirst = selNodes[0] || null
    const selLast = selNodes[selNodes.length - 1] || null

    for (const p of (parentsByTask.get(selectedTaskId) || [])) {
      relatedTaskIds.add(p.taskId)
      const pNodes = nodesByTask.get(p.taskId) || []
      const pLast = pNodes[pNodes.length - 1] || null
      if (pLast && selFirst) {
        dagEdges.push({
          id: `dag:in:${p.taskId}:${selectedTaskId}:${p.type}`,
          direction: 'upstream',
          relType: p.type,
          fromTaskId: p.taskId,
          toTaskId: selectedTaskId,
          fromNode: pLast,
          toNode: selFirst,
        })
      }
    }
    for (const c of (childrenByTask.get(selectedTaskId) || [])) {
      relatedTaskIds.add(c.taskId)
      const cNodes = nodesByTask.get(c.taskId) || []
      const cFirst = cNodes[0] || null
      if (selLast && cFirst) {
        dagEdges.push({
          id: `dag:out:${selectedTaskId}:${c.taskId}:${c.type}`,
          direction: 'downstream',
          relType: c.type,
          fromTaskId: selectedTaskId,
          toTaskId: c.taskId,
          fromNode: selLast,
          toNode: cFirst,
        })
      }
    }
  }

  // Per-lane summary stats for lane headers
  const laneStats = lanes.map((laneId, laneIdx) => {
    let runCount = 0
    let costUsd = 0
    let hasCost = false
    for (const r of visibleRuns) {
      if (r._lane !== laneId) continue
      runCount++
      if (r.attributionStatus !== 'profile_excluded' && r.costUsd !== null && r.costUsd !== undefined) {
        costUsd += Number(r.costUsd)
        hasCost = true
      }
    }
    return {
      id: laneId,
      index: laneIdx,
      x: SWIMLANE_TIME_GUTTER + laneIdx * (laneW + SWIMLANE_LANE_GAP),
      w: laneW,
      runCount,
      costUsd: hasCost ? costUsd : null,
    }
  })

  return {
    lanes: laneStats,
    rows,
    gaps,
    nodes,
    handoffEdges,
    dagEdges,
    zeroRunTasks,
    taskById,
    parentsByTask,
    childrenByTask,
    relatedTaskIds,
    totalRunsCount: flatRuns.length,
    visibleRunsCount: visibleRuns.length,
    canvasW,
    canvasH,
    laneW,
  }
}

function buildSwimlaneEdgePath(fromNode, toNode) {
  // Case 1: Same-row cross-lane edge (parallel packed nodes) -> clean horizontal side-to-side connector
  if (Math.abs(fromNode.y - toNode.y) < 2 && Math.abs(fromNode.cx - toNode.cx) >= 2) {
    if (toNode.x > fromNode.x) {
      return `M ${fromNode.x + fromNode.w} ${fromNode.cy} L ${toNode.x} ${toNode.cy}`
    }
    return `M ${fromNode.x} ${fromNode.cy} L ${toNode.x + toNode.w} ${toNode.cy}`
  }

  // Case 2: Upward / reverse-order DAG edge (fromNode sits below toNode) -> exit top/side, enter bottom/side cleanly
  if (fromNode.y > toNode.y) {
    if (Math.abs(fromNode.cx - toNode.cx) < 2) {
      // Same-lane upward loop: bow cleanly outside the right border and point left INTO target right edge
      const xStart = fromNode.x + fromNode.w
      const xEnd = toNode.x + toNode.w
      const bowX = Math.max(xStart, xEnd) + 18
      return `M ${xStart} ${fromNode.cy} C ${bowX} ${fromNode.cy}, ${bowX} ${toNode.cy}, ${xEnd} ${toNode.cy}`
    }
    const x1 = fromNode.cx
    const y1 = fromNode.y
    const x2 = toNode.cx
    const y2 = toNode.y + toNode.h
    const dy = Math.max(24, Math.abs(y1 - y2) * 0.48)
    return `M ${x1} ${y1} C ${x1} ${y1 - dy}, ${x2} ${y2 + dy}, ${x2} ${y2}`
  }

  // Case 3: Standard downward flow (fromNode sits above toNode) -> exit bottom, enter top cleanly
  const x1 = fromNode.cx
  const y1 = fromNode.y + fromNode.h
  const x2 = toNode.cx
  const y2 = toNode.y
  if (Math.abs(x1 - x2) < 2) {
    return `M ${x1} ${y1} L ${x2} ${y2}`
  }
  const dy = Math.max(24, Math.abs(y2 - y1) * 0.48)
  return `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`
}

function WorkflowSwimlaneView({
  detail,
  currency,
  lang,
  fx,
  selectedTaskId,
  onSelectTask,
  onSwitchToTree,
  expandedReasons,
  toggleReason,
  openSessionSafe,
  openSessionModal,
}) {
  const [filterMode, setFilterMode] = useState('all') // 'all' | 'issues'
  const [expandedStacks, setExpandedStacks] = useState(() => new Set())
  const [zeroRunsOpen, setZeroRunsOpen] = useState(false)
  const prevWfKeyRef = useRef(detail?.workflowKey || '')
  const markerPrefix = useMemo(() => `am-sl-${++_swimlaneSvgSeq}`, [])

  useEffect(() => {
    const nextKey = detail?.workflowKey || ''
    if (nextKey !== prevWfKeyRef.current) {
      prevWfKeyRef.current = nextKey
      setFilterMode('all')
      setExpandedStacks(new Set())
      setZeroRunsOpen(false)
    }
  }, [detail?.workflowKey])

  const layout = useMemo(
    () => buildWorkflowSwimlaneLayout(detail, { filterMode, expandedStacks, selectedTaskId }),
    [detail, filterMode, expandedStacks, selectedTaskId]
  )

  const toggleStack = useCallback((stackKey) => {
    if (!stackKey) return
    setExpandedStacks(prev => {
      const next = new Set(prev)
      if (next.has(stackKey)) next.delete(stackKey)
      else next.add(stackKey)
      return next
    })
  }, [])

  const selectedTask = (selectedTaskId && layout.taskById.get(selectedTaskId)) || null
  const upstreamList = selectedTask ? (layout.parentsByTask.get(selectedTask.taskId) || []) : []
  const downstreamList = selectedTask ? (layout.childrenByTask.get(selectedTask.taskId) || []) : []
  const relatedEntries = [
    ...upstreamList.map(r => ({ ...r, direction: 'upstream', task: layout.taskById.get(r.taskId) })),
    ...downstreamList.map(r => ({ ...r, direction: 'downstream', task: layout.taskById.get(r.taskId) })),
  ].filter(r => r.task)

  const selectedRuns = selectedTask
    ? (selectedTask.runs || []).map(r => ({ ...r, _taskId: selectedTask.taskId, _taskTitle: selectedTask.title }))
    : []

  const hasSelection = Boolean(selectedTask)

  return jsxs('div', {
    className: 'am-sl-root',
    children: [
      // Filter & Legend Sub-toolbar
      jsxs('div', {
        className: 'am-sl-bar',
        children: [
          jsxs('div', {
            style: { display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
            children: [
              jsx('button', {
                type: 'button',
                className: `am-btn ${filterMode === 'all' ? 'active' : ''}`,
                onClick: () => setFilterMode('all'),
                children: `${tr('wfFilterAllRuns', lang)} (${layout.totalRunsCount})`,
              }),
              jsx('button', {
                type: 'button',
                className: `am-btn ${filterMode === 'issues' ? 'active' : ''}`,
                onClick: () => setFilterMode('issues'),
                children: tr('wfFilterIssuesOnly', lang),
              }),
              hasSelection ? jsx('button', {
                type: 'button',
                className: 'am-btn',
                onClick: () => { if (typeof onSelectTask === 'function') onSelectTask('') },
                children: tr('wfSwimlaneClearSel', lang),
              }) : null,
            ],
          }),
          jsxs('div', {
            className: 'am-sl-legend',
            children: [
              jsxs('span', { className: 'am-sl-leg-item', children: [jsx('span', { className: 'am-sl-leg-line is-handoff' }), tr('wfLegendHandoff', lang)] }),
              jsxs('span', { className: 'am-sl-leg-item', children: [jsx('span', { className: 'am-sl-leg-line is-rejection' }), tr('wfLegendRejection', lang)] }),
              jsxs('span', { className: 'am-sl-leg-item', children: [jsx('span', { className: 'am-sl-leg-line is-dag' }), tr('wfLegendDag', lang)] }),
            ],
          }),
        ],
      }),

      // Main Split: Full-Width Swimlane Canvas + Fixed Inspection Drawer
      jsxs('div', {
        className: 'am-sl-main',
        children: [
          // Left / Primary: Swimlane Canvas
          jsxs('div', {
            className: 'am-sl-canvas-pane',
            children: [
              layout.nodes.length === 0
                ? jsx(PanelState, {
                    status: 'empty',
                    compact: true,
                    emptyText: tr('wfSwimlaneNoVisibleRuns', lang),
                    lang,
                  })
                : jsx('div', {
                    className: 'am-sl-scroll',
                    children: jsxs('div', {
                      style: { width: layout.canvasW, minWidth: '100%' },
                      children: [
                        // Sticky Profile Swimlane Headers
                        jsxs('div', {
                          className: 'am-sl-head',
                          style: { width: layout.canvasW },
                          children: [
                            jsx('div', {
                              className: 'am-sl-time-col-head am-mono',
                              style: { width: SWIMLANE_TIME_GUTTER },
                              children: 'TIME',
                            }),
                            ...layout.lanes.map(lane =>
                              jsxs('div', {
                                className: 'am-sl-lane-head',
                                style: { left: lane.x, width: lane.w },
                                children: [
                                  jsx('strong', {
                                    className: 'am-ellipsis',
                                    children: lane.id === 'other' ? tr('wfLaneOther', lang) : lane.id,
                                  }),
                                  jsx('span', {
                                    className: 'am-mono',
                                    style: { fontSize: 9.5, color: 'var(--am-text-dim)' },
                                    children: `${lane.runCount}r${lane.costUsd != null ? ` · ${formatMoney(lane.costUsd, currency, fx)}` : ''}`,
                                  }),
                                ],
                              }, lane.id)
                            ),
                          ],
                        }),

                        // Canvas Body: Lane Vertical Guides + Time Gutter + Gap Dividers + SVG Overlay + Node Cards
                        jsxs('div', {
                          className: 'am-sl-canvas',
                          style: { width: layout.canvasW, height: layout.canvasH },
                          children: [
                            // Vertical lane background tracks
                            ...layout.lanes.map(lane =>
                              jsx('div', {
                                className: 'am-sl-lane-track',
                                style: { left: lane.x, width: lane.w, height: layout.canvasH },
                              }, `track-${lane.id}`)
                            ),

                            // Row time stamps on left gutter
                            ...layout.rows.map(row =>
                              jsx('div', {
                                className: 'am-sl-row-time am-mono',
                                style: { top: row.y + 8, width: SWIMLANE_TIME_GUTTER - 8 },
                                children: row.ts > 0 ? fmtTime(row.ts, true) : '—',
                              }, `row-ts-${row.rowIndex}`)
                            ),

                            // Idle >1h horizontal gap dividers
                            ...layout.gaps.map(g =>
                              jsxs('div', {
                                className: 'am-sl-gap',
                                style: { top: g.y, width: layout.canvasW },
                                children: [
                                  jsx('span', { className: 'am-sl-gap-line' }),
                                  jsx('span', {
                                    className: 'am-sl-gap-label am-mono',
                                    children: tr('wfSwimlaneGap', lang, { dur: formatDurationMs(g.gapMs) }),
                                  }),
                                  jsx('span', { className: 'am-sl-gap-line' }),
                                ],
                              }, `gap-${g.beforeRowIndex}`)
                            ),

                            // Native SVG Edges Overlay (Layer 1: Handoff/Rejection; Layer 2: Selected DAG)
                            jsxs('svg', {
                              className: 'am-sl-svg',
                              width: layout.canvasW,
                              height: layout.canvasH,
                              viewBox: `0 0 ${layout.canvasW} ${layout.canvasH}`,
                              children: [
                                jsxs('defs', {
                                  children: [
                                    jsx('marker', {
                                      id: `${markerPrefix}-handoff`,
                                      viewBox: '0 0 8 8',
                                      refX: 7,
                                      refY: 4,
                                      markerWidth: 6,
                                      markerHeight: 6,
                                      orient: 'auto',
                                      children: jsx('path', { d: 'M 0 1 L 7 4 L 0 7 z', fill: 'var(--am-accent)' }),
                                    }),
                                    jsx('marker', {
                                      id: `${markerPrefix}-reject`,
                                      viewBox: '0 0 8 8',
                                      refX: 7,
                                      refY: 4,
                                      markerWidth: 6,
                                      markerHeight: 6,
                                      orient: 'auto',
                                      children: jsx('path', { d: 'M 0 1 L 7 4 L 0 7 z', fill: 'var(--am-amber)' }),
                                    }),
                                    jsx('marker', {
                                      id: `${markerPrefix}-dag`,
                                      viewBox: '0 0 8 8',
                                      refX: 7,
                                      refY: 4,
                                      markerWidth: 6,
                                      markerHeight: 6,
                                      orient: 'auto',
                                      children: jsx('path', { d: 'M 0 1 L 7 4 L 0 7 z', fill: 'var(--am-chart-3)' }),
                                    }),
                                  ],
                                }),
                                ...layout.handoffEdges.map(edge => {
                                  const dimmed = hasSelection && !layout.relatedTaskIds.has(edge.taskId)
                                  const isRej = edge.kind === 'rejection'
                                  return jsx('path', {
                                    d: buildSwimlaneEdgePath(edge.fromNode, edge.toNode),
                                    className: `am-sl-edge ${isRej ? 'is-rejection' : 'is-handoff'}${dimmed ? ' is-dimmed' : ''}`,
                                    markerEnd: isRej ? `url(#${markerPrefix}-reject)` : `url(#${markerPrefix}-handoff)`,
                                  }, edge.id)
                                }),
                                ...layout.dagEdges.map(edge =>
                                  jsx('path', {
                                    d: buildSwimlaneEdgePath(edge.fromNode, edge.toNode),
                                    className: 'am-sl-edge is-dag',
                                    markerEnd: `url(#${markerPrefix}-dag)`,
                                  }, edge.id)
                                ),
                              ],
                            }),

                            // Swimlane Node Cards (Single Runs & Auto-Stacked Consecutive Runs)
                            ...layout.nodes.map(node => {
                              const isSelected = hasSelection && node.taskId === selectedTaskId
                              const isRelated = hasSelection && !isSelected && layout.relatedTaskIds.has(node.taskId)
                              const isDimmed = hasSelection && !isSelected && !isRelated
                              const cleanTitle = sanitizeDisplayTitle(node.taskTitle || node.taskId)
                              const cls = [
                                'am-sl-node',
                                `tone-${node.tone}`,
                                node.kind === 'stack' ? 'is-stack' : '',
                                isSelected ? 'is-selected' : '',
                                isRelated ? 'is-related' : '',
                                isDimmed ? 'is-dimmed' : '',
                              ].filter(Boolean).join(' ')

                              const handleNodeClick = () => {
                                if (typeof onSelectTask === 'function') {
                                  onSelectTask(isSelected ? '' : node.taskId)
                                }
                              }
                              const handleNodeKeyDown = (e) => {
                                if (e.target !== e.currentTarget) return
                                onKeyActivate(handleNodeClick)(e)
                              }

                              return jsxs('div', {
                                className: cls,
                                role: 'button',
                                tabIndex: 0,
                                style: { left: node.x, top: node.y, width: node.w, height: node.h },
                                title: `${node.taskId} · ${cleanTitle}`,
                                onClick: handleNodeClick,
                                onKeyDown: handleNodeKeyDown,
                                children: [
                                  jsxs('div', {
                                    className: 'am-sl-node-top',
                                    children: [
                                      jsx('span', { className: 'am-mono am-ellipsis', style: { fontSize: 9.5, color: 'var(--am-text-dim)' }, children: node.taskId }),
                                      jsx('strong', {
                                        className: 'am-mono am-orange',
                                        style: { fontSize: 10.5, flexShrink: 0 },
                                        children: (node.tone === 'excluded' || node.costUsd == null) ? '—' : formatMoney(node.costUsd, currency, fx),
                                      }),
                                    ],
                                  }),
                                  jsx('div', {
                                    className: 'am-sl-node-title am-ellipsis',
                                    children: cleanTitle,
                                  }),
                                  jsxs('div', {
                                    className: 'am-sl-node-foot',
                                    children: [
                                      jsxs('div', {
                                        style: { display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0 },
                                        children: [
                                          jsx('span', {
                                            className: `am-chip ${node.tone === 'rejected' || node.tone === 'rework' ? 'am-chip-warn' : (node.tone === 'failure' ? 'am-chip-err' : '')}`,
                                            style: { fontSize: 9, padding: '0 4px' },
                                            children: node.outcome || node.tone,
                                          }),
                                          node.kind === 'stack' ? jsx('button', {
                                            type: 'button',
                                            className: 'am-sl-stack-btn',
                                            title: tr('wfSwimlaneExpandStack', lang, { n: node.runCount }),
                                            onClick: e => {
                                              e.stopPropagation()
                                              toggleStack(node.stackKey)
                                            },
                                            onKeyDown: e => e.stopPropagation(),
                                            children: tr('wfSwimlaneStackBadge', lang, { n: node.runCount }),
                                          }) : (node.expandedFromStackKey ? jsx('button', {
                                            type: 'button',
                                            className: 'am-sl-stack-btn',
                                            title: tr('wfSwimlaneCollapseStack', lang),
                                            onClick: e => {
                                              e.stopPropagation()
                                              toggleStack(node.expandedFromStackKey)
                                            },
                                            onKeyDown: e => e.stopPropagation(),
                                            children: '▴',
                                          }) : null),
                                        ],
                                      }),
                                      jsx('span', {
                                        className: 'am-mono',
                                        style: { fontSize: 9.5, color: 'var(--am-text-dim)', flexShrink: 0 },
                                        children: formatDurationMs(node.durationMs),
                                      }),
                                    ],
                                  }),
                                ],
                              }, node.id)
                            }),
                          ],
                        }),
                      ],
                    }),
                  }),

              // Collapsible 0-run Tasks Strip
              layout.zeroRunTasks.length > 0 ? jsxs('div', {
                className: 'am-sl-zero-strip',
                children: [
                  jsxs('button', {
                    type: 'button',
                    className: 'am-sl-zero-toggle',
                    'aria-expanded': zeroRunsOpen,
                    onClick: () => setZeroRunsOpen(v => !v),
                    children: [
                      jsx('span', { children: zeroRunsOpen ? '▾' : '▸' }),
                      jsx('span', { children: tr('wfSwimlaneZeroRunsToggle', lang, { n: layout.zeroRunTasks.length }) }),
                    ],
                  }),
                  zeroRunsOpen ? jsxs('div', {
                    className: 'am-sl-zero-list',
                    children: [
                      ...layout.zeroRunTasks.map(zt =>
                        jsxs('button', {
                          type: 'button',
                          className: `am-btn ${selectedTaskId === zt.taskId ? 'active' : ''}`,
                          style: { height: 'auto', padding: '3px 7px', fontSize: 10 },
                          onClick: () => { if (typeof onSelectTask === 'function') onSelectTask(zt.taskId) },
                          children: [
                            jsx('span', { className: 'am-mono', style: { marginRight: 4 }, children: zt.taskId }),
                            jsx('span', { children: sanitizeDisplayTitle(zt.title || zt.taskId) }),
                          ],
                        }, zt.taskId)
                      ),
                      typeof onSwitchToTree === 'function' ? jsx('button', {
                        type: 'button',
                        className: 'am-btn',
                        style: { height: 'auto', padding: '3px 7px', fontSize: 10 },
                        onClick: onSwitchToTree,
                        children: tr('wfViewTree', lang),
                      }) : null,
                    ],
                  }) : null,
                ],
              }) : null,
            ],
          }),

          // Right / Bottom Fixed Progressive Inspection Drawer
          jsxs('div', {
            className: 'am-sl-drawer',
            children: !selectedTask
              ? [jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('wfSwimlaneHint', lang), lang }, 'sl-drawer-empty')]
              : [
                  jsxs('div', {
                    className: 'am-sl-drawer-head',
                    children: [
                      jsxs('div', {
                        style: { display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', minWidth: 0 },
                        children: [
                          jsx('span', { className: 'am-mono', style: { fontSize: 10 }, children: selectedTask.taskId }),
                          jsx('span', { className: 'am-chip', children: selectedTask.status || '—' }),
                          jsx(EvidenceBadge, { evidence: selectedTask.evidence, coverage: selectedTask.coverage, lang }),
                        ],
                      }),
                      jsxs('div', {
                        style: { display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 },
                        children: [
                          jsx('strong', { className: 'am-orange am-mono', children: formatMoney(selectedTask.costUsd, currency, fx) }),
                          jsx('button', {
                            type: 'button',
                            className: 'am-btn',
                            style: { height: 20, fontSize: 9.5, padding: '0 6px' },
                            onClick: () => { if (typeof onSelectTask === 'function') onSelectTask('') },
                            children: tr('wfSwimlaneClearSel', lang),
                          }),
                        ],
                      }),
                    ],
                  }, 'sl-dh'),
                  jsx('div', {
                    style: { fontSize: 12, fontWeight: 600, lineHeight: 1.35, color: 'var(--am-text)' },
                    children: sanitizeDisplayTitle(selectedTask.title || selectedTask.taskId),
                  }, 'sl-dt'),

                  // Upstream / Downstream & Subtasks jump list
                  relatedEntries.length > 0 ? jsxs('div', {
                    className: 'am-sl-rel-box',
                    children: [
                      jsx('div', { className: 'am-ptitle', children: tr('wfDrawerRelatedTitle', lang, { n: relatedEntries.length }) }),
                      jsx('div', {
                        className: 'am-sl-rel-list',
                        children: relatedEntries.map((rel, rIdx) => {
                          const badgeKey = rel.direction === 'upstream'
                            ? 'wfRelUpstream'
                            : (rel.type === 'decomposition' ? 'wfRelSubtask' : 'wfRelDownstream')
                          const rt = rel.task
                          return jsxs('button', {
                            type: 'button',
                            className: 'am-sl-rel-item',
                            onClick: () => { if (typeof onSelectTask === 'function') onSelectTask(rt.taskId) },
                            children: [
                              jsx('span', { className: 'am-chip', style: { flexShrink: 0 }, children: tr(badgeKey, lang) }),
                              jsx('span', { className: 'am-mono', style: { fontSize: 9.5, flexShrink: 0 }, children: rt.taskId }),
                              jsx('span', { className: 'am-ellipsis', style: { flex: 1, textAlign: 'left' }, children: sanitizeDisplayTitle(rt.title || rt.taskId) }),
                              jsx('span', { className: 'am-mono am-orange', style: { flexShrink: 0 }, children: formatMoney(rt.costUsd, currency, fx) }),
                            ],
                          }, `${rel.direction}-${rt.taskId}-${rIdx}`)
                        }),
                      }),
                    ],
                  }, 'sl-rel') : null,

                  // Selected Task Run Timeline Cards
                  jsx('div', {
                    className: 'am-ptitle',
                    children: tr('wfRunTimelineTitle', lang, { n: selectedRuns.length }),
                  }, 'sl-rt'),
                  selectedRuns.length === 0
                    ? jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('wfNoRuns', lang), lang }, 'sl-noruns')
                    : jsx('div', {
                        className: 'am-run-list',
                        children: selectedRuns.map((run, idx) => {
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
                          const reasonKey = `sl:${run._taskId}:${run.runId}:${idx}`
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
                                      jsx('span', { className: 'am-chip', children: run.profile || run.stepKey || 'agent' }),
                                      run.stepKey ? jsx('span', { className: 'am-mono', style: { fontSize: 10 }, children: run.stepKey }) : null,
                                      jsx('span', {
                                        className: `am-chip ${run.isRejection ? 'am-chip-warn' : (run.resultAxis === 'failure' ? 'am-chip-err' : (run.status === 'completed' || run.outcome === 'approved' ? 'am-chip-ok' : ''))}`,
                                        children: run.outcome || run.status || '—',
                                      }),
                                      run.workStage === 'rework' ? jsx('span', { className: 'am-chip am-chip-warn', children: tr('wfReworkStageTag', lang) }) : null,
                                      !run.inFilterWindow ? jsx('span', { className: 'am-chip', children: tr('wfOutsideWindowTag', lang) }) : null,
                                      jsx('span', { className: attrMeta.cls, children: tr(attrMeta.labelKey, lang) }),
                                    ],
                                  }),
                                  jsx('strong', { className: 'am-orange am-mono', children: isExcl ? '—' : formatMoney(run.costUsd, currency, fx) }),
                                ],
                              }),
                              jsxs('div', {
                                style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 10 },
                                children: [
                                  jsx('span', {
                                    className: 'am-mono',
                                    style: { color: 'var(--am-text-dim)' },
                                    children: `${fmtTime(run.startedAt, true)} · ${formatDurationMs(run.durationMs)}${!isExcl ? ` · ${formatCount(run.tokens, { unit: 'tok' })} (${formatCount(run.apiCalls)}c)${hasCache ? ` · ${tr('sessCacheShort', lang, { pct: run.cacheHitPct })}` : ''}` : ''}`,
                                  }),
                                  canOpen ? jsxs('div', {
                                    style: { display: 'inline-flex', gap: 4, flexShrink: 0 },
                                    children: [
                                      jsx('button', { type: 'button', className: 'am-btn', onClick: () => openSessionSafe(run.sessionId, targetProf), children: tr('openChat', lang) }),
                                      jsx('button', { type: 'button', className: 'am-btn', onClick: () => openSessionModal(run.sessionId, targetProf, { scoped: false, contextNote: 'workflow' }), children: tr('detailBtn', lang) }),
                                    ],
                                  }) : null,
                                ],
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
                                    children: tr(reasonOpen ? 'wfHideReasonBtn' : 'wfShowReasonBtn', lang),
                                  }) : null,
                                ],
                              }) : null,
                            ],
                          }, reasonKey)
                        }),
                      }, 'sl-runs'),
                ],
          }),
        ],
      }),
    ],
  })
}

// === module: ui-src/06d-settings-guard.js ===
// ---------------------------------------------------------------------------
// Settings Tabs: Command Guard Policy & UI Surfaces / Diagnostics
// ---------------------------------------------------------------------------
function SettingsGuardTab({
  lang,
  settingsState,
  settingsDraft,
  loadSettings,
  updateSettingsField,
  settingsMeta,
  envApprovalLocked,
}) {
  return (
  settingsState.status === 'error' && !settingsDraft
    ? jsx(PanelState, { status: 'error', error: settingsState.error, onRetry: () => loadSettings({ force: true }), lang })
    : !settingsDraft
      ? jsx(PanelState, { status: 'loading', lang })
      : jsxs('div', {
          style: { display: 'flex', flexDirection: 'column', gap: 10, overflow: 'auto', flex: 1 },
          children: [
            jsxs('div', {
              className: 'am-set-card',
              children: [
                jsxs('div', {
                  style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
                  children: [
                    jsx('div', { className: 'am-ptitle', children: tr('guardPolicyTitle', lang) }),
                    envApprovalLocked
                      ? jsx('span', { className: 'am-chip am-chip-warn', children: `${tr('envLockedHint', lang)}: ${settingsMeta.envOverrides.approval_mode}` })
                      : jsx('span', { className: 'am-mono', children: settingsMeta?.settingsPath || '' })
                  ]
                }),
                jsx('div', {
                  className: 'am-radio-group',
                  role: 'radiogroup',
                  'aria-label': tr('guardPolicyTitle', lang),
                  children: [
                    ['observe', tr('modeObserveTitle', lang), tr('modeObserveDesc', lang)],
                    ['gate', tr('modeGateTitle', lang), tr('modeGateDesc', lang)],
                    ['block', tr('modeBlockTitle', lang), tr('modeBlockDesc', lang)],
                  ].map(([val, title, desc]) =>
                    jsxs('button', {
                      type: 'button',
                      role: 'radio',
                      'aria-checked': settingsDraft.approval_mode === val,
                      disabled: envApprovalLocked,
                      title: envApprovalLocked ? tr('envLockedDisabledHint', lang, { val: settingsMeta.envOverrides.approval_mode }) : undefined,
                      className: `am-radio-card ${settingsDraft.approval_mode === val ? 'active' : ''}`,
                      onClick: () => updateSettingsField({ approval_mode: val }),
                      children: [
                        jsx('strong', { children: title }),
                        jsx('span', { children: desc })
                      ]
                    }, val)
                  )
                })
              ]
            }),

            jsxs('div', {
              className: 'am-set-grid',
              children: [
                jsxs('div', {
                  className: 'am-set-card',
                  children: [
                    jsx('div', { className: 'am-ptitle', children: tr('timeoutRetentionTitle', lang) }),
                    jsxs('div', {
                      className: 'am-field',
                      children: [
                        jsx('label', { className: 'am-field-label', htmlFor: 'am-set-timeout', children: tr('timeoutLabel', lang) }),
                        jsx('input', {
                          id: 'am-set-timeout',
                          className: 'am-field-input',
                          type: 'number',
                          min: 2000,
                          max: 26000,
                          step: 1000,
                          value: settingsDraft.approval_timeout_ms,
                          onChange: e => updateSettingsField({ approval_timeout_ms: e.target.value })
                        })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-field',
                      children: [
                        jsx('label', { className: 'am-field-label', htmlFor: 'am-set-ontimeout', children: tr('fallbackTimeoutLabel', lang) }),
                        jsxs('select', {
                          id: 'am-set-ontimeout',
                          className: 'am-field-select',
                          value: settingsDraft.on_timeout,
                          onChange: e => updateSettingsField({ on_timeout: e.target.value }),
                          children: [
                            jsx('option', { value: 'escalate', children: tr('timeoutEscalate', lang) }),
                            jsx('option', { value: 'allow', children: tr('timeoutAllow', lang) }),
                            jsx('option', { value: 'block', children: tr('timeoutBlock', lang) })
                          ]
                        })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-field',
                      children: [
                        jsx('label', { className: 'am-field-label', htmlFor: 'am-set-retention', children: tr('retentionLabel', lang) }),
                        jsx('input', {
                          id: 'am-set-retention',
                          className: 'am-field-input',
                          type: 'number',
                          min: 0,
                          max: 3650,
                          value: settingsDraft.retention_days,
                          onChange: e => updateSettingsField({ retention_days: e.target.value })
                        })
                      ]
                    })
                  ]
                }),

                jsxs('div', {
                  className: 'am-set-card',
                  children: [
                    jsxs('div', {
                      style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
                      children: [
                        jsx('label', { className: 'am-ptitle', htmlFor: 'am-set-patterns', children: tr('regexPatternsTitle', lang) }),
                        jsx('button', {
                          type: 'button',
                          className: 'am-btn',
                          onClick: () => updateSettingsField({
                            patternsText: (settingsMeta?.defaults?.high_risk_patterns || []).join('\n')
                          }),
                          children: tr('resetPatternsBtn', lang)
                        })
                      ]
                    }),
                    jsx('textarea', {
                      id: 'am-set-patterns',
                      className: 'am-textarea',
                      spellCheck: false,
                      value: settingsDraft.patternsText,
                      onChange: e => updateSettingsField({ patternsText: e.target.value })
                    })
                  ]
                })
              ]
            })
          ]
        })
  )
}

function SettingsSurfacesTab({
  lang,
  backendMeta,
  settingsState,
  settingsDraft,
  loadSettings,
  versionSync,
  updateSettingsField,
  settingsMeta,
  dualBuildSummary,
}) {
  return (
  settingsState.status === 'error' && !settingsDraft
    ? jsx(PanelState, { status: 'error', error: settingsState.error, onRetry: () => loadSettings({ force: true }), lang })
    : !settingsDraft
      ? jsx(PanelState, { status: 'loading', lang })
      : jsxs('div', {
          style: { display: 'flex', flexDirection: 'column', gap: 10, overflow: 'auto', flex: 1 },
          children: [
            jsxs('div', {
              className: 'am-set-grid',
              style: IS_WEB_DASHBOARD ? { gridTemplateColumns: '1fr' } : undefined,
              children: [
                !IS_WEB_DASHBOARD ? jsxs('div', {
                  className: 'am-set-card',
                  children: [
                    jsx('div', { className: 'am-ptitle', children: tr('desktopSurfacesCardTitle', lang) }),
                    ...[
                      ['show_statusbar_chip', tr('toggleStatusbarChip', lang)],
                      ['show_kanban_badges', tr('toggleKanbanBadges', lang)],
                      ['show_session_badges', tr('toggleSessionBadges', lang)],
                    ].map(([key, label]) => {
                      const isOn = Boolean(settingsDraft[key])
                      return jsxs('label', {
                        className: 'am-toggle-row',
                        children: [
                          jsx('span', { className: 'am-toggle-label', children: label }),
                          jsxs('span', {
                            className: 'am-switch',
                            children: [
                              jsx('input', {
                                className: 'am-switch-input',
                                type: 'checkbox',
                                role: 'switch',
                                'aria-checked': isOn,
                                checked: isOn,
                                onChange: e => updateSettingsField({ [key]: e.target.checked })
                              }),
                              jsx('span', { className: 'am-switch-track', 'aria-hidden': 'true' })
                            ]
                          })
                        ]
                      }, key)
                    })
                  ]
                }) : jsxs('div', {
                  className: 'am-set-card',
                  children: [
                    jsx('div', { className: 'am-ptitle', children: tr('desktopSurfacesCardTitle', lang) }),
                    jsx('div', { className: 'am-mono', children: tr('webSurfacesHiddenHint', lang) })
                  ]
                }),

                jsxs('div', {
                  className: 'am-set-card',
                  children: [
                    jsx('div', { className: 'am-ptitle', children: tr('analyticsScopeCardTitle', lang) }),
                    jsxs('label', {
                      className: 'am-toggle-row',
                      children: [
                        jsx('span', { className: 'am-toggle-label', children: tr('toggleIncludeAllProfiles', lang) }),
                        jsxs('span', {
                          className: 'am-switch',
                          children: [
                            jsx('input', {
                              className: 'am-switch-input',
                              type: 'checkbox',
                              role: 'switch',
                              'aria-checked': Boolean(settingsDraft.include_all_profiles),
                              checked: Boolean(settingsDraft.include_all_profiles),
                              onChange: e => updateSettingsField({ include_all_profiles: e.target.checked })
                            }),
                            jsx('span', { className: 'am-switch-track', 'aria-hidden': 'true' })
                          ]
                        })
                      ]
                    }),
                    jsx('div', { className: 'am-mono', style: { fontSize: 10, lineHeight: 1.4 }, children: tr('includeAllProfilesHint', lang) }),
                    jsx('div', { className: 'am-ptitle', style: { marginTop: 4 }, children: tr('projectAliasesCardTitle', lang) }),
                    jsxs('div', {
                      className: 'am-field',
                      children: [
                        jsx('label', { className: 'am-field-label', htmlFor: 'am-set-aliases', children: tr('projectAliasesLabel', lang) }),
                        jsx('textarea', {
                          id: 'am-set-aliases',
                          className: 'am-textarea',
                          style: { minHeight: 72 },
                          spellCheck: false,
                          placeholder: 'myrepo=my-project',
                          value: settingsDraft.aliasesText,
                          onChange: e => updateSettingsField({ aliasesText: e.target.value })
                        })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-field',
                      children: [
                        jsx('label', { className: 'am-field-label', htmlFor: 'am-set-ignored', children: tr('ignoredWorkspacesLabel', lang) }),
                        jsx('input', {
                          id: 'am-set-ignored',
                          className: 'am-field-input',
                          placeholder: 'scratch, playground',
                          value: settingsDraft.ignoredText,
                          onChange: e => updateSettingsField({ ignoredText: e.target.value })
                        })
                      ]
                    })
                  ]
                })
              ]
            }),

            settingsMeta?.diagnostics ? jsxs('div', {
              className: 'am-set-card',
              children: [
                jsxs('div', {
                  style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
                  children: [
                    jsx('div', { className: 'am-ptitle', children: tr('rawSourcesDiagTitle', lang) }),
                    jsxs('div', {
                      style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
                      children: [
                        jsx('span', {
                          className: settingsMeta.diagnostics.includeAllProfiles ? 'am-chip am-chip-warn' : 'am-chip',
                          children: settingsMeta.diagnostics.includeAllProfiles
                            ? tr('diagScopeAllProfiles', lang, { profile: settingsMeta.diagnostics.activeProfile || 'default' })
                            : tr('diagScopeActiveOnly', lang, { profile: settingsMeta.diagnostics.activeProfile || 'default' }),
                        }),
                        jsx('span', { className: 'am-chip am-chip-ok', children: tr('diagSourceOfTruth', lang) })
                      ]
                    })
                  ]
                }),
                jsx('div', { className: 'am-field-label', children: tr('buildIdentityTitle', lang) }),
                jsxs('div', {
                  className: 'am-diag-grid',
                  children: [
                    jsxs('div', {
                      className: 'am-diag-box',
                      children: [
                        jsx('div', { className: 'am-kpi-l', children: tr('uiBuildLabel', lang) }),
                        jsx('div', { style: { fontSize: 13.5, fontWeight: 700 }, children: `v${PLUGIN_VERSION}` }),
                        jsx('div', { className: 'am-mono am-ellipsis', title: UI_BUILD, children: `${UI_BUILD} · ${IS_WEB_DASHBOARD ? 'Web' : 'Desktop'}` })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-diag-box',
                      children: [
                        jsx('div', { className: 'am-kpi-l', children: tr('apiBuildLabel', lang) }),
                        jsx('div', { style: { fontSize: 13.5, fontWeight: 700 }, children: backendMeta?.pluginVersion ? `v${backendMeta.pluginVersion}` : 'legacy' }),
                        jsx('div', { className: 'am-mono am-ellipsis', title: backendMeta?.backendBuild || '', children: `${backendMeta?.backendBuild || '-'} · API v${backendMeta?.apiVersion || '?'}` })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-diag-box',
                      children: [
                        jsx('div', { className: 'am-kpi-l', children: tr('backendLoadedAtLabel', lang) }),
                        jsx('div', { style: { fontSize: 13.5, fontWeight: 700 }, children: backendMeta?.loadedAt ? fmtTime(backendMeta.loadedAt, true) : '-' }),
                        jsx('div', { className: 'am-mono am-ellipsis', title: versionSync.serverUiBuild || '', children: `serverUi ${versionSync.serverUiBuild || '-'}` })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-diag-box',
                      children: [
                        jsx('div', { className: 'am-kpi-l', children: tr('syncStatusLabel', lang) }),
                        jsx('div', {
                          style: { fontSize: 13.5, fontWeight: 700 },
                          className: versionSync.state === 'synced'
                            ? 'am-green'
                            : versionSync.state === 'backend-behind'
                              ? 'am-amber'
                              : (versionSync.state === 'web-stale' || versionSync.state === 'desktop-stale')
                                ? 'am-orange'
                                : undefined,
                          children: versionSync.state === 'synced'
                            ? tr('syncSyncedBadge', lang)
                            : versionSync.state === 'backend-behind'
                              ? tr('statusVersionOld', lang)
                              : (versionSync.state === 'web-stale' || versionSync.state === 'desktop-stale')
                                ? tr('statusUiUpdate', lang)
                                : '—'
                        }),
                        jsx('div', { className: 'am-mono am-ellipsis', title: dualBuildSummary, children: dualBuildSummary })
                      ]
                    })
                  ]
                }),
                jsxs('div', {
                  className: 'am-diag-grid',
                  children: [
                    jsxs('div', {
                      className: 'am-diag-box',
                      children: [
                        jsx('div', { className: 'am-kpi-l', children: tr('diagProfiles', lang) }),
                        jsx('div', { style: { fontSize: 15, fontWeight: 700 }, children: String(settingsMeta.diagnostics.rawSources?.profileCount ?? 0) }),
                        jsx('div', { className: 'am-mono am-ellipsis', title: (settingsMeta.diagnostics.rawSources?.profiles || []).join(', '), children: (settingsMeta.diagnostics.rawSources?.profiles || []).join(', ') || '-' })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-diag-box',
                      children: [
                        jsx('div', { className: 'am-kpi-l', children: tr('diagKanbanBoards', lang) }),
                        jsx('div', { style: { fontSize: 15, fontWeight: 700 }, children: String(settingsMeta.diagnostics.rawSources?.kanbanBoardCount ?? 0) }),
                        jsx('div', { className: 'am-mono', children: tr('diagUsageRows', lang, { n: formatCount(settingsMeta.diagnostics.rawSources?.usageRecordCount || 0) }) })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-diag-box',
                      children: [
                        jsx('div', { className: 'am-kpi-l', children: tr('diagRawDbSize', lang) }),
                        jsx('div', { style: { fontSize: 15, fontWeight: 700 }, children: `${((settingsMeta.diagnostics.rawSources?.rawDbSizeBytes || 0) / (1024 * 1024)).toFixed(1)} MB` }),
                        jsx('div', { className: 'am-mono', children: tr('diagBuildMs', lang, { ms: settingsMeta.diagnostics.rawSources?.lastBuildMs ?? 0 }) })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-diag-box',
                      children: [
                        jsx('div', { className: 'am-kpi-l', children: tr('diagRuntimeDb', lang) }),
                        jsx('div', { style: { fontSize: 15, fontWeight: 700 }, children: `${((settingsMeta.diagnostics.runtimeStore?.sizeBytes || 0) / 1024).toFixed(1)} KB` }),
                        jsx('div', {
                          className: 'am-mono',
                          children: tr('diagRuntimeCounts', lang, {
                            ask: settingsMeta.diagnostics.runtimeStore?.counts?.approvals || 0,
                            tr: settingsMeta.diagnostics.runtimeStore?.counts?.traces || 0,
                            sb: settingsMeta.diagnostics.runtimeStore?.counts?.sandbox_logs || 0,
                          })
                        })
                      ]
                    })
                  ]
                })
              ]
            }) : null
          ]
        })
  )
}

// === module: ui-src/06e-settings-pricing.js ===
// ---------------------------------------------------------------------------
// Memoized Pricing Table Row & Sync Diff Row (Scalable for 2,000+ Models)
// ---------------------------------------------------------------------------
const PricingModelRow = memo(function PricingModelRow({
  mk,
  model,
  meta,
  usage,
  isDirty,
  provider,
  currency,
  effectiveFx,
  showCnySub,
  themeMode,
  lang,
  onFieldChange,
  onResetModel,
  onDeleteModel,
  onOpenExternal,
}) {
  const rowCls = [
    isDirty ? 'am-pr-row-dirty' : '',
    meta.origin === 'override' ? 'am-pr-row-override' : '',
    meta.origin === 'custom' ? 'am-pr-row-custom' : '',
    meta.origin === 'synced' ? 'am-pr-row-synced' : '',
  ].filter(Boolean).join(' ')
  const safeUrl = isSafeHttpsUrl(meta.sourceUrl || model.sourceUrl) ? (meta.sourceUrl || model.sourceUrl).trim() : ''
  const canReset = Boolean(meta.isBuiltin && (meta.origin !== 'builtin' || isDirty))
  const canDelete = !meta.isBuiltin

  return jsxs('tr', {
    className: rowCls,
    children: [
      jsx('td', {
        children: jsxs('div', {
          className: 'am-pr-model-cell',
          children: [
            jsx('strong', { children: mk }),
            isDirty ? jsx('span', { className: 'am-chip am-chip-warn', children: tr('prBadgeDirty', lang) }) : null,
            !isDirty && meta.origin === 'override' ? jsx('span', { className: 'am-chip', style: { borderColor: 'var(--am-accent-border)', color: 'var(--am-accent)' }, children: tr('prBadgeOverride', lang) }) : null,
            !isDirty && meta.origin === 'custom' ? jsx('span', { className: 'am-chip', children: tr('prBadgeCustom', lang) }) : null,
            !isDirty && meta.origin === 'synced' ? jsx('span', { className: 'am-chip am-chip-ok', title: meta.syncedFrom || '', children: tr('prBadgeSynced', lang) }) : null,
            safeUrl ? jsx('a', {
              className: 'am-pr-ext-link',
              href: safeUrl,
              target: '_blank',
              rel: 'noopener noreferrer',
              onClick: onOpenExternal ? (e => onOpenExternal(e, safeUrl)) : undefined,
              title: `${tr('prOfficialLinkTip', lang)} (${safeUrl})`,
              'aria-label': `${mk} ${tr('prOfficialLinkTip', lang)}`,
              children: '↗'
            }) : null
          ]
        })
      }),
      jsx('td', {
        children: jsx('span', {
          className: 'am-chip',
          style: { borderColor: `color-mix(in srgb, ${getProviderColor(provider, themeMode)} 42%, var(--am-border))` },
          children: provider
        })
      }),
      jsx('td', {
        className: 'am-num',
        children: usage
          ? jsxs('div', {
              className: 'am-pr-cell-stack',
              children: [
                jsx('span', { className: 'am-orange', style: { fontWeight: 600 }, children: formatMoney(usage.costUsd, currency, effectiveFx) }),
                jsx('span', { className: 'am-pr-cny-sub', children: `${formatCount(usage.calls)}c · ${formatCount(usage.tokens, { unit: 'tok' })}` })
              ]
            })
          : jsx('span', { className: 'am-mono', children: '—' })
      }),
      ...['input', 'output', 'cacheRead', 'cacheWrite'].map(field =>
        jsx('td', {
          className: 'am-num',
          children: jsxs('div', {
            className: 'am-pr-cell-stack',
            children: [
              jsx('input', {
                className: `am-rinput ${isDirty ? 'is-dirty' : ''}`,
                type: 'number',
                min: '0',
                step: field === 'cacheRead' ? '0.001' : '0.01',
                'aria-label': `${mk} ${field}`,
                title: `${mk} · ${field} (${formatCnyPreview(model[field], effectiveFx)}/1M)`,
                value: model[field],
                onChange: e => onFieldChange(mk, field, e.target.value),
              }),
              showCnySub ? jsx('span', { className: 'am-pr-cny-sub', children: `≈ ${formatCnyPreview(model[field], effectiveFx)}` }) : null
            ]
          })
        }, field)
      ),
      jsx('td', {
        className: 'am-mono am-cell-title',
        title: model.note || '',
        children: model.note || ''
      }),
      jsx('td', {
        className: 'am-num',
        children: jsxs('div', {
          style: { display: 'inline-flex', gap: 4 },
          children: [
            canReset ? jsx('button', {
              type: 'button',
              className: 'am-pr-row-act',
              title: tr('prRowResetTip', lang),
              'aria-label': `${tr('prRowResetTip', lang)} (${mk})`,
              onClick: () => onResetModel(mk),
              children: '↺'
            }) : null,
            canDelete ? jsx('button', {
              type: 'button',
              className: 'am-pr-row-act danger',
              title: tr('prRowDeleteTip', lang),
              'aria-label': `${tr('prRowDeleteTip', lang)} (${mk})`,
              onClick: () => onDeleteModel(mk),
              children: '✕'
            }) : null
          ]
        })
      })
    ]
  })
})

// ---------------------------------------------------------------------------
// Settings Tab: Model Pricing, Channel Multipliers & FX Rate
// ---------------------------------------------------------------------------
function SettingsPricingTab({
  currency,
  lang,
  themeMode,
  pricingState,
  pricingCfg,
  setPricingCfg,
  pricingDiff,
  pricingEdits,
  setStagedFxMeta,
  pricingSaving,
  newModelDraft,
  setNewModelDraft,
  showAddModel,
  setShowAddModel,
  prSearch,
  setPrSearch,
  prVendor,
  setPrVendor,
  prFilterMode,
  setPrFilterMode,
  prSort,
  setPrSort,
  setPrShowCnyOverride,
  prExpandChannels,
  setPrExpandChannels,
  showAddChannel,
  setShowAddChannel,
  newChannelDraft,
  setNewChannelDraft,
  confirmResetAll,
  setConfirmResetAll,
  fxSyncLoading,
  fxPreview,
  setFxPreview,
  setSyncModalOpen,
  setSyncErr,
  setSyncPreview,
  setSyncSelected,
  setSyncOverwriteLocked,
  setImportModalOpen,
  setImportErr,
  pricingSearchRef,
  pricingChangeCount,
  loadSettings,
  handleResetAllPricing,
  handleAddCustomModel,
  handleResetSingleModel,
  handleDeleteSingleModel,
  handleAddChannel,
  handleDeleteChannel,
  handleResetAllChannelsDraft,
  handleFetchLiveFx,
  handleApplyFxPreview,
  handleExportPricing,
  handlePrefillUnmatched,
  togglePricingSort,
  handleModelFieldChange,
  handleOpenExternal,
  pricingViewData,
  showCnySub,
}) {
  const activeDiff = pricingDiff || pricingEdits || { fxChanged: false, dirtyModels: [], resetModels: [], deleteModels: [], dirtyChannels: [], deleteChannels: [] }
  return (
  pricingState.status === 'error' && !pricingCfg
    ? jsx(PanelState, { status: 'error', error: pricingState.error, onRetry: () => loadSettings({ force: true }), lang })
    : !pricingCfg
      ? jsx(PanelState, { status: 'loading', lang })
      : (() => {
          const effectiveFx = Number(pricingCfg.usdToCny) > 0 ? Number(pricingCfg.usdToCny) : DEFAULT_USD_TO_CNY
          const defaultFx = Number(pricingCfg.defaultUsdToCny || DEFAULT_USD_TO_CNY)
          const fxMeta = pricingCfg.fxMeta || {}
          const fxSrcLabel = fxMeta.source === 'builtin' || !fxMeta.source
            ? tr('prFxSrcBuiltin', lang)
            : (fxMeta.source === 'manual' ? tr('prFxSrcManual', lang) : fxMeta.source)
          const builtinChSet = new Set(pricingCfg.builtinChannels || [])
          const observedChSet = new Set(pricingCfg.usageStats?.observedChannels || [])
          const allChannelEntries = Object.entries(pricingCfg.channelMultipliers || {})
          const primaryChannels = allChannelEntries.filter(([ch, mv]) => (
            observedChSet.has(ch)
            || ch === 'official'
            || ch === 'openrouter'
            || ch === 'custom'
            || !builtinChSet.has(ch)
            || Number(mv) !== 1
          ))
          const visibleChannels = prExpandChannels || primaryChannels.length === allChannelEntries.length
            ? allChannelEntries
            : primaryChannels
          const unmatchedList = pricingCfg.usageStats?.unmatchedModels || []
          const sortArrow = (colKey) => prSort.key === colKey ? (prSort.dir === 'asc' ? ' ▲' : ' ▼') : ''

          return jsxs('div', {
            style: { overflow: 'hidden', flex: 1, display: 'flex', flexDirection: 'column', gap: 8, minHeight: 0 },
            children: [
              // TOP DUAL-CARD SECTION: FX + CHANNEL MULTIPLIERS
              jsxs('div', {
                className: 'am-pr-top-grid',
                children: [
                  // Card 1: Exchange Rate
                  jsxs('div', {
                    className: 'am-pr-card',
                    children: [
                      jsxs('div', {
                        className: 'am-pr-card-head',
                        children: [
                          jsx('div', { className: 'am-ptitle', children: tr('prFxCardTitle', lang) }),
                          jsx('span', {
                            className: `am-chip ${fxMeta.source && fxMeta.source !== 'builtin' ? 'am-chip-ok' : ''}`,
                            title: fxMeta.updatedAt || '',
                            children: fxMeta.updatedAt ? `${fxSrcLabel} · ${fxMeta.updatedAt.slice(0, 10)}` : fxSrcLabel
                          })
                        ]
                      }),
                      jsx('div', {
                        className: 'am-pr-card-sub',
                        children: tr('prFxPreviewHint', lang, { cny: effectiveFx.toFixed(2) })
                      }),
                      jsxs('div', {
                        className: 'am-pr-fx-row',
                        children: [
                          jsx('input', {
                            className: `am-rinput ${activeDiff.fxChanged ? 'is-dirty' : ''}`,
                            style: { width: 88 },
                            type: 'number',
                            step: '0.01',
                            min: '0.01',
                            'aria-label': tr('ariaFxRate', lang),
                            value: pricingCfg.usdToCny,
                            onChange: e => {
                              const val = e.target.value
                              setPricingCfg(prev => ({ ...prev, usdToCny: val }))
                              if (typeof setStagedFxMeta === 'function') setStagedFxMeta(null)
                            }
                          }),
                          jsxs('div', {
                            style: { display: 'flex', gap: 5, marginLeft: 'auto', flexShrink: 0, flexWrap: 'nowrap' },
                            children: [
                              jsx('button', {
                                type: 'button',
                                className: 'am-btn',
                                disabled: fxSyncLoading,
                                onClick: handleFetchLiveFx,
                                children: fxSyncLoading ? tr('prFxFetching', lang) : tr('prFxFetchBtn', lang)
                              }),
                              (activeDiff.fxChanged || parseStrictNumber(pricingCfg.usdToCny, { allowZero: false, min: 0, max: 1000 }) === null || Math.abs(Number(pricingCfg.usdToCny) - defaultFx) > 1e-6) ? jsx('button', {
                                type: 'button',
                                className: 'am-btn',
                                onClick: () => {
                                  setPricingCfg(prev => ({
                                    ...prev,
                                    usdToCny: defaultFx,
                                    fxMeta: { source: 'builtin', updatedAt: '', manual: false }
                                  }))
                                  if (typeof setStagedFxMeta === 'function') {
                                    setStagedFxMeta({ source: 'builtin', updatedAt: '', manual: false })
                                  }
                                  setFxPreview(null)
                                },
                                children: tr('prFxResetBtn', lang)
                              }) : null
                            ]
                          })
                        ]
                      }),
                      fxPreview ? jsxs('div', {
                        className: 'am-info-banner',
                        style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap', padding: '5px 8px', borderRadius: 'var(--am-radius-ctrl)', border: '1px solid var(--am-accent-border)' },
                        children: [
                          jsx('span', {
                            className: 'am-mono',
                            style: { color: 'var(--am-text)' },
                            children: tr('prFxFetchedBanner', lang, { rate: fxPreview.usdToCny, source: fxPreview.sourceLabel || fxPreview.source })
                          }),
                          jsxs('div', {
                            style: { display: 'flex', gap: 4 },
                            children: [
                              jsx('button', {
                                type: 'button',
                                className: 'am-btn active',
                                disabled: fxSyncLoading,
                                onClick: handleApplyFxPreview,
                                children: pricingChangeCount > 0 ? tr('prFxStageToDraft', lang) : tr('prFxApplyNow', lang)
                              }),
                              jsx('button', {
                                type: 'button',
                                className: 'am-btn',
                                onClick: () => setFxPreview(null),
                                children: tr('prCancelBtn', lang)
                              })
                            ]
                          })
                        ]
                      }) : null
                    ]
                  }),

                  // Card 2: Channel Multipliers
                  jsxs('div', {
                    className: 'am-pr-card',
                    children: [
                      jsxs('div', {
                        className: 'am-pr-card-head',
                        children: [
                          jsx('div', { className: 'am-ptitle', children: tr('prChCardTitle', lang) }),
                          jsxs('div', {
                            style: { display: 'flex', gap: 4, flexShrink: 0, flexWrap: 'nowrap' },
                            children: [
                              allChannelEntries.length > primaryChannels.length ? jsx('button', {
                                type: 'button',
                                className: 'am-btn',
                                onClick: () => setPrExpandChannels(v => !v),
                                children: prExpandChannels ? tr('prChCollapse', lang) : tr('prChExpandAll', lang, { n: allChannelEntries.length })
                              }) : null,
                              jsx('button', {
                                type: 'button',
                                className: `am-btn ${showAddChannel ? 'active' : ''}`,
                                onClick: () => setShowAddChannel(v => !v),
                                children: tr('prChAddBtn', lang)
                              }),
                              jsx('button', {
                                type: 'button',
                                className: 'am-btn',
                                onClick: handleResetAllChannelsDraft,
                                children: tr('prChResetAll', lang)
                              })
                            ]
                          })
                        ]
                      }),
                      jsx('div', { className: 'am-pr-card-sub', children: tr('prChHelpText', lang) }),
                      showAddChannel ? jsxs('div', {
                        style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
                        children: [
                          jsx('input', {
                            className: 'am-input',
                            style: { width: 150 },
                            placeholder: tr('prChNamePh', lang),
                            value: newChannelDraft.name,
                            onChange: e => setNewChannelDraft(prev => ({ ...prev, name: e.target.value }))
                          }),
                          jsx('input', {
                            className: 'am-rinput',
                            type: 'number',
                            step: '0.05',
                            min: '0',
                            max: '100',
                            value: newChannelDraft.mult,
                            onChange: e => setNewChannelDraft(prev => ({ ...prev, mult: e.target.value }))
                          }),
                          jsx('button', { type: 'button', className: 'am-btn active', onClick: handleAddChannel, children: tr('prChAddBtn', lang) }),
                          jsx('button', { type: 'button', className: 'am-btn', onClick: () => setShowAddChannel(false), children: tr('prCancelBtn', lang) })
                        ]
                      }) : null,
                      jsx('div', {
                        className: 'am-pr-ch-grid',
                        children: visibleChannels.map(([ch, mv]) => {
                          const isCustomCh = !builtinChSet.has(ch)
                          const isObs = observedChSet.has(ch)
                          const isMod = Math.abs(Number(mv) - 1) > 1e-6 || isCustomCh
                          return jsxs('span', {
                            className: `am-pr-ch-pill ${isMod ? 'is-modified' : (isObs ? 'is-observed' : '')}`,
                            title: isObs ? tr('prChObservedTip', lang) : undefined,
                            children: [
                              isObs ? jsx('span', { className: 'am-dot am-dot-o' }) : null,
                              jsx('span', { children: ch }),
                              jsx('input', {
                                className: 'am-rinput',
                                type: 'number',
                                step: '0.05',
                                min: '0',
                                max: '100',
                                'aria-label': `${ch} ${tr('prChCardTitle', lang)}`,
                                value: mv,
                                onChange: e => {
                                  const val = e.target.value
                                  setPricingCfg(prev => ({
                                    ...prev,
                                    channelMultipliers: { ...prev.channelMultipliers, [ch]: val }
                                  }))
                                }
                              }),
                              isCustomCh ? jsx('button', {
                                type: 'button',
                                className: 'am-pr-ch-del',
                                title: tr('prRowDeleteTip', lang),
                                onClick: () => handleDeleteChannel(ch),
                                children: '×'
                              }) : null
                            ]
                          }, ch)
                        })
                      })
                    ]
                  })
                ]
              }),

              // UNMATCHED MODELS DISCOVERY BANNER
              unmatchedList.length > 0 ? jsxs('div', {
                className: 'am-pr-unmatched',
                children: [
                  jsx('span', { className: 'am-mono am-amber', style: { fontWeight: 600 }, children: tr('prUnmatchedBanner', lang, { n: unmatchedList.length }) }),
                  ...unmatchedList.slice(0, 8).map(u =>
                    jsxs('button', {
                      type: 'button',
                      className: 'am-pr-unmatched-chip',
                      onClick: () => handlePrefillUnmatched(u),
                      children: [
                        jsx('strong', { children: u.canonicalModel }),
                        jsx('span', { className: 'am-mono', children: `${formatCount(u.calls)}c · ${formatCount(u.tokens, { unit: 'tok' })}` })
                      ]
                    }, u.canonicalModel)
                  )
                ]
              }) : null,

              // TOOLBAR: SEARCH + VENDOR + VIEW FILTERS + SORT + ACTIONS
              jsxs('div', {
                className: 'am-pr-toolbar',
                children: [
                  jsxs('div', {
                    className: 'am-pr-toolbar-left',
                    children: [
                      jsxs('div', {
                        className: 'am-pr-search-wrap',
                        children: [
                          jsx('input', {
                            ref: pricingSearchRef,
                            className: 'am-input',
                            type: 'text',
                            'aria-label': tr('prSearchPh', lang),
                            placeholder: tr('prSearchPh', lang),
                            value: prSearch,
                            onChange: e => setPrSearch(e.target.value)
                          }),
                          prSearch ? jsx('button', {
                            type: 'button',
                            className: 'am-pr-search-clr',
                            'aria-label': tr('dismissBtn', lang),
                            onClick: () => setPrSearch(''),
                            children: '×'
                          }) : null
                        ]
                      }),
                      jsxs('select', {
                        className: 'am-select',
                        'aria-label': tr('ariaFilterVendor', lang),
                        value: prVendor,
                        onChange: e => setPrVendor(e.target.value),
                        children: [
                          jsx('option', { value: '', children: tr('prVendorAll', lang, { n: pricingViewData.counts.all }) }),
                          ...pricingViewData.vendors.map(([vName, cnt]) =>
                            jsx('option', { value: vName, children: `${vName} (${cnt})` }, vName)
                          )
                        ]
                      }),
                      jsx('div', {
                        className: 'am-ftabs',
                        role: 'tablist',
                        children: [
                          ['all', tr('prFilterAll', lang, { n: pricingViewData.counts.all })],
                          ['used', tr('prFilterUsed', lang, { n: pricingViewData.counts.used })],
                          ['custom', tr('prFilterCustom', lang, { n: pricingViewData.counts.custom })],
                        ].map(([fid, label]) =>
                          jsx('button', {
                            type: 'button',
                            role: 'tab',
                            'aria-selected': prFilterMode === fid,
                            className: prFilterMode === fid ? 'active' : '',
                            onClick: () => setPrFilterMode(fid),
                            children: label
                          }, fid)
                        )
                      }),
                      jsxs('select', {
                        className: 'am-select',
                        'aria-label': tr('prSortUsage', lang),
                        value: prSort.key,
                        onChange: e => {
                          const k = e.target.value
                          const defaultAsc = k === 'model' || k === 'provider'
                          setPrSort({ key: k, dir: defaultAsc ? 'asc' : 'desc' })
                        },
                        children: [
                          jsx('option', { value: 'usage', children: tr('prSortUsage', lang) }),
                          jsx('option', { value: 'model', children: tr('prSortModel', lang) }),
                          jsx('option', { value: 'provider', children: tr('prSortVendor', lang) }),
                          jsx('option', { value: 'input', children: tr('prSortInput', lang) }),
                          jsx('option', { value: 'output', children: tr('prSortOutput', lang) }),
                          jsx('option', { value: 'cacheRead', children: tr('prSortCacheRead', lang) }),
                          jsx('option', { value: 'cacheWrite', children: tr('prSortCacheWrite', lang) }),
                        ]
                      })
                    ]
                  }),
                  jsxs('div', {
                    className: 'am-pr-toolbar-right',
                    children: [
                      jsx('button', {
                        type: 'button',
                        className: `am-btn ${showCnySub ? 'active' : ''}`,
                        onClick: () => setPrShowCnyOverride(!showCnySub),
                        children: tr('prShowCnySub', lang)
                      }),
                      jsx('button', {
                        type: 'button',
                        className: `am-btn ${showAddModel ? 'active' : ''}`,
                        onClick: () => setShowAddModel(v => !v),
                        children: tr('prAddModelToggle', lang)
                      }),
                      jsx('button', {
                        type: 'button',
                        className: 'am-btn active',
                        onClick: () => {
                          setSyncErr('')
                          setSyncPreview(null)
                          setSyncSelected(new Set())
                          setSyncOverwriteLocked(false)
                          setSyncModalOpen(true)
                        },
                        children: tr('prSyncCatalogBtn', lang)
                      }),
                      jsx('button', { type: 'button', className: 'am-btn', onClick: handleExportPricing, children: tr('prExportBtn', lang) }),
                      jsx('button', {
                        type: 'button',
                        className: 'am-btn',
                        onClick: () => {
                          setImportErr('')
                          setImportModalOpen(true)
                        },
                        children: tr('prImportBtn', lang)
                      }),
                      confirmResetAll
                        ? jsxs('div', {
                            style: { display: 'inline-flex', gap: 4 },
                            children: [
                              jsx('button', {
                                type: 'button',
                                className: 'am-btn',
                                style: { borderColor: 'var(--am-red-border)', color: 'var(--am-red)', background: 'var(--am-red-soft)' },
                                disabled: pricingSaving,
                                onClick: handleResetAllPricing,
                                children: tr('prResetAllConfirm', lang)
                              }),
                              jsx('button', {
                                type: 'button',
                                className: 'am-btn',
                                onClick: () => setConfirmResetAll(false),
                                children: tr('prCancelBtn', lang)
                              })
                            ]
                          })
                        : jsx('button', {
                            type: 'button',
                            className: 'am-btn',
                            onClick: () => setConfirmResetAll(true),
                            children: tr('prResetAllBtn', lang)
                          })
                    ]
                  })
                ]
              }),

              // STRUCTURED ADD / OVERRIDE CUSTOM MODEL DRAWER
              showAddModel ? jsxs('div', {
                className: 'am-pr-card',
                children: [
                  jsxs('div', {
                    className: 'am-pr-card-head',
                    children: [
                      jsx('div', { className: 'am-ptitle', children: tr('prAddCardTitle', lang) }),
                      jsx('span', { className: 'am-mono', children: tr('prAddHint', lang) })
                    ]
                  }),
                  jsxs('div', {
                    className: 'am-pr-add-grid',
                    children: [
                      jsxs('div', {
                        className: 'am-field',
                        children: [
                          jsx('label', { className: 'am-field-label', htmlFor: 'am-add-model-key', children: tr('prFieldModelKey', lang) }),
                          jsx('input', {
                            id: 'am-add-model-key',
                            className: 'am-field-input',
                            placeholder: 'e.g. qwen3-max',
                            value: newModelDraft.key,
                            onChange: e => setNewModelDraft(prev => ({ ...prev, key: e.target.value }))
                          })
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-field',
                        children: [
                          jsx('label', { className: 'am-field-label', htmlFor: 'am-add-model-vendor', children: tr('prFieldVendor', lang) }),
                          jsx('input', {
                            id: 'am-add-model-vendor',
                            className: 'am-field-input',
                            placeholder: 'e.g. Qwen',
                            value: newModelDraft.provider,
                            onChange: e => setNewModelDraft(prev => ({ ...prev, provider: e.target.value }))
                          })
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-field',
                        style: { gridColumn: 'span 2' },
                        children: [
                          jsx('label', { className: 'am-field-label', htmlFor: 'am-add-model-note', children: tr('prFieldNote', lang) }),
                          jsx('input', {
                            id: 'am-add-model-note',
                            className: 'am-field-input',
                            placeholder: 'e.g. Custom official / proxy list price',
                            value: newModelDraft.note,
                            onChange: e => setNewModelDraft(prev => ({ ...prev, note: e.target.value }))
                          })
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-field',
                        children: [
                          jsx('label', { className: 'am-field-label', htmlFor: 'am-add-model-input', children: tr('prFieldInput', lang) }),
                          jsx('input', {
                            id: 'am-add-model-input',
                            className: 'am-field-input',
                            type: 'number',
                            step: '0.01',
                            min: '0',
                            value: newModelDraft.input,
                            onChange: e => setNewModelDraft(prev => ({ ...prev, input: e.target.value }))
                          })
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-field',
                        children: [
                          jsx('label', { className: 'am-field-label', htmlFor: 'am-add-model-output', children: tr('prFieldOutput', lang) }),
                          jsx('input', {
                            id: 'am-add-model-output',
                            className: 'am-field-input',
                            type: 'number',
                            step: '0.01',
                            min: '0',
                            value: newModelDraft.output,
                            onChange: e => setNewModelDraft(prev => ({ ...prev, output: e.target.value }))
                          })
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-field',
                        children: [
                          jsx('label', { className: 'am-field-label', htmlFor: 'am-add-model-cr', children: tr('prFieldCacheRead', lang) }),
                          jsx('input', {
                            id: 'am-add-model-cr',
                            className: 'am-field-input',
                            type: 'number',
                            step: '0.001',
                            min: '0',
                            value: newModelDraft.cacheRead,
                            onChange: e => setNewModelDraft(prev => ({ ...prev, cacheRead: e.target.value }))
                          })
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-field',
                        children: [
                          jsx('label', { className: 'am-field-label', htmlFor: 'am-add-model-cw', children: tr('prFieldCacheWrite', lang) }),
                          jsx('input', {
                            id: 'am-add-model-cw',
                            className: 'am-field-input',
                            type: 'number',
                            step: '0.01',
                            min: '0',
                            value: newModelDraft.cacheWrite,
                            onChange: e => setNewModelDraft(prev => ({ ...prev, cacheWrite: e.target.value }))
                          })
                        ]
                      })
                    ]
                  }),
                  jsxs('div', {
                    style: { display: 'flex', justifyContent: 'flex-end', gap: 6 },
                    children: [
                      jsx('button', { type: 'button', className: 'am-btn', onClick: () => setShowAddModel(false), children: tr('prCancelBtn', lang) }),
                      jsx('button', { type: 'button', className: 'am-btn active', onClick: handleAddCustomModel, children: tr('prAddConfirmBtn', lang) })
                    ]
                  })
                ]
              }) : null,

              // STICKY-HEADER SORTABLE MODEL PRICING TABLE (Memoized rows; stable order while typing)
              jsx('div', {
                className: 'am-pr-table-wrap',
                children: pricingViewData.keys.length === 0
                  ? jsxs('div', {
                      className: 'am-state-box compact',
                      style: { padding: '28px 16px' },
                      children: [
                        jsx('div', { className: 'am-state-msg', children: tr('prEmptyMatch', lang) }),
                        jsx('button', {
                          type: 'button',
                          className: 'am-btn',
                          onClick: () => {
                            setPrSearch('')
                            setPrVendor('')
                            setPrFilterMode('all')
                          },
                          children: tr('resetFilters', lang)
                        })
                      ]
                    })
                  : (() => {
                      const ariaSortFor = (colKey) => prSort.key === colKey ? (prSort.dir === 'asc' ? 'ascending' : 'descending') : 'none'
                      const dirtySet = activeDiff.dirtyModelSet || new Set([...(activeDiff.dirtyModels || []), ...(activeDiff.resetModels || [])])
                      const usageMap = pricingCfg.usageStats?.byModel || {}
                      const metaMap = pricingCfg.modelMeta || {}
                      const defaultMeta = { origin: 'custom', isBuiltin: false, sourceUrl: '' }
                      return jsxs('table', {
                        className: 'am-table',
                        children: [
                          jsx('thead', {
                            children: jsxs('tr', {
                              children: [
                                ...[
                                  ['model', tr('thCanonicalModel', lang), ''],
                                  ['provider', tr('thVendor', lang), ''],
                                  ['usage', tr('thUsage', lang), 'am-num '],
                                  ['input', tr('thInputRate', lang), 'am-num '],
                                  ['output', tr('thOutputRate', lang), 'am-num '],
                                  ['cacheRead', tr('thCacheRead', lang), 'am-num '],
                                  ['cacheWrite', tr('thCacheWrite', lang), 'am-num '],
                                ].map(([colKey, colLabel, numCls]) =>
                                  jsx('th', {
                                    className: `${numCls}am-th-sort ${prSort.key === colKey ? 'active' : ''}`,
                                    'aria-sort': ariaSortFor(colKey),
                                    children: jsx('button', {
                                      type: 'button',
                                      className: 'am-th-sort-btn',
                                      onClick: () => togglePricingSort(colKey),
                                      children: `${colLabel}${sortArrow(colKey)}`
                                    })
                                  }, colKey)
                                ),
                                jsx('th', { children: tr('thNote', lang) }),
                                jsx('th', { className: 'am-num', children: tr('thRowActions', lang) })
                              ]
                            })
                          }),
                          jsx('tbody', {
                            children: pricingViewData.keys.map(mk => {
                              const m = pricingCfg.models?.[mk]
                              if (!m) return null
                              const meta = metaMap[mk] || defaultMeta
                              const usage = usageMap[mk] || null
                              return jsx(PricingModelRow, {
                                mk,
                                model: m,
                                meta,
                                usage,
                                isDirty: dirtySet.has(mk),
                                provider: String(m.provider || 'Other'),
                                currency,
                                effectiveFx,
                                showCnySub,
                                themeMode,
                                lang,
                                onFieldChange: handleModelFieldChange,
                                onResetModel: handleResetSingleModel,
                                onDeleteModel: handleDeleteSingleModel,
                                onOpenExternal: handleOpenExternal,
                              }, mk)
                            })
                          })
                        ]
                      })
                    })()
              }),

              // FOOTER SUMMARY
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '0 2px' },
                children: [
                  jsx('span', {
                    className: 'am-mono',
                    children: tr('prFooterSummary', lang, { shown: pricingViewData.keys.length, total: pricingViewData.counts.all })
                  }),
                  pricingCfg.syncMeta?.source ? jsx('span', {
                    className: 'am-mono',
                    children: tr('prSyncMetaLabel', lang, {
                      source: pricingCfg.syncMeta.source,
                      count: pricingCfg.syncMeta.modelCount || 0,
                      date: (pricingCfg.syncMeta.updatedAt || '').slice(0, 10),
                    })
                  }) : null
                ]
              })
            ]
          })
        })()
  )
}

// === module: ui-src/06f-modals.js ===
// ---------------------------------------------------------------------------
// Accessible Modals (Session Detail, Catalog Sync Diff, JSON Import, Unsaved Guard)
// ---------------------------------------------------------------------------
const SYNC_RATE_EPS = 1e-6
const SYNC_RATE_FIELDS = [
  { key: 'input', tag: 'In', deltaKey: 'inputDeltaPct' },
  { key: 'output', tag: 'Out', deltaKey: 'outputDeltaPct' },
  { key: 'cacheRead', tag: 'CR', deltaKey: 'cacheReadDeltaPct' },
  { key: 'cacheWrite', tag: 'CW', deltaKey: 'cacheWriteDeltaPct' },
]

function toFiniteRate(val) {
  if (val === null || val === undefined || val === '') return null
  const n = Number(val)
  return Number.isFinite(n) ? n : null
}

function fmtSyncRate(val) {
  const n = toFiniteRate(val)
  if (n === null) return '—'
  const normalized = Math.abs(n) < 1e-12 ? 0 : n
  const sign = normalized < 0 ? '-' : ''
  const fixed = Math.abs(normalized).toFixed(6).replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '')
  return `${sign}$${fixed}`
}

function isSyncRateChanged(oldVal, newVal) {
  const o = toFiniteRate(oldVal)
  const n = toFiniteRate(newVal)
  return o !== null && n !== null && Math.abs(n - o) > SYNC_RATE_EPS
}

function buildSyncDiffSummary(item) {
  const c = item.current
  const p = item.proposed || {}
  if (!c) {
    return { isNew: true, changes: [], tooltip: '' }
  }
  const changes = []
  const tipLines = []
  for (const { key, tag, deltaKey } of SYNC_RATE_FIELDS) {
    const oldVal = toFiniteRate(c[key])
    const newVal = toFiniteRate(p[key])
    const changed = oldVal !== null && newVal !== null && Math.abs(newVal - oldVal) > SYNC_RATE_EPS
    if (!changed) {
      const displayVal = newVal !== null ? newVal : oldVal
      tipLines.push(`${tag}: ${fmtSyncRate(displayVal)}`)
      continue
    }
    const isUp = newVal > oldVal
    const cls = isUp ? 'am-red' : 'am-green'
    const rawDelta = item[deltaKey]
    let deltaPct = null
    if ((rawDelta === undefined || rawDelta === null) && oldVal > 0) {
      deltaPct = Math.round(((newVal - oldVal) / oldVal) * 1000) / 10
    } else if (typeof rawDelta === 'number' && Number.isFinite(rawDelta)) {
      deltaPct = Math.round(rawDelta * 10) / 10
    }
    let shortDelta
    if (oldVal <= 0 && newVal > 0) {
      shortDelta = `0→${fmtSyncRate(newVal)}`
    } else if (deltaPct === null) {
      shortDelta = `${fmtSyncRate(oldVal)}→${fmtSyncRate(newVal)}`
    } else if (Math.abs(deltaPct) < 1e-9) {
      shortDelta = '~0%'
    } else {
      const pctText = Number.isInteger(deltaPct) ? String(deltaPct) : String(Number(deltaPct.toFixed(1)))
      shortDelta = `${deltaPct > 0 ? '+' : ''}${pctText}%`
    }
    changes.push({
      key,
      tag,
      cls,
      text: `${tag} ${shortDelta}`,
    })
    tipLines.push(`${tag}: ${fmtSyncRate(oldVal)} → ${fmtSyncRate(newVal)} (${shortDelta})`)
  }
  return {
    isNew: false,
    changes,
    tooltip: tipLines.join('\n'),
  }
}

const SyncDiffRow = memo(function SyncDiffRow({ item, checked, disabledLocked, lang, onToggle }) {
  const p = item.proposed || {}
  const c = item.current
  const summary = buildSyncDiffSummary(item)
  const rowClass = `am-pr-diff-tr${disabledLocked ? ' is-disabled' : (!checked ? '' : ' is-selected')}`

  const renderRateCell = ({ key }) => {
    if (!c) {
      return jsx('td', {
        className: 'am-num',
        children: jsx('span', { className: 'am-pr-diff-rate-plain', children: fmtSyncRate(p[key]) })
      }, key)
    }
    if (isSyncRateChanged(c[key], p[key])) {
      const isUp = Number(p[key]) > Number(c[key])
      return jsx('td', {
        className: 'am-num',
        children: jsxs('div', {
          className: 'am-pr-diff-cell-chg',
          children: [
            jsx('span', { className: 'am-pr-diff-old', children: fmtSyncRate(c[key]) }),
            jsx('span', { className: `am-pr-diff-new ${isUp ? 'am-red' : 'am-green'}`, children: `→ ${fmtSyncRate(p[key])}` })
          ]
        })
      }, key)
    }
    const unchangedVal = toFiniteRate(p[key]) !== null ? p[key] : c[key]
    return jsx('td', {
      className: 'am-num',
      children: jsx('span', { className: 'am-pr-diff-unchanged', children: fmtSyncRate(unchangedVal) })
    }, key)
  }

  const renderChangeCell = () => {
    if (summary.isNew) {
      return jsx('td', {
        className: 'am-num',
        children: jsx('span', { className: 'am-chip am-chip-ok', children: tr('prSyncNewBadge', lang) })
      })
    }
    if (summary.changes.length === 0) {
      return jsx('td', {
        className: 'am-num',
        title: summary.tooltip || undefined,
        children: jsx('span', { className: 'am-pr-diff-unchanged', children: '—' })
      })
    }
    if (summary.changes.length === 1) {
      const only = summary.changes[0]
      return jsx('td', {
        className: 'am-num',
        title: summary.tooltip || undefined,
        children: jsx('span', { className: `am-pr-diff-chg-main ${only.cls}`, children: only.text })
      })
    }
    const primary = summary.changes[0]
    const secondary = summary.changes[1]
    const extraCount = summary.changes.length - 2
    return jsx('td', {
      className: 'am-num',
      title: summary.tooltip || undefined,
      children: jsxs('div', {
        className: 'am-pr-diff-chg-stack',
        children: [
          jsx('span', { className: `am-pr-diff-chg-main ${primary.cls}`, children: primary.text }),
          jsxs('span', {
            className: 'am-pr-diff-chg-sub',
            children: [
              jsx('span', { className: secondary.cls, children: secondary.text }),
              extraCount > 0 ? jsx('span', { className: 'am-pr-diff-chg-more', children: `+${extraCount}` }) : null
            ]
          })
        ]
      })
    })
  }

  return jsxs('tr', {
    className: rowClass,
    title: disabledLocked ? tr('prSyncLockedDisabledTip', lang) : undefined,
    onClick: e => {
      if (disabledLocked) return
      if (e.target && typeof e.target.closest === 'function' && e.target.closest('input, button, a, label')) return
      const sel = typeof window !== 'undefined' && typeof window.getSelection === 'function' ? String(window.getSelection() || '') : ''
      if (sel.length > 0) return
      onToggle(item.key, !checked)
    },
    children: [
      jsx('td', {
        className: 'am-pr-diff-chk-cell',
        children: jsx('input', {
          type: 'checkbox',
          'aria-label': item.key,
          disabled: disabledLocked,
          checked: disabledLocked ? false : checked,
          onChange: e => {
            if (disabledLocked) return
            onToggle(item.key, e.target.checked)
          }
        })
      }),
      jsx('td', {
        children: jsxs('div', {
          className: 'am-pr-diff-model-cell',
          title: item.key,
          children: [
            jsx('strong', { className: 'am-ellipsis', children: item.key }),
            item.locked ? jsx('span', { className: 'am-chip am-pr-diff-locked-chip', children: tr('prBadgeOverride', lang) }) : null,
            item.isUnmatched ? jsx('span', { className: 'am-chip am-chip-warn', children: tr('prSyncUnmatchedBadge', lang) }) : null,
            item.isUsed && !item.isUnmatched ? jsx('span', { className: 'am-chip am-chip-ok', children: tr('prSyncUsedBadge', lang) }) : null
          ]
        })
      }),
      jsx('td', {
        children: jsx('span', { className: 'am-chip am-ellipsis', title: item.provider, children: item.provider })
      }),
      ...SYNC_RATE_FIELDS.map(renderRateCell),
      renderChangeCell()
    ]
  })
})

function formatSessionTokenBreakdown(lang, inTok, cacheReadTok, cacheWriteTok, outTok, reasTok) {
  const cachePart = formatCount(cacheReadTok || 0) + (
    Number(cacheWriteTok || 0) > 0
      ? tr('sessCacheWritePart', lang, { writeTok: formatCount(cacheWriteTok) })
      : ''
  )
  const outPart = formatCount(outTok || 0) + (
    Number(reasTok || 0) > 0
      ? tr('sessReasoningSubPart', lang, { reasTok: formatCount(reasTok) })
      : ''
  )
  return tr('sessTokenBreakdown', lang, {
    inTok: formatCount(inTok || 0),
    cacheTok: cachePart,
    outTok: outPart,
  })
}

function SessionDetailModal({
  currency,
  lang,
  fx,
  sessionModal,
  setSessionModal,
  openSessionSafe,
  openSessionModal,
}) {
  const rawData = sessionModal?.data || null
  const isFilteredResponse = rawData?.scope === 'filtered'
  const activeScope = (isFilteredResponse && sessionModal?.viewScope !== 'all') ? 'filtered' : 'all'
  const viewData = (activeScope === 'all' && rawData?.allTime) ? rawData.allTime : rawData
  const modalTitleText = sanitizeDisplayTitle(rawData?.title || '')
  const showSubtitle = Boolean(modalTitleText && modalTitleText !== sessionModal?.sessionId)
  const connList = rawData?.connectorCalls || []
  const connTotal = Number(rawData?.totalConnectorCalls ?? connList.length)
  const anomalyCount = Number(viewData?.reasoningAnomalyCount || 0)
  const taskRows = viewData?.tasks || []
  const totalTaskRows = Number(viewData?.totalTaskRows ?? taskRows.length)
  const setModalScope = (nextScope) => {
    if (typeof setSessionModal === 'function') {
      setSessionModal(prev => (prev ? { ...prev, viewScope: nextScope } : prev))
    }
  }

  return jsx(DialogShell, {
    open: Boolean(sessionModal),
    onClose: () => setSessionModal(null),
    titleId: 'am-session-modal-title',
    children: sessionModal ? jsxs(React.Fragment, {
      children: [
        jsxs('div', {
          style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingBottom: 10, marginBottom: 10, borderBottom: '1px solid var(--am-border)' },
          children: [
            jsxs('div', {
              style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexWrap: 'wrap' },
              children: [
                jsx('strong', { id: 'am-session-modal-title', className: 'am-mono am-ellipsis', children: `${tr('sessionDetailTitle', lang)} · ${sessionModal.sessionId}` }),
                sessionModal.agent ? jsx('span', { className: 'am-chip', children: extractProfileParam(sessionModal.agent) || sessionModal.agent }) : null,
                isFilteredResponse && rawData?.windowClipped ? jsxs('div', {
                  className: 'am-ftabs',
                  role: 'tablist',
                  children: [
                    jsx('button', {
                      type: 'button',
                      role: 'tab',
                      'aria-selected': activeScope === 'filtered',
                      className: activeScope === 'filtered' ? 'active' : '',
                      onClick: () => setModalScope('filtered'),
                      children: tr('sessScopeFiltered', lang),
                    }, 'filtered'),
                    jsx('button', {
                      type: 'button',
                      role: 'tab',
                      'aria-selected': activeScope === 'all',
                      className: activeScope === 'all' ? 'active' : '',
                      onClick: () => setModalScope('all'),
                      children: tr('sessScopeAllTime', lang),
                    }, 'all'),
                  ]
                }) : (rawData ? jsx('span', { className: 'am-chip', children: tr(activeScope === 'filtered' ? 'sessScopeFiltered' : 'sessScopeAllTime', lang) }) : null)
              ]
            }),
            jsxs('div', {
              style: { display: 'flex', gap: 6, flexShrink: 0 },
              children: [
                jsx('button', { type: 'button', className: 'am-btn active', onClick: () => openSessionSafe(sessionModal.sessionId, sessionModal.agent), children: tr('openInHermes', lang) }),
                jsx('button', { type: 'button', className: 'am-btn', onClick: () => setSessionModal(null), children: tr('closeBtn', lang) })
              ]
            })
          ]
        }),
        sessionModal.loading
          ? jsx(PanelState, { status: 'loading', compact: true, lang })
          : sessionModal.error
            ? jsx(PanelState, { status: 'error', compact: true, error: sessionModal.error, onRetry: () => openSessionModal(sessionModal.sessionId, sessionModal.agent, sessionModal.opts), lang })
            : jsxs('div', {
                style: { display: 'flex', flexDirection: 'column', gap: 10 },
                children: [
                  showSubtitle ? jsx('div', { className: 'am-ellipsis', style: { fontSize: 12, fontWeight: 600, color: 'var(--am-text)' }, title: modalTitleText, children: modalTitleText }) : null,
                  sessionModal.opts?.contextNote === 'workflow' ? jsx('div', {
                    className: 'am-bar am-info-banner',
                    children: jsx('span', { className: 'am-mono', style: { color: 'var(--am-text-2)' }, children: tr('sessWorkflowScopeNote', lang) })
                  }) : null,
                  jsxs('div', {
                    className: 'am-bar',
                    style: { flexWrap: 'wrap' },
                    children: [
                      jsx('span', { className: 'am-mono', children: jsxs(React.Fragment, { children: [tr('directCost', lang) + ' ', jsx('strong', { className: 'am-orange', children: formatMoney(viewData?.totalCostUsd, currency, fx) })] }) }),
                      jsx('span', {
                        className: 'am-mono',
                        children: jsxs(React.Fragment, {
                          children: [
                            tr('totalTokens', lang) + ' ',
                            jsx('strong', { children: formatCount(viewData?.totalTokens || 0, { unit: 'tok' }) }),
                            ` (${formatCount(viewData?.totalApiCalls || 0)}c · ${formatSessionTokenBreakdown(
                              lang,
                              viewData?.totalInputTokens,
                              viewData?.totalCacheReadTokens,
                              viewData?.totalCacheWriteTokens,
                              viewData?.totalOutputTokens,
                              viewData?.totalReasoningTokens
                            )})`
                          ]
                        })
                      }),
                      jsx('span', {
                        className: 'am-mono',
                        title: tr('cacheSavingsEstTip', lang),
                        children: jsxs(React.Fragment, { children: [tr('cacheSaved', lang) + ' ', jsx('strong', { className: 'am-green', children: formatMoney(viewData?.totalCacheSavingsUsd, currency, fx) })] })
                      }),
                      anomalyCount > 0 ? jsx('span', {
                        className: 'am-chip am-chip-warn',
                        title: tr('sessReasoningAnomalyTip', lang),
                        children: tr('sessReasoningAnomalyBadge', lang),
                      }) : null
                    ]
                  }),
                  jsxs('div', {
                    className: 'am-modal-grid',
                    children: [
                      jsxs('div', {
                        className: 'am-panel',
                        style: { maxHeight: 320 },
                        children: [
                          jsx('div', {
                            className: 'am-ptitle',
                            style: { marginBottom: 6 },
                            children: `${tr('modelCallsTitle', lang)} (${tr('sessGroupsCallsMeta', lang, {
                              groups: totalTaskRows > taskRows.length ? `${taskRows.length}/${totalTaskRows}` : totalTaskRows,
                              calls: formatCount(viewData?.totalApiCalls || 0),
                            })})`
                          }),
                          jsx('div', {
                            className: 'am-scroll',
                            style: { fontFamily: 'var(--am-mono)', fontSize: 10 },
                            children: taskRows.length > 0
                              ? taskRows.map(t => {
                                  const isAux = t.recordKind === 'aux' || Boolean(t.taskTag)
                                  const kindTag = isAux ? `aux:${t.taskTag || 'aux'}` : tr('sessMainLoopTag', lang)
                                  const strippedTitle = isAux
                                    ? String(t.title || '').replace(/^\[aux:[^\]]+\]\s*/i, '')
                                    : String(t.title || '')
                                  const cleanRowTitle = sanitizeDisplayTitle(strippedTitle)
                                  return jsxs('div', {
                                    style: { display: 'flex', flexDirection: 'column', gap: 2, padding: '4px 0', borderBottom: '1px solid var(--am-row-divider)' },
                                    children: [
                                      jsxs('div', {
                                        style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
                                        children: [
                                          jsxs('span', {
                                            className: 'am-ellipsis',
                                            style: { display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0 },
                                            children: [
                                              jsx('span', { className: 'am-chip', style: { flexShrink: 0 }, children: kindTag }),
                                              t.reasoningAnomaly ? jsx('span', { className: 'am-chip am-chip-warn', style: { flexShrink: 0 }, title: tr('sessReasoningAnomalyTip', lang), children: tr('sessReasoningAnomalyBadge', lang) }) : null,
                                              jsx('span', { className: 'am-ellipsis', children: `${fmtTime(t.ts, true)} [${t.canonicalModel || t.model}] ${cleanRowTitle}` })
                                            ]
                                          }),
                                          jsx('span', { className: 'am-orange', style: { flexShrink: 0, whiteSpace: 'nowrap' }, children: `${formatMoney(t.costUsd, currency, fx)} · ${formatCount(t.tokens, { unit: 'tok' })}` })
                                        ]
                                      }),
                                      jsxs('div', {
                                        style: { display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 9, color: 'var(--am-text-dim)' },
                                        children: [
                                          jsx('span', { className: 'am-ellipsis', children: t.detail || '' }),
                                          jsx('span', {
                                            style: { flexShrink: 0, whiteSpace: 'nowrap' },
                                            children: formatSessionTokenBreakdown(
                                              lang,
                                              t.inputTokens,
                                              t.cacheReadTokens,
                                              t.cacheWriteTokens,
                                              t.outputTokens,
                                              t.reasoningTokens
                                            )
                                          })
                                        ]
                                      })
                                    ]
                                  }, t.id)
                                })
                              : jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('noModelCalls', lang), lang })
                          })
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-panel',
                        style: { maxHeight: 320 },
                        children: [
                          jsx('div', { className: 'am-ptitle', style: { marginBottom: 6 }, children: `${tr('toolsTitle', lang)} (${connList.length}${connTotal > connList.length ? ` / ${connTotal}` : ''})` }),
                          jsx('div', {
                            className: 'am-scroll',
                            style: { fontFamily: 'var(--am-mono)', fontSize: 10 },
                            children: connList.length > 0
                              ? connList.map(c => {
                                  const isErr = c.ok === 0 || c.ok === false
                                  return jsxs('div', {
                                    style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, padding: '3px 0', borderBottom: '1px solid var(--am-row-divider)' },
                                    children: [
                                      jsx('span', { className: 'am-ellipsis', children: `${fmtTime(c.ts, true)} · ${c.connector} · ${c.action}` }),
                                      jsxs('span', {
                                        className: 'am-mono',
                                        style: { display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 },
                                        children: [
                                          isErr ? jsx('span', { className: 'am-chip am-chip-err', children: tr('sessToolDeniedTag', lang) }) : null,
                                          `×${c.call_count || 1}`
                                        ]
                                      })
                                    ]
                                  }, c.id)
                                })
                              : jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('noToolCalls', lang), lang })
                          })
                        ]
                      })
                    ]
                  })
                ]
              })
      ]
    }) : null
  })
}

function CatalogSyncModal({
  lang,
  syncModalOpen,
  setSyncModalOpen,
  syncSource,
  setSyncSource,
  syncCustomUrl,
  setSyncCustomUrl,
  syncLoading,
  syncApplying,
  syncErr,
  setSyncErr,
  syncPreview,
  setSyncPreview,
  syncDiffTab,
  setSyncDiffTab,
  syncDiffSearch,
  setSyncDiffSearch,
  syncSelected,
  setSyncSelected,
  syncOverwriteLocked,
  setSyncOverwriteLocked,
  syncVisibleLimit,
  setSyncVisibleLimit,
  pricingChangeCount,
  handleDiscardPricing,
  handlePreviewCatalogSync,
  handleApplyCatalogSync,
  handleToggleSyncSelect,
}) {
  return jsx(DialogShell, {
    open: syncModalOpen,
    onClose: () => setSyncModalOpen(false),
    titleId: 'am-sync-modal-title',
    widthStyle: 'min(1040px, 100%)',
    children: syncModalOpen ? jsxs(React.Fragment, {
      children: [
        jsxs('div', {
          style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 },
          children: [
            jsx('div', { id: 'am-sync-modal-title', className: 'am-ptitle', children: tr('prSyncModalTitle', lang) }),
            jsx('button', { type: 'button', className: 'am-btn', onClick: () => setSyncModalOpen(false), children: tr('closeBtn', lang) })
          ]
        }),
        jsxs('div', {
          style: { display: 'flex', flexDirection: 'column', gap: 10 },
          children: [
            jsxs('div', {
              className: 'am-field',
              children: [
                jsx('label', { className: 'am-field-label', children: tr('prSyncSourceLabel', lang) }),
                jsx('div', {
                  className: 'am-pr-src-grid',
                  role: 'radiogroup',
                  'aria-label': tr('prSyncSourceLabel', lang),
                  children: [
                    ['models_dev', tr('prSrcModelsDev', lang), 'https://models.dev/api.json'],
                    ['openrouter', tr('prSrcOpenRouter', lang), 'https://openrouter.ai/api/v1/models'],
                    ['litellm', tr('prSrcLiteLLM', lang), 'BerriAI/litellm model_prices_and_context_window.json'],
                    ['custom_url', tr('prSrcCustomUrl', lang), tr('prCustomUrlPh', lang)],
                  ].map(([sid, title, desc]) =>
                    jsxs('button', {
                      type: 'button',
                      role: 'radio',
                      'aria-checked': syncSource === sid,
                      className: `am-radio-card ${syncSource === sid ? 'active' : ''}`,
                      onClick: () => {
                        setSyncSource(sid)
                        setSyncPreview(null)
                        setSyncSelected(new Set())
                        setSyncOverwriteLocked(false)
                        setSyncErr('')
                      },
                      children: [
                        jsx('strong', { children: title }),
                        jsx('span', { className: 'am-ellipsis', children: desc })
                      ]
                    }, sid)
                  )
                })
              ]
            }),
            syncSource === 'custom_url' ? jsx('input', {
              className: 'am-field-input',
              'aria-label': tr('prSrcCustomUrl', lang),
              placeholder: tr('prCustomUrlPh', lang),
              value: syncCustomUrl,
              onChange: e => {
                setSyncCustomUrl(e.target.value)
                setSyncPreview(null)
                setSyncSelected(new Set())
                setSyncOverwriteLocked(false)
              }
            }) : null,
            pricingChangeCount > 0 ? jsxs('div', {
              className: 'am-bar am-warn-banner',
              children: [
                jsx('span', { className: 'am-mono am-amber', children: tr('prSyncDirtyWarn', lang, { n: pricingChangeCount }) }),
                jsx('button', { type: 'button', className: 'am-btn', onClick: handleDiscardPricing, children: tr('prDiscardChanges', lang) })
              ]
            }) : null,
            jsxs('div', {
              style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
              children: [
                jsx('button', {
                  type: 'button',
                  className: 'am-btn active',
                  disabled: syncLoading || (syncSource === 'custom_url' && !syncCustomUrl.trim()),
                  onClick: handlePreviewCatalogSync,
                  children: syncLoading ? tr('prSyncPreviewing', lang) : tr('prSyncPreviewBtn', lang)
                }),
                syncPreview?.diff?.summary ? jsx('span', {
                  className: 'am-mono',
                  children: tr('prSyncSummary', lang, {
                    fetched: syncPreview.diff.summary.fetchedCount,
                    updated: syncPreview.diff.summary.updatedCount,
                    added: syncPreview.diff.summary.addedCount,
                    locked: syncPreview.diff.summary.lockedCount,
                    unchanged: syncPreview.diff.summary.unchangedCount,
                  })
                }) : null
              ]
            }),
            syncErr ? jsx('div', {
              className: 'am-bar am-offline',
              children: jsx('span', { className: 'am-mono am-red', children: syncErr })
            }) : null,
            syncPreview?.diff ? (() => {
              const diff = syncPreview.diff
              const tabItems = syncDiffTab === 'updated'
                ? (diff.updated || [])
                : (syncDiffTab === 'added' ? (diff.added || []) : (diff.lockedByUser || []))
              const dq = syncDiffSearch.trim().toLowerCase()
              const shownItems = dq
                ? tabItems.filter(it => `${it.key} ${it.provider}`.toLowerCase().includes(dq))
                : tabItems
              const visibleItems = shownItems.slice(0, syncVisibleLimit)
              const remainingCount = Math.max(0, shownItems.length - visibleItems.length)
              return jsxs('div', {
                style: { display: 'flex', flexDirection: 'column', gap: 8 },
                children: [
                  jsxs('div', {
                    style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
                    children: [
                      jsx('div', {
                        className: 'am-ftabs',
                        role: 'tablist',
                        children: [
                          ['updated', tr('prSyncTabUpdated', lang, { n: (diff.updated || []).length })],
                          ['added', tr('prSyncTabAdded', lang, { n: (diff.added || []).length })],
                          ['locked', tr('prSyncTabLocked', lang, { n: (diff.lockedByUser || []).length })],
                        ].map(([tid, label]) =>
                          jsx('button', {
                            type: 'button',
                            role: 'tab',
                            'aria-selected': syncDiffTab === tid,
                            className: syncDiffTab === tid ? 'active' : '',
                            onClick: () => setSyncDiffTab(tid),
                            children: label
                          }, tid)
                        )
                      }),
                      jsxs('div', {
                        style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
                        children: [
                          jsx('input', {
                            className: 'am-input',
                            style: { width: 170 },
                            'aria-label': tr('prSyncSearchPh', lang),
                            placeholder: tr('prSyncSearchPh', lang),
                            value: syncDiffSearch,
                            onChange: e => setSyncDiffSearch(e.target.value)
                          }),
                          jsx('button', {
                            type: 'button',
                            className: 'am-btn',
                            disabled: syncDiffTab === 'locked' && !syncOverwriteLocked,
                            onClick: () => setSyncSelected(prev => {
                              const next = new Set(prev)
                              shownItems.forEach(it => {
                                if (!it.locked || syncOverwriteLocked) next.add(it.key)
                              })
                              return next
                            }),
                            children: tr('prSyncSelectVisible', lang)
                          }),
                          jsx('button', {
                            type: 'button',
                            className: 'am-btn',
                            onClick: () => setSyncSelected(new Set()),
                            children: tr('prSyncClearSelection', lang)
                          })
                        ]
                      })
                    ]
                  }),
                  jsx('div', {
                    className: 'am-pr-diff-list',
                    children: shownItems.length === 0
                      ? jsx('div', { className: 'am-state-box compact', children: jsx('span', { className: 'am-mono', children: tr('prSyncNoItems', lang) }) })
                      : jsxs('table', {
                          className: 'am-table am-pr-diff-table',
                          children: [
                            jsx('thead', {
                              children: jsxs('tr', {
                                children: [
                                  jsx('th', { scope: 'col', className: 'am-pr-diff-col-chk' }),
                                  jsx('th', { scope: 'col', className: 'am-pr-diff-col-model', children: tr('prSyncThModel', lang) }),
                                  jsx('th', { scope: 'col', className: 'am-pr-diff-col-vendor', children: tr('thVendor', lang) }),
                                  jsx('th', { scope: 'col', className: 'am-num am-pr-diff-col-rate', children: tr('thInputRate', lang) }),
                                  jsx('th', { scope: 'col', className: 'am-num am-pr-diff-col-rate', children: tr('thOutputRate', lang) }),
                                  jsx('th', { scope: 'col', className: 'am-num am-pr-diff-col-rate', children: tr('thCacheRead', lang) }),
                                  jsx('th', { scope: 'col', className: 'am-num am-pr-diff-col-rate', children: tr('thCacheWrite', lang) }),
                                  jsx('th', { scope: 'col', className: 'am-num am-pr-diff-col-chg', children: tr('prSyncThChange', lang) }),
                                ]
                              })
                            }),
                            jsx('tbody', {
                              children: visibleItems.map(it =>
                                jsx(SyncDiffRow, {
                                  item: it,
                                  checked: syncSelected.has(it.key),
                                  disabledLocked: Boolean(it.locked && !syncOverwriteLocked),
                                  lang,
                                  onToggle: handleToggleSyncSelect,
                                }, it.key)
                              )
                            })
                          ]
                        })
                  }),
                  remainingCount > 0 ? jsxs('div', {
                    className: 'am-pr-diff-more',
                    children: [
                      jsx('button', {
                        type: 'button',
                        className: 'am-btn',
                        onClick: () => setSyncVisibleLimit(prev => prev + SYNC_DIFF_PAGE_SIZE),
                        children: tr('prSyncShowMore', lang, { n: Math.min(SYNC_DIFF_PAGE_SIZE, remainingCount), remaining: remainingCount })
                      }),
                      jsx('button', {
                        type: 'button',
                        className: 'am-btn',
                        onClick: () => setSyncVisibleLimit(shownItems.length),
                        children: tr('prSyncShowAll', lang, { total: shownItems.length })
                      })
                    ]
                  }) : null,
                  jsxs('div', {
                    style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
                    children: [
                      jsxs('label', {
                        style: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--am-text-2)', cursor: 'pointer' },
                        children: [
                          jsx('input', {
                            type: 'checkbox',
                            checked: syncOverwriteLocked,
                            onChange: e => {
                              const on = e.target.checked
                              setSyncOverwriteLocked(on)
                              const lockedKeys = (diff.lockedByUser || []).map(x => x.key)
                              setSyncSelected(prev => {
                                const next = new Set(prev)
                                lockedKeys.forEach(k => {
                                  if (on) next.add(k)
                                  else next.delete(k)
                                })
                                return next
                              })
                            }
                          }),
                          jsx('span', { children: tr('prSyncOverwriteLocked', lang) })
                        ]
                      }),
                      jsxs('div', {
                        style: { display: 'flex', gap: 6 },
                        children: [
                          jsx('button', { type: 'button', className: 'am-btn', onClick: () => setSyncModalOpen(false), children: tr('prCancelBtn', lang) }),
                          jsx('button', {
                            type: 'button',
                            className: 'am-btn active',
                            disabled: syncApplying || syncSelected.size === 0 || pricingChangeCount > 0,
                            onClick: handleApplyCatalogSync,
                            children: syncApplying ? tr('prSyncApplying', lang) : tr('prSyncApplyBtn', lang, { n: syncSelected.size })
                          })
                        ]
                      })
                    ]
                  })
                ]
              })
            })() : null
          ]
        })
      ]
    }) : null
  })
}

function PricingImportModal({
  lang,
  importModalOpen,
  setImportModalOpen,
  importText,
  setImportText,
  importErr,
  setImportErr,
  importBusy,
  importFileRef,
  handleImportPricing,
}) {
  return jsx(DialogShell, {
    open: importModalOpen,
    onClose: () => setImportModalOpen(false),
    titleId: 'am-import-modal-title',
    widthStyle: 'min(640px, 100%)',
    children: importModalOpen ? jsxs(React.Fragment, {
      children: [
        jsxs('div', {
          style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 },
          children: [
            jsx('div', { id: 'am-import-modal-title', className: 'am-ptitle', children: tr('prImportModalTitle', lang) }),
            jsx('button', { type: 'button', className: 'am-btn', onClick: () => setImportModalOpen(false), children: tr('closeBtn', lang) })
          ]
        }),
        jsxs('div', {
          style: { display: 'flex', flexDirection: 'column', gap: 10 },
          children: [
            jsx('div', { className: 'am-mono', children: tr('prImportHint', lang) }),
            jsxs('div', {
              style: { display: 'flex', alignItems: 'center', gap: 8 },
              children: [
                jsx('input', {
                  ref: importFileRef,
                  type: 'file',
                  accept: '.json,application/json',
                  style: { display: 'none' },
                  onChange: e => {
                    const file = e.target.files?.[0]
                    if (!file) return
                    const MAX_IMPORT_BYTES = 2 * 1024 * 1024
                    if (file.size > MAX_IMPORT_BYTES) {
                      setImportErr(tr('prImportErrSize', lang))
                      e.target.value = ''
                      return
                    }
                    const reader = new FileReader()
                    reader.onload = () => {
                      setImportText(String(reader.result || ''))
                      setImportErr('')
                    }
                    reader.onerror = () => {
                      setImportErr(tr('prImportErrRead', lang))
                    }
                    reader.readAsText(file)
                    e.target.value = ''
                  }
                }),
                jsx('button', {
                  type: 'button',
                  className: 'am-btn',
                  onClick: () => importFileRef.current?.click(),
                  children: tr('prImportChooseFile', lang)
                })
              ]
            }),
            jsx('textarea', {
              className: 'am-textarea',
              style: { minHeight: 180 },
              spellCheck: false,
              'aria-label': tr('prImportModalTitle', lang),
              placeholder: '{"schemaVersion": 2, "usdToCny": 7, ...}',
              value: importText,
              onChange: e => {
                setImportText(e.target.value)
                setImportErr('')
              }
            }),
            importErr ? jsx('div', {
              className: 'am-bar am-offline',
              children: jsx('span', { className: 'am-mono am-red', children: importErr })
            }) : null,
            jsxs('div', {
              style: { display: 'flex', justifyContent: 'flex-end', gap: 6 },
              children: [
                jsx('button', { type: 'button', className: 'am-btn', onClick: () => setImportModalOpen(false), children: tr('prCancelBtn', lang) }),
                jsx('button', {
                  type: 'button',
                  className: 'am-btn active',
                  disabled: importBusy || !importText.trim(),
                  onClick: handleImportPricing,
                  children: tr('prImportApplyBtn', lang)
                })
              ]
            })
          ]
        })
      ]
    }) : null
  })
}

function UnsavedNavModal({
  lang,
  pendingNavAction,
  setPendingNavAction,
  confirmPendingNavAction,
}) {
  return jsx(DialogShell, {
    open: Boolean(pendingNavAction),
    onClose: () => setPendingNavAction(null),
    titleId: 'am-unsaved-nav-title',
    widthStyle: 'min(440px, 100%)',
    children: pendingNavAction ? jsxs('div', {
      style: { display: 'flex', flexDirection: 'column', gap: 12 },
      children: [
        jsx('div', { id: 'am-unsaved-nav-title', className: 'am-ptitle', children: tr('unsavedNavTitle', lang) }),
        jsx('div', { className: 'am-mono', style: { color: 'var(--am-text-2)', lineHeight: 1.5 }, children: tr('unsavedNavMsg', lang) }),
        jsxs('div', {
          style: { display: 'flex', justifyContent: 'flex-end', gap: 8 },
          children: [
            jsx('button', { type: 'button', className: 'am-btn active', onClick: () => setPendingNavAction(null), children: tr('unsavedNavStay', lang) }),
            jsx('button', {
              type: 'button',
              className: 'am-btn',
              style: { borderColor: 'var(--am-red-border)', color: 'var(--am-red)', background: 'var(--am-red-soft)' },
              onClick: confirmPendingNavAction,
              children: tr('unsavedNavLeave', lang)
            })
          ]
        })
      ]
    }) : null
  })
}

// === module: ui-src/06g-page.js ===
function AgentMonitorPage({ ctx }) {
  const [view, setView] = useState(() => $requestedView.get() || DEFAULT_VIEW) // hud | cost | settings
  const [lastDataView, setLastDataView] = useState(() => ($requestedView.get() === 'cost' ? 'cost' : DEFAULT_VIEW))
  const [costTab, setCostTab] = useState('workflows') // workflows | projects | profiles | sessions
  const [settingsTab, setSettingsTab] = useState('guard') // guard | pricing | surfaces
  const [prefsOpen, setPrefsOpen] = useState(false)
  const currency = useValue($currency)
  const lang = useValue($lang)
  const liveEventTick = useValue($liveEventTick)
  const facetsEventTick = useValue($facetsEventTick)
  const settingsChangedTick = useValue($settingsChangedTick)
  const requestedView = useValue($requestedView)
  const backendMeta = useValue($backendMeta)
  const backendHotReloaded = useValue($backendHotReloaded)
  const activeDesktopProfile = useValue((typeof host !== 'undefined' && host?.state?.profile) || _EMPTY_PROFILE_ATOM)
  const [themeMode, setThemeMode] = useState(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY)
      return saved === 'hud' ? 'hud' : 'hermes'
    } catch {
      return 'hermes'
    }
  })
  const [fx, setFx] = useState(DEFAULT_USD_TO_CNY)

  const [filters, setFilters] = useState({ range: DEFAULT_RANGE, workspace: '', provider: '', model: '', agent: '', q: '' })
  const [searchDraft, setSearchDraft] = useState('')

  // Isolated per-resource async states (prevents cross-endpoint error clobbering)
  const [facetsState, setFacetsState] = useState({ status: 'idle', data: null, error: null })
  const [hudState, setHudState] = useState({ status: 'idle', data: null, error: null })
  const [costSummaryState, setCostSummaryState] = useState({ status: 'idle', data: null, error: null })
  const [costDiagnosticsState, setCostDiagnosticsState] = useState({ status: 'idle', data: null, error: null, qs: '', gen: 0 })
  const [workflowsState, setWorkflowsState] = useState({ status: 'idle', data: null, error: null, qs: '', gen: 0, fetching: false })
  const [workflowDetailState, setWorkflowDetailState] = useState({ status: 'idle', data: null, error: null })
  const [costTabStates, setCostTabStates] = useState({
    projects: { status: 'idle', data: null, error: null, fetching: false },
    profiles: { status: 'idle', data: null, error: null, fetching: false },
    sessions: { status: 'idle', data: null, error: null, fetching: false },
  })
  const [settingsState, setSettingsState] = useState({ status: 'idle', data: null, error: null })
  const [pricingState, setPricingState] = useState({ status: 'idle', data: null, error: null })
  const [actionError, setActionError] = useState('')
  const [actionNotice, setActionNotice] = useState('')
  const [hotReloadNotice, setHotReloadNotice] = useState('')
  const [debouncedDesktopPairKey, setDebouncedDesktopPairKey] = useState('')
  const [dismissedSyncPairKey, setDismissedSyncPairKey] = useState(() => {
    try {
      return localStorage.getItem(DISMISSED_SYNC_STORAGE_KEY) || ''
    } catch {
      return ''
    }
  })

  const [decidingTaskId, setDecidingTaskId] = useState('')
  const [emptyHintDismissed, setEmptyHintDismissed] = useState(false)
  const [syncText, setSyncText] = useState('')
  const [syncStatus, setSyncStatus] = useState('idle') // idle | syncing | ok | error
  const [funnelMode, setFunnelMode] = useState('flow') // flow | tokens
  const [sessionsOffset, setSessionsOffset] = useState(0)
  const [workflowsOffset, setWorkflowsOffset] = useState(0)
  const [workflowSort, setWorkflowSort] = useState('rework') // rework | cost | rejections | recent
  const [sessionHint, setSessionHint] = useState('') // '' | longSession | lowCache
  const [excludeCron, setExcludeCron] = useState(false)
  const [wasteExpanded, setWasteExpanded] = useState(false)
  const [costFocus, setCostFocus] = useState(null) // null | { sourceKey, board, taskId, selectedTaskId }
  const [pendingNavAction, setPendingNavAction] = useState(null)
  const [webPushActive, setWebPushActive] = useState(false)

  const [pricingCfg, setPricingCfg] = useState(null)
  const [pricingBaseline, setPricingBaseline] = useState(null)
  const [stagedFxMeta, setStagedFxMeta] = useState(null)
  const [pricingStale, setPricingStale] = useState(false)
  const [pricingSaving, setPricingSaving] = useState(false)
  const [pricingSaveMsg, setPricingSaveMsg] = useState('')
  const [pricingErr, setPricingErr] = useState('')
  const [newModelDraft, setNewModelDraft] = useState({ key: '', provider: '', input: '0.5', output: '2.0', cacheRead: '0.05', cacheWrite: '0.5', note: '' })
  const [showAddModel, setShowAddModel] = useState(false)
  const [prSearch, setPrSearch] = useState('')
  const [prVendor, setPrVendor] = useState('')
  const [prFilterMode, setPrFilterMode] = useState('all') // all | used | custom
  const [prSort, setPrSort] = useState({ key: 'usage', dir: 'desc' })
  const [prShowCnyOverride, setPrShowCnyOverride] = useState(null)
  const [prExpandChannels, setPrExpandChannels] = useState(false)
  const [showAddChannel, setShowAddChannel] = useState(false)
  const [newChannelDraft, setNewChannelDraft] = useState({ name: '', mult: '1.0' })
  const [confirmResetAll, setConfirmResetAll] = useState(false)

  // Live FX sync state
  const [fxSyncLoading, setFxSyncLoading] = useState(false)
  const [fxPreview, setFxPreview] = useState(null)

  // Catalog sync & diff preview modal state
  const [syncModalOpen, setSyncModalOpen] = useState(false)
  const [syncSource, setSyncSource] = useState('models_dev')
  const [syncCustomUrl, setSyncCustomUrl] = useState('')
  const [syncLoading, setSyncLoading] = useState(false)
  const [syncApplying, setSyncApplying] = useState(false)
  const [syncErr, setSyncErr] = useState('')
  const [syncPreview, setSyncPreview] = useState(null)
  const [syncDiffTab, setSyncDiffTab] = useState('updated') // updated | added | locked
  const [syncDiffSearch, setSyncDiffSearch] = useState('')
  const [syncSelected, setSyncSelected] = useState(() => new Set())
  const [syncOverwriteLocked, setSyncOverwriteLocked] = useState(false)
  const [syncVisibleLimit, setSyncVisibleLimit] = useState(SYNC_DIFF_PAGE_SIZE)

  // JSON Import modal state
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [importErr, setImportErr] = useState('')
  const [importBusy, setImportBusy] = useState(false)

  const [settingsDraft, setSettingsDraft] = useState(null)
  const [settingsBaseline, setSettingsBaseline] = useState(null)
  const [settingsStale, setSettingsStale] = useState(false)
  const [settingsSaving, setSettingsSaving] = useState(false)
  const [settingsSaveMsg, setSettingsSaveMsg] = useState('')
  const [settingsErr, setSettingsErr] = useState('')

  const [sessionModal, setSessionModal] = useState(null)
  const [winTopInset, setWinTopInset] = useState(0)

  const rootRef = useRef(null)
  const prefsWrapRef = useRef(null)
  const pricingSearchRef = useRef(null)
  const importFileRef = useRef(null)
  const settingsDirtyRef = useRef(false)
  const pricingDirtyRef = useRef(false)
  const sessionModalOpenRef = useRef(false)
  const lastHotReloadAtRef = useRef(backendHotReloaded?.at || 0)
  const prevDesktopProfileRef = useRef(activeDesktopProfile)
  const lastLiveEventTickRef = useRef(liveEventTick || 0)
  const hiddenAtRef = useRef(0)
  const hudHydratedRef = useRef(false)
  const prevIncludeAllRef = useRef(null)
  const mountedRef = useRef(true)
  const timersRef = useRef({})
  const wfPageCacheRef = useRef(new Map())
  const wfInflightRef = useRef(new Map())
  const wfCacheEpochRef = useRef(0)
  const reqSeqRef = useRef({
    facets: 0,
    hud: 0,
    costSummary: 0,
    costDiagnostics: 0,
    workflows: 0,
    workflowDetail: 0,
    costGen: 0,
    costTab: { projects: 0, profiles: 0, sessions: 0 },
    settings: 0,
    pricing: 0,
    sessionModal: 0,
  })

  const pricingDiff = useMemo(
    () => computePricingDiff(pricingCfg, pricingBaseline, stagedFxMeta),
    [pricingCfg, pricingBaseline, stagedFxMeta]
  )
  const pricingChangeCount = pricingDiff.changeCount
  const pricingDirty = pricingChangeCount > 0
  const settingsDirty = useMemo(
    () => !areSettingsDraftsEqual(settingsDraft, settingsBaseline),
    [settingsDraft, settingsBaseline]
  )

  settingsDirtyRef.current = settingsDirty
  pricingDirtyRef.current = pricingDirty
  sessionModalOpenRef.current = Boolean(sessionModal)

  const scheduleFeedbackClear = useCallback((key, fn, ms) => {
    if (timersRef.current[key]) clearTimeout(timersRef.current[key])
    timersRef.current[key] = setTimeout(() => {
      delete timersRef.current[key]
      fn()
    }, ms)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      for (const id of Object.values(timersRef.current)) {
        clearTimeout(id)
      }
      timersRef.current = {}
    }
  }, [])

  // Inject/update scoped stylesheet (ref-counted for StrictMode / remount safety)
  useEffect(() => {
    _amStyleMountCount += 1
    let el = document.getElementById(STYLE_ID)
    if (!el) {
      el = document.createElement('style')
      el.id = STYLE_ID
      document.head.appendChild(el)
    }
    el.textContent = SCOPED_CSS
    return () => {
      _amStyleMountCount = Math.max(0, _amStyleMountCount - 1)
      if (_amStyleMountCount === 0) {
        const existing = document.getElementById(STYLE_ID)
        if (existing) existing.remove()
        cleanupColorProbe()
      }
    }
  }, [])

  // Adjust top inset via standard Window Controls Overlay API (never inspects Desktop shell markup)
  useEffect(() => {
    if (typeof window === 'undefined') return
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
    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      window.removeEventListener('resize', scheduleUpdate)
      if (wco && typeof wco.removeEventListener === 'function') {
        wco.removeEventListener('geometrychange', scheduleUpdate)
      }
      if (ro) ro.disconnect()
    }
  }, [])

  // Debounce search input -> filters.q
  useEffect(() => {
    const trimmed = searchDraft.trim()
    if (trimmed === filters.q) return
    const id = setTimeout(() => {
      setFilters(prev => (prev.q === trimmed ? prev : { ...prev, q: trimmed }))
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(id)
  }, [searchDraft, filters.q])

  const qs = useMemo(() => {
    const sp = new URLSearchParams()
    sp.set('range', filters.range || DEFAULT_RANGE)
    if (filters.workspace) sp.set('workspace', filters.workspace)
    if (filters.provider) sp.set('provider', filters.provider)
    if (filters.model) sp.set('model', filters.model)
    if (filters.agent) sp.set('agent', filters.agent)
    if (filters.q) sp.set('q', filters.q)
    return sp.toString()
  }, [filters])


  const loadFacets = useCallback(async () => {
    const seq = ++reqSeqRef.current.facets
    setFacetsState(prev => ({ ...prev, status: prev.data ? prev.status : 'loading' }))
    try {
      const f = await ctx.rest('/facets?range=all')
      if (!mountedRef.current || reqSeqRef.current.facets !== seq) return
      setFacetsState({ status: 'ready', data: f, error: null })
    } catch (err) {
      if (!mountedRef.current || reqSeqRef.current.facets !== seq) return
      setFacetsState(prev => ({ status: 'error', data: prev.data, error: classifyApiError(err, '/facets') }))
    }
  }, [ctx])

  const loadHud = useCallback(async () => {
    const seq = ++reqSeqRef.current.hud
    setHudState(prev => ({ ...prev, status: prev.data ? prev.status : 'loading' }))
    try {
      const data = await ctx.rest('/query?' + qs)
      if (!mountedRef.current || reqSeqRef.current.hud !== seq) return
      recordBackendMeta(data)
      if (data?.usdToCny) setFx(data.usdToCny)
      setHudState({ status: 'ready', data, error: null })
    } catch (err) {
      if (!mountedRef.current || reqSeqRef.current.hud !== seq) return
      setHudState(prev => ({ status: 'error', data: prev.data, error: classifyApiError(err, '/query') }))
    }
  }, [ctx, qs])

  const invalidateWorkflowPageCache = useCallback(() => {
    wfCacheEpochRef.current += 1
    wfPageCacheRef.current.clear()
    wfInflightRef.current.clear()
  }, [])

  const storeWorkflowPageCache = useCallback((cacheKey, data) => {
    const cache = wfPageCacheRef.current
    if (cache.has(cacheKey)) cache.delete(cacheKey)
    cache.set(cacheKey, data)
    while (cache.size > 24) {
      const oldestKey = cache.keys().next().value
      if (oldestKey === undefined) break
      cache.delete(oldestKey)
    }
  }, [])

  const fetchWorkflowPageDedup = useCallback((cacheKey, endpoint, epoch) => {
    const inflight = wfInflightRef.current
    const existing = inflight.get(cacheKey)
    if (existing) return existing
    const p = ctx.rest(endpoint).then(res => {
      if (wfCacheEpochRef.current === epoch) {
        storeWorkflowPageCache(cacheKey, res)
      }
      return res
    }).finally(() => {
      if (inflight.get(cacheKey) === p) inflight.delete(cacheKey)
    })
    inflight.set(cacheKey, p)
    return p
  }, [ctx, storeWorkflowPageCache])

  const prefetchWorkflowPage = useCallback((epoch, reqQs, sortKey, nextOffset) => {
    if (wfCacheEpochRef.current !== epoch) return
    const nextKey = `${epoch}|${reqQs}|${sortKey}|${nextOffset}`
    if (wfPageCacheRef.current.has(nextKey) || wfInflightRef.current.has(nextKey)) return
    const nextEndpoint = '/workflows?' + reqQs + `&sort=${encodeURIComponent(sortKey)}&limit=${WORKFLOWS_PAGE_SIZE}&offset=${nextOffset}`
    // Background prefetch never touches reqSeqRef or costGen and silently ignores transient errors
    fetchWorkflowPageDedup(nextKey, nextEndpoint, epoch).catch(() => {})
  }, [fetchWorkflowPageDedup])

  const purgeScopeCaches = useCallback(() => {
    invalidateWorkflowPageCache()
    const seq = reqSeqRef.current
    seq.facets += 1
    seq.hud += 1
    seq.costSummary += 1
    seq.costDiagnostics += 1
    seq.workflows += 1
    seq.workflowDetail += 1
    seq.costTab.projects += 1
    seq.costTab.profiles += 1
    seq.costTab.sessions += 1
    seq.sessionModal += 1
    sessionModalOpenRef.current = false
    setSessionModal(null)
    setFacetsState({ status: 'idle', data: null, error: null })
    setHudState({ status: 'idle', data: null, error: null })
    setCostSummaryState({ status: 'idle', data: null, error: null })
    setCostDiagnosticsState({ status: 'idle', data: null, error: null, qs: '', gen: 0 })
    setWorkflowsState({ status: 'idle', data: null, error: null, qs: '', gen: 0, fetching: false })
    setWorkflowDetailState({ status: 'idle', data: null, error: null })
    setCostTabStates({
      projects: { status: 'idle', data: null, error: null, fetching: false },
      profiles: { status: 'idle', data: null, error: null, fetching: false },
      sessions: { status: 'idle', data: null, error: null, fetching: false },
    })
  }, [invalidateWorkflowPageCache])

  // Split Cost Ledger base (summary + diagnostics) from active tab fetch
  const loadCostBase = useCallback(async () => {
    const sumSeq = ++reqSeqRef.current.costSummary
    const diagSeq = ++reqSeqRef.current.costDiagnostics
    const diagGen = ++reqSeqRef.current.costGen
    const reqQs = qs
    setCostSummaryState(prev => ({ ...prev, status: prev.data ? prev.status : 'loading' }))
    setCostDiagnosticsState(prev => ({ ...prev, status: prev.data ? prev.status : 'loading' }))
    const diagQs = excludeCron ? `${reqQs}&excludeCron=true` : reqQs
    const [sumSettled, diagSettled] = await Promise.allSettled([
      ctx.rest('/costs/summary?' + reqQs),
      ctx.rest('/costs/diagnostics?' + diagQs),
    ])
    if (!mountedRef.current) return
    if (reqSeqRef.current.costSummary === sumSeq) {
      if (sumSettled.status === 'fulfilled') {
        const sum = sumSettled.value
        if (sum?.usdToCny) setFx(sum.usdToCny)
        setCostSummaryState({ status: 'ready', data: sum, error: null })
      } else {
        setCostSummaryState(prev => ({ status: 'error', data: prev.data, error: classifyApiError(sumSettled.reason, '/costs/summary') }))
      }
    }
    if (reqSeqRef.current.costDiagnostics === diagSeq) {
      if (diagSettled.status === 'fulfilled') {
        setCostDiagnosticsState({ status: 'ready', data: diagSettled.value, error: null, qs: reqQs, gen: diagGen })
      } else {
        setCostDiagnosticsState(prev => ({ status: 'error', data: prev.data, error: classifyApiError(diagSettled.reason, '/costs/diagnostics'), qs: prev.qs || '', gen: prev.gen || 0 }))
      }
    }
  }, [ctx, qs, excludeCron])

  const loadWorkflowDetail = useCallback(async () => {
    if (!costFocus || !costFocus.taskId) return
    const seq = ++reqSeqRef.current.workflowDetail
    const focusKey = computeWorkflowFocusKey(costFocus)
    setWorkflowDetailState(prev => {
      const sameFocus = prev.data && computeWorkflowFocusKey({
        sourceKey: prev.data.sourceKey,
        board: prev.data.board,
        taskId: prev.data.requestedTaskId || prev.data.rootTaskId,
      }) === focusKey
      return { ...prev, status: sameFocus ? prev.status : 'loading', data: sameFocus ? prev.data : null, error: null }
    })
    const sp = new URLSearchParams(qs)
    sp.set('taskId', costFocus.taskId)
    if (costFocus.sourceKey) sp.set('sourceKey', costFocus.sourceKey)
    if (costFocus.board) sp.set('board', costFocus.board)
    const endpoint = '/workflows/detail?' + sp.toString()
    try {
      const res = await ctx.rest(endpoint)
      if (!mountedRef.current || reqSeqRef.current.workflowDetail !== seq) return
      setWorkflowDetailState({ status: 'ready', data: res, error: null })
    } catch (err) {
      if (!mountedRef.current || reqSeqRef.current.workflowDetail !== seq) return
      const classified = classifyApiError(err, '/workflows/detail')
      const purgeData = classified.code === '404' || classified.code === '403'
      setWorkflowDetailState(prev => ({
        status: 'error',
        data: purgeData ? null : prev.data,
        error: classified,
      }))
    }
  }, [ctx, qs, costFocus?.sourceKey, costFocus?.board, costFocus?.taskId])

  const loadCostTab = useCallback(async (opts) => {
    const force = Boolean(opts && opts.force)
    const activeTab = costTab === 'kanban' ? 'workflows' : costTab
    if (activeTab === 'workflows') {
      if (force) invalidateWorkflowPageCache()
      const seq = ++reqSeqRef.current.workflows
      const wfGen = ++reqSeqRef.current.costGen
      const reqQs = qs
      const epoch = wfCacheEpochRef.current
      const cacheKey = `${epoch}|${reqQs}|${workflowSort}|${workflowsOffset}`
      if (!force && wfPageCacheRef.current.has(cacheKey)) {
        const cachedRes = wfPageCacheRef.current.get(cacheKey)
        setWorkflowsState({ status: 'ready', data: cachedRes, error: null, qs: reqQs, gen: wfGen, fetching: false })
        if (cachedRes?.hasMore) {
          prefetchWorkflowPage(epoch, reqQs, workflowSort, workflowsOffset + WORKFLOWS_PAGE_SIZE)
        }
        return
      }
      setWorkflowsState(prev => ({ ...prev, status: prev.data ? prev.status : 'loading', fetching: true }))
      const endpoint = '/workflows?' + reqQs + `&sort=${encodeURIComponent(workflowSort)}&limit=${WORKFLOWS_PAGE_SIZE}&offset=${workflowsOffset}`
      try {
        const res = await fetchWorkflowPageDedup(cacheKey, endpoint, epoch)
        if (!mountedRef.current || reqSeqRef.current.workflows !== seq) return
        if (wfCacheEpochRef.current !== epoch) {
          setWorkflowsState(prev => (prev.fetching ? { ...prev, fetching: false } : prev))
          return
        }
        setWorkflowsState({ status: 'ready', data: res, error: null, qs: reqQs, gen: wfGen, fetching: false })
        if (res?.hasMore) {
          prefetchWorkflowPage(epoch, reqQs, workflowSort, workflowsOffset + WORKFLOWS_PAGE_SIZE)
        }
      } catch (err) {
        if (!mountedRef.current || reqSeqRef.current.workflows !== seq) return
        if (wfCacheEpochRef.current !== epoch) {
          setWorkflowsState(prev => (prev.fetching ? { ...prev, fetching: false } : prev))
          return
        }
        setWorkflowsState(prev => ({
          status: 'error',
          data: prev.data,
          error: classifyApiError(err, '/workflows'),
          qs: prev.qs || '',
          gen: prev.gen || 0,
          fetching: false,
        }))
      }
      return
    }
    const tab = activeTab
    const seq = ++reqSeqRef.current.costTab[tab]
    setCostTabStates(prev => ({
      ...prev,
      [tab]: { ...prev[tab], status: prev[tab].data ? prev[tab].status : 'loading', fetching: true },
    }))
    let endpoint
    if (tab === 'projects') {
      endpoint = '/costs/projects?' + qs
    } else if (tab === 'profiles') {
      endpoint = '/costs/profiles?' + qs
    } else {
      const sessExtra = [
        `limit=${SESSIONS_PAGE_SIZE}`,
        `offset=${sessionsOffset}`,
        sessionHint ? `hint=${encodeURIComponent(sessionHint)}` : '',
        excludeCron ? 'excludeCron=true' : '',
      ].filter(Boolean).join('&')
      endpoint = '/costs/sessions?' + qs + '&' + sessExtra
    }
    try {
      const res = await ctx.rest(endpoint)
      if (!mountedRef.current || reqSeqRef.current.costTab[tab] !== seq) return
      setCostTabStates(prev => ({ ...prev, [tab]: { status: 'ready', data: res, error: null, fetching: false } }))
    } catch (err) {
      if (!mountedRef.current || reqSeqRef.current.costTab[tab] !== seq) return
      setCostTabStates(prev => ({
        ...prev,
        [tab]: { status: 'error', data: prev[tab].data, error: classifyApiError(err, endpoint), fetching: false },
      }))
    }
  }, [ctx, qs, costTab, sessionsOffset, sessionHint, excludeCron, workflowSort, workflowsOffset, invalidateWorkflowPageCache, fetchWorkflowPageDedup, prefetchWorkflowPage])

  // Decoupled /settings and /pricing via Promise.allSettled + dirty draft protection
  const loadSettings = useCallback(async (opts) => {
    const force = Boolean(opts && opts.force)
    const setSeq = ++reqSeqRef.current.settings
    const prSeq = ++reqSeqRef.current.pricing
    setSettingsState(prev => ({ ...prev, status: prev.data ? prev.status : 'loading' }))
    setPricingState(prev => ({ ...prev, status: prev.data ? prev.status : 'loading' }))

    const [sSettled, pSettled] = await Promise.allSettled([
      ctx.rest('/settings'),
      ctx.rest('/pricing'),
    ])
    if (!mountedRef.current) return

    if (reqSeqRef.current.settings === setSeq) {
      if (sSettled.status === 'fulfilled') {
        const sRes = sSettled.value
        recordBackendMeta(sRes)
        setSettingsState({ status: 'ready', data: sRes, error: null })
        if (sRes?.config) {
          const nextIncAll = Boolean(sRes.config.include_all_profiles)
          if (prevIncludeAllRef.current !== null && prevIncludeAllRef.current !== nextIncAll) {
            purgeScopeCaches()
          }
          prevIncludeAllRef.current = nextIncAll
          if (!force && settingsDirtyRef.current) {
            setSettingsStale(true)
          } else {
            setSettingsBaseline(sRes.config)
            setSettingsDraft(buildSettingsDraftFromConfig(sRes.config))
            setSettingsStale(false)
            setSettingsErr('')
          }
        }
      } else {
        setSettingsState(prev => ({ status: 'error', data: prev.data, error: classifyApiError(sSettled.reason, '/settings') }))
      }
    }

    if (reqSeqRef.current.pricing === prSeq) {
      if (pSettled.status === 'fulfilled') {
        const pRes = pSettled.value
        setPricingState({ status: 'ready', data: pRes, error: null })
        if (pRes) {
          if (pRes.usdToCny) setFx(pRes.usdToCny)
          if (!force && pricingDirtyRef.current) {
            setPricingStale(true)
          } else {
            setPricingBaseline(pRes)
            setPricingCfg(pRes)
            setStagedFxMeta(null)
            setPricingStale(false)
            setPricingErr('')
            setConfirmResetAll(false)
          }
        }
      } else {
        setPricingState(prev => ({ status: 'error', data: prev.data, error: classifyApiError(pSettled.reason, '/pricing') }))
      }
    }
  }, [ctx, purgeScopeCaches])

  const retryCurrentView = useCallback(() => {
    invalidateWorkflowPageCache()
    loadFacets()
    loadHud()
    if (view === 'cost') {
      loadCostBase()
      loadCostTab({ force: true })
      if (costFocus) loadWorkflowDetail()
    } else if (view === 'settings') {
      loadSettings({ force: true })
    }
  }, [view, costFocus, invalidateWorkflowPageCache, loadFacets, loadHud, loadCostBase, loadCostTab, loadWorkflowDetail, loadSettings])

  // Auto-reload when the operator switches profiles in Hermes Desktop (prevents stale 404/cross-profile views)
  useEffect(() => {
    if (prevDesktopProfileRef.current === activeDesktopProfile) return
    prevDesktopProfileRef.current = activeDesktopProfile
    retryCurrentView()
  }, [activeDesktopProfile, retryCurrentView])

  const performNavigateView = useCallback((nextView) => {
    if (nextView === 'hud' || nextView === 'cost') {
      setLastDataView(nextView)
    }
    setView(nextView)
  }, [])

  const navigateView = useCallback((nextView) => {
    if (view === 'settings' && nextView !== 'settings' && (settingsDirtyRef.current || pricingDirtyRef.current)) {
      setPendingNavAction({ type: 'view', target: nextView })
      return
    }
    performNavigateView(nextView)
  }, [view, performNavigateView])

  const toggleSettingsView = useCallback(() => {
    const next = view === 'settings' ? lastDataView : 'settings'
    navigateView(next)
  }, [view, lastDataView, navigateView])

  const openSessionSafe = useCallback((sessionId, agentOrProfile) => {
    if (!sessionId) return
    if (IS_WEB_DASHBOARD && (settingsDirtyRef.current || pricingDirtyRef.current)) {
      setPendingNavAction({ type: 'session', sessionId, agent: agentOrProfile })
      return
    }
    openNativeSession(sessionId, agentOrProfile)
  }, [])

  const confirmPendingNavAction = useCallback(() => {
    const act = pendingNavAction
    setPendingNavAction(null)
    if (!act) return
    // Discard unsaved edits cleanly and restore latest server snapshots before leaving
    setSettingsStale(false)
    setSettingsErr('')
    const latestSettingsCfg = settingsState.data?.config || settingsBaseline
    if (latestSettingsCfg) {
      setSettingsBaseline(latestSettingsCfg)
      setSettingsDraft(buildSettingsDraftFromConfig(latestSettingsCfg))
    }
    setStagedFxMeta(null)
    setFxPreview(null)
    setPricingStale(false)
    setPricingErr('')
    setConfirmResetAll(false)
    const latestPricing = pricingState.data || pricingBaseline
    if (latestPricing) {
      setPricingBaseline(latestPricing)
      setPricingCfg(latestPricing)
    }
    if (act.type === 'view') {
      performNavigateView(act.target)
    } else if (act.type === 'session') {
      openNativeSession(act.sessionId, act.agent)
    }
  }, [pendingNavAction, performNavigateView, settingsState.data, settingsBaseline, pricingState.data, pricingBaseline])

  const openVersionDiagnostics = useCallback(() => {
    if (view === 'settings' && settingsTab === 'surfaces') return
    setSettingsTab('surfaces')
    performNavigateView('settings')
  }, [view, settingsTab, performNavigateView])

  const openSurfacesSettings = useCallback(() => {
    setSettingsTab('surfaces')
    navigateView('settings')
  }, [navigateView])

  const jumpToWorkflow = useCallback((target) => {
    if (!target || !target.taskId) return
    setCostTab('workflows')
    setCostFocus({
      sourceKey: target.sourceKey || '',
      board: target.board || '',
      taskId: target.taskId,
      selectedTaskId: target.taskId,
    })
  }, [])

  const jumpToSessionHint = useCallback((hint) => {
    setSessionHint(hint || '')
    setSessionsOffset(0)
    setCostTab('sessions')
  }, [])

  const openCostSessions = useCallback(() => {
    setCostFocus(null)
    setSessionHint('')
    setSessionsOffset(0)
    setCostTab('sessions')
    navigateView('cost')
  }, [navigateView])

  // Reset pagination offsets whenever filters or session filter controls change
  useEffect(() => {
    setSessionsOffset(0)
    setWorkflowsOffset(0)
  }, [filters])

  useEffect(() => {
    invalidateWorkflowPageCache()
  }, [qs, workflowSort, invalidateWorkflowPageCache])

  useEffect(() => {
    setSessionsOffset(0)
  }, [excludeCron, sessionHint])

  // Auto-close pricing modals whenever view or settingsTab changes
  useEffect(() => {
    setSyncModalOpen(false)
    setImportModalOpen(false)
  }, [view, settingsTab])

  // Reset incremental sync diff limit on tab/search/preview change
  useEffect(() => {
    setSyncVisibleLimit(SYNC_DIFF_PAGE_SIZE)
  }, [syncDiffTab, syncDiffSearch, syncPreview])

  useEffect(() => {
    if (requestedView === 'hud' || requestedView === 'cost' || requestedView === 'settings') {
      navigateView(requestedView)
      $requestedView.set(null)
    }
  }, [requestedView, navigateView])

  useEffect(() => {
    if (!prefsOpen) return
    const onKey = (e) => { if (e.key === 'Escape') setPrefsOpen(false) }
    const onDown = (e) => {
      if (prefsWrapRef.current?.contains(e.target)) return
      setPrefsOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [prefsOpen])

  // Initial facets load + throttled facets event updates (never spammed on tool.complete)
  useEffect(() => { loadFacets() }, [loadFacets, facetsEventTick])

  // View-scoped HUD fetching & visibility-aware live polling
  useEffect(() => {
    if (view === 'hud') {
      hudHydratedRef.current = true
      loadHud()
      if (filters.range === 'live') {
        const t = setInterval(() => {
          if (typeof document !== 'undefined' && document.hidden) return
          loadHud()
        }, POLL_LIVE_MS)
        return () => clearInterval(t)
      }
      return undefined
    }
    if (!hudHydratedRef.current) {
      hudHydratedRef.current = true
      loadHud()
    }
    return undefined
  }, [loadHud, filters.range, view])

  useEffect(() => {
    if (view === 'cost') loadCostBase()
  }, [view, loadCostBase])

  useEffect(() => {
    if (view === 'cost') loadCostTab()
  }, [view, loadCostTab])

  useEffect(() => {
    if (view === 'cost' && costFocus) loadWorkflowDetail()
    else if (!costFocus) setWorkflowDetailState({ status: 'idle', data: null, error: null })
  }, [view, costFocus?.sourceKey, costFocus?.board, costFocus?.taskId, loadWorkflowDetail])

  useEffect(() => {
    if (view === 'settings') loadSettings({ force: false })
  }, [view, loadSettings])

  // Web Dashboard event-bridge wiring (Contract C6) & calm fallback polling when push is unavailable
  useEffect(() => {
    if (!IS_WEB_DASHBOARD) return undefined
    const onEvt = typeof ctx?.onEvent === 'function' ? ctx.onEvent.bind(ctx) : null
    if (!onEvt) {
      setWebPushActive(false)
      return undefined
    }
    const disposers = []
    let ok = true
    const bumpLive = () => $liveEventTick.set($liveEventTick.get() + 1)
    try {
      disposers.push(
        onEvt('plugin.agent-monitor.telemetry.updated', bumpLive),
        onEvt('plugin.agent-monitor.approval.pending', bumpLive),
        onEvt('plugin.agent-monitor.approval.decided', bumpLive),
        onEvt('plugin.agent-monitor.settings.changed', () => {
          purgeScopeCaches()
          bumpLive()
          bumpFacetsEventTick(true)
        }),
        onEvt('turn.complete', () => {
          bumpLive()
          bumpFacetsEventTick(false)
        }),
        onEvt('message.complete', () => {
          bumpLive()
          bumpFacetsEventTick(false)
        }),
        onEvt('tool.complete', bumpLive)
      )
    } catch {
      ok = false
    }
    setWebPushActive(ok && disposers.length > 0)
    return () => {
      for (const d of disposers) {
        if (typeof d === 'function') {
          try { d() } catch {}
        }
      }
      setWebPushActive(false)
    }
  }, [ctx, purgeScopeCaches])

  // Desktop settings.changed signal -> immediately purge profile-scoped caches before refetch
  useEffect(() => {
    if (!settingsChangedTick) return
    purgeScopeCaches()
  }, [settingsChangedTick, purgeScopeCaches])

  // Calm visibility-aware fallback refresh on Web when event push is unavailable
  useEffect(() => {
    if (!IS_WEB_DASHBOARD || webPushActive) return undefined
    if (view === 'settings') return undefined
    if (view === 'hud' && filters.range === 'live') return undefined
    const t = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      invalidateWorkflowPageCache()
      if (view === 'hud') {
        loadHud()
      } else if (view === 'cost') {
        loadCostBase()
        loadCostTab({ force: true })
        if (costFocus) loadWorkflowDetail()
      }
    }, WEB_FALLBACK_POLL_MS)
    return () => clearInterval(t)
  }, [webPushActive, view, filters.range, costFocus, invalidateWorkflowPageCache, loadHud, loadCostBase, loadCostTab, loadWorkflowDetail])

  // Visibility-change single debounced refresh after >5s hidden (scoped to active view)
  useEffect(() => {
    if (typeof document === 'undefined') return undefined
    let visTimer = null
    const onVis = () => {
      if (document.hidden) {
        hiddenAtRef.current = Date.now()
        return
      }
      if (hiddenAtRef.current > 0 && (Date.now() - hiddenAtRef.current) > 5000) {
        hiddenAtRef.current = 0
        if (visTimer) clearTimeout(visTimer)
        visTimer = setTimeout(() => {
          visTimer = null
          if (!mountedRef.current) return
          invalidateWorkflowPageCache()
          if (view === 'hud') {
            loadHud()
          } else if (view === 'cost') {
            loadCostBase()
            loadCostTab({ force: true })
            if (costFocus) loadWorkflowDetail()
          } else if (view === 'settings') {
            loadSettings({ force: false })
          }
        }, 350)
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      if (visTimer) clearTimeout(visTimer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [view, costFocus, invalidateWorkflowPageCache, loadHud, loadCostBase, loadCostTab, loadWorkflowDetail, loadSettings])

  // Real-time event-driven refresh (view-scoped; preserves costFocus detail in place)
  // Guard with lastLiveEventTickRef so dependency changes (e.g. pagination updating loadCostTab)
  // NEVER re-fire this effect when liveEventTick itself did not advance!
  useEffect(() => {
    if (!liveEventTick || liveEventTick === lastLiveEventTickRef.current) return
    lastLiveEventTickRef.current = liveEventTick
    invalidateWorkflowPageCache()
    if (view === 'hud') {
      loadHud()
    } else if (view === 'cost') {
      loadCostBase()
      loadCostTab({ force: true })
      if (costFocus) loadWorkflowDetail()
    } else if (view === 'settings') {
      loadSettings({ force: false })
    }
  }, [liveEventTick, view, costFocus, invalidateWorkflowPageCache, loadHud, loadCostBase, loadCostTab, loadWorkflowDetail, loadSettings])

  const versionSync = useMemo(
    () => evaluateVersionSyncState(backendMeta, {
      isWebDashboard: IS_WEB_DASHBOARD,
      uiVersion: PLUGIN_VERSION,
      uiBuild: UI_BUILD,
      expectedApiVersion: EXPECTED_API_VERSION,
    }),
    [backendMeta]
  )

  // 2.5s debounce before showing Desktop-stale notice (avoids flicker while Electron auto-reloads)
  useEffect(() => {
    if (versionSync.state !== 'desktop-stale' || !versionSync.pairKey) {
      setDebouncedDesktopPairKey('')
      return
    }
    const targetKey = versionSync.pairKey
    const id = setTimeout(() => setDebouncedDesktopPairKey(targetKey), DESKTOP_STALE_DEBOUNCE_MS)
    return () => clearTimeout(id)
  }, [versionSync.state, versionSync.pairKey])

  // Silent refetch + subtle 3s toast when backend hot-reloads mid-session
  useEffect(() => {
    if (!backendHotReloaded || !backendHotReloaded.at) return
    if (backendHotReloaded.at === lastHotReloadAtRef.current) return
    lastHotReloadAtRef.current = backendHotReloaded.at
    const buildTag = backendHotReloaded.nextBuild || 'live'
    setHotReloadNotice(tr('hotReloadToast', lang, { build: buildTag }))
    scheduleFeedbackClear('hotReload', () => setHotReloadNotice(''), 3000)
    invalidateWorkflowPageCache()
    loadFacets()
    loadHud()
    if (view === 'cost') {
      loadCostBase()
      loadCostTab({ force: true })
      if (costFocus) loadWorkflowDetail()
    } else if (view === 'settings') {
      loadSettings({ force: false })
    }
  }, [backendHotReloaded, lang, scheduleFeedbackClear, view, costFocus, invalidateWorkflowPageCache, loadFacets, loadHud, loadCostBase, loadCostTab, loadWorkflowDetail, loadSettings])

  const dismissSyncPair = useCallback((pairKey) => {
    if (!pairKey) return
    setDismissedSyncPairKey(pairKey)
    try { localStorage.setItem(DISMISSED_SYNC_STORAGE_KEY, pairKey) } catch {}
  }, [])

  // Dismiss chart tooltip on view, filter, or currency change (listeners live inside ChartTooltipOverlay)
  useEffect(() => {
    setSharedChartTip(null)
  }, [view, filters, currency])

  const handleApproval = useCallback(async (taskId, decision) => {
    if (!taskId || decidingTaskId === taskId) return
    setDecidingTaskId(taskId)
    setActionError('')
    setActionNotice('')
    try {
      const out = await ctx.rest('/approvals/' + encodeURIComponent(taskId) + '/decision', {
        method: 'POST',
        body: { decision },
      })
      if (!mountedRef.current) return
      if (out && out.ok === false) {
        if (isApprovalConflict(out)) {
          setActionNotice(tr('approvalAlreadyResolved', lang))
          scheduleFeedbackClear('actionNotice', () => setActionNotice(''), 4000)
          await loadHud()
        } else {
          setActionError(out.error || tr('approvalFailed', lang))
        }
      } else {
        await loadHud()
      }
    } catch (err) {
      if (!mountedRef.current) return
      if (isApprovalConflict(err)) {
        setActionNotice(tr('approvalAlreadyResolved', lang))
        scheduleFeedbackClear('actionNotice', () => setActionNotice(''), 4000)
        await loadHud()
      } else {
        setActionError(String(err?.message || err || tr('approvalFailed', lang)))
      }
    } finally {
      if (mountedRef.current) setDecidingTaskId('')
    }
  }, [ctx, decidingTaskId, lang, loadHud, scheduleFeedbackClear])

  const handleSyncHermes = useCallback(async () => {
    setSyncStatus('syncing')
    setSyncText(tr('syncing', lang))
    try {
      const out = await ctx.rest('/admin/import/hermes', { method: 'POST', body: {} })
      const ok = Boolean(out?.ok)
      setSyncStatus(ok ? 'ok' : 'error')
      setSyncText(ok ? `✓ ${formatCount(out.importedApiCalls || 0, { unit: 'calls' })}` : tr('syncFailed', lang))
      invalidateWorkflowPageCache()
      await loadFacets()
      await loadHud()
      if (view === 'cost') {
        await loadCostBase()
        await loadCostTab({ force: true })
        if (costFocus) await loadWorkflowDetail()
      }
      if (view === 'settings') {
        await loadSettings({ force: false })
      }
      scheduleFeedbackClear('sync', () => { setSyncText(''); setSyncStatus('idle') }, 2500)
    } catch {
      setSyncStatus('error')
      setSyncText(tr('syncFailed', lang))
      scheduleFeedbackClear('sync', () => { setSyncText(''); setSyncStatus('idle') }, 2500)
    }
  }, [ctx, lang, costFocus, invalidateWorkflowPageCache, loadFacets, loadHud, loadCostBase, loadCostTab, loadWorkflowDetail, loadSettings, view, scheduleFeedbackClear])

  const openSessionModal = useCallback(async (sessionId, agentOrProfile, opts = {}) => {
    if (!sessionId) return
    const seq = ++reqSeqRef.current.sessionModal
    sessionModalOpenRef.current = true
    const scoped = opts?.scoped !== false
    setSessionModal({ loading: true, sessionId, agent: agentOrProfile, opts })
    const profParam = extractProfileParam(agentOrProfile)
    const sp = new URLSearchParams()
    // Never use `?profile=` here: Hermes gateway reserves `profile` for per-profile
    // plugin routing (`_GATEWAY_QUERY_KEYS`) and returns 404 Plugin not found when
    // inspecting a session from another profile that has not enabled agent-monitor.
    if (profParam) sp.set('sessionProfile', profParam)
    const activeRange = filters.range || DEFAULT_RANGE
    const hasScopedFilter = Boolean(
      (activeRange && activeRange !== 'all') ||
      filters.workspace ||
      filters.provider ||
      filters.model ||
      filters.agent ||
      filters.q
    )
    if (scoped && hasScopedFilter) {
      sp.set('range', activeRange)
      if (filters.workspace) sp.set('workspace', filters.workspace)
      if (filters.provider) sp.set('provider', filters.provider)
      if (filters.model) sp.set('model', filters.model)
      if (filters.agent) sp.set('agent', filters.agent)
      if (filters.q) sp.set('q', filters.q)
    }
    const qsStr = sp.toString()
    const endpoint = '/sessions/' + encodeURIComponent(sessionId) + (qsStr ? `?${qsStr}` : '')
    try {
      const data = await ctx.rest(endpoint)
      if (!mountedRef.current || reqSeqRef.current.sessionModal !== seq || !sessionModalOpenRef.current) return
      const initialScope = data?.scope === 'filtered' ? 'filtered' : 'all'
      setSessionModal({ loading: false, sessionId, agent: agentOrProfile, opts, viewScope: initialScope, data })
    } catch (err) {
      if (!mountedRef.current || reqSeqRef.current.sessionModal !== seq || !sessionModalOpenRef.current) return
      setSessionModal({ loading: false, sessionId, agent: agentOrProfile, opts, error: classifyApiError(err, '/sessions/' + sessionId) })
    }
  }, [ctx, filters])

  const refreshAfterPricingMutation = useCallback(async (nextConfig, feedbackMsg) => {
    if (nextConfig) {
      setPricingState({ status: 'ready', data: nextConfig, error: null })
      setPricingBaseline(nextConfig)
      setPricingCfg(nextConfig)
      if (nextConfig.usdToCny) setFx(nextConfig.usdToCny)
    }
    setStagedFxMeta(null)
    setPricingStale(false)
    setConfirmResetAll(false)
    if (feedbackMsg) {
      setPricingSaveMsg(feedbackMsg)
      scheduleFeedbackClear('pricing', () => setPricingSaveMsg(''), 2800)
    }
    invalidateWorkflowPageCache()
    await loadFacets()
    await loadHud()
    if (view === 'cost') {
      await loadCostBase()
      await loadCostTab({ force: true })
      if (costFocus) await loadWorkflowDetail()
    }
  }, [invalidateWorkflowPageCache, loadFacets, loadHud, loadCostBase, loadCostTab, loadWorkflowDetail, view, costFocus, scheduleFeedbackClear])

  const handleSavePricing = useCallback(async () => {
    if (!pricingCfg || pricingSaving || pricingChangeCount === 0) return
    setPricingErr('')
    const patch = {}

    if (pricingDiff.fxChanged) {
      const usdToCny = parseStrictNumber(pricingCfg.usdToCny, { allowZero: false, min: 0, max: 1000 })
      if (usdToCny === null) {
        setPricingErr(tr('errInvalidNumber', lang))
        return
      }
      patch.usdToCny = usdToCny
      if (pricingDiff.fxMeta) patch.fxMeta = pricingDiff.fxMeta
    }

    if (pricingDiff.deleteChannels.length > 0) {
      patch.deleteChannels = pricingDiff.deleteChannels
    }

    if (pricingDiff.dirtyChannels.length > 0) {
      const cleanMultipliers = {}
      for (const ch of pricingDiff.dirtyChannels) {
        if (!(ch in (pricingCfg.channelMultipliers || {}))) continue
        const num = parseStrictNumber(pricingCfg.channelMultipliers[ch], { allowZero: true, min: 0, max: 100 })
        if (num === null) {
          setPricingErr(tr('errInvalidNumber', lang))
          return
        }
        cleanMultipliers[ch] = num
      }
      if (Object.keys(cleanMultipliers).length > 0) {
        patch.channelMultipliers = cleanMultipliers
      }
    }

    if (pricingDiff.resetModels.length > 0) {
      patch.resetModels = pricingDiff.resetModels
    }

    if (pricingDiff.deleteModels.length > 0) {
      patch.deleteModels = pricingDiff.deleteModels
    }

    if (pricingDiff.dirtyModels.length > 0) {
      const cleanModels = {}
      for (const k of pricingDiff.dirtyModels) {
        const m = pricingCfg.models?.[k]
        if (!m) continue
        const inp = parseStrictNumber(m.input, { allowZero: true, min: 0, max: 100000 })
        const outp = parseStrictNumber(m.output, { allowZero: true, min: 0, max: 100000 })
        const cr = parseStrictNumber(m.cacheRead, { allowZero: true, min: 0, max: 100000 })
        const cw = parseStrictNumber(m.cacheWrite, { allowZero: true, min: 0, max: 100000 })
        if (inp === null || outp === null || cr === null || cw === null) {
          setPricingErr(tr('errInvalidNumber', lang))
          return
        }
        cleanModels[k] = {
          provider: m.provider || 'Custom',
          note: m.note || '',
          input: inp,
          output: outp,
          cacheRead: cr,
          cacheWrite: cw,
        }
      }
      if (Object.keys(cleanModels).length > 0) {
        patch.models = cleanModels
      }
    }

    setPricingSaving(true)
    setPricingSaveMsg(tr('recalculating', lang))
    try {
      const out = await ctx.rest('/pricing', {
        method: 'PUT',
        body: patch,
      })
      if (out?.ok) {
        await refreshAfterPricingMutation(out.config, tr('savedOk', lang))
      } else {
        setPricingErr(out?.error ? `${tr('saveFailed', lang)}: ${out.error}` : tr('saveFailed', lang))
        setPricingSaveMsg('')
      }
    } catch (err) {
      setPricingErr(String(err?.message || err || tr('saveFailed', lang)))
      setPricingSaveMsg('')
    } finally {
      setPricingSaving(false)
    }
  }, [ctx, lang, pricingCfg, pricingDiff, pricingSaving, pricingChangeCount, refreshAfterPricingMutation])

  const handleDiscardPricing = useCallback(() => {
    const latest = pricingState.data || pricingBaseline
    if (!latest) return
    setPricingBaseline(latest)
    setPricingCfg(latest)
    setStagedFxMeta(null)
    setPricingStale(false)
    setPricingErr('')
    setFxPreview(null)
    setConfirmResetAll(false)
  }, [pricingState.data, pricingBaseline])

  const handleResetAllPricing = useCallback(async () => {
    if (pricingSaving) return
    setPricingErr('')
    setPricingSaving(true)
    setPricingSaveMsg(tr('recalculating', lang))
    try {
      const out = await ctx.rest('/pricing', {
        method: 'PUT',
        body: { resetAll: true },
      })
      if (out?.ok) {
        setFxPreview(null)
        await refreshAfterPricingMutation(out.config, tr('savedOk', lang))
      } else {
        setPricingErr(out?.error || tr('saveFailed', lang))
        setPricingSaveMsg('')
      }
    } catch (err) {
      setPricingErr(String(err?.message || err || tr('saveFailed', lang)))
      setPricingSaveMsg('')
    } finally {
      setPricingSaving(false)
    }
  }, [ctx, lang, pricingSaving, refreshAfterPricingMutation])

  const handleAddCustomModel = useCallback(() => {
    const mk = String(newModelDraft.key || '').trim().toLowerCase()
    if (!pricingCfg) return
    if (!mk) {
      setPricingErr(tr('prErrModelKeyEmpty', lang))
      return
    }
    const inp = parseStrictNumber(newModelDraft.input, { allowZero: true, min: 0, max: 100000 })
    const outp = parseStrictNumber(newModelDraft.output, { allowZero: true, min: 0, max: 100000 })
    const cr = parseStrictNumber(newModelDraft.cacheRead, { allowZero: true, min: 0, max: 100000 })
    const cw = parseStrictNumber(newModelDraft.cacheWrite, { allowZero: true, min: 0, max: 100000 })
    if (inp === null || outp === null || cr === null || cw === null) {
      setPricingErr(tr('errInvalidNumber', lang))
      return
    }
    setPricingErr('')
    setPricingCfg(prev => {
      const existingMeta = prev?.modelMeta?.[mk]
      return {
        ...prev,
        models: {
          ...(prev?.models || {}),
          [mk]: {
            ...(prev?.models?.[mk] || {}),
            provider: String(newModelDraft.provider || existingMeta?.defaultValues?.provider || 'Custom').trim() || 'Custom',
            input: inp,
            output: outp,
            cacheRead: cr,
            cacheWrite: cw,
            note: String(newModelDraft.note || 'Custom model').trim(),
          },
        },
        modelMeta: {
          ...(prev?.modelMeta || {}),
          [mk]: existingMeta
            ? { ...existingMeta, origin: 'override' }
            : { origin: 'custom', isBuiltin: false, sourceUrl: '', syncedFrom: '' },
        },
      }
    })
    setNewModelDraft({ key: '', provider: '', input: '0.5', output: '2.0', cacheRead: '0.05', cacheWrite: '0.5', note: '' })
    setShowAddModel(false)
  }, [newModelDraft, pricingCfg, lang])

  const handleResetSingleModel = useCallback((mk) => {
    if (!pricingCfg) return
    const meta = pricingCfg.modelMeta?.[mk]
    const baseMeta = pricingBaseline?.modelMeta?.[mk]
    const defVals = meta?.defaultValues || baseMeta?.defaultValues
    if (!defVals) return
    setPricingErr('')
    setPricingCfg(prev => ({
      ...prev,
      models: {
        ...(prev?.models || {}),
        [mk]: {
          ...(prev?.models?.[mk] || {}),
          ...defVals,
        },
      },
      modelMeta: {
        ...(prev?.modelMeta || {}),
        [mk]: {
          ...(prev?.modelMeta?.[mk] || {}),
          origin: 'builtin',
        },
      },
    }))
  }, [pricingCfg, pricingBaseline])

  const handleDeleteSingleModel = useCallback((mk) => {
    if (!pricingCfg) return
    const meta = pricingCfg.modelMeta?.[mk]
    if (meta?.isBuiltin) return
    setPricingErr('')
    setPricingCfg(prev => {
      const nextModels = { ...(prev?.models || {}) }
      delete nextModels[mk]
      const nextMeta = { ...(prev?.modelMeta || {}) }
      delete nextMeta[mk]
      return { ...prev, models: nextModels, modelMeta: nextMeta }
    })
  }, [pricingCfg])

  const handleAddChannel = useCallback(() => {
    const ch = String(newChannelDraft.name || '').trim().toLowerCase()
    const mv = parseStrictNumber(newChannelDraft.mult, { allowZero: true, min: 0, max: 100 })
    if (!ch) {
      setPricingErr(tr('prErrChannelEmpty', lang))
      return
    }
    const existingKeys = Object.keys(pricingCfg?.channelMultipliers || {})
    if (existingKeys.some(k => k.toLowerCase() === ch)) {
      setPricingErr(tr('prErrDuplicateChannel', lang, { name: ch }))
      return
    }
    if (mv === null) {
      setPricingErr(tr('errInvalidNumber', lang))
      return
    }
    setPricingErr('')
    setPricingCfg(prev => ({
      ...prev,
      channelMultipliers: { ...(prev?.channelMultipliers || {}), [ch]: mv },
    }))
    setNewChannelDraft({ name: '', mult: '1.0' })
    setShowAddChannel(false)
  }, [newChannelDraft, pricingCfg, lang])

  const handleDeleteChannel = useCallback((ch) => {
    if (!pricingCfg) return
    const builtins = pricingCfg.builtinChannels || []
    if (builtins.includes(ch)) return
    setPricingCfg(prev => {
      const next = { ...(prev?.channelMultipliers || {}) }
      delete next[ch]
      return { ...prev, channelMultipliers: next }
    })
  }, [pricingCfg])

  const handleResetAllChannelsDraft = useCallback(() => {
    if (!pricingCfg) return
    if (!Array.isArray(pricingCfg.builtinChannels) || pricingCfg.builtinChannels.length === 0) {
      setPricingErr(tr('prErrNoBuiltinChannels', lang))
      return
    }
    setPricingErr('')
    const builtins = pricingCfg.builtinChannels
    const nextMap = {}
    for (const b of builtins) {
      nextMap[b] = 1
    }
    setPricingCfg(prev => ({ ...prev, channelMultipliers: nextMap }))
  }, [pricingCfg, lang])

  const handleFetchLiveFx = useCallback(async () => {
    if (fxSyncLoading) return
    setPricingErr('')
    setFxSyncLoading(true)
    try {
      const res = await ctx.rest('/pricing/sync/fx', { method: 'POST', body: { apply: false } })
      if (res?.ok && res.usdToCny) {
        setFxPreview(res)
      } else {
        setPricingErr(res?.error || tr('saveFailed', lang))
      }
    } catch (err) {
      setPricingErr(String(err?.message || err || tr('saveFailed', lang)))
    } finally {
      setFxSyncLoading(false)
    }
  }, [ctx, fxSyncLoading, lang])

  const handleApplyFxPreview = useCallback(async () => {
    if (!fxPreview) return
    setPricingErr('')
    if (pricingChangeCount > 0) {
      // Preserve other unsaved edits by staging FX into draft
      const nextMeta = { source: fxPreview.source, updatedAt: fxPreview.updatedAt, manual: false }
      setPricingCfg(prev => ({
        ...prev,
        usdToCny: fxPreview.usdToCny,
        fxMeta: nextMeta,
      }))
      setStagedFxMeta(nextMeta)
      setFxPreview(null)
      return
    }
    setFxSyncLoading(true)
    try {
      const res = await ctx.rest('/pricing/sync/fx', { method: 'POST', body: { apply: true } })
      if (res?.ok) {
        setFxPreview(null)
        await refreshAfterPricingMutation(res.config, tr('savedOk', lang))
      } else {
        setPricingErr(res?.error || tr('saveFailed', lang))
      }
    } catch (err) {
      setPricingErr(String(err?.message || err || tr('saveFailed', lang)))
    } finally {
      setFxSyncLoading(false)
    }
  }, [ctx, fxPreview, pricingChangeCount, lang, refreshAfterPricingMutation])

  const handlePreviewCatalogSync = useCallback(async () => {
    if (syncLoading) return
    setSyncErr('')
    setSyncLoading(true)
    const usedCustomUrl = syncSource === 'custom_url' ? syncCustomUrl : ''
    try {
      const res = await ctx.rest('/pricing/sync/catalog', {
        method: 'POST',
        body: {
          source: syncSource,
          customUrl: usedCustomUrl,
          apply: false,
        },
      })
      if (res?.ok && res.diff) {
        setSyncPreview({ ...res, customUrl: usedCustomUrl })
        setSyncOverwriteLocked(false)
        const upd = res.diff.updated || []
        const add = res.diff.added || []
        const initialSel = new Set()
        upd.forEach(item => initialSel.add(item.key))
        add.forEach(item => { if (item.isUnmatched) initialSel.add(item.key) })
        setSyncSelected(initialSel)
        setSyncDiffTab(upd.length > 0 ? 'updated' : (add.length > 0 ? 'added' : 'locked'))
        setSyncDiffSearch('')
      } else {
        setSyncErr(res?.error || tr('saveFailed', lang))
      }
    } catch (err) {
      setSyncErr(String(err?.message || err || tr('saveFailed', lang)))
    } finally {
      setSyncLoading(false)
    }
  }, [ctx, syncLoading, syncSource, syncCustomUrl, lang])

  const handleApplyCatalogSync = useCallback(async () => {
    if (!syncPreview || syncApplying || syncSelected.size === 0 || pricingChangeCount > 0) return
    setSyncErr('')
    setSyncApplying(true)
    try {
      const res = await ctx.rest('/pricing/sync/catalog', {
        method: 'POST',
        body: {
          source: syncPreview.source,
          customUrl: syncPreview.source === 'custom_url' ? (syncPreview.customUrl || '') : '',
          apply: true,
          selectedKeys: Array.from(syncSelected),
          overwriteLocked: syncOverwriteLocked,
        },
      })
      if (res?.ok) {
        setSyncModalOpen(false)
        setSyncPreview(null)
        setSyncSelected(new Set())
        setSyncOverwriteLocked(false)
        await refreshAfterPricingMutation(
          res.config,
          tr('prSyncDoneMsg', lang, { applied: res.applied || 0, skipped: res.skippedLocked || 0 })
        )
      } else {
        setSyncErr(res?.error || tr('saveFailed', lang))
      }
    } catch (err) {
      setSyncErr(String(err?.message || err || tr('saveFailed', lang)))
    } finally {
      setSyncApplying(false)
    }
  }, [ctx, syncPreview, syncApplying, syncSelected, syncOverwriteLocked, pricingChangeCount, lang, refreshAfterPricingMutation])

  const handleExportPricing = useCallback(async () => {
    setPricingErr('')
    try {
      const data = await ctx.rest('/pricing/export')
      const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      const day = new Date().toISOString().slice(0, 10)
      a.href = url
      a.download = `agent-monitor-pricing-${day}.json`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => {
        try { URL.revokeObjectURL(url) } catch {}
      }, 1000)
      setPricingSaveMsg(tr('prExportDone', lang))
      scheduleFeedbackClear('pricing', () => setPricingSaveMsg(''), 2200)
    } catch (err) {
      setPricingErr(String(err?.message || err || tr('saveFailed', lang)))
    }
  }, [ctx, lang, scheduleFeedbackClear])

  const handleImportPricing = useCallback(async () => {
    if (importBusy) return
    setImportErr('')
    let parsed
    try {
      parsed = JSON.parse(importText)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Root must be a JSON object')
      }
    } catch {
      setImportErr(tr('prImportErrJson', lang))
      return
    }
    setImportBusy(true)
    try {
      const out = await ctx.rest('/pricing', {
        method: 'PUT',
        body: { importPayload: parsed },
      })
      if (out?.ok) {
        setImportModalOpen(false)
        setImportText('')
        await refreshAfterPricingMutation(out.config, tr('savedOk', lang))
      } else {
        setImportErr(out?.error || tr('saveFailed', lang))
      }
    } catch (err) {
      setImportErr(String(err?.message || err || tr('saveFailed', lang)))
    } finally {
      setImportBusy(false)
    }
  }, [ctx, importBusy, importText, lang, refreshAfterPricingMutation])

  const handlePrefillUnmatched = useCallback((u) => {
    setNewModelDraft({
      key: u?.canonicalModel || '',
      provider: u?.provider && u.provider !== 'OTHER' ? u.provider : '',
      input: '0.5',
      output: '2.0',
      cacheRead: '0.05',
      cacheWrite: '0.5',
      note: 'Added from Hermes usage history',
    })
    setShowAddModel(true)
    setPricingErr('')
  }, [])

  const togglePricingSort = useCallback((colKey) => {
    setPrSort(prev => {
      if (prev.key === colKey) {
        return { key: colKey, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
      }
      const defaultAsc = colKey === 'model' || colKey === 'provider'
      return { key: colKey, dir: defaultAsc ? 'asc' : 'desc' }
    })
  }, [])

  const pricingBaselineRef = useRef(pricingBaseline)
  pricingBaselineRef.current = pricingBaseline

  const handleModelFieldChange = useCallback((mk, field, val) => {
    setPricingCfg(prev => {
      if (!prev?.models?.[mk]) return prev
      const baseMeta = pricingBaselineRef.current?.modelMeta?.[mk]
      const curMeta = prev.modelMeta?.[mk]
      let nextModelMeta = prev.modelMeta
      if (curMeta && baseMeta && curMeta.origin === 'builtin' && baseMeta.origin !== 'builtin') {
        nextModelMeta = {
          ...(prev.modelMeta || {}),
          [mk]: { ...curMeta, origin: baseMeta.origin },
        }
      }
      return {
        ...prev,
        models: { ...prev.models, [mk]: { ...prev.models[mk], [field]: val } },
        modelMeta: nextModelMeta,
      }
    })
  }, [])

  const handleOpenExternal = useCallback((e, url) => {
    if (!shouldInterceptExternalLink(ctx)) return
    if (e && typeof e.preventDefault === 'function') e.preventDefault()
    void openExternalUrl(ctx, url, (copied, safeUrl) => {
      setActionNotice(tr(copied ? 'extLinkCopied' : 'extLinkOpenFailed', lang, { url: safeUrl }))
      scheduleFeedbackClear('actionNotice', () => setActionNotice(''), 3500)
    })
  }, [ctx, lang, scheduleFeedbackClear])

  const handleToggleSyncSelect = useCallback((key, checked) => {
    setSyncSelected(prev => {
      const next = new Set(prev)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })
  }, [])

  // Keyboard shortcut for Pricing tab ('/' focuses search; Escape handled by DialogShell)
  useEffect(() => {
    if (view !== 'settings' || settingsTab !== 'pricing') return undefined
    const onKey = (e) => {
      if (e.key === '/' && !syncModalOpen && !importModalOpen && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = String(document.activeElement?.tagName || '').toUpperCase()
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return
        if (pricingSearchRef.current) {
          e.preventDefault()
          pricingSearchRef.current.focus()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, settingsTab, syncModalOpen, importModalOpen])

  // Stable key list signature so typing in a numeric rate cell never re-sorts rows under the user's cursor
  const pricingModelKeysSig = useMemo(
    () => (pricingCfg?.models ? Object.keys(pricingCfg.models).join('\0') : ''),
    [pricingCfg?.models]
  )
  const pricingModelsRef = useRef(pricingCfg?.models)
  pricingModelsRef.current = pricingCfg?.models

  const pricingDirtySetRef = useRef(pricingDiff.dirtyModelSet)
  pricingDirtySetRef.current = pricingDiff.dirtyModelSet
  const pricingDirtySig = pricingDiff.dirtySig

  const pricingViewData = useMemo(() => {
    const modelsObj = pricingModelsRef.current
    if (!pricingCfg || !modelsObj) {
      return { keys: [], vendors: [], counts: { all: 0, used: 0, custom: 0 } }
    }
    const usageMap = pricingCfg.usageStats?.byModel || {}
    const metaMap = pricingCfg.modelMeta || {}
    const serverModels = pricingBaseline?.models || pricingState.data?.models || {}
    const dirtySet = pricingDirtySetRef.current
    const allRows = Object.entries(modelsObj).map(([mk, m]) => {
      const meta = metaMap[mk] || { origin: 'custom', isBuiltin: false, sourceUrl: '' }
      const usage = usageMap[mk] || null
      const isDirty = dirtySet.has(mk)
      const isUsed = Boolean(usage && (usage.calls > 0 || usage.tokens > 0))
      const isCustomOrMod = meta.origin === 'override' || meta.origin === 'custom' || isDirty
      const sortBase = serverModels[mk] || m
      return {
        key: mk,
        sortBase,
        meta,
        usage,
        isDirty,
        isUsed,
        isCustomOrMod,
        provider: String(m.provider || 'Other'),
        note: String(m.note || ''),
      }
    })

    const vendorCounts = {}
    let usedCount = 0
    let customCount = 0
    for (const r of allRows) {
      vendorCounts[r.provider] = (vendorCounts[r.provider] || 0) + 1
      if (r.isUsed) usedCount += 1
      if (r.isCustomOrMod) customCount += 1
    }
    const vendors = Object.entries(vendorCounts).sort((a, b) => a[0].localeCompare(b[0]))

    const q = prSearch.trim().toLowerCase()
    const filtered = allRows.filter(r => {
      if (prVendor && r.provider !== prVendor) return false
      if (prFilterMode === 'used' && !r.isUsed) return false
      if (prFilterMode === 'custom' && !r.isCustomOrMod) return false
      if (q) {
        const hay = `${r.key} ${r.provider} ${r.note}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    const mul = prSort.dir === 'asc' ? 1 : -1
    filtered.sort((a, b) => {
      if (prSort.key === 'usage') {
        const ac = Number(a.usage?.costUsd || 0)
        const bc = Number(b.usage?.costUsd || 0)
        if (ac !== bc) return (ac - bc) * mul
        const ak = Number(a.usage?.calls || 0)
        const bk = Number(b.usage?.calls || 0)
        if (ak !== bk) return (ak - bk) * mul
        const pv = a.provider.localeCompare(b.provider)
        return pv !== 0 ? pv : a.key.localeCompare(b.key)
      }
      if (prSort.key === 'model') return a.key.localeCompare(b.key) * mul
      if (prSort.key === 'provider') {
        const pv = a.provider.localeCompare(b.provider) * mul
        return pv !== 0 ? pv : a.key.localeCompare(b.key)
      }
      if (['input', 'output', 'cacheRead', 'cacheWrite'].includes(prSort.key)) {
        const av = Number(a.sortBase[prSort.key] || 0)
        const bv = Number(b.sortBase[prSort.key] || 0)
        if (av !== bv) return (av - bv) * mul
        return a.key.localeCompare(b.key)
      }
      return a.key.localeCompare(b.key)
    })

    return {
      keys: filtered.map(r => r.key),
      vendors,
      counts: { all: allRows.length, used: usedCount, custom: customCount },
    }
  }, [pricingModelKeysSig, pricingCfg?.usageStats, pricingCfg?.modelMeta, pricingBaseline, pricingState.data, pricingDirtySig, prSearch, prVendor, prFilterMode, prSort])

  const showCnySub = prShowCnyOverride !== null ? prShowCnyOverride : (currency === 'CNY')

  const handleSaveSettings = useCallback(async () => {
    if (!settingsDraft || settingsSaving || !settingsDirty) return
    setSettingsErr('')
    const timeoutMs = parseStrictInt(settingsDraft.approval_timeout_ms, { min: 2000, max: 26000 })
    if (timeoutMs === null) {
      setSettingsErr(tr('errTimeoutRange', lang))
      return
    }
    const retentionDays = parseStrictInt(settingsDraft.retention_days, { min: 0, max: 3650 })
    if (retentionDays === null) {
      setSettingsErr(tr('errRetentionRange', lang))
      return
    }

    setSettingsSaving(true)
    setSettingsSaveMsg(tr('saving', lang))
    try {
      const aliases = {}
      for (const line of String(settingsDraft.aliasesText || '').split('\n')) {
        const trimmed = line.trim()
        if (!trimmed) continue
        const eq = trimmed.indexOf('=')
        if (eq > 0) {
          const k = trimmed.slice(0, eq).trim()
          const v = trimmed.slice(eq + 1).trim()
          if (k && v) aliases[k] = v
        }
      }
      const ignored = String(settingsDraft.ignoredText || '')
        .split(/[\n,;]+/)
        .map(s => s.trim())
        .filter(Boolean)
      const patterns = String(settingsDraft.patternsText || '')
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean)

      const out = await ctx.rest('/settings', {
        method: 'PUT',
        body: {
          approval_mode: settingsDraft.approval_mode,
          approval_timeout_ms: timeoutMs,
          on_timeout: settingsDraft.on_timeout,
          retention_days: retentionDays,
          high_risk_patterns: patterns,
          include_all_profiles: Boolean(settingsDraft.include_all_profiles),
          show_statusbar_chip: Boolean(settingsDraft.show_statusbar_chip),
          show_kanban_badges: Boolean(settingsDraft.show_kanban_badges),
          show_session_badges: Boolean(settingsDraft.show_session_badges),
          project_aliases: aliases,
          ignored_workspaces: ignored,
        },
      })
      if (out?.ok) {
        recordBackendMeta(out)
        setSettingsStale(false)
        setSettingsSaveMsg(tr('savedOk', lang))
        // Purge all profile-scoped caches & invalidate in-flight requests whenever settings are saved
        purgeScopeCaches()
        await loadSettings({ force: true })
        await loadFacets()
        await loadHud()
        scheduleFeedbackClear('settings', () => setSettingsSaveMsg(''), 2400)
      } else {
        setSettingsErr(out?.error || tr('saveFailed', lang))
        setSettingsSaveMsg('')
      }
    } catch (err) {
      setSettingsErr(String(err?.message || err || tr('saveFailed', lang)))
      setSettingsSaveMsg('')
    } finally {
      setSettingsSaving(false)
    }
  }, [ctx, lang, settingsDraft, settingsSaving, settingsDirty, purgeScopeCaches, loadSettings, loadFacets, loadHud, scheduleFeedbackClear])

  const handleDiscardSettings = useCallback(() => {
    const latest = settingsState.data?.config || settingsBaseline
    if (!latest) return
    setSettingsBaseline(latest)
    setSettingsDraft(buildSettingsDraftFromConfig(latest))
    setSettingsStale(false)
    setSettingsErr('')
  }, [settingsState.data, settingsBaseline])

  const updateSettingsField = (patch) => {
    setSettingsDraft(prev => (prev ? { ...prev, ...patch } : prev))
  }

  const setThemePreference = (next) => {
    const val = next === 'hud' ? 'hud' : 'hermes'
    setThemeMode(val)
    try { localStorage.setItem(THEME_STORAGE_KEY, val) } catch {}
  }

  const facets = facetsState.data
  const snap = hudState.data
  const costSummary = costSummaryState.data
  const costDiagnostics = costDiagnosticsState.data
  const workflowsData = workflowsState.data
  const costProjects = costTabStates.projects.data
  const costProfiles = costTabStates.profiles.data
  const costSessions = costTabStates.sessions.data
  const settingsMeta = settingsState.data

  const k = snap?.kpis || {
    totalTasks: 0, completedTasks: 0, totalTokens: 0, totalCacheTokens: 0,
    totalCostUsd: 0, totalCacheSavingsUsd: 0, activeApps: 0, totalConnectors: 0,
    approvedPct: 100, autoRate: 100, askRate: 0, askedCount: 0, blockedSandbox: 0,
    hoursSaved: 0, tasksPerHour: 0, recentTasksPerMin: 0, avgLatencyMs: 0,
    zRisk: 0, zone: 'AUTO ZONE', inboundItems: 0, outboundDeliverables: 0,
    connCallsPerMin: 0, connAvgLatencyMs: 0,
  }

  // Keep header KPIs aligned with Cost Summary when viewing Cost Ledger
  const headerCalls = (view === 'cost' && costSummary?.totals) ? costSummary.totals.apiCalls : k.totalTasks
  const headerTokens = (view === 'cost' && costSummary?.totals) ? costSummary.totals.totalTokens : k.totalTokens
  const headerCostUsd = (view === 'cost' && costSummary?.totals) ? costSummary.totals.totalCostUsd : k.totalCostUsd

  const hasActiveFacetFilter = Boolean(filters.workspace || filters.provider || filters.model || filters.agent || filters.q)
  const isHistory = filters.range !== 'live'
  const pendingApproval = (snap?.pendingApprovals || []).find(a => a.kind === 'gate' && a.actionable && a.command)
    || snap?.pendingApprovals?.[0]
    || null
  const recentDone = (snap?.tasks || []).filter(t => t.recordKind !== 'approval' && (t.status === 'DONE' || t.status === 'SENT')).slice(0, 2)
  const funnelData = snap?.funnel || null

  // Derive view-scoped error & header health badge (never clobbered by unrelated endpoints)
  const activeViewError = useMemo(() => {
    if (view === 'settings') {
      return settingsTab === 'pricing' ? pricingState.error : settingsState.error
    }
    if (view === 'cost') {
      const activeCostTab = costTab === 'kanban' ? 'workflows' : costTab
      const detailErr = workflowDetailState.error && workflowDetailState.error.code !== '404' && workflowDetailState.error.code !== '403'
        ? workflowDetailState.error
        : null
      const tabErr = activeCostTab === 'workflows'
        ? (costFocus ? detailErr : workflowsState.error)
        : costTabStates[activeCostTab]?.error
      return costSummaryState.error || costDiagnosticsState.error || tabErr
    }
    return hudState.error || facetsState.error
  }, [view, settingsTab, pricingState.error, settingsState.error, costSummaryState.error, costDiagnosticsState.error, workflowsState.error, workflowDetailState.error, costFocus, costTab, costTabStates, hudState.error, facetsState.error])

  // Suppress duplicate top error banner when active Settings tab already renders inline PanelState error
  const settingsPanelShowsInlineError = view === 'settings' && (
    settingsTab === 'pricing'
      ? (pricingState.status === 'error' && !pricingCfg)
      : (settingsState.status === 'error' && !settingsDraft)
  )

  const showVersionSyncBanner = useMemo(() => {
    if (activeViewError) return null
    if (versionSync.state === 'backend-behind') return versionSync
    if (versionSync.state === 'web-stale' && dismissedSyncPairKey !== versionSync.pairKey) {
      return versionSync
    }
    if (
      versionSync.state === 'desktop-stale' &&
      debouncedDesktopPairKey === versionSync.pairKey &&
      dismissedSyncPairKey !== versionSync.pairKey
    ) {
      return versionSync
    }
    return null
  }, [activeViewError, versionSync, debouncedDesktopPairKey, dismissedSyncPairKey])

  const dualBuildSummary = useMemo(() => formatDualBuildSummary(backendMeta), [backendMeta])

  const headerHealth = useMemo(() => {
    if (activeViewError) {
      const is404 = activeViewError.code === '404'
      return {
        dotCls: is404 ? 'am-dot am-dot-a' : 'am-dot am-dot-r',
        pillCls: is404 ? 'am-ver-pill is-warn' : 'am-ver-pill is-err',
        alertLabel: is404 ? tr('statusApi404', lang) : tr('statusOfflineShort', lang),
      }
    }
    if (versionSync.state === 'backend-behind') {
      return {
        dotCls: 'am-dot am-dot-a',
        pillCls: 'am-ver-pill is-warn',
        alertLabel: tr('statusVersionOld', lang),
      }
    }
    if (versionSync.state === 'web-stale' || (versionSync.state === 'desktop-stale' && debouncedDesktopPairKey === versionSync.pairKey)) {
      return {
        dotCls: 'am-dot am-dot-o',
        pillCls: 'am-ver-pill is-info',
        alertLabel: tr('statusUiUpdate', lang),
      }
    }
    if (filters.range === 'live') {
      return {
        dotCls: 'am-dot am-dot-g',
        pillCls: 'am-ver-pill',
        alertLabel: '',
      }
    }
    return {
      dotCls: 'am-dot am-dot-o',
      pillCls: 'am-ver-pill',
      alertLabel: '',
    }
  }, [activeViewError, versionSync.state, versionSync.pairKey, debouncedDesktopPairKey, filters.range, lang])

  const hudInitialLoading = hudState.status === 'loading' && !snap
  const saveSettingsDisabled = !settingsDraft || settingsSaving || settingsState.status !== 'ready'
  const savePricingDisabled = !pricingCfg || pricingSaving || pricingState.status !== 'ready'
  const envApprovalLocked = Boolean(settingsMeta?.envOverrides?.approval_mode)
  const hasUnsavedSettings = Boolean(settingsDirty || pricingDirty)
  const lastDataViewLabel = lastDataView === 'cost' ? tr('viewCost', lang) : tr('viewHud', lang)

  const brandCanReturn = view !== 'hud'
  const brandReturnTarget = view === 'settings' ? lastDataView : 'hud'
  const brandReturnLabel = brandReturnTarget === 'cost' ? tr('viewCost', lang) : tr('viewHud', lang)
  const brandBadgeEl = jsx('div', {
    className: 'am-badge',
    children: themeMode === 'hud'
      ? 'AM'
      : jsx('svg', {
          viewBox: '0 0 24 24', width: 15, height: 15, fill: 'none', stroke: 'currentColor', strokeWidth: 2.1, strokeLinecap: 'round', strokeLinejoin: 'round',
          children: jsx('polyline', { points: '22 12 18 12 15 21 9 3 6 12 2 12' })
        })
  })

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
                  brandCanReturn
                    ? jsx('button', {
                        type: 'button',
                        className: 'am-brand-home clickable',
                        onClick: () => navigateView(brandReturnTarget),
                        title: tr('brandHomeTip', lang, { view: brandReturnLabel }),
                        'aria-label': tr('brandHomeTip', lang, { view: brandReturnLabel }),
                        children: brandBadgeEl
                      })
                    : brandBadgeEl,
                  jsxs('div', {
                    className: 'am-brand-text',
                    children: [
                      jsxs('div', {
                        className: 'am-brand-row',
                        children: [
                          brandCanReturn
                            ? jsx('button', {
                                type: 'button',
                                className: 'am-brand-home clickable',
                                onClick: () => navigateView(brandReturnTarget),
                                title: tr('brandHomeTip', lang, { view: brandReturnLabel }),
                                children: jsx('span', { className: 'am-title', children: 'Agent Monitor' })
                              })
                            : jsx('span', { className: 'am-title', children: 'Agent Monitor' }),
                          (view === 'settings' && settingsTab === 'surfaces')
                            ? jsxs('span', {
                                className: `${headerHealth.pillCls} is-static`,
                                title: dualBuildSummary,
                                children: [
                                  jsx('span', { className: headerHealth.dotCls }),
                                  jsx('span', { children: `v${PLUGIN_VERSION}` }),
                                  headerHealth.alertLabel ? jsx('span', { children: `· ${headerHealth.alertLabel}` }) : null
                                ]
                              })
                            : jsxs('button', {
                                type: 'button',
                                className: headerHealth.pillCls,
                                onClick: openVersionDiagnostics,
                                title: tr('versionBadgeTip', lang, { summary: dualBuildSummary }),
                                children: [
                                  jsx('span', { className: headerHealth.dotCls }),
                                  jsx('span', { children: `v${PLUGIN_VERSION}` }),
                                  headerHealth.alertLabel ? jsx('span', { children: `· ${headerHealth.alertLabel}` }) : null
                                ]
                              }),
                          hotReloadNotice ? jsx('span', { className: 'am-toast-chip', children: hotReloadNotice }) : null
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-sub',
                        children: [
                          jsx('span', { className: 'am-sub-host', children: snap?.host?.hostname || 'hermes' }),
                          jsx('span', { className: 'am-sub-sep', style: { color: 'var(--am-text-muted)' }, children: '·' }),
                          jsx('span', { className: 'am-sub-txt', children: tr('rawDbTag', lang) }),
                          themeMode === 'hud' ? jsx('span', { style: { color: 'var(--am-text-muted)' }, children: '·' }) : null,
                          themeMode === 'hud' ? jsx(LiveClock, { themeMode }) : null
                        ]
                      })
                    ]
                  })
                ]
              }),
              jsxs('div', {
                className: 'am-bar-right',
                children: [
                  view !== 'settings' ? jsxs('div', {
                    className: 'am-kpis',
                    children: [
                      jsxs('div', {
                        className: 'am-vsw',
                        role: 'tablist',
                        children: [
                          jsx('button', { type: 'button', role: 'tab', 'aria-selected': view === 'hud', className: view === 'hud' ? 'active' : '', onClick: () => navigateView('hud'), children: tr('viewHud', lang) }),
                          jsx('button', { type: 'button', role: 'tab', 'aria-selected': view === 'cost', className: view === 'cost' ? 'active' : '', onClick: () => navigateView('cost'), children: tr('viewCost', lang) })
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-kpi-group',
                        title: tr('kpiScopeTip', lang, { range: filters.range.toUpperCase() }),
                        children: [
                          jsxs('div', { className: 'am-kpi', children: [jsx('div', { className: 'am-kpi-l', children: tr('kpiCalls', lang) }), jsx('div', { className: 'am-kpi-v', children: formatCount(headerCalls) })] }),
                          jsxs('div', { className: 'am-kpi', children: [jsx('div', { className: 'am-kpi-l', children: tr('kpiTokens', lang) }), jsx('div', { className: 'am-kpi-v', children: formatCount(headerTokens) })] }),
                          view === 'cost'
                            ? jsxs('div', {
                                className: 'am-kpi am-kpi-cost-active',
                                children: [
                                  jsx('div', { className: 'am-kpi-l', children: tr('kpiEstCost', lang) }),
                                  jsx('div', { className: 'am-kpi-v am-orange', children: formatMoney(headerCostUsd, currency, fx) })
                                ]
                              })
                            : jsxs('div', {
                                className: 'am-kpi am-kpi-cost',
                                role: 'button',
                                tabIndex: 0,
                                onClick: () => navigateView('cost'),
                                onKeyDown: onKeyActivate(() => navigateView('cost')),
                                title: tr('costKpiTooltip', lang),
                                children: [
                                  jsx('div', { className: 'am-kpi-l', children: tr('kpiEstCost', lang) }),
                                  jsx('div', { className: 'am-kpi-v am-orange', children: formatMoney(headerCostUsd, currency, fx) })
                                ]
                              }),
                          view === 'cost'
                            ? jsxs('div', {
                                className: 'am-kpi',
                                children: [
                                  jsx('div', { className: 'am-kpi-l', children: tr('kpiPriced', lang) }),
                                  jsx('div', {
                                    className: 'am-kpi-v am-amber',
                                    children: costSummary?.totals?.pricedCoveragePct != null
                                      ? Number(costSummary.totals.pricedCoveragePct).toFixed(1) + '%'
                                      : '—'
                                  })
                                ]
                              })
                            : jsxs('div', { className: 'am-kpi', children: [jsx('div', { className: 'am-kpi-l', children: tr('kpiApproved', lang) }), jsx('div', { className: 'am-kpi-v am-amber', children: Number(k.approvedPct ?? 100).toFixed(1) + '%' })] }),
                        ]
                      })
                    ]
                  }) : jsxs('div', {
                    className: 'am-settings-nav',
                    children: [
                      jsx('button', {
                        type: 'button',
                        className: 'am-btn',
                        onClick: () => navigateView(lastDataView),
                        children: tr('backToView', lang, { view: lastDataViewLabel })
                      }),
                      jsx('span', { style: { color: 'var(--am-text-muted)' }, children: '·' }),
                      jsx('span', { className: 'am-settings-crumb', children: tr('settingsPageTitle', lang) }),
                      hasUnsavedSettings ? jsx('span', { className: 'am-chip am-chip-warn', children: tr('settingsUnsavedTip', lang) }) : null
                    ]
                  }),

                  jsxs('div', {
                    className: 'am-bar-tools',
                    children: [
                      jsxs('div', {
                        ref: prefsWrapRef,
                        className: 'am-popover-wrap',
                        children: [
                          jsx('button', {
                            type: 'button',
                            className: `am-icon-btn${prefsOpen ? ' active' : ''}`,
                            onClick: () => setPrefsOpen(v => !v),
                            title: tr('prefsBtnTitle', lang),
                            'aria-label': tr('prefsBtnTitle', lang),
                            'aria-expanded': prefsOpen,
                            'aria-haspopup': 'dialog',
                            children: jsxs('svg', {
                              viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
                              children: [
                                jsx('line', { x1: 4, y1: 6, x2: 20, y2: 6 }),
                                jsx('circle', { cx: 9, cy: 6, r: 2, fill: 'var(--am-surface)' }),
                                jsx('line', { x1: 4, y1: 12, x2: 20, y2: 12 }),
                                jsx('circle', { cx: 15, cy: 12, r: 2, fill: 'var(--am-surface)' }),
                                jsx('line', { x1: 4, y1: 18, x2: 20, y2: 18 }),
                                jsx('circle', { cx: 10, cy: 18, r: 2, fill: 'var(--am-surface)' })
                              ]
                            })
                          }),
                          prefsOpen ? jsxs('div', {
                            className: 'am-prefs-pop',
                            role: 'dialog',
                            'aria-label': tr('prefsPopoverTitle', lang),
                            children: [
                              jsx('div', { className: 'am-prefs-head', children: tr('prefsPopoverTitle', lang) }),
                              jsxs('div', {
                                className: 'am-prefs-row',
                                children: [
                                  jsx('span', { className: 'am-prefs-label', children: tr('prefsThemeLabel', lang) }),
                                  jsxs('div', {
                                    className: 'am-prefs-seg',
                                    children: [
                                      jsx('button', { type: 'button', className: themeMode === 'hermes' ? 'active' : '', onClick: () => setThemePreference('hermes'), children: tr('prefsThemeNative', lang) }),
                                      jsx('button', { type: 'button', className: themeMode === 'hud' ? 'active' : '', onClick: () => setThemePreference('hud'), children: tr('prefsThemeHud', lang) })
                                    ]
                                  })
                                ]
                              }),
                              jsxs('div', {
                                className: 'am-prefs-row',
                                children: [
                                  jsx('span', { className: 'am-prefs-label', children: tr('prefsCurrencyLabel', lang) }),
                                  jsxs('div', {
                                    className: 'am-prefs-seg',
                                    children: [
                                      jsx('button', { type: 'button', className: currency === 'CNY' ? 'active' : '', onClick: () => setSharedCurrency('CNY'), children: 'CNY ¥' }),
                                      jsx('button', { type: 'button', className: currency === 'USD' ? 'active' : '', onClick: () => setSharedCurrency('USD'), children: 'USD $' })
                                    ]
                                  })
                                ]
                              }),
                              jsxs('div', {
                                className: 'am-prefs-row',
                                children: [
                                  jsx('span', { className: 'am-prefs-label', children: tr('prefsLangLabel', lang) }),
                                  jsxs('div', {
                                    className: 'am-prefs-seg',
                                    children: [
                                      jsx('button', { type: 'button', className: lang === 'zh' ? 'active' : '', onClick: () => setSharedLang('zh'), children: '中文' }),
                                      jsx('button', { type: 'button', className: lang === 'en' ? 'active' : '', onClick: () => setSharedLang('en'), children: 'EN' })
                                    ]
                                  })
                                ]
                              })
                            ]
                          }) : null
                        ]
                      }),
                      jsx('button', {
                        type: 'button',
                        className: `am-icon-btn${syncStatus === 'ok' ? ' is-ok' : syncStatus === 'error' ? ' is-err' : ''}`,
                        onClick: handleSyncHermes,
                        disabled: syncStatus === 'syncing',
                        title: syncText || tr('refreshTooltip', lang),
                        'aria-label': tr('refreshTooltip', lang),
                        children: jsxs('svg', {
                          className: syncStatus === 'syncing' ? 'am-spin' : undefined,
                          viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
                          children: [
                            jsx('path', { d: 'M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }),
                            jsx('path', { d: 'M3 3v5h5' }),
                            jsx('path', { d: 'M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16' }),
                            jsx('path', { d: 'M16 16h5v5' })
                          ]
                        })
                      }),
                      view !== 'settings' ? jsx('span', { className: 'am-tool-sep', 'aria-hidden': 'true' }) : null,
                      view !== 'settings' ? jsxs('button', {
                        type: 'button',
                        className: 'am-icon-btn',
                        onClick: toggleSettingsView,
                        title: hasUnsavedSettings ? tr('settingsUnsavedTip', lang) : tr('settingsBtnTitle', lang),
                        'aria-label': tr('viewSettings', lang),
                        children: [
                          jsxs('svg', {
                            viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
                            children: [
                              jsx('circle', { cx: 12, cy: 12, r: 3 }),
                              jsx('path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' })
                            ]
                          }),
                          hasUnsavedSettings ? jsx('span', { className: 'am-dirty-dot', 'aria-hidden': 'true' }) : null
                        ]
                      }) : null
                    ]
                  })
                ]
              })
            ]
          }),

          // FILTER CONTROL BAR (hidden on global Settings page)
          view !== 'settings' ? jsxs('div', {
            className: 'am-filters',
            children: [
              jsx('div', {
                className: 'am-ranges',
                children: ['live', '15m', '1h', '6h', '24h', '7d', '30d', 'all'].map(r =>
                  jsx('button', {
                    type: 'button',
                    className: `am-rbtn ${r === 'live' ? 'live' : ''} ${filters.range === r ? 'active' : ''}`,
                    onClick: () => setFilters(prev => ({ ...prev, range: r })),
                    children: r === 'live' ? tr('liveBadge', lang) : r.toUpperCase()
                  }, r)
                )
              }),
              jsxs('div', {
                className: 'am-facets',
                children: [
                  jsxs('select', {
                    className: 'am-select',
                    'aria-label': tr('ariaFilterProject', lang),
                    value: filters.workspace,
                    onChange: e => setFilters(prev => ({ ...prev, workspace: e.target.value })),
                    children: [
                      jsx('option', { value: '', children: tr('projectAll', lang) }),
                      ...(facets?.projects || facets?.workspaces || []).map(w =>
                        jsx('option', { value: w.value, children: `${w.displayName || formatWorkspaceLabel(w.value, lang)} (${formatMoney(w.costUsd || 0, currency, fx)})` }, w.value)
                      )
                    ]
                  }),
                  jsxs('select', {
                    className: 'am-select',
                    'aria-label': tr('ariaFilterVendor', lang),
                    value: filters.provider,
                    onChange: e => setFilters(prev => ({ ...prev, provider: e.target.value })),
                    children: [
                      jsx('option', { value: '', children: tr('providerAll', lang) }),
                      ...(facets?.providers || []).map(p =>
                        jsx('option', { value: p.value, children: `${p.value} (${formatMoney(p.costUsd || 0, currency, fx)})` }, p.value)
                      )
                    ]
                  }),
                  jsxs('select', {
                    className: 'am-select',
                    'aria-label': tr('ariaFilterModel', lang),
                    value: filters.model,
                    onChange: e => setFilters(prev => ({ ...prev, model: e.target.value })),
                    children: [
                      jsx('option', { value: '', children: tr('modelAll', lang) }),
                      ...(facets?.models || []).map(m =>
                        jsx('option', { value: m.value, children: `${m.value} (${formatMoney(m.costUsd || 0, currency, fx)})` }, m.value)
                      )
                    ]
                  }),
                  jsxs('select', {
                    className: 'am-select',
                    'aria-label': tr('ariaFilterAgent', lang),
                    value: filters.agent,
                    onChange: e => setFilters(prev => ({ ...prev, agent: e.target.value })),
                    children: [
                      jsx('option', { value: '', children: tr('agentAll', lang) }),
                      ...(facets?.agents || []).map(a =>
                        jsx('option', { value: a.value, children: `${a.value} (${formatMoney(a.costUsd || 0, currency, fx)})` }, a.value)
                      )
                    ]
                  }),
                  jsx('input', {
                    className: 'am-input am-search-input',
                    type: 'search',
                    'aria-label': tr('ariaSearchFilter', lang),
                    placeholder: tr('searchPlaceholder', lang),
                    value: searchDraft,
                    onChange: e => setSearchDraft(e.target.value),
                  }),
                  hasActiveFacetFilter
                    ? jsx('button', {
                        type: 'button',
                        className: 'am-btn',
                        onClick: () => {
                          setSearchDraft('')
                          setFilters(prev => ({ ...prev, workspace: '', provider: '', model: '', agent: '', q: '' }))
                        },
                        children: tr('resetFilters', lang)
                      })
                    : null
                ]
              })
            ]
          }) : null,

          // BACKEND ERROR / 4-STATE VERSION HANDSHAKE BANNER (deduplicated against Settings inline PanelState)
          (activeViewError && !settingsPanelShowsInlineError)
            ? jsx(BackendErrorBanner, { error: activeViewError, onRetry: retryCurrentView, ctx, lang })
            : (showVersionSyncBanner ? (
            showVersionSyncBanner.state === 'backend-behind' ? jsxs('div', {
              className: 'am-bar am-warn-banner',
              children: [
                jsx('span', {
                  className: 'am-mono am-amber',
                  style: { flex: 1 },
                  children: tr('syncBackendBehind', lang, {
                    serverVer: showVersionSyncBanner.serverVersion === 'legacy'
                      ? 'legacy'
                      : `v${showVersionSyncBanner.serverVersion}`,
                    actual: showVersionSyncBanner.actualApiVersion,
                    uiVer: showVersionSyncBanner.uiVersion,
                    expected: showVersionSyncBanner.expectedApiVersion,
                  })
                }),
                jsx('button', { type: 'button', className: 'am-btn', onClick: retryCurrentView, children: tr('retryConnect', lang) })
              ]
            }) : showVersionSyncBanner.state === 'web-stale' ? jsxs('div', {
              className: 'am-bar am-info-banner',
              children: [
                jsx('span', {
                  className: 'am-mono',
                  style: { flex: 1, color: 'var(--am-text)' },
                  children: tr('syncWebStale', lang, {
                    serverVer: showVersionSyncBanner.serverVersion,
                    serverUiBuild: showVersionSyncBanner.serverUiBuild || 'latest',
                    uiVer: showVersionSyncBanner.uiVersion,
                    uiBuild: showVersionSyncBanner.uiBuild,
                  })
                }),
                jsxs('div', {
                  style: { display: 'flex', gap: 6, flexShrink: 0 },
                  children: [
                    jsx('button', { type: 'button', className: 'am-btn active', onClick: () => { try { window.location.reload() } catch {} }, children: tr('reloadPageBtn', lang) }),
                    jsx('button', { type: 'button', className: 'am-btn', onClick: () => dismissSyncPair(showVersionSyncBanner.pairKey), children: tr('dismissBtn', lang) })
                  ]
                })
              ]
            }) : jsxs('div', {
              className: 'am-bar am-info-banner',
              children: [
                jsx('span', {
                  className: 'am-mono',
                  style: { flex: 1, color: 'var(--am-text)' },
                  children: tr(showVersionSyncBanner.isDevBuildDiff ? 'syncDesktopStaleDev' : 'syncDesktopStaleRelease', lang, {
                    serverVer: showVersionSyncBanner.serverVersion,
                    serverUiBuild: showVersionSyncBanner.serverUiBuild || 'latest',
                    uiVer: showVersionSyncBanner.uiVersion,
                    uiBuild: showVersionSyncBanner.uiBuild,
                  })
                }),
                jsx('button', { type: 'button', className: 'am-btn', onClick: () => dismissSyncPair(showVersionSyncBanner.pairKey), children: tr('dismissBtn', lang) })
              ]
            })
          ) : null),

          // INLINE ACTION ERROR / INFO NOTICE BANNERS (isolated from backend offline state)
          actionError ? jsxs('div', {
            className: 'am-bar am-offline',
            children: [
              jsx('span', { className: 'am-mono am-red', style: { flex: 1 }, children: actionError }),
              jsx('button', { type: 'button', className: 'am-btn', onClick: () => setActionError(''), children: tr('dismissBtn', lang) })
            ]
          }) : null,
          actionNotice ? jsxs('div', {
            className: 'am-bar am-info-banner',
            children: [
              jsx('span', { className: 'am-mono', style: { flex: 1, color: 'var(--am-text)' }, children: actionNotice }),
              jsx('button', { type: 'button', className: 'am-btn', onClick: () => setActionNotice(''), children: tr('dismissBtn', lang) })
            ]
          }) : null,

          // FIRST-RUN EMPTY STATE GUIDE
          (!activeViewError && !emptyHintDismissed && snap && k.totalTasks === 0 && !hasActiveFacetFilter && view !== 'settings') ? jsxs('div', {
            className: 'am-bar',
            style: { borderColor: 'var(--am-accent-border)', background: 'var(--am-accent-soft)' },
            children: [
              jsx('span', { className: 'am-mono', style: { color: 'var(--am-text)', flex: 1 }, children: tr('emptyGuide', lang) }),
              jsxs('div', {
                style: { display: 'flex', gap: 6, flexShrink: 0 },
                children: [
                  jsx('button', { type: 'button', className: 'am-btn active', onClick: handleSyncHermes, children: syncText || tr('syncBtn', lang) }),
                  jsx('button', { type: 'button', className: 'am-btn', onClick: () => setEmptyHintDismissed(true), children: tr('gotIt', lang) })
                ]
              })
            ]
          }) : null,

          // VIEW 1: LIVE HUD
          view === 'hud' ? jsx(HudView, {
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
          }) : null,

          // VIEW 2: COST LEDGER
          view === 'cost' ? jsx(CostLedgerView, {
            costTab,
            setCostTab,
            currency,
            lang,
            themeMode,
            fx,
            filters,
            setFilters,
            costSummaryState,
            costDiagnosticsState,
            workflowsState,
            workflowDetailState,
            costTabStates,
            sessionsOffset,
            setSessionsOffset,
            workflowsOffset,
            setWorkflowsOffset,
            workflowSort,
            setWorkflowSort,
            sessionHint,
            setSessionHint,
            excludeCron,
            setExcludeCron,
            wasteExpanded,
            setWasteExpanded,
            costFocus,
            setCostFocus,
            loadCostBase,
            loadCostTab: () => loadCostTab({ force: true }),
            loadWorkflowDetail,
            openSessionSafe,
            openSessionModal,
            openSurfacesSettings,
            jumpToWorkflow,
            jumpToSessionHint,
            costSummary,
            costDiagnostics,
            workflowsData,
            costProjects,
            costProfiles,
            costSessions,
            currentQs: qs,
            includeAllProfiles: Boolean(
              costDiagnostics?.includeAllProfiles ??
              workflowsData?.includeAllProfiles ??
              settingsMeta?.config?.include_all_profiles ??
              false
            ),
          }) : null,

          // VIEW 3: STANDALONE PLUGIN SETTINGS (Guard & Approvals + Model Pricing + UI Surfaces & Data Sources)
          view === 'settings' ? jsxs('div', {
            style: { display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minHeight: 0 },
            children: [
              jsxs('div', {
                className: 'am-panel',
                style: { flex: 1, minHeight: 420 },
                children: [
                  jsxs('div', {
                    style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingBottom: 8, marginBottom: 10, borderBottom: '1px solid var(--am-border)', flexWrap: 'wrap' },
                    children: [
                      jsx('div', {
                        style: { display: 'flex', gap: 5, flexWrap: 'wrap' },
                        role: 'tablist',
                        children: [
                          ['guard', tr('settingsTabGuard', lang)],
                          ['pricing', tr('settingsTabPricing', lang)],
                          ['surfaces', tr('settingsTabSurfaces', lang)],
                        ].map(([id, label]) =>
                          jsx('button', {
                            type: 'button',
                            role: 'tab',
                            'aria-selected': settingsTab === id,
                            className: `am-btn am-btn-tab ${settingsTab === id ? 'active' : ''}`,
                            onClick: () => setSettingsTab(id),
                            children: label
                          }, id)
                        )
                      }),
                      settingsTab === 'pricing'
                        ? jsxs('div', {
                            style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
                            children: [
                              pricingChangeCount > 0 ? jsx('button', {
                                type: 'button',
                                className: 'am-btn am-btn-tab',
                                disabled: pricingSaving,
                                onClick: handleDiscardPricing,
                                children: tr('prDiscardChanges', lang)
                              }) : null,
                              jsx('button', {
                                type: 'button',
                                className: `am-btn am-btn-tab ${pricingChangeCount > 0 || pricingSaveMsg ? 'active' : ''}`,
                                style: { minWidth: 96 },
                                disabled: savePricingDisabled || (pricingChangeCount === 0 && !pricingSaveMsg),
                                onClick: handleSavePricing,
                                children: pricingSaveMsg || (pricingChangeCount > 0 ? tr('prSaveCountBtn', lang, { n: pricingChangeCount }) : tr('prNoPendingChanges', lang))
                              })
                            ]
                          })
                        : jsxs('div', {
                            style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
                            children: [
                              settingsDirty ? jsx('button', {
                                type: 'button',
                                className: 'am-btn am-btn-tab',
                                disabled: settingsSaving,
                                onClick: handleDiscardSettings,
                                children: tr('prDiscardChanges', lang)
                              }) : null,
                              jsx('button', {
                                type: 'button',
                                className: `am-btn am-btn-tab ${settingsDirty || settingsSaveMsg ? 'active' : ''}`,
                                style: { minWidth: 64 },
                                disabled: saveSettingsDisabled || (!settingsDirty && !settingsSaveMsg),
                                onClick: handleSaveSettings,
                                children: settingsSaveMsg || (settingsDirty ? tr('saveBtn', lang) : tr('prNoPendingChanges', lang))
                              })
                            ]
                          })
                    ]
                  }),

                  // Stale notice when background updates arrived while user had unsaved edits
                  ((settingsTab !== 'pricing' && settingsStale) || (settingsTab === 'pricing' && pricingStale)) ? jsxs('div', {
                    className: 'am-bar am-warn-banner',
                    style: { marginBottom: 8 },
                    children: [
                      jsx('span', { className: 'am-mono am-amber', children: tr('settingsStaleNotice', lang) }),
                      jsx('button', { type: 'button', className: 'am-btn', onClick: () => loadSettings({ force: true }), children: tr('reloadNow', lang) })
                    ]
                  }) : null,

                  (settingsTab !== 'pricing' ? settingsErr : pricingErr) ? jsx('div', {
                    className: 'am-bar am-offline',
                    style: { marginBottom: 8 },
                    children: jsx('span', { className: 'am-mono am-red', children: settingsTab !== 'pricing' ? settingsErr : pricingErr })
                  }) : null,

                  // SETTINGS TAB 1: GUARD & APPROVALS
                  settingsTab === 'guard' ? jsx(SettingsGuardTab, {
                    lang,
                    settingsState,
                    settingsDraft,
                    loadSettings,
                    updateSettingsField,
                    settingsMeta,
                    envApprovalLocked,
                  }) : null,

                  // SETTINGS TAB 2: MODEL PRICING & FX
                  settingsTab === 'pricing' ? jsx(SettingsPricingTab, {
                    currency,
                    lang,
                    themeMode,
                    pricingState,
                    pricingCfg,
                    setPricingCfg,
                    pricingDiff,
                    setStagedFxMeta,
                    pricingSaving,
                    newModelDraft,
                    setNewModelDraft,
                    showAddModel,
                    setShowAddModel,
                    prSearch,
                    setPrSearch,
                    prVendor,
                    setPrVendor,
                    prFilterMode,
                    setPrFilterMode,
                    prSort,
                    setPrSort,
                    setPrShowCnyOverride,
                    prExpandChannels,
                    setPrExpandChannels,
                    showAddChannel,
                    setShowAddChannel,
                    newChannelDraft,
                    setNewChannelDraft,
                    confirmResetAll,
                    setConfirmResetAll,
                    fxSyncLoading,
                    fxPreview,
                    setFxPreview,
                    setSyncModalOpen,
                    setSyncErr,
                    setSyncPreview,
                    setSyncSelected,
                    setSyncOverwriteLocked,
                    setImportModalOpen,
                    setImportErr,
                    pricingSearchRef,
                    pricingChangeCount,
                    loadSettings,
                    handleResetAllPricing,
                    handleAddCustomModel,
                    handleResetSingleModel,
                    handleDeleteSingleModel,
                    handleAddChannel,
                    handleDeleteChannel,
                    handleResetAllChannelsDraft,
                    handleFetchLiveFx,
                    handleApplyFxPreview,
                    handleExportPricing,
                    handlePrefillUnmatched,
                    togglePricingSort,
                    handleModelFieldChange,
                    handleOpenExternal,
                    pricingViewData,
                    showCnySub,
                  }) : null,

                  // SETTINGS TAB 3: UI SURFACES & DATA SOURCES
                  settingsTab === 'surfaces' ? jsx(SettingsSurfacesTab, {
                    lang,
                    backendMeta,
                    settingsState,
                    settingsDraft,
                    loadSettings,
                    versionSync,
                    updateSettingsField,
                    settingsMeta,
                    dualBuildSummary,
                  }) : null
                ]
              })
            ]
          }) : null
        ]
      }),

      jsx(SessionDetailModal, {
        currency,
        lang,
        fx,
        sessionModal,
        setSessionModal,
        openSessionSafe,
        openSessionModal,
      }),

      jsx(CatalogSyncModal, {
        lang,
        syncModalOpen,
        setSyncModalOpen,
        syncSource,
        setSyncSource,
        syncCustomUrl,
        setSyncCustomUrl,
        syncLoading,
        syncApplying,
        syncErr,
        setSyncErr,
        syncPreview,
        setSyncPreview,
        syncDiffTab,
        setSyncDiffTab,
        syncDiffSearch,
        setSyncDiffSearch,
        syncSelected,
        setSyncSelected,
        syncOverwriteLocked,
        setSyncOverwriteLocked,
        syncVisibleLimit,
        setSyncVisibleLimit,
        pricingChangeCount,
        handleDiscardPricing,
        handlePreviewCatalogSync,
        handleApplyCatalogSync,
        handleToggleSyncSelect,
      }),

      jsx(PricingImportModal, {
        lang,
        importModalOpen,
        setImportModalOpen,
        importText,
        setImportText,
        importErr,
        setImportErr,
        importBusy,
        importFileRef,
        handleImportPricing,
      }),

      jsx(UnsavedNavModal, {
        lang,
        pendingNavAction,
        setPendingNavAction,
        confirmPendingNavAction,
      }),

      // GLOBAL CHART HOVER / PINNED TOOLTIP OVERLAY (Subscribed directly to $chartTip)
      jsx(ChartTooltipOverlay, {})
    ]
  })
}

// === module: ui-src/07-surfaces.js ===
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
