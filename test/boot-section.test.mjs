import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import plugin from '../lib/index.js'

/** Fake Cordis ctx whose systemPrompt exposes both section() and context(). */
function makeCtx() {
  const calls = []
  const ctx = {
    systemPrompt: {
      section(value) {
        calls.push(['section', value])
        return () => {}
      },
      context(value) {
        calls.push(['context', value])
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
  const dir = mkdtempSync(join(tmpdir(), 'memory-boot-section-'))
  writeFileSync(join(dir, 'SOUL.md'), 'SOUL-BOOT-MARK\n')
  writeFileSync(join(dir, 'MEMORY.md'), 'MEMORY-BOOT-MARK\n')
  writeFileSync(join(dir, 'index.md'), '# Memory Index\n\n- [p](x.md) — page.\n')
  return dir
}

test('memory-boot uses the static system section when available, not a runtime context', () => {
  const dir = store()
  const { ctx, calls } = makeCtx()
  const dispose = plugin(ctx, { memoryDir: dir, configFile: join(dir, 'memory.json') })
  const boot = calls.find(([, value]) => value.name === 'memory-boot')
  assert.ok(boot !== undefined, 'memory-boot registered')
  assert.equal(boot[0], 'section', 'boot must be a static system prompt section, not a user-role runtime-context snapshot')
  assert.equal(boot[1].order, 9500, 'boot section sits after tool docs / before adapter sections')
  assert.equal(boot[1].interpolate, false, 'literal {{...}} in memory pages must not interpolate')
  const text = boot[1].text({ agent: undefined })
  assert.ok(text.includes('SOUL-BOOT-MARK'), 'boot text still renders SOUL')
  assert.ok(text.includes('MEMORY-BOOT-MARK'), 'boot text still renders MEMORY')
  assert.equal(calls.filter(([kind]) => kind === 'context').length, 2, 'only recent + retrieval stay runtime contexts')
  dispose()
})

test('older DSH without section() still falls back to context() for the boot block', () => {
  const dir = store()
  const calls = []
  const ctx = {
    systemPrompt: { context(value) { calls.push(value); return () => {} } },
    skills: { register: () => () => {} },
    logger: { info() {}, warn() {} },
    on: () => () => {},
    effect() {},
    inject() {},
    agents: { list: () => [], get: () => undefined },
  }
  const dispose = plugin(ctx, { memoryDir: dir, configFile: join(dir, 'memory.json') })
  const boot = calls.find((value) => value.name === 'memory-boot')
  assert.ok(boot !== undefined, 'fallback still registers memory-boot')
  assert.equal(boot.order, -200, 'fallback keeps the runtime-context order')
  dispose()
})
