import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const UI_SRC_DIR = path.join(ROOT, 'ui-src')

function loadStateHelpers() {
  const i18nSrc = fs.readFileSync(path.join(UI_SRC_DIR, '01-i18n.js'), 'utf8')
  const stateSrc = fs.readFileSync(path.join(UI_SRC_DIR, '03-state.js'), 'utf8')
  const sharedSrc = fs.readFileSync(path.join(UI_SRC_DIR, '06a-shared-ui.js'), 'utf8')
  const sandbox = {
    atom: (v) => ({
      get: () => v,
      set: (n) => { v = n },
      listen: () => () => {},
    }),
    memo: (c) => c,
    useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
    useEffect: () => {},
    useRef: (v) => ({ current: v }),
    jsx: () => null,
    jsxs: () => null,
    host: null,
    localStorage: { getItem: () => null, setItem: () => {} },
    navigator: { language: 'en-US' },
    URL,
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
    Promise,
    __exports: null,
  }
  vm.runInNewContext(
    `${i18nSrc}\n${stateSrc}\n${sharedSrc}\n__exports = {
      DEFAULT_USD_TO_CNY, DEFAULT_VIEW, DEFAULT_RANGE,
      formatCount, formatMoney, formatLatency, fmtTime, sanitizeDisplayTitle,
      compareSemver, evaluateVersionSyncState, classifyApiError, formatApiErrorText,
      buildProfileEnableCommand,
      isApprovalConflict, isSafeHttpsUrl, parseStrictNumber, parseStrictInt,
      measureWindowControlsTopInset, measureFixedFrame, computeFixedTooltipPos,
      computeFixedBottomRightPos, openExternalUrl, shouldInterceptExternalLink,
      buildSettingsDraftFromConfig, areSettingsDraftsEqual, computePricingDiff
    };`,
    sandbox
  )
  return sandbox.__exports
}

const S = loadStateHelpers()

test('formatCount formats units, magnitudes, negatives, and invalid inputs safely', () => {
  assert.equal(S.formatCount(0), '0')
  assert.equal(S.formatCount(950), '950')
  assert.equal(S.formatCount(1500), '1.5K')
  assert.equal(S.formatCount(25000, { compact: true }), '25K')
  assert.equal(S.formatCount(25000), '25.0K')
  assert.equal(S.formatCount(1_250_000, { unit: 'tok' }), '1.25M tok')
  assert.equal(S.formatCount(1_250_000, { compact: true, unit: 'tok' }), '1.3M tok')
  assert.equal(S.formatCount(2_500_000_000), '2.50B')
  assert.equal(S.formatCount(-1200), '-1.2K')
  assert.equal(S.formatCount(Number.NaN), '0')
  assert.equal(S.formatCount(Infinity), '0')
})

test('formatMoney formats USD/CNY across standard, compact, and exact variants', () => {
  assert.equal(S.DEFAULT_USD_TO_CNY, 7)
  assert.equal(S.DEFAULT_VIEW, 'hud')
  assert.equal(S.DEFAULT_RANGE, '24h')
  assert.equal(S.formatMoney(0, 'USD'), '$0.00')
  assert.equal(S.formatMoney(0, 'CNY', undefined, 'compact'), '¥0')
  assert.equal(S.formatMoney(10, 'CNY', undefined, 'exact'), '¥70.00')
  assert.equal(S.formatMoney(0.0025, 'USD'), '$0.0025')
  assert.equal(S.formatMoney(1.234, 'USD', 7, 'standard'), '$1.23')
  assert.equal(S.formatMoney(10, 'CNY', 7.25, 'exact'), '¥72.50')
  assert.equal(S.formatMoney(1250, 'USD', 7, 'compact'), '$1.3K')
  assert.equal(S.formatMoney(-5.5, 'USD', 7, 'exact'), '-$5.50')
  assert.equal(S.formatMoney(Number.NaN, 'USD'), '$0.00')
})

