import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const UI_SRC_DIR = path.join(ROOT, 'ui-src')

function loadUiModules() {
  const files = fs.readdirSync(UI_SRC_DIR).filter(f => f.endsWith('.js') && f !== '07-surfaces.js').sort()
  const combined = files.map(f => fs.readFileSync(path.join(UI_SRC_DIR, f), 'utf8')).join('\n\n')
  const noop = () => {}
  const sandbox = {
    React: { createElement: (type, props, ...children) => ({ type, props: { ...(props || {}), children } }), Fragment: 'Fragment' },
    memo: c => c,
    useCallback: f => f,
    useEffect: noop,
    useLayoutEffect: noop,
    useMemo: f => f(),
    useRef: v => ({ current: v }),
    useState: v => [typeof v === 'function' ? v() : v, noop],
    atom: v => ({ get: () => v, set: n => { v = n }, listen: () => noop }),
    useValue: s => s?.get?.(),
    jsx: (type, props) => ({ type, props: props || {} }),
    jsxs: (type, props) => ({ type, props: props || {} }),
    host: null,
    localStorage: { getItem: () => null, setItem: noop },
    navigator: { language: 'en-US' },
    window: { innerWidth: 1280, innerHeight: 800 },
    URL, URLSearchParams, Date, Math, Number, String, Array, Object, Set, Map, RegExp, Error, JSON, Promise, setTimeout, clearTimeout,
    __exports: null,
  }
  vm.runInNewContext(
    `${combined}\n__exports = {
      tr, formatDurationMs, extractProfileParam, computeWorkflowFocusKey,
      buildBreakdownSegments, getDefaultCollapsedTaskIds, buildWorkflowTreeDisplayRows,
      classifyApiError, RUN_ATTR_STATUS_META,
      StackedShareBar, EvidenceBadge, CrossProfileBanner, OptimizationHintsCard, WasteStrip,
      WorkflowTable, WorkflowDetail, WorkflowSwimlaneView, buildWorkflowSwimlaneLayout, buildSwimlaneEdgePath, normalizeSwimlaneRole,
      ProjectsTable, ProfilesTable, SessionsTable, CostLedgerView
    };`,
    sandbox
  )
  return sandbox.__exports
}

function collectText(node, out = []) {
  if (node == null || typeof node === 'boolean') return out
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node))
    return out
  }
  if (Array.isArray(node)) {
    for (const item of node) collectText(item, out)
    return out
  }
  if (typeof node === 'object') {
    if (typeof node.type === 'function') {
      return collectText(node.type(node.props || {}), out)
    }
    if (node.props && node.props.children !== undefined) {
      collectText(node.props.children, out)
    }
  }
  return out
}

function findNodes(node, pred, out = []) {
  if (node == null || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const item of node) findNodes(item, pred, out)
    return out
  }
  if (typeof node.type === 'function') {
    return findNodes(node.type(node.props || {}), pred, out)
  }
  if (pred(node)) out.push(node)
  if (node.props && node.props.children !== undefined) {
    findNodes(node.props.children, pred, out)
  }
  return out
}

test('formatDurationMs, extractProfileParam, computeWorkflowFocusKey, and classifyApiError handle edge cases', () => {
  const U = loadUiModules()

  assert.equal(U.formatDurationMs(0), '—')
  assert.equal(U.formatDurationMs(-50), '—')
  assert.equal(U.formatDurationMs(NaN), '—')
  assert.equal(U.formatDurationMs(450), '450ms')
  assert.equal(U.formatDurationMs(12340), '12.3s')
  assert.equal(U.formatDurationMs(125000), '2m 5s')
  assert.equal(U.formatDurationMs(7200000), '2h')
  assert.equal(U.formatDurationMs(90000000), '1d 1h')

  assert.equal(U.extractProfileParam('hermes:worker'), 'worker')
  assert.equal(U.extractProfileParam('HERMES:default'), 'default')
  assert.equal(U.extractProfileParam('coder'), 'coder')
  assert.equal(U.extractProfileParam(''), '')
  assert.equal(U.extractProfileParam(null), '')

  assert.equal(
    U.computeWorkflowFocusKey({ sourceKey: 'profile:coder:board:demo', board: 'demo', taskId: 't1' }),
    'profile:coder:board:demo::demo::t1'
  )
  assert.equal(U.computeWorkflowFocusKey({ board: 'demo' }), '')
  assert.equal(U.computeWorkflowFocusKey(null), '')

  assert.equal(U.classifyApiError({ status: 403, message: 'Forbidden' }, '/workflows/detail').code, '403')
  assert.equal(U.classifyApiError({ status: 404, message: 'Not Found' }, '/workflows/detail').code, '404')
})

test('buildBreakdownSegments conserves exact 100.0% across all 5 segments including extreme rounding cases', () => {
  const U = loadUiModules()
  const expectedKeys = ['initialNormalUsd', 'reworkNormalUsd', 'failureUsd', 'blockedUsd', 'otherUsd']

  const split3 = U.buildBreakdownSegments(
    { initialNormalUsd: 1, reworkNormalUsd: 1, failureUsd: 1, blockedUsd: 0, otherUsd: 0 },
    'en'
  )
  assert.deepEqual(Array.from(split3.segments, s => s.key), expectedKeys)
  assert.equal(split3.totalUsd, 3)
  assert.equal(Math.round(split3.segments.reduce((acc, s) => acc + s.pct, 0) * 10) / 10, 100.0)

  // Regression case: 4 near-equal segments + tiny positive tail must sum to exactly 100.0%
  // with exact Hamilton largest-remainder allocation vector (catches reversed remainder sort)
  const edge5 = U.buildBreakdownSegments(
    { initialNormalUsd: 2.496, reworkNormalUsd: 2.496, failureUsd: 2.496, blockedUsd: 2.511, otherUsd: 0.001 },
    'en'
  )
  assert.equal(edge5.segments.length, 5)
  assert.deepEqual(Array.from(edge5.segments, s => s.pct), [25, 25, 24.9, 25.1, 0])
  assert.equal(Math.round(edge5.segments.reduce((acc, s) => acc + s.pct, 0) * 10) / 10, 100.0)
  assert.ok(edge5.segments.every(s => s.pct >= 0))

  // All 5 non-zero equal segments -> 20% each
  const all5 = U.buildBreakdownSegments(
    { initialNormalUsd: 2, reworkNormalUsd: 2, failureUsd: 2, blockedUsd: 2, otherUsd: 2 },
    'zh'
  )
  assert.deepEqual(Array.from(all5.segments, s => s.pct), [20, 20, 20, 20, 20])

  const zero = U.buildBreakdownSegments({}, 'zh')
  assert.equal(zero.totalUsd, 0)
  assert.ok(zero.segments.every(s => s.pct === 0))
})

test('workflow tree auto-collapse (>25 tasks) and descendant hiding preserve shared refs', () => {
  const U = loadUiModules()

  const smallTasks = [
    { taskId: 'root', depth: 0, sharedRef: false },
    { taskId: 'c1', depth: 1, sharedRef: false },
    { taskId: 'g1', depth: 2, sharedRef: false },
    { taskId: 'c2', depth: 1, sharedRef: true },
  ]
  assert.equal(U.getDefaultCollapsedTaskIds(smallTasks, 25).size, 0)

  const rowsExpanded = U.buildWorkflowTreeDisplayRows(smallTasks, new Set())
  assert.equal(rowsExpanded.length, 4)
  assert.equal(rowsExpanded[0].hasChildren, true)
  assert.equal(rowsExpanded[1].hasChildren, true)
  assert.equal(rowsExpanded[3].hasChildren, false)

  const rowsCollapsed = U.buildWorkflowTreeDisplayRows(smallTasks, new Set(['c1']))
  assert.deepEqual(Array.from(rowsCollapsed, r => r.taskId), ['root', 'c1', 'c2'])
  assert.equal(rowsCollapsed[1].isCollapsed, true)

  // Large tree (>25 nodes) auto-collapses depth>=1 parents
  const largeTasks = [{ taskId: 'root', depth: 0, sharedRef: false }]
  for (let i = 0; i < 15; i++) {
    largeTasks.push({ taskId: `p${i}`, depth: 1, sharedRef: false })
    largeTasks.push({ taskId: `ch${i}`, depth: 2, sharedRef: false })
  }
  const autoCollapsed = U.getDefaultCollapsedTaskIds(largeTasks, 25)
  assert.equal(autoCollapsed.size, 15)
  assert.ok(!autoCollapsed.has('root'))
  const displayLarge = U.buildWorkflowTreeDisplayRows(largeTasks, autoCollapsed)
  assert.equal(displayLarge.length, 16) // root + 15 collapsed parents
})

