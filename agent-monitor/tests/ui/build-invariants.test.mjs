import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const PLUGIN_DIR = ROOT
const UI_SRC_DIR = path.join(PLUGIN_DIR, 'ui-src')
const DESKTOP_OUT = path.join(PLUGIN_DIR, 'desktop/plugin.js')
const WEB_OUT = path.join(PLUGIN_DIR, 'dashboard/dist/index.js')
const BUILD_META_OUT = path.join(PLUGIN_DIR, 'dashboard/_build_meta.py')

function sha256File(filePath) {
  return createHash('sha256').update(fs.readFileSync(filePath)).digest('hex')
}

test('build-ui.mjs is deterministic (2 consecutive runs produce byte-identical artifacts)', () => {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-ui.mjs')], { stdio: 'pipe' })
  const run1 = {
    desktop: sha256File(DESKTOP_OUT),
    web: sha256File(WEB_OUT),
    meta: sha256File(BUILD_META_OUT),
  }

  execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-ui.mjs')], { stdio: 'pipe' })
  const run2 = {
    desktop: sha256File(DESKTOP_OUT),
    web: sha256File(WEB_OUT),
    meta: sha256File(BUILD_META_OUT),
  }

  assert.deepEqual(run1, run2, 'Repeated builds must be byte-identical')
})

test('06-page.js monolith is modularized into 06a..06g', () => {
  const files = fs.readdirSync(UI_SRC_DIR).filter(f => f.endsWith('.js')).sort()
  assert.ok(!files.includes('06-page.js'), 'Monolithic 06-page.js should be removed')
  for (const expected of [
    '06a-shared-ui.js',
    '06b-hud-view.js',
    '06c-cost-view.js',
    '06c1-cost-tabs.js',
    '06c2-waste.js',
    '06c3-workflow.js',
    '06c4-workflow-swimlane.js',
    '06d-settings-guard.js',
    '06e-settings-pricing.js',
    '06f-modals.js',
    '06g-page.js',
  ]) {
    assert.ok(files.includes(expected), `Missing modularized UI source: ${expected}`)
  }
})

test('split UI build fingerprints match bundles and Web excludes 07-surfaces.js', () => {
  const metaPy = fs.readFileSync(BUILD_META_OUT, 'utf8')
  const desktopBundle = fs.readFileSync(DESKTOP_OUT, 'utf8')
  const webBundle = fs.readFileSync(WEB_OUT, 'utf8')

  const mServerUi = metaPy.match(/^SERVER_UI_BUILD = "([0-9a-f]+)"$/m)
  const mDeskUi = metaPy.match(/^SERVER_DESKTOP_UI_BUILD = "([0-9a-f]+)"$/m)
  const mWebUi = metaPy.match(/^SERVER_WEB_UI_BUILD = "([0-9a-f]+)"$/m)
  assert.ok(mServerUi && mDeskUi && mWebUi, '_build_meta.py must export all 3 build constants')
  assert.equal(mServerUi[1], mDeskUi[1], 'SERVER_UI_BUILD must alias SERVER_DESKTOP_UI_BUILD')
  assert.notEqual(mDeskUi[1], mWebUi[1], 'SERVER_DESKTOP_UI_BUILD must differ from SERVER_WEB_UI_BUILD')

  assert.ok(desktopBundle.includes(`const UI_BUILD = "${mDeskUi[1]}"`), 'desktop/plugin.js must embed desktopUiBuild')
  assert.ok(webBundle.includes(`const UI_BUILD = "${mWebUi[1]}"`), 'dashboard/dist/index.js must embed webUiBuild')

  assert.ok(desktopBundle.includes('// === module: ui-src/07-surfaces.js ==='))
  assert.ok(!webBundle.includes('// === module: ui-src/07-surfaces.js ==='), 'Web bundle must exclude 07-surfaces.js')
  for (const [mod, symbol] of [
    ['06c-cost-view.js', 'function CostLedgerView('],
    ['06c1-cost-tabs.js', 'function SessionsTable('],
    ['06c2-waste.js', 'function WasteStrip('],
    ['06c3-workflow.js', 'function WorkflowDetail('],
    ['06c4-workflow-swimlane.js', 'function WorkflowSwimlaneView('],
    ['06c4-workflow-swimlane.js', 'function buildWorkflowSwimlaneLayout('],
  ]) {
    assert.ok(desktopBundle.includes(`// === module: ui-src/${mod} ===`), `Desktop bundle missing header ${mod}`)
    assert.ok(webBundle.includes(`// === module: ui-src/${mod} ===`), `Web bundle missing header ${mod}`)
    assert.ok(desktopBundle.includes(symbol), `Desktop bundle missing ${symbol} from ${mod}`)
    assert.ok(webBundle.includes(symbol), `Web bundle missing ${symbol} from ${mod}`)
  }
  assert.ok(!desktopBundle.includes('window.confirm'), 'Desktop bundle must not use window.confirm')
  assert.ok(!webBundle.includes('window.confirm'), 'Web bundle must not use window.confirm')

  // Must use plugin layout / windowControlsOverlay instead of inspecting Desktop shell markup
  for (const forbidden of [
    '[data-window-controls]',
    'data-window-controls-end',
    'data-shell',
    'data-portal-sheet',
    '--window-controls-right',
    '--window-native-top',
    '--portal-workspace-inset-top',
    '--portal-chat-bar-height',
    '--portal-font-body',
  ]) {
    assert.ok(!desktopBundle.includes(forbidden), `Desktop bundle must not inspect shell markup: ${forbidden}`)
    assert.ok(!webBundle.includes(forbidden), `Web bundle must not inspect shell markup: ${forbidden}`)
  }
})