test('formatLatency handles invalid, non-positive, ms, and seconds', () => {
  assert.equal(S.formatLatency(0), '—')
  assert.equal(S.formatLatency(-10), '—')
  assert.equal(S.formatLatency(Number.NaN), '—')
  assert.equal(S.formatLatency(248.6), '249ms')
  assert.equal(S.formatLatency(1540), '1.5s')
})

test('fmtTime guards invalid dates and formats valid timestamps', () => {
  assert.equal(S.fmtTime(null, false), '-')
  assert.equal(S.fmtTime('', true), '-')
  assert.equal(S.fmtTime('not-a-valid-date', true), '-')
  assert.equal(S.fmtTime(Number.NaN, false), '-')
  const ts = new Date(2026, 3, 5, 9, 7, 0).getTime()
  assert.equal(S.fmtTime(ts, false), '09:07')
  assert.equal(S.fmtTime(ts, true), '04-05 09:07')
})

test('sanitizeDisplayTitle strips orchestration prefixes, file refs, and ~home noise', () => {
  assert.equal(S.sanitizeDisplayTitle('[ASYNC DELEGATION #1] Fix @file:foo.py (~home) bug'), 'Fix bug')
  assert.equal(S.sanitizeDisplayTitle('[DELEGATION]   Review PR  '), 'Review PR')
  assert.equal(S.sanitizeDisplayTitle('   '), 'Untitled session')
  assert.equal(S.sanitizeDisplayTitle('', 'Custom fallback'), 'Custom fallback')
})

test('compareSemver orders major/minor/patch/prerelease versions accurately', () => {
  assert.equal(S.compareSemver('1.7.1', '1.7.1'), 0)
  assert.equal(S.compareSemver('1.8.0', '1.7.9'), 1)
  assert.equal(S.compareSemver('1.7.0', '1.7.1'), -1)
  assert.equal(S.compareSemver('1.7.1', '1.7.1-rc.1'), 1)
  assert.equal(S.compareSemver('1.7.1-alpha', '1.7.1-beta'), -1)
  assert.equal(S.compareSemver('invalid', '1.7.1'), null)
})

test('evaluateVersionSyncState covers all 4 states and independent desktop/web builds', () => {
  assert.equal(S.evaluateVersionSyncState(null).state, 'unknown')

  const splitMeta = {
    pluginVersion: '1.7.1',
    apiVersion: 2,
    backendBuild: 'back0001',
    serverUiBuild: 'desk11111111',
    serverDesktopUiBuild: 'desk11111111',
    serverWebUiBuild: 'web222222222',
  }

  // Synced independently for Desktop vs Web
  assert.equal(
    S.evaluateVersionSyncState(splitMeta, { isWebDashboard: false, uiVersion: '1.7.1', uiBuild: 'desk11111111' }).state,
    'synced'
  )
  assert.equal(
    S.evaluateVersionSyncState(splitMeta, { isWebDashboard: true, uiVersion: '1.7.1', uiBuild: 'web222222222' }).state,
    'synced'
  )

  // Web stale when only web build differs
  const webStale = S.evaluateVersionSyncState(splitMeta, { isWebDashboard: true, uiVersion: '1.7.1', uiBuild: 'oldweb000000' })
  assert.equal(webStale.state, 'web-stale')
  assert.equal(webStale.serverUiBuild, 'web222222222')

  // Desktop stale when desktop build differs
  const deskStale = S.evaluateVersionSyncState(splitMeta, { isWebDashboard: false, uiVersion: '1.7.1', uiBuild: 'olddesk00000' })
  assert.equal(deskStale.state, 'desktop-stale')
  assert.equal(deskStale.isDevBuildDiff, true)
  assert.equal(deskStale.serverUiBuild, 'desk11111111')

  // Backend behind on older API version or semver
  assert.equal(
    S.evaluateVersionSyncState({ pluginVersion: '1.6.0', apiVersion: 1 }, { isWebDashboard: false, uiVersion: '1.7.1', uiBuild: 'abc' }).state,
    'backend-behind'
  )
  assert.equal(
    S.evaluateVersionSyncState({ pluginVersion: '1.7.0', apiVersion: 2 }, { isWebDashboard: true, uiVersion: '1.7.1', uiBuild: 'abc' }).state,
    'backend-behind'
  )

  // Backward-compatible fallback to serverUiBuild when split fields absent
  const legacyMeta = { pluginVersion: '1.7.1', apiVersion: 2, serverUiBuild: 'legacybuild1' }
  assert.equal(
    S.evaluateVersionSyncState(legacyMeta, { isWebDashboard: true, uiVersion: '1.7.1', uiBuild: 'legacybuild1' }).state,
    'synced'
  )
})

