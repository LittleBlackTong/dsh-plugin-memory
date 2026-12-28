/**
 * Lightweight memory retrieval (BM25F over the markdown store).
 *
 * The plugin's boot block injects a fixed slice of the store; this module is
 * the "query the rest on demand" half: it indexes memory pages (never the
 * meta files or raw evidence) and ranks them against a user message with a
 * dependency-free BM25F variant. Chinese text is tokenised into character
 * bigrams (plus single characters for very short queries), English into
 * lower-cased words, and a small synonym table bridges the two languages the
 * store is actually written in.
 *
 * Read-only: nothing here writes to the store or starts a timer.
 *
 * @module dsh-plugin-memory/retrieval
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { basename, join, relative, sep } from 'node:path'

/** Meta files that always live in the boot block instead of the retrieval index. */
const META = new Set(['SOUL.md', 'MEMORY.md', 'BOOTSTRAP.md', 'index.md', 'log.md'])

const STOPWORDS = new Set([
  '的', '了', '是', '在', '和', '与', '及', '或', '我', '你', '他', '她', '它', '这', '那',
  '一个', '我们', '你们', '他们', '就', '都', '也', '还', '很', '非常', '然后', '因为',
  '所以', '但是', '如果', '可以', '需要', '什么', '怎么', '如何', '时候', '现在', '以后',
  '之前', '之后', '还是', '没有', '不是', '就是', '这个', '那个', '一下', '有些', '一些',
])

/**
 * Chinese/English aliases. Keys are lower-cased; values are added to every
 * query that contains the key, so a Chinese question also finds English pages
 * and vice versa.
 */
const SYNONYMS = [
  ['sidebar', ['侧栏', '侧边栏', '右侧栏', 'sidebar']],
  ['timeline', ['时间轴', 'timeline']],
  ['memory', ['记忆', 'memory']],
  ['graph', ['图谱', 'graph']],
  ['plugin', ['插件', 'plugin']],
  ['export', ['导出', 'export']],
  ['desktop', ['桌面端', 'desktop']],
  ['settings', ['设置', 'settings']],
  ['deploy', ['部署', 'deploy']],
  ['test', ['测试', 'test']],
  ['docs', ['文档', 'docs', 'documentation']],
  ['release', ['发布', 'release', 'publish']],
  ['config', ['配置', 'config', 'configuration']],
  ['search', ['检索', '搜索', 'search', 'retrieval']],
  ['decision', ['决策', 'decision']],
  ['preference', ['偏好', 'preference']],
  ['project', ['项目', 'project']],
  ['concept', ['概念', 'concept']],
  ['skill', ['技能', 'skill']],
  ['memoryStore', ['记忆库', 'memory store']],
]

/** CJK character test (covering the ranges the store uses). */
const CJK = /[\u3400-\u4dbf\u4e00-\u9fff]/

/** Field weights (title strongest, then tags, then body). */
const FIELD_WEIGHT = { title: 3, tags: 2, body: 1 }
const K1 = 1.2
const B = 0.75

/**
 * Tokenise text into lower-cased English words and Chinese bigrams.
 * @param {string} text
 * @returns {string[]}
 */
export function tokenize(text) {
  if (typeof text !== 'string' || text.length === 0) return []
  const tokens = []
  const english = text.toLowerCase().match(/[a-z][a-z0-9_-]{1,}/g) ?? []
  for (const word of english) tokens.push(word)
  const runs = text.match(/[\u3400-\u4dbf\u4e00-\u9fff]+/g) ?? []
  for (const run of runs) {
    if (run.length === 1) {
      if (!STOPWORDS.has(run)) tokens.push(run)
      continue
    }
    for (let i = 0; i < run.length - 1; i += 1) {
      const gram = run.slice(i, i + 2)
      if (!STOPWORDS.has(gram)) tokens.push(gram)
    }
    // 3/4-character terms ("时间轴", "记忆库", "数据导出") so a short phrase
    // inside a longer run still matches by name; the full short run is kept
    // too, so exact page titles win.
    for (const size of [3, 4]) {
      if (run.length < size) continue
      for (let i = 0; i + size <= run.length; i += 1) {
        const term = run.slice(i, i + size)
        if (!STOPWORDS.has(term)) tokens.push(term)
      }
    }
    if (run.length <= 6 && !STOPWORDS.has(run)) tokens.push(run)
  }
  return tokens
}

