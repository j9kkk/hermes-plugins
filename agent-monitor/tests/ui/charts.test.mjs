import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const UI_SRC_DIR = path.join(ROOT, 'ui-src')

function loadChartHelpers() {
  const src = fs.readFileSync(path.join(UI_SRC_DIR, '04-charts.js'), 'utf8')
  const sandbox = {
    React: { Fragment: 'Fragment' },
    memo: (c) => c,
    useRef: (v) => ({ current: v }),
    useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
    useEffect: () => {},
    useLayoutEffect: () => {},
    useCallback: (f) => f,
    useMemo: (f) => f(),
    useValue: () => null,
    jsx: () => null,
    jsxs: () => null,
    $lang: { get: () => 'en' },
    $chartTip: { get: () => null },
    $pinnedChartTip: { get: () => null },
    setSharedChartTip: () => {},
    tr: (k) => k,
    formatCount: String,
    formatMoney: String,
    formatLatency: String,
    getProviderColor: () => '#4c9aff',
    DEFAULT_USD_TO_CNY: 7,
    measureFixedFrame: () => ({ originX: 0, originY: 0, scaleX: 1, scaleY: 1, vpBounds: { left: 0, top: 0, right: 1280, bottom: 800, width: 1280, height: 800 }, rootBounds: null }),
    computeFixedTooltipPos: () => ({ left: 0, top: 0 }),
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    __exports: null,
  }
  vm.runInNewContext(
    `${src}\n__exports = { niceStep, niceAxisTicks, niceAlignedAxis, fmtAxisTime, fmtBucketRange, pickTickIndices, resolveBucketMs };`,
    sandbox
  )
  return sandbox.__exports
}

const C = loadChartHelpers()

test('niceStep selects human-friendly tick increments', () => {
  assert.equal(C.niceStep(0.8), 1)
  assert.equal(C.niceStep(1.4), 2)
  assert.equal(C.niceStep(2.3), 2.5)
  assert.equal(C.niceStep(4.2), 5)
  assert.equal(C.niceStep(8.5), 10)
  assert.equal(C.niceStep(0.3, true), 1)
  assert.equal(C.niceStep(2.3, true), 3)
  assert.equal(C.niceStep(0), 1)
  assert.equal(C.niceStep(Number.NaN), 1)
})

test('niceAxisTicks generates monotonic ticks covering rawMax', () => {
  const res = C.niceAxisTicks(17, 4, true)
  assert.equal(res.ticks[0], 0)
  assert.ok(res.max >= 17)
  assert.equal(res.ticks[res.ticks.length - 1], res.max)
  for (let i = 1; i < res.ticks.length; i++) {
    assert.ok(res.ticks[i] > res.ticks[i - 1])
  }

  const zeroRes = C.niceAxisTicks(0, 4, false)
  assert.ok(zeroRes.max > 0)
  assert.ok(zeroRes.ticks.length >= 2)
})

test('niceAlignedAxis produces exactly intervalCount + 1 aligned ticks', () => {
  const aligned = C.niceAlignedAxis(123.4, 4)
  assert.equal(aligned.ticks.length, 5)
  assert.equal(aligned.ticks[0], 0)
  assert.ok(aligned.max >= 123.4)
  assert.equal(aligned.ticks[4], aligned.max)
})

test('fmtAxisTime and fmtBucketRange handle valid ranges and guard invalid timestamps', () => {
  assert.equal(C.fmtAxisTime(null, 60_000, 'live'), '')
  assert.equal(C.fmtAxisTime('invalid-date', 60_000, 'live'), '')
  assert.equal(C.fmtAxisTime(Number.NaN, 3600_000, '24h'), '')

  assert.equal(C.fmtBucketRange(null, 60_000, 'live'), '—')
  assert.equal(C.fmtBucketRange('invalid-date', 60_000, 'live'), '—')
  assert.equal(C.fmtBucketRange(Number.NaN, 60_000, '24h'), '—')

  const ts = new Date(2026, 4, 10, 14, 30, 15).getTime()
  assert.equal(C.fmtAxisTime(ts, 10_000, 'live'), '14:30:15')
  assert.equal(C.fmtAxisTime(ts, 3600_000, '24h'), '14:30')
  assert.equal(C.fmtAxisTime(ts, 86_400_000, '30d'), '05-10')

  const liveBucket = C.fmtBucketRange(ts, 10_000, 'live')
  assert.equal(liveBucket, '14:30:15 – 14:30:25')

  const dayBucket = C.fmtBucketRange(new Date(2026, 4, 10, 0, 0, 0).getTime(), 86_400_000, '30d')
  assert.equal(dayBucket, '2026-05-10')
})

test('pickTickIndices returns bounded sorted unique indices including endpoints', () => {
  assert.deepEqual(Array.from(C.pickTickIndices(0, 5)), [])
  assert.deepEqual(Array.from(C.pickTickIndices(1, 5)), [0])
  assert.deepEqual(Array.from(C.pickTickIndices(2, 5)), [0, 1])
  const picks = Array.from(C.pickTickIndices(30, 5))
  assert.equal(picks[0], 0)
  assert.equal(picks[picks.length - 1], 29)
  assert.ok(picks.length <= 5)
  assert.deepEqual(picks, Array.from(new Set(picks)).sort((a, b) => a - b))
})
