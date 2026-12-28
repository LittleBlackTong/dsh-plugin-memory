import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { buildMemoryIndex, isInformativeQuery, searchMemory } from '../lib/retrieval.js'

function makeStore(pages, extraFiles = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'memory-retrieval-filters-'))
  for (const [rel, meta] of Object.entries(pages)) {
    const abs = join(dir, rel)
    mkdirSync(join(abs, '..'), { recursive: true })
    const lines = ['---', `title: ${meta.title}`, 'date: 2026-01-01', 'type: concept']
    if (meta.salience !== undefined) lines.push(`salience: ${meta.salience}`)
    if (meta.status !== undefined) lines.push(`status: ${meta.status}`)
    lines.push('tags: []', 'sources: []', '---', '', meta.body ?? '')
    writeFileSync(abs, lines.join('\n'), 'utf8')
  }
  for (const [rel, body] of Object.entries(extraFiles)) {
    const abs = join(dir, rel)
    mkdirSync(join(abs, '..'), { recursive: true })
    writeFileSync(abs, body, 'utf8')
  }
  return dir
}

test('isInformativeQuery rejects greetings and acknowledgements', () => {
  for (const noise of ['', '   ', '。', '嗯', '好的', '继续', '你好', 'ok', 'OK', 'thanks', 'thx']) {
    assert.equal(isInformativeQuery(noise), false, JSON.stringify(noise))
  }
  for (const real of ['时间轴', '时间轴 检索 怎么用', 'sidebar', '记忆库怎么备份', 'B站 视频']) {
    assert.equal(isInformativeQuery(real), true, JSON.stringify(real))
  }
})

test('chat noise does not retrieve; a genuine multi-term query still does', () => {
  const dir = makeStore({
    'projects/timeline.md': { title: '时间轴视图', body: '时间轴按天密度概览，支持搜索与类型过滤。' },
    'projects/export.md': { title: '数据导出', body: '每周一导出上一周的表格，今天要下雨，天气转凉。' },
    'concepts/diary.md': { title: '随手记', body: '今天要早睡，天气转凉记得加衣。' },
  })
  try {
    // Shares two bigrams (今天/天气) with two pages, but is still chat noise.
    assert.deepEqual(searchMemory(dir, '今天天气怎么样', { limit: 3 }), [])
    assert.deepEqual(searchMemory(dir, '好的', { limit: 3 }), [])
    assert.deepEqual(searchMemory(dir, '嗯', { limit: 3 }), [])
    const hits = searchMemory(dir, '时间轴 检索 怎么用', { limit: 3 })
    assert.equal(hits[0]?.path, 'projects/timeline.md')
    assert.ok(hits.every((hit) => hit.path !== 'projects/export.md'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('hidden files, dot-directories and raw/ never enter the retrieval index', () => {
  const dir = makeStore({
    'projects/timeline.md': { title: '时间轴视图', body: '时间轴按天密度概览。' },
    '.handoff.md': '---\ntitle: 交接\n---\nZEBRAHANDOFF 工作便签\n',
    '.diary/2026-01-01.md': '---\ntitle: 日记\n---\nZEBRAHANDOFF 日记\n',
    'raw/evidence.md': '---\ntitle: 证据\n---\nZEBRAHANDOFF 原材\n',
  })
  try {
    const index = buildMemoryIndex(dir)
    assert.deepEqual(index.docs.map((doc) => doc.path), ['projects/timeline.md'])
    assert.deepEqual(searchMemory(dir, 'ZEBRAHANDOFF', { limit: 5 }), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('salience, status and archive path down-weight the final score', () => {
  const body = 'widget implementation notes with enough words for a stable score'
  const dir = makeStore({
    'concepts/widget-hot.md': { title: 'Widget 说明', salience: 1, status: 'active', body },
    'concepts/widget-warm.md': { title: 'Widget 说明', salience: 2, status: 'active', body },
    'concepts/widget-cold.md': { title: 'Widget 说明', salience: 3, status: 'active', body },
    'concepts/widget-superseded.md': { title: 'Widget 说明', salience: 2, status: 'superseded', body },
    'concepts/widget-archived.md': { title: 'Widget 说明', salience: 2, status: 'archived', body },
    'projects/archive/widget-old.md': { title: 'Widget 说明', salience: 2, status: 'active', body },
  })
  try {
    const hits = searchMemory(dir, 'widget', { limit: 10 })
    const score = (path) => hits.find((hit) => hit.path === path)?.score
    assert.ok(score('concepts/widget-hot.md') > score('concepts/widget-warm.md'), 'hot > warm')
    assert.ok(score('concepts/widget-warm.md') > score('concepts/widget-cold.md'), 'warm > cold')
    assert.ok(score('concepts/widget-superseded.md') < score('concepts/widget-warm.md'), 'superseded is down-weighted')
    assert.ok(score('concepts/widget-archived.md') < score('concepts/widget-warm.md'), 'archived is down-weighted')
    assert.ok(score('projects/archive/widget-old.md') < score('concepts/widget-warm.md'), 'archive/ path is down-weighted')
    // Same page, weights off: the raw BM25F score comes back unchanged.
    const raw = searchMemory(dir, 'widget', { limit: 10, weights: false })
    const rawScore = (path) => raw.find((hit) => hit.path === path)?.score
    assert.equal(rawScore('concepts/widget-hot.md'), rawScore('concepts/widget-warm.md'))
    assert.equal(rawScore('concepts/widget-warm.md'), rawScore('concepts/widget-superseded.md'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('per-store .synonyms.json adds custom aliases, and an invalid file is ignored', () => {
  const dir = makeStore({
    'concepts/widget.md': { title: '界面组件说明', body: '组件 widget 的用法：先装再配。' },
  })
  try {
    assert.equal(searchMemory(dir, 'widget', { limit: 3 }).length, 1)
    // Alias from the store file points the other way too: a query for the
    // Chinese word should still reach the page.
    assert.ok(searchMemory(dir, '界面组件', { limit: 3 }).length >= 1)
    // An unknown English term with a custom alias for an unrelated word.
    writeFileSync(join(dir, '.synonyms.json'), JSON.stringify({ zorblax: ['界面组件'] }), 'utf8')
    const hits = searchMemory(dir, 'zorblax', { limit: 3 })
    assert.equal(hits.length, 1)
    assert.equal(hits[0].path, 'concepts/widget.md')
    // Invalid JSON must fail soft, not break retrieval.
    writeFileSync(join(dir, '.synonyms.json'), '{ broken json', 'utf8')
    assert.deepEqual(searchMemory(dir, 'zorblax', { limit: 3 }), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('minScore and minMatchedTokens can be overridden per call', () => {
  const dir = makeStore({
    'projects/timeline.md': { title: '时间轴视图', body: '时间轴按天密度概览，支持搜索与类型过滤。' },
    'concepts/diary.md': { title: '随手记', body: '今天要早睡，天气转凉记得加衣。' },
  })
  try {
    // The noise query shares two bigrams with the diary page; with the floor
    // removed it matches again, proving the default gate is what dropped it.
    assert.equal(searchMemory(dir, '今天天气怎么样', { limit: 3 }).length, 0)
    assert.ok(searchMemory(dir, '今天天气怎么样', { limit: 3, minScore: 0 }).length >= 1)
    // Requiring three matched query terms drops the diary page.
    assert.equal(searchMemory(dir, '今天天气怎么样', { limit: 3, minScore: 0, minMatchedTokens: 3 }).length, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