test('classifyApiError, formatApiErrorText, and isApprovalConflict handle 404/409/413/415', () => {
  const e404 = S.classifyApiError(new Error('HTTP 404 Not Found'), '/live-pulse?x=1')
  assert.equal(e404.code, '404')
  assert.equal(e404.endpoint, '/live-pulse')
  const msg404 = S.formatApiErrorText(e404, 'en')
  assert.ok(msg404.includes('not enabled') && !msg404.includes('404'))

  const e409 = S.classifyApiError(new Error('HTTP 409 Conflict'), '/approvals/a1/decision')
  assert.equal(e409.code, 'conflict')
  assert.ok(S.formatApiErrorText(e409, 'zh').includes('冲突'))

  const e413 = S.classifyApiError(new Error('413 Payload Too Large'), '/pricing')
  assert.equal(e413.code, 'payload_too_large')
  assert.ok(S.formatApiErrorText(e413, 'en').includes('2 MiB'))

  const e415 = S.classifyApiError(new Error('415 Unsupported Media Type'), '/settings')
  assert.equal(e415.code, 'unsupported_media_type')
  assert.ok(S.formatApiErrorText(e415, 'en').includes('application/json'))

  assert.equal(S.isApprovalConflict({ ok: false, alreadyResolved: true }), true)
  assert.equal(S.isApprovalConflict({ status: 409 }), true)
  assert.equal(S.isApprovalConflict(new Error('HTTP 409 Conflict')), true)
  assert.equal(S.isApprovalConflict(new Error('HTTP 500 Internal Server Error')), false)
})

test('isSafeHttpsUrl validates strict https URLs via URL parser', () => {
  assert.equal(S.isSafeHttpsUrl('https://models.dev/api.json'), true)
  assert.equal(S.isSafeHttpsUrl('  https://openrouter.ai/api/v1/models  '), true)
  assert.equal(S.isSafeHttpsUrl('http://models.dev/api.json'), false)
  assert.equal(S.isSafeHttpsUrl('https://'), false)
  assert.equal(S.isSafeHttpsUrl('javascript:alert(1)'), false)
  assert.equal(S.isSafeHttpsUrl('file:///etc/passwd'), false)
  assert.equal(S.isSafeHttpsUrl(''), false)
  assert.equal(S.isSafeHttpsUrl(null), false)
})

test('parseStrictNumber enforces finite numeric bounds and rejects blanks/booleans', () => {
  assert.equal(S.parseStrictNumber('0', { allowZero: true }), 0)
  assert.equal(S.parseStrictNumber('0', { allowZero: false }), null)
  assert.equal(S.parseStrictNumber('7.25', { min: 0, max: 1000 }), 7.25)
  assert.equal(S.parseStrictNumber('-1'), null)
  assert.equal(S.parseStrictNumber('100001', { max: 100000 }), null)
  assert.equal(S.parseStrictNumber(''), null)
  assert.equal(S.parseStrictNumber('   '), null)
  assert.equal(S.parseStrictNumber(true), null)
  assert.equal(S.parseStrictNumber(null), null)
  assert.equal(S.parseStrictNumber(Number.NaN), null)
  assert.equal(S.parseStrictNumber(Infinity), null)
})

