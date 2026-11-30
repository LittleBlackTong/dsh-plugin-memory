import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import plugin from '../lib/index.js'

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-inject-'))
  mkdirSync(join(dir, 'projects'), { recursive: true })
  writeFileSync(join(dir, 'projects', 'a.md'), [
    '---',
    'title: 时间轴视图',
    'tags: [timeline]',
    '---',
    '',
    '时间轴按天密度概览，支持搜索与类型过滤。',
  ].join('\n'))
  writeFileSync(join(dir, 'projects', 'b.md'), [
    '---',
    'title: 数据导出',
    'tags: [export]',
    '---',
    '',
    '每周一导出上一周的 5 个 xlsx。',
  ].join('\n'))
  return dir
}

function harness(extraConfig = {}) {
  const dir = fixture()
  const calls = []
  const pluginListeners = []
  const agentListeners = []
  const agent = {
    id: 'agent-1',
    session: { header: { cwd: dir } },
    ctx: {
      on(event, cb) {
        agentListeners.push({ event, cb })
        return () => {}
      },
      effect(callback) {
        callback()
        return () => {}
      },
    },
  }
  const ctx = {
    systemPrompt: {
      context(options) {
        calls.push(options)
        return () => {}
      },
    },
    skills: { register: () => () => {} },
    agents: {
      list: () => [agent],
      get: (id) => (id === agent.id ? agent : undefined),
    },
    logger: { info() {}, warn() {} },
    on(event, cb) {
      pluginListeners.push({ event, cb })
      return () => {}
    },
    inject() {},
    effect(callback) {
      callback()
      return () => {}
    },
  }
  const configFile = join(dir, 'memory-config.json')
  const dispose = plugin(ctx, { memoryDir: dir, configFile, ...extraConfig })
  for (const listener of pluginListeners) {
    if (listener.event === 'agent/created') listener.cb({ agent })
  }
  const speak = (text) => {
    for (const listener of agentListeners) {
      if (listener.event === 'agent/inbox/inserted') listener.cb({ message: { source: { kind: 'user' }, content: text } })
    }
  }
  const segment = () => calls.filter((call) => call.name === 'memory-retrieval').at(-1)
  return { dir, calls, agent, agentListeners, speak, segment, dispose }
}

test('the retrieval segment stays silent until the user speaks', () => {
  const { segment, dispose } = harness()
  const seg = segment()
  assert.ok(seg !== undefined, 'the memory-retrieval segment is registered')
  assert.equal(seg.text({ agent: { id: 'agent-1' } }), '')
  dispose()
})

test('after a user message the segment injects the top related pages', () => {
  const { speak, segment, agent, agentListeners, dispose } = harness()
  speak('时间轴 检索 怎么用')
  const text = segment().text({ agent })
  assert.ok(agentListeners.some((listener) => listener.event === 'agent/inbox/inserted'), 'tracker attached to the agent')
  assert.ok(text.startsWith('### 相关记忆'), text)
  assert.ok(text.includes('时间轴视图'), text)
  assert.ok(text.includes('projects/a.md'), text)
  assert.ok(!text.includes('projects/b.md'), 'unrelated pages stay out')
  dispose()
})

test('composition-layer retrievalEnabled=false silences the segment', () => {
  const { speak, segment, agent, dispose } = harness({ retrievalEnabled: false })
  speak('时间轴 检索 怎么用')
  assert.equal(segment().text({ agent }), '')
  dispose()
})