/**
 * Add cross-language aliases for the tokens the store commonly writes.
 * @param {string[]} tokens
 * @param {[string, string[]][]} [extraSynonyms] per-store groups on top of SYNONYMS
 * @returns {string[]}
 */
export function expandSynonyms(tokens, extraSynonyms = []) {
  const out = new Set(tokens)
  const lower = tokens.map((token) => token.toLowerCase())
  for (const [key, aliases] of [...SYNONYMS, ...(Array.isArray(extraSynonyms) ? extraSynonyms : [])]) {
    const present = aliases.some((alias) => {
      const aliasLower = String(alias).toLowerCase()
      if (aliasLower === String(key).toLowerCase()) return lower.includes(aliasLower)
      if (CJK.test(aliasLower)) return tokens.includes(aliasLower) || tokens.some((token) => token.includes(aliasLower))
      return lower.includes(aliasLower)
    })
    if (!present) continue
    for (const alias of aliases) out.add(String(alias).toLowerCase())
    out.add(String(key).toLowerCase())
  }
  return [...out]
}

const CUSTOM_SYNONYMS_FILE = '.synonyms.json'

/**
 * Load optional per-store synonym groups from `<memoryDir>/.synonyms.json`.
 * Format: `{ "key": ["alias", ...] }` (a bare string is accepted too).
 * Invalid or missing files are ignored, so a typo can never break retrieval.
 * @param {string} memoryDir
 * @returns {[string, string[]][]}
 */
export function loadCustomSynonyms(memoryDir) {
  try {
    const file = join(memoryDir, CUSTOM_SYNONYMS_FILE)
    if (!existsSync(file)) return []
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return []
    const out = []
    for (const [key, value] of Object.entries(raw)) {
      if (typeof key !== 'string' || key.trim().length === 0) continue
      const aliases = (Array.isArray(value) ? value : [value])
        .filter((alias) => typeof alias === 'string' && alias.trim().length > 0)
        .map((alias) => alias.trim())
      if (aliases.length === 0) continue
      out.push([key.trim().toLowerCase(), [...new Set([key.trim(), ...aliases])]])
    }
    return out
  } catch {
    return []
  }
}

/** Everyday acknowledgements carry no retrieval signal. */
const CHAT_NOISE = new Set([
  '好', '好的', '好吧', '嗯', '嗯嗯', '哦', '噢', '行', '可以', '对', '是', '是的',
  '继续', '接着', '然后呢', '谢谢', '谢了', '收到', '明白', '懂了', '在吗', '在不在',
  '你好', '嗨', '哈喽', 'ok', 'okay', 'yes', 'no', 'thanks', 'thank you', 'thx',
  'lol', 'hi', 'hello', 'hey', 'hmm', 'huh',
])

/**
 * True when a message is worth querying the store with. Short greetings and
 * acknowledgements ("嗯", "好的", "继续", "ok") otherwise match random pages
 * through a single shared bigram and inject pure noise.
 * @param {string} query
 * @returns {boolean}
 */
export function isInformativeQuery(query) {
  if (typeof query !== 'string') return false
  const compact = query.replace(/[\s\p{P}\p{S}]+/gu, '').toLowerCase()
  if (compact.length < 2 || CHAT_NOISE.has(compact)) return false
  return tokenize(query).some((token) => token.length >= 2 || /[a-z]/.test(token))
}

/** Final-score multipliers for the frontmatter lifecycle fields (0.22.5). */
const SALIENCE_WEIGHT = { 1: 1.15, 2: 1, 3: 0.6 }
const STATUS_WEIGHT = { active: 1, superseded: 0.25, archived: 0.25 }
const ARCHIVE_PATH_WEIGHT = 0.5
// Absolute floors: a single-term query is already specific, but a multi-term
// chat message that merely shares two bigrams with a page scored 1.0–1.9 on a
// real store while genuine recalls scored ≥3.
const DEFAULT_MIN_SCORE = 2.0
// A single informative term is specific enough on its own; no absolute floor
// (tiny stores have tiny IDFs, so a floor here would hide real one-word recals).
const DEFAULT_SINGLE_MIN_SCORE = 0
const DEFAULT_MIN_MATCHED = 2