test('Web bundle loads cleanly on both modern and legacy SDKs and enforces Contract C3/C6', () => {
  const webBundle = fs.readFileSync(WEB_OUT, 'utf8')

  for (const legacy of [false, true]) {
    const fetchCalls = []
    let registeredComp = null
    let eventBound = false
    const sdk = {
      React: {
        createElement: (type, props, ...children) => ({ type, props, children }),
        Fragment: 'Fragment',
        ...(legacy ? {} : { memo: c => c }),
      },
      hooks: {
        useCallback: f => f,
        useEffect: () => {},
        useMemo: f => f(),
        useRef: v => ({ current: v }),
        useState: v => [typeof v === 'function' ? v() : v, () => {}],
        ...(legacy ? {} : { useLayoutEffect: () => {} }),
      },
      fetchJSON: (url, init) => {
        fetchCalls.push({ url, init })
        return Promise.resolve({ ok: true })
      },
      ...(legacy ? {} : { onEvent: () => { eventBound = true; return () => {} } }),
    }

    const sandbox = {
      console,
      window: {
        __HERMES_BASE_PATH__: '/hermes',
        __HERMES_PLUGIN_SDK__: sdk,
        __HERMES_PLUGINS__: { register: (_, comp) => { registeredComp = comp } },
      },
      URL,
      URLSearchParams,
      localStorage: { getItem: () => null, setItem: () => {} },
      navigator: { language: 'en-US' },
      Date, Math, Number, String, Array, Object, Set, Map, RegExp, Error, JSON, Promise, setTimeout, clearTimeout,
    }

    vm.runInNewContext(webBundle, sandbox)
    assert.equal(typeof registeredComp, 'function', `Web bundle must register component (legacy=${legacy})`)

    const rootEl = registeredComp()
    const webCtx = rootEl.props.ctx
    webCtx.rest('/admin/import/hermes', { method: 'POST' })
    assert.equal(fetchCalls[0].url, '/hermes/api/plugins/agent-monitor/admin/import/hermes')
    assert.equal(fetchCalls[0].init.method, 'POST')
    assert.equal(fetchCalls[0].init.headers['Content-Type'], 'application/json')
    assert.equal(fetchCalls[0].init.body, '{}')

    if (!legacy) {
      assert.equal(typeof webCtx.onEvent, 'function')
      webCtx.onEvent('turn.complete', () => {})
      assert.equal(eventBound, true)
    } else {
      assert.equal(webCtx.onEvent, undefined)
    }
  }
})