test('OptimizationHintsCard and WasteStrip render deduplicated cost and trigger drill-downs', () => {
  const U = loadUiModules()
  const diagnostics = {
    totalCostUsd: 15,
    dedupHintCostUsd: 10,
    dedupHintSharePct: 66.7,
    crossProfileIncomplete: true,
    categories: {
      rework: { costUsd: 8, sharePct: 53.3, affectedTasks: 1, totalRejections: 2, evidence: 'partial', worstTarget: { sourceKey: 'sk1', board: 'demo', taskId: 't1', title: 'Task 1' } },
      anomaly: { costUsd: 4, sharePct: 26.7, failureRuns: 1, blockedRuns: 0, evidence: 'full', worstTarget: null },
      longSession: { costUsd: 6, sharePct: 40.0, affectedSessions: 1, avgInputPerCall: 2500, evidence: 'full', worstTarget: { sessionId: 's_long', profile: 'coder', title: 'Long' } },
      lowCache: { costUsd: 5, sharePct: 33.3, affectedSessions: 1, byChannel: [{ channel: 'cli', costUsd: 5 }], evidence: 'full', worstTarget: { sessionId: 's_lc', profile: 'coder', title: 'LowC' } },
    },
  }

  let toggled = false
  const card = U.OptimizationHintsCard({
    diagnostics,
    diagnosticsState: { status: 'ready' },
    currency: 'USD',
    fx: 7,
    lang: 'en',
    wasteExpanded: false,
    onToggleExpand: () => { toggled = true },
  })
  const cardText = collectText(card).join(' ')
  assert.ok(cardText.includes('$10.00'), 'Must display deduplicated $10.00, never sum $23')
  assert.ok(cardText.includes('66.7%'))
  assert.ok(!cardText.includes('$23'))
  card.props.onClick()
  assert.equal(toggled, true)

  const jumpedWf = []
  const jumpedHint = []
  const openedModals = []
  const strip = U.WasteStrip({
    diagnostics: { ...diagnostics, cronExcluded: { sessions: 2, costUsd: 12 } },
    diagnosticsState: { status: 'ready' },
    currency: 'USD',
    fx: 7,
    lang: 'zh',
    excludeCron: true,
    setExcludeCron: () => {},
    onRetry: () => {},
    jumpToWorkflow: target => jumpedWf.push(target),
    jumpToSessionHint: h => jumpedHint.push(h),
    openSessionModal: (sid, prof) => openedModals.push([sid, prof]),
  })
  const stripTxt = collectText(strip).join(' ')
  assert.ok(
    stripTxt.includes(U.tr('cronExcludedTip', 'zh', { n: 2, cost: '$12.00' })),
    'Must display exact backend deduplicated cronExcluded summary (2 sess, $12.00)'
  )
  const segs = findNodes(strip, n => String(n.props?.className || '').split(/\s+/).includes('am-waste-seg'))
  assert.equal(segs.length, 4)
  segs[0].props.onClick()
  assert.deepEqual(Array.from(jumpedWf, x => ({ ...x })), [{ sourceKey: 'sk1', board: 'demo', taskId: 't1' }])
  segs[2].props.onClick()
  assert.deepEqual(Array.from(jumpedHint), ['longSession'])
  const detailBtns = findNodes(segs[2], n => n.type === 'button')
  assert.equal(detailBtns.length, 1)
  detailBtns[0].props.onClick({ stopPropagation: () => {} })
  assert.deepEqual(Array.from(openedModals, pair => Array.from(pair)), [['s_long', 'coder']])
})

test('WorkflowDetail renders all 8 backend attribution statuses, enforces isolation & XSS safety, and purges 403/404', () => {
  const U = loadUiModules()
  const allStatuses = ['direct', 'shared', 'inherited', 'weak_workspace', 'local_free', 'unpriced', 'profile_excluded', 'unresolved']

  const runs = allStatuses.map((st, idx) => ({
    runId: idx + 1,
    profile: st === 'profile_excluded' ? 'reviewer' : 'coder_profile',
    resolvedProfile: st === 'profile_excluded' ? '' : 'coder_resolved',
    // Adversarial payload on profile_excluded: even if sessionId/canOpenSession were populated, UI !isExcl gate must block buttons
    sessionId: st === 'profile_excluded' ? 's_excluded_secret' : `s_${idx}`,
    canOpenSession: st !== 'unresolved',
    stepKey: 'impl',
    status: 'completed',
    outcome: st === 'direct' ? 'approved' : 'completed',
    startedAt: 1700000000000 + idx * 1000,
    durationMs: 1200,
    resultAxis: 'normal',
    workStage: 'initial',
    isRejection: false,
    attributionStatus: st,
    reasonExcerpt: st === 'profile_excluded' ? 'LEAKED_SECRET' : '<script>alert(1)</script>',
    costUsd: 1.5,
    tokens: 500,
    apiCalls: 2,
    cacheHitPct: 85,
    inFilterWindow: true,
  }))

  const detail = {
    workflowKey: 'sk1::t1',
    sourceKey: 'sk1',
    board: 'demo',
    workspace: 'demo',
    rootTaskId: 't1',
    requestedTaskId: 't1',
    title: 'Main Workflow',
    status: 'completed',
    inFilterWindow: true,
    totalCostUsd: 12,
    windowCostUsd: 12,
    cacheSavingsUsd: 1,
    tokens: 4000,
    apiCalls: 16,
    breakdown: { initialNormalUsd: 12, reworkNormalUsd: 0, failureUsd: 0, blockedUsd: 0, otherUsd: 0 },
    diagnostics: { postRejectionUsd: 0, failureDuringReworkUsd: 0 },
    rejectionCount: 0,
    taskCount: 2,
    runCount: runs.length,
    wallDurationMs: 10000,
    activeDurationMs: 8000,
    evidence: 'partial',
    coverage: { totalRuns: runs.length, attributedRuns: 6, excludedProfileRuns: 1, unresolvedRuns: 1 },
    crossProfileIncomplete: true,
    excludedProfiles: ['reviewer'],
    originSession: { sessionId: 's_origin', profile: 'coder', canOpenSession: true },
    tasks: [
      { taskId: 't1', depth: 0, sharedRef: false, title: 'Main Workflow', costUsd: 12, evidence: 'partial', rejectionCount: 0, failureRunCount: 0, runs },
      { taskId: 't1', depth: 1, sharedRef: true, title: 'Main Workflow', costUsd: 12, evidence: 'partial', rejectionCount: 0, failureRunCount: 0, runs: [] },
    ],
  }

  for (const lang of ['en', 'zh']) {
    const openedChats = []
    const openedModals = []
    const el = U.WorkflowDetail({
      currency: 'USD',
      lang,
      fx: 7,
      filters: { range: '7d' },
      costFocus: { sourceKey: 'sk1', board: 'demo', taskId: 't1', selectedTaskId: 't1' },
      setCostFocus: () => {},
      detailState: { status: 'ready', data: detail, error: null },
      onBack: () => {},
      onRetry: () => {},
      openSessionSafe: (sid, prof) => openedChats.push([sid, prof]),
      openSessionModal: (sid, prof) => openedModals.push([sid, prof]),
      openSurfacesSettings: () => {},
      defaultViewMode: 'tree',
    })
    const txt = collectText(el).join(' | ')
    for (const st of allStatuses) {
      const expectedLabel = U.tr(U.RUN_ATTR_STATUS_META[st].labelKey, lang)
      assert.ok(txt.includes(expectedLabel), `Missing ${lang} badge for attributionStatus=${st} (${expectedLabel})`)
    }
    assert.ok(!txt.includes('LEAKED_SECRET'), 'profile_excluded run must never render reasonExcerpt')
    assert.ok(txt.includes(U.tr('wfSharedRefBadge', lang)), 'Shared ref badge must render in tree mode')
    assert.ok(txt.includes('<script>alert(1)</script>'), 'reasonExcerpt renders as safe React text')
    const dangerousNodes = findNodes(el, n => Boolean(n.props && n.props.dangerouslySetInnerHTML))
    assert.equal(dangerousNodes.length, 0, 'Must never use dangerouslySetInnerHTML')

    // Also verify default swimlane view enforces identical isolation & XSS redaction in its inspection drawer
    const elSl = U.WorkflowDetail({
      currency: 'USD',
      lang,
      fx: 7,
      filters: { range: '7d' },
      costFocus: { sourceKey: 'sk1', board: 'demo', taskId: 't1', selectedTaskId: 't1' },
      setCostFocus: () => {},
      detailState: { status: 'ready', data: detail, error: null },
      onBack: () => {},
      onRetry: () => {},
      openSessionSafe: () => {},
      openSessionModal: () => {},
      openSurfacesSettings: () => {},
    })
    const txtSl = collectText(elSl).join(' | ')
    assert.ok(!txtSl.includes('LEAKED_SECRET'), 'Swimlane drawer must never leak excluded reasonExcerpt')
    assert.ok(txtSl.includes('<script>alert(1)</script>'), 'Swimlane drawer renders reasonExcerpt safely')
    assert.equal(findNodes(elSl, n => Boolean(n.props && n.props.dangerouslySetInnerHTML)).length, 0)

    // Verify per-run button gating: profile_excluded & unresolved cards must have ZERO open/detail buttons,
    // while direct card renders both Chat & Detail buttons and passes exact (sessionId, resolvedProfile).
    const runCards = findNodes(el, n => String(n.props?.className || '').split(/\s+/).includes('am-run-card'))
    assert.equal(runCards.length, allStatuses.length)
    const excludedCard = runCards[allStatuses.indexOf('profile_excluded')]
    const excludedBtns = findNodes(excludedCard, n => n.type === 'button')
    assert.equal(excludedBtns.length, 0, 'profile_excluded run card must render zero Chat/Detail buttons')
    const directCard = runCards[allStatuses.indexOf('direct')]
    const directBtns = findNodes(directCard, n => n.type === 'button')
    assert.equal(directBtns.length, 2, 'direct run card must render Chat and Detail buttons')
    directBtns[0].props.onClick()
    directBtns[1].props.onClick()
    assert.deepEqual(Array.from(openedChats, x => Array.from(x)), [['s_0', 'coder_resolved']])
    assert.deepEqual(Array.from(openedModals, x => Array.from(x)), [['s_0', 'coder_resolved']])
  }

  // 403/404 access error must purge stale detail from both backBar and body
  for (const code of ['403', '404']) {
    const blockedEl = U.WorkflowDetail({
      currency: 'USD',
      lang: 'en',
      fx: 7,
      filters: { range: '7d' },
      costFocus: { sourceKey: 'sk1', board: 'demo', taskId: 't1', selectedTaskId: 't1' },
      setCostFocus: () => {},
      detailState: { status: 'error', data: detail, error: { code, endpoint: '/workflows/detail', raw: code } },
      onBack: () => {},
      onRetry: () => {},
      openSessionSafe: () => {},
      openSessionModal: () => {},
      openSurfacesSettings: () => {},
    })
    const blockedTxt = collectText(blockedEl).join(' ')
    assert.ok(blockedTxt.includes(U.tr('wfDetailNotFound', 'en')))
    assert.ok(!blockedTxt.includes('Main Workflow'), `${code} error must not leak stale workflow title`)
    assert.ok(!blockedTxt.includes('Origin Chat'), `${code} error must not leak origin session button`)
  }
})

