// ---------------------------------------------------------------------------
// Accessible Modals (Session Detail, Catalog Sync Diff, JSON Import, Unsaved Guard)
// ---------------------------------------------------------------------------
const SyncDiffRow = memo(function SyncDiffRow({ item, checked, disabledLocked, lang, onToggle }) {
  const p = item.proposed || {}
  const c = item.current
  const delta = item.inputDeltaPct
  return jsxs('label', {
    className: 'am-pr-diff-row',
    style: { cursor: disabledLocked ? 'not-allowed' : 'pointer', opacity: disabledLocked ? 0.6 : 1 },
    title: disabledLocked ? tr('prSyncLockedDisabledTip', lang) : undefined,
    children: [
      jsx('input', {
        type: 'checkbox',
        disabled: disabledLocked,
        checked: disabledLocked ? false : checked,
        onChange: e => {
          if (disabledLocked) return
          onToggle(item.key, e.target.checked)
        }
      }),
      jsxs('span', {
        className: 'am-ellipsis',
        style: { display: 'flex', alignItems: 'center', gap: 4 },
        title: item.key,
        children: [
          jsx('strong', { children: item.key }),
          item.isUnmatched ? jsx('span', { className: 'am-chip am-chip-warn', children: tr('prSyncUnmatchedBadge', lang) }) : null,
          item.isUsed && !item.isUnmatched ? jsx('span', { className: 'am-chip am-chip-ok', children: tr('prSyncUsedBadge', lang) }) : null
        ]
      }),
      jsx('span', { className: 'am-chip am-ellipsis', children: item.provider }),
      jsx('span', {
        className: 'am-ellipsis',
        children: c
          ? `$${c.input}/$${c.output} → $${p.input}/$${p.output}`
          : `In $${p.input} · Out $${p.output} · CR $${p.cacheRead}`
      }),
      jsx('span', {
        className: `am-num ${delta != null ? (delta > 0 ? 'am-red' : 'am-green') : ''}`,
        children: delta != null ? `${delta > 0 ? '+' : ''}${delta}%` : (item.locked ? tr('prBadgeOverride', lang) : tr('prSyncNewBadge', lang))
      })
    ]
  })
})

function formatSessionTokenBreakdown(lang, inTok, cacheReadTok, cacheWriteTok, outTok, reasTok) {
  const cachePart = formatCount(cacheReadTok || 0) + (
    Number(cacheWriteTok || 0) > 0
      ? tr('sessCacheWritePart', lang, { writeTok: formatCount(cacheWriteTok) })
      : ''
  )
  const outPart = formatCount(outTok || 0) + (
    Number(reasTok || 0) > 0
      ? tr('sessReasoningSubPart', lang, { reasTok: formatCount(reasTok) })
      : ''
  )
  return tr('sessTokenBreakdown', lang, {
    inTok: formatCount(inTok || 0),
    cacheTok: cachePart,
    outTok: outPart,
  })
}

