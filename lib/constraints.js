/**
 * Human-readable constraint cards with explicit polarity and provenance.
 * Rows are written only by an explicit CLI/agent action; nothing is inferred
 * from conversations. The hidden store is not a prose retrieval corpus.
 */
import fs from 'node:fs'
import path from 'node:path'
import { tokenize } from './retrieval.js'

export const CONSTRAINT_POLARITIES = new Set(['required', 'forbidden'])
export const CONSTRAINT_STATUSES = new Set(['active', 'retired', 'unresolved'])
const CARD_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/
const KEY_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MODAL_WORDS = /不要|不得|禁止|不允许|必须|应该|应当|需要|是否|可否|可以|能否|能不能|要不要|该不该|务必|一定|要求|允许/g
const today = () => new Date().toISOString().slice(0, 10)
const oneLine = (s) => String(s ?? '').replace(/[\r\n]+/g, ' ').trim()
const esc = (s) => oneLine(s).replace(/\\/g, '\\\\').replace(/\|/g, '\\|')
const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((s) => s.trim().replace(/\\\|/g, '|').replace(/\\\\/g, '\\'))

export function constraintDir(memoryDir) { return path.join(memoryDir, '.constraints') }
export function constraintCardPath(memoryDir, id) {
  const clean = String(id ?? '')
  if (!CARD_ID_RE.test(clean)) throw new Error('constraint card id must be lowercase letters, digits, dash or underscore')
  return path.join(constraintDir(memoryDir), clean + '.md')
}

export function renderConstraintCard(card) {
  const lines = ['---', 'title: ' + oneLine(card.title), 'type: constraint_card', 'updated: ' + card.updated, 'tags: [constraint-card]', '---', '', '# ' + oneLine(card.title), '', '## 当前约束', '| key | subject | relation | polarity | condition | status | as of | evidence | revision |', '|---|---|---|---|---|---|---|---|---|']
  for (const key of [...card.events.keys()].sort()) {
    const row = card.events.get(key).at(-1)
    lines.push('| ' + [esc(key), esc(row.subject), esc(row.relation), esc(row.polarity), esc(row.condition), esc(row.status), esc(row.date), esc(row.evidence), String(row.rev)].join(' | ') + ' |')
  }
  lines.push('', '## 沿革（按时间追加；旧极性不是当前约束）')
  for (const key of [...card.events.keys()].sort()) for (const row of card.events.get(key)) {
    lines.push('- | ' + [String(row.rev), esc(row.date), esc(key), esc(row.subject), esc(row.relation), esc(row.polarity), esc(row.condition), esc(row.status), esc(row.reason), esc(row.evidence)].join(' | ') + ' |')
  }
  return lines.join('\n') + '\n'
}

export function parseConstraintCard(text) {
  const m = String(text ?? '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/)
  if (!m) throw new Error('missing constraint card frontmatter')
  const titleLine = m[1].split(/\r?\n/).find((l) => l.startsWith('title:'))
  const updatedLine = m[1].split(/\r?\n/).find((l) => l.startsWith('updated:'))
  const card = { title: titleLine ? titleLine.slice(6).trim() : 'Constraint card', updated: updatedLine ? updatedLine.slice(8).trim() : '', events: new Map() }
  for (const raw of m[2].split(/\r?\n/)) {
    if (!raw.trim().startsWith('- |')) continue
    const cols = splitRow(raw.trim().slice(2))
    if (cols.length !== 10) continue
    const [rev, date, key, subject, relation, polarity, condition, status, reason, evidence] = cols
    const num = Number(rev)
    if (!KEY_RE.test(key) || !CONSTRAINT_POLARITIES.has(polarity) || !CONSTRAINT_STATUSES.has(status) || !DATE_RE.test(date) || !Number.isInteger(num) || num < 1) continue
    if (!subject || !relation) continue
    if (!card.events.has(key)) card.events.set(key, [])
    const rows = card.events.get(key)
    if (rows.some((r) => r.rev === num)) continue
    rows.push({ rev: num, date, key, subject, relation, polarity, condition, status, reason, evidence })
  }
  for (const rows of card.events.values()) rows.sort((a, b) => a.rev - b.rev)
  return card
}

export function loadConstraintCard(memoryDir, id) {
  const file = constraintCardPath(memoryDir, id)
  return fs.existsSync(file) ? parseConstraintCard(fs.readFileSync(file, 'utf8')) : null
}

export function createConstraintCard(memoryDir, { id, title = id, date = today() }) {
  const file = constraintCardPath(memoryDir, id)
  if (!DATE_RE.test(date)) throw new Error('date must be YYYY-MM-DD')
  if (fs.existsSync(file)) throw new Error('constraint card already exists: ' + id)
  const card = { title: oneLine(title) || id, updated: date, events: new Map() }
  fs.mkdirSync(constraintDir(memoryDir), { recursive: true })
  fs.writeFileSync(file, renderConstraintCard(card), 'utf8')
  return { file, card }
}

export function setConstraint(memoryDir, { id, key, subject, relation, polarity, condition = '', status = 'active', date = today(), reason = '', evidence = '' }) {
  if (!KEY_RE.test(String(key ?? ''))) throw new Error('constraint key must match [a-z0-9][a-z0-9._-]{0,63}')
  if (!CONSTRAINT_POLARITIES.has(polarity)) throw new Error('polarity must be required or forbidden')
  if (!CONSTRAINT_STATUSES.has(status)) throw new Error('status must be active, retired or unresolved')
  if (!DATE_RE.test(date)) throw new Error('date must be YYYY-MM-DD')
  const s = oneLine(subject), r = oneLine(relation)
  if (!s || !r) throw new Error('subject and relation must not be empty')
  const file = constraintCardPath(memoryDir, id)
  if (!fs.existsSync(file)) createConstraintCard(memoryDir, { id, date })
  const card = loadConstraintCard(memoryDir, id)
  if (!card.events.has(key)) card.events.set(key, [])
  const rows = card.events.get(key)
  const last = rows.at(-1)
  if (last && date < last.date) throw new Error('date precedes the latest constraint for ' + key + ' (' + last.date + '); history is chronological')
  const next = { rev: (last?.rev ?? 0) + 1, date, key, subject: s, relation: r, polarity, condition: oneLine(condition), status, reason: oneLine(reason), evidence: oneLine(evidence) }
  if (last && last.subject === next.subject && last.relation === next.relation && last.polarity === next.polarity && last.condition === next.condition && last.status === next.status && last.date === next.date && last.reason === next.reason && last.evidence === next.evidence) return { file, card, changed: false, current: last }
  rows.push(next); card.updated = date
  fs.writeFileSync(file, renderConstraintCard(card), 'utf8')
  return { file, card, changed: true, current: next }
}

export function resolveConstraint(card, key, { asOf } = {}) {
  if (asOf !== undefined && !DATE_RE.test(asOf)) throw new Error('asOf must be YYYY-MM-DD')
  const rows = card?.events?.get?.(key) || []
  const eligible = asOf === undefined ? rows : rows.filter((row) => row.date <= asOf)
  return eligible.at(-1) || null
}

export function listConstraintCards(memoryDir) {
  const dir = constraintDir(memoryDir)
  if (!fs.existsSync(dir)) return []
  const out = []
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.md')).sort()) {
    try { out.push({ id: name.slice(0, -3), card: parseConstraintCard(fs.readFileSync(path.join(dir, name), 'utf8')) }) } catch { /* malformed cards are ignored, not fatal */ }
  }
  return out
}