test('split 06a..06g view & modal components render without ReferenceErrors', () => {
  const files = fs.readdirSync(UI_SRC_DIR).filter(f => f.endsWith('.js') && f !== '07-surfaces.js').sort()
  const combined = files.map(f => fs.readFileSync(path.join(UI_SRC_DIR, f), 'utf8')).join('\n\n')
  const noop = () => {}
  const sandbox = {
    React: { createElement: (t, p, ...c) => ({ t, p, c }), Fragment: 'Fragment' },
    memo: c => c,
    useCallback: f => f,
    useEffect: noop,
    useLayoutEffect: noop,
    useMemo: f => f(),
    useRef: v => ({ current: v }),
    useState: v => [typeof v === 'function' ? v() : v, noop],
    atom: v => ({ get: () => v, set: n => { v = n }, listen: () => noop }),
    useValue: s => s?.get?.(),
    jsx: (t, p) => ({ t, p }),
    jsxs: (t, p) => ({ t, p }),
    host: null,
    localStorage: { getItem: () => null, setItem: noop },
    navigator: { language: 'en-US' },
    window: { innerWidth: 1280, innerHeight: 800 },
    URL, URLSearchParams, Date, Math, Number, String, Array, Object, Set, Map, RegExp, Error, JSON, Promise, setTimeout, clearTimeout,
    __exports: null,
  }
  vm.runInNewContext(
    `${combined}\n__exports = {
      HudView, CostLedgerView, SettingsGuardTab, SettingsSurfacesTab, SettingsPricingTab,
      SessionDetailModal, CatalogSyncModal, SyncDiffRow, PricingImportModal, UnsavedNavModal, AgentMonitorPage,
      fmtSyncRate, isSyncRateChanged, buildSyncDiffSummary
    };`,
    sandbox
  )
  const E = sandbox.__exports
  const baseFilters = { range: '24h', workspace: '', provider: '', model: '', agent: '', q: '' }
  const baseKpis = {
    totalTasks: 2, totalTokens: 1000, totalCostUsd: 0.1, totalCacheSavingsUsd: 0.02,
    approvedPct: 100, autoRate: 100, askedCount: 0, blockedSandbox: 0,
    hoursSaved: 0.2, tasksPerHour: 2, recentTasksPerMin: 1, avgLatencyMs: 200,
    zRisk: 0, zone: 'AUTO ZONE', connCallsPerMin: 1, connAvgLatencyMs: 50,
  }
  const baseDraft = {
    approval_mode: 'observe', approval_timeout_ms: '25000', on_timeout: 'escalate',
    retention_days: '90', patternsText: '', include_all_profiles: false, show_statusbar_chip: true,
    show_kanban_badges: true, show_session_badges: true, aliasesText: '', ignoredText: '',
  }

  assert.ok(E.HudView({
    setView: noop, setSettingsTab: noop, currency: 'USD', lang: 'en', themeMode: 'hermes',
    fx: 7, filters: baseFilters, setFilters: noop, decidingTaskId: '', funnelMode: 'flow',
    setFunnelMode: noop, openSessionSafe: noop, handleApproval: noop, openSessionModal: noop,
    snap: {
      tasks: [
        { id: 'ask-g', status: 'ASK', kind: 'gate', actionable: true, command: 'echo long && rm -rf /tmp/x', title: 'echo...', agent: 'hermes:default', workspace: 'demo', ts: Date.now(), costUsd: 0, tokens: 0 },
        { id: 'ask-m', status: 'ASK', kind: 'native_mirror', actionable: false, readOnlyMirror: true, command: 'rm -rf /tmp/native', title: 'rm -rf /tmp/native', agent: 'hermes:default', workspace: 'demo', ts: Date.now(), costUsd: 0, tokens: 0 },
      ],
      traces: [], sandboxLogs: [], providerMix: [], series: [],
    },
    k: baseKpis, isHistory: true,
    pendingApproval: { id: 'ask-m', status: 'ASK', kind: 'native_mirror', actionable: false, readOnlyMirror: true, command: 'rm -rf /tmp/native', title: 'rm -rf /tmp/native' },
    recentDone: [], funnelData: null, hudInitialLoading: false,
  }))

  assert.ok(E.CostLedgerView({
    costTab: 'sessions', setCostTab: noop, currency: 'USD', lang: 'zh', themeMode: 'hermes',
    fx: 7, filters: baseFilters, setFilters: noop,
    costSummaryState: { status: 'ready', data: { totals: {}, byModel: [], series: [] }, error: null },
    costKanbanState: { status: 'ready', data: { chains: [] }, error: null },
    costTabStates: {
      projects: { status: 'ready', data: { projects: [] }, error: null },
      profiles: { status: 'ready', data: { profiles: [] }, error: null },
      sessions: { status: 'ready', data: { total: 1, hasMore: false, sessions: [{ sessionId: 's1', agent: 'hermes:default', workspace: 'demo', treeCostUsd: 0.1, directCostUsd: 0.1, tokens: 500, apiCalls: 2, lastTs: Date.now() }] }, error: null },
    },
    sessionsOffset: 0, setSessionsOffset: noop, expandedChains: new Set(), setExpandedChains: noop,
    loadCostBase: noop, loadCostTab: noop, openSessionSafe: noop, openSessionModal: noop,
    costSummary: { totals: {}, byModel: [], series: [] }, costKanban: { chains: [] },
    costProjects: { projects: [] }, costProfiles: { profiles: [] },
    costSessions: { total: 1, hasMore: false, sessions: [{ sessionId: 's1', agent: 'hermes:default', workspace: 'demo', treeCostUsd: 0.1, directCostUsd: 0.1, tokens: 500, apiCalls: 2, lastTs: Date.now() }] },
  }))

  assert.ok(E.SettingsGuardTab({
    lang: 'en', settingsState: { status: 'ready', data: {}, error: null },
    settingsDraft: baseDraft, loadSettings: noop, updateSettingsField: noop,
    settingsMeta: { defaults: { high_risk_patterns: [] }, envOverrides: {} }, envApprovalLocked: false,
  }))

  assert.ok(E.SettingsSurfacesTab({
    lang: 'zh', backendMeta: { pluginVersion: '1.7.1', apiVersion: 2 },
    settingsState: { status: 'ready', data: {}, error: null },
    settingsDraft: baseDraft, loadSettings: noop,
    versionSync: { state: 'synced', serverUiBuild: 'abc' }, updateSettingsField: noop,
    settingsMeta: { diagnostics: { rawSources: {}, runtimeStore: {} } }, dualBuildSummary: 'UI v1.7.1',
  }))

  assert.ok(E.SettingsPricingTab({
    currency: 'USD', lang: 'en', themeMode: 'hermes',
    pricingState: { status: 'ready', data: { models: {}, usdToCny: 7 }, error: null },
    pricingCfg: { usdToCny: 7, defaultUsdToCny: 7, builtinChannels: ['official'], channelMultipliers: { official: 1 }, models: { 'gpt-5': { provider: 'OpenAI', input: 1, output: 2, cacheRead: 0.1, cacheWrite: 0.2, note: '' } }, modelMeta: {}, usageStats: {} },
    setPricingCfg: noop, pricingDiff: { fxChanged: false, dirtyModels: [], resetModels: [], deleteModels: [], dirtyChannels: [], deleteChannels: [], dirtyModelSet: new Set() },
    setStagedFxMeta: noop, pricingSaving: false, newModelDraft: { key: '', provider: '', input: '0.5', output: '2', cacheRead: '0.05', cacheWrite: '0.5', note: '' },
    setNewModelDraft: noop, showAddModel: false, setShowAddModel: noop,
    prSearch: '', setPrSearch: noop, prVendor: '', setPrVendor: noop,
    prFilterMode: 'all', setPrFilterMode: noop, prSort: { key: 'usage', dir: 'desc' }, setPrSort: noop,
    setPrShowCnyOverride: noop, prExpandChannels: false, setPrExpandChannels: noop,
    showAddChannel: false, setShowAddChannel: noop, newChannelDraft: { name: '', mult: '1.0' }, setNewChannelDraft: noop,
    confirmResetAll: false, setConfirmResetAll: noop, fxSyncLoading: false, fxPreview: null, setFxPreview: noop,
    setSyncModalOpen: noop, setSyncErr: noop, setSyncPreview: noop, setSyncSelected: noop, setSyncOverwriteLocked: noop,
    setImportModalOpen: noop, setImportErr: noop, pricingSearchRef: { current: null }, pricingChangeCount: 0,
    loadSettings: noop, handleResetAllPricing: noop, handleAddCustomModel: noop, handleResetSingleModel: noop,
    handleDeleteSingleModel: noop, handleAddChannel: noop, handleDeleteChannel: noop, handleResetAllChannelsDraft: noop,
    handleFetchLiveFx: noop, handleApplyFxPreview: noop, handleExportPricing: noop, handlePrefillUnmatched: noop,
    togglePricingSort: noop, handleModelFieldChange: noop, handleOpenExternal: noop,
    pricingViewData: { keys: ['gpt-5'], vendors: [['OpenAI', 1]], counts: { all: 1, used: 0, custom: 0 } },
    showCnySub: false,
  }))

  assert.ok(E.SessionDetailModal({ currency: 'USD', lang: 'en', fx: 7, sessionModal: { loading: false, sessionId: 's1', data: { tasks: [], connectorCalls: [] } }, setSessionModal: noop, openSessionSafe: noop, openSessionModal: noop }))
  const syncTree = E.CatalogSyncModal({
    lang: 'en', syncModalOpen: true, setSyncModalOpen: noop, syncSource: 'models_dev', setSyncSource: noop,
    syncCustomUrl: '', setSyncCustomUrl: noop, syncLoading: false, syncApplying: false, syncErr: '', setSyncErr: noop,
    syncPreview: { diff: { summary: { fetchedCount: 1, updatedCount: 1, addedCount: 0, lockedCount: 0, unchangedCount: 0 }, updated: [{ key: 'gpt-5', provider: 'OpenAI', current: { input: 1, output: 2, cacheRead: 0.1, cacheWrite: 1 }, proposed: { input: 0.8, output: 2, cacheRead: 0.1 } }], added: [], lockedByUser: [] } },
    setSyncPreview: noop, syncDiffTab: 'updated', setSyncDiffTab: noop, syncDiffSearch: '', setSyncDiffSearch: noop,
    syncSelected: new Set(['gpt-5']), setSyncSelected: noop, syncOverwriteLocked: false, setSyncOverwriteLocked: noop,
    syncVisibleLimit: 100, setSyncVisibleLimit: noop, pricingChangeCount: 0,
    handleDiscardPricing: noop, handlePreviewCatalogSync: noop, handleApplyCatalogSync: noop, handleToggleSyncSelect: noop,
  })
  assert.ok(syncTree)
  assert.ok(E.PricingImportModal({ lang: 'en', importModalOpen: true, setImportModalOpen: noop, importText: '{}', setImportText: noop, importErr: '', setImportErr: noop, importBusy: false, importFileRef: { current: null }, handleImportPricing: noop }))
  assert.ok(E.UnsavedNavModal({ lang: 'en', pendingNavAction: { type: 'view', target: 'hud' }, setPendingNavAction: noop, confirmPendingNavAction: noop }))
  assert.ok(E.AgentMonitorPage({ ctx: { rest: () => Promise.resolve({}) } }))

  // Helper to traverse virtual element trees returned by jsx/jsxs
  const walk = (node, fn) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(n => walk(n, fn)); return }
    fn(node)
    if (node.p && node.p.children !== undefined) walk(node.p.children, fn)
  }
  const collectText = (node) => {
    let out = ''
    if (node === null || node === undefined || typeof node === 'boolean') return ''
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (Array.isArray(node)) return node.map(collectText).join(' ')
    if (typeof node === 'object' && node.p && node.p.children !== undefined) return collectText(node.p.children)
    return out
  }

  // Verify CatalogSyncModal: 4 source cards starting with models_dev (zero hermes_cache), 8-col semantic <table>, pagination outside scroll box
  const radios = []
  const ths = []
  const tables = []
  let diffListNode = null
  walk(syncTree, n => {
    if (n.t === 'button' && n.p?.role === 'radio') radios.push(n)
    if (n.t === 'th' && n.p?.scope === 'col') ths.push(n)
    if (n.t === 'table' && String(n.p?.className || '').includes('am-pr-diff-table')) tables.push(n)
    if (n.t === 'div' && n.p?.className === 'am-pr-diff-list') diffListNode = n
  })
  assert.equal(radios.length, 4, 'CatalogSyncModal must render exactly 4 online source cards')
  assert.equal(radios[0].p['aria-checked'], true, 'models_dev must be first and selected by default')
  assert.ok(collectText(radios[0]).includes('Models.dev'), 'First source card must be Models.dev')
  assert.ok(!collectText(syncTree).toLowerCase().includes('hermes local cache'), 'hermes_cache must not appear')
  assert.equal(tables.length, 1, 'Diff list must render a semantic <table>')
  assert.equal(ths.length, 8, 'Diff table header must render 8 <th scope="col"> cells')
  assert.ok(diffListNode, 'Diff scroll container .am-pr-diff-list must exist')
  const headerText = ths.map(collectText).join(' | ')
  assert.ok(headerText.includes('Cache Read') && headerText.includes('Cache Write'), 'Header must include Cache Read & Cache Write')

  // Pagination bar (.am-pr-diff-more) sits outside .am-pr-diff-list when remaining items > 0
  const pagedTree = E.CatalogSyncModal({
    lang: 'en', syncModalOpen: true, setSyncModalOpen: noop, syncSource: 'models_dev', setSyncSource: noop,
    syncCustomUrl: '', setSyncCustomUrl: noop, syncLoading: false, syncApplying: false, syncErr: '', setSyncErr: noop,
    syncPreview: { diff: { summary: { fetchedCount: 3, updatedCount: 3, addedCount: 0, lockedCount: 0, unchangedCount: 0 }, updated: [
      { key: 'm1', provider: 'OpenAI', current: { input: 1, output: 2, cacheRead: 0.1, cacheWrite: 1 }, proposed: { input: 2, output: 2, cacheRead: 0.1, cacheWrite: 1 } },
      { key: 'm2', provider: 'OpenAI', current: { input: 1, output: 2, cacheRead: 0.1, cacheWrite: 1 }, proposed: { input: 2, output: 2, cacheRead: 0.1, cacheWrite: 1 } },
      { key: 'm3', provider: 'OpenAI', current: { input: 1, output: 2, cacheRead: 0.1, cacheWrite: 1 }, proposed: { input: 2, output: 2, cacheRead: 0.1, cacheWrite: 1 } },
    ], added: [], lockedByUser: [] } },
    setSyncPreview: noop, syncDiffTab: 'updated', setSyncDiffTab: noop, syncDiffSearch: '', setSyncDiffSearch: noop,
    syncSelected: new Set(), setSyncSelected: noop, syncOverwriteLocked: false, setSyncOverwriteLocked: noop,
    syncVisibleLimit: 1, setSyncVisibleLimit: noop, pricingChangeCount: 0,
    handleDiscardPricing: noop, handlePreviewCatalogSync: noop, handleApplyCatalogSync: noop, handleToggleSyncSelect: noop,
  })
  let pagerInsideList = false
  let pagerOutsideFound = false
  walk(pagedTree, n => {
    if (n.t === 'div' && n.p?.className === 'am-pr-diff-more') pagerOutsideFound = true
    if (n.t === 'div' && n.p?.className === 'am-pr-diff-list') {
      walk(n, child => { if (child.t === 'div' && child.p?.className === 'am-pr-diff-more') pagerInsideList = true })
    }
  })
  assert.equal(pagerOutsideFound, true, 'Pagination bar must render when items exceed visible limit')
  assert.equal(pagerInsideList, false, 'Pagination bar must live outside .am-pr-diff-list scroll container')

  // Verify 5 SyncDiffRow scenarios + helper edge cases
  assert.equal(E.fmtSyncRate(undefined), '—')
  assert.equal(E.fmtSyncRate(null), '—')
  assert.equal(E.fmtSyncRate(NaN), '—')
  assert.equal(E.fmtSyncRate(0.0036), '$0.0036')

  // Scenario 1: Input/Output change only -> cache cells dimmed
  const row1 = E.SyncDiffRow({
    item: { key: 'm-io', provider: 'OpenAI', current: { input: 1, output: 4, cacheRead: 0.1, cacheWrite: 1 }, proposed: { input: 0.8, output: 3.2, cacheRead: 0.1, cacheWrite: 1 }, inputDeltaPct: -20, outputDeltaPct: -20, cacheReadDeltaPct: 0, cacheWriteDeltaPct: 0 },
    checked: true, disabledLocked: false, lang: 'en', onToggle: noop,
  })
  let unchangedSpans1 = 0
  walk(row1, n => { if (n.p?.className === 'am-pr-diff-unchanged') unchangedSpans1 += 1 })
  assert.equal(unchangedSpans1, 2, 'Unchanged Cache Read/Write cells must be dimmed')
  assert.ok(collectText(row1).includes('In -20%'))

  // Scenario 2: Cache-only change with missing backend cacheReadDeltaPct (hot-reload fallback!) -> shows CR -50%, NOT 0%
  const row2 = E.SyncDiffRow({
    item: { key: 'm-cache', provider: 'Xiaomi', current: { input: 0.435, output: 0.87, cacheRead: 0.004, cacheWrite: 0.435 }, proposed: { input: 0.435, output: 0.87, cacheRead: 0.002, cacheWrite: 0.435 }, inputDeltaPct: 0, outputDeltaPct: 0 },
    checked: true, disabledLocked: false, lang: 'en', onToggle: noop,
  })
  const row2Text = collectText(row2)
  assert.ok(row2Text.includes('CR -50%'), `Cache-only change must display CR -50%, got: ${row2Text}`)
  assert.ok(!row2Text.includes('In 0%'), 'Unchanged Input must not show 0% in change column')

  // Scenario 3: old == 0 -> new > 0 update -> displays 0→$0.05, NEVER NEW
  const row3 = E.SyncDiffRow({
    item: { key: 'm-zero', provider: 'Custom', current: { input: 1, output: 2, cacheRead: 0, cacheWrite: 1 }, proposed: { input: 1, output: 2, cacheRead: 0.05, cacheWrite: 1 }, inputDeltaPct: 0, outputDeltaPct: 0, cacheReadDeltaPct: null, cacheWriteDeltaPct: 0 },
    checked: false, disabledLocked: false, lang: 'en', onToggle: noop,
  })
  const row3Text = collectText(row3)
  assert.ok(row3Text.includes('CR 0→$0.05'), `0 -> >0 update must show CR 0→$0.05, got: ${row3Text}`)
  assert.ok(!row3Text.includes('NEW'), '0 -> >0 update must never display NEW badge')

  // Scenario 4: Added item with missing cacheWrite -> shows — (never $undefined) and NEW badge
  const row4 = E.SyncDiffRow({
    item: { key: 'm-new', provider: 'Google', proposed: { input: 0.5, output: 2.5, cacheRead: 0.05 } },
    checked: false, disabledLocked: false, lang: 'en', onToggle: noop,
  })
  const row4Text = collectText(row4)
  assert.ok(!row4Text.includes('undefined'), 'Missing proposed rate must never render $undefined')
  assert.ok(row4Text.includes('—') && row4Text.includes('NEW'), `Added row must show — and NEW, got: ${row4Text}`)

  // Scenario 5: Locked item -> override badge in Model column, disabled checkbox when overwriteLocked=false
  const row5 = E.SyncDiffRow({
    item: { key: 'm-locked', provider: 'DeepSeek', locked: true, current: { input: 0.2, output: 0.4, cacheRead: 0.02, cacheWrite: 0.2 }, proposed: { input: 0.25, output: 0.4, cacheRead: 0.02, cacheWrite: 0.2 }, inputDeltaPct: 25, outputDeltaPct: 0, cacheReadDeltaPct: 0, cacheWriteDeltaPct: 0 },
    checked: true, disabledLocked: true, lang: 'en', onToggle: noop,
  })
  let chk5 = null
  walk(row5, n => { if (n.t === 'input' && n.p?.type === 'checkbox') chk5 = n })
  assert.equal(chk5?.p?.disabled, true, 'Locked row checkbox must be disabled when overwriteLocked=false')
  assert.equal(chk5?.p?.checked, false, 'Locked disabled checkbox must render unchecked')
  const row5Text = collectText(row5)
  assert.ok(row5Text.includes('In +25%'), 'Locked row must still show actual price delta in 8th column')
  assert.ok(row5Text.includes('Modified'), 'Locked row must render override badge in model column')
})
