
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