function SessionDetailModal({
  currency,
  lang,
  fx,
  sessionModal,
  setSessionModal,
  openSessionSafe,
  openSessionModal,
}) {
  const rawData = sessionModal?.data || null
  const isFilteredResponse = rawData?.scope === 'filtered'
  const activeScope = (isFilteredResponse && sessionModal?.viewScope !== 'all') ? 'filtered' : 'all'
  const viewData = (activeScope === 'all' && rawData?.allTime) ? rawData.allTime : rawData
  const modalTitleText = sanitizeDisplayTitle(rawData?.title || '')
  const showSubtitle = Boolean(modalTitleText && modalTitleText !== sessionModal?.sessionId)
  const connList = rawData?.connectorCalls || []
  const connTotal = Number(rawData?.totalConnectorCalls ?? connList.length)
  const anomalyCount = Number(viewData?.reasoningAnomalyCount || 0)
  const taskRows = viewData?.tasks || []
  const totalTaskRows = Number(viewData?.totalTaskRows ?? taskRows.length)
  const setModalScope = (nextScope) => {
    if (typeof setSessionModal === 'function') {
      setSessionModal(prev => (prev ? { ...prev, viewScope: nextScope } : prev))
    }
  }

  return jsx(DialogShell, {
    open: Boolean(sessionModal),
    onClose: () => setSessionModal(null),
    titleId: 'am-session-modal-title',
    children: sessionModal ? jsxs(React.Fragment, {
      children: [
        jsxs('div', {
          style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingBottom: 10, marginBottom: 10, borderBottom: '1px solid var(--am-border)' },
          children: [
            jsxs('div', {
              style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexWrap: 'wrap' },
              children: [
                jsx('strong', { id: 'am-session-modal-title', className: 'am-mono am-ellipsis', children: `${tr('sessionDetailTitle', lang)} · ${sessionModal.sessionId}` }),
                sessionModal.agent ? jsx('span', { className: 'am-chip', children: extractProfileParam(sessionModal.agent) || sessionModal.agent }) : null,
                isFilteredResponse && rawData?.windowClipped ? jsxs('div', {
                  className: 'am-ftabs',
                  role: 'tablist',
                  children: [
                    jsx('button', {
                      type: 'button',
                      role: 'tab',
                      'aria-selected': activeScope === 'filtered',
                      className: activeScope === 'filtered' ? 'active' : '',
                      onClick: () => setModalScope('filtered'),
                      children: tr('sessScopeFiltered', lang),
                    }, 'filtered'),
                    jsx('button', {
                      type: 'button',
                      role: 'tab',
                      'aria-selected': activeScope === 'all',
                      className: activeScope === 'all' ? 'active' : '',
                      onClick: () => setModalScope('all'),
                      children: tr('sessScopeAllTime', lang),
                    }, 'all'),
                  ]
                }) : (rawData ? jsx('span', { className: 'am-chip', children: tr(activeScope === 'filtered' ? 'sessScopeFiltered' : 'sessScopeAllTime', lang) }) : null)
              ]
            }),
            jsxs('div', {
              style: { display: 'flex', gap: 6, flexShrink: 0 },
              children: [
                jsx('button', { type: 'button', className: 'am-btn active', onClick: () => openSessionSafe(sessionModal.sessionId, sessionModal.agent), children: tr('openInHermes', lang) }),
                jsx('button', { type: 'button', className: 'am-btn', onClick: () => setSessionModal(null), children: tr('closeBtn', lang) })
              ]
            })
          ]
        }),
        sessionModal.loading
          ? jsx(PanelState, { status: 'loading', compact: true, lang })
          : sessionModal.error
            ? jsx(PanelState, { status: 'error', compact: true, error: sessionModal.error, onRetry: () => openSessionModal(sessionModal.sessionId, sessionModal.agent, sessionModal.opts), lang })
            : jsxs('div', {
                style: { display: 'flex', flexDirection: 'column', gap: 10 },
                children: [
                  showSubtitle ? jsx('div', { className: 'am-ellipsis', style: { fontSize: 12, fontWeight: 600, color: 'var(--am-text)' }, title: modalTitleText, children: modalTitleText }) : null,
                  sessionModal.opts?.contextNote === 'workflow' ? jsx('div', {
                    className: 'am-bar am-info-banner',
                    children: jsx('span', { className: 'am-mono', style: { color: 'var(--am-text-2)' }, children: tr('sessWorkflowScopeNote', lang) })
                  }) : null,
                  jsxs('div', {
                    className: 'am-bar',
                    style: { flexWrap: 'wrap' },
                    children: [
                      jsx('span', { className: 'am-mono', children: jsxs(React.Fragment, { children: [tr('directCost', lang) + ' ', jsx('strong', { className: 'am-orange', children: formatMoney(viewData?.totalCostUsd, currency, fx) })] }) }),
                      jsx('span', {
                        className: 'am-mono',
                        children: jsxs(React.Fragment, {
                          children: [
                            tr('totalTokens', lang) + ' ',
                            jsx('strong', { children: formatCount(viewData?.totalTokens || 0, { unit: 'tok' }) }),
                            ` (${formatCount(viewData?.totalApiCalls || 0)}c · ${formatSessionTokenBreakdown(
                              lang,
                              viewData?.totalInputTokens,
                              viewData?.totalCacheReadTokens,
                              viewData?.totalCacheWriteTokens,
                              viewData?.totalOutputTokens,
                              viewData?.totalReasoningTokens
                            )})`
                          ]
                        })
                      }),
                      jsx('span', {
                        className: 'am-mono',
                        title: tr('cacheSavingsEstTip', lang),
                        children: jsxs(React.Fragment, { children: [tr('cacheSaved', lang) + ' ', jsx('strong', { className: 'am-green', children: formatMoney(viewData?.totalCacheSavingsUsd, currency, fx) })] })
                      }),
                      anomalyCount > 0 ? jsx('span', {
                        className: 'am-chip am-chip-warn',
                        title: tr('sessReasoningAnomalyTip', lang),
                        children: tr('sessReasoningAnomalyBadge', lang),
                      }) : null
                    ]
                  }),
                  jsxs('div', {
                    className: 'am-modal-grid',
                    children: [
                      jsxs('div', {
                        className: 'am-panel',
                        style: { maxHeight: 320 },
                        children: [
                          jsx('div', {
                            className: 'am-ptitle',
                            style: { marginBottom: 6 },
                            children: `${tr('modelCallsTitle', lang)} (${tr('sessGroupsCallsMeta', lang, {
                              groups: totalTaskRows > taskRows.length ? `${taskRows.length}/${totalTaskRows}` : totalTaskRows,
                              calls: formatCount(viewData?.totalApiCalls || 0),
                            })})`
                          }),
                          jsx('div', {
                            className: 'am-scroll',
                            style: { fontFamily: 'var(--am-mono)', fontSize: 10 },
                            children: taskRows.length > 0
                              ? taskRows.map(t => {
                                  const isAux = t.recordKind === 'aux' || Boolean(t.taskTag)
                                  const kindTag = isAux ? `aux:${t.taskTag || 'aux'}` : tr('sessMainLoopTag', lang)
                                  const strippedTitle = isAux
                                    ? String(t.title || '').replace(/^\[aux:[^\]]+\]\s*/i, '')
                                    : String(t.title || '')
                                  const cleanRowTitle = sanitizeDisplayTitle(strippedTitle)
                                  return jsxs('div', {
                                    style: { display: 'flex', flexDirection: 'column', gap: 2, padding: '4px 0', borderBottom: '1px solid var(--am-row-divider)' },
                                    children: [
                                      jsxs('div', {
                                        style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
                                        children: [
                                          jsxs('span', {
                                            className: 'am-ellipsis',
                                            style: { display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0 },
                                            children: [
                                              jsx('span', { className: 'am-chip', style: { flexShrink: 0 }, children: kindTag }),
                                              t.reasoningAnomaly ? jsx('span', { className: 'am-chip am-chip-warn', style: { flexShrink: 0 }, title: tr('sessReasoningAnomalyTip', lang), children: tr('sessReasoningAnomalyBadge', lang) }) : null,
                                              jsx('span', { className: 'am-ellipsis', children: `${fmtTime(t.ts, true)} [${t.canonicalModel || t.model}] ${cleanRowTitle}` })
                                            ]
                                          }),
                                          jsx('span', { className: 'am-orange', style: { flexShrink: 0, whiteSpace: 'nowrap' }, children: `${formatMoney(t.costUsd, currency, fx)} · ${formatCount(t.tokens, { unit: 'tok' })}` })
                                        ]
                                      }),
                                      jsxs('div', {
                                        style: { display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 9, color: 'var(--am-text-dim)' },
                                        children: [
                                          jsx('span', { className: 'am-ellipsis', children: t.detail || '' }),
                                          jsx('span', {
                                            style: { flexShrink: 0, whiteSpace: 'nowrap' },
                                            children: formatSessionTokenBreakdown(
                                              lang,
                                              t.inputTokens,
                                              t.cacheReadTokens,
                                              t.cacheWriteTokens,
                                              t.outputTokens,
                                              t.reasoningTokens
                                            )
                                          })
                                        ]
                                      })
                                    ]
                                  }, t.id)
                                })
                              : jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('noModelCalls', lang), lang })
                          })
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-panel',
                        style: { maxHeight: 320 },
                        children: [
                          jsx('div', { className: 'am-ptitle', style: { marginBottom: 6 }, children: `${tr('toolsTitle', lang)} (${connList.length}${connTotal > connList.length ? ` / ${connTotal}` : ''})` }),
                          jsx('div', {
                            className: 'am-scroll',
                            style: { fontFamily: 'var(--am-mono)', fontSize: 10 },
                            children: connList.length > 0
                              ? connList.map(c => {
                                  const isErr = c.ok === 0 || c.ok === false
                                  return jsxs('div', {
                                    style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, padding: '3px 0', borderBottom: '1px solid var(--am-row-divider)' },
                                    children: [
                                      jsx('span', { className: 'am-ellipsis', children: `${fmtTime(c.ts, true)} · ${c.connector} · ${c.action}` }),
                                      jsxs('span', {
                                        className: 'am-mono',
                                        style: { display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 },
                                        children: [
                                          isErr ? jsx('span', { className: 'am-chip am-chip-err', children: tr('sessToolDeniedTag', lang) }) : null,
                                          `×${c.call_count || 1}`
                                        ]
                                      })
                                    ]
                                  }, c.id)
                                })
                              : jsx(PanelState, { status: 'empty', compact: true, emptyText: tr('noToolCalls', lang), lang })
                          })
                        ]
                      })
                    ]
                  })
                ]
              })
      ]
    }) : null
  })
}