test('measureWindowControlsTopInset relies solely on windowControlsOverlay', () => {
  assert.equal(S.measureWindowControlsTopInset(null), 0)
  const fakeRoot = { getBoundingClientRect: () => ({ top: 0, right: 1280, width: 1280, height: 800 }) }
  assert.equal(S.measureWindowControlsTopInset(fakeRoot), 0)
})

test('computeFixedTooltipPos compensates containing-block offset, scale, right-flip, and narrow vertical-flip', () => {
  // Desktop host pane shifted right by sidebar (260px) and top frame (44px)
  const desktopFrame = {
    originX: 260,
    originY: 44,
    scaleX: 1,
    scaleY: 1,
    vpBounds: { left: 260, top: 44, right: 1440, bottom: 900, width: 1180, height: 856 },
    rootBounds: { left: 260, top: 44, right: 1440, bottom: 900, width: 1180, height: 856 },
  }
  // Hovering left peak at viewport (750, 240): should sit right next to point in local fixed coords
  const p1 = S.computeFixedTooltipPos({ clientX: 750, clientY: 240, tipW: 240, tipH: 180, frame: desktopFrame })
  assert.equal(p1.left, 750 + 14 - 260) // 504 (not 764!)
  assert.equal(p1.top, 240 - 18 - 44)   // 178 (stays beside point, does not fly into top bar)

  // Hovering near right edge: flips left of cursor and converts to local CSS coords
  const pRight = S.computeFixedTooltipPos({ clientX: 1380, clientY: 240, tipW: 240, tipH: 180, frame: desktopFrame })
  assert.equal(pRight.left, 1380 - 240 - 14 - 260)

  // Non-1.0 scale (0.8x): viewport coords converted cleanly back to CSS coords
  const scaledFrame = {
    originX: 200,
    originY: 40,
    scaleX: 0.8,
    scaleY: 0.8,
    vpBounds: { left: 200, top: 40, right: 1000, bottom: 680, width: 800, height: 640 },
    rootBounds: null,
  }
  const pScaled = S.computeFixedTooltipPos({ clientX: 400, clientY: 200, tipW: 160, tipH: 120, frame: scaledFrame })
  // vx = 400 + 14*0.8 = 411.2 -> (411.2 - 200) / 0.8 = 264
  assert.equal(pScaled.left, 264)
  // vy = 200 - 18*0.8 = 185.6 -> (185.6 - 40) / 0.8 = 182
  assert.equal(pScaled.top, 182)

  // Ultra-narrow pane where tooltip overlaps cursor horizontally: flips vertically away from cursor
  const narrowFrame = {
    originX: 0,
    originY: 0,
    scaleX: 1,
    scaleY: 1,
    vpBounds: { left: 0, top: 0, right: 280, bottom: 500, width: 280, height: 500 },
    rootBounds: null,
  }
  const pNarrow = S.computeFixedTooltipPos({ clientX: 140, clientY: 120, tipW: 240, tipH: 120, frame: narrowFrame })
  assert.equal(pNarrow.top, 120 + 14) // placed below cursor since horizontally overlapping

  // Zero-size probe safety (no NaN/Infinity division by zero)
  const zeroFrame = S.measureFixedFrame(
    { offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 200, top: 30, right: 1200, bottom: 830, width: 1000, height: 800 }) },
    null
  )
  assert.equal(zeroFrame.scaleX, 1)
  assert.equal(zeroFrame.scaleY, 1)
  assert.equal(zeroFrame.originX, 200)
})

test('computeFixedBottomRightPos computes statusbar fallback relative to containing block', () => {
  const frame = {
    originX: 100,
    originY: 20,
    scaleX: 1,
    scaleY: 1,
    frameCssW: 1100,
    frameCssH: 760,
    frameRect: { left: 100, top: 20, right: 1200, bottom: 780, width: 1100, height: 760 },
  }
  const pos = S.computeFixedBottomRightPos({ anchorRect: { right: 1150, top: 750 }, frame })
  assert.equal(pos.right, 50)
  assert.equal(pos.bottom, 38)
  assert.equal(pos.maxWidth, 1084)
})

