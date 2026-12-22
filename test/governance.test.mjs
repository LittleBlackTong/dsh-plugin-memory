import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { analyzeQuery, evidenceTerms, governCandidates, searchGoverned, extractFacets } from '../lib/governance.js'
import { searchMemory } from '../lib/retrieval.js'

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-gov-'))
  mkdirSync(join(dir, 'notes'), { recursive: true })
  writeFileSync(join(dir, 'notes', 'old.md'), ['---','title: 部署端口','date: 2026-01-01','---','','部署服务 http.port 默认监听端口设为 8080，旧配置仍使用这个值。'].join('\n'))
  writeFileSync(join(dir, 'notes', 'new.md'), ['---','title: 端口变更','date: 2026-12-01','---','','最新决定：http.port 已改为 9090，不再使用旧的 8080，部署时默认监听端口同步更新。'].join('\n'))
  writeFileSync(join(dir, 'notes', 'unrelated.md'), ['---','title: 旅行安排','date: 2026-12-01','---','','下个月去海边旅行，列一份行李清单和保险计划。'].join('\n'))
  return dir
}

test('evidence terms remove intent words before n-grams (no cross-boundary junk)', () => {
  const raw = evidenceTerms('灵魂运行现在默认监听端口是多少？')
  assert.ok(raw.includes('端口') && raw.includes('监听'), raw.join(','))
  assert.ok(!raw.includes('行现') && !raw.includes('口现') && !raw.includes('现在'), raw.join(','))
  assert.equal(evidenceTerms('现在如何').length, 0)
})

test('explanatory, historical and non-temporal collocations do not request current facts', () => {
  assert.equal(analyzeQuery('http.port 当前默认监听端口是多少？').intent, 'current')
  assert.equal(analyzeQuery('定时任务怎么改绑到当前会话？').intent, 'neutral')
  assert.equal(analyzeQuery('当前问题涉及哪个插件？').intent, 'neutral')
  assert.notEqual(analyzeQuery('为什么历史行不能参与当前主导判定？').intent, 'current')
  assert.equal(analyzeQuery('旧版端口原先是多少？').intent, 'history')
})