function CatalogSyncModal({
  lang,
  pricingCfg,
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
}) {
  return jsx(DialogShell, {
    open: syncModalOpen,
    onClose: () => setSyncModalOpen(false),
    titleId: 'am-sync-modal-title',
    children: syncModalOpen ? jsxs(React.Fragment, {
      children: [
        jsxs('div', {
          style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 },
          children: [
            jsx('div', { id: 'am-sync-modal-title', className: 'am-ptitle', children: tr('prSyncModalTitle', lang) }),
            jsx('button', { type: 'button', className: 'am-btn', onClick: () => setSyncModalOpen(false), children: tr('closeBtn', lang) })
          ]
        }),
        jsxs('div', {
          style: { display: 'flex', flexDirection: 'column', gap: 10 },
          children: [
            jsxs('div', {
              className: 'am-field',
              children: [
                jsx('label', { className: 'am-field-label', children: tr('prSyncSourceLabel', lang) }),
                jsx('div', {
                  className: 'am-pr-src-grid',
                  role: 'radiogroup',
                  'aria-label': tr('prSyncSourceLabel', lang),
                  children: [
                    ['hermes_cache', tr('prSrcHermesCache', lang), pricingCfg?.localCache?.available ? tr('prSrcHermesCacheAvail', lang, { ts: (pricingCfg.localCache.updatedAt || '').slice(0, 16).replace('T', ' ') }) : tr('prSrcHermesCacheMissing', lang)],
                    ['models_dev', tr('prSrcModelsDev', lang), 'https://models.dev/api.json'],
                    ['openrouter', tr('prSrcOpenRouter', lang), 'https://openrouter.ai/api/v1/models'],
                    ['litellm', tr('prSrcLiteLLM', lang), 'BerriAI/litellm model_prices_and_context_window.json'],
                    ['custom_url', tr('prSrcCustomUrl', lang), tr('prCustomUrlPh', lang)],
                  ].map(([sid, title, desc]) =>
                    jsxs('button', {
                      type: 'button',
                      role: 'radio',
                      'aria-checked': syncSource === sid,
                      className: `am-radio-card ${syncSource === sid ? 'active' : ''}`,
                      onClick: () => {
                        setSyncSource(sid)
                        setSyncPreview(null)
                        setSyncSelected(new Set())
                        setSyncOverwriteLocked(false)
                        setSyncErr('')
                      },
                      children: [
                        jsx('strong', { children: title }),
                        jsx('span', { className: 'am-ellipsis', children: desc })
                      ]
                    }, sid)
                  )
                })
              ]
            }),
            syncSource === 'custom_url' ? jsx('input', {
              className: 'am-field-input',
              'aria-label': tr('prSrcCustomUrl', lang),
              placeholder: tr('prCustomUrlPh', lang),
              value: syncCustomUrl,
              onChange: e => {
                setSyncCustomUrl(e.target.value)
                setSyncPreview(null)
                setSyncSelected(new Set())
                setSyncOverwriteLocked(false)
              }
            }) : null,
            pricingChangeCount > 0 ? jsxs('div', {
              className: 'am-bar am-warn-banner',
              children: [
                jsx('span', { className: 'am-mono am-amber', children: tr('prSyncDirtyWarn', lang, { n: pricingChangeCount }) }),
                jsx('button', { type: 'button', className: 'am-btn', onClick: handleDiscardPricing, children: tr('prDiscardChanges', lang) })
              ]
            }) : null,
            jsxs('div', {
              style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
              children: [
                jsx('button', {
                  type: 'button',
                  className: 'am-btn active',
                  disabled: syncLoading || (syncSource === 'custom_url' && !syncCustomUrl.trim()),
                  onClick: handlePreviewCatalogSync,
                  children: syncLoading ? tr('prSyncPreviewing', lang) : tr('prSyncPreviewBtn', lang)
                }),
                syncPreview?.diff?.summary ? jsx('span', {
                  className: 'am-mono',
                  children: tr('prSyncSummary', lang, {
                    fetched: syncPreview.diff.summary.fetchedCount,
                    updated: syncPreview.diff.summary.updatedCount,
                    added: syncPreview.diff.summary.addedCount,
                    locked: syncPreview.diff.summary.lockedCount,
                    unchanged: syncPreview.diff.summary.unchangedCount,
                  })
                }) : null
              ]
            }),
            syncErr ? jsx('div', {
              className: 'am-bar am-offline',
              children: jsx('span', { className: 'am-mono am-red', children: syncErr })
            }) : null,
            syncPreview?.diff ? (() => {
              const diff = syncPreview.diff
              const tabItems = syncDiffTab === 'updated'
                ? (diff.updated || [])
                : (syncDiffTab === 'added' ? (diff.added || []) : (diff.lockedByUser || []))
              const dq = syncDiffSearch.trim().toLowerCase()
              const shownItems = dq
                ? tabItems.filter(it => `${it.key} ${it.provider}`.toLowerCase().includes(dq))
                : tabItems
              const visibleItems = shownItems.slice(0, syncVisibleLimit)
              const remainingCount = Math.max(0, shownItems.length - visibleItems.length)
              return jsxs('div', {
                style: { display: 'flex', flexDirection: 'column', gap: 8 },
                children: [
                  jsxs('div', {
                    style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
                    children: [
                      jsx('div', {
                        className: 'am-ftabs',
                        role: 'tablist',
                        children: [
                          ['updated', tr('prSyncTabUpdated', lang, { n: (diff.updated || []).length })],
                          ['added', tr('prSyncTabAdded', lang, { n: (diff.added || []).length })],
                          ['locked', tr('prSyncTabLocked', lang, { n: (diff.lockedByUser || []).length })],
                        ].map(([tid, label]) =>
                          jsx('button', {
                            type: 'button',
                            role: 'tab',
                            'aria-selected': syncDiffTab === tid,
                            className: syncDiffTab === tid ? 'active' : '',
                            onClick: () => setSyncDiffTab(tid),
                            children: label
                          }, tid)
                        )
                      }),
                      jsxs('div', {
                        style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
                        children: [
                          jsx('input', {
                            className: 'am-input',
                            style: { width: 170 },
                            'aria-label': tr('prSyncSearchPh', lang),
                            placeholder: tr('prSyncSearchPh', lang),
                            value: syncDiffSearch,
                            onChange: e => setSyncDiffSearch(e.target.value)
                          }),
                          jsx('button', {
                            type: 'button',
                            className: 'am-btn',
                            disabled: syncDiffTab === 'locked' && !syncOverwriteLocked,
                            onClick: () => setSyncSelected(prev => {
                              const next = new Set(prev)
                              shownItems.forEach(it => {
                                if (!it.locked || syncOverwriteLocked) next.add(it.key)
                              })
                              return next
                            }),
                            children: tr('prSyncSelectVisible', lang)
                          }),
                          jsx('button', {
                            type: 'button',
                            className: 'am-btn',
                            onClick: () => setSyncSelected(new Set()),
                            children: tr('prSyncClearSelection', lang)
                          })
                        ]
                      })
                    ]
                  }),
                  jsxs('div', {
                    className: 'am-pr-diff-list',
                    children: shownItems.length === 0
                      ? [jsx('div', { className: 'am-state-box compact', children: jsx('span', { className: 'am-mono', children: tr('prSyncNoItems', lang) }) }, 'diff-empty')]
                      : [
                          ...visibleItems.map(it =>
                            jsx(SyncDiffRow, {
                              item: it,
                              checked: syncSelected.has(it.key),
                              disabledLocked: Boolean(it.locked && !syncOverwriteLocked),
                              lang,
                              onToggle: handleToggleSyncSelect,
                            }, it.key)
                          ),
                          remainingCount > 0 ? jsxs('div', {
                            style: { display: 'flex', justifyContent: 'center', gap: 8, padding: '8px 10px', borderTop: '1px solid var(--am-row-divider)' },
                            children: [
                              jsx('button', {
                                type: 'button',
                                className: 'am-btn',
                                onClick: () => setSyncVisibleLimit(prev => prev + SYNC_DIFF_PAGE_SIZE),
                                children: tr('prSyncShowMore', lang, { n: Math.min(SYNC_DIFF_PAGE_SIZE, remainingCount), remaining: remainingCount })
                              }),
                              jsx('button', {
                                type: 'button',
                                className: 'am-btn',
                                onClick: () => setSyncVisibleLimit(shownItems.length),
                                children: tr('prSyncShowAll', lang, { total: shownItems.length })
                              })
                            ]
                          }, 'diff-more') : null
                        ]
                  }),
                  jsxs('div', {
                    style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
                    children: [
                      jsxs('label', {
                        style: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--am-text-2)', cursor: 'pointer' },
                        children: [
                          jsx('input', {
                            type: 'checkbox',
                            checked: syncOverwriteLocked,
                            onChange: e => {
                              const on = e.target.checked
                              setSyncOverwriteLocked(on)
                              const lockedKeys = (diff.lockedByUser || []).map(x => x.key)
                              setSyncSelected(prev => {
                                const next = new Set(prev)
                                lockedKeys.forEach(k => {
                                  if (on) next.add(k)
                                  else next.delete(k)
                                })
                                return next
                              })
                            }
                          }),
                          jsx('span', { children: tr('prSyncOverwriteLocked', lang) })
                        ]
                      }),
                      jsxs('div', {
                        style: { display: 'flex', gap: 6 },
                        children: [
                          jsx('button', { type: 'button', className: 'am-btn', onClick: () => setSyncModalOpen(false), children: tr('prCancelBtn', lang) }),
                          jsx('button', {
                            type: 'button',
                            className: 'am-btn active',
                            disabled: syncApplying || syncSelected.size === 0 || pricingChangeCount > 0,
                            onClick: handleApplyCatalogSync,
                            children: syncApplying ? tr('prSyncApplying', lang) : tr('prSyncApplyBtn', lang, { n: syncSelected.size })
                          })
                        ]
                      })
                    ]
                  })
                ]
              })
            })() : null
          ]
        })
      ]
    }) : null
  })
}

