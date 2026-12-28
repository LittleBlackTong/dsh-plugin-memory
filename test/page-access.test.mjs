import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import plugin from '../lib/index.js'
import { today } from '../lib/pages.js'

/**
 * Fake Cordis ctx that actually dispatches events, plus a root agent wired the
 * way the plugin expects one (ctx.effect/on, status, inbox, followup).
 */
function makeFakeCtx() {
  const listeners = new Map()
  const calls = []
  const ctx = {
    systemPrompt: {
      context(value) {
        calls.push(['systemPrompt', value])
        return () => {}
      },
    },
    skills: {
      register(value) {
        calls.push(['skills', value])
        return () => {}
      },
    },
    logger: { info() {}, warn() {} },
    on(event, handler) {
      const set = listeners.get(event) ?? new Set()
      set.add(handler)
      listeners.set(event, set)
      return () => set.delete(handler)
    },
    emit(event, payload) {
      for (const handler of listeners.get(event) ?? []) handler(payload)
    },
    inject() {},
    effect(fn) {
      // Cordis runs the callback immediately and treats its return value as
      // the cleanup; deferring it would silently skip every registration.
      const cleanup = fn()
      return () => cleanup?.()
    },
  }
  const agents = []
  const makeAgent = (id) => {
    const agent = {
      id,
      status: 'idle',
      inbox: { nextStep: [] },
      followup() {},
      ctx: {
        on: ctx.on,
        // Same Cordis semantics as the root ctx: run now, return the cleanup.
        effect(fn) {
          const cleanup = fn()
          return () => cleanup?.()
        },
      },
    }
    agents.push(agent)
    return agent
  }
  // The tracker uses `agents.get(id)` as a liveness check when electing the
  // active session, so a live agent must be findable there.
  const registry = {
    roots: () => agents,
    get: (id) => agents.find((a) => a.id === id),
  }
  ctx.agents = registry
  return { ctx, calls, makeAgent }
}

const CFG_BASE = {
  scaffold: false,
  autoCommit: false,
  digestNudgeEnabled: false,
  recallEnabled: false,
}

function makeStore(files) {
  const dir = mkdtempSync(join(tmpdir(), 'memory-access-'))
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dir, rel)
    mkdirSync(join(abs, '..'), { recursive: true })
    writeFileSync(abs, content, 'utf8')
  }
  return dir
}

function page(lastAccess, extra = '') {
  return `---\ntitle: t\ndate: 2026-01-01\ntype: user\nsalience: 2\nlast_access: ${lastAccess}\ntags: []\nsources: []\n---\n\n${extra}body\n`
}

function segmentOf(calls) {
  const entry = calls.filter(([service, value]) => service === 'systemPrompt' && value?.name === 'memory-retrieval').at(-1)
  return entry?.[1]
}

test('index.md links are routes, not reads: boot does not stamp linked pages', () => {
  const dir = makeStore({
    'SOUL.md': '# soul\n',
    'MEMORY.md': '# memory\n',
    'index.md': '# Memory Index\n\n- [p](user/profile.md) — 用户档案\n- [q](user/preferences.md) — 偏好\n',
    'user/profile.md': page('2020-01-01'),
    'user/preferences.md': page('2020-01-01'),
    // Dot-files are working notes (e.g. .handoff.md), never pages.
    '.handoff.md': '---\ntitle: handoff\n---\n交接\n',
  })
  const { ctx, makeAgent } = makeFakeCtx()
  const dispose = plugin(ctx, { ...CFG_BASE, memoryDir: dir, configFile: join(dir, 'memory.json') })
  const agent = makeAgent('root-1')
  ctx.emit('agent/created', { agent })
  ctx.emit('agent/inbox/inserted', { agent, message: { source: { kind: 'system' } } })
  ctx.emit('agent/inbox/inserted', { agent, message: { source: { kind: 'user' } } })
  assert.match(readFileSync(join(dir, 'user/profile.md'), 'utf8'), /last_access: 2020-01-01/)
  assert.match(readFileSync(join(dir, 'user/preferences.md'), 'utf8'), /last_access: 2020-01-01/)
  dispose()
  rmSync(dir, { recursive: true, force: true })
})

