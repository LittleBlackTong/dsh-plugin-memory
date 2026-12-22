/**
 * Local, explicit-outcome feedback ledger. Append-only JSONL, never leaves machine.
 * An injection is not evidence of usefulness: only a later explicit verdict counts.
 * No conversation text, query, user identity or network telemetry is recorded.
 */
import fs from 'node:fs'
import path from 'node:path'
export const USAGE_LEDGER = '.feedback.jsonl'
export const VERDICTS = Object.freeze({
  supported: { polarity: 'positive', label: 'cited-and-supported' },
  confirmed: { polarity: 'positive', label: 'confirmed-still-correct' },
  wrong: { polarity: 'negative', label: 'refuted-or-incorrect' },
  stale: { polarity: 'negative', label: 'superseded-stale' },
  ignored: { polarity: 'neutral', label: 'shown-but-not-used' },
})
export function feedbackPath(memoryDir) { return path.join(memoryDir, USAGE_LEDGER) }
export function normalizePagePath(value) {
  const p = String(value ?? '').replace(/\\/g, '/').replace(/^\.\//, '')
  if (!p || p.startsWith('/') || /^[A-Za-z]:/.test(p) || p.split('/').includes('..')) throw new Error('page path must be a relative memory page path')
  return p
}
export function recordFeedback(memoryDir, input) {
  const type = String(input?.verdict ?? '')
  if (!Object.prototype.hasOwnProperty.call(VERDICTS, type)) throw new Error('verdict must be one of: ' + Object.keys(VERDICTS).join(', '))
  const page = normalizePagePath(input?.path)
  const event = { at: new Date().toISOString(), path: page, verdict: type, polarity: VERDICTS[type].polarity }
  fs.mkdirSync(memoryDir, { recursive: true })
  fs.appendFileSync(feedbackPath(memoryDir), JSON.stringify(event) + '\n', 'utf8')
  return event
}
export function readFeedback(memoryDir) {
  const result = new Map()
  let raw = ''
  try { raw = fs.readFileSync(feedbackPath(memoryDir), 'utf8') } catch { return result }
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue
    let e; try { e = JSON.parse(line) } catch { continue }
    if (!e || typeof e.path !== 'string' || !Object.prototype.hasOwnProperty.call(VERDICTS, e.verdict)) continue
    let page; try { page = normalizePagePath(e.path) } catch { continue }
    if (!result.has(page)) result.set(page, { positive: 0, negative: 0, neutral: 0, lastAt: '', events: [] })
    const row = result.get(page)
    row[VERDICTS[e.verdict].polarity] += 1
    if (typeof e.at === 'string' && e.at > row.lastAt) row.lastAt = e.at
    row.events.push({ at: e.at, verdict: e.verdict })
  }
  return result
}
/** Bounded reinforcement: explicit verified utility helps, explicit refutation/staleness
 * demotes. Ignored injections and retrieval frequency count for nothing. */
export function feedbackAdjustment(feedback, page, { bonus = 0.03, bonusCap = 0.09, penalty = 0.18, penaltyCap = 0.36 } = {}) {
  const row = feedback?.get?.(normalizePagePath(page))
  if (!row) return 0
  return Math.min(bonusCap, bonus * row.positive) - Math.min(penaltyCap, penalty * row.negative)
}
