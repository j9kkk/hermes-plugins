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
