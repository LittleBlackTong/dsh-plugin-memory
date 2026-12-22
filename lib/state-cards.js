/**
 * Human-readable state cards: one current row per key + ordered, sourced transitions.
 * Writes are explicit (CLI/agent/owner), never automatic extraction. The current
 * value is the last chronological transition; old values remain in the history.
 */
import fs from 'node:fs'
import path from 'node:path'
export const STATE_STATUSES = new Set(['active','retired','unresolved'])
const KEY_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
function today() { return new Date().toISOString().slice(0, 10) }
function oneLine(s) { return String(s ?? '').replace(/[\r\n]+/g, ' ').trim() }
function esc(s) { return oneLine(s).replace(/\\/g, '\\\\').replace(/\|/g, '\\|') }
function splitRow(line) { return line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((s) => s.trim().replace(/\\\|/g, '|').replace(/\\\\/g, '\\')) }
// Hidden on purpose: state cards are an explicit lookup surface, not duplicate
// prose in the BM25 page index. They therefore never create index orphans.
export function stateDir(memoryDir) { return path.join(memoryDir, '.state') }
export function stateCardPath(memoryDir, id) {
  const clean = String(id ?? '')
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(clean)) throw new Error('state card id must be lowercase letters, digits, dash or underscore')
  return path.join(stateDir(memoryDir), clean + '.md')
}
function parseRow(line) {
  const cols = splitRow(line)
  if (cols.length !== 6) return null
  const [key, value, status, asOf, evidence, rev] = cols
  const num = Number(rev)
  if (!KEY_RE.test(key) || !STATE_STATUSES.has(status) || !DATE_RE.test(asOf) || !Number.isInteger(num) || num < 1) return null
  return { key, value, status, date: asOf, evidence, rev: num, at: asOf }
}
export function renderStateCard(card) {
  const lines = ['---', 'title: ' + oneLine(card.title), 'type: state_card', 'updated: ' + card.updated, 'tags: [state-card]', '---', '', '# ' + oneLine(card.title), '', '## 当前正本', '| key | current value | status | as of | evidence | revision |', '|---|---|---|---|---|---|']
  for (const key of [...card.events.keys()].sort()) {
    const row = card.events.get(key).at(-1)
    lines.push('| ' + [esc(key), esc(row.value), esc(row.status), esc(row.date), esc(row.evidence), String(row.rev)].join(' | ') + ' |')
  }
  lines.push('', '## 沿革（按时间追加；旧值不是当前值）')
  for (const key of [...card.events.keys()].sort()) for (const row of card.events.get(key)) {
    lines.push('- | ' + [String(row.rev), esc(row.date), esc(key), esc(row.status), esc(row.value), esc(row.reason), esc(row.evidence)].join(' | ') + ' |')
  }
  return lines.join('\n') + '\n'
}
export function parseStateCard(text) {
  const m = String(text ?? '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/)
  if (!m) throw new Error('missing state card frontmatter')
  const titleLine = m[1].split(/\r?\n/).find((l) => l.startsWith('title:'))
  const title = titleLine ? titleLine.slice(6).trim() : 'State card'
  const updatedLine = m[1].split(/\r?\n/).find((l) => l.startsWith('updated:'))
  const card = { title, updated: updatedLine ? updatedLine.slice(8).trim() : '', events: new Map() }
  for (const raw of m[2].split(/\r?\n/)) {
    if (!raw.trim().startsWith('- |')) continue
    const cols = splitRow(raw.trim().slice(2))
    if (cols.length !== 7) continue
    const [rev, date, key, status, value, reason, evidence] = cols
    const num = Number(rev)
    if (!KEY_RE.test(key) || !STATE_STATUSES.has(status) || !DATE_RE.test(date) || !Number.isInteger(num) || num < 1) continue
    if (!card.events.has(key)) card.events.set(key, [])
    const rows = card.events.get(key)
    if (rows.some((r) => r.rev === num)) continue
    rows.push({ rev: num, date, key, status, value, reason, evidence })
  }
  for (const rows of card.events.values()) rows.sort((a,b) => a.rev - b.rev)
  return card
}
export function loadStateCard(memoryDir, id) {
  const file = stateCardPath(memoryDir, id)
  return fs.existsSync(file) ? parseStateCard(fs.readFileSync(file, 'utf8')) : null
}
export function createStateCard(memoryDir, { id, title = id, date = today() }) {
  const file = stateCardPath(memoryDir, id)
  if (!DATE_RE.test(date)) throw new Error('date must be YYYY-MM-DD')
  if (fs.existsSync(file)) throw new Error('state card already exists: ' + id)
  const card = { title: oneLine(title) || id, updated: date, events: new Map() }
  fs.mkdirSync(stateDir(memoryDir), { recursive: true })
  fs.writeFileSync(file, renderStateCard(card), 'utf8')
  return { file, card }
}
export function setState(memoryDir, { id, key, value, status = 'active', date = today(), reason = '', evidence = '' }) {
  if (!KEY_RE.test(String(key ?? ''))) throw new Error('state key must match [a-z0-9][a-z0-9._-]{0,63}')
  if (!STATE_STATUSES.has(status)) throw new Error('status must be active, retired or unresolved')
  if (!DATE_RE.test(date)) throw new Error('date must be YYYY-MM-DD')
  if (value === undefined || value === null || oneLine(value) === '') throw new Error('value must not be empty')
  const file = stateCardPath(memoryDir, id)
  if (!fs.existsSync(file)) createStateCard(memoryDir, { id, date })
  const card = loadStateCard(memoryDir, id)
  if (!card.events.has(key)) card.events.set(key, [])
  const rows = card.events.get(key)
  const last = rows.at(-1)
  if (last && date < last.date) throw new Error('date precedes the latest transition for ' + key + ' (' + last.date + '); history is chronological')
  const next = { rev: (last?.rev ?? 0) + 1, date, key, status, value: oneLine(value), reason: oneLine(reason), evidence: oneLine(evidence) }
  if (last && last.status === next.status && last.value === next.value && last.date === next.date && last.reason === next.reason && last.evidence === next.evidence) return { file, card, changed: false, current: last }
  rows.push(next); card.updated = date
  fs.writeFileSync(file, renderStateCard(card), 'utf8')
  return { file, card, changed: true, current: next }
}
/** Point-in-time read from the ordered transitions. No model guess. */
export function resolveState(card, key, { asOf } = {}) {
  if (asOf !== undefined && !DATE_RE.test(asOf)) throw new Error('asOf must be YYYY-MM-DD')
  const rows = card?.events?.get?.(key) || []
  const eligible = asOf === undefined ? rows : rows.filter((r) => r.date <= asOf)
  return eligible.at(-1) || null
}
export function listStateCards(memoryDir) {
  const dir = stateDir(memoryDir)
  if (!fs.existsSync(dir)) return []
  const out = []
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.md')).sort()) {
    try { out.push({ id: name.slice(0, -3), card: parseStateCard(fs.readFileSync(path.join(dir, name), 'utf8')) }) } catch { /* malformed cards are ignored, not fatal */ }
  }
  return out
}
export function formatStateRows(card, { asOf } = {}) {
  const rows = []
  for (const key of [...card.events.keys()].sort()) { const r = resolveState(card, key, { asOf }); if (r) rows.push([key, r.status, r.value, r.date, r.rev, r.reason, r.evidence].join('  ·  ')) }
  return rows.join('\n')
}