test('an explicit newer update displaces an older current-value winner; dates alone do not', () => {
  const dir = fixture()
  try {
    const query = 'http.port 当前默认监听端口是多少？'
    const classic = searchMemory(dir, query, { limit: 5 })
    const g = governCandidates(dir, query, { limit: 3 })
    assert.equal(g.info.intent, 'current')
    assert.equal(g.ranked[0].path, 'notes/new.md')
    assert.equal(g.ranked[0].updateCue, true)
    assert.ok(g.ranked[0].support > 0)
    assert.ok(g.candidates.every((d) => Number.isFinite(d.freshness)))
    assert.equal(g.ranked.length, g.candidates.length)
    assert.ok(classic.length > 0, 'classic retrieval stays available and unchanged')
    const withFeedback = searchGoverned(dir, query, { limit: 3 })
    assert.equal(withFeedback.hits[0].path, 'notes/new.md')
    assert.equal(withFeedback.abstained, false)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

function buildNoDates() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-gov-nodate-'))
  writeFileSync(join(dir, 'a.md'), '部署端口 http.port 默认监听 8080。')
  writeFileSync(join(dir, 'b.md'), '部署端口最新决定 http.port 已改为 9090，默认监听端口。')
  return dir
}

test('undated evidence gets no forbidden recency or stale flag', () => {
  const dir = buildNoDates()
  try {
    const g = governCandidates(dir, '当前 http.port 默认监听端口？', { limit: 3, feedback: new Map() })
    assert.ok(g.candidates.every((d) => d.recencyKnown === false && d.staleFlag === false))
    const dis = governCandidates(dir, '当前 http.port 默认监听端口？', { limit: 3, diagnosticsOnly: true })
    assert.ok(dis.ranked.every((d) => d.governedScore === d.bm25Norm))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('explicit stale metadata is honored only in governed mode and stale sources stay readable', () => {
  const dir = buildNoDates()
  try {
    writeFileSync(join(dir, 'c.md'), '---\ntitle: 已退役部署说明\ndate: 2026-12-02\nstatus: superseded\nsuperseded_by: b.md\n---\n\nhttp.port 旧方案默认 8080。')
    const r = governCandidates(dir, 'http.port 默认端口', { limit: 3, params: { rerankStalePenalty: 0.25 } })
    const c = r.candidates.find((d) => d.path === 'c.md')
    assert.equal(c.governedState, 'superseded')
    assert.equal(c.staleFlag, true)
    assert.ok(c.strongestMissing === null || typeof c.strongestMissing === 'string')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('low literal overlap stays a soft advisory, never a hard abstention', () => {
  const dir = fixture()
  try {
    const q = 'http.port 量子计算机火星殖民反应堆预算'
    const r = governCandidates(dir, q, { limit: 3, params: { abstain: true, minSupport: 0.99 } })
    assert.equal(r.abstained, false)
    assert.ok(r.ranked.length > 0)
    assert.equal(r.evidence.advisory.level, 'low-literal-overlap')
    assert.ok(r.evidence.missingTerms.length > 0)
    const out = searchGoverned(dir, q, { limit: 3 })
    assert.ok(out.hits.length > 0)
    assert.equal(out.hits[0].advisory.level, 'low-literal-overlap')
    assert.equal(out.abstained, false)
    // Zero lexical candidates is a different case: no source exists to return.
    const none = searchGoverned(dir, 'zzznomatchword zzznomatchword')
    assert.equal(none.abstained, true)
    assert.equal(none.reason, 'no-candidate')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('single requests with and/or phrasing are not over-split or diversity-reranked', () => {
  for (const q of ['Can you recommend a show or movie to watch tonight?', 'What are the free lessons and exercises?']) {
    assert.equal(extractFacets(q).length, 1)
  }
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-gov-single-'))
  try {
    writeFileSync(join(dir, 'one.md'), 'I ordered a shutter release. It arrived after five days.')
    writeFileSync(join(dir, 'two.md'), 'A show and movie recommendation from tonight, with lessons and exercises.')
    writeFileSync(join(dir, 'three.md'), 'A shutter recommendation.')
    const g = governCandidates(dir, 'Recommend a show or movie for tonight', { limit: 2 })
    assert.equal(g.diversityApplied, false)
    assert.deepEqual(g.selected.map((d) => d.path), g.ranked.slice(0, 2).map((d) => d.path))
    assert.equal(g.abstained, false)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('multi-aspect evidence maps each facet to its source without requiring one page to contain everything', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-gov-facets-'))
  try {
    writeFileSync(join(dir, 'owner.md'), 'Alpha 项目的负责人是张三，负责整体交付。')
    writeFileSync(join(dir, 'release.md'), 'Beta 项目的发布日期是 12 月 5 日，届时上线。')
    writeFileSync(join(dir, 'noise.md'), '项目通用的会议记录模板和公告格式。')
    const q = 'Alpha 项目的负责人是谁，以及 Beta 的发布日期是何时'
    const facets = extractFacets(q)
    assert.equal(facets.length, 2)
    const r = governCandidates(dir, q, { limit: 2 })
    assert.deepEqual(new Set(r.selected.map((d) => d.path)), new Set(['owner.md', 'release.md']))
    const byText = Object.fromEntries(r.evidence.facets.map((f) => [f.text, f]))
    assert.ok(r.evidence.facets.every((f) => f.status !== 'uncovered' && f.sources.length > 0))
    assert.ok(r.evidence.facets.some((f) => f.sources.includes('owner.md') && !f.sources.includes('release.md')))
    assert.ok(r.evidence.facets.some((f) => f.sources.includes('release.md') && !f.sources.includes('owner.md')))
    const alpha = r.evidence.termEvidence.find((t) => t.term === 'alpha')
    const beta = r.evidence.termEvidence.find((t) => t.term === 'beta')
    assert.deepEqual(alpha.sources, ['owner.md'])
    assert.deepEqual(beta.sources, ['release.md'])
    assert.ok(Object.keys(byText).length === 2)
    assert.equal(r.abstained, false)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('an explicit current claim is not auto-displaced by a newer, weakly related update note', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-gov-claims-'))
  try {
    writeFileSync(join(dir, 'guide.md'), '定时任务改绑当前会话：当前操作手册说明如何把任务改绑到会话，改绑步骤是先调用列表再更新目标。')
    writeFileSync(join(dir, 'changelog.md'), '---\ntitle: 最近更新\ndate: 2026-12-20\n---\n通用更新说明：任务与当前会话的改绑已经改为新流程，请查阅手册。')
    const q = '定时任务怎么改绑到当前会话？'
    const g = governCandidates(dir, q, { limit: 3 })
    assert.equal(g.info.intent, 'neutral')
    assert.equal(g.ranked[0].path, 'guide.md')
    assert.equal(g.promotedPath, null)
    const q2 = '定时任务当前应该怎样改绑到会话？'
    const g2 = governCandidates(dir, q2, { limit: 3 })
    assert.equal(g2.info.intent, 'current')
    assert.equal(g2.ranked[0].path, 'guide.md')
    assert.equal(g2.ranked[0].updateCue, true)
    assert.equal(g2.promotedPath, null)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
