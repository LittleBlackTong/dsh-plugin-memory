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
 * @returns {string[]}
 */
export function expandSynonyms(tokens) {
  const out = new Set(tokens)
  const lower = tokens.map((token) => token.toLowerCase())
  for (const [key, aliases] of SYNONYMS) {
    const present = aliases.some((alias) => {
      const aliasLower = alias.toLowerCase()
      if (aliasLower === key) return lower.includes(key)
      if (CJK.test(aliasLower)) return tokens.includes(aliasLower) || tokens.some((token) => token.includes(aliasLower))
      return lower.includes(aliasLower)
    })
    if (!present) continue
    for (const alias of aliases) out.add(alias.toLowerCase())
    out.add(key)
  }
  return [...out]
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
      if (!entry.name.endsWith('.md') || META.has(entry.name)) continue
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
      const bodyStart = frontmatter === null ? 0 : frontmatter.index + frontmatter[0].length
      const clean = (value) => value?.trim().replace(/^["']|["']$/g, '') ?? ''
      const dateValue = clean(/^date:\s*(.+)$/m.exec(head)?.[1])
      docs.push({
        path: relative(memoryDir, absolute).split(sep).join('/'),
        title: clean(titleMatch?.[1]) || entry.name.replace(/\.md$/, ''),
        tags: tagsMatch?.[1] ?? '',
        body: text.slice(bodyStart),
        name: entry.name.replace(/\.md$/, ''),
        // Optional governance fields are read only when present. Legacy pages stay
        // unlabelled and keep the classic ranking untouched.
        meta: {
          status: clean(/^status:\s*(.+)$/m.exec(head)?.[1]).toLowerCase(),
          verifiedAt: clean(/^verified_at:\s*(.+)$/m.exec(head)?.[1]),
          supersedes: clean(/^supersedes:\s*(.+)$/m.exec(head)?.[1]),
          supersededBy: clean(/^superseded_by:\s*(.+)$/m.exec(head)?.[1]),
          date: dateValue,
        },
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
      meta: raw.meta,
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

export function snippetFor(body, tokens, width = 160) {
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
export function scoreMemoryCandidates(memoryDir, query, options = {}) {
  const baseTokens = tokenize(String(query ?? ''))
  if (baseTokens.length === 0) return { scored: [], tokens: [], baseTokens, index: options.index }
  const tokens = expandSynonyms(baseTokens)
  const index = options.index ?? buildMemoryIndex(memoryDir)
  const total = index.docs.length
  if (total === 0) return { scored: [], tokens, baseTokens, index }
  const avgLen = index.avgLen || 1
  const scored = []
  for (const doc of index.docs) {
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
    if (score > 0) scored.push({ doc, score })
  }
  scored.sort((a, b) => b.score - a.score)
  return { scored, tokens, baseTokens, index }
}

/**
 * Rank pages against a query. This is the public classic BM25F API; its output
 * is intentionally unchanged when governance is not requested.
 *
 * @param {string} memoryDir
 * @param {string} query
 * @param {{ limit?: number, index?: object, includeSnippet?: boolean }} [options]
 * @returns {{ path: string, title: string, score: number, snippet: string }[]}
 */
export function searchMemory(memoryDir, query, options = {}) {
  const limit = Number.isFinite(options.limit) && options.limit > 0 ? Math.trunc(options.limit) : 5
  const { scored, tokens, index } = scoreMemoryCandidates(memoryDir, query, options)
  return scored.slice(0, limit).map(({ doc, score }) => ({
    path: doc.path,
    title: doc.title,
    score: Math.round(score * 1000) / 1000,
    snippet: options.includeSnippet === false ? '' : snippetFor(doc.body, tokens),
  }))
}

/** Path metadata helper kept for callers that need to exclude meta pages. */
export function isMetaFile(name) {
  return META.has(basename(name))
}