test('openExternalUrl validates HTTPS, treats undefined return as success, and falls back to clipboard', async () => {
  assert.equal((await S.openExternalUrl({}, 'javascript:alert(1)')).action, 'invalid')
  assert.equal((await S.openExternalUrl({}, 'http://example.com')).action, 'invalid')

  const opened = []
  const ctxOkVoid = { os: { openExternal: async (u) => { opened.push(u) } } } // resolves undefined
  const r1 = await S.openExternalUrl(ctxOkVoid, 'https://openai.com/api/pricing/')
  assert.equal(r1.ok, true)
  assert.equal(r1.action, 'opened')
  assert.deepEqual(opened, ['https://openai.com/api/pricing/'])

  const copied = []
  const notices = []
  const ctxFalse = {
    os: {
      openExternal: async () => false,
      writeClipboard: async (t) => { copied.push(t); return true },
    },
  }
  const r2 = await S.openExternalUrl(ctxFalse, 'https://openai.com/api/pricing/', (ok, u) => notices.push({ ok, u }))
  assert.equal(r2.ok, true)
  assert.equal(r2.action, 'copied')
  assert.deepEqual(copied, ['https://openai.com/api/pricing/'])
  assert.deepEqual(notices, [{ ok: true, u: 'https://openai.com/api/pricing/' }])

  const ctxThrow = {
    os: {
      openExternal: async () => { throw new Error('ipc failed') },
      writeClipboard: async () => true,
    },
  }
  const r3 = await S.openExternalUrl(ctxThrow, 'https://ai.google.dev/gemini-api/docs/pricing')
  assert.equal(r3.ok, true)
  assert.equal(r3.action, 'copied')
})

test('areSettingsDraftsEqual clears dirty on A->B->A and catches empty/invalid numeric & alias inputs', () => {
  const baseline = {
    approval_mode: 'observe',
    approval_timeout_ms: 25000,
    on_timeout: 'escalate',
    retention_days: 0,
    high_risk_patterns: ['rm -rf', 'chmod 777'],
    include_all_profiles: false,
    show_statusbar_chip: true,
    show_kanban_badges: true,
    show_session_badges: true,
    project_aliases: { repoA: 'proj-a', repoB: 'proj-b' },
    ignored_workspaces: ['scratch', 'tmp'],
  }
  const draft = S.buildSettingsDraftFromConfig(baseline)
  assert.equal(S.areSettingsDraftsEqual(draft, baseline), true)

  // Whitespace / blank lines / order normalization does not falsely trigger dirty
  assert.equal(S.areSettingsDraftsEqual({ ...draft, patternsText: ' rm -rf \n\nchmod 777\n' }, baseline), true)
  assert.equal(S.areSettingsDraftsEqual({ ...draft, aliasesText: 'repoB = proj-b\n\nrepoA=proj-a' }, baseline), true)

  // Real edit marks dirty; reverting back (A->B->A) clears dirty
  const edited = { ...draft, include_all_profiles: true }
  assert.equal(S.areSettingsDraftsEqual(edited, baseline), false)
  assert.equal(S.areSettingsDraftsEqual({ ...edited, include_all_profiles: false }, baseline), true)

  // Clearing retention_days to "" MUST be dirty even when baseline retention_days === 0 (no Number("") === 0 bug)
  assert.equal(S.areSettingsDraftsEqual({ ...draft, retention_days: '' }, baseline), false)
  assert.equal(S.areSettingsDraftsEqual({ ...draft, approval_timeout_ms: '25000.5' }, baseline), false)

  // Inclusive integer bounds for approval_timeout_ms [2000, 26000] and retention_days [0, 3650]
  assert.equal(S.parseStrictInt('2000', { min: 2000, max: 26000 }), 2000)
  assert.equal(S.parseStrictInt('1999', { min: 2000, max: 26000 }), null)
  assert.equal(S.parseStrictInt('26000', { min: 2000, max: 26000 }), 26000)
  assert.equal(S.parseStrictInt('26001', { min: 2000, max: 26000 }), null)
  assert.equal(S.parseStrictInt('0', { min: 0, max: 3650 }), 0)
  assert.equal(S.parseStrictInt('-1', { min: 0, max: 3650 }), null)
  const baselineMinTimeout = { ...baseline, approval_timeout_ms: 2000 }
  assert.equal(S.areSettingsDraftsEqual({ ...S.buildSettingsDraftFromConfig(baselineMinTimeout), approval_timeout_ms: ' 2000 ' }, baselineMinTimeout), true)

  // Malformed alias line MUST be dirty
  assert.equal(S.areSettingsDraftsEqual({ ...draft, aliasesText: 'repoA=proj-a\nrepoB=proj-b\ninvalid-line' }, baseline), false)
})