function PricingImportModal({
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
}) {
  return jsx(DialogShell, {
    open: importModalOpen,
    onClose: () => setImportModalOpen(false),
    titleId: 'am-import-modal-title',
    widthStyle: 'min(640px, 100%)',
    children: importModalOpen ? jsxs(React.Fragment, {
      children: [
        jsxs('div', {
          style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 },
          children: [
            jsx('div', { id: 'am-import-modal-title', className: 'am-ptitle', children: tr('prImportModalTitle', lang) }),
            jsx('button', { type: 'button', className: 'am-btn', onClick: () => setImportModalOpen(false), children: tr('closeBtn', lang) })
          ]
        }),
        jsxs('div', {
          style: { display: 'flex', flexDirection: 'column', gap: 10 },
          children: [
            jsx('div', { className: 'am-mono', children: tr('prImportHint', lang) }),
            jsxs('div', {
              style: { display: 'flex', alignItems: 'center', gap: 8 },
              children: [
                jsx('input', {
                  ref: importFileRef,
                  type: 'file',
                  accept: '.json,application/json',
                  style: { display: 'none' },
                  onChange: e => {
                    const file = e.target.files?.[0]
                    if (!file) return
                    const MAX_IMPORT_BYTES = 2 * 1024 * 1024
                    if (file.size > MAX_IMPORT_BYTES) {
                      setImportErr(tr('prImportErrSize', lang))
                      e.target.value = ''
                      return
                    }
                    const reader = new FileReader()
                    reader.onload = () => {
                      setImportText(String(reader.result || ''))
                      setImportErr('')
                    }
                    reader.onerror = () => {
                      setImportErr(tr('prImportErrRead', lang))
                    }
                    reader.readAsText(file)
                    e.target.value = ''
                  }
                }),
                jsx('button', {
                  type: 'button',
                  className: 'am-btn',
                  onClick: () => importFileRef.current?.click(),
                  children: tr('prImportChooseFile', lang)
                })
              ]
            }),
            jsx('textarea', {
              className: 'am-textarea',
              style: { minHeight: 180 },
              spellCheck: false,
              'aria-label': tr('prImportModalTitle', lang),
              placeholder: '{"schemaVersion": 2, "usdToCny": 7, ...}',
              value: importText,
              onChange: e => {
                setImportText(e.target.value)
                setImportErr('')
              }
            }),
            importErr ? jsx('div', {
              className: 'am-bar am-offline',
              children: jsx('span', { className: 'am-mono am-red', children: importErr })
            }) : null,
            jsxs('div', {
              style: { display: 'flex', justifyContent: 'flex-end', gap: 6 },
              children: [
                jsx('button', { type: 'button', className: 'am-btn', onClick: () => setImportModalOpen(false), children: tr('prCancelBtn', lang) }),
                jsx('button', {
                  type: 'button',
                  className: 'am-btn active',
                  disabled: importBusy || !importText.trim(),
                  onClick: handleImportPricing,
                  children: tr('prImportApplyBtn', lang)
                })
              ]
            })
          ]
        })
      ]
    }) : null
  })
}