test('CostLedgerView Hero Card 3 respects both gen directions & qs mismatch, keeps Banner, and recovers empty Sessions page', () => {
  const U = loadUiModules()
  const noop = () => {}

  const makeProps = ({ diagGen, wfGen, wfQs, diagQs, onSetOffset = noop }) => ({
    costTab: 'sessions',
    setCostTab: noop,
    currency: 'USD',
    lang: 'en',
    themeMode: 'hermes',
    fx: 7,
    filters: { range: '7d', workspace: '', provider: '', model: '', agent: '', q: '' },
    setFilters: noop,
    costSummaryState: { status: 'ready', data: { totals: { totalCostUsd: 50 }, byModel: [], series: [] }, error: null },
    costKanbanState: { status: 'ready', data: { matchedChains: 99, totalChainCostUsd: 999 }, error: null },
    costDiagnosticsState: {
      status: 'ready',
      qs: diagQs,
      gen: diagGen,
      data: {
        totalCostUsd: 50,
        dedupHintCostUsd: 10,
        dedupHintSharePct: 20,
        crossProfileIncomplete: true,
        excludedProfiles: ['reviewer'],
        evidenceSummary: { totalChains: 2, totalCostUsd: 38, totalTasks: 6, totalRejections: 3 },
        categories: {},
      },
      error: null,
    },
    workflowsState: {
      status: 'ready',
      qs: wfQs,
      gen: wfGen,
      data: {
        total: 1,
        summary: { totalCostUsd: 12, totalTasks: 2, totalRejections: 1 },
        workflows: [],
      },
      error: null,
    },
    workflowDetailState: { status: 'ready', data: { crossProfileIncomplete: true }, error: null },
    costTabStates: {
      projects: { status: 'ready', data: { projects: [] }, error: null },
      profiles: { status: 'ready', data: { profiles: [] }, error: null },
      sessions: { status: 'ready', data: { total: 3, hasMore: false, sessions: [] }, error: null },
    },
    sessionsOffset: 50,
    setSessionsOffset: onSetOffset,
    costFocus: { sourceKey: 'sk1', board: 'demo', taskId: 't1', selectedTaskId: 't1' },
    setCostFocus: noop,
    loadCostBase: noop,
    loadCostTab: noop,
    loadWorkflowDetail: noop,
    openSessionSafe: noop,
    openSessionModal: noop,
    openSurfacesSettings: noop,
    costSummary: { totals: { totalCostUsd: 50 }, byModel: [], series: [] },
    costKanban: { matchedChains: 99, totalChainCostUsd: 999 },
    costDiagnostics: {
      totalCostUsd: 50,
      dedupHintCostUsd: 10,
      dedupHintSharePct: 20,
      crossProfileIncomplete: true,
      excludedProfiles: ['reviewer'],
      evidenceSummary: { totalChains: 2, totalCostUsd: 38, totalTasks: 6, totalRejections: 3 },
      categories: {},
    },
    workflowsData: {
      total: 1,
      summary: { totalCostUsd: 12, totalTasks: 2, totalRejections: 1 },
      workflows: [],
    },
    costProjects: { projects: [] },
    costProfiles: { profiles: [] },
    costSessions: { total: 3, hasMore: false, sessions: [] },
    currentQs: 'range=7d',
  })

  // Case A: diagGen (5) > wfGen (2) -> Hero Card 3 picks $38.00
  let nextOffset = 50
  const viewDiagNewer = U.CostLedgerView(makeProps({
    diagGen: 5, wfGen: 2, wfQs: 'range=7d', diagQs: 'range=7d',
    onSetOffset: fn => { nextOffset = typeof fn === 'function' ? fn(nextOffset) : fn },
  }))
  const txtA = collectText(viewDiagNewer).join(' ')
  assert.ok(txtA.includes('$38.00') && !txtA.includes('$12.00'), 'Must pick fresher diagnostics gen=5 ($38.00)')
  assert.ok(!txtA.includes('$999'), 'Hero Card 3 must never fall back to legacy costKanban')
  assert.ok(txtA.includes('reviewer'), 'CrossProfileBanner must stay visible on Sessions tab even when costFocus is retained')

  // Verify Prev recovery button is enabled and clicking it decrements offset from 50 to 0
  const prevBtns = findNodes(viewDiagNewer, n => n.type === 'button' && collectText(n).join('') === U.tr('prevPageBtn', 'en'))
  assert.equal(prevBtns.length, 1)
  assert.equal(Boolean(prevBtns[0].props.disabled), false, 'Prev recovery button must be enabled when offset > 0')
  prevBtns[0].props.onClick()
  assert.equal(nextOffset, 0, 'Clicking Prev must reset offset from 50 to 0')

  // Case B: wfGen (8) > diagGen (5) with matching qs -> Hero Card 3 picks $12.00
  const viewWfNewer = U.CostLedgerView(makeProps({ diagGen: 5, wfGen: 8, wfQs: 'range=7d', diagQs: 'range=7d' }))
  const txtB = collectText(viewWfNewer).join(' ')
  assert.ok(txtB.includes('$12.00') && !txtB.includes('$38.00'), 'Must pick fresher workflows gen=8 ($12.00)')

  // Case C: wfGen (99) > diagGen (5) but stale wfQs ('range=24h') -> must ignore stale workflows and use fresh diag ($38.00)
  const viewStaleWf = U.CostLedgerView(makeProps({ diagGen: 5, wfGen: 99, wfQs: 'range=24h', diagQs: 'range=7d' }))
  const txtC = collectText(viewStaleWf).join(' ')
  assert.ok(txtC.includes('$38.00') && !txtC.includes('$12.00'), 'Must ignore stale workflows qs even with higher gen')

  // Case D: diagGen (99) > wfGen (5) but stale diagQs ('range=24h') -> must ignore stale diagnostics and use fresh workflows ($12.00)
  const viewStaleDiag = U.CostLedgerView(makeProps({ diagGen: 99, wfGen: 5, wfQs: 'range=7d', diagQs: 'range=24h' }))
  const txtD = collectText(viewStaleDiag).join(' ')
  assert.ok(txtD.includes('$12.00') && !txtD.includes('$38.00'), 'Must ignore stale diagnostics qs even with higher gen')
})

