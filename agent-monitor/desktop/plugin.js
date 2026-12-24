// Agent Telemetry Monitor & Cost Ledger — Native Hermes Desktop Plugin
// Auto-generated from ui-src/*.js by scripts/build-ui.mjs (zero external build dependencies).
// Loaded uncompiled by Hermes Desktop using @hermes/plugin-sdk, react, and react/jsx-runtime.

import {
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
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
    subtitle: 'HERMES NATIVE · DIRECT RAW-DB TELEMETRY & COST LEDGER',
    viewHud: 'LIVE HUD',
    viewCost: 'COST LEDGER',
    viewSettings: 'SETTINGS',
    themeNative: '◐ Theme',
    themeHud: '◈ Classic HUD',
    syncBtn: '↻ Refresh',
    syncing: '↻ Refreshing...',
    syncFailed: 'Refresh failed',
    statusLive: 'RAW DB · LIVE',
    statusHistory: 'RAW DB · {range}',
    statusApi404: 'API 404',
    statusVersionOld: 'BACKEND OUTDATED',
    statusOfflineShort: 'OFFLINE',
    statusDegraded: 'DEGRADED',
    kpiScopeTip: 'Metrics reflect selected range ({range})',
    kpiFiltered: 'FILTERED',
    costKpiTooltip: 'Switch to multi-dimensional Cost Ledger',
    projectAll: 'Project: All',
    providerAll: 'Vendor: All',
    modelAll: 'Model: All',
    agentAll: 'Agent: All',
    searchPlaceholder: 'Search tasks, prompts, commands...',
    resetFilters: 'Reset',
    retryConnect: 'Retry',
    dismissBtn: 'Dismiss',
    err404: 'Backend route {endpoint} returned 404. The Agent Monitor backend may be disabled or running an older version — enable/update the plugin and restart Hermes Gateway, then click Retry.',
    errVersionDrift: 'Backend plugin API version (v{actual}) is older than this UI expects (v{expected}). Update the Agent Monitor backend plugin and restart Hermes Gateway to unlock all features.',
    errGeneric: 'Monitor backend request failed ({endpoint}). Verify the Agent Monitor plugin is running and restart Hermes Gateway if needed.',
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
    approvalFailed: 'Approval submission failed',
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
    tabKanban: 'Kanban Chains',
    tabSessions: 'Sessions',
    settingsTabGuard: 'Guard & Approvals',
    settingsTabPricing: 'Model Pricing & FX',
    settingsTabSurfaces: 'UI Surfaces & Data Sources',
    savePricingBtn: 'Save Pricing',
    saveSettingsBtn: 'Save Settings',
    saving: 'Saving...',
    savedOk: '✓ Saved',
    recalculating: 'Applying...',
    saveFailed: 'Save failed',
    resetPatternsBtn: 'Reset Defaults',
    addModelBtn: '+ Add Model',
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
    modelCallsTitle: 'MODEL CALLS',
    toolsTitle: 'TOOLS',
    noModelCalls: 'No model calls recorded for this session',
    noToolCalls: 'No tool calls recorded for this session',
    currentSession: 'Focused session',
    pendingApprovalsHeader: 'Pending High-Risk Approvals',
    statusOffline: 'Backend offline · Enable plugin & restart Gateway',
    statusLegacyFallback: 'Legacy backend (no /live-pulse) · Showing 24h fallback',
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
    pinnedLock: 'Pinned ×',
    unpinTitle: 'Click to unpin',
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
    funnelPipeline: 'PIPELINE · FLOW',
    funnelToolsPerCall: '{n} tools/call',
    stageSignals: '① Signals',
    stageApiCalls: '② Model Calls',
    stageGuard: '③ Guard Pass',
    stageDelivered: '④ Delivered',
    blockedShort: 'blk',
    funnelCacheHit: 'CACHE HIT {pct}%',
    funnelOutRecent: 'OUT · RECENT',
    clickForDetail: 'Click for detail',
    openOriginalChat: 'Open original chat',
    noDeliverables: 'No deliverables in window',
    funnelDragHint: 'IN {inCount} → OUT {outCount} · Drag to rotate 3D funnel',
    // Cost Ledger (06-page.js)
    costTotalTitle: 'TOTAL COST',
    pricedSuffix: '{pct}% PRICED',
    costCacheSavingsTitle: 'CACHE SAVINGS',
    cacheReadPrefix: 'Cache read {tokens}',
    costKanbanTitle: 'KANBAN CHAINS',
    chainsSuffix: '{n} CHAINS',
    linkedSessionsNote: '{n} linked sessions · deduped',
    costBurnRateTitle: 'BURN RATE',
    avgPerSession: 'AVG / SESSION',
    dailyBurnPrefix: 'Daily {cost} · {n} sess',
    costTrendTitle: 'COST TREND',
    costTrendLegend: 'BAR=Bucket · LINE=Cumulative',
    modelCostTitle: 'MODEL COST SHARE',
    officialList: 'OFFICIAL LIST',
    noModelCostData: 'No model spend in selected range',
    crossProfileNote: 'Cross-profile project totals ({n} projects{extra}) · Click row to filter',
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
    thProjectReqId: 'Project / Task ID',
    thKanbanTitle: 'Kanban Card Title',
    thStatus: 'Status',
    thChainCost: 'Chain Cost',
    thChildSessions: 'Sub / Sess',
    thRoleBreakdown: 'Role Breakdown',
    thSessionTitle: 'Session Title',
    thProjectRole: 'Project / Agent',
    thKanbanCard: 'Kanban Card',
    thTreeCost: 'Tree Cost (incl. Sub)',
    thDirectSessionCost: 'Session Cost',
    thTokensCalls: 'Tokens / Calls',
    thActions: 'Actions',
    sharedSplit: ' (shared 1/{n})',
    noProjectsData: 'No project costs in selected range',
    noProfilesData: 'No profile usage in selected range',
    noKanbanData: 'No linked Kanban task chains in selected range',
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
    fxRateLabel: 'FX USD→CNY:',
    thCanonicalModel: 'Canonical Model',
    thVendor: 'Vendor',
    thInputRate: 'Input ($/1M)',
    thOutputRate: 'Output ($/1M)',
    thCacheRead: 'Cache Read',
    thCacheWrite: 'Cache Write',
    thNote: 'Note',
    desktopSurfacesCardTitle: 'HERMES DESKTOP UI SURFACES',
    webSurfacesHiddenHint: 'Desktop statusbar, Kanban badges, and sidebar session tags are available in Hermes Desktop.',
    toggleStatusbarChip: 'Statusbar live cost & approval chip',
    toggleKanbanBadges: 'Kanban card & chain cost badges',
    toggleSessionBadges: 'Sidebar session row cost tags',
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
    sbOfflineBanner: 'Backend unreachable ({detail}). Enable Agent Monitor and restart Hermes Gateway.',
    sbLegacyBanner: 'Backend API outdated — showing 24h fallback. Restart Gateway to enable live pulse.',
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
    subtitle: 'HERMES 原生 · 原始库直读遥测与多维成本账本',
    viewHud: 'LIVE HUD',
    viewCost: 'COST 账本',
    viewSettings: 'SETTINGS 配置',
    themeNative: '◐ 跟随主题',
    themeHud: '◈ 经典 HUD',
    syncBtn: '↻ 刷新缓存',
    syncing: '↻ 刷新中...',
    syncFailed: '刷新失败',
    statusLive: 'RAW DB · LIVE',
    statusHistory: 'RAW DB · {range}',
    statusApi404: 'API 404',
    statusVersionOld: '后端版本滞后',
    statusOfflineShort: '后端离线',
    statusDegraded: '降级模式',
    kpiScopeTip: '当前顶栏汇总口径：{range}',
    kpiFiltered: '已筛选',
    costKpiTooltip: '点击切换多维成本账本',
    projectAll: '项目: 全部',
    providerAll: '厂商: 全部',
    modelAll: '模型: 全部',
    agentAll: 'Agent: 全部',
    searchPlaceholder: '搜索任务 / 需求 / 命令...',
    resetFilters: '重置筛选',
    retryConnect: '重试连接',
    dismissBtn: '关闭',
    err404: '后端接口 {endpoint} 返回 404。可能是 Agent Monitor 插件未启用，或内存中的后端路由版本滞后。请更新/启用插件并重启 Hermes Gateway 后点击重试。',
    errVersionDrift: '后端插件 API 版本 (v{actual}) 低于前端所需版本 (v{expected})，部分新功能不可用。请更新后端插件并重启 Hermes Gateway。',
    errGeneric: '监控后端请求失败（{endpoint}），请确认 Agent Monitor 插件运行正常，必要时重启 Hermes Gateway。',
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
    approvalFailed: '审批提交失败',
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
    tabKanban: '看板任务链',
    tabSessions: '会话明细',
    settingsTabGuard: '审批与安全守护',
    settingsTabPricing: '模型价目与汇率',
    settingsTabSurfaces: '界面集成与数据源',
    savePricingBtn: '保存价目表',
    saveSettingsBtn: '保存插件配置',
    saving: '保存中...',
    savedOk: '✓ 已保存生效',
    recalculating: '实时生效中...',
    saveFailed: '保存失败',
    resetPatternsBtn: '恢复默认规则',
    addModelBtn: '+ 添加自定义模型',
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
    modelCallsTitle: '模型调用记录',
    toolsTitle: '工具调用记录',
    noModelCalls: '该会话暂无模型调用记录',
    noToolCalls: '该会话暂无工具调用记录',
    currentSession: '当前会话',
    pendingApprovalsHeader: '待审批高危命令',
    statusOffline: '后端未挂载 · 请启用插件并重启 Gateway',
    statusLegacyFallback: '后端版本滞后（无 /live-pulse）· 展示 24h 降级数据',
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
    pinnedLock: '已锁定 ×',
    unpinTitle: '点击解除锁定',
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
    funnelPipeline: 'PIPELINE · 漏斗转化',
    funnelToolsPerCall: '{n} tools/call',
    stageSignals: '① 输入信号',
    stageApiCalls: '② 模型调用',
    stageGuard: '③ 安全门控',
    stageDelivered: '④ 完成交付',
    blockedShort: '拦',
    funnelCacheHit: 'CACHE 命中 {pct}%',
    funnelOutRecent: 'OUT · 最近交付',
    clickForDetail: '点击看明细',
    openOriginalChat: '打开原对话',
    noDeliverables: '当前窗口暂无交付记录',
    funnelDragHint: 'IN {inCount} → OUT {outCount} · 拖拽旋转 3D 漏斗',
    // Cost Ledger (06-page.js)
    costTotalTitle: 'TOTAL COST · 总成本',
    pricedSuffix: '{pct}% 已定价',
    costCacheSavingsTitle: 'CACHE SAVINGS · 缓存节省',
    cacheReadPrefix: '缓存读 {tokens}',
    costKanbanTitle: 'KANBAN CHAINS · 任务链',
    chainsSuffix: '{n} 条链路',
    linkedSessionsNote: '{n} 关联会话 · 均摊去重',
    costBurnRateTitle: 'BURN RATE · 均价/日耗',
    avgPerSession: '单会话均耗',
    dailyBurnPrefix: '日均 {cost} · {n} 会话',
    costTrendTitle: 'COST TREND · 成本时间分布',
    costTrendLegend: 'BAR=分段 · LINE=累计',
    modelCostTitle: 'MODEL COST · 模型花费占比',
    officialList: '官方目录价',
    noModelCostData: '当前范围内暂无模型花费',
    crossProfileNote: '按项目跨 Profile 汇总（{n} 个项目{extra}）· 点击行筛选',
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
    thProjectReqId: '项目 / 需求ID',
    thKanbanTitle: '需求看板标题',
    thStatus: '状态',
    thChainCost: '任务链成本',
    thChildSessions: '子卡 / 会话',
    thRoleBreakdown: '角色成本拆解',
    thSessionTitle: '会话标题',
    thProjectRole: '项目 / 角色',
    thKanbanCard: '需求卡',
    thTreeCost: '含子Agent总成本',
    thDirectSessionCost: '本会话成本',
    thTokensCalls: 'Token / 调用',
    thActions: '操作',
    sharedSplit: ' (共享均摊 1/{n})',
    noProjectsData: '当前范围内暂无项目花费记录',
    noProfilesData: '当前范围内暂无 Profile 用量记录',
    noKanbanData: '当前范围内暂无关联看板任务链',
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
    fxRateLabel: '汇率 USD→CNY:',
    thCanonicalModel: '标准模型名',
    thVendor: '厂商',
    thInputRate: 'Input ($/1M)',
    thOutputRate: 'Output ($/1M)',
    thCacheRead: 'Cache Read',
    thCacheWrite: 'Cache Write',
    thNote: '说明',
    desktopSurfacesCardTitle: 'HERMES 桌面原生界面集成开关',
    webSurfacesHiddenHint: '状态栏胶囊、看板成本徽章与侧边栏会话标签仅在 Hermes Desktop 客户端生效。',
    toggleStatusbarChip: '底部状态栏实时花费胶囊',
    toggleKanbanBadges: 'Kanban 卡片成本与任务链徽章',
    toggleSessionBadges: '侧边栏会话列表花费标签',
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
    sbOfflineBanner: '后端暂不可达（{detail}）。请启用 Agent Monitor 插件并重启 Hermes Gateway。',
    sbLegacyBanner: '后端 API 版本滞后，当前展示 24h 降级快照。重启 Gateway 以启用实时推送。',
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
      text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v ?? ''))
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
  --am-mono: var(--dt-font-mono, "JetBrains Mono", "SF Mono", "Fira Code", ui-monospace, Menlo, monospace);
  --am-sans: var(--dt-font-sans, var(--portal-font-body, "Inter", "PingFang SC", "Noto Sans SC", -apple-system, BlinkMacSystemFont, sans-serif));
  --am-backdrop: rgba(0, 0, 0, 0.36);

  background: var(--am-bg);
  color: var(--am-text);
  font-family: var(--am-sans);
  font-size: 12px;
  /* @web-root-height */ height: 100%;
  width: 100%;
  overflow: hidden;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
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
.am-bar button, .am-bar input, .am-bar select, .am-bar .am-kpi-cost,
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
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: nowrap;
  padding: 8px 12px; background: var(--am-surface); border: 1px solid var(--am-border); border-radius: var(--am-radius-panel);
  flex-shrink: 0;
}
.am-brand { display: flex; align-items: center; gap: 9px; min-width: 0; flex: 1 1 auto; }
.am-brand-text { min-width: 0; overflow: hidden; display: flex; flex-direction: column; }
.am-badge {
  width: 30px; height: 30px; border-radius: 7px;
  background: var(--am-accent-soft); color: var(--am-accent); border: 1px solid var(--am-accent-border);
  font-family: var(--am-mono); font-weight: 700; font-size: 12px;
  display: grid; place-items: center; flex-shrink: 0;
}
.am-root[data-theme="hud"] .am-badge {
  border-radius: 5px; border: none;
  background: linear-gradient(135deg, #ff7a33, #c2410c); color: #120905; font-weight: 800; font-size: 13px;
  box-shadow: 0 0 16px rgba(255, 107, 43, 0.32);
}
.am-sub {
  font-family: var(--am-sans); font-size: 10px; color: var(--am-text-dim); letter-spacing: .01em;
  display: flex; align-items: center; gap: 5px; flex-wrap: nowrap; min-width: 0;
}
.am-sub-txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.am-root[data-theme="hud"] .am-sub { font-family: var(--am-mono); font-size: 9px; letter-spacing: .05em; }
.am-title {
  font-family: var(--am-sans); font-size: 14px; font-weight: 600; letter-spacing: -.01em; margin-top: 1px; color: var(--am-text);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.am-root[data-theme="hud"] .am-title { font-family: var(--am-mono); font-weight: 700; letter-spacing: .04em; }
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
.am-kpi-cost { cursor: pointer; padding: 3px 8px; border-radius: var(--am-radius-ctrl); border: 1px solid var(--am-accent-border); background: var(--am-accent-soft); transition: border-color .15s ease; }
.am-kpi-cost:hover { border-color: var(--am-accent); }
.am-bar-actions {
  border-left: 1px solid var(--am-border); padding-left: 10px; text-align: right; flex-shrink: 0;
  display: flex; flex-direction: column; align-items: flex-end; gap: 3px;
}
.am-bar-btns { display: flex; gap: 4px; flex-wrap: nowrap; justify-content: flex-end; }
.am-vsw { display: inline-flex; border: 1px solid var(--am-border); border-radius: var(--am-radius-ctrl); overflow: hidden; background: var(--am-surface-2); padding: 2px; gap: 2px; flex-shrink: 0; }
.am-vsw button {
  background: transparent; border: none; color: var(--am-text-dim); font-family: var(--am-sans);
  font-size: 11px; font-weight: 600; padding: 4px 8px; border-radius: calc(var(--am-radius-ctrl) - 2px);
  cursor: pointer; transition: all .14s ease; white-space: nowrap;
}
.am-vsw button:hover { color: var(--am-text); }
.am-vsw button.active { background: var(--am-surface); color: var(--am-text); box-shadow: inset 0 0 0 1px var(--am-border-hi); }
.am-root[data-theme="hud"] .am-vsw { padding: 0; gap: 0; border-color: var(--am-border-hi); background: #120e0c; }
.am-root[data-theme="hud"] .am-vsw button { font-family: var(--am-mono); font-size: 10px; font-weight: 700; padding: 5px 8px; border-radius: 0; }
.am-root[data-theme="hud"] .am-vsw button.active { background: var(--am-accent); color: #120905; box-shadow: none; }
.am-btn {
  background: var(--am-surface-ctrl); border: 1px solid var(--am-border); color: var(--am-text-2);
  font-family: var(--am-sans); font-size: 11px; font-weight: 500; padding: 4px 8px; border-radius: var(--am-radius-ctrl);
  cursor: pointer; transition: all .14s ease; white-space: nowrap;
}
.am-btn:hover:not(:disabled) { border-color: var(--am-border-hi); color: var(--am-text); background: var(--am-surface-hover); }
.am-btn.active { background: var(--am-accent-soft); border-color: var(--am-accent-border); color: var(--am-accent); font-weight: 600; }
.am-btn:disabled, .am-gbtn:disabled, .am-radio-card:disabled { opacity: 0.45; cursor: not-allowed; }
.am-root[data-theme="hud"] .am-btn { background: #171311; border-color: var(--am-border-hi); font-family: var(--am-mono); font-size: 10px; padding: 3px 7px; }
.am-root[data-theme="hud"] .am-btn:hover:not(:disabled) { border-color: var(--am-accent); color: #fff; background: rgba(255, 107, 43, 0.16); }
.am-root[data-theme="hud"] .am-btn.active { background: var(--am-accent); border-color: var(--am-accent); color: #120905; font-weight: 700; }
.am-filters {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  padding: 6px 10px; background: var(--am-surface); border: 1px solid var(--am-border); border-radius: var(--am-radius-panel);
  flex-shrink: 0;
}
.am-ranges { display: flex; gap: 3px; flex-wrap: wrap; flex-shrink: 0; }
.am-rbtn {
  background: transparent; border: 1px solid transparent; color: var(--am-text-dim);
  font-family: var(--am-mono); font-size: 10px; font-weight: 600; padding: 3px 8px; border-radius: var(--am-radius-ctrl); cursor: pointer; transition: all .14s ease;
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
  height: 26px; padding: 0 24px 0 9px; max-width: 175px; min-width: 104px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.am-input {
  height: 26px; padding: 0 9px; max-width: 220px;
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
.am-chart-tip {
  position: fixed; z-index: 9500; min-width: 204px; max-width: 296px;
  padding: 9px 11px; border-radius: var(--am-radius-ctrl);
  background: color-mix(in srgb, var(--am-surface) 95%, transparent);
  backdrop-filter: blur(10px);
  border: 1px solid var(--am-border-hi);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.24);
  color: var(--am-text); font-family: var(--am-sans); font-size: 11px; line-height: 1.4;
  pointer-events: none;
}
.am-chart-tip.compact { min-width: 164px; max-width: 230px; padding: 7px 9px; }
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
  display: inline-flex; gap: 2px; padding: 2px;
  border: 1px solid var(--am-border); border-radius: var(--am-radius-ctrl); background: var(--am-surface-2);
}
.am-ftabs button {
  background: transparent; border: none; color: var(--am-text-dim);
  font-family: var(--am-sans); font-size: 10px; font-weight: 600;
  padding: 2px 7px; border-radius: calc(var(--am-radius-ctrl) - 2px); cursor: pointer; transition: all .14s ease; white-space: nowrap;
}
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
  background: color-mix(in srgb, var(--am-surface) 84%, transparent);
  backdrop-filter: blur(8px);
  border: 1px solid var(--am-border); border-radius: var(--am-radius-ctrl);
  padding: 6px 8px; pointer-events: auto;
  display: flex; flex-direction: column; gap: 3px;
}
.am-root[data-theme="hud"] .am-fcard {
  background: rgba(13, 11, 10, 0.84); border-color: var(--am-border-hi);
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
  background: color-mix(in srgb, var(--am-surface) 76%, transparent);
  backdrop-filter: blur(4px); padding: 2px 8px; border-radius: 999px;
  border: 1px solid var(--am-border); pointer-events: none; z-index: 2; white-space: nowrap;
}
.am-callout {
  position: relative; width: 100%; pointer-events: auto;
  background: color-mix(in srgb, var(--am-surface) 95%, transparent);
  backdrop-filter: blur(8px);
  border: 1px solid var(--am-red-border); border-radius: var(--am-radius-ctrl);
  padding: 8px 9px; z-index: 4; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18);
}
.am-root[data-theme="hud"] .am-callout {
  background: rgba(16, 10, 10, 0.94); border-color: rgba(244, 63, 94, 0.65); box-shadow: 0 0 22px rgba(244, 63, 94, 0.22);
}
.am-offline { border-color: var(--am-red-border) !important; background: var(--am-red-soft) !important; }
.am-warn-banner { border-color: var(--am-amber-border) !important; background: var(--am-amber-soft) !important; }
.am-state-box {
  flex: 1; min-height: 110px; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 8px; padding: 20px 16px; text-align: center; border-radius: var(--am-radius-ctrl);
  background: var(--am-surface-2); border: 1px dashed var(--am-border); color: var(--am-text-dim);
}
.am-state-box.compact { min-height: 64px; padding: 12px 10px; border: none; background: transparent; }
.am-state-box.error {
  background: var(--am-red-soft); border: 1px solid var(--am-red-border); color: var(--am-red);
}
.am-state-msg { max-width: 560px; font-family: var(--am-mono); font-size: 11px; line-height: 1.5; }
.am-gbtn {
  flex: 1; font-family: var(--am-sans); font-size: 10px; font-weight: 600; padding: 4px 7px;
  border-radius: var(--am-radius-chip); cursor: pointer; border: 1px solid transparent;
}
.am-gbtn-ok { background: var(--am-green-soft); border-color: var(--am-green-border); color: var(--am-green); }
.am-gbtn-no { background: var(--am-red-soft); border-color: var(--am-red-border); color: var(--am-red); }
.am-cost-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.am-cost-hero { font-family: var(--am-mono); font-size: 23px; font-weight: 800; font-variant-numeric: tabular-nums; margin: 4px 0; color: var(--am-text); }
.am-cost-charts { display: grid; grid-template-columns: 1.35fr 1fr; gap: 8px; height: 215px; }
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
  width: 68px; background: var(--am-surface-2); border: 1px solid var(--am-border-hi); color: var(--am-accent-bright);
  font-family: var(--am-mono); font-size: 11px; padding: 3px 6px; border-radius: var(--am-radius-chip); text-align: right;
}
.am-modal-bg {
  position: fixed; inset: 0; background: var(--am-backdrop); backdrop-filter: blur(4px); z-index: 9999;
  display: grid; place-items: center; padding: max(16px, var(--am-win-inset-top, 0px)) 16px 16px;
}
.am-modal {
  width: min(860px, 94vw); max-height: 85vh; overflow-y: auto;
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
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 8px 10px; border-radius: var(--am-radius-ctrl); border: 1px solid var(--am-border); background: var(--am-surface);
}
.am-diag-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.am-diag-box {
  padding: 8px 10px; border-radius: var(--am-radius-ctrl); border: 1px solid var(--am-border);
  background: var(--am-surface); font-family: var(--am-mono);
}
.am-prov-row {
  display: grid; grid-template-columns: 74px 1fr 34px 66px; align-items: center; gap: 7px;
  padding: 2px 4px; border-radius: 4px; cursor: pointer; transition: background .12s ease;
}
.am-prov-row:hover { background: var(--am-surface-hover); }
.am-prov-row.active { background: var(--am-accent-soft); outline: 1px solid var(--am-accent-border); }
@media (max-width: 1320px) {
  .am-sub-txt { display: none; }
}
@media (max-width: 1160px) {
  .am-bar { flex-wrap: wrap; row-gap: 8px; }
  .am-kpis { width: 100%; justify-content: space-between; flex-wrap: wrap; }
  .am-bar-actions { border-left: none; padding-left: 0; }
}
@media (max-width: 1280px) {
  .am-frail { width: 164px; }
  .am-frail-r { width: 178px; }
}
@media (max-width: 1120px) {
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
const PLUGIN_VERSION = '1.7.1'
const EXPECTED_API_VERSION = 2
const POLL_LIVE_MS = 5000
const PULSE_FALLBACK_MS = 12000
const BADGE_FALLBACK_MS = 30000
const SEARCH_DEBOUNCE_MS = 220
const STYLE_ID = 'agent-monitor-hud-style'
const THEME_STORAGE_KEY = 'am_desktop_theme'
const CURRENCY_STORAGE_KEY = 'am_desktop_currency'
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
const $kanbanBadges = atom({ tasks: {}, usdToCny: 7.25 })
const $sessionBadges = atom({ sessions: {}, usdToCny: 7.25 })
const $currency = atom(readSavedCurrency())
const $requestedView = atom(null)
const $liveEventTick = atom(0)
const $livePushConnected = atom(false)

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

function formatMoney(usd, currency, fx = 7.25, variant = 'standard') {
  const raw = Number(usd || 0)
  const safe = Number.isFinite(raw) ? raw : 0
  const rate = Number(fx) > 0 ? Number(fx) : 7.25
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

function sanitizeDisplayTitle(raw, fallback = 'Untitled session') {
  let s = String(raw || '').trim()
  if (!s) return fallback
  // Strip noisy internal orchestration / attachment wrappers if present
  s = s.replace(/^\[ASYNC DELEGATION[^\]]*\]\s*/i, '')
  s = s.replace(/^\[DELEGATION[^\]]*\]\s*/i, '')
  s = s.replace(/(?:^|\s)@file:[^\s]+/gi, ' ')
  s = s.replace(/\(\s*~home\s*\)/gi, '')
  s = s.replace(/\s+/g, ' ').trim()
  return s || fallback
}

function formatWorkspaceLabel(ws, lang) {
  const s = String(ws || '').trim()
  if (!s || s === '~home' || s === '~tmp' || s.startsWith('~profile:')) {
    return tr('unmappedGeneral', lang)
  }
  return s
}

function classifyApiError(err, endpoint) {
  const raw = String(err?.message || err || 'Unknown error')
  const ep = String(endpoint || '').split('?')[0] || '/api'
  const is404 = /\b404\b|Not Found/i.test(raw)
  return {
    code: is404 ? '404' : 'error',
    endpoint: ep,
    raw,
  }
}

function formatApiErrorText(errObj, lang) {
  if (!errObj) return ''
  if (errObj.code === 'version') {
    return tr('errVersionDrift', lang, { actual: errObj.actual ?? 1, expected: EXPECTED_API_VERSION })
  }
  if (errObj.code === '404') {
    return `${tr('err404', lang, { endpoint: errObj.endpoint })} (${errObj.raw})`
  }
  return `${tr('errGeneric', lang, { endpoint: errObj.endpoint })} (${errObj.raw})`
}

function inspectApiVersion(payload) {
  if (!payload || typeof payload !== 'object') return null
  const ver = Number(payload.apiVersion || 0)
  if (ver >= EXPECTED_API_VERSION) return null
  return {
    code: 'version',
    actual: ver || 1,
    expectedPluginVersion: PLUGIN_VERSION,
    pluginVersion: payload.pluginVersion || 'legacy',
  }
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
// Desktop Native Window Controls Safe-Area Detector
// ---------------------------------------------------------------------------
function resolveCssLengthPx(hostEl, cssExpr) {
  if (!cssExpr || typeof document === 'undefined') return 0
  const trimmed = String(cssExpr).trim()
  if (!trimmed) return 0
  const directPx = /^(-?[\d.]+)px$/i.exec(trimmed)
  if (directPx) return Number(directPx[1]) || 0
  try {
    const parent = hostEl || document.body || document.documentElement
    const probe = document.createElement('div')
    probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;height:0;overflow:hidden;'
    probe.style.width = trimmed
    parent.appendChild(probe)
    const w = probe.getBoundingClientRect().width
    probe.remove()
    return Number.isFinite(w) ? w : 0
  } catch {
    return 0
  }
}

function measureWindowControlsTopInset(rootEl) {
  if (!rootEl || typeof window === 'undefined' || typeof document === 'undefined') return 0
  const rootRect = rootEl.getBoundingClientRect()
  if (rootRect.width <= 0 || rootRect.height <= 0) return 0

  let controlsBottom = 0
  let controlsLeft = window.innerWidth

  const ctrlEl = document.querySelector('[data-window-controls]')
  if (ctrlEl) {
    const cr = ctrlEl.getBoundingClientRect()
    if (cr.width > 0 && cr.height > 0) {
      controlsBottom = Math.max(controlsBottom, cr.bottom)
      controlsLeft = Math.min(controlsLeft, cr.left)
    }
  }

  const wco = typeof navigator !== 'undefined' ? navigator.windowControlsOverlay : null
  if (wco && wco.visible && typeof wco.getTitlebarAreaRect === 'function') {
    try {
      const trRect = wco.getTitlebarAreaRect()
      const rightGap = window.innerWidth - (trRect.x + trRect.width)
      if (rightGap > 24 && trRect.height > 0) {
        controlsBottom = Math.max(controlsBottom, trRect.y + trRect.height)
        controlsLeft = Math.min(controlsLeft, trRect.x + trRect.width)
      }
    } catch {
      // ignore WCO probe failure
    }
  }

  const docEl = document.documentElement
  if (controlsBottom === 0 && docEl) {
    const hasEndAttr = docEl.hasAttribute('data-window-controls-end')
    const cs = getComputedStyle(docEl)
    const rightPx = resolveCssLengthPx(docEl, cs.getPropertyValue('--window-controls-right'))
    if (hasEndAttr || rightPx > 24) {
      const topNativePx = resolveCssLengthPx(docEl, cs.getPropertyValue('--window-native-top'))
      const portalTopPx = docEl.getAttribute('data-shell') === 'portal' && window.innerWidth >= 640
        ? resolveCssLengthPx(docEl, cs.getPropertyValue('--portal-workspace-inset-top')) +
          resolveCssLengthPx(docEl, cs.getPropertyValue('--portal-chat-bar-height'))
        : 0
      controlsBottom = Math.max(topNativePx, portalTopPx, 36)
      controlsLeft = Math.min(controlsLeft, window.innerWidth - Math.max(rightPx, 138))
    }
  }

  if (controlsBottom === 0 && docEl) {
    const explicitRight = docEl.style.getPropertyValue('--window-controls-right').trim()
    const isDesktopHost = docEl.hasAttribute('data-shell') ||
      (typeof navigator !== 'undefined' && /electron/i.test(navigator.userAgent || ''))
    const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent || '')
    const isFullscreen = Boolean(document.fullscreenElement)
    if (isDesktopHost && !isMac && !isFullscreen && explicitRight !== '0px' && rootRect.top < 36 && rootRect.right > window.innerWidth - 150) {
      controlsBottom = docEl.getAttribute('data-shell') === 'portal' && window.innerWidth >= 640 ? 54 : 38
      controlsLeft = window.innerWidth - 148
    }
  }

  if (controlsBottom <= 0) return 0

  const overlapsRight = rootRect.right > controlsLeft + 2
  const overlapTop = controlsBottom - rootRect.top
  if (!overlapsRight || overlapTop <= 2) return 0

  return Math.min(72, Math.ceil(overlapTop))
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
  const dpr = Math.min(window.devicePixelRatio || 1, 4)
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
  const end = new Date(ts + Math.max(1000, bucketMs || 60_000))
  const sDate = `${pad2(start.getMonth() + 1)}-${pad2(start.getDate())}`
  const eDate = `${pad2(end.getMonth() + 1)}-${pad2(end.getDate())}`
  if (bucketMs >= 20 * 3600_000) {
    const endInc = new Date(ts + bucketMs - 1000)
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
    let rafId = 0
    const measure = () => {
      const rect = el.getBoundingClientRect()
      const w = Math.max(0, Math.round(rect.width))
      const h = Math.max(0, Math.round(rect.height))
      setSize(prev => (prev.w === w && prev.h === h ? prev : { w, h }))
    }
    const schedule = () => {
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
      document.fonts.ready.then(schedule).catch(() => {})
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      if (ro) ro.disconnect()
      window.removeEventListener('resize', schedule)
    }
  }, [ref])
  return size
}

function ChartTooltipOverlay({ tip, onUnpin }) {
  const lang = useValue($lang)
  const tipRef = useRef(null)
  const [pos, setPos] = useState({ left: -9999, top: -9999 })

  useEffect(() => {
    if (!tip) return
    const el = tipRef.current
    const vw = window.innerWidth || 1280
    const vh = window.innerHeight || 800
    const tw = el ? el.offsetWidth : (tip.compact ? 190 : 256)
    const th = el ? el.offsetHeight : (tip.compact ? 72 : 165)
    const margin = 12
    const offset = 14
    let left = (tip.clientX || 0) + offset
    if (left + tw > vw - margin) {
      left = (tip.clientX || 0) - tw - offset
    }
    left = Math.max(margin, Math.min(vw - tw - margin, left))
    let top = (tip.clientY || 0) - th - 10
    if (top < margin) {
      top = (tip.clientY || 0) + offset
    }
    top = Math.max(margin, Math.min(vh - th - margin, top))
    setPos({ left: Math.round(left), top: Math.round(top) })
  }, [tip])

  if (!tip) return null

  return jsxs('div', {
    ref: tipRef,
    className: `am-chart-tip${tip.compact ? ' compact' : ''}${tip.pinned ? ' pinned' : ''}`,
    style: { left: pos.left, top: pos.top },
    onClick: e => e.stopPropagation(),
    children: [
      jsxs('div', {
        className: 'am-tip-head',
        children: [
          jsx('span', { className: 'am-tip-title', children: tip.title }),
          tip.badge
            ? jsx('span', { className: `am-tip-badge ${tip.badge.tone || 'ok'}`, children: tip.badge.text })
            : (tip.pinned ? jsx('span', { className: 'am-tip-badge pin', onClick: onUnpin, title: tr('unpinTitle', lang), children: tr('pinnedLock', lang) }) : null)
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
          tip.pinned ? jsx('span', { className: 'am-tip-badge pin', onClick: onUnpin, children: tr('closeShort', lang) }) : null
        ]
      })
    ]
  })
}

function WorkerSparkChart({ series, bucketMs, range, currency, fx, onTip, pinnedTip }) {
  const lang = useValue($lang)
  const wrapRef = useRef(null)
  const gradId = useSvgId('am-worker-grad')
  const { w, h } = useChartSize(wrapRef)
  const [hoverIdx, setHoverIdx] = useState(null)
  const bMs = resolveBucketMs(series, bucketMs)
  const pinnedIdx = pinnedTip && pinnedTip.chartId === 'worker' ? pinnedTip.idx : null
  const activeIdx = pinnedIdx !== null ? pinnedIdx : hoverIdx

  if (!series || series.length < 2) {
    return jsx('div', { ref: wrapRef, className: 'am-cwrap', children: jsx('div', { className: 'am-chart-empty', children: tr('waitingThroughput', lang) }) })
  }

  const padL = 3, padR = 4, padT = 6, padB = 4
  const pw = Math.max(10, w - padL - padR)
  const ph = Math.max(10, h - padT - padB)
  const vals = series.map(b => Number(b.tasks || 0))
  const maxVal = Math.max(4, ...vals)
  const pts = vals.map((v, i) => ({
    x: padL + (i / (vals.length - 1)) * pw,
    y: padT + ph - (v / maxVal) * ph,
  }))
  const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')
  const areaD = `${lineD} L${pts[pts.length - 1].x.toFixed(2)},${(padT + ph).toFixed(2)} L${pts[0].x.toFixed(2)},${(padT + ph).toFixed(2)} Z`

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
    if (pinnedTip) return
    const idx = resolveIdx(e)
    setHoverIdx(idx)
    onTip(buildPayload(idx, e.clientX, e.clientY, false))
  }
  const onLeave = () => {
    setHoverIdx(null)
    if (!pinnedTip) onTip(null)
  }
  const onClick = (e) => {
    e.stopPropagation()
    const idx = resolveIdx(e)
    if (pinnedIdx === idx) onTip(null)
    else onTip(buildPayload(idx, e.clientX, e.clientY, true))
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
}

function ThroughputChart({ series, bucketMs, range, currency, fx, themeMode, onTip, pinnedTip }) {
  const lang = useValue($lang)
  const wrapRef = useRef(null)
  const areaGradId = useSvgId('am-tp-area')
  const { w, h } = useChartSize(wrapRef)
  const [hoverIdx, setHoverIdx] = useState(null)
  const bMs = resolveBucketMs(series, bucketMs)
  const pinnedIdx = pinnedTip && pinnedTip.chartId === 'throughput' ? pinnedTip.idx : null
  const activeIdx = pinnedIdx !== null ? pinnedIdx : hoverIdx

  if (!series || series.length < 2) {
    return jsx('div', { ref: wrapRef, className: 'am-cwrap', children: jsx('div', { className: 'am-chart-empty', children: tr('waitingSeries', lang) }) })
  }

  const vals = series.map(b => Number(b.tasks || 0))
  const riskCounts = series.map(b => Number(b.asked || 0) + Number(b.blocked || 0))
  const hasRisk = riskCounts.some(v => v > 0)
  const yScale = niceAxisTicks(Math.max(4, ...vals), 3, true)

  const padL = 36, padR = 10, padT = 8, padB = 20
  const pw = Math.max(20, w - padL - padR)
  const ph = Math.max(20, h - padT - padB)
  const slotW = Math.max(4, pw / Math.max(1, series.length - 1))

  const toX = (i) => padL + (i / (series.length - 1)) * pw
  const toY = (v) => padT + ph - (Math.min(yScale.max, v) / Math.max(1, yScale.max)) * ph

  const mainPts = vals.map((v, i) => ({ x: toX(i), y: toY(v) }))
  const mainD = mainPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')
  const areaD = `${mainD} L${mainPts[mainPts.length - 1].x.toFixed(2)},${(padT + ph).toFixed(2)} L${mainPts[0].x.toFixed(2)},${(padT + ph).toFixed(2)} Z`
  const xTickIdxs = pickTickIndices(series.length, Math.max(3, Math.floor(pw / 86)))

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
    if (pinnedTip) return
    const idx = resolveIdx(e)
    setHoverIdx(idx)
    onTip(buildPayload(idx, e.clientX, e.clientY, false))
  }
  const onLeave = () => {
    setHoverIdx(null)
    if (!pinnedTip) onTip(null)
  }
  const onClick = (e) => {
    e.stopPropagation()
    const idx = resolveIdx(e)
    if (pinnedIdx === idx) onTip(null)
    else onTip(buildPayload(idx, e.clientX, e.clientY, true))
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
}

function ConnectorHeatmapChart({ heatmap, range, themeMode, onTip, pinnedTip }) {
  const lang = useValue($lang)
  const wrapRef = useRef(null)
  const { w, h } = useChartSize(wrapRef)
  const [hoverCell, setHoverCell] = useState(null)

  const rows = heatmap?.rows || []
  const cols = heatmap?.cols || 18
  const fromTs = heatmap?.from || 0
  const bMs = heatmap?.bucketMs || 0
  const pinnedCell = pinnedTip && pinnedTip.chartId === 'heatmap' ? pinnedTip.cell : null
  const activeCell = pinnedCell || hoverCell

  if (!rows.length) {
    return jsx('div', { ref: wrapRef, className: 'am-cwrap', children: jsx('div', { className: 'am-chart-empty', children: tr('noConnectorHeatmap', lang) }) })
  }

  let maxCell = 1
  for (const r of rows) {
    for (const v of (r.cells || [])) {
      if (v > maxCell) maxCell = v
    }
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
                  style: { cursor: 'pointer' },
                  onPointerMove: e => {
                    if (pinnedTip) return
                    setHoverCell({ rIdx, cIdx })
                    onTip(buildPayload(rIdx, cIdx, e.clientX, e.clientY, false))
                  },
                  onPointerLeave: () => {
                    setHoverCell(null)
                    if (!pinnedTip) onTip(null)
                  },
                  onClick: e => {
                    e.stopPropagation()
                    if (pinnedCell && pinnedCell.rIdx === rIdx && pinnedCell.cIdx === cIdx) onTip(null)
                    else onTip(buildPayload(rIdx, cIdx, e.clientX, e.clientY, true))
                  }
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
        }) : null
      ]
    }) : null
  })
}

