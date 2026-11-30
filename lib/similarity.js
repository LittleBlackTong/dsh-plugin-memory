/**
 * Near-duplicate detection over the markdown store.
 *
 * The store grows by hand and by model, so the same topic can end up in two
 * pages with slightly different titles. This module compares pages with a
 * token-set Jaccard score (title tokens doubled so a renamed copy still
 * looks related) and returns the pairs worth merging. Read-only.
 *
 * @module dsh-plugin-memory/similarity
 */

import { existsSync } from 'node:fs'

import { buildMemoryIndex, tokenize } from './retrieval.js'

function tokenSet(doc) {
  const set = new Set()
  for (const token of tokenize(doc.title)) set.add(token)
  for (const token of tokenize(doc.tags)) set.add(token)
  for (const token of tokenize(doc.body)) set.add(token)
  return set
}

function jaccard(a, b) {
  if (a.size === 0 || b.size === 0) return 0
  let intersection = 0
  for (const token of a) if (b.has(token)) intersection += 1
  return intersection / (a.size + b.size - intersection)
}

/**
 * All page pairs whose similarity crosses the threshold.
 * @param {string} memoryDir
 * @param {{ threshold?: number, limit?: number }} [options]
 * @returns {{ a: string, b: string, score: number, titles: [string, string] }[]}
 */
export function findDuplicatePages(memoryDir, options = {}) {
  const threshold = Number.isFinite(options.threshold) ? options.threshold : 0.5
  const limit = Number.isFinite(options.limit) && options.limit > 0 ? Math.trunc(options.limit) : 10
  if (typeof memoryDir !== 'string' || !existsSync(memoryDir)) return []
  const index = buildMemoryIndex(memoryDir)
  const docs = index.docs.map((doc) => ({ ...doc, tokens: tokenSet(doc) }))
  const pairs = []
  for (let i = 0; i < docs.length; i += 1) {
    for (let j = i + 1; j < docs.length; j += 1) {
      // Pages this short are template-shaped ("正文。" + shared tag) and their
      // Jaccard score is meaningless; require real content before flagging.
      if (docs[i].tokens.size + docs[j].tokens.size < 8) continue
      const score = jaccard(docs[i].tokens, docs[j].tokens)
      if (score >= threshold) {
        pairs.push({
          a: docs[i].path,
          b: docs[j].path,
          score: Math.round(score * 1000) / 1000,
          titles: [docs[i].title, docs[j].title],
        })
      }
    }
  }
  pairs.sort((x, y) => y.score - x.score)
  return pairs.slice(0, limit)
}

/**
 * Pages most similar to one page (neighbours for a "merge?" hint).
 * @param {string} memoryDir
 * @param {string} path store-relative path
 * @param {{ limit?: number, threshold?: number }} [options]
 * @returns {{ path: string, title: string, score: number }[]}
 */
export function similarPages(memoryDir, path, options = {}) {
  const limit = Number.isFinite(options.limit) && options.limit > 0 ? Math.trunc(options.limit) : 3
  const threshold = Number.isFinite(options.threshold) ? options.threshold : 0.4
  if (typeof memoryDir !== 'string' || !existsSync(memoryDir) || typeof path !== 'string') return []
  const index = buildMemoryIndex(memoryDir)
  const target = index.docs.find((doc) => doc.path === path)
  if (target === undefined) return []
  const targetTokens = tokenSet(target)
  if (targetTokens.size < 4) return []
  const scored = []
  for (const doc of index.docs) {
    if (doc.path === path) continue
    const score = jaccard(targetTokens, tokenSet(doc))
    if (score >= threshold) scored.push({ path: doc.path, title: doc.title, score: Math.round(score * 1000) / 1000 })
  }
  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, limit)
}