test('T3: stratified CrossProfileBanner suppresses isolation warning in cross-profile mode and ignores stale tab qs', () => {
  const U = loadUiModules()
  const noop = () => {}

  // 1. Direct CrossProfileBanner mode='external' renders neutral info banner without settings button or isolation text
  const extBannerZh = U.CrossProfileBanner({
    mode: 'external',
    externalLabels: ['external:default', 'joker'],
    lang: 'zh',
    onOpenSettings: noop,
  })
  const extTxtZh = collectText(extBannerZh).join(' ')
  assert.ok(extBannerZh.props.className.includes('am-info-banner'), 'External banner must use neutral info style')
  assert.ok(!extBannerZh.props.className.includes('am-warn-banner'), 'External banner must not use warning style')
  assert.ok(extTxtZh.includes('external:default') && extTxtZh.includes('joker'))
  assert.ok(!extTxtZh.includes('单 Profile 隔离模式'), 'Must never show single-profile isolation text')
  assert.equal(findNodes(extBannerZh, n => n.type === 'button').length, 0, 'External banner must not render settings button')

  // 2. CostLedgerView with includeAllProfiles=true + externalIncomplete=true renders neutral info banner only
  const viewExt = U.CostLedgerView({
    costTab: 'workflows',
    setCostTab: noop,
    currency: 'CNY',
    lang: 'zh',
    themeMode: 'hermes',
    fx: 7,
    filters: { range: 'all', workspace: '', provider: '', model: '', agent: '', q: '' },
    setFilters: noop,
    costSummaryState: { status: 'ready', data: { totals: { totalCostUsd: 10 }, byModel: [], series: [] }, error: null },
    costDiagnosticsState: {
      status: 'ready',
      qs: 'range=all',
      gen: 2,
      data: {
        includeAllProfiles: true,
        totalCostUsd: 10,
        dedupHintCostUsd: 0,
        dedupHintSharePct: 0,
        crossProfileIncomplete: false,
        excludedProfiles: [],
        externalIncomplete: true,
        externalExcludedLabels: ['external:default', 'joker'],
        evidenceSummary: { totalChains: 2, totalCostUsd: 8, totalTasks: 4, totalRejections: 0 },
        categories: {},
      },
      error: null,
    },
    workflowsState: {
      status: 'ready',
      qs: 'range=all',
      gen: 1,
      fetching: false,
      data: {
        includeAllProfiles: true,
        total: 0,
        crossProfileIncomplete: false,
        excludedProfiles: [],
        externalIncomplete: true,
        externalExcludedLabels: ['external:default', 'joker'],
        workflows: [],
      },
      error: null,
    },
    workflowDetailState: { status: 'idle', data: null, error: null },
    costTabStates: {
      projects: { status: 'idle', data: null, error: null, fetching: false },
      profiles: { status: 'idle', data: null, error: null, fetching: false },
      sessions: { status: 'idle', data: null, error: null, fetching: false },
    },
    sessionsOffset: 0,
    setSessionsOffset: noop,
    workflowsOffset: 0,
    setWorkflowsOffset: noop,
    costFocus: null,
    setCostFocus: noop,
    loadCostBase: noop,
    loadCostTab: noop,
    loadWorkflowDetail: noop,
    openSessionSafe: noop,
    openSessionModal: noop,
    openSurfacesSettings: noop,
    costSummary: { totals: { totalCostUsd: 10 }, byModel: [], series: [] },
    costDiagnostics: {
      includeAllProfiles: true,
      totalCostUsd: 10,
      dedupHintCostUsd: 0,
      dedupHintSharePct: 0,
      crossProfileIncomplete: false,
      excludedProfiles: [],
      externalIncomplete: true,
      externalExcludedLabels: ['external:default', 'joker'],
      evidenceSummary: { totalChains: 2, totalCostUsd: 8, totalTasks: 4, totalRejections: 0 },
      categories: {},
    },
    workflowsData: {
      includeAllProfiles: true,
      total: 0,
      crossProfileIncomplete: false,
      excludedProfiles: [],
      externalIncomplete: true,
      externalExcludedLabels: ['external:default', 'joker'],
      workflows: [],
    },
    currentQs: 'range=all',
  })
  const txtExt = collectText(viewExt).join(' ')
  assert.ok(txtExt.includes('external:default') && txtExt.includes('joker'))
  assert.ok(!txtExt.includes('单 Profile 隔离模式'), 'Cross-profile mode must not show isolation warning')
  assert.ok(!txtExt.includes(U.tr('openSurfacesBtn', 'zh')), 'Cross-profile mode must not render open settings button')

  // 3. Stale workflowsData from 30d while on Sessions tab in 24h must NOT leak isolation banner!
  const viewStale24h = U.CostLedgerView({
    costTab: 'sessions',
    setCostTab: noop,
    currency: 'CNY',
    lang: 'zh',
    themeMode: 'hermes',
    fx: 7,
    filters: { range: '24h', workspace: '', provider: '', model: '', agent: '', q: '' },
    setFilters: noop,
    costSummaryState: { status: 'ready', data: { totals: { totalCostUsd: 1 }, byModel: [], series: [] }, error: null },
    costDiagnosticsState: {
      status: 'ready',
      qs: 'range=24h',
      gen: 5,
      data: {
        includeAllProfiles: false,
        totalCostUsd: 1,
        crossProfileIncomplete: false,
        excludedProfiles: [],
        externalIncomplete: false,
        externalExcludedLabels: [],
        evidenceSummary: { totalChains: 0, totalCostUsd: 0, totalTasks: 0, totalRejections: 0 },
        categories: {},
      },
      error: null,
    },
    workflowsState: {
      status: 'ready',
      qs: 'range=30d', // STALE qs!
      gen: 1,
      fetching: false,
      data: {
        crossProfileIncomplete: true,
        excludedProfiles: ['reviewer'],
        workflows: [],
      },
      error: null,
    },
    workflowDetailState: { status: 'idle', data: null, error: null },
    costTabStates: {
      projects: { status: 'idle', data: null, error: null, fetching: false },
      profiles: { status: 'idle', data: null, error: null, fetching: false },
      sessions: { status: 'ready', data: { total: 0, hasMore: false, sessions: [] }, error: null, fetching: false },
    },
    sessionsOffset: 0,
    setSessionsOffset: noop,
    costFocus: null,
    setCostFocus: noop,
    loadCostBase: noop,
    loadCostTab: noop,
    loadWorkflowDetail: noop,
    openSessionSafe: noop,
    openSessionModal: noop,
    openSurfacesSettings: noop,
    costSummary: { totals: { totalCostUsd: 1 }, byModel: [], series: [] },
    costDiagnostics: {
      includeAllProfiles: false,
      totalCostUsd: 1,
      crossProfileIncomplete: false,
      excludedProfiles: [],
      externalIncomplete: false,
      externalExcludedLabels: [],
      evidenceSummary: { totalChains: 0, totalCostUsd: 0, totalTasks: 0, totalRejections: 0 },
      categories: {},
    },
    workflowsData: { crossProfileIncomplete: true, excludedProfiles: ['reviewer'], workflows: [] },
    costSessions: { total: 0, hasMore: false, sessions: [] },
    currentQs: 'range=24h',
  })
  const txtStale24h = collectText(viewStale24h).join(' ')
  assert.ok(!txtStale24h.includes('单 Profile 隔离模式'), 'Stale 30d workflowsData must not leak banner into 24h view')
  assert.ok(!txtStale24h.includes('reviewer'))

  // 4. WorkflowDetail with includeAllProfiles=true + excludedProfileRuns=2 + crossProfileIncomplete=false -> neutral banner only
  const detExt = U.WorkflowDetail({
    currency: 'CNY',
    lang: 'zh',
    fx: 7,
    filters: { range: 'all' },
    costFocus: { sourceKey: 'sk1', board: 'nebulashell', taskId: 't1', selectedTaskId: 't1' },
    setCostFocus: noop,
    detailState: {
      status: 'ready',
      error: null,
      data: {
        includeAllProfiles: true,
        workflowKey: 'sk1::t1',
        sourceKey: 'sk1',
        board: 'nebulashell',
        workspace: 'nebulashell',
        rootTaskId: 't1',
        title: 'Migrated Flow',
        status: 'done',
        inFilterWindow: true,
        totalCostUsd: 2,
        windowCostUsd: 2,
        cacheSavingsUsd: 0,
        tokens: 1000,
        apiCalls: 2,
        breakdown: { initialNormalUsd: 2, reworkNormalUsd: 0, failureUsd: 0, blockedUsd: 0, otherUsd: 0 },
        diagnostics: { postRejectionUsd: 0, failureDuringReworkUsd: 0 },
        evidence: 'partial',
        coverage: { totalRuns: 3, attributedRuns: 1, excludedProfileRuns: 2, isolationExcludedRuns: 0, externalExcludedRuns: 2, unresolvedRuns: 0 },
        crossProfileIncomplete: false,
        excludedProfiles: [],
        externalIncomplete: true,
        externalExcludedLabels: ['external:default', 'joker'],
        tasks: [{ taskId: 't1', parentTaskId: null, depth: 0, sharedRef: false, title: 'Migrated Flow', status: 'done', costUsd: 2, evidence: 'partial', runs: [] }],
      },
    },
    onBack: noop,
    onRetry: noop,
    openSessionSafe: noop,
    openSessionModal: noop,
    openSurfacesSettings: noop,
  })
  const detExtTxt = collectText(detExt).join(' ')
  assert.ok(detExtTxt.includes('external:default') && detExtTxt.includes('joker'))
  assert.ok(!detExtTxt.includes('单 Profile 隔离模式'), 'WorkflowDetail external exclusion must not show isolation warning')
  assert.ok(!detExtTxt.includes(U.tr('openSurfacesBtn', 'zh')), 'WorkflowDetail external exclusion must not show settings button')
})

test('T3: WorkflowTable & SessionsTable keep displayedOffset while fetching, disable buttons, scroll-to-top, and recover empty pages', () => {
  const U = loadUiModules()
  const noop = () => {}
  const sampleRows = Array.from({ length: 20 }, (_, i) => ({
    workflowKey: `sk::t${i}`,
    sourceKey: 'sk',
    board: 'demo',
    workspace: 'demo',
    rootTaskId: `t${i}`,
    title: `WF ${i}`,
    status: 'done',
    totalCostUsd: 1,
    tokens: 100,
    rejectionCount: 0,
    failureRunCount: 0,
    blockedRunCount: 0,
    taskCount: 1,
    runCount: 1,
    roles: ['coder'],
    evidence: 'full',
    breakdown: { initialNormalUsd: 1, reworkNormalUsd: 0, failureUsd: 0, blockedUsd: 0, otherUsd: 0 },
  }))

  // While fetching page 2 (workflowsOffset=20), displayed data is still page 1 (filters.offset=0)
  const wfEl = U.WorkflowTable({
    currency: 'CNY',
    lang: 'zh',
    fx: 7,
    workflowsState: { status: 'ready', fetching: true, data: null, error: null },
    workflowsData: { filters: { offset: 0, limit: 20 }, total: 133, hasMore: true, workflows: sampleRows },
    workflowSort: 'rework',
    setWorkflowSort: noop,
    workflowsOffset: 20,
    setWorkflowsOffset: noop,
    onRetry: noop,
    onSelectWorkflow: noop,
  })
  const wfTxt = collectText(wfEl).join(' ')
  assert.ok(wfTxt.includes('1–20') && !wfTxt.includes('21–40'), 'Page range must stay anchored to displayed filters.offset while fetching')
  assert.ok(wfTxt.includes(U.tr('pageLoadingTag', 'zh')), 'Must render fetching chip during page turn')
  const prevBtn = findNodes(wfEl, n => n.type === 'button' && collectText(n).join('') === U.tr('prevPageBtn', 'zh'))[0]
  const nextBtn = findNodes(wfEl, n => n.type === 'button' && collectText(n).join('') === U.tr('nextPageBtn', 'zh'))[0]
  assert.equal(Boolean(prevBtn.props.disabled), true, 'Prev button must be disabled while fetching')
  assert.equal(Boolean(nextBtn.props.disabled), true, 'Next button must be disabled while fetching')
  const fetchingWraps = findNodes(wfEl, n => n.props && n.props.className === 'am-table-fetching')
  assert.equal(fetchingWraps.length, 1, 'Table container must carry am-table-fetching class while fetching')

  // Empty page recovery (offset > total): Prev stays enabled and decrements offset by WORKFLOWS_PAGE_SIZE (30)
  let nextWfOffset = 60
  const wfEmptyEl = U.WorkflowTable({
    currency: 'CNY',
    lang: 'zh',
    fx: 7,
    workflowsState: { status: 'ready', fetching: false, data: null, error: null },
    workflowsData: { filters: { offset: 60, limit: 30 }, total: 15, hasMore: false, workflows: [] },
    workflowSort: 'rework',
    setWorkflowSort: noop,
    workflowsOffset: 60,
    setWorkflowsOffset: fn => { nextWfOffset = typeof fn === 'function' ? fn(nextWfOffset) : fn },
    onRetry: noop,
    onSelectWorkflow: noop,
  })
  const emptyPrev = findNodes(wfEmptyEl, n => n.type === 'button' && collectText(n).join('') === U.tr('prevPageBtn', 'zh'))[0]
  assert.equal(Boolean(emptyPrev.props.disabled), false, 'Prev recovery button must stay enabled on empty page when offset > 0')
  emptyPrev.props.onClick()
  assert.equal(nextWfOffset, 30)

  // SessionsTable parity while fetching
  const sessEl = U.SessionsTable({
    currency: 'CNY',
    lang: 'zh',
    fx: 7,
    state: { status: 'ready', fetching: true, error: null },
    costSessions: {
      filters: { offset: 0, limit: 50 },
      total: 120,
      hasMore: true,
      sessions: [{ sessionId: 's1', profile: 'default', title: 'S1', costUsd: 1, treeCostUsd: 1, apiCalls: 2, tokens: 100 }],
    },
    sessionsOffset: 50,
    setSessionsOffset: noop,
    onRetry: noop,
    openSessionSafe: noop,
    openSessionModal: noop,
    jumpToWorkflow: noop,
  })
  const sessTxt = collectText(sessEl).join(' ')
  assert.ok(sessTxt.includes('1–1') && !sessTxt.includes('51–'), 'SessionsTable must anchor range to displayed filters.offset while fetching')
  assert.ok(sessTxt.includes(U.tr('pageLoadingTag', 'zh')))
  const sessPrev = findNodes(sessEl, n => n.type === 'button' && collectText(n).join('') === U.tr('prevPageBtn', 'zh'))[0]
  const sessNext = findNodes(sessEl, n => n.type === 'button' && collectText(n).join('') === U.tr('nextPageBtn', 'zh'))[0]
  assert.equal(Boolean(sessPrev.props.disabled), true)
  assert.equal(Boolean(sessNext.props.disabled), true)

  // Verify scroll-to-top effect resets scrollTop=0 on tableWrapRef
  const files = fs.readdirSync(UI_SRC_DIR).filter(f => f.endsWith('.js') && f !== '07-surfaces.js').sort()
  const combined = files.map(f => fs.readFileSync(path.join(UI_SRC_DIR, f), 'utf8')).join('\n\n')
  const effects = []
  const fakeWrap = { scrollTop: 420 }
  const scrollSandbox = {
    React: { createElement: (type, props, ...children) => ({ type, props: { ...(props || {}), children } }), Fragment: 'Fragment' },
    memo: c => c,
    useCallback: f => f,
    useEffect: fn => effects.push(fn),
    useLayoutEffect: noop,
    useMemo: f => f(),
    useRef: () => ({ current: fakeWrap }),
    useState: v => [typeof v === 'function' ? v() : v, noop],
    atom: v => ({ get: () => v, set: noop, listen: () => noop }),
    useValue: s => s?.get?.(),
    jsx: (type, props) => ({ type, props: props || {} }),
    jsxs: (type, props) => ({ type, props: props || {} }),
    host: null,
    localStorage: { getItem: () => null, setItem: noop },
    navigator: { language: 'en-US' },
    window: { innerWidth: 1280, innerHeight: 800 },
    URL, URLSearchParams, Date, Math, Number, String, Array, Object, Set, Map, RegExp, Error, JSON, Promise, setTimeout, clearTimeout,
    __exports: null,
  }
  vm.runInNewContext(`${combined}\n__exports = { WorkflowTable };`, scrollSandbox)
  scrollSandbox.__exports.WorkflowTable({
    currency: 'USD', lang: 'en', fx: 7,
    workflowsState: { status: 'ready', fetching: false },
    workflowsData: { filters: { offset: 20, limit: 20 }, total: 60, hasMore: true, workflows: sampleRows },
    workflowSort: 'rework', setWorkflowSort: noop, workflowsOffset: 20, setWorkflowsOffset: noop, onRetry: noop, onSelectWorkflow: noop,
  })
  for (const fn of effects) fn()
  assert.equal(fakeWrap.scrollTop, 0, 'Pagination effect must reset table scrollTop to 0')
})