function CostTrendChart({ series, bucketMs, range, currency, fx, totalCostUsd, onTip, pinnedTip }) {
  const lang = useValue($lang)
  const wrapRef = useRef(null)
  const barGradId = useSvgId('am-cost-bar-grad')
  const { w, h } = useChartSize(wrapRef)
  const [hoverIdx, setHoverIdx] = useState(null)
  const mult = currency === 'CNY' ? (Number(fx) || 7.25) : 1
  const bMs = resolveBucketMs(series, bucketMs)
  const pinnedIdx = pinnedTip && pinnedTip.chartId === 'costTrend' ? pinnedTip.idx : null
  const activeIdx = pinnedIdx !== null ? pinnedIdx : hoverIdx

  if (!series || series.length === 0) {
    return jsx('div', { ref: wrapRef, className: 'am-cwrap', children: jsx('div', { className: 'am-chart-empty', children: tr('noCostSeries', lang) }) })
  }

  const usdVals = series.map(b => Number(b.costUsd || 0))
  const displayVals = usdVals.map(v => v * mult)
  let runningUsd = 0
  const cumUsds = usdVals.map(v => (runningUsd += v))
  const runningDisp = runningUsd * mult
  const totalDisplayedUsd = Math.max(runningUsd, Number(totalCostUsd || 0))

  const barScale = niceAxisTicks(Math.max(0.01, ...displayVals), 4, false)
  const intervalCount = Math.max(1, barScale.ticks.length - 1)
  const cumScale = niceAlignedAxis(Math.max(0.01, runningDisp), intervalCount)

  const padL = 50, padR = 52, padT = 12, padB = 22
  const pw = Math.max(20, w - padL - padR)
  const ph = Math.max(20, h - padT - padB)
  const step = pw / series.length
  const bw = Math.max(3, Math.min(28, step * 0.64))

  const toCumY = (cvDisp) => padT + ph - (cvDisp / Math.max(0.0001, cumScale.max)) * ph
  const toCenterX = (i) => padL + (i + 0.5) * step

  const linePts = cumUsds.map((cvUsd, i) => ({ x: toCenterX(i), y: toCumY(cvUsd * mult) }))
  const lineD = linePts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')
  const xTickIdxs = pickTickIndices(series.length, Math.max(3, Math.floor(pw / 82)))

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
    if (pinnedTip) return
    const idx = resolveIdx(e)
    setHoverIdx(idx)
    onTip(buildPayload(idx, e.clientX, e.clientY, false))
  }
  const onLeave = () => {
    setHoverIdx(null)
    if (!pinnedTip) onTip(null)
  }
  const onClick = (e) => {
    e.stopPropagation()
    const idx = resolveIdx(e)
    if (pinnedIdx === idx) onTip(null)
    else onTip(buildPayload(idx, e.clientX, e.clientY, true))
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
}

