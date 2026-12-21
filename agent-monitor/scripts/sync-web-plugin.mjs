#!/usr/bin/env node
// Generates dashboard/dist/index.js (Hermes Web Dashboard IIFE bundle)
// from desktop/plugin.js (Hermes Desktop ESM plugin), keeping both
// surfaces 100% feature-identical with zero external build tools.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const pluginRoot = path.resolve(__dirname, '..')
const srcPath = path.join(pluginRoot, 'desktop/plugin.js')
const outPath = path.join(pluginRoot, 'dashboard/dist/index.js')

let src = fs.readFileSync(srcPath, 'utf8')

// 1. Strip ESM imports at top
src = src.replace(
  /^\/\/ Agent Telemetry Monitor[\s\S]*?import \{ jsx, jsxs \} from 'react\/jsx-runtime'\n/,
  ''
)

// 2. Replace openNativeSession with Hermes Web Dashboard /chat?resume=... navigation
const desktopOpenSessionRe = /function openNativeSession\(sessionId, profileOrAgent\) \{[\s\S]*?\n\}/
if (!desktopOpenSessionRe.test(src)) {
  throw new Error('Could not locate openNativeSession in desktop/plugin.js')
}
src = src.replace(
  desktopOpenSessionRe,
  `function openNativeSession(sessionId, profileOrAgent) {
  if (!sessionId) return
  const p = profileOrAgent && String(profileOrAgent).startsWith('hermes:')
    ? profileFromAgent(profileOrAgent)
    : (profileOrAgent && profileOrAgent !== 'default' ? profileOrAgent : undefined)
  const rawBase = typeof window !== 'undefined' && window.__HERMES_BASE_PATH__ ? String(window.__HERMES_BASE_PATH__) : ''
  const base = rawBase ? (rawBase.startsWith('/') ? rawBase : '/' + rawBase).replace(/\\/+$/, '') : ''
  const params = new URLSearchParams({ resume: String(sessionId) })
  if (p) params.set('profile', p)
  window.location.assign(base + '/chat?' + params.toString())
}`
)

// 3. Make .am-root fill viewport cleanly inside Web Dashboard layout
src = src.replace(
  'height: 100%;\n  width: 100%;',
  'min-height: calc(100vh - 64px);\n  width: 100%;'
)

// 4. Replace Desktop ESM export default with Hermes Web Dashboard registration
const exportRe = /export default \{[\s\S]*\}\s*$/
if (!exportRe.test(src)) {
  throw new Error('Could not locate export default in desktop/plugin.js')
}
src = src.replace(
  exportRe,
  `  function WebAgentMonitorPage() {
    return jsx(AgentMonitorPage, { ctx: webCtx })
  }

  if (window.__HERMES_PLUGINS__ && typeof window.__HERMES_PLUGINS__.register === 'function') {
    window.__HERMES_PLUGINS__.register('agent-monitor', WebAgentMonitorPage)
  }`
)

const header = `// Agent Telemetry Monitor & Cost Ledger — Hermes Web Dashboard Plugin Bundle
// Auto-generated from desktop/plugin.js by scripts/sync-web-plugin.mjs
// Registers via window.__HERMES_PLUGINS__.register('agent-monitor', ...) using window.__HERMES_PLUGIN_SDK__.
(function () {
  'use strict'

  const SDK = window.__HERMES_PLUGIN_SDK__
  if (!SDK || !SDK.React || !SDK.hooks) {
    console.error('[agent-monitor] window.__HERMES_PLUGIN_SDK__ not available')
    return
  }

  const React = SDK.React
  const { useCallback, useEffect, useMemo, useRef, useState } = SDK.hooks
  const API_PREFIX = '/api/plugins/agent-monitor'

  function jsx(type, props, key) {
    const p = props || {}
    const next = key !== undefined ? Object.assign({}, p, { key }) : Object.assign({}, p)
    if (!Object.prototype.hasOwnProperty.call(next, 'children')) {
      return React.createElement(type, next)
    }
    const c = next.children
    delete next.children
    return React.createElement(type, next, c)
  }

  function jsxs(type, props, key) {
    const p = props || {}
    const next = key !== undefined ? Object.assign({}, p, { key }) : Object.assign({}, p)
    if (!Object.prototype.hasOwnProperty.call(next, 'children')) {
      return React.createElement(type, next)
    }
    const c = next.children
    delete next.children
    return Array.isArray(c)
      ? React.createElement(type, next, ...c)
      : React.createElement(type, next, c)
  }

  const webCtx = {
    rest(reqPath, opts) {
      const clean = String(reqPath || '').startsWith('/') ? String(reqPath) : '/' + String(reqPath || '')
      const url = API_PREFIX + clean
      if (!opts) return SDK.fetchJSON(url)
      const init = { method: opts.method || 'GET' }
      if (opts.body !== undefined) {
        init.headers = { 'Content-Type': 'application/json' }
        init.body = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body)
      }
      return SDK.fetchJSON(url, init)
    }
  }
`

const footer = `\n})()\n`

fs.mkdirSync(path.dirname(outPath), { recursive: true })
fs.writeFileSync(outPath, header + '\n' + src.trim() + footer, 'utf8')
console.log('Wrote', outPath, '(' + fs.statSync(outPath).size + ' bytes)')