test('T3: runtime AgentMonitorPage workflow cache hit (0 requests), prefetch dedup, liveEventTick steady-state guard, and epoch invalidation', async () => {
  const files = fs.readdirSync(UI_SRC_DIR).filter(f => f.endsWith('.js') && f !== '07-surfaces.js').sort()
  const combined = files.map(f => fs.readFileSync(path.join(UI_SRC_DIR, f), 'utf8')).join('\n\n')

  // Minimal deterministic React-like stateful hook runner for AgentMonitorPage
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
    React: { createElement: (type, props, ...children) => ({ type, props: { ...(props || {}), children } }), Fragment: 'Fragment' },
    memo: c => c,
    useState: init => {
      const idx = hookIdx++
      if (!(idx in states)) {
        states[idx] = typeof init === 'function' ? init() : init
      }
      const setState = next => {
        const prev = states[idx]
        const resolved = typeof next === 'function' ? next(prev) : next
        if (!Object.is(prev, resolved)) {
          states[idx] = resolved
          needsRender = true
        }
      }
      return [states[idx], setState]
    },
    useRef: init => {
      const idx = hookIdx++
      if (!(idx in refs)) refs[idx] = { current: init }
      return refs[idx]
    },
    useMemo: (fn, deps) => {
      const idx = hookIdx++
      if (!(idx in memos) || depsChanged(memos[idx].deps, deps)) {
        memos[idx] = { deps, value: fn() }
      }
      return memos[idx].value
    },
    useCallback: (fn, deps) => {
      const idx = hookIdx++
      if (!(idx in memos) || depsChanged(memos[idx].deps, deps)) {
        memos[idx] = { deps, value: fn }
      }
      return memos[idx].value
    },
    useEffect: (fn, deps) => {
      const idx = hookIdx++
      const prev = effects[idx]
      if (!prev || depsChanged(prev.deps, deps)) {
        pendingEffects.push({ idx, fn, deps })
      }
    },
    useLayoutEffect: () => {},
    atom: createAtom,
    useValue: a => a?.get?.(),
    jsx: (type, props) => ({ type, props: props || {} }),
    jsxs: (type, props) => ({ type, props: props || {} }),
    host: null,
    localStorage: { getItem: () => null, setItem: () => {} },
    navigator: { language: 'en-US' },
    window: { innerWidth: 1280, innerHeight: 800, addEventListener: () => {}, removeEventListener: () => {} },
    document: {
      hidden: false,
      addEventListener: () => {},
      removeEventListener: () => {},
      getElementById: () => null,
      createElement: () => ({ id: '', textContent: '' }),
      head: { appendChild: () => {} },
    },
    URL, URLSearchParams, Date, Math, Number, String, Array, Object, Set, Map, RegExp, Error, JSON, Promise,
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    __exports: null,
  }

  vm.runInNewContext(
    `${combined}\n__exports = { AgentMonitorPage, $liveEventTick, $requestedView, WORKFLOWS_PAGE_SIZE };`,
    sandbox
  )
  const { AgentMonitorPage, $liveEventTick, $requestedView, WORKFLOWS_PAGE_SIZE } = sandbox.__exports
  assert.equal(WORKFLOWS_PAGE_SIZE, 30)

  // Deferred controller for /workflows requests so we can test in-flight prefetch deduplication & stale epoch discarding
  const restCalls = []
  const deferreds = []
  const makePagePayload = (offset, tag = 'v1') => ({
    filters: { offset, limit: WORKFLOWS_PAGE_SIZE, range: '7d' },
    usdToCny: 7,
    includeAllProfiles: true,
    sort: 'rework',
    total: 90,
    hasMore: offset + WORKFLOWS_PAGE_SIZE < 90,
    crossProfileIncomplete: false,
    excludedProfiles: [],
    externalIncomplete: false,
    externalExcludedLabels: [],
    summary: { totalCostUsd: 10, totalTasks: 3, totalRejections: 1 },
    evidenceSummary: { totalChains: 90, fullChains: 90, partialChains: 0, noneChains: 0 },
    workflows: [{ workflowKey: `sk::${tag}_off_${offset}`, sourceKey: 'sk', board: 'demo', workspace: 'demo', rootTaskId: `${tag}_${offset}`, title: `${tag} page ${offset}`, status: 'done', totalCostUsd: 1, tokens: 100, rejectionCount: 0, failureRunCount: 0, blockedRunCount: 0, taskCount: 1, runCount: 1, roles: ['coder'], evidence: 'full', breakdown: { initialNormalUsd: 1, reworkNormalUsd: 0, failureUsd: 0, blockedUsd: 0, otherUsd: 0 } }],
  })

  const ctx = {
    rest: endpoint => {
      restCalls.push(endpoint)
      if (endpoint.startsWith('/workflows?')) {
        let resolveFn, rejectFn
        const promise = new Promise((res, rej) => { resolveFn = res; rejectFn = rej })
        deferreds.push({ endpoint, resolve: resolveFn, reject: rejectFn })
        return promise
      }
      if (endpoint.startsWith('/costs/summary')) {
        return Promise.resolve({ totals: { totalCostUsd: 10, apiCalls: 5, totalTokens: 1000, sessions: 1, dailyBurnUsd: 1, totalCacheSavingsUsd: 0, cacheReadTokens: 0 }, byModel: [], series: [], usdToCny: 7 })
      }
      if (endpoint.startsWith('/costs/diagnostics')) {
        return Promise.resolve({ includeAllProfiles: true, totalCostUsd: 10, dedupHintCostUsd: 0, dedupHintSharePct: 0, crossProfileIncomplete: false, excludedProfiles: [], externalIncomplete: false, externalExcludedLabels: [], evidenceSummary: { totalChains: 90, fullChains: 90, partialChains: 0, noneChains: 0, totalCostUsd: 10, totalTasks: 3, totalRejections: 1 }, categories: {} })
      }
      if (endpoint.startsWith('/facets')) {
        return Promise.resolve({ workspaces: [], providers: [], models: [], agents: [], usdToCny: 7 })
      }
      if (endpoint.startsWith('/query')) {
        return Promise.resolve({ kpis: {}, tasks: [], pendingApprovals: [], funnel: null })
      }
      return Promise.resolve({})
    },
  }

  function renderAndFlushEffects() {
    let guard = 0
    do {
      needsRender = false
      hookIdx = 0
      pendingEffects.length = 0
      renderTree = AgentMonitorPage({ ctx })
      const batch = pendingEffects.splice(0, pendingEffects.length)
      for (const eff of batch) {
        if (effects[eff.idx]?.cleanup) effects[eff.idx].cleanup()
        const cleanup = eff.fn()
        effects[eff.idx] = { deps: eff.deps, cleanup: typeof cleanup === 'function' ? cleanup : null }
      }
      guard++
    } while (needsRender && guard < 12)
  }

  async function settle() {
    for (let i = 0; i < 6; i++) {
      await Promise.resolve()
      if (needsRender) renderAndFlushEffects()
    }
  }

  function findCostViewProps(node) {
    if (!node || typeof node !== 'object') return null
    if (Array.isArray(node)) {
      for (const c of node) {
        const hit = findCostViewProps(c)
        if (hit) return hit
      }
      return null
    }
    if (node.type && node.type.name === 'CostLedgerView') return node.props
    if (node.props && node.props.children) return findCostViewProps(node.props.children)
    return null
  }

  // 1. Mount directly into Cost Ledger view -> ZERO /costs/kanban requests!
  $requestedView.set('cost')
  renderAndFlushEffects()
  await settle()
  assert.ok(!restCalls.some(u => u.includes('/costs/kanban')), 'Cost Ledger must NEVER request deprecated /costs/kanban')

  // Verify initial Page 1 (/workflows?...offset=0) is in flight
  const p1Req = deferreds.find(d => d.endpoint.includes('offset=0'))
  assert.ok(p1Req, 'Initial Cost Ledger load must request workflows page 1 (offset=0)')
  assert.equal(findCostViewProps(renderTree).workflowsState.fetching, true)

  // Resolve Page 1 -> should display Page 1 AND immediately start silent prefetch of Page 2 (offset=30)
  p1Req.resolve(makePagePayload(0, 'v1'))
  await settle()
  const cvAfterP1 = findCostViewProps(renderTree)
  assert.equal(cvAfterP1.workflowsState.fetching, false)
  assert.equal(cvAfterP1.workflowsData.workflows[0].rootTaskId, 'v1_0')
  const genAfterP1 = cvAfterP1.workflowsState.gen
  const p2PrefetchReqs = deferreds.filter(d => d.endpoint.includes('offset=30'))
  assert.equal(p2PrefetchReqs.length, 1, 'Resolving page 1 with hasMore=true must silently prefetch page 2 (offset=30)')
  assert.equal(findCostViewProps(renderTree).workflowsState.gen, genAfterP1, 'Background prefetch must NOT touch workflowsState.gen')

  // 2. User clicks Next while Page 2 prefetch is STILL in-flight -> MUST deduplicate (still exactly 1 offset=30 request!)
  cvAfterP1.setWorkflowsOffset(30)
  renderAndFlushEffects()
  await settle()
  assert.equal(
    restCalls.filter(u => u.includes('/workflows?') && u.includes('offset=30')).length,
    1,
    'Clicking Next while page 2 prefetch is in flight must reuse the in-flight Promise (no duplicate request)'
  )
  assert.equal(findCostViewProps(renderTree).workflowsState.fetching, true)

  // Resolve the single in-flight Page 2 Promise -> renders Page 2 and silently prefetches Page 3 (offset=60)
  p2PrefetchReqs[0].resolve(makePagePayload(30, 'v1'))
  await settle()
  assert.equal(findCostViewProps(renderTree).workflowsData.workflows[0].rootTaskId, 'v1_30')
  const p3PrefetchReq = deferreds.find(d => d.endpoint.includes('offset=60'))
  assert.ok(p3PrefetchReq, 'Resolving page 2 with hasMore=true must prefetch page 3 (offset=60)')

  // 3. Simulate a live event firing ($liveEventTick: 0 -> 1) -> invalidates cache & forces fresh Page 2 fetch!
  const callsBeforeEvent = restCalls.length
  $liveEventTick.set(1)
  renderAndFlushEffects()
  await settle()
  const v2P2Req = deferreds.slice().reverse().find(d => d.endpoint.includes('offset=30'))
  assert.ok(v2P2Req && restCalls.length > callsBeforeEvent, 'Incrementing liveEventTick must invalidate cache and refetch current page')

  // Stale old-epoch Page 3 prefetch resolves AFTER epoch bump -> MUST be discarded (must NOT pollute v2 cache or overwrite state!)
  p3PrefetchReq.resolve(makePagePayload(60, 'stale_v1'))
  await settle()
  assert.notEqual(findCostViewProps(renderTree).workflowsData.workflows[0].rootTaskId, 'stale_v1_60')

  // Resolve v2 Page 2 -> triggers v2 Page 3 prefetch
  v2P2Req.resolve(makePagePayload(30, 'v2'))
  await settle()
  assert.equal(findCostViewProps(renderTree).workflowsData.workflows[0].rootTaskId, 'v2_30')
  const v2P3Req = deferreds.slice().reverse().find(d => d.endpoint.includes('offset=60'))
  assert.ok(v2P3Req, 'Old-epoch stale Page 3 must not pollute new-epoch cache; v2 Page 3 must be prefetched fresh')
  v2P3Req.resolve(makePagePayload(60, 'v2'))
  await settle()

  // 4. P0 REGRESSION GUARD: With liveEventTick === 1 STEADY, navigating to cached Page 3 and back to cached Page 2
  // MUST issue ZERO new /workflows, /costs/summary, or /costs/diagnostics requests!
  const callsBeforeCachedPaging = restCalls.length
  findCostViewProps(renderTree).setWorkflowsOffset(60)
  renderAndFlushEffects()
  await settle()
  assert.equal(findCostViewProps(renderTree).workflowsData.workflows[0].rootTaskId, 'v2_60')
  assert.equal(restCalls.length, callsBeforeCachedPaging, 'Navigating to prefetched page 3 with steady liveEventTick=1 must issue 0 requests')

  findCostViewProps(renderTree).setWorkflowsOffset(30)
  renderAndFlushEffects()
  await settle()
  assert.equal(findCostViewProps(renderTree).workflowsData.workflows[0].rootTaskId, 'v2_30')
  assert.equal(restCalls.length, callsBeforeCachedPaging, 'Navigating back to cached page 2 with steady liveEventTick=1 must issue 0 requests')

  // 5. Changing workflowSort invalidates cache and fetches fresh data
  const callsBeforeSort = restCalls.length
  findCostViewProps(renderTree).setWorkflowSort('cost')
  findCostViewProps(renderTree).setWorkflowsOffset(0)
  renderAndFlushEffects()
  await settle()
  assert.ok(
    restCalls.slice(callsBeforeSort).some(u => u.includes('/workflows?') && u.includes('sort=cost')),
    'Changing workflowSort must invalidate cache and fetch new sorted page'
  )
})