test('computePricingDiff supports A->B->A, float tolerance, builtin resetModels, and custom add/delete symmetry', () => {
  const baseline = {
    usdToCny: 7,
    fxMeta: { source: 'builtin', updatedAt: '', manual: false },
    channelMultipliers: { official: 1, openrouter: 0.9 },
    models: {
      'gemini-4-argon': { provider: 'Google', input: 4, output: 20, cacheRead: 0.2, cacheWrite: 4, note: 'overridden builtin' },
      'gpt-5': { provider: 'OpenAI', input: 5, output: 15, cacheRead: 0.5, cacheWrite: 5, note: 'overridden' },
      'deepseek-v3': { provider: 'DeepSeek', input: 0.28, output: 0.42, cacheRead: 0.028, cacheWrite: 0.28, note: 'synced' },
      'my-custom': { provider: 'Custom', input: 1, output: 2, cacheRead: 0.1, cacheWrite: 1, note: 'mine' },
    },
    modelMeta: {
      'gemini-4-argon': { origin: 'override', isBuiltin: true, defaultValues: { provider: 'Google', input: 4, output: 20, cacheRead: 0.2, cacheWrite: 4, note: 'overridden builtin' } },
      'gpt-5': { origin: 'override', isBuiltin: true, defaultValues: { provider: 'OpenAI', input: 3, output: 10, cacheRead: 0.3, cacheWrite: 3, note: 'official' } },
      'deepseek-v3': { origin: 'synced', isBuiltin: true, defaultValues: { provider: 'DeepSeek', input: 0.27, output: 1.1, cacheRead: 0.07, cacheWrite: 0.27, note: 'builtin' } },
      'my-custom': { origin: 'custom', isBuiltin: false },
    },
  }

  // Exact match (including 7 vs "7.00" and "5.0" vs 5) -> 0 changes
  const sameFormatted = {
    ...baseline,
    usdToCny: '7.00',
    channelMultipliers: { official: '1.0', openrouter: '0.90' },
    models: {
      ...baseline.models,
      'gpt-5': { ...baseline.models['gpt-5'], input: '5.00' },
    },
  }
  const d0 = S.computePricingDiff(sameFormatted, baseline)
  assert.equal(d0.changeCount, 0)
  assert.equal(d0.fxChanged, false)
  assert.deepEqual(Array.from(d0.dirtyModels), [])
  assert.deepEqual(Array.from(d0.dirtyChannels), [])

  // Empty numeric cell MUST count as dirty
  const blankInput = {
    ...baseline,
    models: { ...baseline.models, 'gpt-5': { ...baseline.models['gpt-5'], input: '' } },
  }
  assert.deepEqual(Array.from(S.computePricingDiff(blankInput, baseline).dirtyModels), ['gpt-5'])

  // Clicking reset on an overridden builtin model (even with identical numbers!) classifies into resetModels, NOT dirtyModels
  const resetOverride = {
    ...baseline,
    modelMeta: {
      ...baseline.modelMeta,
      'gemini-4-argon': { ...baseline.modelMeta['gemini-4-argon'], origin: 'builtin' },
    },
  }
  const dReset = S.computePricingDiff(resetOverride, baseline)
  assert.deepEqual(Array.from(dReset.resetModels), ['gemini-4-argon'])
  assert.deepEqual(Array.from(dReset.dirtyModels), [])
  assert.equal(dReset.changeCount, 1)

  // Deleting a baseline custom model marks deleteModels; re-adding with identical values clears diff completely
  const { 'my-custom': _removed, ...withoutCustom } = baseline.models
  const dDel = S.computePricingDiff({ ...baseline, models: withoutCustom }, baseline)
  assert.deepEqual(Array.from(dDel.deleteModels), ['my-custom'])
  const readded = { ...baseline, models: { ...withoutCustom, 'my-custom': { ...baseline.models['my-custom'] } } }
  assert.equal(S.computePricingDiff(readded, baseline).changeCount, 0)

  // Synced builtin model: resetting to builtin goes to resetModels; editing price goes to dirtyModels
  const resetSynced = {
    ...baseline,
    models: { ...baseline.models, 'deepseek-v3': { ...baseline.modelMeta['deepseek-v3'].defaultValues } },
    modelMeta: { ...baseline.modelMeta, 'deepseek-v3': { ...baseline.modelMeta['deepseek-v3'], origin: 'builtin' } },
  }
  const dResetSynced = S.computePricingDiff(resetSynced, baseline)
  assert.deepEqual(Array.from(dResetSynced.resetModels), ['deepseek-v3'])
  assert.deepEqual(Array.from(dResetSynced.dirtyModels), [])

  const editedSynced = {
    ...baseline,
    models: { ...baseline.models, 'deepseek-v3': { ...baseline.models['deepseek-v3'], input: '0.35' } },
  }
  const dEditSynced = S.computePricingDiff(editedSynced, baseline)
  assert.deepEqual(Array.from(dEditSynced.dirtyModels), ['deepseek-v3'])
  assert.deepEqual(Array.from(dEditSynced.resetModels), [])

  // override -> reset to builtin -> type back original override (origin restored to override) clears dirty cleanly
  const resetThenTypedBack = {
    ...baseline,
    models: { ...baseline.models, 'gemini-4-argon': { ...baseline.models['gemini-4-argon'] } },
    modelMeta: { ...baseline.modelMeta, 'gemini-4-argon': { ...baseline.modelMeta['gemini-4-argon'], origin: 'override' } },
  }
  assert.equal(S.computePricingDiff(resetThenTypedBack, baseline).changeCount, 0)
})

