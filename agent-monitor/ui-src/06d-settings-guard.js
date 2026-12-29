// ---------------------------------------------------------------------------
// Settings Tabs: Command Guard Policy & UI Surfaces / Diagnostics
// ---------------------------------------------------------------------------
function SettingsGuardTab({
  lang,
  settingsState,
  settingsDraft,
  loadSettings,
  updateSettingsField,
  settingsMeta,
  envApprovalLocked,
}) {
  return (
  settingsState.status === 'error' && !settingsDraft
    ? jsx(PanelState, { status: 'error', error: settingsState.error, onRetry: () => loadSettings({ force: true }), lang })
    : !settingsDraft
      ? jsx(PanelState, { status: 'loading', lang })
      : jsxs('div', {
          style: { display: 'flex', flexDirection: 'column', gap: 10, overflow: 'auto', flex: 1 },
          children: [
            jsxs('div', {
              className: 'am-set-card',
              children: [
                jsxs('div', {
                  style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
                  children: [
                    jsx('div', { className: 'am-ptitle', children: tr('guardPolicyTitle', lang) }),
                    envApprovalLocked
                      ? jsx('span', { className: 'am-chip am-chip-warn', children: `${tr('envLockedHint', lang)}: ${settingsMeta.envOverrides.approval_mode}` })
                      : jsx('span', { className: 'am-mono', children: settingsMeta?.settingsPath || '' })
                  ]
                }),
                jsx('div', {
                  className: 'am-radio-group',
                  role: 'radiogroup',
                  'aria-label': tr('guardPolicyTitle', lang),
                  children: [
                    ['observe', tr('modeObserveTitle', lang), tr('modeObserveDesc', lang)],
                    ['gate', tr('modeGateTitle', lang), tr('modeGateDesc', lang)],
                    ['block', tr('modeBlockTitle', lang), tr('modeBlockDesc', lang)],
                  ].map(([val, title, desc]) =>
                    jsxs('button', {
                      type: 'button',
                      role: 'radio',
                      'aria-checked': settingsDraft.approval_mode === val,
                      disabled: envApprovalLocked,
                      title: envApprovalLocked ? tr('envLockedDisabledHint', lang, { val: settingsMeta.envOverrides.approval_mode }) : undefined,
                      className: `am-radio-card ${settingsDraft.approval_mode === val ? 'active' : ''}`,
                      onClick: () => updateSettingsField({ approval_mode: val }),
                      children: [
                        jsx('strong', { children: title }),
                        jsx('span', { children: desc })
                      ]
                    }, val)
                  )
                })
              ]
            }),

            jsxs('div', {
              className: 'am-set-grid',
              children: [
                jsxs('div', {
                  className: 'am-set-card',
                  children: [
                    jsx('div', { className: 'am-ptitle', children: tr('timeoutRetentionTitle', lang) }),
                    jsxs('div', {
                      className: 'am-field',
                      children: [
                        jsx('label', { className: 'am-field-label', htmlFor: 'am-set-timeout', children: tr('timeoutLabel', lang) }),
                        jsx('input', {
                          id: 'am-set-timeout',
                          className: 'am-field-input',
                          type: 'number',
                          min: 2000,
                          max: 26000,
                          step: 1000,
                          value: settingsDraft.approval_timeout_ms,
                          onChange: e => updateSettingsField({ approval_timeout_ms: e.target.value })
                        })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-field',
                      children: [
                        jsx('label', { className: 'am-field-label', htmlFor: 'am-set-ontimeout', children: tr('fallbackTimeoutLabel', lang) }),
                        jsxs('select', {
                          id: 'am-set-ontimeout',
                          className: 'am-field-select',
                          value: settingsDraft.on_timeout,
                          onChange: e => updateSettingsField({ on_timeout: e.target.value }),
                          children: [
                            jsx('option', { value: 'escalate', children: tr('timeoutEscalate', lang) }),
                            jsx('option', { value: 'allow', children: tr('timeoutAllow', lang) }),
                            jsx('option', { value: 'block', children: tr('timeoutBlock', lang) })
                          ]
                        })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-field',
                      children: [
                        jsx('label', { className: 'am-field-label', htmlFor: 'am-set-retention', children: tr('retentionLabel', lang) }),
                        jsx('input', {
                          id: 'am-set-retention',
                          className: 'am-field-input',
                          type: 'number',
                          min: 0,
                          max: 3650,
                          value: settingsDraft.retention_days,
                          onChange: e => updateSettingsField({ retention_days: e.target.value })
                        })
                      ]
                    })
                  ]
                }),

                jsxs('div', {
                  className: 'am-set-card',
                  children: [
                    jsxs('div', {
                      style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
                      children: [
                        jsx('label', { className: 'am-ptitle', htmlFor: 'am-set-patterns', children: tr('regexPatternsTitle', lang) }),
                        jsx('button', {
                          type: 'button',
                          className: 'am-btn',
                          onClick: () => updateSettingsField({
                            patternsText: (settingsMeta?.defaults?.high_risk_patterns || []).join('\n')
                          }),
                          children: tr('resetPatternsBtn', lang)
                        })
                      ]
                    }),
                    jsx('textarea', {
                      id: 'am-set-patterns',
                      className: 'am-textarea',
                      spellCheck: false,
                      value: settingsDraft.patternsText,
                      onChange: e => updateSettingsField({ patternsText: e.target.value })
                    })
                  ]
                })
              ]
            })
          ]
        })
  )
}

function SettingsSurfacesTab({
  lang,
  backendMeta,
  settingsState,
  settingsDraft,
  loadSettings,
  versionSync,
  updateSettingsField,
  settingsMeta,
  dualBuildSummary,
}) {
  return (
  settingsState.status === 'error' && !settingsDraft
    ? jsx(PanelState, { status: 'error', error: settingsState.error, onRetry: () => loadSettings({ force: true }), lang })
    : !settingsDraft
      ? jsx(PanelState, { status: 'loading', lang })
      : jsxs('div', {
          style: { display: 'flex', flexDirection: 'column', gap: 10, overflow: 'auto', flex: 1 },
          children: [
            jsxs('div', {
              className: 'am-set-grid',
              style: IS_WEB_DASHBOARD ? { gridTemplateColumns: '1fr' } : undefined,
              children: [
                !IS_WEB_DASHBOARD ? jsxs('div', {
                  className: 'am-set-card',
                  children: [
                    jsx('div', { className: 'am-ptitle', children: tr('desktopSurfacesCardTitle', lang) }),
                    ...[
                      ['show_statusbar_chip', tr('toggleStatusbarChip', lang)],
                      ['show_kanban_badges', tr('toggleKanbanBadges', lang)],
                      ['show_session_badges', tr('toggleSessionBadges', lang)],
                    ].map(([key, label]) => {
                      const isOn = Boolean(settingsDraft[key])
                      return jsxs('label', {
                        className: 'am-toggle-row',
                        children: [
                          jsx('span', { className: 'am-toggle-label', children: label }),
                          jsxs('span', {
                            className: 'am-switch',
                            children: [
                              jsx('input', {
                                className: 'am-switch-input',
                                type: 'checkbox',
                                role: 'switch',
                                'aria-checked': isOn,
                                checked: isOn,
                                onChange: e => updateSettingsField({ [key]: e.target.checked })
                              }),
                              jsx('span', { className: 'am-switch-track', 'aria-hidden': 'true' })
                            ]
                          })
                        ]
                      }, key)
                    })
                  ]
                }) : jsxs('div', {
                  className: 'am-set-card',
                  children: [
                    jsx('div', { className: 'am-ptitle', children: tr('desktopSurfacesCardTitle', lang) }),
                    jsx('div', { className: 'am-mono', children: tr('webSurfacesHiddenHint', lang) })
                  ]
                }),

                jsxs('div', {
                  className: 'am-set-card',
                  children: [
                    jsx('div', { className: 'am-ptitle', children: tr('analyticsScopeCardTitle', lang) }),
                    jsxs('label', {
                      className: 'am-toggle-row',
                      children: [
                        jsx('span', { className: 'am-toggle-label', children: tr('toggleIncludeAllProfiles', lang) }),
                        jsxs('span', {
                          className: 'am-switch',
                          children: [
                            jsx('input', {
                              className: 'am-switch-input',
                              type: 'checkbox',
                              role: 'switch',
                              'aria-checked': Boolean(settingsDraft.include_all_profiles),
                              checked: Boolean(settingsDraft.include_all_profiles),
                              onChange: e => updateSettingsField({ include_all_profiles: e.target.checked })
                            }),
                            jsx('span', { className: 'am-switch-track', 'aria-hidden': 'true' })
                          ]
                        })
                      ]
                    }),
                    jsx('div', { className: 'am-mono', style: { fontSize: 10, lineHeight: 1.4 }, children: tr('includeAllProfilesHint', lang) }),
                    jsx('div', { className: 'am-ptitle', style: { marginTop: 4 }, children: tr('projectAliasesCardTitle', lang) }),
                    jsxs('div', {
                      className: 'am-field',
                      children: [
                        jsx('label', { className: 'am-field-label', htmlFor: 'am-set-aliases', children: tr('projectAliasesLabel', lang) }),
                        jsx('textarea', {
                          id: 'am-set-aliases',
                          className: 'am-textarea',
                          style: { minHeight: 72 },
                          spellCheck: false,
                          placeholder: 'myrepo=my-project',
                          value: settingsDraft.aliasesText,
                          onChange: e => updateSettingsField({ aliasesText: e.target.value })
                        })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-field',
                      children: [
                        jsx('label', { className: 'am-field-label', htmlFor: 'am-set-ignored', children: tr('ignoredWorkspacesLabel', lang) }),
                        jsx('input', {
                          id: 'am-set-ignored',
                          className: 'am-field-input',
                          placeholder: 'scratch, playground',
                          value: settingsDraft.ignoredText,
                          onChange: e => updateSettingsField({ ignoredText: e.target.value })
                        })
                      ]
                    })
                  ]
                })
              ]
            }),

            settingsMeta?.diagnostics ? jsxs('div', {
              className: 'am-set-card',
              children: [
                jsxs('div', {
                  style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
                  children: [
                    jsx('div', { className: 'am-ptitle', children: tr('rawSourcesDiagTitle', lang) }),
                    jsxs('div', {
                      style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
                      children: [
                        jsx('span', {
                          className: settingsMeta.diagnostics.includeAllProfiles ? 'am-chip am-chip-warn' : 'am-chip',
                          children: settingsMeta.diagnostics.includeAllProfiles
                            ? tr('diagScopeAllProfiles', lang, { profile: settingsMeta.diagnostics.activeProfile || 'default' })
                            : tr('diagScopeActiveOnly', lang, { profile: settingsMeta.diagnostics.activeProfile || 'default' }),
                        }),
                        jsx('span', { className: 'am-chip am-chip-ok', children: tr('diagSourceOfTruth', lang) })
                      ]
                    })
                  ]
                }),
                jsx('div', { className: 'am-field-label', children: tr('buildIdentityTitle', lang) }),
                jsxs('div', {
                  className: 'am-diag-grid',
                  children: [
                    jsxs('div', {
                      className: 'am-diag-box',
                      children: [
                        jsx('div', { className: 'am-kpi-l', children: tr('uiBuildLabel', lang) }),
                        jsx('div', { style: { fontSize: 13.5, fontWeight: 700 }, children: `v${PLUGIN_VERSION}` }),
                        jsx('div', { className: 'am-mono am-ellipsis', title: UI_BUILD, children: `${UI_BUILD} · ${IS_WEB_DASHBOARD ? 'Web' : 'Desktop'}` })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-diag-box',
                      children: [
                        jsx('div', { className: 'am-kpi-l', children: tr('apiBuildLabel', lang) }),
                        jsx('div', { style: { fontSize: 13.5, fontWeight: 700 }, children: backendMeta?.pluginVersion ? `v${backendMeta.pluginVersion}` : 'legacy' }),
                        jsx('div', { className: 'am-mono am-ellipsis', title: backendMeta?.backendBuild || '', children: `${backendMeta?.backendBuild || '-'} · API v${backendMeta?.apiVersion || '?'}` })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-diag-box',
                      children: [
                        jsx('div', { className: 'am-kpi-l', children: tr('backendLoadedAtLabel', lang) }),
                        jsx('div', { style: { fontSize: 13.5, fontWeight: 700 }, children: backendMeta?.loadedAt ? fmtTime(backendMeta.loadedAt, true) : '-' }),
                        jsx('div', { className: 'am-mono am-ellipsis', title: versionSync.serverUiBuild || '', children: `serverUi ${versionSync.serverUiBuild || '-'}` })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-diag-box',
                      children: [
                        jsx('div', { className: 'am-kpi-l', children: tr('syncStatusLabel', lang) }),
                        jsx('div', {
                          style: { fontSize: 13.5, fontWeight: 700 },
                          className: versionSync.state === 'synced'
                            ? 'am-green'
                            : versionSync.state === 'backend-behind'
                              ? 'am-amber'
                              : (versionSync.state === 'web-stale' || versionSync.state === 'desktop-stale')
                                ? 'am-orange'
                                : undefined,
                          children: versionSync.state === 'synced'
                            ? tr('syncSyncedBadge', lang)
                            : versionSync.state === 'backend-behind'
                              ? tr('statusVersionOld', lang)
                              : (versionSync.state === 'web-stale' || versionSync.state === 'desktop-stale')
                                ? tr('statusUiUpdate', lang)
                                : '—'
                        }),
                        jsx('div', { className: 'am-mono am-ellipsis', title: dualBuildSummary, children: dualBuildSummary })
                      ]
                    })
                  ]
                }),
                jsxs('div', {
                  className: 'am-diag-grid',
                  children: [
                    jsxs('div', {
                      className: 'am-diag-box',
                      children: [
                        jsx('div', { className: 'am-kpi-l', children: tr('diagProfiles', lang) }),
                        jsx('div', { style: { fontSize: 15, fontWeight: 700 }, children: String(settingsMeta.diagnostics.rawSources?.profileCount ?? 0) }),
                        jsx('div', { className: 'am-mono am-ellipsis', title: (settingsMeta.diagnostics.rawSources?.profiles || []).join(', '), children: (settingsMeta.diagnostics.rawSources?.profiles || []).join(', ') || '-' })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-diag-box',
                      children: [
                        jsx('div', { className: 'am-kpi-l', children: tr('diagKanbanBoards', lang) }),
                        jsx('div', { style: { fontSize: 15, fontWeight: 700 }, children: String(settingsMeta.diagnostics.rawSources?.kanbanBoardCount ?? 0) }),
                        jsx('div', { className: 'am-mono', children: tr('diagUsageRows', lang, { n: formatCount(settingsMeta.diagnostics.rawSources?.usageRecordCount || 0) }) })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-diag-box',
                      children: [
                        jsx('div', { className: 'am-kpi-l', children: tr('diagRawDbSize', lang) }),
                        jsx('div', { style: { fontSize: 15, fontWeight: 700 }, children: `${((settingsMeta.diagnostics.rawSources?.rawDbSizeBytes || 0) / (1024 * 1024)).toFixed(1)} MB` }),
                        jsx('div', { className: 'am-mono', children: tr('diagBuildMs', lang, { ms: settingsMeta.diagnostics.rawSources?.lastBuildMs ?? 0 }) })
                      ]
                    }),
                    jsxs('div', {
                      className: 'am-diag-box',
                      children: [
                        jsx('div', { className: 'am-kpi-l', children: tr('diagRuntimeDb', lang) }),
                        jsx('div', { style: { fontSize: 15, fontWeight: 700 }, children: `${((settingsMeta.diagnostics.runtimeStore?.sizeBytes || 0) / 1024).toFixed(1)} KB` }),
                        jsx('div', {
                          className: 'am-mono',
                          children: tr('diagRuntimeCounts', lang, {
                            ask: settingsMeta.diagnostics.runtimeStore?.counts?.approvals || 0,
                            tr: settingsMeta.diagnostics.runtimeStore?.counts?.traces || 0,
                            sb: settingsMeta.diagnostics.runtimeStore?.counts?.sandbox_logs || 0,
                          })
                        })
                      ]
                    })
                  ]
                })
              ]
            }) : null
          ]
        })
  )
}
