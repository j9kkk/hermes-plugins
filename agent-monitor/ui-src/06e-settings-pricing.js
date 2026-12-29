// ---------------------------------------------------------------------------
// Memoized Pricing Table Row & Sync Diff Row (Scalable for 2,000+ Models)
// ---------------------------------------------------------------------------
const PricingModelRow = memo(function PricingModelRow({
  mk,
  model,
  meta,
  usage,
  isDirty,
  provider,
  currency,
  effectiveFx,
  showCnySub,
  themeMode,
  lang,
  onFieldChange,
  onResetModel,
  onDeleteModel,
  onOpenExternal,
}) {
  const rowCls = [
    isDirty ? 'am-pr-row-dirty' : '',
    meta.origin === 'override' ? 'am-pr-row-override' : '',
    meta.origin === 'custom' ? 'am-pr-row-custom' : '',
    meta.origin === 'synced' ? 'am-pr-row-synced' : '',
  ].filter(Boolean).join(' ')
  const tiersTip = meta.hasTiers && meta.tiers?.length
    ? tr('prTieredTip', lang, {
        tiers: meta.tiers.map(t => `${t.effectiveFrom}: $${t.input}/$${t.output}`).join(' → ')
      })
    : ''
  const safeUrl = isSafeHttpsUrl(meta.sourceUrl || model.sourceUrl) ? (meta.sourceUrl || model.sourceUrl).trim() : ''
  const canReset = Boolean(meta.isBuiltin && (meta.origin !== 'builtin' || isDirty))
  const canDelete = !meta.isBuiltin

  return jsxs('tr', {
    className: rowCls,
    children: [
      jsx('td', {
        children: jsxs('div', {
          className: 'am-pr-model-cell',
          children: [
            jsx('strong', { children: mk }),
            isDirty ? jsx('span', { className: 'am-chip am-chip-warn', children: tr('prBadgeDirty', lang) }) : null,
            !isDirty && meta.origin === 'override' ? jsx('span', { className: 'am-chip', style: { borderColor: 'var(--am-accent-border)', color: 'var(--am-accent)' }, children: tr('prBadgeOverride', lang) }) : null,
            !isDirty && meta.origin === 'custom' ? jsx('span', { className: 'am-chip', children: tr('prBadgeCustom', lang) }) : null,
            !isDirty && meta.origin === 'synced' ? jsx('span', { className: 'am-chip am-chip-ok', title: meta.syncedFrom || '', children: tr('prBadgeSynced', lang) }) : null,
            meta.hasTiers ? jsx('span', { className: 'am-chip am-chip-warn', title: tiersTip, children: tr('prBadgeTiered', lang) }) : null,
            safeUrl ? jsx('a', {
              className: 'am-pr-ext-link',
              href: safeUrl,
              target: '_blank',
              rel: 'noopener noreferrer',
              onClick: onOpenExternal ? (e => onOpenExternal(e, safeUrl)) : undefined,
              title: `${tr('prOfficialLinkTip', lang)} (${safeUrl})`,
              'aria-label': `${mk} ${tr('prOfficialLinkTip', lang)}`,
              children: '↗'
            }) : null
          ]
        })
      }),
      jsx('td', {
        children: jsx('span', {
          className: 'am-chip',
          style: { borderColor: `color-mix(in srgb, ${getProviderColor(provider, themeMode)} 42%, var(--am-border))` },
          children: provider
        })
      }),
      jsx('td', {
        className: 'am-num',
        children: usage
          ? jsxs('div', {
              className: 'am-pr-cell-stack',
              children: [
                jsx('span', { className: 'am-orange', style: { fontWeight: 600 }, children: formatMoney(usage.costUsd, currency, effectiveFx) }),
                jsx('span', { className: 'am-pr-cny-sub', children: `${formatCount(usage.calls)}c · ${formatCount(usage.tokens, { unit: 'tok' })}` })
              ]
            })
          : jsx('span', { className: 'am-mono', children: '—' })
      }),
      ...['input', 'output', 'cacheRead', 'cacheWrite'].map(field =>
        jsx('td', {
          className: 'am-num',
          children: jsxs('div', {
            className: 'am-pr-cell-stack',
            children: [
              jsx('input', {
                className: `am-rinput ${isDirty ? 'is-dirty' : ''}`,
                type: 'number',
                min: '0',
                step: field === 'cacheRead' ? '0.001' : '0.01',
                'aria-label': `${mk} ${field}`,
                title: `${mk} · ${field} (${formatCnyPreview(model[field], effectiveFx)}/1M)`,
                value: model[field],
                onChange: e => onFieldChange(mk, field, e.target.value),
              }),
              showCnySub ? jsx('span', { className: 'am-pr-cny-sub', children: `≈ ${formatCnyPreview(model[field], effectiveFx)}` }) : null
            ]
          })
        }, field)
      ),
      jsx('td', {
        className: 'am-mono am-cell-title',
        title: model.note || '',
        children: model.note || ''
      }),
      jsx('td', {
        className: 'am-num',
        children: jsxs('div', {
          style: { display: 'inline-flex', gap: 4 },
          children: [
            canReset ? jsx('button', {
              type: 'button',
              className: 'am-pr-row-act',
              title: tr('prRowResetTip', lang),
              'aria-label': `${tr('prRowResetTip', lang)} (${mk})`,
              onClick: () => onResetModel(mk),
              children: '↺'
            }) : null,
            canDelete ? jsx('button', {
              type: 'button',
              className: 'am-pr-row-act danger',
              title: tr('prRowDeleteTip', lang),
              'aria-label': `${tr('prRowDeleteTip', lang)} (${mk})`,
              onClick: () => onDeleteModel(mk),
              children: '✕'
            }) : null
          ]
        })
      })
    ]
  })
})