test('T4: buildWorkflowSwimlaneLayout handles 1-task, multi-role rework+stacking+gaps+parallel, and 91-task 152-edge DAG without collisions', () => {
  const U = loadUiModules()
  const baseTs = 1700000000000

  // 1. Simple 1-task, 1-role workflow -> 1 lane only, 0 gaps, 0 handoffs
  const simpleLayout = U.buildWorkflowSwimlaneLayout({
    rootTaskId: 't1',
    edges: [],
    tasks: [{
      taskId: 't1', title: 'Simple Task', status: 'done', sharedRef: false, costUsd: 1.2,
      runs: [{ runId: 1, profile: 'coder', status: 'completed', outcome: 'completed', startedAt: baseTs, endedAt: baseTs + 60000, durationMs: 60000, resultAxis: 'normal', workStage: 'initial', isRejection: false, attributionStatus: 'direct', costUsd: 1.2, tokens: 1000, apiCalls: 3, inFilterWindow: true }],
    }],
  })
  assert.deepEqual(Array.from(simpleLayout.lanes, l => l.id), ['coder'])
  assert.equal(simpleLayout.nodes.length, 1)
  assert.equal(simpleLayout.gaps.length, 0)
  assert.equal(simpleLayout.handoffEdges.length, 0)
  assert.equal(simpleLayout.zeroRunTasks.length, 0)

  // 2. Medium multi-role workflow: pm -> (parallel ops & coder) -> 2 consecutive reviewer crashes (auto-stack!) -> >2h idle gap -> reviewer rejection -> coder rework
  const medDetail = {
    workflowKey: 'sk::t_root',
    rootTaskId: 't_root',
    edges: [
      { type: 'decomposition', from: 't_root', to: 't_ops' },
      { type: 'decomposition', from: 't_root', to: 't_impl' },
      { type: 'dependency', from: 't_ops', to: 't_impl' },
      { type: 'dependency', from: 't_impl', to: 't_zero' },
    ],
    tasks: [
      {
        taskId: 't_root', title: 'Spec', status: 'done', sharedRef: false, costUsd: 1.0,
        runs: [{ runId: 1, profile: 'pm', status: 'completed', outcome: 'completed', startedAt: baseTs, endedAt: baseTs + 120000, durationMs: 120000, resultAxis: 'normal', workStage: 'initial', isRejection: false, attributionStatus: 'direct', costUsd: 1.0, tokens: 500, apiCalls: 2, inFilterWindow: true }],
      },
      {
        taskId: 't_ops', title: 'Env Prep', status: 'done', sharedRef: false, costUsd: 0.5,
        runs: [{ runId: 2, profile: 'ops', status: 'completed', outcome: 'completed', startedAt: baseTs + 180000, endedAt: baseTs + 480000, durationMs: 300000, resultAxis: 'normal', workStage: 'initial', isRejection: false, attributionStatus: 'direct', costUsd: 0.5, tokens: 400, apiCalls: 1, inFilterWindow: true }],
      },
      {
        taskId: 't_impl', title: 'Core Impl', status: 'done', sharedRef: false, costUsd: 9.0,
        runs: [
          // Starts 2m after t_ops while t_ops is still running -> packs onto same row in parallel lane!
          { runId: 3, profile: 'coder', status: 'review', outcome: 'review_requested', startedAt: baseTs + 300000, endedAt: baseTs + 600000, durationMs: 300000, resultAxis: 'normal', workStage: 'initial', isRejection: false, attributionStatus: 'direct', costUsd: 3.0, tokens: 1000, apiCalls: 4, inFilterWindow: true },
          // Two consecutive reviewer crashes -> auto-stack into 1 node!
          { runId: 4, profile: 'reviewer', status: 'crashed', outcome: 'crashed', startedAt: baseTs + 620000, endedAt: baseTs + 640000, durationMs: 20000, resultAxis: 'failure', workStage: 'initial', isRejection: false, attributionStatus: 'direct', costUsd: 0.2, tokens: 100, apiCalls: 1, inFilterWindow: true },
          { runId: 5, profile: 'reviewer', status: 'crashed', outcome: 'crashed', startedAt: baseTs + 650000, endedAt: baseTs + 670000, durationMs: 20000, resultAxis: 'failure', workStage: 'initial', isRejection: false, attributionStatus: 'direct', costUsd: 0.3, tokens: 100, apiCalls: 1, inFilterWindow: true },
          // 2.5h later -> idle gap divider + rejection
          { runId: 6, profile: 'reviewer', status: 'ready', outcome: 'changes_requested', startedAt: baseTs + 9670000, endedAt: baseTs + 9800000, durationMs: 130000, resultAxis: 'normal', workStage: 'initial', isRejection: true, attributionStatus: 'direct', costUsd: 1.5, tokens: 800, apiCalls: 3, inFilterWindow: true },
          // Rework back on coder
          { runId: 7, profile: 'coder', status: 'done', outcome: 'completed', startedAt: baseTs + 9900000, endedAt: baseTs + 10200000, durationMs: 300000, resultAxis: 'normal', workStage: 'rework', isRejection: false, attributionStatus: 'direct', costUsd: 4.0, tokens: 2000, apiCalls: 6, inFilterWindow: true },
        ],
      },
      { taskId: 't_zero', title: 'Pending Followup', status: 'todo', sharedRef: false, costUsd: 0, runs: [] },
    ],
  }

  const medLayout = U.buildWorkflowSwimlaneLayout(medDetail, { filterMode: 'all', selectedTaskId: 't_impl' })
  // Canonical lane order: pm -> ops -> coder -> reviewer
  assert.deepEqual(Array.from(medLayout.lanes, l => l.id), ['pm', 'ops', 'coder', 'reviewer'])
  // 0-run task separated cleanly
  assert.deepEqual(Array.from(medLayout.zeroRunTasks, t => t.taskId), ['t_zero'])
  // Consecutive crashes stacked into 1 node (7 total runs -> 6 visible nodes)
  assert.equal(medLayout.nodes.length, 6)
  const stackNode = medLayout.nodes.find(n => n.kind === 'stack')
  assert.ok(stackNode, 'Two consecutive reviewer crashes must auto-stack')
  assert.equal(stackNode.runCount, 2)
  assert.equal(Math.round(stackNode.costUsd * 100) / 100, 0.5)

  // Expanding stack unfolds back to 7 nodes
  const medExpanded = U.buildWorkflowSwimlaneLayout(medDetail, {
    filterMode: 'all',
    expandedStacks: new Set([stackNode.stackKey]),
    selectedTaskId: 't_impl',
  })
  assert.equal(medExpanded.nodes.length, 7)

  // Parallel cross-lane packing: t_ops (ops) and t_impl run #3 (coder) share the same rowIndex!
  const opsNode = medLayout.nodes.find(n => n.taskId === 't_ops')
  const implFirstNode = medLayout.nodes.find(n => n.taskId === 't_impl')
  assert.equal(opsNode.rowIndex, implFirstNode.rowIndex, 'Overlapping cross-lane different-task runs should pack on same row')

  // >1h idle gap inserted cleanly
  assert.equal(medLayout.gaps.length, 1)
  assert.ok(medLayout.gaps[0].gapMs >= 3600000)

  // Rejection handoff edge exists from reviewer (#6) to coder rework (#7)
  assert.ok(medLayout.handoffEdges.some(e => e.kind === 'rejection' && e.fromNode.lane === 'reviewer' && e.toNode.lane === 'coder'))

  // Progressive DAG edges disclosed ONLY for selectedTaskId='t_impl' (upstream t_root & t_ops; t_zero has 0 runs so no canvas node)
  assert.equal(medLayout.dagEdges.length, 2)
  assert.ok(medLayout.relatedTaskIds.has('t_root') && medLayout.relatedTaskIds.has('t_ops') && medLayout.relatedTaskIds.has('t_zero'))

  // Issue filter preserves issue runs + immediate predecessor handoff edge
  const issueLayout = U.buildWorkflowSwimlaneLayout(medDetail, { filterMode: 'issues' })
  assert.ok(issueLayout.nodes.some(n => n.taskId === 't_impl' && n.lane === 'coder' && n.workStage === 'initial'), 'Issues filter keeps immediate predecessor for handoff context')
  assert.ok(!issueLayout.nodes.some(n => n.taskId === 't_root'), 'Issues filter excludes clean unrelated tasks')

  // 3. Extreme real-world scale: 91 tasks, 69 sharedRefs, 131 runs, 152 dependency edges, 30 zero-run tasks
  const bigTasks = []
  const bigEdges = []
  let runSeq = 1
  const roles = ['ops', 'coder', 'reviewer']
  for (let i = 0; i < 91; i++) {
    const tid = `t_${i}`
    const taskRuns = []
    if (i < 61) {
      const nRuns = i < 9 ? 3 : 2 // 9*3 + 52*2 = 131 runs!
      for (let r = 0; r < nRuns; r++) {
        taskRuns.push({
          runId: runSeq++,
          profile: roles[(i + r) % roles.length],
          status: 'done',
          outcome: r === 1 ? 'changes_requested' : 'completed',
          startedAt: baseTs + runSeq * 120000,
          endedAt: baseTs + runSeq * 120000 + 60000,
          durationMs: 60000,
          resultAxis: 'normal',
          workStage: r === 2 ? 'rework' : 'initial',
          isRejection: r === 1,
          attributionStatus: 'direct',
          costUsd: 1.0,
          tokens: 1000,
          apiCalls: 2,
          inFilterWindow: true,
        })
      }
    }
    bigTasks.push({ taskId: tid, title: `Task ${i}`, status: 'done', sharedRef: false, costUsd: taskRuns.length, runs: taskRuns })
    if (i > 0) bigEdges.push({ type: 'dependency', from: `t_${i - 1}`, to: tid })
    if (i > 2 && bigEdges.length < 152) bigEdges.push({ type: 'dependency', from: `t_${i - 3}`, to: tid })
  }
  for (let s = 0; s < 69; s++) {
    bigTasks.push({ taskId: `t_${s % 30}`, title: `Shared ${s}`, status: 'done', sharedRef: true, costUsd: 0, runs: [] })
  }

  const bigUnselected = U.buildWorkflowSwimlaneLayout({ rootTaskId: 't_0', tasks: bigTasks, edges: bigEdges })
  assert.equal(bigUnselected.taskById.size, 91, 'Must deduplicate 69 sharedRefs cleanly')
  assert.equal(bigUnselected.zeroRunTasks.length, 30)
  assert.equal(bigUnselected.totalRunsCount, 131)
  assert.equal(bigUnselected.dagEdges.length, 0, 'Unselected view must render 0 DAG edges to avoid 152-edge spaghetti')

  // Verify zero (rowIndex, laneIdx) cell collisions across all placed nodes
  const occupiedCells = new Set()
  for (const n of bigUnselected.nodes) {
    const cellKey = `${n.rowIndex}:${n.laneIdx}`
    assert.ok(!occupiedCells.has(cellKey), `Duplicate node placement at cell ${cellKey}`)
    occupiedCells.add(cellKey)
    assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y) && n.w > 0 && n.h > 0)
  }

  // Selecting t_10 discloses ONLY t_10's direct upstream/downstream DAG edges (not all 152!)
  const bigSelected = U.buildWorkflowSwimlaneLayout({ rootTaskId: 't_0', tasks: bigTasks, edges: bigEdges }, { selectedTaskId: 't_10' })
  assert.ok(bigSelected.dagEdges.length > 0 && bigSelected.dagEdges.length <= 6, `Expected <=6 local DAG edges, got ${bigSelected.dagEdges.length}`)
})