test('bootFiles entries that are real pages are stamped, once per session', () => {
  const dir = makeStore({
    'SOUL.md': '# soul\n',
    'index.md': '# Memory Index\n\n- [p](user/profile.md) — 用户档案\n',
    'user/profile.md': page('2020-01-01'),
    'user/preferences.md': page('2020-01-01'),
  })
  const { ctx, makeAgent } = makeFakeCtx()
  const dispose = plugin(ctx, {
    ...CFG_BASE,
    memoryDir: dir,
    bootFiles: ['SOUL.md', 'index.md', 'user/profile.md'],
    configFile: join(dir, 'memory.json'),
  })
  const agent = makeAgent('root-1')
  ctx.emit('agent/created', { agent })
  // Nothing is stamped until the session's first real user message (gate 1).
  assert.match(readFileSync(join(dir, 'user/profile.md'), 'utf8'), /last_access: 2020-01-01/)
  ctx.emit('agent/inbox/inserted', { agent, message: { source: { kind: 'system' } } })
  assert.match(readFileSync(join(dir, 'user/profile.md'), 'utf8'), /last_access: 2020-01-01/)
  ctx.emit('agent/inbox/inserted', { agent, message: { source: { kind: 'user' } } })
  assert.match(readFileSync(join(dir, 'user/profile.md'), 'utf8'), new RegExp(`last_access: ${today()}`))
  assert.match(readFileSync(join(dir, 'user/preferences.md'), 'utf8'), /last_access: 2020-01-01/)
  // A second turn rewrites the page back by hand: once per session is enough.
  writeFileSync(join(dir, 'user/profile.md'), page('2020-01-01'), 'utf8')
  ctx.emit('agent/inbox/inserted', { agent, message: { source: { kind: 'user' } } })
  assert.match(readFileSync(join(dir, 'user/profile.md'), 'utf8'), /last_access: 2020-01-01/)
  dispose()
  rmSync(dir, { recursive: true, force: true })
})

test('trackPageAccess: false from composition config disables stamping', () => {
  const dir = makeStore({
    'SOUL.md': '# soul\n',
    'index.md': '# index\n',
    'user/profile.md': page('2020-01-01'),
  })
  const { ctx, makeAgent } = makeFakeCtx()
  const dispose = plugin(ctx, {
    ...CFG_BASE,
    memoryDir: dir,
    bootFiles: ['SOUL.md', 'user/profile.md'],
    trackPageAccess: false,
    configFile: join(dir, 'memory.json'),
  })
  const agent = makeAgent('root-1')
  ctx.emit('agent/created', { agent })
  ctx.emit('agent/inbox/inserted', { agent, message: { source: { kind: 'user' } } })
  assert.match(readFileSync(join(dir, 'user/profile.md'), 'utf8'), /last_access: 2020-01-01/)
  dispose()
  rmSync(dir, { recursive: true, force: true })
})

test('trackPageAccess hot setting in memory.json disables stamping', () => {
  const dir = makeStore({
    'SOUL.md': '# soul\n',
    'index.md': '# index\n',
    'user/profile.md': page('2020-01-01'),
  })
  const configFile = join(dir, 'memory.json')
  writeFileSync(configFile, JSON.stringify({ trackPageAccess: false }), 'utf8')
  const { ctx, makeAgent } = makeFakeCtx()
  const dispose = plugin(ctx, {
    ...CFG_BASE,
    memoryDir: dir,
    bootFiles: ['SOUL.md', 'user/profile.md'],
    configFile,
  })
  const agent = makeAgent('root-1')
  ctx.emit('agent/created', { agent })
  ctx.emit('agent/inbox/inserted', { agent, message: { source: { kind: 'user' } } })
  assert.match(readFileSync(join(dir, 'user/profile.md'), 'utf8'), /last_access: 2020-01-01/)
  dispose()
  rmSync(dir, { recursive: true, force: true })
})