/** Per-base-token variant sets (the token itself plus its synonym aliases). */
function queryVariants(baseTokens, extraSynonyms) {
  const groups = [...SYNONYMS, ...(Array.isArray(extraSynonyms) ? extraSynonyms : [])]
  const variants = new Map()
  for (const base of new Set(baseTokens)) {
    const baseLower = base.toLowerCase()
    const set = new Set([base])
    for (const [key, aliases] of groups) {
      const keyLower = String(key).toLowerCase()
      const aliasLowers = (Array.isArray(aliases) ? aliases : [aliases]).map((alias) => String(alias).toLowerCase())
      const present = aliasLowers.some((aliasLower) => {
        if (aliasLower === keyLower) return baseLower === keyLower
        if (CJK.test(aliasLower)) return base.includes(aliasLower) || aliasLower.includes(baseLower)
        return baseLower === aliasLower
      })
      if (!present) continue
      for (const aliasLower of aliasLowers) set.add(aliasLower)
      set.add(keyLower)
    }
    variants.set(base, set)
  }
  return variants
}

function readPages(memoryDir) {
  const docs = []
  const walk = (dir) => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const absolute = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name !== 'raw' && !entry.name.startsWith('.')) walk(absolute)
        continue
      }
      // Hidden entries are never memory pages (e.g. .handoff.md is a working
      // note, not a route). Dot-directories are already skipped above.
      if (entry.name.startsWith('.') || !entry.name.endsWith('.md') || META.has(entry.name)) continue
      let text
      try {
        text = readFileSync(absolute, 'utf8')
      } catch {
        continue
      }
      const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
      const head = frontmatter?.[1] ?? ''
      const titleMatch = /^title:\s*(.+)$/m.exec(head)
      const tagsMatch = /^tags:\s*\[(.*)\]$/m.exec(head)
      const salienceMatch = /^salience:\s*(\d+)\s*$/m.exec(head)
      const salience = salienceMatch ? Number(salienceMatch[1]) : undefined
      const statusMatch = /^status:\s*([A-Za-z_-]+)/m.exec(head)
      const bodyStart = frontmatter === null ? 0 : frontmatter.index + frontmatter[0].length
      docs.push({
        path: relative(memoryDir, absolute).split(sep).join('/'),
        title: titleMatch?.[1]?.trim().replace(/^["']|["']$/g, '') ?? entry.name.replace(/\.md$/, ''),
        tags: tagsMatch?.[1] ?? '',
        body: text.slice(bodyStart),
        name: entry.name.replace(/\.md$/, ''),
        salience: [1, 2, 3].includes(salience) ? salience : undefined,
        status: statusMatch ? statusMatch[1].toLowerCase() : undefined,
      })
    }
  }
  walk(memoryDir)
  return docs
}

/**
 * Build an in-memory index of the store.
 * @param {string} memoryDir
 * @returns {{ docs: object[], df: Map<string, number>, avgLen: number }}
 */
export function buildMemoryIndex(memoryDir) {
  if (typeof memoryDir !== 'string' || !existsSync(memoryDir)) return { docs: [], df: new Map(), avgLen: 1 }
  const docs = []
  const df = new Map()
  let total = 0
  for (const raw of readPages(memoryDir)) {
    const titleTokens = tokenize(raw.title)
    const tagTokens = tokenize(raw.tags)
    const bodyTokens = tokenize(raw.body)
    const all = new Set([...titleTokens, ...tagTokens, ...bodyTokens])
    for (const token of all) df.set(token, (df.get(token) ?? 0) + 1)
    total += all.size
    docs.push({
      path: raw.path,
      title: raw.title,
      tags: raw.tags,
      body: raw.body,
      name: raw.name,
      salience: raw.salience,
      status: raw.status,
      tf: {
        title: countTokens(titleTokens),
        tags: countTokens(tagTokens),
        body: countTokens(bodyTokens),
      },
      fieldLen: bodyTokens.length,
    })
  }
  return { docs, df, avgLen: docs.length === 0 ? 1 : Math.max(1, total / docs.length) }
}

function countTokens(tokens) {
  const map = new Map()
  for (const token of tokens) map.set(token, (map.get(token) ?? 0) + 1)
  return map
}

function idf(df, total) {
  return Math.log(1 + (total - df + 0.5) / (df + 0.5))
}

