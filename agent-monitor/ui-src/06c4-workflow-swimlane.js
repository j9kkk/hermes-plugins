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