function UnsavedNavModal({
  lang,
  pendingNavAction,
  setPendingNavAction,
  confirmPendingNavAction,
}) {
  return jsx(DialogShell, {
    open: Boolean(pendingNavAction),
    onClose: () => setPendingNavAction(null),
    titleId: 'am-unsaved-nav-title',
    widthStyle: 'min(440px, 100%)',
    children: pendingNavAction ? jsxs('div', {
      style: { display: 'flex', flexDirection: 'column', gap: 12 },
      children: [
        jsx('div', { id: 'am-unsaved-nav-title', className: 'am-ptitle', children: tr('unsavedNavTitle', lang) }),
        jsx('div', { className: 'am-mono', style: { color: 'var(--am-text-2)', lineHeight: 1.5 }, children: tr('unsavedNavMsg', lang) }),
        jsxs('div', {
          style: { display: 'flex', justifyContent: 'flex-end', gap: 8 },
          children: [
            jsx('button', { type: 'button', className: 'am-btn active', onClick: () => setPendingNavAction(null), children: tr('unsavedNavStay', lang) }),
            jsx('button', {
              type: 'button',
              className: 'am-btn',
              style: { borderColor: 'var(--am-red-border)', color: 'var(--am-red)', background: 'var(--am-red-soft)' },
              onClick: confirmPendingNavAction,
              children: tr('unsavedNavLeave', lang)
            })
          ]
        })
      ]
    }) : null
  })
}