function snippetFor(body, tokens, width = 160) {
  const lines = String(body).split(/\r?\n/).filter((line) => line.trim().length > 0)
  const scored = lines.map((line) => {
    const lower = line.toLowerCase()
    let score = 0
    for (const token of tokens) if (lower.includes(token.toLowerCase())) score += 1
    return { line: line.trim(), score }
  })
  const best = scored.filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score)[0]
  const text = best?.line ?? lines.find((line) => line.trim().length > 0) ?? ''
  return text.length > width ? `${Array.from(text).slice(0, width - 1).join('')}…` : text
}

/**
 * Rank pages against a query.
 *
 * @param {string} memoryDir
 * @param {string} query
 * @param {{ limit?: number, index?: object, includeSnippet?: boolean }} [options]
 * @returns {{ path: string, title: string, score: number, snippet: string }[]}
 */
export function searchMemory(memoryDir, query, options = {}) {
  const limit = Number.isFinite(options.limit) && options.limit > 0 ? Math.trunc(options.limit) : 5
  const queryText = String(query ?? '')
  if (!isInformativeQuery(queryText)) return []
  const baseTokens = tokenize(queryText)
  if (baseTokens.length === 0) return []
  const customSynonyms = options.synonyms !== undefined ? options.synonyms : loadCustomSynonyms(memoryDir)
  const tokens = expandSynonyms(baseTokens, customSynonyms)
  const variantsByBase = queryVariants(baseTokens, customSynonyms)
  const uniqueBase = [...variantsByBase.keys()]
  const index = options.index ?? buildMemoryIndex(memoryDir)
  const total = index.docs.length
  if (total === 0) return []
  const avgLen = index.avgLen || 1
  const includeSnippet = options.includeSnippet !== false
  const defaultMinScore = uniqueBase.length >= 2 ? DEFAULT_MIN_SCORE : DEFAULT_SINGLE_MIN_SCORE
  const minScore = Number.isFinite(options.minScore) ? options.minScore : defaultMinScore
  const minMatched = Number.isFinite(options.minMatchedTokens)
    ? Math.max(1, Math.trunc(options.minMatchedTokens))
    : DEFAULT_MIN_MATCHED
  const applyWeights = options.weights !== false

  const scored = []
  for (const doc of index.docs) {
    let matchedBase = 0
    for (const base of uniqueBase) {
      const variants = variantsByBase.get(base) ?? new Set([base])
      let hit = false
      for (const token of variants) {
        if ((doc.tf.title.get(token) ?? 0) + (doc.tf.tags.get(token) ?? 0) + (doc.tf.body.get(token) ?? 0) > 0) {
          hit = true
          break
        }
      }
      if (hit) matchedBase += 1
    }
    // A multi-term message must hit at least two distinct query terms; one
    // shared bigram ("天气" in an unrelated diary line) is not a recall.
    if (uniqueBase.length >= 2 && matchedBase < minMatched) continue
    if (uniqueBase.length === 1 && matchedBase === 0) continue

    let score = 0
    for (const token of tokens) {
      const tfTitle = doc.tf.title.get(token) ?? 0
      const tfTags = doc.tf.tags.get(token) ?? 0
      const tfBody = doc.tf.body.get(token) ?? 0
      const tf = tfTitle * FIELD_WEIGHT.title + tfTags * FIELD_WEIGHT.tags + tfBody * FIELD_WEIGHT.body
      if (tf === 0) continue
      const lenNorm = 1 - B + B * (doc.fieldLen / avgLen)
      score += idf(index.df.get(token) ?? 0, total) * (tf * (K1 + 1)) / (K1 * lenNorm + tf)
    }
    if (score <= 0) continue
    if (applyWeights) {
      score *= SALIENCE_WEIGHT[doc.salience] ?? 1
      score *= STATUS_WEIGHT[doc.status] ?? 1
      if (/(^|\/)archive\//.test(doc.path)) score *= ARCHIVE_PATH_WEIGHT
    }
    if (score < minScore) continue
    scored.push({ doc, score })
  }
  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, limit).map(({ doc, score }) => ({
    path: doc.path,
    title: doc.title,
    score: Math.round(score * 1000) / 1000,
    snippet: includeSnippet ? snippetFor(doc.body, tokens) : '',
  }))
}

/** Path metadata helper kept for callers that need to exclude meta pages. */
export function isMetaFile(name) {
  return META.has(basename(name))
}