// ---------------------------------------------------------------------------
// Settings Tab: Model Pricing, Channel Multipliers & FX Rate
// ---------------------------------------------------------------------------
function SettingsPricingTab({
  currency,
  lang,
  themeMode,
  pricingState,
  pricingCfg,
  setPricingCfg,
  pricingDiff,
  pricingEdits,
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
}) {
  const activeDiff = pricingDiff || pricingEdits || { fxChanged: false, dirtyModels: [], resetModels: [], deleteModels: [], dirtyChannels: [], deleteChannels: [] }
  return (
  pricingState.status === 'error' && !pricingCfg
    ? jsx(PanelState, { status: 'error', error: pricingState.error, onRetry: () => loadSettings({ force: true }), lang })
    : !pricingCfg
      ? jsx(PanelState, { status: 'loading', lang })
      : (() => {
          const effectiveFx = Number(pricingCfg.usdToCny) > 0 ? Number(pricingCfg.usdToCny) : DEFAULT_USD_TO_CNY
          const defaultFx = Number(pricingCfg.defaultUsdToCny || DEFAULT_USD_TO_CNY)
          const fxMeta = pricingCfg.fxMeta || {}
          const fxSrcLabel = fxMeta.source === 'builtin' || !fxMeta.source
            ? tr('prFxSrcBuiltin', lang)
            : (fxMeta.source === 'manual' ? tr('prFxSrcManual', lang) : fxMeta.source)
          const builtinChSet = new Set(pricingCfg.builtinChannels || [])
          const observedChSet = new Set(pricingCfg.usageStats?.observedChannels || [])
          const allChannelEntries = Object.entries(pricingCfg.channelMultipliers || {})
          const primaryChannels = allChannelEntries.filter(([ch, mv]) => (
            observedChSet.has(ch)
            || ch === 'official'
            || ch === 'openrouter'
            || ch === 'custom'
            || !builtinChSet.has(ch)
            || Number(mv) !== 1
          ))
          const visibleChannels = prExpandChannels || primaryChannels.length === allChannelEntries.length
            ? allChannelEntries
            : primaryChannels
          const unmatchedList = pricingCfg.usageStats?.unmatchedModels || []
          const sortArrow = (colKey) => prSort.key === colKey ? (prSort.dir === 'asc' ? ' ▲' : ' ▼') : ''

          return jsxs('div', {
            style: { overflow: 'hidden', flex: 1, display: 'flex', flexDirection: 'column', gap: 8, minHeight: 0 },
            children: [
              // TOP DUAL-CARD SECTION: FX + CHANNEL MULTIPLIERS
              jsxs('div', {
                className: 'am-pr-top-grid',
                children: [
                  // Card 1: Exchange Rate
                  jsxs('div', {
                    className: 'am-pr-card',
                    children: [
                      jsxs('div', {
                        className: 'am-pr-card-head',
                        children: [
                          jsx('div', { className: 'am-ptitle', children: tr('prFxCardTitle', lang) }),
                          jsx('span', {
                            className: `am-chip ${fxMeta.source && fxMeta.source !== 'builtin' ? 'am-chip-ok' : ''}`,
                            title: fxMeta.updatedAt || '',
                            children: fxMeta.updatedAt ? `${fxSrcLabel} · ${fxMeta.updatedAt.slice(0, 10)}` : fxSrcLabel
                          })
                        ]
                      }),
                      jsx('div', {
                        className: 'am-pr-card-sub',
                        children: tr('prFxPreviewHint', lang, { cny: effectiveFx.toFixed(2) })
                      }),
                      jsxs('div', {
                        className: 'am-pr-fx-row',
                        children: [
                          jsx('input', {
                            className: `am-rinput ${activeDiff.fxChanged ? 'is-dirty' : ''}`,
                            style: { width: 88 },
                            type: 'number',
                            step: '0.01',
                            min: '0.01',
                            'aria-label': tr('ariaFxRate', lang),
                            value: pricingCfg.usdToCny,
                            onChange: e => {
                              const val = e.target.value
                              setPricingCfg(prev => ({ ...prev, usdToCny: val }))
                              if (typeof setStagedFxMeta === 'function') setStagedFxMeta(null)
                            }
                          }),
                          jsxs('div', {
                            style: { display: 'flex', gap: 5, marginLeft: 'auto', flexShrink: 0, flexWrap: 'nowrap' },
                            children: [
                              jsx('button', {
                                type: 'button',
                                className: 'am-btn',
                                disabled: fxSyncLoading,
                                onClick: handleFetchLiveFx,
                                children: fxSyncLoading ? tr('prFxFetching', lang) : tr('prFxFetchBtn', lang)
                              }),
                              (activeDiff.fxChanged || parseStrictNumber(pricingCfg.usdToCny, { allowZero: false, min: 0, max: 1000 }) === null || Math.abs(Number(pricingCfg.usdToCny) - defaultFx) > 1e-6) ? jsx('button', {
                                type: 'button',
                                className: 'am-btn',
                                onClick: () => {
                                  setPricingCfg(prev => ({
                                    ...prev,
                                    usdToCny: defaultFx,
                                    fxMeta: { source: 'builtin', updatedAt: '', manual: false }
                                  }))
                                  if (typeof setStagedFxMeta === 'function') {
                                    setStagedFxMeta({ source: 'builtin', updatedAt: '', manual: false })
                                  }
                                  setFxPreview(null)
                                },
                                children: tr('prFxResetBtn', lang)
                              }) : null
                            ]
                          })
                        ]
                      }),
                      fxPreview ? jsxs('div', {
                        className: 'am-info-banner',
                        style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap', padding: '5px 8px', borderRadius: 'var(--am-radius-ctrl)', border: '1px solid var(--am-accent-border)' },
                        children: [
                          jsx('span', {
                            className: 'am-mono',
                            style: { color: 'var(--am-text)' },
                            children: tr('prFxFetchedBanner', lang, { rate: fxPreview.usdToCny, source: fxPreview.sourceLabel || fxPreview.source })
                          }),
                          jsxs('div', {
                            style: { display: 'flex', gap: 4 },
                            children: [
                              jsx('button', {
                                type: 'button',
                                className: 'am-btn active',
                                disabled: fxSyncLoading,
                                onClick: handleApplyFxPreview,
                                children: pricingChangeCount > 0 ? tr('prFxStageToDraft', lang) : tr('prFxApplyNow', lang)
                              }),
                              jsx('button', {
                                type: 'button',
                                className: 'am-btn',
                                onClick: () => setFxPreview(null),
                                children: tr('prCancelBtn', lang)
                              })
                            ]
                          })
                        ]
                      }) : null
                    ]
                  }),

                  // Card 2: Channel Multipliers
                  jsxs('div', {
                    className: 'am-pr-card',
                    children: [
                      jsxs('div', {
                        className: 'am-pr-card-head',
                        children: [
                          jsx('div', { className: 'am-ptitle', children: tr('prChCardTitle', lang) }),
                          jsxs('div', {
                            style: { display: 'flex', gap: 4, flexShrink: 0, flexWrap: 'nowrap' },
                            children: [
                              allChannelEntries.length > primaryChannels.length ? jsx('button', {
                                type: 'button',
                                className: 'am-btn',
                                onClick: () => setPrExpandChannels(v => !v),
                                children: prExpandChannels ? tr('prChCollapse', lang) : tr('prChExpandAll', lang, { n: allChannelEntries.length })
                              }) : null,
                              jsx('button', {
                                type: 'button',
                                className: `am-btn ${showAddChannel ? 'active' : ''}`,
                                onClick: () => setShowAddChannel(v => !v),
                                children: tr('prChAddBtn', lang)
                              }),
                              jsx('button', {
                                type: 'button',
                                className: 'am-btn',
                                onClick: handleResetAllChannelsDraft,
                                children: tr('prChResetAll', lang)
                              })
                            ]
                          })
                        ]
                      }),
                      jsx('div', { className: 'am-pr-card-sub', children: tr('prChHelpText', lang) }),
                      showAddChannel ? jsxs('div', {
                        style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
                        children: [
                          jsx('input', {
                            className: 'am-input',
                            style: { width: 150 },
                            placeholder: tr('prChNamePh', lang),
                            value: newChannelDraft.name,
                            onChange: e => setNewChannelDraft(prev => ({ ...prev, name: e.target.value }))
                          }),
                          jsx('input', {
                            className: 'am-rinput',
                            type: 'number',
                            step: '0.05',
                            min: '0',
                            max: '100',
                            value: newChannelDraft.mult,
                            onChange: e => setNewChannelDraft(prev => ({ ...prev, mult: e.target.value }))
                          }),
                          jsx('button', { type: 'button', className: 'am-btn active', onClick: handleAddChannel, children: tr('prChAddBtn', lang) }),
                          jsx('button', { type: 'button', className: 'am-btn', onClick: () => setShowAddChannel(false), children: tr('prCancelBtn', lang) })
                        ]
                      }) : null,
                      jsx('div', {
                        className: 'am-pr-ch-grid',
                        children: visibleChannels.map(([ch, mv]) => {
                          const isCustomCh = !builtinChSet.has(ch)
                          const isObs = observedChSet.has(ch)
                          const isMod = Math.abs(Number(mv) - 1) > 1e-6 || isCustomCh
                          return jsxs('span', {
                            className: `am-pr-ch-pill ${isMod ? 'is-modified' : (isObs ? 'is-observed' : '')}`,
                            title: isObs ? tr('prChObservedTip', lang) : undefined,
                            children: [
                              isObs ? jsx('span', { className: 'am-dot am-dot-o' }) : null,
                              jsx('span', { children: ch }),
                              jsx('input', {
                                className: 'am-rinput',
                                type: 'number',
                                step: '0.05',
                                min: '0',
                                max: '100',
                                'aria-label': `${ch} ${tr('prChCardTitle', lang)}`,
                                value: mv,
                                onChange: e => {
                                  const val = e.target.value
                                  setPricingCfg(prev => ({
                                    ...prev,
                                    channelMultipliers: { ...prev.channelMultipliers, [ch]: val }
                                  }))
                                }
                              }),
                              isCustomCh ? jsx('button', {
                                type: 'button',
                                className: 'am-pr-ch-del',
                                title: tr('prRowDeleteTip', lang),
                                onClick: () => handleDeleteChannel(ch),
                                children: '×'
                              }) : null
                            ]
                          }, ch)
                        })
                      })
                    ]
                  })
                ]
              }),

              // UNMATCHED MODELS DISCOVERY BANNER
              unmatchedList.length > 0 ? jsxs('div', {
                className: 'am-pr-unmatched',
                children: [
                  jsx('span', { className: 'am-mono am-amber', style: { fontWeight: 600 }, children: tr('prUnmatchedBanner', lang, { n: unmatchedList.length }) }),
                  ...unmatchedList.slice(0, 8).map(u =>
                    jsxs('button', {
                      type: 'button',
                      className: 'am-pr-unmatched-chip',
                      onClick: () => handlePrefillUnmatched(u),
                      children: [
                        jsx('strong', { children: u.canonicalModel }),
                        jsx('span', { className: 'am-mono', children: `${formatCount(u.calls)}c · ${formatCount(u.tokens, { unit: 'tok' })}` }),
                        u.suggestedRate ? jsx('span', { className: 'am-chip am-chip-ok', children: tr('prUnmatchedSugTag', lang) }) : null
                      ]
                    }, u.canonicalModel)
                  )
                ]
              }) : null,

              // TOOLBAR: SEARCH + VENDOR + VIEW FILTERS + SORT + ACTIONS
              jsxs('div', {
                className: 'am-pr-toolbar',
                children: [
                  jsxs('div', {
                    className: 'am-pr-toolbar-left',
                    children: [
                      jsxs('div', {
                        className: 'am-pr-search-wrap',
                        children: [
                          jsx('input', {
                            ref: pricingSearchRef,
                            className: 'am-input',
                            type: 'text',
                            'aria-label': tr('prSearchPh', lang),
                            placeholder: tr('prSearchPh', lang),
                            value: prSearch,
                            onChange: e => setPrSearch(e.target.value)
                          }),
                          prSearch ? jsx('button', {
                            type: 'button',
                            className: 'am-pr-search-clr',
                            'aria-label': tr('dismissBtn', lang),
                            onClick: () => setPrSearch(''),
                            children: '×'
                          }) : null
                        ]
                      }),
                      jsxs('select', {
                        className: 'am-select',
                        'aria-label': tr('ariaFilterVendor', lang),
                        value: prVendor,
                        onChange: e => setPrVendor(e.target.value),
                        children: [
                          jsx('option', { value: '', children: tr('prVendorAll', lang, { n: pricingViewData.counts.all }) }),
                          ...pricingViewData.vendors.map(([vName, cnt]) =>
                            jsx('option', { value: vName, children: `${vName} (${cnt})` }, vName)
                          )
                        ]
                      }),
                      jsx('div', {
                        className: 'am-ftabs',
                        role: 'tablist',
                        children: [
                          ['all', tr('prFilterAll', lang, { n: pricingViewData.counts.all })],
                          ['used', tr('prFilterUsed', lang, { n: pricingViewData.counts.used })],
                          ['custom', tr('prFilterCustom', lang, { n: pricingViewData.counts.custom })],
                          ['tiered', tr('prFilterTiered', lang, { n: pricingViewData.counts.tiered })],
                        ].map(([fid, label]) =>
                          jsx('button', {
                            type: 'button',
                            role: 'tab',
                            'aria-selected': prFilterMode === fid,
                            className: prFilterMode === fid ? 'active' : '',
                            onClick: () => setPrFilterMode(fid),
                            children: label
                          }, fid)
                        )
                      }),
                      jsxs('select', {
                        className: 'am-select',
                        'aria-label': tr('prSortUsage', lang),
                        value: prSort.key,
                        onChange: e => {
                          const k = e.target.value
                          const defaultAsc = k === 'model' || k === 'provider'
                          setPrSort({ key: k, dir: defaultAsc ? 'asc' : 'desc' })
                        },
                        children: [
                          jsx('option', { value: 'usage', children: tr('prSortUsage', lang) }),
                          jsx('option', { value: 'model', children: tr('prSortModel', lang) }),
                          jsx('option', { value: 'provider', children: tr('prSortVendor', lang) }),
                          jsx('option', { value: 'input', children: tr('prSortInput', lang) }),
                          jsx('option', { value: 'output', children: tr('prSortOutput', lang) }),
                          jsx('option', { value: 'cacheRead', children: tr('prSortCacheRead', lang) }),
                          jsx('option', { value: 'cacheWrite', children: tr('prSortCacheWrite', lang) }),
                        ]
                      })
                    ]
                  }),
                  jsxs('div', {
                    className: 'am-pr-toolbar-right',
                    children: [
                      jsx('button', {
                        type: 'button',
                        className: `am-btn ${showCnySub ? 'active' : ''}`,
                        onClick: () => setPrShowCnyOverride(!showCnySub),
                        children: tr('prShowCnySub', lang)
                      }),
                      jsx('button', {
                        type: 'button',
                        className: `am-btn ${showAddModel ? 'active' : ''}`,
                        onClick: () => setShowAddModel(v => !v),
                        children: tr('prAddModelToggle', lang)
                      }),
                      jsx('button', {
                        type: 'button',
                        className: 'am-btn active',
                        onClick: () => {
                          setSyncErr('')
                          setSyncPreview(null)
                          setSyncSelected(new Set())
                          setSyncOverwriteLocked(false)
                          setSyncModalOpen(true)
                        },
                        children: tr('prSyncCatalogBtn', lang)
                      }),
                      jsx('button', { type: 'button', className: 'am-btn', onClick: handleExportPricing, children: tr('prExportBtn', lang) }),
                      jsx('button', {
                        type: 'button',
                        className: 'am-btn',
                        onClick: () => {
                          setImportErr('')
                          setImportModalOpen(true)
                        },
                        children: tr('prImportBtn', lang)
                      }),
                      confirmResetAll
                        ? jsxs('div', {
                            style: { display: 'inline-flex', gap: 4 },
                            children: [
                              jsx('button', {
                                type: 'button',
                                className: 'am-btn',
                                style: { borderColor: 'var(--am-red-border)', color: 'var(--am-red)', background: 'var(--am-red-soft)' },
                                disabled: pricingSaving,
                                onClick: handleResetAllPricing,
                                children: tr('prResetAllConfirm', lang)
                              }),
                              jsx('button', {
                                type: 'button',
                                className: 'am-btn',
                                onClick: () => setConfirmResetAll(false),
                                children: tr('prCancelBtn', lang)
                              })
                            ]
                          })
                        : jsx('button', {
                            type: 'button',
                            className: 'am-btn',
                            onClick: () => setConfirmResetAll(true),
                            children: tr('prResetAllBtn', lang)
                          })
                    ]
                  })
                ]
              }),

              // STRUCTURED ADD / OVERRIDE CUSTOM MODEL DRAWER
              showAddModel ? jsxs('div', {
                className: 'am-pr-card',
                children: [
                  jsxs('div', {
                    className: 'am-pr-card-head',
                    children: [
                      jsx('div', { className: 'am-ptitle', children: tr('prAddCardTitle', lang) }),
                      jsx('span', { className: 'am-mono', children: tr('prAddHint', lang) })
                    ]
                  }),
                  jsxs('div', {
                    className: 'am-pr-add-grid',
                    children: [
                      jsxs('div', {
                        className: 'am-field',
                        children: [
                          jsx('label', { className: 'am-field-label', htmlFor: 'am-add-model-key', children: tr('prFieldModelKey', lang) }),
                          jsx('input', {
                            id: 'am-add-model-key',
                            className: 'am-field-input',
                            placeholder: 'e.g. qwen3-max',
                            value: newModelDraft.key,
                            onChange: e => setNewModelDraft(prev => ({ ...prev, key: e.target.value }))
                          })
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-field',
                        children: [
                          jsx('label', { className: 'am-field-label', htmlFor: 'am-add-model-vendor', children: tr('prFieldVendor', lang) }),
                          jsx('input', {
                            id: 'am-add-model-vendor',
                            className: 'am-field-input',
                            placeholder: 'e.g. Qwen',
                            value: newModelDraft.provider,
                            onChange: e => setNewModelDraft(prev => ({ ...prev, provider: e.target.value }))
                          })
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-field',
                        style: { gridColumn: 'span 2' },
                        children: [
                          jsx('label', { className: 'am-field-label', htmlFor: 'am-add-model-note', children: tr('prFieldNote', lang) }),
                          jsx('input', {
                            id: 'am-add-model-note',
                            className: 'am-field-input',
                            placeholder: 'e.g. Custom official / proxy list price',
                            value: newModelDraft.note,
                            onChange: e => setNewModelDraft(prev => ({ ...prev, note: e.target.value }))
                          })
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-field',
                        children: [
                          jsx('label', { className: 'am-field-label', htmlFor: 'am-add-model-input', children: tr('prFieldInput', lang) }),
                          jsx('input', {
                            id: 'am-add-model-input',
                            className: 'am-field-input',
                            type: 'number',
                            step: '0.01',
                            min: '0',
                            value: newModelDraft.input,
                            onChange: e => setNewModelDraft(prev => ({ ...prev, input: e.target.value }))
                          })
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-field',
                        children: [
                          jsx('label', { className: 'am-field-label', htmlFor: 'am-add-model-output', children: tr('prFieldOutput', lang) }),
                          jsx('input', {
                            id: 'am-add-model-output',
                            className: 'am-field-input',
                            type: 'number',
                            step: '0.01',
                            min: '0',
                            value: newModelDraft.output,
                            onChange: e => setNewModelDraft(prev => ({ ...prev, output: e.target.value }))
                          })
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-field',
                        children: [
                          jsx('label', { className: 'am-field-label', htmlFor: 'am-add-model-cr', children: tr('prFieldCacheRead', lang) }),
                          jsx('input', {
                            id: 'am-add-model-cr',
                            className: 'am-field-input',
                            type: 'number',
                            step: '0.001',
                            min: '0',
                            value: newModelDraft.cacheRead,
                            onChange: e => setNewModelDraft(prev => ({ ...prev, cacheRead: e.target.value }))
                          })
                        ]
                      }),
                      jsxs('div', {
                        className: 'am-field',
                        children: [
                          jsx('label', { className: 'am-field-label', htmlFor: 'am-add-model-cw', children: tr('prFieldCacheWrite', lang) }),
                          jsx('input', {
                            id: 'am-add-model-cw',
                            className: 'am-field-input',
                            type: 'number',
                            step: '0.01',
                            min: '0',
                            value: newModelDraft.cacheWrite,
                            onChange: e => setNewModelDraft(prev => ({ ...prev, cacheWrite: e.target.value }))
                          })
                        ]
                      })
                    ]
                  }),
                  jsxs('div', {
                    style: { display: 'flex', justifyContent: 'flex-end', gap: 6 },
                    children: [
                      jsx('button', { type: 'button', className: 'am-btn', onClick: () => setShowAddModel(false), children: tr('prCancelBtn', lang) }),
                      jsx('button', { type: 'button', className: 'am-btn active', onClick: handleAddCustomModel, children: tr('prAddConfirmBtn', lang) })
                    ]
                  })
                ]
              }) : null,

              // STICKY-HEADER SORTABLE MODEL PRICING TABLE (Memoized rows; stable order while typing)
              jsx('div', {
                className: 'am-pr-table-wrap',
                children: pricingViewData.keys.length === 0
                  ? jsxs('div', {
                      className: 'am-state-box compact',
                      style: { padding: '28px 16px' },
                      children: [
                        jsx('div', { className: 'am-state-msg', children: tr('prEmptyMatch', lang) }),
                        jsx('button', {
                          type: 'button',
                          className: 'am-btn',
                          onClick: () => {
                            setPrSearch('')
                            setPrVendor('')
                            setPrFilterMode('all')
                          },
                          children: tr('resetFilters', lang)
                        })
                      ]
                    })
                  : (() => {
                      const ariaSortFor = (colKey) => prSort.key === colKey ? (prSort.dir === 'asc' ? 'ascending' : 'descending') : 'none'
                      const dirtySet = activeDiff.dirtyModelSet || new Set([...(activeDiff.dirtyModels || []), ...(activeDiff.resetModels || [])])
                      const usageMap = pricingCfg.usageStats?.byModel || {}
                      const metaMap = pricingCfg.modelMeta || {}
                      const defaultMeta = { origin: 'custom', isBuiltin: false, hasTiers: false, tiers: [], sourceUrl: '' }
                      return jsxs('table', {
                        className: 'am-table',
                        children: [
                          jsx('thead', {
                            children: jsxs('tr', {
                              children: [
                                ...[
                                  ['model', tr('thCanonicalModel', lang), ''],
                                  ['provider', tr('thVendor', lang), ''],
                                  ['usage', tr('thUsage', lang), 'am-num '],
                                  ['input', tr('thInputRate', lang), 'am-num '],
                                  ['output', tr('thOutputRate', lang), 'am-num '],
                                  ['cacheRead', tr('thCacheRead', lang), 'am-num '],
                                  ['cacheWrite', tr('thCacheWrite', lang), 'am-num '],
                                ].map(([colKey, colLabel, numCls]) =>
                                  jsx('th', {
                                    className: `${numCls}am-th-sort ${prSort.key === colKey ? 'active' : ''}`,
                                    'aria-sort': ariaSortFor(colKey),
                                    children: jsx('button', {
                                      type: 'button',
                                      className: 'am-th-sort-btn',
                                      onClick: () => togglePricingSort(colKey),
                                      children: `${colLabel}${sortArrow(colKey)}`
                                    })
                                  }, colKey)
                                ),
                                jsx('th', { children: tr('thNote', lang) }),
                                jsx('th', { className: 'am-num', children: tr('thRowActions', lang) })
                              ]
                            })
                          }),
                          jsx('tbody', {
                            children: pricingViewData.keys.map(mk => {
                              const m = pricingCfg.models?.[mk]
                              if (!m) return null
                              const meta = metaMap[mk] || defaultMeta
                              const usage = usageMap[mk] || null
                              return jsx(PricingModelRow, {
                                mk,
                                model: m,
                                meta,
                                usage,
                                isDirty: dirtySet.has(mk),
                                provider: String(m.provider || 'Other'),
                                currency,
                                effectiveFx,
                                showCnySub,
                                themeMode,
                                lang,
                                onFieldChange: handleModelFieldChange,
                                onResetModel: handleResetSingleModel,
                                onDeleteModel: handleDeleteSingleModel,
                                onOpenExternal: handleOpenExternal,
                              }, mk)
                            })
                          })
                        ]
                      })
                    })()
              }),

              // FOOTER SUMMARY
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '0 2px' },
                children: [
                  jsx('span', {
                    className: 'am-mono',
                    children: tr('prFooterSummary', lang, { shown: pricingViewData.keys.length, total: pricingViewData.counts.all })
                  }),
                  pricingCfg.syncMeta?.source ? jsx('span', {
                    className: 'am-mono',
                    children: tr('prSyncMetaLabel', lang, {
                      source: pricingCfg.syncMeta.source,
                      count: pricingCfg.syncMeta.modelCount || 0,
                      date: (pricingCfg.syncMeta.updatedAt || '').slice(0, 10),
                    })
                  }) : null
                ]
              })
            ]
          })
        })()
  )
}
