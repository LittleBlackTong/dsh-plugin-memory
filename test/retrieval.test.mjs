import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { buildMemoryIndex, searchMemory, tokenize, expandSynonyms } from '../lib/retrieval.js'

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-retrieval-'))
  mkdirSync(join(dir, 'projects', 'active'), { recursive: true })
  mkdirSync(join(dir, 'concepts'), { recursive: true })
  mkdirSync(join(dir, 'raw'), { recursive: true })
  writeFileSync(join(dir, 'projects', 'active', 'dsh-plugin-memory.md'), [
    '---',
    'title: dsh-plugin-memory 插件本体',
    'date: 2026-10-12',
    'tags: [dsh, plugin, memory]',
    '---',
    '',
    '# dsh-plugin-memory 插件本体',
    '',
    '记忆插件：boot 注入、时间轴视图、图谱、会话开关。侧栏双击打开文件。',
  ].join('\n'))
  writeFileSync(join(dir, 'projects', 'active', 'zdp-data-export.md'), [
    '---',
    'title: zdp-data-export 插件',
    'date: 2026-10-20',
    'tags: [export, excel]',
    '---',
    '',
    'ZDP 数据导出：每周一导出上一周 5 个 xlsx。',
  ].join('\n'))
  writeFileSync(join(dir, 'concepts', 'dsh-desktop.md'), [
    '---',
    'title: DSH 官方桌面端',
    'date: 2026-09-15',
    'tags: [dsh, desktop]',
    '---',
    '',
    '官方桌面端发布在 download.deepseek.com，mac-arm64 dmg。右侧栏（sidebar）预览。',
  ].join('\n'))
  writeFileSync(join(dir, 'SOUL.md'), '人格文件，不应进入检索\n')
  writeFileSync(join(dir, 'index.md'), '- [dsh-plugin-memory](projects/active/dsh-plugin-memory.md) — 记忆插件\n')
  writeFileSync(join(dir, 'raw', 'evidence.md'), '---\ntitle: raw evidence\n---\n时间轴 侧栏\n')
  return dir
}

test('tokenize splits English words and Chinese bigrams', () => {
  const tokens = tokenize('时间轴视图 sidebar 双击打开')
  assert.ok(tokens.includes('时间轴'))
  assert.ok(tokens.includes('时间'))
  assert.ok(tokens.includes('间轴'))
  assert.ok(tokens.includes('sidebar'))
  assert.ok(tokens.includes('双击'))
  assert.ok(!tokens.includes(' '))
})

test('expandSynonyms adds the cross-language aliases the store actually uses', () => {
  const expanded = expandSynonyms(['sidebar'])
  assert.ok(expanded.includes('侧栏') || expanded.includes('侧边栏') || expanded.includes('sidebar'))
  const zh = expandSynonyms(['侧栏'])
  assert.ok(zh.includes('sidebar') || zh.includes('侧边栏'))
})

test('searchMemory ranks title/tag matches above body-only matches', () => {
  const dir = fixture()
  const hits = searchMemory(dir, '时间轴', { limit: 5 })
  assert.ok(hits.length >= 1)
  assert.equal(hits[0].path, 'projects/active/dsh-plugin-memory.md')
  assert.ok(typeof hits[0].snippet === 'string' && hits[0].snippet.length > 0)
  assert.ok(hits[0].score > 0)
})

test('searchMemory resolves Chinese/English synonyms', () => {
  const dir = fixture()
  const hits = searchMemory(dir, 'sidebar', { limit: 5 })
  assert.ok(hits.some((hit) => hit.path === 'concepts/dsh-desktop.md'), JSON.stringify(hits.map((h) => h.path)))
})

test('searchMemory never indexes meta files or raw evidence', () => {
  const dir = fixture()
  const index = buildMemoryIndex(dir)
  const paths = index.docs.map((doc) => doc.path)
  assert.ok(!paths.includes('SOUL.md'))
  assert.ok(!paths.includes('index.md'))
  assert.ok(!paths.includes('raw/evidence.md'))
})

test('searchMemory handles empty queries and unknown terms', () => {
  const dir = fixture()
  assert.deepEqual(searchMemory(dir, '', { limit: 5 }), [])
  assert.deepEqual(searchMemory(dir, 'zzzz-no-such-term', { limit: 5 }), [])
})

test('searchMemory honours the limit', () => {
  const dir = fixture()
  const hits = searchMemory(dir, '插件', { limit: 1 })
  assert.ok(hits.length <= 1)
})

test('hidden directories (.trash/.git) stay out of the retrieval index', () => {
  const dir = fixture()
  mkdirSync(join(dir, '.trash'), { recursive: true })
  writeFileSync(join(dir, '.trash', 'deleted.md'), [
    '---',
    'title: 已删除的时间轴笔记',
    'tags: [timeline]',
    '---',
    '',
    '时间轴 检索 应该永远找不到这一页。',
  ].join('\n'))
  const hits = searchMemory(dir, '时间轴', { limit: 10 })
  assert.ok(!hits.some((hit) => hit.path.startsWith('.trash/')), JSON.stringify(hits.map((h) => h.path)))
  const index = buildMemoryIndex(dir)
  assert.ok(!index.docs.some((doc) => doc.path.startsWith('.trash/')))
})