// === module: ui-src/05-funnel3d.js ===
// ---------------------------------------------------------------------------
// 3D Fiber Work Funnel Component (Preserves luminous 3D hyperboloid centerpiece
// with real telemetry left/right HUD rails and workflow/token mode switching)
// ---------------------------------------------------------------------------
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
  onSpinState,
  onToggleWorkspace,
  onToggleModel,
  onOpenSession,
  onOpenDetail,
  themeMode,
}) {
  const lang = useValue($lang)
  const canvasRef = useRef(null)
  const pendingRef = useRef(Boolean(pendingApproval))
  const themeModeRef = useRef(themeMode)
  const modeRef = useRef(funnelMode)
  const flowMetaRef = useRef({ tpm: 0, cacheRatio: 0 })
  pendingRef.current = Boolean(pendingApproval)
  themeModeRef.current = themeMode
  modeRef.current = funnelMode
  flowMetaRef.current = {
    tpm: Number(kpis?.recentTasksPerMin || 0),
    cacheRatio: Math.max(0, Math.min(1, Number(funnel?.tokens?.cacheHitPct || kpis?.cacheHitPct || 0) / 100)),
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    let raf = 0
    let spin = 0.4
    let tilt = 0.24
    let dragging = false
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
      if (!onSpinState) return
      const deg = (((spin * 180) / Math.PI) % 360 + 360) % 360
      onSpinState({ dragging: isDragging, deg })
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

    let frameIdx = 0
    let pal = readCanvasTheme(canvas, themeModeRef.current)
    let greenRgb = resolveVarRgb(canvas, 'var(--am-green)', { r: 31, g: 138, b: 101 })
    let lastMode = themeModeRef.current

    const drawFrame = (advance) => {
      const prep = prepCanvas(canvas)
      if (!prep) return
      const { w, h } = prep
      if (frameIdx % 20 === 0 || lastMode !== themeModeRef.current) {
        pal = readCanvasTheme(canvas, themeModeRef.current)
        greenRgb = resolveVarRgb(canvas, 'var(--am-green)', { r: 31, g: 138, b: 101 })
        lastMode = themeModeRef.current
      }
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
      for (const s of strands) {
        const tA = s.a - s.twist * 0.5, bA = s.a + s.twist * 0.5
        const p1 = proj(Math.cos(tA) * rimR * s.rs, -0.95, Math.sin(tA) * rimR * s.rs, cx, cy, sc)
        const p2 = proj(Math.cos(bA) * rimR * s.rs, 0.95, Math.sin(bA) * rimR * s.rs, cx, cy, sc)
        const a = Math.max(0.05, Math.min(pal.isLight ? 0.28 : 0.4, s.br * (1.15 - (p1.depth + p2.depth) * 0.2)))
        const g = ctx.createLinearGradient(p1.sx, p1.sy, p2.sx, p2.sy)
        g.addColorStop(0, rgbaOf(baseColor, a * (pal.isLight ? 0.55 : 0.45)))
        g.addColorStop(0.5, rgbaOf(midColor, Math.min(pal.isLight ? 0.48 : 0.65, a * (pal.isLight ? 1.25 : 1.6))))
        g.addColorStop(1, rgbaOf(baseColor, a * (pal.isLight ? 0.55 : 0.45)))
        ctx.beginPath()
        ctx.moveTo(p1.sx, p1.sy)
        ctx.lineTo(p2.sx, p2.sy)
        ctx.strokeStyle = g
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
      frameIdx += 1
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

    const onDown = (e) => { dragging = true; lx = e.clientX; ly = e.clientY; emitSpin(true) }
    const onMove = (e) => {
      if (!dragging) return
      spin += (e.clientX - lx) * 0.008
      tilt = Math.max(-0.55, Math.min(0.65, tilt + (e.clientY - ly) * 0.005))
      lx = e.clientX; ly = e.clientY
      emitSpin(true)
      if (reducedMotion) drawFrame(false)
    }
    const onUp = () => {
      if (!dragging) return
      dragging = false
      emitSpin(false)
    }
    canvas.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)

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

    let ro = null
    if (typeof ResizeObserver !== 'undefined' && reducedMotion) {
      ro = new ResizeObserver(() => drawFrame(false))
      ro.observe(canvas)
    }

    ensureLoop()
    return () => {
      if (raf) cancelAnimationFrame(raf)
      if (io) io.disconnect()
      if (ro) ro.disconnect()
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility)
      }
      canvas.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [onSpinState])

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
  const stages = funnel?.stages || {
    signals: kpis?.inboundItems || 0,
    apiCalls: kpis?.totalTasks || 0,
    autoPassed: Math.max(0, (kpis?.totalTasks || 0) - (kpis?.askedCount || 0)),
    asked: kpis?.askedCount || 0,
    blocked: kpis?.blockedSandbox || 0,
    delivered: kpis?.outboundDeliverables || 0,
  }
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

  const tokSum = Math.max(1, tok.cacheRead + tok.input + tok.cacheWrite + tok.output + tok.reasoning)
  const cacheShare = Math.round((tok.cacheRead / tokSum) * 100)
  const inputShare = Math.round(((tok.input + tok.cacheWrite) / tokSum) * 100)
  const outputShare = Math.max(0, 100 - cacheShare - inputShare)

  const sigBase = Math.max(1, stages.signals)
  const callBarPct = stages.apiCalls > 0 ? Math.max(22, Math.min(86, Math.round((stages.apiCalls / sigBase) * 100))) : 0
  const gateBarPct = stages.apiCalls > 0 ? Math.max(18, Math.round((stages.autoPassed / Math.max(1, stages.apiCalls)) * callBarPct)) : 0
  const delivBarPct = stages.delivered > 0 ? Math.max(16, Math.round((stages.delivered / Math.max(1, stages.apiCalls)) * callBarPct)) : 0

  const tokenBreakdown = [
    { key: 'cacheRead', label: tr('tokCacheRead', lang), val: tok.cacheRead, color: 'var(--am-green)' },
    { key: 'input', label: tr('tokNewInput', lang), val: tok.input, color: 'var(--am-accent)' },
    { key: 'output', label: tr('tokOutput', lang), val: tok.output, color: 'var(--am-chart-3)' },
    tok.reasoning > 0
      ? { key: 'reasoning', label: tr('tokReasoning', lang), val: tok.reasoning, color: 'var(--am-chart-4)' }
      : { key: 'cacheWrite', label: tr('tokCacheWrite', lang), val: tok.cacheWrite, color: 'var(--am-chart-4)' },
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
                    return jsxs('div', {
                      className: 'am-frow',
                      children: [
                        jsxs('div', {
                          className: 'am-frow-top',
                          children: [
                            jsx('span', { className: 'am-fname', children: item.label }),
                            jsx('span', { className: 'am-fval', children: `${formatCount(item.val)} · ${pct >= 1 ? pct.toFixed(0) : pct.toFixed(1)}%` })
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
              }),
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
                          onClick: () => onToggleModel && onToggleModel(m.name),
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
                    : [jsx('div', { className: 'am-mono', style: { padding: '4px 0' }, children: tr('noModelData', lang) })])
                ]
              })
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
                    : [jsx('div', { className: 'am-mono', style: { padding: '4px 0' }, children: tr('waitingTraffic', lang) })])
                ]
              }),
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
                          onClick: () => onToggleWorkspace && onToggleWorkspace(ws.name),
                          title: `${wsLabel} · ${ws.sessions} sess · ${formatCount(ws.calls, { unit: 'calls' })}`,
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
                    : [jsx('div', { className: 'am-mono', style: { padding: '4px 0' }, children: tr('noProjectData', lang) })])
                ]
              })
            ]
      }),

      // RIGHT RAIL: PIPELINE & DELIVERABLES (or Approval Gate Callout when waiting)
      jsxs('div', {
        className: 'am-frail am-frail-r',
        children: [
          pendingApproval ? jsxs('div', {
            className: 'am-callout',
            children: [
              jsxs('div', {
                className: 'am-mono am-red',
                style: { fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5, marginBottom: 4 },
                children: [jsx('span', { className: 'am-dot am-dot-r' }), tr('approvalWaiting', lang)]
              }),
              jsx('div', { className: 'am-ellipsis', style: { fontSize: 11, marginBottom: 7 }, title: pendingApproval.title, children: `${pendingApproval.id} · ${sanitizeDisplayTitle(pendingApproval.title)}` }),
              jsxs('div', {
                style: { display: 'flex', gap: 6 },
                children: [
                  jsx('button', {
                    className: 'am-gbtn am-gbtn-ok',
                    disabled: decidingTaskId === pendingApproval.id,
                    onClick: () => onDecision(pendingApproval.id, 'approve'),
                    children: decidingTaskId === pendingApproval.id ? tr('submitting', lang) : tr('approvePass', lang),
                  }),
                  jsx('button', {
                    className: 'am-gbtn am-gbtn-no',
                    disabled: decidingTaskId === pendingApproval.id,
                    onClick: () => onDecision(pendingApproval.id, 'deny'),
                    children: decidingTaskId === pendingApproval.id ? tr('submitting', lang) : tr('denyBlock', lang),
                  })
                ]
              })
            ]
          }) : null,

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
                      children: [
                        jsx('span', { className: 'am-green', style: { fontFamily: 'var(--am-mono)', fontSize: 19, fontWeight: 800 }, children: `${Number(tok.cacheHitPct || 0).toFixed(1)}%` }),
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
                        jsx('span', { children: `Cache ${cacheShare}%` }),
                        jsx('span', { children: `In ${inputShare}%` }),
                        jsx('span', { children: `Out ${outputShare}%` })
                      ]
                    })
                  ]
                }),
                jsxs('div', {
                  className: 'am-fcard',
                  children: [
                    jsxs('div', {
                      className: 'am-fcard-h',
                      children: [
                        jsx('span', { children: tr('funnelUnitCost', lang) }),
                        jsx('span', { children: `${formatCount(funnel?.activeSessions || 0)} SESS` })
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
                }),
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
                            onClick: () => onToggleWorkspace && onToggleWorkspace(ws.name),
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
                      : [jsx('div', { className: 'am-mono', children: tr('noProjectCost', lang) })])
                  ]
                })
              ]
            : [
                !pendingApproval ? jsxs('div', {
                  className: 'am-fcard',
                  children: [
                    jsxs('div', {
                      className: 'am-fcard-h',
                      children: [
                        jsx('span', { title: tr('funnelPipeline', lang), children: tr('funnelPipeline', lang) }),
                        jsx('span', { className: 'am-orange', children: tr('funnelToolsPerCall', lang, { n: (funnel?.toolsPerCall || 0).toFixed(1) }) })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-frow',
                      children: [
                        jsxs('div', { className: 'am-frow-top', children: [jsx('span', { className: 'am-fname', children: tr('stageSignals', lang) }), jsx('span', { className: 'am-fval', children: formatCount(stages.signals) })] }),
                        jsx('div', { className: 'am-fbar', children: jsx('div', { className: 'am-fbar-fill', style: { width: stages.signals > 0 ? '100%' : '0%' } }) })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-frow',
                      children: [
                        jsxs('div', { className: 'am-frow-top', children: [jsx('span', { className: 'am-fname', children: tr('stageApiCalls', lang) }), jsx('span', { className: 'am-fval', children: formatCount(stages.apiCalls) })] }),
                        jsx('div', { className: 'am-fbar', children: jsx('div', { className: 'am-fbar-fill', style: { width: `${callBarPct}%` } }) })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-frow',
                      children: [
                        jsxs('div', { className: 'am-frow-top', children: [jsx('span', { className: 'am-fname', children: tr('stageGuard', lang) }), jsx('span', { className: 'am-fval am-green', children: `${Number(kpis?.autoRate ?? 100).toFixed(1)}% · ${tr('blockedShort', lang)} ${stages.blocked}` })] }),
                        jsx('div', { className: 'am-fbar', children: jsx('div', { className: 'am-fbar-fill', style: { width: `${gateBarPct}%`, background: stages.blocked > 0 ? 'var(--am-amber)' : 'var(--am-green)' } }) })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-frow',
                      children: [
                        jsxs('div', { className: 'am-frow-top', children: [jsx('span', { className: 'am-fname', children: tr('stageDelivered', lang) }), jsx('span', { className: 'am-fval am-orange', children: formatCount(stages.delivered) })] }),
                        jsx('div', { className: 'am-fbar', children: jsx('div', { className: 'am-fbar-fill', style: { width: `${delivBarPct}%`, background: 'var(--am-chart-3)' } }) })
                      ]
                    })
                  ]
                }) : null,

                jsxs('div', {
                  className: 'am-fcard',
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
                }),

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
                            onClick: () => item.sessionId && onOpenDetail && onOpenDetail(item.sessionId, item.agent),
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
                      : [jsx('div', { className: 'am-mono', style: { padding: '3px 0' }, children: tr('noDeliverables', lang) })])
                  ]
                })
              ])
        ]
      }),

      jsx('div', {
        className: 'am-fbottom-hint',
        children: tr('funnelDragHint', lang, { inCount: formatCount(stages.signals), outCount: formatCount(stages.delivered) })
      })
    ]
  })
}