test('T4: WorkflowSwimlaneView renders SVG arrows, stack toggle, drawer subtask jump, and 0-run fallback to Tree', () => {
  const U = loadUiModules()
  const noop = () => {}
  const baseTs = 1700000000000

  let jumpedTaskId = ''
  const detail = {
    workflowKey: 'sk::t_p',
    sourceKey: 'sk',
    board: 'demo',
    workspace: 'demo',
    rootTaskId: 't_p',
    title: 'Parent Flow',
    status: 'done',
    inFilterWindow: true,
    totalCostUsd: 5,
    windowCostUsd: 5,
    cacheSavingsUsd: 1,
    tokens: 2000,
    apiCalls: 4,
    breakdown: { initialNormalUsd: 3, reworkNormalUsd: 2, failureUsd: 0, blockedUsd: 0, otherUsd: 0 },
    diagnostics: { postRejectionUsd: 2, failureDuringReworkUsd: 0 },
    rejectionCount: 1,
    taskCount: 2,
    runCount: 3,
    wallDurationMs: 5000000,
    activeDurationMs: 200000,
    evidence: 'full',
    coverage: { totalRuns: 3, attributedRuns: 3, excludedProfileRuns: 0, unresolvedRuns: 0 },
    crossProfileIncomplete: false,
    excludedProfiles: [],
    externalIncomplete: false,
    externalExcludedLabels: [],
    edges: [{ type: 'decomposition', from: 't_p', to: 't_child' }],
    tasks: [
      {
        taskId: 't_p', parentTaskId: null, depth: 0, sharedRef: false, title: 'Parent Flow', status: 'done', costUsd: 5, evidence: 'full',
        runs: [
          { runId: 1, profile: 'coder', status: 'review', outcome: 'review_requested', startedAt: baseTs, endedAt: baseTs + 60000, durationMs: 60000, resultAxis: 'normal', workStage: 'initial', isRejection: false, attributionStatus: 'direct', costUsd: 2, tokens: 800, apiCalls: 2, inFilterWindow: true },
          { runId: 2, profile: 'reviewer', status: 'ready', outcome: 'changes_requested', startedAt: baseTs + 4200000, endedAt: baseTs + 4260000, durationMs: 60000, resultAxis: 'normal', workStage: 'initial', isRejection: true, attributionStatus: 'direct', costUsd: 1, tokens: 400, apiCalls: 1, inFilterWindow: true },
          { runId: 3, profile: 'coder', status: 'done', outcome: 'completed', startedAt: baseTs + 4300000, endedAt: baseTs + 4380000, durationMs: 80000, resultAxis: 'normal', workStage: 'rework', isRejection: false, attributionStatus: 'direct', costUsd: 2, tokens: 800, apiCalls: 1, inFilterWindow: true },
        ],
      },
      { taskId: 't_child', parentTaskId: 't_p', depth: 1, sharedRef: false, title: 'Subtask Child', status: 'todo', costUsd: 0, evidence: 'none', runs: [] },
    ],
  }

  const slEl = U.WorkflowSwimlaneView({
    detail,
    currency: 'CNY',
    lang: 'zh',
    fx: 7,
    selectedTaskId: 't_p',
    onSelectTask: tid => { jumpedTaskId = tid },
    onSwitchToTree: noop,
    expandedReasons: new Set(),
    toggleReason: noop,
    openSessionSafe: noop,
    openSessionModal: noop,
  })
  const slTxt = collectText(slEl).join(' ')
  assert.ok(slTxt.includes('coder') && slTxt.includes('reviewer'), 'Must render active profile lane headers')
  assert.ok(slTxt.includes('间隔'), 'Must render >1h idle gap label')
  assert.ok(slTxt.includes('另有 1 个未执行（0-run）关联任务'), 'Must render collapsible 0-run strip')
  assert.ok(slTxt.includes('子任务') && slTxt.includes('Subtask Child'), 'Drawer must list related decomposition subtask')

  const svgPaths = findNodes(slEl, n => n.type === 'path' && String(n.props?.className || '').includes('am-sl-edge'))
  assert.equal(svgPaths.length, 2, 'Must render 2 handoff/rejection SVG paths for 3 runs of t_p')
  assert.ok(svgPaths.some(p => p.props.className.includes('is-rejection')), 'Must style rejection loop edge')

  // Clicking related subtask button in drawer triggers onSelectTask('t_child')
  const relBtns = findNodes(slEl, n => n.type === 'button' && String(n.props?.className || '').includes('am-sl-rel-item'))
  assert.equal(relBtns.length, 1)
  relBtns[0].props.onClick()
  assert.equal(jumpedTaskId, 't_child')

  // Zero-run workflow in WorkflowDetail automatically falls back to Task Tree and disables Swimlane tab
  const zeroDetail = {
    ...detail,
    runCount: 0,
    tasks: [{ taskId: 't_only', parentTaskId: null, depth: 0, sharedRef: false, title: 'No Runs Yet', status: 'todo', costUsd: 0, evidence: 'none', runs: [] }],
  }
  const detZeroEl = U.WorkflowDetail({
    currency: 'CNY',
    lang: 'zh',
    fx: 7,
    filters: { range: '7d' },
    costFocus: { sourceKey: 'sk', board: 'demo', taskId: 't_only', selectedTaskId: 't_only' },
    setCostFocus: noop,
    detailState: { status: 'ready', data: zeroDetail, error: null },
    onBack: noop,
    onRetry: noop,
    openSessionSafe: noop,
    openSessionModal: noop,
    openSurfacesSettings: noop,
  })
  const detZeroTxt = collectText(detZeroEl).join(' ')
  assert.ok(detZeroTxt.includes('任务拆解树 (1)'), 'Zero-run workflow must automatically render Task Tree')
  const slTabBtn = findNodes(detZeroEl, n => n.type === 'button' && collectText(n).join('') === U.tr('wfViewSwimlane', 'zh'))[0]
  assert.equal(Boolean(slTabBtn.props.disabled), true, 'Swimlane tab button must be disabled when totalRunCount === 0')

  // P1-1: Overview mode when costFocus.selectedTaskId === '' -> 0 dimmed nodes, 0 premature DAG edges, hint shown;
  // clicking selected node or Clear Focus button toggles selection off ('')
  const detOverview = U.WorkflowDetail({
    currency: 'CNY',
    lang: 'zh',
    fx: 7,
    filters: { range: '7d' },
    costFocus: { sourceKey: 'sk', board: 'demo', taskId: 't_p', selectedTaskId: '' },
    setCostFocus: noop,
    detailState: { status: 'ready', data: detail, error: null },
    onBack: noop,
    onRetry: noop,
    openSessionSafe: noop,
    openSessionModal: noop,
    openSurfacesSettings: noop,
  })
  const overviewTxt = collectText(detOverview).join(' ')
  assert.ok(overviewTxt.includes(U.tr('wfSwimlaneHint', 'zh')), 'Overview mode must show click-to-inspect drawer hint')
  assert.equal(findNodes(detOverview, n => String(n.props?.className || '').includes('is-dimmed')).length, 0, 'Overview mode must have 0 dimmed nodes/edges')
  assert.equal(findNodes(detOverview, n => n.type === 'path' && String(n.props?.className || '').includes('is-dag')).length, 0, 'Overview mode must render 0 premature DAG edges')

  // Clicking an already-selected node or Clear Focus button resets selection to ''
  let toggledId = 't_p'
  const slSelected = U.WorkflowSwimlaneView({
    detail,
    currency: 'CNY',
    lang: 'zh',
    fx: 7,
    selectedTaskId: 't_p',
    onSelectTask: tid => { toggledId = tid },
    onSwitchToTree: noop,
    expandedReasons: new Set(),
    toggleReason: noop,
    openSessionSafe: noop,
    openSessionModal: noop,
  })
  const clearBtns = findNodes(slSelected, n => n.type === 'button' && collectText(n).join('') === U.tr('wfSwimlaneClearSel', 'zh'))
  assert.ok(clearBtns.length >= 1, 'Selected state must render Clear Focus button')
  clearBtns[0].props.onClick()
  assert.equal(toggledId, '', 'Clear Focus button must reset selection to empty string')
  toggledId = 't_p'
  const selNodeEl = findNodes(slSelected, n => String(n.props?.className || '').includes('am-sl-node') && String(n.props?.className || '').includes('is-selected'))[0]
  selNodeEl.props.onClick()
  assert.equal(toggledId, '', 'Clicking an already-selected swimlane node must toggle selection off')

  // P1-2: buildSwimlaneEdgePath geometry for same-row parallel & upward reverse DAG edges
  const nLeft = { x: 100, y: 50, w: 180, h: 78, cx: 190, cy: 89 }
  const nRight = { x: 300, y: 50, w: 180, h: 78, cx: 390, cy: 89 }
  assert.equal(U.buildSwimlaneEdgePath(nLeft, nRight), 'M 280 89 L 300 89', 'Same-row L->R must connect right border to left border')
  assert.equal(U.buildSwimlaneEdgePath(nRight, nLeft), 'M 300 89 L 280 89', 'Same-row R->L must connect left border to right border')

  const nLow = { x: 300, y: 240, w: 180, h: 78, cx: 390, cy: 279 }
  const upCross = U.buildSwimlaneEdgePath(nLow, nLeft)
  assert.ok(upCross.startsWith('M 390 240 C 390 '), `Upward cross-lane must exit source top (240): ${upCross}`)
  assert.ok(upCross.endsWith(' 190 128'), `Upward cross-lane must enter target bottom (50+78=128): ${upCross}`)
  const numsUp = upCross.match(/-?\d+(?:\.\d+)?/g).map(Number)
  assert.ok(numsUp[3] < 240 && numsUp[5] > 128, `Upward control points must stay outside both card bodies: ${upCross}`)

  const nSameLow = { x: 100, y: 240, w: 180, h: 78, cx: 190, cy: 279 }
  const upSame = U.buildSwimlaneEdgePath(nSameLow, nLeft)
  assert.ok(upSame.startsWith('M 280 279 C 298 279, 298 89, 280 89'), `Same-lane upward loop must bow cleanly outside right border: ${upSame}`)

  // P2: Stack breaks across >1h idle gap, profile_excluded hides cost in layout & headers, drawer shows stepKey & outside-window tag
  const gapExclLayout = U.buildWorkflowSwimlaneLayout({
    rootTaskId: 't_ge',
    edges: [],
    tasks: [{
      taskId: 't_ge', title: 'Gap & Excl', status: 'done', sharedRef: false, costUsd: 0,
      runs: [
        { runId: 1, profile: 'reviewer', status: 'crashed', outcome: 'crashed', startedAt: baseTs, endedAt: baseTs + 10000, durationMs: 10000, resultAxis: 'failure', workStage: 'initial', isRejection: false, attributionStatus: 'profile_excluded', costUsd: 9.99, tokens: 100, apiCalls: 1, inFilterWindow: false },
        { runId: 2, profile: 'reviewer', status: 'crashed', outcome: 'crashed', startedAt: baseTs + 4000000, endedAt: baseTs + 4010000, durationMs: 10000, resultAxis: 'failure', workStage: 'initial', isRejection: false, attributionStatus: 'profile_excluded', costUsd: 8.88, tokens: 100, apiCalls: 1, inFilterWindow: false },
      ],
    }],
  })
  assert.equal(gapExclLayout.nodes.length, 2, 'Consecutive runs separated by >=1h must NOT stack across idle gap')
  assert.equal(gapExclLayout.gaps.length, 1, 'Idle gap >=1h must be preserved between same-tone runs')
  assert.equal(gapExclLayout.nodes[0].costUsd, null, 'profile_excluded run must force costUsd=null in layout')
  assert.equal(gapExclLayout.lanes[0].costUsd, null, 'profile_excluded runs must not sum cost into lane header')
})
