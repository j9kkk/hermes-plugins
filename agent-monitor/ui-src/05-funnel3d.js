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
