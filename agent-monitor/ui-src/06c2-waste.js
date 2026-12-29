// ---------------------------------------------------------------------------
// Cost Efficiency Diagnostics: Hero Card 4, Expandable Waste Strip, Evidence Badge
// ---------------------------------------------------------------------------
const EVIDENCE_LABEL_KEYS = {
  full: 'evFull',
  partial: 'evPartial',
  none: 'evNone',
}

function EvidenceBadge({ evidence, coverage, lang }) {
  const ev = evidence === 'full' || evidence === 'partial' ? evidence : 'none'
  const label = tr(EVIDENCE_LABEL_KEYS[ev], lang)
  const tip = coverage
    ? tr('evTip', lang, {
        attr: coverage.attributedRuns ?? 0,
        total: coverage.totalRuns ?? 0,
        excl: coverage.excludedProfileRuns ?? 0,
        unres: coverage.unresolvedRuns ?? 0,
      })
    : label
  return jsx('span', {
    className: `am-ev-badge ev-${ev}`,
    title: tip,
    children: label,
  })
}

function CrossProfileBanner({ mode = 'isolation', excludedProfiles, externalLabels, lang, onOpenSettings }) {
  if (mode === 'external') {
    const extList = Array.isArray(externalLabels) && externalLabels.length > 0
      ? externalLabels.join(', ')
      : (Array.isArray(excludedProfiles) && excludedProfiles.length > 0 ? excludedProfiles.join(', ') : 'external')
    return jsx('div', {
      className: 'am-bar am-info-banner',
      children: jsx('span', {
        className: 'am-mono',
        style: { flex: 1, color: 'var(--am-text-2)' },
        children: tr('externalHistoryNotice', lang, { profiles: extList }),
      }),
    })
  }
  const list = Array.isArray(excludedProfiles) && excludedProfiles.length > 0
    ? excludedProfiles.join(', ')
    : 'other'
  return jsxs('div', {
    className: 'am-bar am-warn-banner',
    children: [
      jsx('span', {
        className: 'am-mono am-amber',
        style: { flex: 1 },
        children: tr('crossProfileWarn', lang, { profiles: list }),
      }),
      typeof onOpenSettings === 'function' ? jsx('button', {
        type: 'button',
        className: 'am-btn',
        onClick: onOpenSettings,
        children: tr('openSurfacesBtn', lang),
      }) : null
    ]
  })
}

function OptimizationHintsCard({
  diagnostics,
  diagnosticsState,
  currency,
  fx,
  lang,
  wasteExpanded,
  onToggleExpand,
}) {
  const hasData = Boolean(diagnostics)
  const dedupCost = Number(diagnostics?.dedupHintCostUsd || 0)
  const sharePct = diagnostics?.dedupHintSharePct
  const totalCost = Number(diagnostics?.totalCostUsd || 0)
  const hasShare = sharePct !== null && sharePct !== undefined && totalCost > 0
  const isPartial = Boolean(diagnostics?.crossProfileIncomplete || diagnostics?.externalIncomplete)

  return jsxs('button', {
    type: 'button',
    className: `am-panel am-hint-card${wasteExpanded ? ' is-open' : ''}`,
    'aria-expanded': Boolean(wasteExpanded),
    onClick: onToggleExpand,
    children: [
      jsxs('div', {
        className: 'am-phead',
        children: [
          jsx('div', { className: 'am-ptitle', children: tr('costHintsTitle', lang) }),
          jsxs('div', {
            style: { display: 'inline-flex', alignItems: 'center', gap: 4 },
            children: [
              isPartial ? jsx(EvidenceBadge, { evidence: 'partial', lang }) : null,
              jsx('span', {
                className: 'am-mono',
                children: hasShare
                  ? tr('hintsShareSuffix', lang, { pct: sharePct })
                  : (diagnosticsState?.status === 'loading' && !hasData ? tr('loading', lang) : '0%')
              })
            ]
          })
        ]
      }),
      jsx('div', {
        className: `am-cost-hero ${dedupCost > 0 ? 'am-amber' : ''}`,
        children: hasData ? formatMoney(dedupCost, currency, fx) : '—',
      }),
      jsxs('div', {
        style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
        children: [
          jsx('span', {
            className: 'am-mono',
            children: totalCost > 0
              ? tr(wasteExpanded ? 'hintsCollapseAction' : 'hintsExpandAction', lang)
              : tr('hintsNoSpend', lang)
          })
        ]
      })
    ]
  })
}

