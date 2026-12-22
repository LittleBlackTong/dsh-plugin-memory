import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createStateCard, setState, loadStateCard, resolveState, listStateCards, formatStateRows } from '../lib/state-cards.js'
import { recordFeedback, readFeedback, feedbackAdjustment, feedbackPath, VERDICTS } from '../lib/feedback.js'

test('state cards keep one current value and chronological sourced history', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-state-'))
  try {
    createStateCard(dir, { id: 'deploy', title: '部署状态', date: '2026-11-01' })
    let r = setState(dir, { id: 'deploy', key: 'http.port', value: '8080', date: '2026-11-01', reason: 'initial', evidence: 'projects/deploy.md' })
    assert.equal(r.changed, true); assert.equal(r.current.rev, 1)
    r = setState(dir, { id: 'deploy', key: 'http.port', value: '9090', date: '2026-12-01', reason: 'cutover', evidence: 'projects/cutover.md' })
    assert.equal(r.changed, true); assert.equal(r.current.rev, 2)
    const card = loadStateCard(dir, 'deploy')
    assert.equal(resolveState(card, 'http.port').value, '9090')
    assert.equal(resolveState(card, 'http.port', { asOf: '2026-11-15' }).value, '8080')
    assert.equal(resolveState(card, 'http.port', { asOf: '2026-10-01' }), null)
    assert.equal(resolveState(card, 'missing'), null)
    const raw = readFileSync(r.file, 'utf8')
    assert.ok(raw.includes('| http.port | 9090 | active | 2026-12-01 | projects/cutover.md | 2 |'))
    assert.ok(raw.includes('| 8080 | initial | projects/deploy.md |'))
    assert.ok(formatStateRows(card, { asOf: '2026-11-15' }).includes('8080'))
    assert.equal(setState(dir, { id: 'deploy', key: 'http.port', value: '9090', date: '2026-12-01', reason: 'cutover', evidence: 'projects/cutover.md' }).changed, false)
    assert.throws(() => setState(dir, { id: 'deploy', key: 'http.port', value: '7070', date: '2026-11-20' }), /precedes/)
    assert.throws(() => setState(dir, { id: 'deploy', key: 'http.port', value: '1', status: 'bogus' }), /status/)
    assert.throws(() => createStateCard(dir, { id: '../escape' }), /lowercase/)
    setState(dir, { id: 'deploy', key: 'old.feature', value: 'disabled', status: 'retired', date: '2026-12-02', reason: 'removed', evidence: 'projects/cutover.md' })
    const retired = resolveState(loadStateCard(dir, 'deploy'), 'old.feature')
    assert.equal(retired.status, 'retired'); assert.equal(retired.value, 'disabled')
    assert.equal(listStateCards(dir).length, 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('state cards are hidden from the markdown page index (no orphans)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-state-hidden-'))
  try {
    setState(dir, { id: 'demo', key: 'mode', value: 'on', date: '2026-12-01' })
    assert.ok(existsSync(join(dir, '.state', 'demo.md')))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('only explicit outcomes in the local ledger affect reinforcement', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-feedback-'))
  try {
    assert.equal(feedbackAdjustment(readFeedback(dir), 'a.md'), 0)
    recordFeedback(dir, { path: 'a.md', verdict: 'ignored' })
    recordFeedback(dir, { path: 'a.md', verdict: 'confirmed' })
    recordFeedback(dir, { path: 'a.md', verdict: 'supported' })
    recordFeedback(dir, { path: 'b.md', verdict: 'stale' })
    const ledger = readFeedback(dir)
    assert.equal(ledger.get('a.md').positive, 2)
    assert.equal(ledger.get('a.md').neutral, 1)
    assert.equal(ledger.get('b.md').negative, 1)
    assert.ok(feedbackAdjustment(ledger, 'a.md') > 0)
    assert.ok(feedbackAdjustment(ledger, 'b.md') < 0)
    assert.equal(feedbackAdjustment(ledger, 'missing.md'), 0)
    const ledgerText = readFileSync(feedbackPath(dir), 'utf8')
    assert.ok(ledgerText.includes('"verdict":"confirmed"'))
    assert.throws(() => recordFeedback(dir, { path: '../outside.md', verdict: 'supported' }), /relative/)
    assert.throws(() => recordFeedback(dir, { path: 'a.md', verdict: 'guessed' }), /verdict/)
    assert.ok(Object.keys(VERDICTS).includes('ignored'))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