// === module: ui-src/06-page.js ===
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

  return jsx('div', { style: { fontSize: 11.5, fontWeight: 600, color: 'var(--am-text-2)', whiteSpace: 'nowrap' }, children: clock })
}

// ---------------------------------------------------------------------------
// Unified View State Component (Loading / Error / Empty)
// ---------------------------------------------------------------------------
function PanelState({ status, error, onRetry, emptyText, loadingText, compact, lang }) {
  if (status === 'loading') {
    return jsx('div', {
      className: `am-state-box${compact ? ' compact' : ''}`,
      children: jsx('div', { className: 'am-state-msg', children: loadingText || tr('loading', lang) })
    })
  }
  if (status === 'error') {
    return jsxs('div', {
      className: `am-state-box error${compact ? ' compact' : ''}`,
      children: [
        jsx('div', { className: 'am-state-msg', children: formatApiErrorText(error, lang) }),
        onRetry ? jsx('button', { type: 'button', className: 'am-btn', onClick: onRetry, children: tr('retryConnect', lang) }) : null
      ]
    })
  }
  return jsx('div', {
    className: `am-state-box${compact ? ' compact' : ''}`,
    children: jsx('div', { className: 'am-state-msg', children: emptyText })
  })
}

// ---------------------------------------------------------------------------
// Main Native Hermes Desktop & Web Dashboard Page
// ---------------------------------------------------------------------------
function AgentMonitorPage({ ctx }) {
  const [view, setView] = useState(() => $requestedView.get() || 'hud') // hud | cost | settings
  const [costTab, setCostTab] = useState('projects') // projects | profiles | kanban | sessions
  const [settingsTab, setSettingsTab] = useState('guard') // guard | pricing | surfaces
  const currency = useValue($currency)
  const lang = useValue($lang)
  const liveEventTick = useValue($liveEventTick)
  const requestedView = useValue($requestedView)
  const [themeMode, setThemeMode] = useState(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY)
      return saved === 'hud' ? 'hud' : 'hermes'
    } catch {
      return 'hermes'
    }
  })
  const [fx, setFx] = useState(7.25)

  const [filters, setFilters] = useState({ range: '7d', workspace: '', provider: '', model: '', agent: '', q: '' })
  const [searchDraft, setSearchDraft] = useState('')

  // Isolated per-resource async states (prevents cross-endpoint error clobbering)
  const [facetsState, setFacetsState] = useState({ status: 'idle', data: null, error: null })
  const [hudState, setHudState] = useState({ status: 'idle', data: null, error: null })
  const [costSummaryState, setCostSummaryState] = useState({ status: 'idle', data: null, error: null })
  const [costKanbanState, setCostKanbanState] = useState({ status: 'idle', data: null, error: null })
  const [costTabStates, setCostTabStates] = useState({
    projects: { status: 'idle', data: null, error: null },
    profiles: { status: 'idle', data: null, error: null },
    sessions: { status: 'idle', data: null, error: null },
  })
  const [settingsState, setSettingsState] = useState({ status: 'idle', data: null, error: null })
  const [pricingState, setPricingState] = useState({ status: 'idle', data: null, error: null })
  const [apiDrift, setApiDrift] = useState(null)
  const [actionError, setActionError] = useState('')

  const [decidingTaskId, setDecidingTaskId] = useState('')
  const [emptyHintDismissed, setEmptyHintDismissed] = useState(false)
  const [syncText, setSyncText] = useState('')
  const [funnelMode, setFunnelMode] = useState('flow') // flow | tokens
  const [spinState, setSpinState] = useState({ dragging: false, deg: 0 })

  const [pricingCfg, setPricingCfg] = useState(null)
  const [pricingDirty, setPricingDirty] = useState(false)
  const [pricingStale, setPricingStale] = useState(false)
  const [pricingSaving, setPricingSaving] = useState(false)
  const [pricingSaveMsg, setPricingSaveMsg] = useState('')
  const [pricingErr, setPricingErr] = useState('')
  const [newModelDraft, setNewModelDraft] = useState({ key: '', provider: '', input: '0.5', output: '2.0', cacheRead: '0.05', cacheWrite: '0.5', note: '' })

  const [settingsDraft, setSettingsDraft] = useState(null)
  const [settingsDirty, setSettingsDirty] = useState(false)
  const [settingsStale, setSettingsStale] = useState(false)
  const [settingsSaving, setSettingsSaving] = useState(false)
  const [settingsSaveMsg, setSettingsSaveMsg] = useState('')
  const [settingsErr, setSettingsErr] = useState('')

  const [expandedChains, setExpandedChains] = useState(() => new Set())
  const [sessionModal, setSessionModal] = useState(null)
  const [winTopInset, setWinTopInset] = useState(0)
  const [chartTip, setChartTip] = useState(null)

  const rootRef = useRef(null)
  const dirtyModelsRef = useRef(new Set())
  const settingsDirtyRef = useRef(false)
  const pricingDirtyRef = useRef(false)
  const sessionModalOpenRef = useRef(false)
  const timersRef = useRef({})
  const reqSeqRef = useRef({
    facets: 0,
    hud: 0,
    costSummary: 0,
    costKanban: 0,
    costTab: 0,
    settings: 0,
    pricing: 0,
    sessionModal: 0,
  })

  settingsDirtyRef.current = settingsDirty
  pricingDirtyRef.current = pricingDirty
  sessionModalOpenRef.current = Boolean(sessionModal)

  const pinnedTip = chartTip && chartTip.pinned ? chartTip : null
  const handleChartTip = useCallback((next) => setChartTip(next), [])
  const clearChartTip = useCallback(() => setChartTip(null), [])

  const scheduleFeedbackClear = useCallback((key, fn, ms) => {
    if (timersRef.current[key]) clearTimeout(timersRef.current[key])
    timersRef.current[key] = setTimeout(() => {
      delete timersRef.current[key]
      fn()
    }, ms)
  }, [])

  useEffect(() => {
    return () => {
      for (const id of Object.values(timersRef.current)) {
        clearTimeout(id)
      }
      timersRef.current = {}
    }
  }, [])

  // Inject/update scoped stylesheet
  useEffect(() => {
    let el = document.getElementById(STYLE_ID)
    if (!el) {
      el = document.createElement('style')
      el.id = STYLE_ID
      document.head.appendChild(el)
    }
    el.textContent = SCOPED_CSS
    return () => {
      const existing = document.getElementById(STYLE_ID)
      if (existing) existing.remove()
    }
  }, [])

  // Detect native/self-drawn Desktop window controls (- □ ×) overlapping the top-right corner
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return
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
    let mo = null
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(scheduleUpdate)
      mo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class', 'style', 'data-shell', 'data-window-controls-end', 'data-portal-sheet'],
      })
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      window.removeEventListener('resize', scheduleUpdate)
      if (wco && typeof wco.removeEventListener === 'function') {
        wco.removeEventListener('geometrychange', scheduleUpdate)
      }
      if (ro) ro.disconnect()
      if (mo) mo.disconnect()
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
    sp.set('range', filters.range || '7d')
    if (filters.workspace) sp.set('workspace', filters.workspace)
    if (filters.provider) sp.set('provider', filters.provider)
    if (filters.model) sp.set('model', filters.model)
    if (filters.agent) sp.set('agent', filters.agent)
    if (filters.q) sp.set('q', filters.q)
    return sp.toString()
  }, [filters])

  const buildSettingsDraftFromConfig = (cfg) => ({
    approval_mode: cfg.approval_mode || 'observe',
    approval_timeout_ms: String(Number(cfg.approval_timeout_ms || 25000)),
    on_timeout: cfg.on_timeout || 'escalate',
    retention_days: String(Number(cfg.retention_days ?? 90)),
    patternsText: Array.isArray(cfg.high_risk_patterns) ? cfg.high_risk_patterns.join('\n') : '',
    show_statusbar_chip: cfg.show_statusbar_chip !== false,
    show_kanban_badges: cfg.show_kanban_badges !== false,
    show_session_badges: cfg.show_session_badges !== false,
    aliasesText: Object.entries(cfg.project_aliases || {}).map(([k, v]) => `${k}=${v}`).join('\n'),
    ignoredText: Array.isArray(cfg.ignored_workspaces) ? cfg.ignored_workspaces.join(', ') : '',
  })

  const loadFacets = useCallback(async () => {
    const seq = ++reqSeqRef.current.facets
    setFacetsState(prev => ({ ...prev, status: prev.data ? prev.status : 'loading' }))
    try {
      const f = await ctx.rest('/facets?range=all')
      if (reqSeqRef.current.facets !== seq) return
      setFacetsState({ status: 'ready', data: f, error: null })
    } catch (err) {
      if (reqSeqRef.current.facets !== seq) return
      setFacetsState(prev => ({ status: 'error', data: prev.data, error: classifyApiError(err, '/facets') }))
    }
  }, [ctx])

  const loadHud = useCallback(async () => {
    const seq = ++reqSeqRef.current.hud
    setHudState(prev => ({ ...prev, status: prev.data ? prev.status : 'loading' }))
    try {
      const data = await ctx.rest('/query?' + qs)
      if (reqSeqRef.current.hud !== seq) return
      setApiDrift(inspectApiVersion(data))
      if (data?.usdToCny) setFx(data.usdToCny)
      setHudState({ status: 'ready', data, error: null })
    } catch (err) {
      if (reqSeqRef.current.hud !== seq) return
      setHudState(prev => ({ status: 'error', data: prev.data, error: classifyApiError(err, '/query') }))
    }
  }, [ctx, qs])

  // Split Cost Ledger base (summary + kanban) from active tab fetch to avoid refetching summary on tab switch
  const loadCostBase = useCallback(async () => {
    const sumSeq = ++reqSeqRef.current.costSummary
    const kbSeq = ++reqSeqRef.current.costKanban
    setCostSummaryState(prev => ({ ...prev, status: prev.data ? prev.status : 'loading' }))
    setCostKanbanState(prev => ({ ...prev, status: prev.data ? prev.status : 'loading' }))
    const [sumSettled, kbSettled] = await Promise.allSettled([
      ctx.rest('/costs/summary?' + qs),
      ctx.rest('/costs/kanban?' + qs),
    ])
    if (reqSeqRef.current.costSummary === sumSeq) {
      if (sumSettled.status === 'fulfilled') {
        const sum = sumSettled.value
        if (sum?.usdToCny) setFx(sum.usdToCny)
        setCostSummaryState({ status: 'ready', data: sum, error: null })
      } else {
        setCostSummaryState(prev => ({ status: 'error', data: prev.data, error: classifyApiError(sumSettled.reason, '/costs/summary') }))
      }
    }
    if (reqSeqRef.current.costKanban === kbSeq) {
      if (kbSettled.status === 'fulfilled') {
        setCostKanbanState({ status: 'ready', data: kbSettled.value, error: null })
      } else {
        setCostKanbanState(prev => ({ status: 'error', data: prev.data, error: classifyApiError(kbSettled.reason, '/costs/kanban') }))
      }
    }
  }, [ctx, qs])

  const loadCostTab = useCallback(async () => {
    if (costTab === 'kanban') return
    const tab = costTab
    const seq = ++reqSeqRef.current.costTab
    setCostTabStates(prev => ({
      ...prev,
      [tab]: { ...prev[tab], status: prev[tab].data ? prev[tab].status : 'loading' },
    }))
    const endpoint = tab === 'projects'
      ? '/costs/projects?' + qs
      : tab === 'profiles'
        ? '/costs/profiles?' + qs
        : '/costs/sessions?' + qs + '&limit=60'
    try {
      const res = await ctx.rest(endpoint)
      if (reqSeqRef.current.costTab !== seq) return
      setCostTabStates(prev => ({ ...prev, [tab]: { status: 'ready', data: res, error: null } }))
    } catch (err) {
      if (reqSeqRef.current.costTab !== seq) return
      setCostTabStates(prev => ({
        ...prev,
        [tab]: { status: 'error', data: prev[tab].data, error: classifyApiError(err, endpoint) },
      }))
    }
  }, [ctx, qs, costTab])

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

    if (reqSeqRef.current.settings === setSeq) {
      if (sSettled.status === 'fulfilled') {
        const sRes = sSettled.value
        const drift = inspectApiVersion(sRes)
        if (drift) setApiDrift(drift)
        setSettingsState({ status: 'ready', data: sRes, error: null })
        if (sRes?.config) {
          if (!force && settingsDirtyRef.current) {
            setSettingsStale(true)
          } else {
            setSettingsDraft(buildSettingsDraftFromConfig(sRes.config))
            setSettingsDirty(false)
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
            setPricingCfg(pRes)
            dirtyModelsRef.current.clear()
            setPricingDirty(false)
            setPricingStale(false)
            setPricingErr('')
          }
        }
      } else {
        setPricingState(prev => ({ status: 'error', data: prev.data, error: classifyApiError(pSettled.reason, '/pricing') }))
      }
    }
  }, [ctx])

  const retryCurrentView = useCallback(() => {
    loadFacets()
    loadHud()
    if (view === 'cost') {
      loadCostBase()
      loadCostTab()
    } else if (view === 'settings') {
      loadSettings({ force: true })
    }
  }, [view, loadFacets, loadHud, loadCostBase, loadCostTab, loadSettings])

  useEffect(() => {
    if (requestedView === 'hud' || requestedView === 'cost' || requestedView === 'settings') {
      setView(requestedView)
      $requestedView.set(null)
    }
  }, [requestedView])

  useEffect(() => { loadFacets() }, [loadFacets])

  useEffect(() => {
    loadHud()
    if (filters.range === 'live' && view === 'hud') {
      const t = setInterval(loadHud, POLL_LIVE_MS)
      return () => clearInterval(t)
    }
  }, [loadHud, filters.range, view])

  useEffect(() => {
    if (view === 'cost') loadCostBase()
  }, [view, loadCostBase])

  useEffect(() => {
    if (view === 'cost') loadCostTab()
  }, [view, loadCostTab])

  useEffect(() => {
    if (view === 'settings') loadSettings({ force: false })
  }, [view, loadSettings])

  // Real-time event-driven refresh (respects dirty drafts in Settings)
  useEffect(() => {
    if (!liveEventTick) return
    if (view === 'hud') {
      loadHud()
      loadFacets()
    } else if (view === 'cost') {
      loadCostBase()
      loadCostTab()
    } else if (view === 'settings') {
      loadSettings({ force: false })
    }
  }, [liveEventTick, view, loadHud, loadFacets, loadCostBase, loadCostTab, loadSettings])

  // Dismiss chart tooltips on ESC, outside click, scroll, or view/filter change
  useEffect(() => {
    setChartTip(null)
  }, [view, filters, currency])

  useEffect(() => {
    if (!chartTip) return
    const onKey = (e) => { if (e.key === 'Escape') setChartTip(null) }
    const onOutside = () => { if (chartTip.pinned) setChartTip(null) }
    const onScroll = () => { setChartTip(null) }
    window.addEventListener('keydown', onKey)
    window.addEventListener('click', onOutside)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('click', onOutside)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [chartTip])

  // Close Session Modal on Escape key
  useEffect(() => {
    if (!sessionModal) return
    const onKey = (e) => { if (e.key === 'Escape') setSessionModal(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sessionModal])

  const handleApproval = useCallback(async (taskId, decision) => {
    if (!taskId || decidingTaskId === taskId) return
    setDecidingTaskId(taskId)
    setActionError('')
    try {
      const out = await ctx.rest('/approvals/' + encodeURIComponent(taskId) + '/decision', {
        method: 'POST',
        body: { decision },
      })
      if (out && out.ok === false) {
        setActionError(out.error || tr('approvalFailed', lang))
      } else {
        await loadHud()
      }
    } catch (err) {
      setActionError(String(err?.message || err || tr('approvalFailed', lang)))
    } finally {
      setDecidingTaskId('')
    }
  }, [ctx, decidingTaskId, lang, loadHud])

  const handleSyncHermes = useCallback(async () => {
    setSyncText(tr('syncing', lang))
    try {
      const out = await ctx.rest('/admin/import/hermes', { method: 'POST', body: {} })
      setSyncText(out?.ok ? `✓ ${formatCount(out.importedApiCalls || 0, { unit: 'calls' })}` : tr('syncFailed', lang))
      await loadFacets()
      await loadHud()
      if (view === 'cost') {
        await loadCostBase()
        await loadCostTab()
      }
      if (view === 'settings') {
        await loadSettings({ force: false })
      }
      scheduleFeedbackClear('sync', () => setSyncText(''), 2500)
    } catch {
      setSyncText(tr('syncFailed', lang))
      scheduleFeedbackClear('sync', () => setSyncText(''), 2500)
    }
  }, [ctx, lang, loadFacets, loadHud, loadCostBase, loadCostTab, loadSettings, view, scheduleFeedbackClear])

  const openSessionModal = useCallback(async (sessionId, agentOrProfile) => {
    if (!sessionId) return
    const seq = ++reqSeqRef.current.sessionModal
    sessionModalOpenRef.current = true
    setSessionModal({ loading: true, sessionId, agent: agentOrProfile })
    try {
      const data = await ctx.rest('/sessions/' + encodeURIComponent(sessionId))
      if (reqSeqRef.current.sessionModal !== seq || !sessionModalOpenRef.current) return
      setSessionModal({ loading: false, sessionId, agent: agentOrProfile, data })
    } catch (err) {
      if (reqSeqRef.current.sessionModal !== seq || !sessionModalOpenRef.current) return
      setSessionModal({ loading: false, sessionId, agent: agentOrProfile, error: classifyApiError(err, '/sessions/' + sessionId) })
    }
  }, [ctx])

  const handleSavePricing = useCallback(async () => {
    if (!pricingCfg || pricingSaving) return
    setPricingErr('')
    const usdToCny = Number(pricingCfg.usdToCny)
    if (!Number.isFinite(usdToCny) || usdToCny <= 0) {
      setPricingErr(tr('errInvalidNumber', lang))
      return
    }
    const cleanMultipliers = {}
    for (const [ch, mv] of Object.entries(pricingCfg.channelMultipliers || {})) {
      const num = Number(mv)
      if (!Number.isFinite(num) || num < 0) {
        setPricingErr(tr('errInvalidNumber', lang))
        return
      }
      cleanMultipliers[ch] = num
    }
    const cleanModels = {}
    const dirty = dirtyModelsRef.current
    for (const [k, m] of Object.entries(pricingCfg.models || {})) {
      const inp = Number(m.input)
      const outp = Number(m.output)
      const cr = Number(m.cacheRead)
      const cw = Number(m.cacheWrite)
      if (![inp, outp, cr, cw].every(n => Number.isFinite(n) && n >= 0)) {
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
        clearTiers: dirty.has(k),
      }
    }

    setPricingSaving(true)
    setPricingSaveMsg(tr('recalculating', lang))
    try {
      const out = await ctx.rest('/pricing', {
        method: 'PUT',
        body: {
          usdToCny,
          channelMultipliers: cleanMultipliers,
          models: cleanModels,
        },
      })
      if (out?.ok) {
        dirtyModelsRef.current.clear()
        setPricingDirty(false)
        setPricingStale(false)
        if (out.config?.usdToCny) setFx(out.config.usdToCny)
        setPricingSaveMsg(tr('savedOk', lang))
        await loadFacets()
        await loadHud()
        if (view === 'cost') {
          await loadCostBase()
          await loadCostTab()
        }
        scheduleFeedbackClear('pricing', () => setPricingSaveMsg(''), 2600)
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
  }, [ctx, lang, pricingCfg, pricingSaving, loadFacets, loadHud, loadCostBase, loadCostTab, view, scheduleFeedbackClear])

  const handleAddCustomModel = useCallback(() => {
    const mk = String(newModelDraft.key || '').trim().toLowerCase()
    if (!mk || !pricingCfg) return
    const inp = Number(newModelDraft.input)
    const outp = Number(newModelDraft.output)
    const cr = Number(newModelDraft.cacheRead)
    const cw = Number(newModelDraft.cacheWrite)
    if (![inp, outp, cr, cw].every(n => Number.isFinite(n) && n >= 0)) {
      setPricingErr(tr('errInvalidNumber', lang))
      return
    }
    setPricingErr('')
    dirtyModelsRef.current.add(mk)
    setPricingDirty(true)
    setPricingCfg(prev => ({
      ...prev,
      models: {
        ...(prev?.models || {}),
        [mk]: {
          provider: String(newModelDraft.provider || 'Custom').trim() || 'Custom',
          input: inp,
          output: outp,
          cacheRead: cr,
          cacheWrite: cw,
          note: String(newModelDraft.note || 'Custom model').trim(),
        },
      },
    }))
    setNewModelDraft({ key: '', provider: '', input: '0.5', output: '2.0', cacheRead: '0.05', cacheWrite: '0.5', note: '' })
  }, [newModelDraft, pricingCfg, lang])

  const handleSaveSettings = useCallback(async () => {
    if (!settingsDraft || settingsSaving) return
    setSettingsErr('')
    const timeoutMs = Number(settingsDraft.approval_timeout_ms)
    if (!Number.isFinite(timeoutMs) || timeoutMs < 2000 || timeoutMs > 26000) {
      setSettingsErr(tr('errTimeoutRange', lang))
      return
    }
    const retentionDays = Number(settingsDraft.retention_days)
    if (!Number.isFinite(retentionDays) || retentionDays < 0 || retentionDays > 3650) {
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
          approval_timeout_ms: Math.round(timeoutMs),
          on_timeout: settingsDraft.on_timeout,
          retention_days: Math.round(retentionDays),
          high_risk_patterns: patterns,
          show_statusbar_chip: Boolean(settingsDraft.show_statusbar_chip),
          show_kanban_badges: Boolean(settingsDraft.show_kanban_badges),
          show_session_badges: Boolean(settingsDraft.show_session_badges),
          project_aliases: aliases,
          ignored_workspaces: ignored,
        },
      })
      if (out?.ok) {
        setSettingsDirty(false)
        setSettingsStale(false)
        setSettingsSaveMsg(tr('savedOk', lang))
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
  }, [ctx, lang, settingsDraft, settingsSaving, loadSettings, loadFacets, loadHud, scheduleFeedbackClear])

  const updateSettingsField = (patch) => {
    setSettingsDirty(true)
    setSettingsDraft(prev => (prev ? { ...prev, ...patch } : prev))
  }

  const toggleThemeMode = () => {
    const next = themeMode === 'hermes' ? 'hud' : 'hermes'
    setThemeMode(next)
    try { localStorage.setItem(THEME_STORAGE_KEY, next) } catch {}
  }

  const facets = facetsState.data
  const snap = hudState.data
  const costSummary = costSummaryState.data
  const costKanban = costKanbanState.data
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
  const pendingApproval = snap?.pendingApprovals?.[0] || null
  const recentDone = (snap?.tasks || []).filter(t => t.status === 'DONE' || t.status === 'SENT').slice(0, 2)
  const funnelData = snap?.funnel || null
  const funnelSummaryText = spinState.dragging
    ? `SPIN ${spinState.deg.toFixed(1)}°`
    : `${formatCount(funnelData?.activeSessions ?? k.activeSessions ?? 0)} SESS · ${Number(funnelData?.tokens?.cacheHitPct ?? k.cacheHitPct ?? 0).toFixed(1)}% CACHE · ${(funnelData?.toolsPerCall ?? 0).toFixed(1)} TOOLS/CALL`

  // Derive view-scoped error & header health badge (never clobbered by unrelated endpoints)
  const activeViewError = useMemo(() => {
    if (view === 'settings') {
      return settingsTab === 'pricing' ? pricingState.error : settingsState.error
    }
    if (view === 'cost') {
      return costSummaryState.error || costKanbanState.error || (costTab !== 'kanban' ? costTabStates[costTab]?.error : null)
    }
    return hudState.error || facetsState.error
  }, [view, settingsTab, pricingState.error, settingsState.error, costSummaryState.error, costKanbanState.error, costTab, costTabStates, hudState.error, facetsState.error])

  const headerHealth = useMemo(() => {
    if (activeViewError) {
      const is404 = activeViewError.code === '404'
      return {
        dotCls: 'am-dot am-dot-r',
        chipCls: 'am-chip am-chip-err',
        label: is404 ? tr('statusApi404', lang) : tr('statusOfflineShort', lang),
      }
    }
    if (apiDrift) {
      return {
        dotCls: 'am-dot am-dot-a',
        chipCls: 'am-chip am-chip-warn',
        label: tr('statusVersionOld', lang),
      }
    }
    if (filters.range === 'live') {
      return {
        dotCls: 'am-dot am-dot-g',
        chipCls: 'am-chip am-chip-ok',
        label: tr('statusLive', lang),
      }
    }
    return {
      dotCls: 'am-dot am-dot-o',
      chipCls: 'am-chip',
      label: tr('statusHistory', lang, { range: filters.range.toUpperCase() }),
    }
  }, [activeViewError, apiDrift, filters.range, lang])

  const hudInitialLoading = hudState.status === 'loading' && !snap
  const saveSettingsDisabled = !settingsDraft || settingsSaving || settingsState.status !== 'ready'
  const savePricingDisabled = !pricingCfg || pricingSaving || pricingState.status !== 'ready'
  const envApprovalLocked = Boolean(settingsMeta?.envOverrides?.approval_mode)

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
                  jsx('div', {
                    className: 'am-badge',
                    children: themeMode === 'hud'
                      ? 'AM'
                      : jsx('svg', {
                          viewBox: '0 0 24 24', width: 15, height: 15, fill: 'none', stroke: 'currentColor', strokeWidth: 2.1, strokeLinecap: 'round', strokeLinejoin: 'round',
                          children: jsx('polyline', { points: '22 12 18 12 15 21 9 3 6 12 2 12' })
                        })
                  }),
                  jsxs('div', {
                    className: 'am-brand-text',
                    children: [
                      jsxs('div', {
                        className: 'am-sub',
                        children: [
                          jsx('span', { className: headerHealth.dotCls }),
                          jsx('span', { className: 'am-sub-txt', children: tr('subtitle', lang) }),
                          jsx('span', { className: headerHealth.chipCls, children: headerHealth.label })
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-title',
                        children: [
                          jsx('span', { className: 'am-orange', children: snap?.host?.hostname || 'hermes' }),
                          jsx('span', { style: { color: 'var(--am-text-muted)', margin: '0 5px' }, children: '·' }),
                          'Agent Monitor'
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
                      jsx('button', { type: 'button', className: view === 'hud' ? 'active' : '', onClick: () => setView('hud'), children: tr('viewHud', lang) }),
                      jsx('button', { type: 'button', className: view === 'cost' ? 'active' : '', onClick: () => setView('cost'), children: tr('viewCost', lang) }),
                      jsx('button', { type: 'button', className: view === 'settings' ? 'active' : '', onClick: () => setView('settings'), children: tr('viewSettings', lang) })
                    ]
                  }),
                  jsxs('div', {
                    className: 'am-kpi-group',
                    title: tr('kpiScopeTip', lang, { range: filters.range.toUpperCase() }),
                    children: [
                      view === 'settings' ? jsxs('div', {
                        style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 },
                        children: [
                          jsx('span', { className: 'am-chip', children: filters.range.toUpperCase() }),
                          hasActiveFacetFilter ? jsx('span', { className: 'am-chip am-chip-warn', children: tr('kpiFiltered', lang) }) : null
                        ]
                      }) : null,
                      jsxs('div', { className: 'am-kpi', children: [jsx('div', { className: 'am-kpi-l', children: 'CALLS' }), jsx('div', { className: 'am-kpi-v', children: formatCount(headerCalls) })] }),
                      jsxs('div', { className: 'am-kpi', children: [jsx('div', { className: 'am-kpi-l', children: 'TOKENS' }), jsx('div', { className: 'am-kpi-v', children: formatCount(headerTokens) })] }),
                      jsxs('div', {
                        className: 'am-kpi am-kpi-cost',
                        role: 'button',
                        tabIndex: 0,
                        onClick: () => setView('cost'),
                        onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setView('cost') } },
                        title: tr('costKpiTooltip', lang),
                        children: [
                          jsx('div', { className: 'am-kpi-l', children: 'EST. COST' }),
                          jsx('div', { className: 'am-kpi-v am-orange', children: formatMoney(headerCostUsd, currency, fx) })
                        ]
                      }),
                      jsxs('div', { className: 'am-kpi', children: [jsx('div', { className: 'am-kpi-l', children: 'APPROVED' }), jsx('div', { className: 'am-kpi-v am-amber', children: k.approvedPct.toFixed(1) + '%' })] }),
                    ]
                  }),
                  jsxs('div', {
                    className: 'am-bar-actions',
                    children: [
                      jsx(LiveClock, { themeMode }),
                      jsxs('div', {
                        className: 'am-bar-btns',
                        children: [
                          jsx('button', {
                            type: 'button',
                            className: 'am-btn',
                            onClick: toggleThemeMode,
                            children: themeMode === 'hermes' ? tr('themeNative', lang) : tr('themeHud', lang)
                          }),
                          jsx('button', { type: 'button', className: 'am-btn', onClick: toggleSharedCurrency, children: currency === 'CNY' ? 'CNY ¥' : 'USD $' }),
                          jsx('button', { type: 'button', className: 'am-btn', onClick: toggleSharedLang, children: lang === 'zh' ? '中文' : 'EN' }),
                          jsx('button', { type: 'button', className: 'am-btn', onClick: handleSyncHermes, children: syncText || tr('syncBtn', lang) })
                        ]
                      })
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
                      jsx('option', { value: '', children: tr('projectAll', lang) }),
                      ...(facets?.projects || facets?.workspaces || []).map(w =>
                        jsx('option', { value: w.value, children: `${w.displayName || formatWorkspaceLabel(w.value, lang)} (${formatMoney(w.costUsd || 0, currency, fx)})` }, w.value)
                      )
                    ]
                  }),
                  jsxs('select', {
                    className: 'am-select',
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

          // BACKEND ERROR / VERSION DRIFT BANNER (scoped to active view, never clobbered by other endpoints)
          activeViewError ? jsxs('div', {
            className: 'am-bar am-offline',
            children: [
              jsx('span', { className: 'am-mono am-red', style: { flex: 1 }, children: formatApiErrorText(activeViewError, lang) }),
              jsx('button', { type: 'button', className: 'am-btn', onClick: retryCurrentView, children: tr('retryConnect', lang) })
            ]
          }) : (apiDrift ? jsxs('div', {
            className: 'am-bar am-warn-banner',
            children: [
              jsx('span', { className: 'am-mono am-amber', style: { flex: 1 }, children: formatApiErrorText(apiDrift, lang) }),
              jsx('button', { type: 'button', className: 'am-btn', onClick: retryCurrentView, children: tr('retryConnect', lang) })
            ]
          }) : null),

          // INLINE ACTION ERROR BANNER (e.g., approval submission failure — isolated from backend offline state)
          actionError ? jsxs('div', {
            className: 'am-bar am-offline',
            children: [
              jsx('span', { className: 'am-mono am-red', style: { flex: 1 }, children: actionError }),
              jsx('button', { type: 'button', className: 'am-btn', onClick: () => setActionError(''), children: tr('dismissBtn', lang) })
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
          view === 'hud' ? (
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
                            jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), `WORKER · ${(snap?.host?.hostname || 'LOCAL').toUpperCase()}`] }),
                            jsx('span', { className: 'am-mono am-green', children: isHistory ? filters.range.toUpperCase() : '● LIVE' })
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
                          onTip: handleChartTip,
                          pinnedTip,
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
                                  children: k.zone || 'AUTO ZONE'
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
                              onTip: handleChartTip,
                              pinnedTip,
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
                                  children: [
                                    jsx('button', { type: 'button', className: funnelMode === 'flow' ? 'active' : '', onClick: () => setFunnelMode('flow'), children: tr('funnelFlow', lang) }),
                                    jsx('button', { type: 'button', className: funnelMode === 'tokens' ? 'active' : '', onClick: () => setFunnelMode('tokens'), children: tr('funnelTokens', lang) })
                                  ]
                                })
                              ]
                            }),
                            jsx('span', { className: 'am-mono am-ellipsis', children: funnelSummaryText })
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
                          onSpinState: setSpinState,
                          onToggleWorkspace: ws => setFilters(prev => ({ ...prev, workspace: prev.workspace === ws ? '' : ws })),
                          onToggleModel: m => setFilters(prev => ({ ...prev, model: prev.model === m ? '' : m })),
                          onOpenSession: openNativeSession,
                          onOpenDetail: openSessionModal,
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
                                  return jsx('span', { className: cls, style: { cursor: 'pointer', flexShrink: 0 }, onClick: () => { setView('settings'); setSettingsTab('guard') }, title: tr('settingsTabGuard', lang), children: lbl })
                                })()
                              ]
                            }),
                            jsx('div', {
                              className: 'am-scroll',
                              children: (snap?.tasks || []).length > 0
                                ? [
                                    ...(snap?.tasks || []).slice(0, 14).map(t => {
                                      const cleanTitle = sanitizeDisplayTitle(t.title)
                                      const wsLabel = formatWorkspaceLabel(t.workspace, lang)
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
                                          jsxs('div', {
                                            style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 3 },
                                            children: [
                                              jsx('div', { className: 'am-ellipsis', style: { fontSize: 11, fontWeight: 500, minWidth: 0 }, title: cleanTitle, children: cleanTitle }),
                                              jsxs('div', {
                                                style: { display: 'flex', gap: 4, flexShrink: 0 },
                                                children: [
                                                  t.status === 'ASK' ? jsx('button', { type: 'button', className: 'am-gbtn am-gbtn-ok', disabled: decidingTaskId === t.id, onClick: () => handleApproval(t.id, 'approve'), children: decidingTaskId === t.id ? '...' : tr('approvePass', lang) }) : null,
                                                  t.status === 'ASK' ? jsx('button', { type: 'button', className: 'am-gbtn am-gbtn-no', disabled: decidingTaskId === t.id, onClick: () => handleApproval(t.id, 'deny'), children: decidingTaskId === t.id ? '...' : tr('denyBlock', lang) }) : null,
                                                  t.sessionId ? jsx('button', { type: 'button', className: 'am-btn', onClick: () => openNativeSession(t.sessionId, t.agent), title: tr('openInHermes', lang), children: tr('openChat', lang) }) : null,
                                                  t.sessionId ? jsx('button', { type: 'button', className: 'am-btn', onClick: () => openSessionModal(t.sessionId, t.agent), children: tr('detailBtn', lang) }) : null
                                                ]
                                              })
                                            ]
                                          })
                                        ]
                                      }, t.id)
                                    }),
                                    (snap?.tasks?.length || 0) > 14
                                      ? jsx('div', { className: 'am-mono', style: { textAlign: 'center', padding: '4px 0', fontSize: 9.5 }, children: tr('showingTopOf', lang, { shown: 14, total: snap.tasks.length }) }, 'tasks-trunc')
                                      : null
                                  ]
                                : jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('noTasksData', lang), lang })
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
                                      onClick: () => setFilters(prev => ({ ...prev, provider: prev.provider === p.name ? '' : p.name })),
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
                            jsx('span', { className: 'am-mono am-green', children: isHistory ? filters.range.toUpperCase() : '● LIVE' })
                          ]
                        }),
                        jsx('div', {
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
                            : jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('noTracesData', lang), lang })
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
                            jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), tr('connectorCallsTitle', lang)] }),
                            jsx('span', { className: 'am-mono', children: `${k.activeApps || 0}/${k.totalConnectors || 0} ${tr('appsUnit', lang)}` })
                          ]
                        }),
                        jsx(ConnectorHeatmapChart, {
                          heatmap: snap?.heatmap,
                          range: filters.range,
                          themeMode,
                          onTip: handleChartTip,
                          pinnedTip,
                        }),
                        jsxs('div', {
                          className: 'am-mono',
                          style: { display: 'flex', justifyContent: 'space-between', marginTop: 5, paddingTop: 4, borderTop: '1px solid var(--am-border)' },
                          children: [
                            jsx('span', { children: `calls/m: ${k.connCallsPerMin || 0}` }),
                            jsx('span', { children: `avg lat: ${formatLatency(k.connAvgLatencyMs)}` })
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
                            jsxs('div', { className: 'am-ptitle', children: [jsx('span', { className: 'am-dot am-dot-o' }), tr('sandboxAuditTitle', lang)] }),
                            jsx('span', { className: 'am-mono am-red', children: `${k.blockedSandbox || 0} BLK` })
                          ]
                        }),
                        jsx('div', {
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
                            : jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('noSandboxData', lang), lang })
                        })
                      ]
                    })
                  ]
                })
          ) : null,

          // VIEW 2: COST LEDGER
          view === 'cost' ? (
            costSummaryState.status === 'loading' && !costSummary
              ? jsx(PanelState, { status: 'loading', lang })
              : jsxs('div', {
                  style: { display: 'flex', flexDirection: 'column', gap: 8, flex: 1 },
                  children: [
                    // 4 HERO COST CARDS
                    jsxs('div', {
                      className: 'am-cost-kpis',
                      children: [
                        jsxs('div', {
                          className: 'am-panel',
                          children: [
                            jsxs('div', { className: 'am-phead', children: [jsx('div', { className: 'am-ptitle', children: tr('costTotalTitle', lang) }), jsx('span', { className: 'am-mono', children: tr('pricedSuffix', lang, { pct: costSummary?.totals?.pricedCoveragePct ?? 100 }) })] }),
                            jsx('div', { className: 'am-cost-hero am-orange', children: formatMoney(costSummary?.totals?.totalCostUsd, currency, fx) }),
                            jsx('div', { className: 'am-mono', children: `${formatCount(costSummary?.totals?.apiCalls, { unit: 'calls' })} · ${formatCount(costSummary?.totals?.totalTokens, { unit: 'tok' })}` })
                          ]
                        }),
                        jsxs('div', {
                          className: 'am-panel',
                          children: [
                            jsxs('div', { className: 'am-phead', children: [jsx('div', { className: 'am-ptitle', children: tr('costCacheSavingsTitle', lang) }), jsx('span', { className: 'am-mono', children: 'PROMPT CACHE' })] }),
                            jsx('div', { className: 'am-cost-hero am-green', children: formatMoney(costSummary?.totals?.totalCacheSavingsUsd, currency, fx) }),
                            jsx('div', { className: 'am-mono', children: tr('cacheReadPrefix', lang, { tokens: formatCount(costSummary?.totals?.cacheReadTokens, { unit: 'tok' }) }) })
                          ]
                        }),
                        jsxs('div', {
                          className: 'am-panel',
                          children: [
                            jsxs('div', { className: 'am-phead', children: [jsx('div', { className: 'am-ptitle', children: tr('costKanbanTitle', lang) }), jsx('span', { className: 'am-mono', children: tr('chainsSuffix', lang, { n: costKanban?.matchedChains || 0 }) })] }),
                            jsx('div', { className: 'am-cost-hero', children: formatMoney(costKanban?.totalChainCostUsd, currency, fx) }),
                            jsx('div', { className: 'am-mono', children: tr('linkedSessionsNote', lang, { n: costKanban?.totalChainSessions || 0 }) })
                          ]
                        }),
                        jsxs('div', {
                          className: 'am-panel',
                          children: [
                            jsxs('div', { className: 'am-phead', children: [jsx('div', { className: 'am-ptitle', children: tr('costBurnRateTitle', lang) }), jsx('span', { className: 'am-mono', children: tr('avgPerSession', lang) })] }),
                            jsx('div', { className: 'am-cost-hero am-amber', children: formatMoney(costSummary?.totals?.avgCostPerSessionUsd, currency, fx) }),
                            jsx('div', { className: 'am-mono', children: tr('dailyBurnPrefix', lang, { cost: formatMoney(costSummary?.totals?.dailyBurnUsd, currency, fx), n: costSummary?.totals?.sessions || 0 }) })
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
                            jsxs('div', { className: 'am-phead', children: [jsx('div', { className: 'am-ptitle', children: tr('costTrendTitle', lang) }), jsx('span', { className: 'am-mono', children: tr('costTrendLegend', lang) })] }),
                            jsx(CostTrendChart, {
                              series: costSummary?.series,
                              bucketMs: costSummary?.filters?.bucketMs,
                              range: filters.range,
                              currency,
                              fx,
                              totalCostUsd: costSummary?.totals?.totalCostUsd,
                              onTip: handleChartTip,
                              pinnedTip,
                            })
                          ]
                        }),
                        jsxs('div', {
                          className: 'am-panel',
                          children: [
                            jsxs('div', { className: 'am-phead', children: [jsx('div', { className: 'am-ptitle', children: tr('modelCostTitle', lang) }), jsx('span', { className: 'am-mono', children: tr('officialList', lang) })] }),
                            jsx('div', {
                              className: 'am-scroll',
                              style: { fontFamily: 'var(--am-mono)', fontSize: 10 },
                              children: (() => {
                                const models = costSummary?.byModel || []
                                if (models.length === 0) {
                                  return jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('noModelCostData', lang), lang })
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

                    // 4 DIMENSION TABS
                    jsxs('div', {
                      className: 'am-panel',
                      style: { flex: 1, minHeight: 340 },
                      children: [
                        jsxs('div', {
                          style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingBottom: 8, marginBottom: 8, borderBottom: '1px solid var(--am-border)', flexWrap: 'wrap' },
                          children: [
                            jsx('div', {
                              style: { display: 'flex', gap: 5, flexWrap: 'wrap' },
                              children: [
                                ['projects', tr('tabProjects', lang)],
                                ['profiles', tr('tabProfiles', lang)],
                                ['kanban', tr('tabKanban', lang)],
                                ['sessions', tr('tabSessions', lang)],
                              ].map(([id, label]) =>
                                jsx('button', {
                                  type: 'button',
                                  className: `am-btn ${costTab === id ? 'active' : ''}`,
                                  style: { padding: '5px 10px', fontSize: 11 },
                                  onClick: () => setCostTab(id),
                                  children: label
                                }, id)
                              )
                            }),
                            jsx('span', {
                              className: 'am-mono',
                              children: costTab === 'projects'
                                ? tr('crossProfileNote', lang, {
                                    n: costProjects?.projects?.length || 0,
                                    extra: costProjects?.unassignedCostUsd > 0 ? tr('unassignedExcluded', lang, { cost: formatMoney(costProjects.unassignedCostUsd, currency, fx) }) : '',
                                  })
                                : costTab === 'profiles'
                                  ? tr('profileDimNote', lang, { n: (costProfiles?.profiles || costSummary?.byAgent || []).length })
                                  : tr('clickChatHint', lang)
                            })
                          ]
                        }),

                        // TAB: PROJECTS
                        costTab === 'projects' ? (
                          costTabStates.projects.status === 'loading' && !costProjects
                            ? jsx(PanelState, { status: 'loading', lang })
                            : costTabStates.projects.status === 'error' && !costProjects
                              ? jsx(PanelState, { status: 'error', error: costTabStates.projects.error, onRetry: loadCostTab, lang })
                              : (costProjects?.projects || []).length === 0
                                ? jsx(PanelState, { status: 'empty', emptyText: tr('noProjectsData', lang), lang })
                                : jsx('div', {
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
                                          children: (costProjects?.projects || []).map(p => {
                                            const pKey = p.project || p.workspace
                                            const pLabel = p.displayName || formatWorkspaceLabel(pKey, lang)
                                            const pTitle = [
                                              pLabel !== pKey ? `${pLabel} (${pKey})` : pKey,
                                              p.primaryPath || '',
                                              p.profiles?.length ? `Profiles (${p.profiles.length}): ${p.profiles.join(', ')}` : '',
                                            ].filter(Boolean).join(' · ')
                                            return jsxs('tr', {
                                              className: 'am-click',
                                              title: pTitle,
                                              onClick: () => setFilters(prev => ({ ...prev, workspace: prev.workspace === pKey ? '' : pKey })),
                                              children: [
                                                jsxs('td', { children: [jsx('strong', { children: pLabel }), jsx('span', { className: 'am-mono', children: ` (${p.sessions} sess)` })] }),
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
                        ) : null,

                        // TAB: PROFILES
                        costTab === 'profiles' ? (
                          costTabStates.profiles.status === 'loading' && !costProfiles
                            ? jsx(PanelState, { status: 'loading', lang })
                            : (() => {
                                const rows = costProfiles?.profiles || costSummary?.byAgent || []
                                if (costTabStates.profiles.status === 'error' && rows.length === 0) {
                                  return jsx(PanelState, { status: 'error', error: costTabStates.profiles.error, onRetry: loadCostTab, lang })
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
                                            title: `${agentKey} · ${tr('avgPerSession', lang)} ${formatMoney(pr.avgCostPerSessionUsd || 0, currency, fx)}`,
                                            onClick: () => setFilters(prev => ({ ...prev, agent: prev.agent === agentKey ? '' : agentKey })),
                                            children: [
                                              jsxs('td', { children: [jsx('strong', { children: profName }), jsx('span', { className: 'am-mono', children: ` (${pr.sessions || 0} sess)` })] }),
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
                                                          style: { cursor: 'pointer' },
                                                          title: `${tp.displayName} · ${tr('clickToFilter', lang)}`,
                                                          onClick: e => {
                                                            e.stopPropagation()
                                                            setFilters(prev => ({ ...prev, workspace: prev.workspace === tp.project ? '' : tp.project }))
                                                          },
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
                              })()
                        ) : null,

                        // TAB: KANBAN CHAINS
                        costTab === 'kanban' ? (
                          costKanbanState.status === 'loading' && !costKanban
                            ? jsx(PanelState, { status: 'loading', lang })
                            : costKanbanState.status === 'error' && !costKanban
                              ? jsx(PanelState, { status: 'error', error: costKanbanState.error, onRetry: loadCostBase, lang })
                              : (costKanban?.chains || []).length === 0
                                ? jsx(PanelState, { status: 'empty', emptyText: tr('noKanbanData', lang), lang })
                                : jsx('div', {
                                    style: { overflow: 'auto', flex: 1 },
                                    children: jsxs('table', {
                                      className: 'am-table',
                                      children: [
                                        jsx('thead', {
                                          children: jsxs('tr', {
                                            children: [
                                              jsx('th', { children: tr('thProjectReqId', lang) }),
                                              jsx('th', { children: tr('thKanbanTitle', lang) }),
                                              jsx('th', { children: tr('thStatus', lang) }),
                                              jsx('th', { className: 'am-num', children: tr('thChainCost', lang) }),
                                              jsx('th', { className: 'am-num', children: tr('thChildSessions', lang) }),
                                              jsx('th', { children: tr('thRoleBreakdown', lang) })
                                            ]
                                          })
                                        }),
                                        jsx('tbody', {
                                          children: (costKanban?.chains || []).flatMap(c => {
                                            const key = `${c.board}::${c.taskId}`
                                            const open = expandedChains.has(key)
                                            const cleanTitle = sanitizeDisplayTitle(c.title)
                                            const mainRow = jsxs('tr', {
                                              className: 'am-click',
                                              onClick: () => {
                                                const next = new Set(expandedChains)
                                                if (next.has(key)) next.delete(key)
                                                else next.add(key)
                                                setExpandedChains(next)
                                              },
                                              children: [
                                                jsxs('td', { children: [jsx('span', { className: 'am-mono', children: open ? '▾ ' : '▸ ' }), jsx('span', { className: 'am-chip', children: formatWorkspaceLabel(c.workspace, lang) }), ' ', jsx('span', { className: 'am-mono', children: c.taskId })] }),
                                                jsx('td', { className: 'am-cell-title', title: cleanTitle, children: jsx('strong', { children: cleanTitle }) }),
                                                jsx('td', { children: jsx('span', { className: 'am-chip', children: c.status }) }),
                                                jsx('td', { className: 'am-num am-orange', children: jsx('strong', { children: formatMoney(c.chainCostUsd, currency, fx) }) }),
                                                jsx('td', { className: 'am-num', children: `${c.childCount} / ${c.sessionCount}` }),
                                                jsx('td', {
                                                  children: jsx('div', {
                                                    style: { display: 'flex', gap: 4, flexWrap: 'wrap' },
                                                    children: Object.entries(c.byRole || {}).sort((a, b) => b[1] - a[1]).map(([role, amt]) =>
                                                      jsx('span', { className: 'am-chip', children: `${role}: ${formatMoney(amt, currency, fx)}` }, role)
                                                    )
                                                  })
                                                })
                                              ]
                                            }, key)

                                            if (!open) return [mainRow]

                                            const detailRow = jsx('tr', {
                                              children: jsx('td', {
                                                colSpan: 6,
                                                className: 'am-chain-detail',
                                                children: jsxs('div', {
                                                  style: { display: 'flex', flexDirection: 'column', gap: 5, borderLeft: '2px solid var(--am-border-hi)', paddingLeft: 10 },
                                                  children: [
                                                    ...(c.children || []).map(ch =>
                                                      jsxs('div', {
                                                        className: 'am-chain-card',
                                                        children: [
                                                          jsxs('div', { children: [jsx('span', { className: 'am-chip', children: ch.taskId }), ' ', jsx('strong', { children: sanitizeDisplayTitle(ch.title) }), jsx('span', { className: 'am-mono', children: ` (${ch.status})` })] }),
                                                          jsx('div', { className: 'am-orange', children: `${formatMoney(ch.costUsd, currency, fx)} · ${formatCount(ch.tokens, { unit: 'tok' })}` })
                                                        ]
                                                      }, ch.taskId)
                                                    ),
                                                    ...(c.sessions || []).map(s =>
                                                      jsxs('div', {
                                                        className: 'am-chain-card',
                                                        children: [
                                                          jsxs('div', { className: 'am-ellipsis', children: [jsx('span', { className: 'am-chip', children: s.profile }), ' ', sanitizeDisplayTitle(s.title || s.sessionId), s.sharedBy ? jsx('span', { className: 'am-mono', children: tr('sharedSplit', lang, { n: s.sharedBy }) }) : null] }),
                                                          jsxs('div', {
                                                            style: { display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 },
                                                            children: [
                                                              jsx('strong', { className: 'am-orange', children: formatMoney(s.costUsd, currency, fx) }),
                                                              jsx('button', { type: 'button', className: 'am-btn', onClick: e => { e.stopPropagation(); openNativeSession(s.sessionId, s.profile) }, children: tr('openChat', lang) }),
                                                              jsx('button', { type: 'button', className: 'am-btn', onClick: e => { e.stopPropagation(); openSessionModal(s.sessionId, s.profile) }, children: tr('detailBtn', lang) })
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
                                  })
                        ) : null,

                        // TAB: SESSIONS
                        costTab === 'sessions' ? (
                          costTabStates.sessions.status === 'loading' && !costSessions
                            ? jsx(PanelState, { status: 'loading', lang })
                            : costTabStates.sessions.status === 'error' && !costSessions
                              ? jsx(PanelState, { status: 'error', error: costTabStates.sessions.error, onRetry: loadCostTab, lang })
                              : (costSessions?.sessions || []).length === 0
                                ? jsx(PanelState, { status: 'empty', emptyText: tr('noSessionsData', lang), lang })
                                : jsx('div', {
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
                                              jsx('th', { className: 'am-num', children: tr('thTokensCalls', lang) }),
                                              jsx('th', { className: 'am-num', children: tr('thActions', lang) })
                                            ]
                                          })
                                        }),
                                        jsx('tbody', {
                                          children: (costSessions?.sessions || []).map(s => {
                                            const cleanTitle = sanitizeDisplayTitle(s.title || s.sessionId)
                                            return jsxs('tr', {
                                              children: [
                                                jsxs('td', {
                                                  className: 'am-cell-title',
                                                  title: cleanTitle,
                                                  children: [
                                                    jsx('strong', { children: cleanTitle }),
                                                    jsx('div', { className: 'am-mono', children: `${fmtTime(s.lastTs, true)}${s.subagentCount ? ` · +${s.subagentCount} sub` : ''}` })
                                                  ]
                                                }),
                                                jsxs('td', { children: [jsx('span', { className: 'am-chip', children: formatWorkspaceLabel(s.workspace, lang) }), ' ', jsx('span', { className: 'am-mono', children: s.agent })] }),
                                                jsx('td', { children: s.kanbanTask ? jsx('span', { className: 'am-chip', title: s.kanbanTask.title, children: s.kanbanTask.taskId }) : jsx('span', { className: 'am-mono', children: '—' }) }),
                                                jsx('td', { className: 'am-num am-orange', children: jsx('strong', { children: formatMoney(s.treeCostUsd, currency, fx) }) }),
                                                jsx('td', { className: 'am-num', children: formatMoney(s.directCostUsd, currency, fx) }),
                                                jsx('td', { className: 'am-num', children: `${formatCount(s.tokens, { unit: 'tok' })} (${formatCount(s.apiCalls)}c)` }),
                                                jsx('td', {
                                                  className: 'am-num',
                                                  children: jsxs('div', {
                                                    style: { display: 'inline-flex', gap: 4 },
                                                    children: [
                                                      jsx('button', { type: 'button', className: 'am-btn', onClick: () => openNativeSession(s.sessionId, s.agent), children: tr('openChat', lang) }),
                                                      jsx('button', { type: 'button', className: 'am-btn', onClick: () => openSessionModal(s.sessionId, s.agent), children: tr('detailBtn', lang) })
                                                    ]
                                                  })
                                                })
                                              ]
                                            }, s.sessionId + s.agent)
                                          })
                                        })
                                      ]
                                    })
                                  })
                        ) : null
                      ]
                    })
                  ]
                })
          ) : null,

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
                        children: [
                          ['guard', tr('settingsTabGuard', lang)],
                          ['pricing', tr('settingsTabPricing', lang)],
                          ['surfaces', tr('settingsTabSurfaces', lang)],
                        ].map(([id, label]) =>
                          jsx('button', {
                            type: 'button',
                            className: `am-btn ${settingsTab === id ? 'active' : ''}`,
                            style: { padding: '5px 11px', fontSize: 11 },
                            onClick: () => setSettingsTab(id),
                            children: label
                          }, id)
                        )
                      }),
                      settingsTab !== 'pricing'
                        ? jsx('button', {
                            type: 'button',
                            className: 'am-btn active',
                            disabled: saveSettingsDisabled,
                            onClick: handleSaveSettings,
                            children: settingsSaveMsg || tr('saveSettingsBtn', lang)
                          })
                        : jsx('button', {
                            type: 'button',
                            className: 'am-btn active',
                            disabled: savePricingDisabled,
                            onClick: handleSavePricing,
                            children: pricingSaveMsg || tr('savePricingBtn', lang)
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
                  settingsTab === 'guard' ? (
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
                                    children: [
                                      ['observe', tr('modeObserveTitle', lang), tr('modeObserveDesc', lang)],
                                      ['gate', tr('modeGateTitle', lang), tr('modeGateDesc', lang)],
                                      ['block', tr('modeBlockTitle', lang), tr('modeBlockDesc', lang)],
                                    ].map(([val, title, desc]) =>
                                      jsxs('button', {
                                        type: 'button',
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
                                          jsx('label', { className: 'am-field-label', children: tr('timeoutLabel', lang) }),
                                          jsx('input', {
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
                                          jsx('label', { className: 'am-field-label', children: tr('fallbackTimeoutLabel', lang) }),
                                          jsxs('select', {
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
                                          jsx('label', { className: 'am-field-label', children: tr('retentionLabel', lang) }),
                                          jsx('input', {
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
                                          jsx('div', { className: 'am-ptitle', children: tr('regexPatternsTitle', lang) }),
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
                  ) : null,

                  // SETTINGS TAB 2: MODEL PRICING & FX (independent from /settings!)
                  settingsTab === 'pricing' ? (
                    pricingState.status === 'error' && !pricingCfg
                      ? jsx(PanelState, { status: 'error', error: pricingState.error, onRetry: () => loadSettings({ force: true }), lang })
                      : !pricingCfg
                        ? jsx(PanelState, { status: 'loading', lang })
                        : jsxs('div', {
                            style: { overflow: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 8 },
                            children: [
                              jsxs('div', {
                                className: 'am-bar',
                                children: [
                                  jsxs('div', {
                                    style: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', fontFamily: 'var(--am-mono)', fontSize: 10 },
                                    children: [
                                      jsxs('label', {
                                        children: [
                                          `${tr('fxRateLabel', lang)} `,
                                          jsx('input', {
                                            className: 'am-rinput', type: 'number', step: '0.01', min: '0.01',
                                            value: pricingCfg.usdToCny,
                                            onChange: e => {
                                              setPricingDirty(true)
                                              setPricingCfg(prev => ({ ...prev, usdToCny: e.target.value }))
                                            }
                                          })
                                        ]
                                      }),
                                      ...Object.entries(pricingCfg.channelMultipliers || {}).map(([ch, mv]) =>
                                        jsxs('label', {
                                          children: [
                                            `${ch}: `,
                                            jsx('input', {
                                              className: 'am-rinput', type: 'number', step: '0.05', min: '0', value: mv,
                                              onChange: e => {
                                                setPricingDirty(true)
                                                setPricingCfg(prev => ({
                                                  ...prev,
                                                  channelMultipliers: { ...prev.channelMultipliers, [ch]: e.target.value }
                                                }))
                                              }
                                            })
                                          ]
                                        }, ch)
                                      )
                                    ]
                                  })
                                ]
                              }),

                              // Add custom model row
                              jsxs('div', {
                                className: 'am-bar',
                                style: { gap: 6, flexWrap: 'wrap' },
                                children: [
                                  jsx('input', { className: 'am-input', style: { width: 156 }, placeholder: 'model-key (e.g. qwen3-max)', value: newModelDraft.key, onChange: e => setNewModelDraft(prev => ({ ...prev, key: e.target.value })) }),
                                  jsx('input', { className: 'am-input', style: { width: 100 }, placeholder: 'Vendor (e.g. Qwen)', value: newModelDraft.provider, onChange: e => setNewModelDraft(prev => ({ ...prev, provider: e.target.value })) }),
                                  jsx('input', { className: 'am-rinput', type: 'number', step: '0.01', min: '0', title: tr('thInputRate', lang), value: newModelDraft.input, onChange: e => setNewModelDraft(prev => ({ ...prev, input: e.target.value })) }),
                                  jsx('input', { className: 'am-rinput', type: 'number', step: '0.01', min: '0', title: tr('thOutputRate', lang), value: newModelDraft.output, onChange: e => setNewModelDraft(prev => ({ ...prev, output: e.target.value })) }),
                                  jsx('input', { className: 'am-rinput', type: 'number', step: '0.001', min: '0', title: tr('thCacheRead', lang), value: newModelDraft.cacheRead, onChange: e => setNewModelDraft(prev => ({ ...prev, cacheRead: e.target.value })) }),
                                  jsx('input', { className: 'am-rinput', type: 'number', step: '0.01', min: '0', title: tr('thCacheWrite', lang), value: newModelDraft.cacheWrite, onChange: e => setNewModelDraft(prev => ({ ...prev, cacheWrite: e.target.value })) }),
                                  jsx('button', { type: 'button', className: 'am-btn', onClick: handleAddCustomModel, children: tr('addModelBtn', lang) })
                                ]
                              }),

                              jsxs('table', {
                                className: 'am-table',
                                children: [
                                  jsx('thead', {
                                    children: jsxs('tr', {
                                      children: [
                                        jsx('th', { children: tr('thCanonicalModel', lang) }),
                                        jsx('th', { children: tr('thVendor', lang) }),
                                        jsx('th', { className: 'am-num', children: tr('thInputRate', lang) }),
                                        jsx('th', { className: 'am-num', children: tr('thOutputRate', lang) }),
                                        jsx('th', { className: 'am-num', children: tr('thCacheRead', lang) }),
                                        jsx('th', { className: 'am-num', children: tr('thCacheWrite', lang) }),
                                        jsx('th', { children: tr('thNote', lang) })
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
                                                min: '0',
                                                step: field === 'cacheRead' ? '0.001' : '0.01',
                                                value: m[field],
                                                onChange: e => {
                                                  dirtyModelsRef.current.add(mk)
                                                  setPricingDirty(true)
                                                  setPricingCfg(prev => ({
                                                    ...prev,
                                                    models: { ...prev.models, [mk]: { ...prev.models[mk], [field]: e.target.value } }
                                                  }))
                                                }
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
                          })
                  ) : null,

                  // SETTINGS TAB 3: UI SURFACES & DATA SOURCES
                  settingsTab === 'surfaces' ? (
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
                                      ].map(([key, label]) =>
                                        jsxs('label', {
                                          className: 'am-toggle-row',
                                          children: [
                                            jsx('span', { style: { fontSize: 11 }, children: label }),
                                            jsx('input', {
                                              type: 'checkbox',
                                              checked: Boolean(settingsDraft[key]),
                                              onChange: e => updateSettingsField({ [key]: e.target.checked })
                                            })
                                          ]
                                        }, key)
                                      )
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
                                      jsx('div', { className: 'am-ptitle', children: tr('projectAliasesCardTitle', lang) }),
                                      jsxs('div', {
                                        className: 'am-field',
                                        children: [
                                          jsx('label', { className: 'am-field-label', children: tr('projectAliasesLabel', lang) }),
                                          jsx('textarea', {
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
                                          jsx('label', { className: 'am-field-label', children: tr('ignoredWorkspacesLabel', lang) }),
                                          jsx('input', {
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
                                      jsx('span', { className: 'am-chip am-chip-ok', children: 'SOURCE OF TRUTH · ZERO TELEMETRY.DB' })
                                    ]
                                  }),
                                  jsxs('div', {
                                    className: 'am-diag-grid',
                                    children: [
                                      jsxs('div', {
                                        className: 'am-diag-box',
                                        children: [
                                          jsx('div', { className: 'am-kpi-l', children: 'PROFILES (state.db)' }),
                                          jsx('div', { style: { fontSize: 15, fontWeight: 700 }, children: String(settingsMeta.diagnostics.rawSources?.profileCount ?? 0) }),
                                          jsx('div', { className: 'am-mono am-ellipsis', title: (settingsMeta.diagnostics.rawSources?.profiles || []).join(', '), children: (settingsMeta.diagnostics.rawSources?.profiles || []).join(', ') || '-' })
                                        ]
                                      }),
                                      jsxs('div', {
                                        className: 'am-diag-box',
                                        children: [
                                          jsx('div', { className: 'am-kpi-l', children: 'KANBAN BOARDS' }),
                                          jsx('div', { style: { fontSize: 15, fontWeight: 700 }, children: String(settingsMeta.diagnostics.rawSources?.kanbanBoardCount ?? 0) }),
                                          jsx('div', { className: 'am-mono', children: `${formatCount(settingsMeta.diagnostics.rawSources?.usageRecordCount || 0)} usage rows` })
                                        ]
                                      }),
                                      jsxs('div', {
                                        className: 'am-diag-box',
                                        children: [
                                          jsx('div', { className: 'am-kpi-l', children: 'RAW HERMES DB SIZE' }),
                                          jsx('div', { style: { fontSize: 15, fontWeight: 700 }, children: `${((settingsMeta.diagnostics.rawSources?.rawDbSizeBytes || 0) / (1024 * 1024)).toFixed(1)} MB` }),
                                          jsx('div', { className: 'am-mono', children: `build ${settingsMeta.diagnostics.rawSources?.lastBuildMs ?? 0} ms` })
                                        ]
                                      }),
                                      jsxs('div', {
                                        className: 'am-diag-box',
                                        children: [
                                          jsx('div', { className: 'am-kpi-l', children: 'RUNTIME.DB (CONTROL)' }),
                                          jsx('div', { style: { fontSize: 15, fontWeight: 700 }, children: `${((settingsMeta.diagnostics.runtimeStore?.sizeBytes || 0) / 1024).toFixed(1)} KB` }),
                                          jsx('div', { className: 'am-mono', children: `ask:${settingsMeta.diagnostics.runtimeStore?.counts?.approvals || 0} tr:${settingsMeta.diagnostics.runtimeStore?.counts?.traces || 0} sb:${settingsMeta.diagnostics.runtimeStore?.counts?.sandbox_logs || 0}` })
                                        ]
                                      })
                                    ]
                                  })
                                ]
                              }) : null
                            ]
                          })
                  ) : null
                ]
              })
            ]
          }) : null
        ]
      }),

      // SESSION DETAIL MODAL
      sessionModal ? jsx('div', {
        className: 'am-modal-bg',
        onClick: e => { if (e.target === e.currentTarget) setSessionModal(null) },
        children: jsxs('div', {
          className: 'am-modal',
          children: [
            jsxs('div', {
              style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingBottom: 10, marginBottom: 10, borderBottom: '1px solid var(--am-border)' },
              children: [
                jsx('strong', { className: 'am-mono am-ellipsis', children: `${tr('sessionDetailTitle', lang)} · ${sessionModal.sessionId}` }),
                jsxs('div', {
                  style: { display: 'flex', gap: 6, flexShrink: 0 },
                  children: [
                    jsx('button', { type: 'button', className: 'am-btn active', onClick: () => openNativeSession(sessionModal.sessionId, sessionModal.agent), children: tr('openInHermes', lang) }),
                    jsx('button', { type: 'button', className: 'am-btn', onClick: () => setSessionModal(null), children: tr('closeBtn', lang) })
                  ]
                })
              ]
            }),
            sessionModal.loading
              ? jsx(PanelState, { status: 'loading', compact: true, lang })
              : sessionModal.error
                ? jsx(PanelState, { status: 'error', compact: true, error: sessionModal.error, onRetry: () => openSessionModal(sessionModal.sessionId, sessionModal.agent), lang })
                : jsxs('div', {
                    style: { display: 'flex', flexDirection: 'column', gap: 10 },
                    children: [
                      jsxs('div', {
                        className: 'am-bar',
                        style: { flexWrap: 'wrap' },
                        children: [
                          jsx('span', { className: 'am-mono', children: jsxs(React.Fragment, { children: [tr('directCost', lang) + ' ', jsx('strong', { className: 'am-orange', children: formatMoney(sessionModal.data?.totalCostUsd, currency, fx) })] }) }),
                          jsx('span', { className: 'am-mono', children: jsxs(React.Fragment, { children: [tr('totalTokens', lang) + ' ', jsx('strong', { children: formatCount(sessionModal.data?.totalTokens || 0, { unit: 'tok' }) }), ` (${formatCount(sessionModal.data?.totalApiCalls || 0)}c · in ${formatCount(sessionModal.data?.totalInputTokens || 0)} / cache ${formatCount(sessionModal.data?.totalCacheReadTokens || 0)} / out ${formatCount(sessionModal.data?.totalOutputTokens || 0)})`] }) }),
                          jsx('span', { className: 'am-mono', children: jsxs(React.Fragment, { children: [tr('cacheSaved', lang) + ' ', jsx('strong', { className: 'am-green', children: formatMoney(sessionModal.data?.totalCacheSavingsUsd, currency, fx) })] }) })
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-modal-grid',
                        children: [
                          jsxs('div', {
                            className: 'am-panel',
                            style: { maxHeight: 320 },
                            children: [
                              jsx('div', { className: 'am-ptitle', style: { marginBottom: 6 }, children: `${tr('modelCallsTitle', lang)} (${sessionModal.data?.tasks?.length || 0}${(sessionModal.data?.totalTaskRows || 0) > (sessionModal.data?.tasks?.length || 0) ? ` / ${sessionModal.data.totalTaskRows}` : ''})` }),
                              jsx('div', {
                                className: 'am-scroll',
                                style: { fontFamily: 'var(--am-mono)', fontSize: 10 },
                                children: (sessionModal.data?.tasks || []).length > 0
                                  ? (sessionModal.data?.tasks || []).map(t =>
                                      jsxs('div', {
                                        style: { display: 'flex', flexDirection: 'column', gap: 2, padding: '4px 0', borderBottom: '1px solid var(--am-row-divider)' },
                                        children: [
                                          jsxs('div', {
                                            style: { display: 'flex', justifyContent: 'space-between', gap: 6 },
                                            children: [
                                              jsx('span', { className: 'am-ellipsis', children: `${fmtTime(t.ts, true)} [${t.canonicalModel || t.model}] ${sanitizeDisplayTitle(t.title)}` }),
                                              jsx('span', { className: 'am-orange', style: { flexShrink: 0, whiteSpace: 'nowrap' }, children: `${formatMoney(t.costUsd, currency, fx)} · ${formatCount(t.tokens, { unit: 'tok' })}` })
                                            ]
                                          }),
                                          jsxs('div', {
                                            style: { display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 9, color: 'var(--am-text-dim)' },
                                            children: [
                                              jsx('span', { className: 'am-ellipsis', children: t.detail || '' }),
                                              jsx('span', { style: { flexShrink: 0, whiteSpace: 'nowrap' }, children: `in ${formatCount(t.inputTokens || 0)} / cache ${formatCount(t.cacheReadTokens || 0)} / out ${formatCount(t.outputTokens || 0)}` })
                                            ]
                                          })
                                        ]
                                      }, t.id)
                                    )
                                  : jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('noModelCalls', lang), lang })
                              })
                            ]
                          }),
                          jsxs('div', {
                            className: 'am-panel',
                            style: { maxHeight: 320 },
                            children: [
                              jsx('div', { className: 'am-ptitle', style: { marginBottom: 6 }, children: `${tr('toolsTitle', lang)} (${sessionModal.data?.connectorCalls?.length || 0})` }),
                              jsx('div', {
                                className: 'am-scroll',
                                style: { fontFamily: 'var(--am-mono)', fontSize: 10 },
                                children: (sessionModal.data?.connectorCalls || []).length > 0
                                  ? (sessionModal.data?.connectorCalls || []).slice(0, 60).map(c =>
                                      jsxs('div', {
                                        style: { display: 'flex', justifyContent: 'space-between', gap: 6, padding: '3px 0', borderBottom: '1px solid var(--am-row-divider)' },
                                        children: [
                                          jsx('span', { className: 'am-ellipsis', children: `${fmtTime(c.ts, true)} · ${c.connector} · ${c.action}` }),
                                          jsx('span', { className: 'am-mono', style: { flexShrink: 0 }, children: `×${c.call_count || 1}` })
                                        ]
                                      }, c.id)
                                    )
                                  : jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('noToolCalls', lang), lang })
                              })
                            ]
                          })
                        ]
                      })
                    ]
                  })
          ]
        })
      }) : null,

      // GLOBAL CHART HOVER / PINNED TOOLTIP OVERLAY
      jsx(ChartTooltipOverlay, { tip: chartTip, onUnpin: clearChartTip })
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
  const entry = map?.tasks?.[card.id]
  if (!entry) return null

  const displayCost = entry.isChainRoot ? Number(entry.chainCostUsd || 0) : Number(entry.costUsd || 0)
  const tokens = Number(entry.tokens || 0)
  if (displayCost <= 0 && tokens <= 0) return null

  const cur = $currency.get()
  const lang = $lang.get()
  const fx = Number(map?.usdToCny || pulse?.usdToCny || 7.25)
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
      `${entry.sessions || 1} sess`,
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
  const fx = Number(bag?.usdToCny || pulse?.usdToCny || 7.25)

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

function AgentMonitorStatusChip({ ctx, onRefreshAll }) {
  const pulse = useValue($pulse)
  const pulseErr = useValue($pulseError)
  const cur = useValue($currency)
  const lang = useValue($lang)
  const livePush = useValue($livePushConnected)
  const [open, setOpen] = useState(false)
  const [popPos, setPopPos] = useState({ right: 12, bottom: 34 })
  const [busyId, setBusyId] = useState('')
  const [syncing, setSyncing] = useState(false)
  const popRef = useRef(null)
  const btnRef = useRef(null)

  useEffect(() => {
    if (!open || typeof window === 'undefined') return
    const updatePos = () => {
      const rect = btnRef.current?.getBoundingClientRect()
      if (!rect) return
      const vw = window.innerWidth || 1280
      const vh = window.innerHeight || 800
      const right = Math.max(8, Math.min(vw - 332, Math.round(vw - rect.right)))
      const bottom = Math.max(28, Math.round(vh - rect.top + 8))
      setPopPos({ right, bottom })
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

  if (pulse?.uiPrefs && pulse.uiPrefs.showStatusbarChip === false) return null

  const fx = Number(pulse?.usdToCny || 7.25)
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
    try {
      await ctx.rest('/approvals/' + encodeURIComponent(taskId) + '/decision', {
        method: 'POST',
        body: { decision },
      })
      if (typeof onRefreshAll === 'function') onRefreshAll(true)
    } catch (err) {
      if (host && typeof host.notifyError === 'function') {
        host.notifyError(err, tr('sbApprovalFailed', lang))
      }
    } finally {
      setBusyId('')
    }
  }

  const triggerSync = async () => {
    if (syncing) return
    setSyncing(true)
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

  return jsxs(React.Fragment, {
    children: [
      jsxs('button', {
        ref: btnRef,
        type: 'button',
        onClick: () => setOpen(v => !v),
        title: !isOnline
          ? `Agent Monitor: ${tr('statusOffline', lang)}`
          : isDegraded
            ? `Agent Monitor: ${tr('statusLegacyFallback', lang)}`
            : hasAsk
              ? `Agent Monitor: ${pending.length} pending · ${tr('statusReady', lang)} ${formatMoney(today.costUsd, cur, fx)}`
              : `Agent Monitor · ${tr('statusReady', lang)} ${formatMoney(today.costUsd, cur, fx)} (${today.cacheHitPct || 0}% cache)`,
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
      }),

      open ? jsxs('div', {
        ref: popRef,
        style: {
          position: 'fixed',
          right: `${popPos.right}px`,
          bottom: `${popPos.bottom}px`,
          width: '324px',
          zIndex: 9999,
          background: 'var(--ui-bg-editor, var(--ui-bg-elevated, #12151a))',
          color: 'var(--ui-text-primary, #e6e8ec)',
          border: '1px solid var(--ui-stroke-secondary, rgba(128, 138, 152, 0.3))',
          borderRadius: '8px',
          boxShadow: '0 10px 30px rgba(0, 0, 0, 0.36)',
          padding: '10px 12px',
          fontFamily: 'var(--dt-font-sans, Inter, sans-serif)',
          fontSize: '12px',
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
                    children: [
                      jsx('div', { style: { fontSize: '9px', color: 'var(--ui-text-tertiary, #7a8390)' }, children: tr('sbCacheHit', lang) }),
                      jsx('div', { style: { fontSize: '13px', fontWeight: 700 }, children: `${Number(today.cacheHitPct || 0).toFixed(0)}%` }),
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
                  ...pending.slice(0, 3).map(item =>
                    jsxs('div', {
                      style: { display: 'flex', flexDirection: 'column', gap: '4px', paddingTop: '4px', borderTop: '1px solid color-mix(in srgb, var(--ui-red, #cf2d56) 20%, transparent)' },
                      children: [
                        jsx('div', {
                          style: { fontSize: '11px', fontFamily: 'var(--dt-font-mono, ui-monospace, monospace)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
                          title: item.title,
                          children: `[${item.workspace || 'shell'}] ${sanitizeDisplayTitle(item.title)}`,
                        }),
                        jsxs('div', {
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
                        }),
                      ],
                    }, item.id)
                  ),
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
        ],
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

    const repaintKanbanBadges = () => {
      if (disposed || !KANBAN_CARD_AREAS?.badges) return
      const prev = kanbanBadgeDisposer
      kanbanBadgeDisposer = ctx.register({
        id: 'kanban-cost-badges',
        area: KANBAN_CARD_AREAS.badges,
        data: { decorate: buildKanbanCardBadges },
      })
      if (typeof prev === 'function' && prev !== kanbanBadgeDisposer) {
        try { prev() } catch {}
      }
    }

    const notifyPendingApprovals = (items) => {
      if (!Array.isArray(items) || !ctx?.os || typeof ctx.os.notify !== 'function') return
      for (const item of items) {
        const id = String(item?.id || item?.taskId || '')
        if (!id || notifiedApprovalIds.has(id)) continue
        notifiedApprovalIds.add(id)
        try {
          ctx.os.notify({
            title: tr('notifTitle', $lang.get()),
            body: `[${item.workspace || 'shell'}] ${sanitizeDisplayTitle(item.title || id)}`,
            activate: ROUTE,
          })
        } catch {}
      }
      if (notifiedApprovalIds.size > 200) {
        notifiedApprovalIds.clear()
      }
    }

    const fetchPulse = async () => {
      if (disposed) return
      try {
        const sid = getFocusedSessionId()
        const q = sid ? `?sessionId=${encodeURIComponent(sid)}` : ''
        const res = await ctx.rest('/live-pulse' + q)
        if (disposed || !res || res.offline) return
        const prevShowKb = $pulse.get()?.uiPrefs?.showKanbanBadges
        $pulseError.set(null)
        $pulse.set(res)
        if (res.pendingApprovals?.length) {
          notifyPendingApprovals(res.pendingApprovals)
        }
        if (prevShowKb !== res?.uiPrefs?.showKanbanBadges) {
          repaintKanbanBadges()
        }
      } catch (err) {
        if (disposed) return
        const classified = classifyApiError(err, '/live-pulse')
        $pulseError.set(classified)
        // Graceful degradation when backend is older (404 on /live-pulse) but /query works
        if (classified.code === '404') {
          try {
            const fallback = await ctx.rest('/query?range=24h')
            if (disposed || !fallback?.kpis) return
            const fk = fallback.kpis
            $pulse.set({
              ok: true,
              degraded: true,
              usdToCny: fallback.usdToCny || 7.25,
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
        $pulse.set(null)
      }
    }

    const fetchBadges = async (force = false) => {
      if (disposed) return
      const now = Date.now()
      if (!force && (now - lastBadgeFetchAt) < 3500) return
      lastBadgeFetchAt = now
      const [kbRes, sessRes] = await Promise.allSettled([
        ctx.rest('/badges/kanban'),
        ctx.rest('/badges/sessions?limit=200'),
      ])
      if (disposed) return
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

    // ⌘K Command Palette shortcuts
    if (PALETTE_AREA) {
      regs.push(
        {
          id: 'cmd-open-hud',
          area: PALETTE_AREA,
          data: {
            id: 'agent-monitor.open-hud',
            label: 'Agent Monitor: Open Live HUD',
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
            label: 'Agent Monitor: Open Cost Ledger',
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
            label: 'Agent Monitor: Open Settings (Guard & Pricing)',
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
            label: 'Agent Monitor: Toggle Currency (USD / CNY)',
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
            label: 'Agent Monitor: Switch Language (EN / ZH)',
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
            label: 'Agent Monitor: Refresh Raw Hermes Data',
            keywords: ['agent', 'monitor', 'refresh', 'sync', 'kanban'],
            run: async () => {
              try {
                const out = await ctx.rest('/admin/import/hermes', { method: 'POST', body: {} })
                refreshAllNow(true)
                const l = $lang.get()
                host?.notify?.({
                  kind: out?.ok ? 'success' : 'warning',
                  title: 'Agent Monitor',
                  message: out?.ok
                    ? tr('sbRefreshedMsg', l, { calls: formatCount(out.importedApiCalls || 0), ms: out.durationMs || 0 })
                    : tr('sbRefreshDone', l),
                })
              } catch (err) {
                host?.notifyError?.(err, tr('sbSyncFailed', $lang.get()))
              }
            },
          },
        }
      )
    }

    ctx.registerMany(regs)
    repaintKanbanBadges()

    // Re-paint Kanban badges automatically whenever currency or language changes
    const unsubCurrency = typeof $currency.listen === 'function'
      ? $currency.listen(() => repaintKanbanBadges())
      : null
    const unsubLang = typeof $lang.listen === 'function'
      ? $lang.listen(() => repaintKanbanBadges())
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
      $livePushConnected.set(true)
      eventDisposers.push(
        onEvt('plugin.agent-monitor.telemetry.updated', () => schedulePulseRefresh(300, true)),
        onEvt('plugin.agent-monitor.approval.pending', (evt) => {
          const p = evt?.payload || evt || {}
          if (p.taskId) notifyPendingApprovals([p])
          schedulePulseRefresh(60, false)
        }),
        onEvt('plugin.agent-monitor.approval.decided', () => schedulePulseRefresh(60, false)),
        onEvt('plugin.agent-monitor.settings.changed', () => refreshAllNow(true)),
        onEvt('message.complete', () => schedulePulseRefresh(500, true)),
        onEvt('turn.complete', () => schedulePulseRefresh(500, true)),
        onEvt('tool.complete', () => schedulePulseRefresh(700, false))
      )
    }

    // Initial hydration + calm fallback intervals (tracked via ctx.setInterval when available)
    void fetchPulse()
    void fetchBadges(true)
    const setInt = typeof ctx.setInterval === 'function' ? ctx.setInterval.bind(ctx) : setInterval
    const pulsePollHandle = setInt(() => void fetchPulse(), PULSE_FALLBACK_MS)
    const badgePollHandle = setInt(() => void fetchBadges(false), BADGE_FALLBACK_MS)

    if (typeof ctx.onDispose === 'function') {
      ctx.onDispose(() => {
        disposed = true
        if (pulseTimer) clearTimeout(pulseTimer)
        if (badgeTimer) clearTimeout(badgeTimer)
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
        if (typeof kanbanBadgeDisposer === 'function') {
          kanbanBadgeDisposer()
          kanbanBadgeDisposer = null
        }
        $livePushConnected.set(false)
        if (typeof document !== 'undefined') {
          const el = document.getElementById(STYLE_ID)
          if (el) el.remove()
        }
      })
    }
  }
}
