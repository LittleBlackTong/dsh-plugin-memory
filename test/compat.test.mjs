import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { runCheckup } from '../lib/checkup.js'
import { searchMemory, buildMemoryIndex } from '../lib/retrieval.js'
import { findDuplicatePages } from '../lib/similarity.js'

/** A store shaped exactly like 0.21 wrote it: no 0.22 fields, old index/log. */
function legacyStore() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-compat-'))
  mkdirSync(join(dir, 'projects', 'active'), { recursive: true })
  writeFileSync(join(dir, 'index.md'), [
    '- [dsh-plugin-memory 插件本体](projects/active/dsh-plugin-memory.md) — 记忆插件本体。 `salience:1`',
  ].join('\n'))
  writeFileSync(join(dir, 'log.md'), '# Memory Log\n\n## [2026-11-24] fix | 时间轴滚动修复\n')
  writeFileSync(join(dir, 'projects', 'active', 'dsh-plugin-memory.md'), [
    '---',
    'title: dsh-plugin-memory 插件本体',
    'date: 2026-11-24',
    'type: project',
    'salience: 1',
    'last_access: 2026-11-24',
    'tags: [dsh, plugin, memory]',
    'summary: 记忆插件本体。',
    'sources: []',
    '---',
    '',
    '记忆插件：boot 注入、时间轴、图谱、会话开关。',
    '按需检索注入：用最近一条用户消息检索记忆库，只注入最相关的页面。',
  ].join('\n'))
  return dir
}

test('legacy 0.21 stores run through the 0.22 read paths without errors', () => {
  const dir = legacyStore()

  const index = buildMemoryIndex(dir)
  assert.equal(index.docs.length, 1, 'meta files stay out of the retrieval index')
  assert.equal(index.docs[0].path, 'projects/active/dsh-plugin-memory.md')

  const hits = searchMemory(dir, '按需检索', { limit: 3 })
  assert.ok(hits.length >= 1)
  assert.equal(hits[0].path, 'projects/active/dsh-plugin-memory.md')

  const report = runCheckup(dir)
  assert.equal(report.size.pages, 1)
  assert.ok(Array.isArray(report.duplicates), 'checkup exposes duplicates even on old stores')
  assert.equal(report.duplicates.length, 0, 'a single page is never a duplicate')

  const pairs = findDuplicatePages(dir)
  assert.deepEqual(pairs, [])
})

test('retrieval tolerates corrupt, empty and binary-ish pages', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-compat-'))
  writeFileSync(join(dir, 'empty.md'), '')
  writeFileSync(join(dir, 'broken.md'), '---\ntitle: 没有结束的 frontmatter\n')
  writeFileSync(join(dir, 'binary.md'), Buffer.from([0x00, 0x01, 0x02, 0xff, 0xfe]).toString('latin1'))
  const hits = searchMemory(dir, '时间轴', { limit: 3 })
  assert.ok(Array.isArray(hits), 'corrupt pages do not throw')
  const report = runCheckup(dir)
  assert.ok(Array.isArray(report.actions))
})
