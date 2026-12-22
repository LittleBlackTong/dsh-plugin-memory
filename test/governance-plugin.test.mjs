import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

import plugin from '../lib/index.js'
import { setConstraint } from '../lib/constraints.js'

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-govern-inject-'))
  mkdirSync(join(dir, 'projects'), { recursive: true })
  writeFileSync(join(dir, 'projects', 'old.md'), ['---', 'title: 部署端口', 'date: 2026-01-01', '---', '', '部署服务 http.port 默认监听端口设为 8080。'].join('\n'))
  writeFileSync(join(dir, 'projects', 'new.md'), ['---', 'title: 端口变更', 'date: 2026-12-01', '---', '', '最新决定：http.port 已改为 9090，不再使用旧的 8080，默认监听端口同步更新。'].join('\n'))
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
    ctx: { on(event, cb) { agentListeners.push({ event, cb }); return () => {} }, effect(callback) { callback(); return () => {} } },
  }
  const ctx = {
    systemPrompt: { context(options) { calls.push(options); return () => {} } },
    skills: { register: () => () => {} },
    agents: { list: () => [agent], get: (id) => (id === agent.id ? agent : undefined) },
    logger: { info() {}, warn() {} },
    on(event, cb) { pluginListeners.push({ event, cb }); return () => {} },
    inject() {},
    effect(callback) { callback(); return () => {} },
  }
  const dispose = plugin(ctx, { memoryDir: dir, configFile: join(dir, 'memory.json'), ...extraConfig })
  for (const listener of pluginListeners) if (listener.event === 'agent/created') listener.cb({ agent })
  const speak = (text) => { for (const listener of agentListeners) if (listener.event === 'agent/inbox/inserted') listener.cb({ message: { source: { kind: 'user' }, content: text } }) }
  const text = () => calls.filter((call) => call.name === 'memory-retrieval').at(-1).text({ agent })
  return { dir, speak, text, dispose }
}

test('governance is opt-in: classic injection keeps the old BM25F order', () => {
  const h = harness()
  try { h.speak('http.port 当前默认监听端口是多少？'); const text = h.text(); assert.ok(text.includes('projects/old.md')); assert.ok(text.indexOf('projects/old.md') < text.indexOf('projects/new.md'), text) } finally { h.dispose(); rmSync(h.dir, { recursive: true, force: true }) }
})

test('governance promotion flows through the real auto-injection segment', () => {
  const h = harness({ retrievalGovernance: true })
  try { h.speak('http.port 当前默认监听端口是多少？'); const text = h.text(); assert.ok(text.includes('projects/new.md')); assert.ok(text.indexOf('projects/new.md') < text.indexOf('projects/old.md'), text) } finally { h.dispose(); rmSync(h.dir, { recursive: true, force: true }) }
})

test('governed auto-injection ignores obsolete abstention flags and keeps weak leads as advisory', () => {
  const h = harness({ retrievalGovernance: true })
  try {
    h.speak('http.port 量子计算机火星殖民反应堆预算')
    const text = h.text()
    assert.ok(text.includes('projects/old.md') || text.includes('projects/new.md'), text)
    assert.ok(text.includes('只是线索'), text)
  } finally { h.dispose(); rmSync(h.dir, { recursive: true, force: true }) }
})

test('explicit constraint cards are injected only under governance, preserving stored polarity', () => {
  const classic = harness()
  try {
    setConstraint(classic.dir, { id: 'safety', key: 'autostart', subject: '启动流程', relation: '自动开启 SnowLuma 清理', polarity: 'forbidden', condition: '批量导入', date: '2026-12-01', evidence: 'policies/safety.md' })
    classic.speak('启动流程中自动开启 SnowLuma 清理可以吗？')
    assert.ok(!classic.text().includes('约束（'))
  } finally { classic.dispose(); rmSync(classic.dir, { recursive: true, force: true }) }
  const h = harness({ retrievalGovernance: true })
  try {
    setConstraint(h.dir, { id: 'safety', key: 'autostart', subject: '启动流程', relation: '自动开启 SnowLuma 清理', polarity: 'forbidden', condition: '批量导入', date: '2026-12-01', evidence: 'policies/safety.md' })
    h.speak('启动流程中自动开启 SnowLuma 清理可以吗？')
    const text = h.text()
    assert.ok(text.includes('约束（forbidden'), text)
    assert.ok(text.includes('批量导入') && text.includes('policies/safety.md'), text)
    assert.ok(text.length <= 900 + 30)
  } finally { h.dispose(); rmSync(h.dir, { recursive: true, force: true }) }
})

test('memory CLI state and feedback commands work end-to-end in an isolated store', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-cli-state-'))
  const cli = (...args) => execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/memory.mjs', import.meta.url)), ...args], { env: { ...process.env, MEMORY_DIR: dir }, encoding: 'utf8' })
  try {
    let out = cli('state', 'set', 'deployment', 'http.port', '8080', '--date', '2026-01-01', '--reason', 'initial', '--evidence', 'docs/old.md')
    assert.match(out, /updated .*deployment\.md/)
    out = cli('state', 'set', 'deployment', 'http.port', '8080', '--date', '2026-01-01', '--reason', 'initial', '--evidence', 'docs/old.md')
    assert.match(out, /unchanged /)
    out = cli('state', 'set', 'deployment', 'http.port', '9090', '--date', '2026-03-01', '--reason', 'cutover', '--evidence', 'docs/new.md')
    assert.match(out, /http\.port = 9090/)
    assert.match(cli('state', 'show', 'deployment'), /http\.port.*9090/)
    const past = cli('state', 'show', 'deployment', '--as-of', '2026-02-01')
    assert.match(past, /8080/); assert.doesNotMatch(past, /9090/)
    assert.match(cli('state', 'list'), /deployment.*2 transition\(s\)/)
    assert.match(cli('feedback', 'record', 'projects/new.md', 'supported'), /recorded supported/)
    assert.match(cli('feedback', 'record', 'projects/new.md', 'supported'), /recorded supported/)
    assert.match(cli('feedback', 'show'), /projects\/new\.md.*2.*0.*0/)
    out = cli('constraint', 'set', 'safety', 'autostart', '启动流程', '自动开启 SnowLuma 清理', 'forbidden', '--condition', '批量导入', '--date', '2026-12-01', '--evidence', 'policies/safety.md')
    assert.match(out, /saved .*autostart \[forbidden\] rev 1/)
    assert.match(cli('constraint', 'list'), /safety.*1 rule/)
    const shown = cli('constraint', 'show', 'safety')
    assert.match(shown, /\[forbidden\].*批量导入.*policies\/safety\.md/)
    out = cli('constraint', 'set', 'safety', 'autostart', '启动流程', '自动开启 SnowLuma 清理', 'required', '--condition', '人工确认后', '--date', '2026-12-02', '--evidence', 'policies/safety-v2.md')
    assert.match(out, /autostart \[required\] rev 2/)
    const prior = cli('constraint', 'show', 'safety', '--as-of', '2026-12-01')
    assert.match(prior, /\[forbidden\]/); assert.doesNotMatch(prior, /\[required\]/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})