// Explicit literal i18n keys for the 4 diagnostic categories (satisfies static dead-key gate)
const WASTE_CATEGORY_META = [
  {
    id: 'rework',
    titleKey: 'wasteReworkTitle',
    tipKey: 'wasteReworkTip',
    accentCls: 'am-amber',
  },
  {
    id: 'anomaly',
    titleKey: 'wasteAnomalyTitle',
    tipKey: 'wasteAnomalyTip',
    accentCls: 'am-red',
  },
  {
    id: 'longSession',
    titleKey: 'wasteLongTitle',
    tipKey: 'wasteLongTip',
    accentCls: 'am-orange',
  },
  {
    id: 'lowCache',
    titleKey: 'wasteLowCacheTitle',
    tipKey: 'wasteLowCacheTip',
    accentCls: 'am-orange',
  },
]

function WasteStrip({
  diagnostics,
  diagnosticsState,
  currency,
  fx,
  lang,
  excludeCron,
  setExcludeCron,
  onRetry,
  jumpToWorkflow,
  jumpToSessionHint,
  openSessionModal,
}) {
  if (diagnosticsState?.status === 'loading' && !diagnostics) {
    return jsx('div', { className: 'am-waste-strip', children: jsx(PanelState, { status: 'loading', compact: true, lang }) })
  }
  if (diagnosticsState?.status === 'error' && !diagnostics) {
    return jsx('div', { className: 'am-waste-strip', children: jsx(PanelState, { status: 'error', compact: true, error: diagnosticsState.error, onRetry, lang }) })
  }
  if (!diagnostics) return null

  const cats = diagnostics.categories || {}
  const cronExcludedCount = diagnostics.cronExcluded?.sessions
    ?? Math.max(Number(cats.lowCache?.cronExcludedSessions || 0), Number(cats.longSession?.cronExcludedSessions || 0))
  const cronExcludedUsd = diagnostics.cronExcluded?.costUsd
    ?? Math.max(Number(cats.lowCache?.cronExcludedCostUsd || 0), Number(cats.longSession?.cronExcludedCostUsd || 0))

  return jsxs('div', {
    className: 'am-waste-strip',
    children: [
      jsxs('div', {
        className: 'am-waste-head',
        children: [
          jsx('span', { className: 'am-mono', children: tr('hintsDedupNote', lang) }),
          jsxs('div', {
            style: { display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
            children: [
              excludeCron && cronExcludedCount > 0 ? jsx('span', {
                className: 'am-mono',
                children: tr('cronExcludedTip', lang, { n: cronExcludedCount, cost: formatMoney(cronExcludedUsd, currency, fx) })
              }) : null,
              jsxs('label', {
                style: { display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--am-text-2)', cursor: 'pointer' },
                children: [
                  jsx('input', {
                    type: 'checkbox',
                    checked: Boolean(excludeCron),
                    onChange: e => {
                      if (typeof setExcludeCron === 'function') setExcludeCron(Boolean(e.target.checked))
                    }
                  }),
                  jsx('span', { children: tr('excludeCronLabel', lang) })
                ]
              })
            ]
          })
        ]
      }),
      jsx('div', {
        className: 'am-waste-grid',
        children: WASTE_CATEGORY_META.map(meta => {
          const item = cats[meta.id] || {}
          const costUsd = Number(item.costUsd || 0)
          const share = item.sharePct !== null && item.sharePct !== undefined ? `${item.sharePct}%` : '—'
          const worst = item.worstTarget || null

          let metaLine = ''
          if (meta.id === 'rework') {
            metaLine = tr('wasteReworkMeta', lang, { tasks: item.affectedTasks || 0, rej: item.totalRejections || 0 })
          } else if (meta.id === 'anomaly') {
            metaLine = tr('wasteAnomalyMeta', lang, { fail: item.failureRuns || 0, blk: item.blockedRuns || 0 })
          } else if (meta.id === 'longSession') {
            metaLine = tr('wasteLongMeta', lang, {
              sess: item.affectedSessions || 0,
              tok: item.avgInputPerCall != null ? formatCount(item.avgInputPerCall) : '—',
            })
          } else {
            const topCh = (item.byChannel || [])[0]
            metaLine = tr('wasteLowCacheMeta', lang, {
              sess: item.affectedSessions || 0,
              ch: topCh ? `${topCh.channel} ${formatMoney(topCh.costUsd, currency, fx)}` : '—',
            })
          }

          const isWorkflowCat = meta.id === 'rework' || meta.id === 'anomaly'
          const handleCardClick = () => {
            if (isWorkflowCat) {
              if (worst && typeof jumpToWorkflow === 'function') {
                jumpToWorkflow({ sourceKey: worst.sourceKey || '', board: worst.board || '', taskId: worst.taskId })
              }
            } else if (typeof jumpToSessionHint === 'function') {
              jumpToSessionHint(meta.id)
            }
          }

          const canClick = isWorkflowCat ? Boolean(worst) : true
          const worstLabel = worst ? sanitizeDisplayTitle(worst.title || worst.taskId || worst.sessionId) : ''

          return jsxs('div', {
            className: `am-waste-seg${canClick ? ' is-clickable' : ''}`,
            role: canClick ? 'button' : undefined,
            tabIndex: canClick ? 0 : undefined,
            title: tr(meta.tipKey, lang),
            onClick: canClick ? handleCardClick : undefined,
            onKeyDown: canClick ? onKeyActivate(handleCardClick) : undefined,
            children: [
              jsxs('div', {
                className: 'am-waste-seg-top',
                children: [
                  jsx('strong', { style: { fontSize: 11 }, children: tr(meta.titleKey, lang) }),
                  jsx(EvidenceBadge, { evidence: item.evidence, lang })
                ]
              }),
              jsxs('div', {
                style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 6 },
                children: [
                  jsx('span', { className: `am-waste-val ${costUsd > 0 ? meta.accentCls : ''}`, children: formatMoney(costUsd, currency, fx) }),
                  jsx('span', { className: 'am-mono', children: share })
                ]
              }),
              jsx('div', { className: 'am-waste-meta', children: metaLine }),
              jsxs('div', {
                className: 'am-waste-foot',
                children: [
                  worst
                    ? jsx('span', {
                        className: 'am-ellipsis',
                        style: { minWidth: 0, flex: 1 },
                        title: worstLabel,
                        children: tr('wasteWorstPrefix', lang, { name: worstLabel })
                      })
                    : jsx('span', { className: 'am-mono', children: '—' }),
                  isWorkflowCat
                    ? (worst ? jsx('span', { style: { color: 'var(--am-accent)', flexShrink: 0 }, children: tr('wasteInspectWorkflowBtn', lang) }) : null)
                    : jsxs('div', {
                        style: { display: 'inline-flex', gap: 4, flexShrink: 0 },
                        children: [
                          worst && typeof openSessionModal === 'function' ? jsx('button', {
                            type: 'button',
                            className: 'am-btn',
                            style: { height: 20, padding: '0 5px', fontSize: 9.5 },
                            onClick: e => {
                              e.stopPropagation()
                              openSessionModal(worst.sessionId, worst.profile)
                            },
                            children: tr('detailBtn', lang)
                          }) : null,
                          jsx('span', { style: { color: 'var(--am-accent)' }, children: tr('wasteFilterSessionsBtn', lang) })
                        ]
                      })
                ]
              })
            ]
          }, meta.id)
        })
      })
    ]
  })
}