export function formatConstraintRows(card, { asOf } = {}) {
  const rows = []
  for (const key of [...card.events.keys()].sort()) {
    const r = resolveConstraint(card, key, { asOf }); if (!r) continue
    rows.push([key, '[' + r.polarity + ']', r.subject + ' :: ' + r.relation, 'condition=' + (r.condition || 'any'), r.status, r.date, 'r' + r.rev, r.evidence].join('  ·  '))
  }
  return rows.join('\n')
}

/** Deterministic high-overlap lookup. It returns the stored polarity; it never
 * infers a rule's polarity from the question's modal wording. */
export function matchConstraints(memoryDir, query, { asOf, limit = 3, includeInactive = false } = {}) {
  if (asOf !== undefined && !DATE_RE.test(asOf)) throw new Error('asOf must be YYYY-MM-DD')
  const qTokens = new Set(tokenize(String(query ?? '').replace(MODAL_WORDS, ' ')))
  if (qTokens.size === 0) return []
  const found = []
  for (const { id, card } of listConstraintCards(memoryDir)) {
    for (const key of card.events.keys()) {
      const row = resolveConstraint(card, key, { asOf })
      if (!row) continue
      if (!includeInactive && row.status === 'retired') continue
      const rowTokens = [...new Set(tokenize([row.subject, row.relation, row.condition].join(' ')))]
      if (rowTokens.length === 0) continue
      const matched = rowTokens.filter((t) => qTokens.has(t))
      const rowCoverage = matched.length / rowTokens.length
      if (matched.length === 0 || rowCoverage < 0.34) continue
      const queryCoverage = matched.length / qTokens.size
      found.push({ cardId: id, cardTitle: card.title, ...row, matched, rowCoverage: Math.round(rowCoverage * 1000) / 1000, queryCoverage: Math.round(queryCoverage * 1000) / 1000, score: Math.round((rowCoverage * 0.8 + queryCoverage * 0.2) * 1000) / 1000, conflict: false })
    }
  }
  // Surface contradictory written rules rather than silently choosing a side.
  const groups = new Map()
  for (const hit of found) {
    if (hit.status !== 'active') continue
    const group = [hit.subject, hit.relation, hit.condition].map((x) => oneLine(x).toLowerCase()).join('|')
    if (!groups.has(group)) groups.set(group, new Set())
    groups.get(group).add(hit.polarity)
  }
  for (const hit of found) {
    const group = [hit.subject, hit.relation, hit.condition].map((x) => oneLine(x).toLowerCase()).join('|')
    hit.conflict = hit.status === 'active' && groups.get(group)?.size > 1
  }
  found.sort((a, b) => b.score - a.score || String(b.date).localeCompare(String(a.date)) || a.cardId.localeCompare(b.cardId) || a.key.localeCompare(b.key))
  return found.slice(0, Math.max(0, Math.trunc(limit)))
}
