import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { findDuplicatePages, similarPages } from '../lib/similarity.js'

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-similarity-'))
  mkdirSync(join(dir, 'projects'), { recursive: true })
  writeFileSync(join(dir, 'projects', 'a.md'), [
    '---',
    'title: 时间轴视图设计',
    'tags: [timeline, ui]',
    '---',
    '',
    '时间轴视图按天密度概览，事件列表按日期分组，支持搜索与类型过滤。',
  ].join('\n'))
  writeFileSync(join(dir, 'projects', 'b.md'), [
    '---',
    'title: 时间轴视图设计（副本）',
    'tags: [timeline, ui]',
    '---',
    '',
    '时间轴视图按天密度概览，事件列表按日期分组，支持搜索与类型过滤。补充一句。',
  ].join('\n'))
  writeFileSync(join(dir, 'projects', 'c.md'), [
    '---',
    'title: 完全不同的页面',
    'tags: [other]',
    '---',
    '',
    '导出 Excel 时按 maxCount 分列，合并多个 sheet。',
  ].join('\n'))
  return dir
}

test('findDuplicatePages reports the near-identical pair only', () => {
  const dir = fixture()
  const pairs = findDuplicatePages(dir, { threshold: 0.5 })
  assert.equal(pairs.length, 1, JSON.stringify(pairs))
  assert.deepEqual([pairs[0].a, pairs[0].b].sort(), ['projects/a.md', 'projects/b.md'])
  assert.ok(pairs[0].score >= 0.5)
})

test('similarPages lists neighbours of one page', () => {
  const dir = fixture()
  const hits = similarPages(dir, 'projects/a.md', { limit: 3 })
  assert.ok(hits.some((hit) => hit.path === 'projects/b.md'))
  assert.ok(!hits.some((hit) => hit.path === 'projects/c.md'))
})

test('findDuplicatePages tolerates a missing store and empty pages', () => {
  assert.deepEqual(findDuplicatePages('/nonexistent-memory-dir'), [])
  assert.deepEqual(similarPages('/nonexistent-memory-dir', 'a.md'), [])
})
