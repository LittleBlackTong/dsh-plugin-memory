import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createConstraintCard, setConstraint, loadConstraintCard, resolveConstraint, listConstraintCards, formatConstraintRows, matchConstraints } from '../lib/constraints.js'
import { searchGoverned } from '../lib/governance.js'

test('constraint cards preserve explicit polarity, provenance and point-in-time history', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-constraint-'))
  try {
    createConstraintCard(dir, { id: 'safety', title: '启动安全约束', date: '2026-11-01' })
    let r = setConstraint(dir, { id: 'safety', key: 'autostart', subject: '启动流程', relation: '自动开启 SnowLuma 清理', polarity: 'forbidden', condition: '批量导入', date: '2026-11-01', reason: '曾发生误清理', evidence: 'policies/safety.md' })
    assert.equal(r.changed, true); assert.equal(r.current.rev, 1)
    assert.equal(setConstraint(dir, { id: 'safety', key: 'autostart', subject: '启动流程', relation: '自动开启 SnowLuma 清理', polarity: 'forbidden', condition: '批量导入', date: '2026-11-01', reason: '曾发生误清理', evidence: 'policies/safety.md' }).changed, false)
    setConstraint(dir, { id: 'safety', key: 'autostart', subject: '启动流程', relation: '自动开启 SnowLuma 清理', polarity: 'required', condition: '人工确认后', date: '2026-12-01', reason: '发布新流程', evidence: 'policies/safety-v2.md' })
    const card = loadConstraintCard(dir, 'safety')
    assert.equal(resolveConstraint(card, 'autostart').polarity, 'required')
    assert.equal(resolveConstraint(card, 'autostart', { asOf: '2026-11-15' }).polarity, 'forbidden')
    assert.equal(resolveConstraint(card, 'autostart', { asOf: '2026-10-01' }), null)
    assert.ok(formatConstraintRows(card).includes('[required]'))
    assert.ok(formatConstraintRows(card, { asOf: '2026-11-15' }).includes('[forbidden]'))
    const raw = readFileSync(r.file, 'utf8')
    assert.ok(raw.includes('曾发生误清理') && raw.includes('policies/safety-v2.md'))
    assert.ok(existsSync(join(dir, '.constraints', 'safety.md')))
    assert.throws(() => setConstraint(dir, { id: 'safety', key: 'autostart', subject: '启动流程', relation: 'x', polarity: 'forbidden', date: '2026-11-20' }), /precedes/)
    assert.throws(() => setConstraint(dir, { id: 'safety', key: 'k', subject: 's', relation: 'r', polarity: 'maybe' }), /polarity/)
    assert.throws(() => setConstraint(dir, { id: '../escape', key: 'k', subject: 's', relation: 'r', polarity: 'required' }), /lowercase/)
    assert.equal(listConstraintCards(dir).length, 1)
    // Hidden cards are absent from the Markdown index and from BM25 evidence injection.
    const g = searchGoverned(dir, '启动流程中自动开启 SnowLuma 清理可以吗', { limit: 3 })
    assert.equal(g.constraints[0].polarity, 'required')
    assert.equal(g.hits.length, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('constraint matching returns stored polarity, survives question modality, and flags contradictory active rules', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-constraint-match-'))
  try {
    setConstraint(dir, { id: 'release', key: 'force', subject: '发布流程', relation: '强制推送 main 分支', polarity: 'forbidden', date: '2026-12-01', evidence: 'policies/release.md' })
    // Modal wording in the question must not flip or supply polarity.
    for (const q of ['发布流程可以强制推送 main 分支吗？', '发布流程不要强制推送 main 分支吗？']) {
      const hit = matchConstraints(dir, q)[0]
      assert.ok(hit, q); assert.equal(hit.polarity, 'forbidden'); assert.equal(hit.conflict, false)
    }
    assert.deepEqual(matchConstraints(dir, '完全无关的天气问题'), [])
    setConstraint(dir, { id: 'other', key: 'force2', subject: '发布流程', relation: '强制推送 main 分支', polarity: 'required', date: '2026-12-02', evidence: 'policies/other.md' })
    const both = matchConstraints(dir, '发布流程强制推送 main 分支')
    assert.equal(both.length, 2); assert.ok(both.every((h) => h.conflict === true))
    setConstraint(dir, { id: 'release', key: 'force', subject: '发布流程', relation: '强制推送 main 分支', polarity: 'forbidden', status: 'retired', date: '2026-12-03', evidence: 'policies/release.md' })
    assert.ok(!matchConstraints(dir, '发布流程强制推送 main 分支').some((h) => h.cardId === 'release'))
    assert.equal(resolveConstraint(loadConstraintCard(dir, 'release'), 'force', { asOf: '2026-12-02' }).status, 'active')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