test('recalled pages are stamped; noise turns and dropped hits are not', () => {
  const dir = makeStore({
    'SOUL.md': '# soul\n',
    'index.md': '# Memory Index\n\n- [a](projects/a.md) — 时间轴\n',
    'projects/a.md': page('2020-01-01', '时间轴按天密度概览，支持搜索与类型过滤。\n\n'),
    'projects/b.md': page('2020-01-01', '每周一导出上一周的表格。\n\n'),
  })
  // Give the fixture a real frontmatter title/tags the way pages do.
  writeFileSync(join(dir, 'projects/a.md'), [
    '---', 'title: 时间轴视图', 'date: 2026-01-01', 'type: project', 'salience: 2',
    'last_access: 2020-01-01', 'tags: [timeline]', 'sources: []', '---', '', '时间轴按天密度概览，支持搜索与类型过滤。',
  ].join('\n'), 'utf8')
  writeFileSync(join(dir, 'projects/b.md'), [
    '---', 'title: 数据导出', 'date: 2026-01-01', 'type: project', 'salience: 2',
    'last_access: 2020-01-01', 'tags: [export]', 'sources: []', '---', '', '每周一导出上一周的表格。',
  ].join('\n'), 'utf8')
  const { ctx, calls, makeAgent } = makeFakeCtx()
  const dispose = plugin(ctx, { ...CFG_BASE, memoryDir: dir, configFile: join(dir, 'memory.json') })
  const agent = makeAgent('root-1')
  ctx.emit('agent/created', { agent })

  // A bare acknowledgement must not retrieve — and must not stamp anything.
  ctx.emit('agent/inbox/inserted', { agent, message: { source: { kind: 'user' }, content: '好的' } })
  assert.equal(segmentOf(calls).text({ agent }), '')
  assert.match(readFileSync(join(dir, 'projects/a.md'), 'utf8'), /last_access: 2020-01-01/)

  ctx.emit('agent/inbox/inserted', { agent, message: { source: { kind: 'user' }, content: '时间轴 检索 怎么用' } })
  const text = segmentOf(calls).text({ agent })
  assert.ok(text.includes('projects/a.md'), text)
  assert.ok(!text.includes('projects/b.md'), 'unrelated pages stay out of the block')
  assert.match(readFileSync(join(dir, 'projects/a.md'), 'utf8'), new RegExp(`last_access: ${today()}`))
  assert.match(readFileSync(join(dir, 'projects/b.md'), 'utf8'), /last_access: 2020-01-01/)
  dispose()
  rmSync(dir, { recursive: true, force: true })
})

test('bootFileBudgets flows from composition config into the rendered block', () => {
  const dir = makeStore({
    'SOUL.md': 'S'.repeat(3000),
    'MEMORY.md': 'M'.repeat(3000),
    'index.md': 'I'.repeat(3000),
  })
  const { ctx, calls } = makeFakeCtx()
  const dispose = plugin(ctx, {
    ...CFG_BASE,
    memoryDir: dir,
    bootMaxChars: 4000,
    bootFileBudgets: { 'index.md': 3000 },
    configFile: join(dir, 'memory.json'),
  })
  const boot = calls.find(([service]) => service === 'systemPrompt')[1]
  const block = boot.text()
  assert.ok(block.includes('IIII'), 'index.md was injected')
  const indexSection = block.slice(block.indexOf('### index.md'))
  assert.ok(indexSection.includes('I'.repeat(500)), 'index is not squeezed into a tiny share')
  dispose()
  rmSync(dir, { recursive: true, force: true })
})
