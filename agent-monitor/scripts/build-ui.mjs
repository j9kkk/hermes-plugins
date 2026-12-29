#!/usr/bin/env node
// Deterministic zero-dependency UI bundler for Hermes Agent Monitor.
// Single version source: plugin.yaml
// Compiles ui-src/*.js into:
//   1. desktop/plugin.js       (Hermes Desktop ESM, all modules)
//   2. dashboard/dist/index.js (Hermes Web Dashboard IIFE, excludes Desktop-only 07-surfaces.js)
//   3. dashboard/_build_meta.py (Deterministic PLUGIN_VERSION & split SERVER_*_UI_BUILD metadata)

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const pluginDir = path.resolve(__dirname, '..')
const srcDir = path.join(pluginDir, 'ui-src')
const desktopOut = path.join(pluginDir, 'desktop/plugin.js')
const webOut = path.join(pluginDir, 'dashboard/dist/index.js')
const buildMetaOut = path.join(pluginDir, 'dashboard/_build_meta.py')

const DESKTOP_ONLY_MODULES = new Set(['07-surfaces.js'])
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

function normalizeLF(text) {
  return String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

function extractYamlVersion(rawText) {
  const quoted = rawText.match(/^version:\s*(?:"([^"]*)"|'([^']*)')\s*(?:#.*)?$/m)
  if (quoted) return quoted[1] ?? quoted[2] ?? null
  const bare = rawText.match(/^version:\s*([^"'\s#]+)\s*(?:#.*)?$/m)
  return bare ? bare[1] : null
}

function readSingleVersionSource() {
  const pluginYamlPath = path.join(pluginDir, 'plugin.yaml')
  const raw = normalizeLF(fs.readFileSync(pluginYamlPath, 'utf8'))
  const version = extractYamlVersion(raw)
  if (!version) {
    throw new Error(`Could not parse top-level version from ${pluginYamlPath}`)
  }
  if (!SEMVER_RE.test(version)) {
    throw new Error(`Invalid semver version "${version}" in ${pluginYamlPath}`)
  }
  return version
}

function assertVersionConsistency(expectedVersion) {
  const checks = [
    {
      label: 'dashboard/manifest.json',
      extract: () => {
        const data = JSON.parse(fs.readFileSync(path.join(pluginDir, 'dashboard/manifest.json'), 'utf8'))
        return typeof data.version === 'string' ? data.version : null
      },
    },
    {
      label: 'catalog.yaml',
      extract: () => {
        const raw = normalizeLF(fs.readFileSync(path.join(pluginDir, 'catalog.yaml'), 'utf8'))
        return extractYamlVersion(raw)
      },
    },
    {
      label: 'pyproject.toml',
      extract: () => {
        const raw = normalizeLF(fs.readFileSync(path.join(pluginDir, 'pyproject.toml'), 'utf8'))
        const m = raw.match(/^version\s*=\s*(?:"([^"]*)"|'([^']*)')\s*(?:#.*)?$/m)
        return m ? (m[1] ?? m[2] ?? null) : null
      },
    },
    {
      label: 'package.json',
      extract: () => {
        const data = JSON.parse(fs.readFileSync(path.join(pluginDir, 'package.json'), 'utf8'))
        return typeof data.version === 'string' ? data.version : null
      },
    },
    {
      label: 'dashboard/agent_monitor_core/paths.py',
      extract: () => {
        const raw = normalizeLF(fs.readFileSync(path.join(pluginDir, 'dashboard/agent_monitor_core/paths.py'), 'utf8'))
        const m = raw.match(/^PLUGIN_VERSION\s*=\s*(?:"([^"]*)"|'([^']*)')\s*(?:#.*)?$/m)
        return m ? (m[1] ?? m[2] ?? null) : null
      },
    },
  ]

  const mismatches = []
  for (const check of checks) {
    const actual = check.extract()
    if (actual !== expectedVersion) {
      mismatches.push(`  - ${check.label}: found ${JSON.stringify(actual)}, expected ${JSON.stringify(expectedVersion)}`)
    }
  }
  if (mismatches.length > 0) {
    throw new Error(
      `Version drift detected against plugin.yaml (${expectedVersion}):\n${mismatches.join('\n')}`
    )
  }
}

function computeUiBuild(pluginVersion, sortedFiles) {
  const hash = createHash('sha256')
  hash.update(`version:${pluginVersion}\0`, 'utf8')
  for (const filename of sortedFiles) {
    const raw = normalizeLF(fs.readFileSync(path.join(srcDir, filename), 'utf8'))
    hash.update(`ui-src/${filename}\0`, 'utf8')
    hash.update(raw, 'utf8')
    hash.update('\0', 'utf8')
  }
  return hash.digest('hex').slice(0, 12)
}

function injectBuildConstants(code, pluginVersion, uiBuild) {
  const versionMarkerRe = /\/\* @build-const:PLUGIN_VERSION \*\/ const PLUGIN_VERSION = '[^']*'/g
  const buildMarkerRe = /\/\* @build-const:UI_BUILD \*\/ const UI_BUILD = '[^']*'/g
  if (!versionMarkerRe.test(code)) {
    throw new Error('Could not locate @build-const:PLUGIN_VERSION marker in ui-src/03-state.js')
  }
  if (!buildMarkerRe.test(code)) {
    throw new Error('Could not locate @build-const:UI_BUILD marker in ui-src/03-state.js')
  }
  return code
    .replace(versionMarkerRe, `const PLUGIN_VERSION = ${JSON.stringify(pluginVersion)}`)
    .replace(buildMarkerRe, `const UI_BUILD = ${JSON.stringify(uiBuild)}`)
}

function stripCommentsAndStrings(src) {
  let out = ''
  let i = 0
  const n = src.length
  while (i < n) {
    const ch = src[i]
    const next = src[i + 1]
    if (ch === '/' && next === '/') {
      while (i < n && src[i] !== '\n') { out += ' '; i++ }
    } else if (ch === '/' && next === '*') {
      out += '  '
      i += 2
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        out += src[i] === '\n' ? '\n' : ' '
        i++
      }
      if (i < n) { out += '  '; i += 2 }
    } else if (ch === '"' || ch === "'") {
      const q = ch
      out += q
      i++
      while (i < n && src[i] !== q) {
        if (src[i] === '\\') { out += '  '; i += 2; continue }
        out += src[i] === '\n' ? '\n' : ' '
        i++
      }
      if (i < n) { out += q; i++ }
    } else if (ch === '`') {
      out += '`'
      i++
      let exprDepth = 0
      while (i < n) {
        if (exprDepth === 0) {
          if (src[i] === '\\') { out += '  '; i += 2; continue }
          if (src[i] === '`') { out += '`'; i++; break }
          if (src[i] === '$' && src[i + 1] === '{') { out += '  '; i += 2; exprDepth = 1; continue }
          out += src[i] === '\n' ? '\n' : ' '
          i++
        } else {
          if (src[i] === '{') { exprDepth++; out += ' '; i++ }
          else if (src[i] === '}') { exprDepth--; out += ' '; i++ }
          else if (src[i] === '"' || src[i] === "'") {
            const q = src[i]
            out += ' '
            i++
            while (i < n && src[i] !== q) {
              if (src[i] === '\\') { out += '  '; i += 2; continue }
              out += src[i] === '\n' ? '\n' : ' '
              i++
            }
            if (i < n) { out += ' '; i++ }
          } else {
            out += src[i] === '\n' ? '\n' : ' '
            i++
          }
        }
      }
    } else {
      out += ch
      i++
    }
  }
  return out
}

function skipBalancedBracket(clean, startIdx) {
  let depth = 1
  let i = startIdx + 1
  while (i < clean.length && depth > 0) {
    if (clean[i] === '[') depth++
    else if (clean[i] === ']') depth--
    i++
  }
  return i
}

function isStaticArrayLiteral(clean, openBracketIdx) {
  const afterClose = skipBalancedBracket(clean, openBracketIdx)
  let k = afterClose
  while (k < clean.length && /\s/.test(clean[k])) k++
  return clean[k] !== '.'
}

function assertNoJsxArrayChildren(moduleFiles) {
  const violations = []
  for (const filename of moduleFiles) {
    const src = normalizeLF(fs.readFileSync(path.join(srcDir, filename), 'utf8'))
    const clean = stripCommentsAndStrings(src)
    const re = /(?:^|[^A-Za-z0-9_$.])jsx\s*\(/g
    let m
    while ((m = re.exec(clean)) !== null) {
      const callPos = m.index + m[0].lastIndexOf('jsx')
      const openParen = clean.indexOf('(', callPos)
      let depthP = 1
      let depthB = 0
      let depthK = 0
      let i = openParen + 1
      let commaPos = -1
      while (i < clean.length && depthP > 0) {
        const c = clean[i]
        if (c === '(') depthP++
        else if (c === ')') depthP--
        else if (c === '{') depthB++
        else if (c === '}') depthB--
        else if (c === '[') depthK++
        else if (c === ']') depthK--
        else if (c === ',' && depthP === 1 && depthB === 0 && depthK === 0) {
          commaPos = i
          break
        }
        i++
      }
      if (commaPos < 0) continue
      let j = commaPos + 1
      while (j < clean.length && /\s/.test(clean[j])) j++
      if (clean[j] !== '{') continue
      let b = 1
      let p = 0
      let k = 0
      j++
      while (j < clean.length && b > 0) {
        const c = clean[j]
        if (b === 1 && p === 0 && k === 0) {
          if (
            clean.slice(j, j + 8) === 'children' &&
            !/[A-Za-z0-9_$]/.test(clean[j - 1] || '') &&
            !/[A-Za-z0-9_$]/.test(clean[j + 8] || '')
          ) {
            let t = j + 8
            while (t < clean.length && /\s/.test(clean[t])) t++
            if (clean[t] === ':') {
              t++
              while (t < clean.length && /\s/.test(clean[t])) t++
              if (clean[t] === '[' && isStaticArrayLiteral(clean, t)) {
                const line = clean.slice(0, callPos).split('\n').length
                violations.push(`  - ui-src/${filename}:${line} (direct static array literal in jsx() children; use jsxs())`)
              } else {
                const isIife = /^\(\s*\(\s*\)\s*=>\s*\{/.test(clean.slice(t, t + 24))
                let vb = 0
                let vp = 0
                let vk = 0
                let u = t
                let kind = null
                while (u < clean.length) {
                  const vc = clean[u]
                  if (vb === 0 && vp === 0 && vk === 0 && (vc === ',' || vc === '}')) break
                  if (vc === '{') vb++
                  else if (vc === '}') vb--
                  else if (vc === '(') vp++
                  else if (vc === ')') vp--
                  else if (vc === '[') {
                    if (vb === 0 && vp === 0 && vk === 0 && isStaticArrayLiteral(clean, u)) {
                      let prev = u - 1
                      while (prev >= t && /\s/.test(clean[prev])) prev--
                      if (clean[prev] === '?' || clean[prev] === ':' || clean[prev] === '|' || clean[prev] === '&') {
                        kind = 'conditional static array literal in jsx() children; use jsxs()'
                      }
                    } else if (isIife && vb === 1 && vp === 1 && vk === 0 && isStaticArrayLiteral(clean, u)) {
                      const prefix = clean.slice(Math.max(t, u - 20), u)
                      if (/\breturn\s*$/.test(prefix)) {
                        kind = 'IIFE returning static array literal in jsx() children; use jsxs()'
                      }
                    }
                    vk++
                  } else if (vc === ']') vk--
                  u++
                }
                if (kind) {
                  const line = clean.slice(0, callPos).split('\n').length
                  violations.push(`  - ui-src/${filename}:${line} (${kind})`)
                }
              }
            }
          }
        }
        if (c === '{') b++
        else if (c === '}') b--
        else if (c === '(') p++
        else if (c === ')') p--
        else if (c === '[') k++
        else if (c === ']') k--
        j++
      }
    }
  }
  if (violations.length > 0) {
    throw new Error(`React jsx() array-children contract violation(s) detected:\n${violations.join('\n')}`)
  }
}

function parseI18nBlock(src, localeKey) {
  const startRe = new RegExp(`^\\s*${localeKey}\\s*:\\s*\\{\\s*$`, 'm')
  const match = startRe.exec(src)
  if (!match) {
    throw new Error(`Could not locate I18N.${localeKey} block in ui-src/01-i18n.js`)
  }
  const blockStart = match.index + match[0].length
  const map = new Map()
  const duplicates = []
  let i = blockStart
  const n = src.length
  while (i < n) {
    // Skip whitespace & comments
    while (i < n) {
      if (/\s/.test(src[i])) { i++; continue }
      if (src[i] === '/' && src[i + 1] === '/') {
        while (i < n && src[i] !== '\n') i++
        continue
      }
      if (src[i] === '/' && src[i + 1] === '*') {
        i += 2
        while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++
        i += 2
        continue
      }
      break
    }
    if (i >= n || src[i] === '}') break
    // Parse identifier key
    const keyMatch = /^([A-Za-z_$][A-Za-z0-9_$]*)\s*:\s*/.exec(src.slice(i))
    if (!keyMatch) {
      const line = src.slice(0, i).split('\n').length
      throw new Error(`Unexpected token in I18N.${localeKey} at ui-src/01-i18n.js:${line}`)
    }
    const key = keyMatch[1]
    i += keyMatch[0].length
    const quote = src[i]
    if (quote !== "'" && quote !== '"') {
      const line = src.slice(0, i).split('\n').length
      throw new Error(`Expected quoted string for I18N.${localeKey}.${key} at ui-src/01-i18n.js:${line}`)
    }
    i++
    let val = ''
    while (i < n && src[i] !== quote) {
      if (src[i] === '\\' && i + 1 < n) {
        const esc = src[i + 1]
        if (esc === 'n') val += '\n'
        else if (esc === 't') val += '\t'
        else val += esc
        i += 2
        continue
      }
      val += src[i]
      i++
    }
    if (src[i] !== quote) {
      throw new Error(`Unterminated string literal for I18N.${localeKey}.${key}`)
    }
    i++
    while (i < n && /\s/.test(src[i])) i++
    if (src[i] === ',') i++
    if (map.has(key)) duplicates.push(key)
    map.set(key, val)
  }
  return { map, duplicates, endPos: i }
}

function extractPlaceholders(str) {
  const set = new Set()
  const re = /\{([A-Za-z0-9_]+)\}/g
  let m
  while ((m = re.exec(str)) !== null) {
    set.add(m[1])
  }
  return Array.from(set).sort()
}

function assertI18nIntegrity(moduleFiles) {
  const i18nPath = path.join(srcDir, '01-i18n.js')
  const raw = normalizeLF(fs.readFileSync(i18nPath, 'utf8'))
  const en = parseI18nBlock(raw, 'en')
  const zh = parseI18nBlock(raw, 'zh')

  const errors = []
  if (en.duplicates.length > 0) errors.push(`  - Duplicate keys in I18N.en: ${en.duplicates.join(', ')}`)
  if (zh.duplicates.length > 0) errors.push(`  - Duplicate keys in I18N.zh: ${zh.duplicates.join(', ')}`)

  const missingInZh = []
  const missingInEn = []
  const placeholderMismatches = []

  for (const [k, enVal] of en.map.entries()) {
    if (!zh.map.has(k)) {
      missingInZh.push(k)
      continue
    }
    const enPh = extractPlaceholders(enVal)
    const zhPh = extractPlaceholders(zh.map.get(k))
    if (enPh.join(',') !== zhPh.join(',')) {
      placeholderMismatches.push(`  - ${k}: en=[${enPh.join(', ')}] vs zh=[${zhPh.join(', ')}]`)
    }
  }
  for (const k of zh.map.keys()) {
    if (!en.map.has(k)) missingInEn.push(k)
  }

  if (missingInZh.length > 0) errors.push(`  - Keys missing in I18N.zh: ${missingInZh.join(', ')}`)
  if (missingInEn.length > 0) errors.push(`  - Keys missing in I18N.en: ${missingInEn.join(', ')}`)
  if (placeholderMismatches.length > 0) {
    errors.push(`  - Placeholder mismatches between EN and ZH:\n${placeholderMismatches.join('\n')}`)
  }

  if (errors.length > 0) {
    throw new Error(`i18n EN/ZH parity check failed in ui-src/01-i18n.js:\n${errors.join('\n')}`)
  }

  // Dead-key check across all ui-src/*.js outside the I18N dictionary definition (warn in Phase 1)
  const corpusParts = []
  for (const filename of moduleFiles) {
    const text = normalizeLF(fs.readFileSync(path.join(srcDir, filename), 'utf8'))
    if (filename === '01-i18n.js') {
      const i18nDecl = text.indexOf('const I18N =')
      const trDecl = text.indexOf('function tr(')
      if (i18nDecl >= 0 && trDecl > i18nDecl) {
        corpusParts.push(text.slice(0, i18nDecl) + '\n' + text.slice(trDecl))
      }
    } else {
      corpusParts.push(text)
    }
  }
  const corpus = corpusParts.join('\n')
  const deadKeys = []
  for (const k of en.map.keys()) {
    if (!corpus.includes(`'${k}'`) && !corpus.includes(`"${k}"`)) {
      deadKeys.push(k)
    }
  }
  if (deadKeys.length > 0) {
    throw new Error(`Unused i18n key(s) detected in ui-src/01-i18n.js (${deadKeys.length}): ${deadKeys.join(', ')}`)
  }
}

const pluginVersion = readSingleVersionSource()
assertVersionConsistency(pluginVersion)

const moduleFiles = fs
  .readdirSync(srcDir)
  .filter(f => f.endsWith('.js'))
  .sort()

if (moduleFiles.length === 0) {
  throw new Error(`No UI source modules found under ${srcDir}`)
}

// Run zero-dependency build-time static checks before emitting bundles
assertI18nIntegrity(moduleFiles)
assertNoJsxArrayChildren(moduleFiles)

const webModuleFiles = moduleFiles.filter(f => !DESKTOP_ONLY_MODULES.has(f))
const desktopUiBuild = computeUiBuild(pluginVersion, moduleFiles)
const webUiBuild = computeUiBuild(pluginVersion, webModuleFiles)

const readChunk = (f) => {
  const body = normalizeLF(fs.readFileSync(path.join(srcDir, f), 'utf8')).trim()
  return `// === module: ui-src/${f} ===\n${body}`
}

const desktopChunks = moduleFiles.map(readChunk)
const webChunks = webModuleFiles.map(readChunk)

const desktopHeader = `// Agent Telemetry Monitor & Cost Ledger — Native Hermes Desktop Plugin
// Auto-generated from ui-src/*.js by scripts/build-ui.mjs (zero external build dependencies).
// Loaded uncompiled by Hermes Desktop using @hermes/plugin-sdk, react, and react/jsx-runtime.

import sdk, {
  KANBAN_CARD_AREAS,
  PALETTE_AREA,
  ROUTES_AREA,
  SESSION_ROW_AREAS,
  SIDEBAR_NAV_AREA,
  STATUSBAR_AREAS,
  atom,
  host,
  useValue,
} from '@hermes/plugin-sdk'
import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'
`

const desktopCode = injectBuildConstants(
  normalizeLF(`${desktopHeader}\n${desktopChunks.join('\n\n')}\n`),
  pluginVersion,
  desktopUiBuild
)
fs.mkdirSync(path.dirname(desktopOut), { recursive: true })
fs.writeFileSync(desktopOut, desktopCode, 'utf8')

// Build Web Dashboard IIFE bundle from shared ui-src modules (01..06; zero Desktop-only dead code)
let webBody = injectBuildConstants(normalizeLF(webChunks.join('\n\n')), pluginVersion, webUiBuild)

const openSessionMarkerRe = /\/\* @web-replace-start:openNativeSession \*\/[\s\S]*?\/\* @web-replace-end:openNativeSession \*\//
if (!openSessionMarkerRe.test(webBody)) {
  throw new Error('Could not locate @web-replace-start:openNativeSession marker in ui-src/03-state.js')
}
webBody = webBody.replace(
  openSessionMarkerRe,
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

const webFlagMarker = '/* @web-flag:IS_WEB_DASHBOARD */ const IS_WEB_DASHBOARD = false'
if (!webBody.includes(webFlagMarker)) {
  throw new Error('Could not locate @web-flag:IS_WEB_DASHBOARD marker in ui-src/03-state.js')
}
webBody = webBody.replace(webFlagMarker, 'const IS_WEB_DASHBOARD = true')

const webHeightMarker = '/* @web-root-height */ height: 100%; overflow: hidden;'
if (!webBody.includes(webHeightMarker)) {
  throw new Error('Could not locate @web-root-height marker in ui-src/02-styles.js')
}
webBody = webBody.replace(webHeightMarker, 'min-height: calc(100vh - 64px); overflow-x: hidden; overflow-y: auto;')

const webHeader = `// Agent Telemetry Monitor & Cost Ledger — Hermes Web Dashboard Plugin Bundle
// Auto-generated from ui-src/*.js (excluding Desktop-only surfaces) by scripts/build-ui.mjs
// Registers via window.__HERMES_PLUGINS__.register('agent-monitor', ...) using window.__HERMES_PLUGIN_SDK__.
(function () {
  'use strict'

  const SDK = window.__HERMES_PLUGIN_SDK__
  if (!SDK || !SDK.React || !SDK.hooks) {
    console.error('[agent-monitor] window.__HERMES_PLUGIN_SDK__ not available')
    return
  }

  const React = SDK.React
  const memo = React.memo || (c => c)
  const { useCallback, useEffect, useMemo, useRef, useState } = SDK.hooks
  const useLayoutEffect = SDK.hooks.useLayoutEffect || useEffect
  const rawBasePath = typeof window !== 'undefined' && window.__HERMES_BASE_PATH__ ? String(window.__HERMES_BASE_PATH__) : ''
  const normalizedBasePath = rawBasePath ? (rawBasePath.startsWith('/') ? rawBasePath : '/' + rawBasePath).replace(/\\/+$/, '') : ''
  const API_PREFIX = normalizedBasePath + '/api/plugins/agent-monitor'

  function atom(initial) {
    let val = initial
    const listeners = new Set()
    return {
      get() { return val },
      set(next) {
        if (Object.is(val, next)) return
        val = next
        listeners.forEach(fn => { try { fn(val) } catch {} })
      },
      listen(fn) {
        listeners.add(fn)
        return () => listeners.delete(fn)
      },
    }
  }

  function useValue(store) {
    const [val, setVal] = useState(() => (store && typeof store.get === 'function' ? store.get() : undefined))
    useEffect(() => {
      if (!store || typeof store.listen !== 'function') return
      setVal(store.get())
      return store.listen(setVal)
    }, [store])
    return val
  }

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
      const method = String(opts.method || 'GET').toUpperCase()
      const init = { method }
      if (method !== 'GET' && method !== 'HEAD') {
        init.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {})
        init.body = opts.body === undefined
          ? '{}'
          : (typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body))
      } else if (opts.headers) {
        init.headers = opts.headers
      }
      return SDK.fetchJSON(url, init)
    },
    onEvent: typeof SDK.onEvent === 'function' ? SDK.onEvent.bind(SDK) : undefined,
  }
`

const webFooter = `
function WebAgentMonitorPage() {
  return jsx(AgentMonitorPage, { ctx: webCtx })
}

if (window.__HERMES_PLUGINS__ && typeof window.__HERMES_PLUGINS__.register === 'function') {
  window.__HERMES_PLUGINS__.register('agent-monitor', WebAgentMonitorPage)
}
})()
`

const webCode = normalizeLF(`${webHeader}\n${webBody}\n${webFooter}`)
fs.mkdirSync(path.dirname(webOut), { recursive: true })
fs.writeFileSync(webOut, webCode, 'utf8')

// Deterministically emit dashboard/_build_meta.py (zero timestamps, zero git calls)
const buildMetaPy = normalizeLF(`"""Auto-generated UI build metadata written by scripts/build-ui.mjs.

Do not hand-edit. Contains deterministic version and UI content fingerprints only
(no timestamps, no git hashes) so repeated builds produce byte-identical artifacts.
"""
from __future__ import annotations

PLUGIN_VERSION = ${JSON.stringify(pluginVersion)}
SERVER_UI_BUILD = ${JSON.stringify(desktopUiBuild)}
SERVER_DESKTOP_UI_BUILD = ${JSON.stringify(desktopUiBuild)}
SERVER_WEB_UI_BUILD = ${JSON.stringify(webUiBuild)}
`)
fs.mkdirSync(path.dirname(buildMetaOut), { recursive: true })
fs.writeFileSync(buildMetaOut, buildMetaPy, 'utf8')

// Syntax-verify both generated JS artifacts immediately
execFileSync(process.execPath, ['--check', desktopOut], { stdio: 'inherit' })
execFileSync(process.execPath, ['--check', webOut], { stdio: 'inherit' })

console.log(
  `Built v${pluginVersion} (desktopUiBuild=${desktopUiBuild}, webUiBuild=${webUiBuild}): desktop (${fs.statSync(desktopOut).size} bytes, ${moduleFiles.length} modules), web (${fs.statSync(webOut).size} bytes, ${webModuleFiles.length} modules), _build_meta.py`
)
