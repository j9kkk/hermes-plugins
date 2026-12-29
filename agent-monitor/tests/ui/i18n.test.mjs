import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const UI_SRC_DIR = path.join(ROOT, 'ui-src')

function loadI18nModule() {
  const src = fs.readFileSync(path.join(UI_SRC_DIR, '01-i18n.js'), 'utf8')
  const sandbox = {
    atom: (v) => ({ get: () => v, set: (n) => { v = n }, listen: () => () => {} }),
    localStorage: { getItem: () => null, setItem: () => {} },
    navigator: { language: 'en-US' },
    __exports: null,
  }
  vm.runInNewContext(`${src}\n__exports = { I18N, tr, detectInitialLang };`, sandbox)
  return sandbox.__exports
}

function extractPlaceholders(str) {
  return Array.from(new Set(Array.from(String(str).matchAll(/\{([A-Za-z0-9_]+)\}/g), m => m[1]))).sort()
}

test('I18N en and zh dictionaries have 100% key parity and placeholder parity', () => {
  const { I18N } = loadI18nModule()
  const enKeys = Object.keys(I18N.en).sort()
  const zhKeys = Object.keys(I18N.zh).sort()

  assert.deepEqual(enKeys, zhKeys, 'EN and ZH key sets must match exactly')
  assert.ok(enKeys.length > 150, `Expected >150 i18n keys, found ${enKeys.length}`)

  for (const key of enKeys) {
    assert.equal(typeof I18N.en[key], 'string', `I18N.en.${key} must be a string`)
    assert.equal(typeof I18N.zh[key], 'string', `I18N.zh.${key} must be a string`)
    assert.ok(I18N.en[key].length > 0, `I18N.en.${key} must be non-empty`)
    assert.ok(I18N.zh[key].length > 0, `I18N.zh.${key} must be non-empty`)
    assert.deepEqual(
      extractPlaceholders(I18N.en[key]),
      extractPlaceholders(I18N.zh[key]),
      `Placeholder mismatch for key "${key}"`
    )
  }
})

test('zero unused dead i18n keys across ui-src/*.js', () => {
  const { I18N } = loadI18nModule()
  const files = fs.readdirSync(UI_SRC_DIR).filter(f => f.endsWith('.js')).sort()
  const corpusParts = []
  for (const f of files) {
    const text = fs.readFileSync(path.join(UI_SRC_DIR, f), 'utf8')
    if (f === '01-i18n.js') {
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
  const dead = Object.keys(I18N.en).filter(k => !corpus.includes(`'${k}'`) && !corpus.includes(`"${k}"`))
  assert.deepEqual(dead, [], `Found unused i18n keys: ${dead.join(', ')}`)
})

test('tr() safely substitutes special replacement tokens ($&, $$, $\', $1) and regex metacharacters', () => {
  const { tr } = loadI18nModule()
  const tricky = "$& $$ $' $` $1 [a-z]+ (foo)* \\d+"
  assert.equal(
    tr('prErrDuplicateChannel', 'en', { name: tricky }),
    `Channel "${tricky}" already exists.`
  )
  assert.equal(
    tr('prErrDuplicateChannel', 'zh', { name: tricky }),
    `渠道「${tricky}」已存在。`
  )
  // Nullish variable values render as empty string, not "null"/"undefined"
  assert.equal(tr('sourcesCount', 'en', { n: null }), ' sources')
  assert.equal(tr('sourcesCount', 'en', { n: undefined }), ' sources')
  // Unknown key falls back to key name
  assert.equal(tr('nonExistentKeyForTest', 'en'), 'nonExistentKeyForTest')
  // Unknown locale falls back to EN
  assert.equal(tr('viewHud', 'fr'), 'LIVE HUD')
})
