import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import plugin, { effectiveBootFileBudgets, effectiveBootMaxChars } from '../lib/index.js'
import { INDEX_SUMMARY_MAX } from '../lib/index-page.js'
import { extractReferencedPages } from '../lib/pages.js'
import { MemoryConfigStore } from '../lib/config-store.js'

/** Minimal fake Cordis ctx (prompt contexts + no-op services). */
function makeCtx() {
  const calls = []
  const ctx = {
    systemPrompt: {
      context(value) {
        calls.push(['systemPrompt', value])
        return () => {}
      },
    },
    skills: { register: () => () => {} },
    logger: { info() {}, warn() {} },
    on: () => () => {},
    effect() {},
    inject() {},
    agents: { list: () => [], get: () => undefined },
  }
  return { ctx, calls }
}

function store() {
  const dir = mkdtempSync(join(tmpdir(), 'memory-regression-'))
  writeFileSync(join(dir, 'SOUL.md'), 'SOUL-BODY\n')
  writeFileSync(join(dir, 'MEMORY.md'), 'MEMORY-BODY\n')
  writeFileSync(join(dir, 'index.md'), '# Memory Index\n\n- [p](x.md) — page.\n')
  return dir
}

test('#17 scaffold copy and the embedded skill use the same summary limit as the linter', () => {
  const scaffold = readFileSync(new URL('../lib/scaffold.js', import.meta.url), 'utf8')
  const skill = readFileSync(new URL('../skills/memory.md', import.meta.url), 'utf8')
  for (const source of [scaffold, skill]) {
    assert.ok(source.includes(`≤ ${INDEX_SUMMARY_MAX} 字`), `copy must say ≤ ${INDEX_SUMMARY_MAX} 字`)
    assert.ok(!source.includes('≤ 80 字'), 'stale 80-char copy would fail a fresh lint')
    assert.ok(!source.includes('≤ 100 字'), 'stale 100-char copy would fail a fresh lint')
  }
})

test('#16 boot budget is a real persisted hot setting', () => {
  const dir = mkdtempSync(join(tmpdir(), 'memory-boot-config-'))
  const path = join(dir, 'memory.json')
  const first = new MemoryConfigStore({ path, base: { memoryDir: dir } })
  first.update({ bootMaxChars: 6000, bootFileBudgets: { 'index.md': 2000 } })
  assert.equal(first.get().bootMaxChars, 6000)
  assert.deepEqual(first.get().bootFileBudgets, { 'index.md': 2000 })

  // Persisted: a fresh store loads the user values, not the composition default.
  const reloaded = new MemoryConfigStore({ path, base: { memoryDir: dir } })
  assert.equal(reloaded.get().bootMaxChars, 6000)
  assert.deepEqual(reloaded.get().bootFileBudgets, { 'index.md': 2000 })
})

test('#16 effective budget helpers prefer the resolved user settings', () => {
  assert.equal(effectiveBootMaxChars({ bootMaxChars: 7000 }), 7000)
  assert.equal(effectiveBootMaxChars({}), 12000)
  assert.equal(effectiveBootMaxChars({ bootMaxChars: 100 }), 12000, 'below the 512 floor')
  assert.deepEqual(effectiveBootFileBudgets({ bootFileBudgets: { 'index.md': 900 } }), { 'index.md': 900 })
  assert.equal(effectiveBootFileBudgets({}), undefined)
})

test('#16 the boot block honours the budget stored in memory.json', () => {
  const dir = store()
  // A long index must be truncated once the user lowers the budget via the store.
  writeFileSync(join(dir, 'index.md'), `${'- row\n'.repeat(400)}`)
  const configFile = join(dir, 'memory.json')
  writeFileSync(configFile, JSON.stringify({ bootMaxChars: 700 }))
  const { ctx, calls } = makeCtx()
  const dispose = plugin(ctx, { memoryDir: dir, configFile })
  const boot = calls.find(([service, value]) => service === 'systemPrompt' && value.name === 'memory-boot')
  assert.ok(boot !== undefined)
  const text = boot[1].text({ agent: undefined })
  assert.ok(text.length > 0)
  assert.ok(text.length <= 760, `boot block should be capped by the stored 700 chars, got ${text.length}`)
  dispose()
})

test('#14 Chinese page paths are recognised (last_access stamping)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'memory-cjk-pages-'))
  mkdirSync(join(dir, 'projects'), { recursive: true })
  writeFileSync(join(dir, 'projects', '项目记录.md'), '---\ntitle: 项目记录\n---\n\n正文\n')
  assert.deepEqual(
    extractReferencedPages('见 projects/项目记录.md', dir, ['projects']),
    ['projects/项目记录.md'],
  )
  // Non-existent paths stay filtered out by known.has().
  assert.deepEqual(extractReferencedPages('见 projects/不存在.md', dir, ['projects']), [])
})

test('#15 memory prompt contexts are registered with interpolate: false', () => {
  const dir = store()
  const { ctx, calls } = makeCtx()
  const dispose = plugin(ctx, { memoryDir: dir, configFile: join(dir, 'memory.json') })
  const segments = calls.filter(([service]) => service === 'systemPrompt').map(([, value]) => value)
  assert.equal(segments.length, 3, 'boot + recent + retrieval')
  for (const segment of segments) {
    assert.equal(segment.interpolate, false, `${segment.name} must not interpolate literal {{...}}`)
  }
  dispose()
})