test('classifyApiError, formatApiErrorText, and buildProfileEnableCommand guide secondary profiles safely', () => {
  assert.equal(S.buildProfileEnableCommand(''), '')
  assert.equal(S.buildProfileEnableCommand('default'), '')
  assert.equal(S.buildProfileEnableCommand('pm; rm -rf /'), '')
  assert.equal(
    S.buildProfileEnableCommand('pm'),
    'hermes --profile pm plugins install agent-monitor && hermes --profile pm plugins enable agent-monitor'
  )

  const eSec = S.classifyApiError({ status: 404, message: '404: {"detail":"Plugin not found"}' }, '/settings', 'pm')
  assert.equal(eSec.code, '404')
  assert.equal(eSec.profile, 'pm')
  const msgZh = S.formatApiErrorText(eSec, 'zh')
  assert.ok(msgZh.includes('pm') && !msgZh.includes('404') && !msgZh.includes('Plugin not found'))
  const msgEn = S.formatApiErrorText(eSec, 'en')
  assert.ok(msgEn.includes('"pm"') && !msgEn.includes('404') && !msgEn.includes('Plugin not found'))

  const eDef = S.classifyApiError({ status: 404, message: '404' }, '/settings', 'default')
  assert.ok(!S.formatApiErrorText(eDef, 'en').includes('Profile "default"'))
})
