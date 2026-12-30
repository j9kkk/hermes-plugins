import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const UI_SRC_DIR = path.join(ROOT, 'ui-src')

function loadUiModules(includeSurfaces = false) {
  const files = fs
    .readdirSync(UI_SRC_DIR)
    .filter(f => f.endsWith('.js') && (includeSurfaces || f !== '07-surfaces.js'))
    .sort()
  const combined = files
    .map(f => {
      let text = fs.readFileSync(path.join(UI_SRC_DIR, f), 'utf8')
      if (f === '07-surfaces.js') {
        text = text.replace(/export\s+default\s+\{[\s\S]*$/, '')
      }
      return text
    })
    .join('\n\n')
  const noop = () => {}
  const atoms = []
  const sandbox = {
    React: { createElement: (t, p, ...c) => ({ t, p, c }), Fragment: 'Fragment' },
    memo: c => c,
    useCallback: f => f,
    useEffect: noop,
    useLayoutEffect: noop,
    useMemo: f => f(),
    useRef: v => ({ current: v }),
    useState: v => [typeof v === 'function' ? v() : v, noop],
    atom: v => {
      let cur = v
      const a = { get: () => cur, set: n => { cur = n }, listen: () => noop }
      atoms.push(a)
      return a
    },
    useValue: s => s?.get?.(),
    jsx: (t, p) => ({ t, p }),
    jsxs: (t, p) => ({ t, p }),
    host: null,
    sdk: null,
    localStorage: { getItem: () => null, setItem: noop },
    navigator: { language: 'en-US' },
    window: { innerWidth: 1280, innerHeight: 800 },
    URL,
    URLSearchParams,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    RegExp,
    Error,
    JSON,
    Promise,
    setTimeout,
    clearTimeout,
    __exports: null,
  }
  const extraExports = includeSurfaces
    ? ', buildKanbanCardBadges, AgentMonitorStatusChip, $pulse, $kanbanBadges, $currency, $lang'
    : ''
  vm.runInNewContext(
    `${combined}\n__exports = {
      I18N, tr, Funnel3D, HudView, CostLedgerView, SessionsTable, resolvePricingSourcesLabel,
      SessionDetailModal, AgentMonitorPage${extraExports}
    };`,
    sandbox
  )
  return sandbox.__exports
}

function collectNodes(node, out = []) {
  if (node == null || typeof node === 'boolean') return out
  if (Array.isArray(node)) {
    for (const item of node) collectNodes(item, out)
    return out
  }
  if (typeof node === 'object') {
    out.push(node)
    if (node.p && node.p.children !== undefined) collectNodes(node.p.children, out)
    if (node.c !== undefined) collectNodes(node.c, out)
  }
  return out
}

function extractText(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(extractText).join(' ')
  if (typeof node === 'object') {
    const parts = []
    if (node.p && node.p.children !== undefined) parts.push(extractText(node.p.children))
    if (node.c !== undefined) parts.push(extractText(node.c))
    return parts.filter(Boolean).join(' ')
  }
  return ''
}

test('SessionDetailModal supports Filtered/All-Time toggle, 4-bucket + reasoning subset, anomaly badge, and all 80 tools with ERR chip', () => {
  const { SessionDetailModal } = loadUiModules(false)
  const connCalls = Array.from({ length: 80 }, (_, idx) => ({
    id: `c-${idx}`,
    ts: 1700000000000 + idx * 1000,
    connector: idx === 0 ? 'SHELL' : 'FILES',
    action: idx === 0 ? 'terminal' : 'read_file',
    call_count: 1,
    ok: idx === 0 ? 0 : 1,
  }))
  const modalData = {
    sessionId: 'sess-ppt',
    title: '整理年终总结PPT和汇报素材',
    scope: 'filtered',
    windowClipped: true,
    totalTaskRows: 2,
    totalApiCalls: 121,
    totalTokens: 11326500,
    totalInputTokens: 819500,
    totalCacheReadTokens: 10220000,
    totalCacheWriteTokens: 92000,
    totalOutputTokens: 195000,
    totalReasoningTokens: 45000,
    reasoningAnomalyCount: 1,
    totalCostUsd: 7.844286,
    totalCacheSavingsUsd: 29.6,
    tasks: [
      {
        id: 'u-main',
        ts: 1700000001000,
        recordKind: 'main',
        taskTag: '',
        canonicalModel: 'gemini-4-neon',
        title: '整理年终总结PPT和汇报素材',
        detail: 'gemini-4-neon · 90 calls',
        costUsd: 4.561429,
        tokens: 10790000,
        inputTokens: 435700,
        cacheReadTokens: 10220000,
        cacheWriteTokens: 35800,
        outputTokens: 98500,
        reasoningTokens: 25000,
        reasoningAnomaly: false,
      },
      {
        id: 'u-aux',
        ts: 1700000002000,
        recordKind: 'aux',
        taskTag: 'vision',
        canonicalModel: 'gemini-4-neon',
        title: '[aux:vision] [DELEGATION] 整理年终总结PPT和汇报素材',
        detail: 'agy-cli/gemini-4-neon · 31 calls · aux:vision',
        costUsd: 3.282857,
        tokens: 536500,
        inputTokens: 383800,
        cacheReadTokens: 0,
        cacheWriteTokens: 56200,
        outputTokens: 96500,
        reasoningTokens: 20000,
        reasoningAnomaly: true,
      },
    ],
    allTime: {
      totalTaskRows: 6,
      totalApiCalls: 133,
      totalTokens: 12120000,
      totalInputTokens: 915700,
      totalCacheReadTokens: 10900000,
      totalCacheWriteTokens: 92200,
      totalOutputTokens: 212100,
      totalReasoningTokens: 45000,
      reasoningAnomalyCount: 1,
      totalCostUsd: 8.104286,
      totalCacheSavingsUsd: 31.2,
      tasks: [
        {
          id: 'u-all-1',
          ts: 1700000001000,
          recordKind: 'main',
          taskTag: '',
          canonicalModel: 'gemini-4-neon',
          title: '整理年终总结PPT和汇报素材',
          detail: 'gemini-4-neon · 90 calls',
          costUsd: 4.561429,
          tokens: 10790000,
          inputTokens: 435700,
          cacheReadTokens: 10220000,
          cacheWriteTokens: 35800,
          outputTokens: 98500,
          reasoningTokens: 25000,
          reasoningAnomaly: false,
        },
      ],
    },
    connectorCalls: connCalls,
    totalConnectorCalls: 105,
  }

  let currentModal = {
    loading: false,
    sessionId: 'sess-ppt',
    agent: 'hermes:default',
    viewScope: 'filtered',
    opts: { scoped: true },
    data: modalData,
  }
  const setSessionModal = updater => {
    currentModal = typeof updater === 'function' ? updater(currentModal) : updater
  }

  // 1) Filtered view (default)
  const treeFiltered = SessionDetailModal({
    currency: 'USD',
    lang: 'zh',
    fx: 7,
    sessionModal: currentModal,
    setSessionModal,
    openSessionSafe: () => {},
    openSessionModal: () => {},
  })
  const textFiltered = extractText(treeFiltered)
  assert.ok(textFiltered.includes('$7.84'), 'Filtered view must show filtered cost')
  assert.ok(textFiltered.includes('模型用量汇总 (2 组 · 121 次调用)'), 'Model header must show groups and calls')
  assert.ok(
    textFiltered.includes('输入 819.5K / 缓存 10.22M / 缓存写 92.0K / 输出 195.0K (含思考 45.0K)'),
    'Summary bar must group cache+cacheWrite together and attach reasoning directly to output'
  )
  assert.ok(
    textFiltered.includes('输入 383.8K / 缓存 0 / 缓存写 56.2K / 输出 96.5K (含思考 20.0K)'),
    'Per-model row must group cache+cacheWrite together and attach reasoning directly to output'
  )
  assert.ok(textFiltered.includes('思考计数异常'), 'Must show reasoning anomaly badge')
  assert.ok(textFiltered.includes('主循环'), 'Main loop row must show main badge')
  assert.ok(textFiltered.includes('aux:vision'), 'Aux row must show aux:<task> badge')
  assert.ok(!textFiltered.includes('[aux:vision]'), 'Must strip duplicated [aux:vision] prefix before sanitizing row title')
  assert.ok(!textFiltered.includes('[DELEGATION]'), 'Stripping [aux:...] before sanitizeDisplayTitle must also clean [DELEGATION]')
  assert.ok(textFiltered.includes('工具调用记录 (80 / 105)'), 'Tools header must show shown / total count')
  assert.ok(textFiltered.includes('异常'), 'Failed tool call (ok=0) must show ERR badge')

  // English ordering check too
  const treeFilteredEn = SessionDetailModal({
    currency: 'USD',
    lang: 'en',
    fx: 7,
    sessionModal: currentModal,
    setSessionModal,
    openSessionSafe: () => {},
    openSessionModal: () => {},
  })
  assert.ok(
    extractText(treeFilteredEn).includes('in 819.5K / cache 10.22M / write 92.0K / out 195.0K (incl. 45.0K reas)'),
    'English breakdown must place write next to cache and reasoning directly after out'
  )

  // Verify all 80 tool rows are rendered (not capped at 60)
  const nodesFiltered = collectNodes(treeFiltered)
  const toolRows = nodesFiltered.filter(n => typeof n?.p?.children === 'string' && n.p.children.includes('· read_file'))
  assert.equal(toolRows.length, 79, 'All 79 read_file + 1 terminal = 80 connectorCalls must render')

  // 2) Click "会话全周期" tab to switch instantaneously to allTime
  const allTimeBtn = nodesFiltered.find(
    n => n.t === 'button' && n.p?.role === 'tab' && extractText(n).includes('会话全周期')
  )
  assert.ok(allTimeBtn, 'Scope switcher tab for All-Time Session must exist when windowClipped=true')
  allTimeBtn.p.onClick()
  assert.equal(currentModal.viewScope, 'all')

  const treeAll = SessionDetailModal({
    currency: 'USD',
    lang: 'zh',
    fx: 7,
    sessionModal: currentModal,
    setSessionModal,
    openSessionSafe: () => {},
    openSessionModal: () => {},
  })
  const textAll = extractText(treeAll)
  assert.ok(textAll.includes('$8.10'), 'All-Time view must show allTime cost')
  assert.ok(textAll.includes('模型用量汇总 (1/6 组 · 133 次调用)'), 'All-Time view must show truncated shown/total groups & calls')

  // 3) Workflow entry notice
  const treeWf = SessionDetailModal({
    currency: 'USD',
    lang: 'en',
    fx: 7,
    sessionModal: {
      ...currentModal,
      opts: { scoped: false, contextNote: 'workflow' },
      data: { ...modalData, scope: 'all', windowClipped: false },
    },
    setSessionModal,
    openSessionSafe: () => {},
    openSessionModal: () => {},
  })
  assert.ok(
    extractText(treeWf).includes('Opened from Workflow Run'),
    'Workflow entry must display allocated-share scope notice'
  )
})

test('Funnel3D uses 4 disjoint token buckets, handles empty state without 100% output, and bounds gateBarPct <= 100%', () => {
  const { Funnel3D } = loadUiModules(false)
  const noop = () => {}

  // 1) Empty token state must NOT show 100% output
  const emptyTree = Funnel3D({
    pendingApproval: null,
    decidingTaskId: '',
    onDecision: noop,
    recentDone: [],
    funnel: {
      channels: [],
      topWorkspaces: [],
      topModels: [],
      stages: { signals: 0, apiCalls: 0, autoPassed: 0, asked: 0, blocked: 0, delivered: 0 },
      tokens: { total: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0, cacheHitPct: 0, cacheSavingsUsd: 0 },
    },
    funnelMode: 'tokens',
    kpis: { autoRate: 100 },
    filters: {},
    currency: 'USD',
    fx: 7,
    themeMode: 'hermes',
  })
  const emptyText = extractText(emptyTree)
  assert.ok(emptyText.includes('Out 0%'), 'Empty state must show Out 0% (never Out 100%)')
  assert.ok(!emptyText.includes('Out 100%'), 'Empty state must not show phantom Out 100%')
  assert.ok(emptyText.includes('—'), 'Empty state cache readout should show dash')

  // 2) Non-empty with BOTH cacheWrite > 0 and reasoning > 0: all 4 buckets rendered, reasoning is subset of output
  const tokTree = Funnel3D({
    pendingApproval: null,
    decidingTaskId: '',
    onDecision: noop,
    recentDone: [],
    funnel: {
      channels: [],
      topWorkspaces: [],
      topModels: [],
      stages: { signals: 10, apiCalls: 5, autoPassed: 5, asked: 0, blocked: 0, delivered: 5 },
      tokens: {
        total: 1000,
        cacheRead: 500,
        input: 200,
        cacheWrite: 100,
        output: 200,
        reasoning: 150,
        cacheHitPct: 62.5,
        cacheSavingsUsd: 0.01,
      },
    },
    funnelMode: 'tokens',
    kpis: { autoRate: 100 },
    filters: {},
    currency: 'USD',
    fx: 7,
    themeMode: 'hermes',
  })
  const tokText = extractText(tokTree)
  assert.ok(tokText.includes('Cache Write'), 'Cache Write bucket must remain visible even when reasoning > 0')
  assert.ok(tokText.includes('200 (incl. 150 reas) · 20%'), 'Output share must be 200/1000 = 20% (not divided by 1150) with reasoning subset annotation')
  assert.ok(tokText.includes('Cache 50%'), 'Cache share must be 500/1000 = 50%')
  assert.ok(tokText.includes('In 30%'), 'Input+CacheWrite share must be 300/1000 = 30%')
  assert.ok(tokText.includes('Out 20%'), 'Output share must be 200/1000 = 20%')

  // 3) Flow mode: 4-stage execution pipeline renders proportional stacks in [0, 100],
  //    exact session/call/tool/guard readouts, dash for zero-tool guard, and clickable drill-downs
  const clicks = []
  const flowTree = Funnel3D({
    pendingApproval: null,
    decidingTaskId: '',
    onDecision: noop,
    recentDone: [],
    funnel: {
      activeSessions: 2,
      toolsPerCall: 1.6,
      channels: [],
      topWorkspaces: [],
      topModels: [],
      stages: {
        sessions: 2,
        endedSessions: 1,
        runningSessions: 1,
        rootSessions: 1,
        subSessions: 1,
        apiCalls: 10,
        mainCalls: 8,
        auxCalls: 2,
        callsPerSession: 5.0,
        toolCalls: 16,
        topConnectors: [
          { name: 'FILES', calls: 10, pct: 62.5 },
          { name: 'SHELL', calls: 6, pct: 37.5 },
        ],
        guardActions: 20,
        guardAutoRate: 80.0,
        guardPassRate: 90.0,
        autoPassed: 16,
        asked: 3,
        approvalApproved: 2,
        approvalDenied: 1,
        pendingAsk: 0,
        policyBlocked: 1,
        blocked: 2,
        signals: 26,
        delivered: 2,
      },
      tokens: { total: 100, input: 50, cacheRead: 30, cacheWrite: 0, output: 20, reasoning: 0, cacheHitPct: 37.5, cacheSavingsUsd: 0 },
    },
    funnelMode: 'flow',
    kpis: { autoRate: 80.0, activeSessions: 2 },
    filters: {},
    currency: 'USD',
    fx: 7,
    onNavigateSessions: () => clicks.push('sessions'),
    onFocusConnectors: () => clicks.push('connectors'),
    onFocusGuard: (hasAct) => clicks.push(`guard:${hasAct}`),
    themeMode: 'hermes',
  })
  const flowText = extractText(flowTree)
  assert.ok(flowText.includes('PIPELINE · EXECUTION'), 'Flow mode header should show execution pipeline title')
  assert.ok(flowText.includes('① Sessions') && flowText.includes('2 · 1 active'), 'Stage 1 should show sessions + active split')
  assert.ok(flowText.includes('② Model Calls') && flowText.includes('10 · 2 aux'), 'Stage 2 should show model calls + aux split')
  assert.ok(flowText.includes('③ Tool Execs') && flowText.includes('16 · FILES 63%'), 'Stage 3 should show tool executions + top connector')
  assert.ok(flowText.includes('④ Guard Gate') && flowText.includes('80.0% · ask 3 · blk 2'), 'Stage 4 should show guard rate + ask/blk')
  assert.ok(flowText.includes('2 sess → 10 calls · 16 tools'), 'Bottom hint should match sessions -> calls · tools')

  const flowNodes = collectNodes(flowTree)
  const stackNodes = flowNodes.filter(n => n?.p?.className === 'am-fstack-thin')
  assert.equal(stackNodes.length, 4, 'All 4 execution pipeline stages must render proportional stack tracks')
  const barWidths = flowNodes
    .filter(n => n?.p?.className === 'am-fbar-fill' && typeof n.p?.style?.width === 'string')
    .map(n => parseFloat(n.p.style.width))
  assert.ok(barWidths.length >= 4, 'Flow pipeline segments must render')
  for (const w of barWidths) {
    assert.ok(w >= 0 && w <= 100, `Segment width must be within [0, 100], got ${w}%`)
  }
  const clickableRows = flowNodes.filter(n => n?.p?.className === 'am-frow am-fclick' && typeof n.p?.onClick === 'function')
  assert.equal(clickableRows.length, 3, 'Sessions, Tool Execs, and Guard Gate rows must be clickable')
  for (const row of clickableRows) row.p.onClick()
  assert.deepEqual(clicks, ['sessions', 'connectors', 'guard:true'])

  // 4) Zero-tool flow state: Guard Gate displays dash (never phantom 100%)
  const zeroToolTree = Funnel3D({
    pendingApproval: null,
    decidingTaskId: '',
    onDecision: noop,
    recentDone: [],
    funnel: {
      activeSessions: 1,
      toolsPerCall: 0,
      channels: [],
      topWorkspaces: [],
      topModels: [],
      stages: {
        sessions: 1,
        endedSessions: 1,
        runningSessions: 0,
        apiCalls: 3,
        mainCalls: 3,
        auxCalls: 0,
        callsPerSession: 3.0,
        toolCalls: 0,
        topConnectors: [],
        guardActions: 0,
        guardAutoRate: null,
        guardPassRate: null,
        autoPassed: 0,
        asked: 0,
        blocked: 0,
      },
      tokens: { total: 100, input: 80, cacheRead: 0, cacheWrite: 0, output: 20, reasoning: 0, cacheHitPct: 0, cacheSavingsUsd: 0 },
    },
    funnelMode: 'flow',
    kpis: { autoRate: 100 },
    filters: {},
    currency: 'USD',
    fx: 7,
    themeMode: 'hermes',
  })
  const zeroToolText = extractText(zeroToolTree)
  assert.ok(zeroToolText.includes('④ Guard Gate') && zeroToolText.includes('—'), 'Zero-tool guard gate should show dash instead of phantom 100%')
  assert.ok(!zeroToolText.includes('100.0% · blk 0'), 'Zero-tool guard gate must not display 100.0% · blk 0')
})

test('HudView renders session-level aux/clipped/anomaly chips and uses snap.tasksTotal for truncation count', () => {
  const { HudView, Funnel3D } = loadUiModules(false)
  const noop = () => {}
  const tasks = Array.from({ length: 24 }, (_, idx) => ({
    id: `sess:${idx}`,
    sessionId: `s-${idx}`,
    recordKind: 'session',
    status: 'DONE',
    title: `Session Task ${idx}`,
    agent: 'hermes:default',
    workspace: 'demo',
    ts: 1700000000000 + idx * 1000,
    costUsd: 1.5,
    tokens: 50000,
    auxCalls: idx === 0 ? 31 : 0,
    auxTasks: idx === 0 ? ['vision', 'compression'] : [],
    windowClipped: idx === 0,
    allTimeCostUsd: idx === 0 ? 4.2 : 1.5,
    reasoningAnomaly: idx === 0,
  }))
  const navCalls = []
  const tree = HudView({
    setView: v => navCalls.push(`view:${v}`),
    setSettingsTab: t => navCalls.push(`settings:${t}`),
    openCostSessions: () => navCalls.push('openCostSessions'),
    currency: 'USD',
    lang: 'zh',
    themeMode: 'hermes',
    fx: 7,
    filters: { range: '24h', workspace: '', provider: '', model: '', agent: '', q: '' },
    setFilters: noop,
    decidingTaskId: '',
    funnelMode: 'flow',
    setFunnelMode: noop,
    openSessionSafe: noop,
    handleApproval: noop,
    openSessionModal: noop,
    snap: { tasks, tasksTotal: 42, traces: [], sandboxLogs: [], providerMix: [], series: [] },
    k: { totalTasks: 100, totalCostUsd: 10, totalCacheSavingsUsd: 2, autoRate: 100 },
    isHistory: true,
    pendingApproval: null,
    recentDone: [],
    funnelData: null,
    hudInitialLoading: false,
  })
  const funnelNode = collectNodes(tree).find(n => n?.t === Funnel3D)
  assert.ok(funnelNode && typeof funnelNode.p?.onNavigateSessions === 'function', 'HudView must pass onNavigateSessions to Funnel3D')
  funnelNode.p.onNavigateSessions()
  assert.deepEqual(navCalls, ['openCostSessions'], 'Clicking active sessions must invoke openCostSessions')

  // Fallback without openCostSessions must navigate to valid view "cost" (never invalid "costs")
  const fallbackViews = []
  const fallbackTree = HudView({
    setView: v => fallbackViews.push(v),
    setSettingsTab: noop,
    currency: 'USD',
    lang: 'zh',
    themeMode: 'hermes',
    fx: 7,
    filters: { range: '24h', workspace: '', provider: '', model: '', agent: '', q: '' },
    setFilters: noop,
    decidingTaskId: '',
    funnelMode: 'flow',
    setFunnelMode: noop,
    openSessionSafe: noop,
    handleApproval: noop,
    openSessionModal: noop,
    snap: { tasks: [], tasksTotal: 0, traces: [], sandboxLogs: [], providerMix: [], series: [] },
    k: { totalTasks: 0, totalCostUsd: 0, totalCacheSavingsUsd: 0, autoRate: 100 },
    isHistory: true,
    pendingApproval: null,
    recentDone: [],
    funnelData: null,
    hudInitialLoading: false,
  })
  const fallbackFunnel = collectNodes(fallbackTree).find(n => n?.t === Funnel3D)
  fallbackFunnel.p.onNavigateSessions()
  assert.deepEqual(fallbackViews, ['cost'], 'Fallback navigation must target valid "cost" view')
  const text = extractText(tree)
  assert.ok(text.includes('+31 辅助'), 'Session card must display aux calls chip')
  assert.ok(text.includes('窗口截断'), 'Clipped session card must display windowClipped chip')
  assert.ok(text.includes('思考计数异常'), 'Anomalous session card must display reasoningAnomaly chip')
  assert.ok(text.includes('显示前 14 / 共 42'), 'Footer must use snap.tasksTotal (42) instead of snap.tasks.length (24)')
})

test('CostLedgerView & SessionsTable: dynamic pricing source badge, single vs cross-profile subtitle, null pricedCoveragePct, and lowCache <80% rounding guard', () => {
  const { CostLedgerView, SessionsTable, resolvePricingSourcesLabel } = loadUiModules(false)
  const noop = () => {}

  assert.equal(resolvePricingSourcesLabel(['catalog'], 'zh'), '官方目录价')
  assert.equal(resolvePricingSourcesLabel(['actual'], 'zh'), '服务商实付')
  assert.equal(resolvePricingSourcesLabel(['included'], 'en'), 'SUBSCRIPTION')
  assert.equal(resolvePricingSourcesLabel(['local'], 'en'), 'LOCAL FREE')
  assert.equal(resolvePricingSourcesLabel(['hermes_estimate'], 'en'), 'HERMES ESTIMATE')
  assert.equal(resolvePricingSourcesLabel(['unpriced'], 'en'), 'UNPRICED')
  assert.equal(resolvePricingSourcesLabel(['actual', 'catalog'], 'zh'), '混合计价来源')

  // Single-profile mode + mixed pricing sources + null pricedCoveragePct
  const treeSingle = CostLedgerView({
    costTab: 'projects',
    setCostTab: noop,
    currency: 'USD',
    lang: 'zh',
    themeMode: 'hermes',
    fx: 7,
    filters: { range: '24h' },
    setFilters: noop,
    costSummaryState: { status: 'ready' },
    costTabStates: { projects: { status: 'ready' } },
    costSummary: {
      totals: { totalCostUsd: 0, totalCacheSavingsUsd: 0, pricedCoveragePct: null, pricingSources: ['actual', 'catalog'] },
      byModel: [],
      series: [],
    },
    costProjects: { projects: [{ project: 'p1', costUsd: 1, sharePct: 100, cacheSavingsUsd: 0, kanbanCostUsd: 0, kanbanChains: 0, directCostUsd: 1, apiCalls: 1, tokens: 100, sessions: 1, topModel: 'm' }] },
    includeAllProfiles: false,
  })
  const textSingle = extractText(treeSingle)
  assert.ok(textSingle.includes('混合计价来源'), 'Model cost share must reflect mixed pricing sources')
  assert.ok(textSingle.includes('当前 Profile 按项目汇总'), 'Single-profile mode must not say cross-profile')
  assert.ok(!textSingle.includes('100% 已定价'), 'Null pricedCoveragePct must render dash instead of 100%')

  // Cross-profile mode
  const treeCross = CostLedgerView({
    costTab: 'projects',
    setCostTab: noop,
    currency: 'USD',
    lang: 'zh',
    themeMode: 'hermes',
    fx: 7,
    filters: { range: '24h' },
    setFilters: noop,
    costSummaryState: { status: 'ready' },
    costTabStates: { projects: { status: 'ready' } },
    costSummary: { totals: { pricedCoveragePct: 100, pricingSources: ['catalog'] }, byModel: [], series: [] },
    costProjects: { projects: [] },
    includeAllProfiles: true,
  })
  assert.ok(extractText(treeCross).includes('按项目跨 Profile 汇总'), 'Cross-profile mode should show cross-profile subtitle')

  // SessionsTable lowCache badge must clamp 80.0 (from 79.96% rounding) to 79.9%
  const sessTree = SessionsTable({
    currency: 'USD',
    lang: 'en',
    fx: 7,
    state: { status: 'ready' },
    costSessions: {
      total: 1,
      hasMore: false,
      sessions: [
        {
          sessionId: 's-low',
          profile: 'default',
          agent: 'hermes:default',
          workspace: 'demo',
          title: 'Almost 80 cache',
          hints: ['lowCache'],
          cachePct: 80.0,
          treeCostUsd: 1.0,
          directCostUsd: 1.0,
          tokens: 100000,
          apiCalls: 5,
          lastTs: 1700000000000,
        },
      ],
    },
    sessionsOffset: 0,
    setSessionsOffset: noop,
    openSessionSafe: noop,
    openSessionModal: noop,
  })
  const lowChip = collectNodes(sessTree).find(n => n?.p?.className === 'am-chip am-chip-err')
  assert.ok(lowChip, 'lowCache error chip must render')
  assert.equal(extractText(lowChip), '79.9%', 'lowCache chip must not display contradictory 80% on a <80% warning')
  const sessText = extractText(sessTree)
  assert.ok(sessText.includes('79.9% cache'), 'Subtitle in same cell must also use clamped 79.9%')
  assert.ok(!sessText.includes('80% cache'), 'Subtitle must not contradict lowCache chip with 80%')
})

test('Desktop surfaces (07-surfaces.js): buildKanbanCardBadges prefers byBoardTask and statusbar uses 1-decimal cacheHitPct', () => {
  const { buildKanbanCardBadges, AgentMonitorStatusChip, $pulse, $kanbanBadges, $currency, $lang } = loadUiModules(true)
  $currency.set('USD')
  $lang.set('en')
  $pulse.set({
    ok: true,
    usdToCny: 7,
    uiPrefs: { showKanbanBadges: true, showStatusbarChip: true, approvalMode: 'observe' },
    today: { costUsd: 1.25, cacheSavingsUsd: 0.5, tokens: 50000, apiCalls: 12, cacheHitPct: 84.6, activeSessions: 2 },
    pendingApprovals: [],
  })
  $kanbanBadges.set({
    usdToCny: 7,
    tasks: {
      'T-1': { costUsd: 1.0, tokens: 20000, sessions: 1, apiCalls: 3, isChainRoot: false },
    },
    byBoardTask: {
      'boardA:T-1': { costUsd: 1.0, tokens: 20000, sessions: 1, apiCalls: 3, isChainRoot: false },
      'boardB:T-1': { costUsd: 9.5, tokens: 90000, sessions: 2, apiCalls: 10, isChainRoot: false },
    },
  })

  const badgesB = buildKanbanCardBadges({ id: 'T-1', board: 'boardB' })
  assert.ok(badgesB && badgesB.length >= 1)
  assert.ok(badgesB[0].label.includes('$9.5'), `Expected boardB cost $9.5, got ${badgesB[0].label}`)

  // Legacy card without board falls back to tasks["T-1"]
  const badgesLegacy = buildKanbanCardBadges({ id: 'T-1' })
  assert.ok(badgesLegacy && badgesLegacy[0].label.includes('$1.0'))

  // Statusbar chip tooltip uses 1-decimal cacheHitPct (84.6%)
  const chipEl = AgentMonitorStatusChip({ ctx: { rest: () => Promise.resolve({}) }, onRefreshAll: () => {} })
  const chipBtn = collectNodes(chipEl).find(n => n.t === 'button' && typeof n.p?.title === 'string' && n.p.title.includes('cache'))
  assert.ok(chipBtn, 'Statusbar chip button must render')
  assert.ok(chipBtn.p.title.includes('84.6% cache'), `Expected 1-decimal 84.6% cache, got ${chipBtn.p.title}`)
})

test('AgentMonitorPage: scoped openSessionModal, approval-free recentDone, and view-matched topbar KPI (kpiApproved vs kpiPriced)', async () => {
  const files = fs.readdirSync(UI_SRC_DIR).filter(f => f.endsWith('.js') && f !== '07-surfaces.js').sort()
  const combined = files.map(f => fs.readFileSync(path.join(UI_SRC_DIR, f), 'utf8')).join('\n\n')

  let hookIdx = 0
  const states = []
  const refs = []
  const memos = []
  const effects = []
  const pendingEffects = []
  let renderTree = null
  let needsRender = false

  function depsChanged(prev, next) {
    if (!prev || !next || prev.length !== next.length) return true
    for (let i = 0; i < prev.length; i++) {
      if (!Object.is(prev[i], next[i])) return true
    }
    return false
  }
  function createAtom(initial) {
    let val = initial
    const listeners = new Set()
    return {
      get: () => val,
      set: next => {
        val = next
        for (const fn of listeners) fn(val)
        needsRender = true
      },
      listen: fn => {
        listeners.add(fn)
        return () => listeners.delete(fn)
      },
    }
  }

  const sandbox = {
    React: { createElement: (t, p, ...c) => ({ t, p: { ...(p || {}), children: c }, c }), Fragment: 'Fragment' },
    memo: c => c,
    useState: init => {
      const i = hookIdx++
      if (!(i in states)) states[i] = typeof init === 'function' ? init() : init
      const setState = next => {
        const val = typeof next === 'function' ? next(states[i]) : next
        if (!Object.is(val, states[i])) {
          states[i] = val
          needsRender = true
        }
      }
      return [states[i], setState]
    },
    useRef: init => {
      const i = hookIdx++
      if (!(i in refs)) refs[i] = { current: init }
      return refs[i]
    },
    useMemo: (fn, deps) => {
      const i = hookIdx++
      if (!(i in memos) || depsChanged(memos[i].deps, deps)) {
        memos[i] = { val: fn(), deps }
      }
      return memos[i].val
    },
    useCallback: (fn, deps) => {
      const i = hookIdx++
      if (!(i in memos) || depsChanged(memos[i].deps, deps)) {
        memos[i] = { val: fn, deps }
      }
      return memos[i].val
    },
    useEffect: (fn, deps) => {
      const i = hookIdx++
      if (!(i in effects) || depsChanged(effects[i].deps, deps)) {
        effects[i] = { fn, deps, cleanup: effects[i]?.cleanup }
        pendingEffects.push(i)
      }
    },
    useLayoutEffect: () => {},
    atom: createAtom,
    useValue: a => a.get(),
    jsx: (t, p) => ({ t, p }),
    jsxs: (t, p) => ({ t, p }),
    host: null,
    localStorage: { getItem: () => null, setItem: () => {} },
    navigator: { language: 'zh-CN' },
    document: {
      hidden: false,
      head: { appendChild: () => {} },
      documentElement: { classList: { contains: () => false }, getAttribute: () => null },
      getElementById: () => null,
      createElement: () => ({ id: '', textContent: '', remove: () => {} }),
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    window: { innerWidth: 1280, innerHeight: 800, addEventListener: () => {}, removeEventListener: () => {} },
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    URL, URLSearchParams, Date, Math, Number, String, Array, Object, Set, Map, RegExp, Error, JSON, Promise, setTimeout, clearTimeout,
    __exports: null,
  }
  vm.runInNewContext(`${combined}\n__exports = { AgentMonitorPage, $lang };`, sandbox)
  const { AgentMonitorPage, $lang } = sandbox.__exports
  $lang.set('zh')

  const restCalls = []
  const ctx = {
    rest: async url => {
      restCalls.push(url)
      if (url.startsWith('/query')) {
        return {
          ok: true,
          tasksTotal: 3,
          tasks: [
            { id: 'ask-done', recordKind: 'approval', status: 'DONE', title: 'Approval item', sessionId: 's-ask', agent: 'hermes:default', ts: 1700000003000, costUsd: 0, tokens: 0 },
            { id: 'sess-1', recordKind: 'session', status: 'DONE', title: 'Real session 1', sessionId: 's-1', agent: 'hermes:default', ts: 1700000002000, costUsd: 2.5, tokens: 10000 },
          ],
          kpis: { totalTasks: 10, totalTokens: 10000, totalCostUsd: 2.5, approvedPct: 91.5, autoRate: 100 },
          series: [],
          traces: [],
          sandboxLogs: [],
          providerMix: [],
        }
      }
      if (url.startsWith('/costs/summary')) {
        return {
          ok: true,
          totals: { apiCalls: 10, totalTokens: 10000, totalCostUsd: 2.5, pricedCoveragePct: 87.5, pricingSources: ['catalog'] },
          byModel: [],
          series: [],
        }
      }
      if (url.startsWith('/sessions/')) {
        return { ok: true, sessionId: 's-1', scope: 'filtered', windowClipped: false, tasks: [], connectorCalls: [], totalConnectorCalls: 0 }
      }
      return { ok: true, projects: [], profiles: [], sessions: [], chains: [], workflows: [], total: 0, config: { include_all_profiles: false } }
    },
  }

  async function renderAndFlush() {
    for (let pass = 0; pass < 8; pass++) {
      hookIdx = 0
      needsRender = false
      renderTree = AgentMonitorPage({ ctx })
      const runIds = pendingEffects.splice(0, pendingEffects.length)
      for (const id of runIds) {
        if (typeof effects[id].cleanup === 'function') effects[id].cleanup()
        effects[id].cleanup = effects[id].fn()
      }
      await new Promise(r => setTimeout(r, 0))
      if (!needsRender && pendingEffects.length === 0) break
    }
  }

  await renderAndFlush()

  // 1) HUD view: topbar shows 审批通过率 (not 自动放行), and recentDone excludes approval record
  const hudText = extractText(renderTree)
  assert.ok(hudText.includes('审批通过率'), 'HUD topbar must label kpiApproved as 审批通过率')
  assert.ok(hudText.includes('91.5%'), 'HUD topbar must display approvedPct')

  const hudComp = collectNodes(renderTree).find(n => typeof n?.t === 'function' && n.t.name === 'HudView')
  assert.ok(hudComp, 'HudView element must be rendered')
  assert.equal(hudComp.p.recentDone.length, 1, 'recentDone must exclude approval cards')
  assert.equal(hudComp.p.recentDone[0].sessionId, 's-1')

  // 2) openSessionModal passes active range filter when scoped (default), and omits filter params when scoped=false
  //    Must use `sessionProfile=` (never Hermes gateway-reserved `profile=`).
  await hudComp.p.openSessionModal('s-1', 'hermes:default')
  const scopedCall = restCalls.find(u => u.startsWith('/sessions/s-1'))
  assert.ok(
    scopedCall &&
    scopedCall.includes('sessionProfile=default') &&
    scopedCall.includes('range=') &&
    !/(?:^|[?&])profile=/.test(scopedCall),
    `Expected scoped session URL with sessionProfile (no gateway profile=), got ${scopedCall}`
  )

  restCalls.length = 0
  await hudComp.p.openSessionModal('s-1', 'hermes:default', { scoped: false, contextNote: 'workflow' })
  const unscopedCall = restCalls.find(u => u.startsWith('/sessions/s-1'))
  assert.equal(unscopedCall, '/sessions/s-1?sessionProfile=default', `Expected unscoped workflow session URL, got ${unscopedCall}`)

  // 3) Switch to Cost Ledger view: topbar 4th KPI must show 已定价率 (87.5%) instead of stale HUD approvedPct (91.5%)
  const costTabBtn = collectNodes(renderTree).find(
    n => n.t === 'button' && n.p?.role === 'tab' && extractText(n).includes('成本账本')
  )
  assert.ok(costTabBtn, 'Cost Ledger top tab must exist')
  costTabBtn.p.onClick()
  await renderAndFlush()

  const costTopText = extractText(renderTree)
  assert.ok(costTopText.includes('已定价率'), 'Cost view topbar must show 已定价率')
  assert.ok(costTopText.includes('87.5%'), 'Cost view topbar must show costSummary.totals.pricedCoveragePct')
  assert.ok(!costTopText.includes('审批通过率'), 'Cost view topbar must not show stale HUD 审批通过率')
})
