import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import plugin from '../lib/index.js'

test('reloading with live root agents re-attaches them so injection resumes on the next user message', () => {
  const dir = mkdtempSync(join(tmpdir(), 'memory-reload-attach-'))
  writeFileSync(join(dir, 'SOUL.md'), 'SOUL\n')
  writeFileSync(join(dir, 'MEMORY.md'), 'MEMORY\n')
  writeFileSync(join(dir, 'index.md'), '# Index\n')
  let effects = 0
  const agent = {
    id: 'session-root-1',
    session: { header: {} },
    ctx: { effect(fn) { effects += 1; return fn() }, on() { return () => {} } },
  }
  const ctx = {
    systemPrompt: { section: () => () => {}, context: () => () => {} },
    skills: { register: () => () => {} },
    logger: { info() {}, warn() {} },
    on: () => () => {},
    effect(fn) { const d = fn(); return typeof d === 'function' ? d : () => {} },
    inject() {},
    agents: { list: () => [agent], roots: () => [agent], get: (id) => (id === agent.id ? agent : undefined) },
  }
  const dispose = plugin(ctx, { memoryDir: dir, configFile: join(dir, 'memory.json') })
  assert.ok(effects > 0, 'live root agent should be attached during plugin apply')
  dispose()
})
