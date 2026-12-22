/**
 * Optional, deterministic governance for memory retrieval.
 * No model, network, embeddings or mutable store: evidence diagnostics,
 * explicit-source precedence, and conservative current-fact resolution.
 */
import { scoreMemoryCandidates, snippetFor, tokenize, expandSynonyms } from './retrieval.js'
import { readFeedback, feedbackAdjustment } from './feedback.js'
import { matchConstraints } from './constraints.js'

const EN_FUNCTION = new Set(('a an the and or but nor not no so than too very just also only own same such as if then once here there when where why how what which who whom whose this that these those it its itself they them their theirs themselves he him his she her hers we us our ours you your yours i me my mine is are was were be been being am do does did done doing have has had having can could should would will shall may might must to of in on at for with from by about into through during before after above below between out off over under up down again further while both each few more most other some any all').split(' '))
const ZH_QUESTION = new Set(['什么','怎么','怎样','如何','多少','哪些','哪个','哪里','是否','可以','需要','现在','目前','当前','最新','现行','如今','此时','此刻','以前','过去','曾经','原来','原先','为什么','为何','请问','告诉','一下','关于','对于','以及','或者','还是','没有','不是','就是','这个','那个','时候','之后','之前','以后','已经','这些','那些','我们','你们','他们','它们','一样','一个','这种','那种','改为','改成','变为','调整','升级','更新'])
const ZH_NOISE_CHARS = new Set(Array.from('的了是在和与及或我你他她它这那吗呢啊吧呀把被给让到从对向就都也很还又再更最多少怎么哪是否可需要请问告诉一下关于对于以及或者还是已经样子'))
const CURRENT_RE = /现在|目前|当前|最新|现行|如今|此时|此刻|nowadays|currently|current|latest|today|present/i
const HISTORY_RE = /原先|原来|以前|过去|曾经|历史|旧版|最初|沿革|之前|旧值|何时改|original|previously|formerly|used to|history/i
// An explicit change/decision marker. This is evidence of an update claim, NOT
// proof that the claim is true or that it is newer than another page.
const UPDATE_CUE = /已(?:经)?(?:改为|调整|切换|延长|提升|升级|收窄|替换|废弃|废除|废止|停用|取消|关闭|开启|强制|改成|变为)|最新(?:决定|调整|升级|方案|版本|标准|规定|定案)|(?:现行|目前|当前|如今).{0,22}(?:已|改为|为|是|使用|采用|统一|锁定|提升|延长|调整|切)|(?:废除|废止|废弃|停用|淘汰|替代|取代|不再|杜绝|作废)|替代原|停用原|改将|升格|收紧|收口|收窄为|已延长|延长至|提升至|调整为|锁定为|改为|\b(?:now uses|replaced|superseded|no longer|switched to|deprecated|updated to)\b/i
const STOP_PHRASES = [...new Set([...ZH_QUESTION, '沿革','旧版','最初','如今','此刻','旧值'])].sort((a,b) => b.length - a.length).join('|')
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
const norm=(s)=>String(s??'').toLowerCase()

export function isContentToken(token) {
  if (/^[a-z]/.test(token)) return token.length >= 2 && !EN_FUNCTION.has(token)
  if (ZH_QUESTION.has(token)) return false
  for (const ch of token) if (ZH_NOISE_CHARS.has(ch)) return false
  return true
}

/** Evidence terms are deliberately separate from BM25 query terms. The classic
 * tokenizer emits every 2/3/4-gram across a whole question run; that is useful
 * for recall, but it counts junk such as “口现” (端口+现在) as denominator
 * terms. Here intent phrases stop first, then only same-phrase n-grams count. */
export function evidenceTerms(query) {
  let q = String(query ?? '').toLowerCase().replace(new RegExp(STOP_PHRASES, 'g'), ' ')
  q = q.replace(/[^a-z0-9_\-\u3400-\u9fff]+/g, ' ')
  const out = []
  for (const word of q.split(/\s+/)) {
    if (!word) continue
    if (/^[a-z][a-z0-9_-]+$/.test(word)) {
      if (!EN_FUNCTION.has(word)) out.push(word)
      continue
    }
    const runs = word.match(/[\u3400-\u9fff]+/g) || []
    for (const run of runs) {
      let seg=''
      const flush=()=>{
        const chars=[...seg]
        for (const n of [2,3]) for (let i=0;i+n<=chars.length;i++) {
          const t=chars.slice(i,i+n).join('')
          if (![...t].some((ch)=>ZH_NOISE_CHARS.has(ch)) && !ZH_QUESTION.has(t)) out.push(t)
        }
        seg=''
      }
      for (const ch of run) { if (ZH_NOISE_CHARS.has(ch)) flush(); else seg+=ch }
      flush()
    }
  }
  return [...new Set(out)]
}

/** Query-side analysis only: no corpus statistics and no model. */
export function analyzeQuery(query) {
  const q = String(query ?? '')
  const base = tokenize(q)
  const expanded = expandSynonyms(base)
  const raw = evidenceTerms(q)
  // “当前会话/当前问题” locates the request's object; it is not a request for
  // the newest value of a fact. Remove those collocations before intent detection.
  const temporal = q.replace(/当前(?:会话|对话|上下文|问题|任务|工作区|文件|步骤|轮次|回复|消息|请求|目标|计划)/g, '')
  const current = CURRENT_RE.test(temporal)
  const history = HISTORY_RE.test(q)
  // “为什么…不能参与当前判定” is an explanation request, not a request for
  // the current value. Do not let an 'why' question promote another page.
  const explanatory = /为什么|为何|原因|怎么会|凭什么|\bwhy\b/i.test(q)
  return {
    query: q, base, expanded, raw,
    intent: !explanatory && current ? 'current' : history ? 'history' : 'neutral',
  }
}

export function detectUpdateCue(text) { return UPDATE_CUE.test(String(text ?? '')) }

function contains(doc, token) {
  return Boolean((doc.tf.title.get(token) ?? 0) + (doc.tf.tags.get(token) ?? 0) + (doc.tf.body.get(token) ?? 0))
}

function termIdf(index, token) {
  const n = index.docs.length
  const df = index.df.get(token) ?? 0
  // Smoothed IDF including unseen terms: a question full of unknown entities
  // should not look fully supported just because the known half matched.
  const w = Math.log(1 + (n - df + 0.5) / (df + 0.5))
  // Literal Latin identifiers (sqlite, vectors.sqlite, config keys, error codes)
  // are usually the subject of a Chinese technical question, not filler.
  return /[a-z0-9]/i.test(token) ? w * 2.5 : w
}

function sumIdf(index, terms) {
  let total = 0
  for (const token of terms) total += termIdf(index, token)
  return total
}

export function recencyValue(date, newest) {
  if (!date || !newest) return { known: false, freshness: 0.5, ageDays: null }
  const t = Date.parse(date)
  const max = Date.parse(newest)
  if (!Number.isFinite(t) || !Number.isFinite(max)) return { known: false, freshness: 0.5, ageDays: null }
  const days = Math.max(0, (max - t) / 86400000)
  // Relative to the indexed corpus, never the wall clock: old snapshots must
  // not become stale merely because the test is run on a later day.
  return { known: true, freshness: 1 / (1 + days / 120), ageDays: Math.round(days * 100) / 100 }
}

export function diagnoseEntries(queryInfo, index, entries) {
  const newest = index.docs.map((d) => d.meta?.date).filter((v) => v && Number.isFinite(Date.parse(v))).sort((a,b)=>Date.parse(b)-Date.parse(a))[0] || null
  const raw = queryInfo.raw
  const expanded = [...new Set(queryInfo.expanded)]
  const rawDen = sumIdf(index, raw)
  const expDen = sumIdf(index, expanded)
  const topScore = entries[0]?.score || 1
  return entries.map((entry, rank) => {
    const { doc } = entry
    const matchedRaw = raw.filter((t) => contains(doc, t))
    const matchedExpanded = expanded.filter((t) => contains(doc, t))
    const rawSupport = rawDen > 0 ? sumIdf(index, matchedRaw) / rawDen : 0
    const expandedSupport = expDen > 0 ? sumIdf(index, matchedExpanded) / expDen : 0
    const titleRaw = raw.filter((t) => (doc.tf.title.get(t) ?? 0) > 0)
    const strongRaw = raw.filter((t) => t.length >= 3)
    const strongMatched = matchedRaw.filter((t) => strongRaw.includes(t))
    const rawUnique = raw.length
    const strongestMissing = raw.filter((t) => !contains(doc, t)).sort((a,b) => termIdf(index,b)-termIdf(index,a))[0] || null
    const meta = doc.meta || {}
    const age = recencyValue(meta.date, newest)
    const governedState = meta.status || ''
    const staleFlag = ['expired','superseded','retired','deprecated','stale'].includes(governedState) || Boolean(meta.supersededBy)
    const updateCue = detectUpdateCue(doc.title + '\n' + doc.body)
    return {
      path: doc.path, title: doc.title, rank: rank + 1,
      bm25: entry.score, bm25Norm: entry.score / topScore,
      support: clamp(rawSupport), expandedSupport: clamp(expandedSupport),
      rawMatched: matchedRaw.length, rawTotal: rawUnique,
      rawOnlyMatched: matchedRaw.filter((t) => !(doc.tf.title.get(t)||doc.tf.tags.get(t)||doc.tf.body.get(t))),
      titleMatched: titleRaw.length,
      strongMatched: strongMatched.length, strongTotal: strongRaw.length,
      strongestMissing,
      matched: matchedRaw, missing: raw.filter((t) => !contains(doc, t)),
      fieldLen: doc.fieldLen,
      date: meta.date || null, ageDays: age.ageDays, freshness: age.freshness, recencyKnown: age.known,
      governedState, staleFlag, updateCue,
      fullCoverage: rawUnique > 0 && matchedRaw.length === rawUnique,
      snippet: snippetFor(doc.body, queryInfo.expanded),
    }
  })
}

export const DEFAULT_GOVERNANCE = Object.freeze({
  rerankCoverage: 0, rerankFreshness: 0, rerankStalePenalty: 0,
  rerankConflict: true, updateSupportRatio: 0.8,
  // Soft aspect diversity for slots after the first candidate. It changes
  // ranking only; it can never suppress a result or classify evidence as nil.
  rerankEvidence: 0.12,
})

export const ADVISORY_NOTES = Object.freeze({
  'no-evidence-terms': '问题没有可用的实词；以下是词面候选，不能当作回答依据。',
  'low-literal-overlap': '与问题的字面重合有限；这些只是线索，缺据时请回读原文或询问，不要当作已验证结论。',
  'aspects-not-found': '有分项在候选中没有直接字面依据；不代表事实为假或不存在，需补证或多文档核对。',
  'partial-literal-overlap': '部分问题词未在候选中出现；同义改写或多跳证据需回读原文核对。',
  'literal-terms-present': '',
})

function rerankScore(d, queryInfo, p, feedback) {
  let value = d.bm25Norm + feedbackAdjustment(feedback, d.path)
  value += p.rerankCoverage * d.support
  // Recency is only an explicit opt-in boost for pages that themselves make
  // an update claim; an unqualified old-looking page is not automatically wrong.
  if (queryInfo.intent === 'current' && d.recencyKnown && d.updateCue) value += p.rerankFreshness * (d.freshness - 0.5)
  if (queryInfo.intent === 'current' && d.staleFlag) value -= p.rerankStalePenalty
  return value
}

/** Current-value conflict resolution, deliberately narrow:
 * only page text with an explicit update/decision marker competes; among such
 * pages, only those with comparable IDF-weighted question support (>=80% of
 * the best update page) remain; the most recent wins as a tie-breaker. The
 * ordinary BM25 winner is displaced only by a newer update claim. This cannot
 * detect semantic contradiction, provenance truth, or undated updates. */
function resolveCurrentUpdates(ranked, params) {
  if (params.rerankConflict === false || ranked.length < 2) return { ranked, promotedPath: null }
  const cues = ranked.filter((d) => d.updateCue && d.recencyKnown)
  if (cues.length === 0) return { ranked, promotedPath: null }
  const maxSupport = Math.max(...cues.map((d) => d.support))
  if (!(maxSupport > 0)) return { ranked, promotedPath: null }
  const comparable = cues.filter((d) => d.support >= maxSupport * params.updateSupportRatio)
  comparable.sort((a,b) => b.freshness - a.freshness || b.support - a.support || a.rank - b.rank)
  const chosen = comparable[0]
  const anchor = ranked[0]
  if (!chosen || chosen.path === anchor.path) return { ranked, promotedPath: null }
  // A page that is already an explicit update/current claim is not safely
  // displaced merely because another page claims an update more recently.
  // Multiple claims need review (or opt-in rerankFreshness), not automatic
  // promotion. This also stops a weakly matching recent changelog from
  // overriding a strong directly relevant page.
  if (anchor.updateCue) return { ranked, promotedPath: null }
  if (!(chosen.freshness > anchor.freshness)) return { ranked, promotedPath: null }
  const promoted = { ...chosen, conflictPromoted: true, governedScore: Math.max(chosen.governedScore, anchor.governedScore + 0.001) }
  return { ranked: [promoted, ...ranked.filter((d) => d.path !== chosen.path)], promotedPath: chosen.path }
}

/** Split a compound request into independently checkable aspects. This is a
 * surface heuristic used for evidence hints, not a semantic parser. */
export function extractFacets(query) {
  const text = String(query ?? '').trim()
  if (!text) return []
  // High-precision aspect boundaries only. Generic "and"/"or" often join
  // one request ("a show or movie", "lessons and exercises"); treating those
  // as independent evidence facets over-rewards keyword novelty.
  const pieces = text.split(/\s*(?:[;；\n?？]|\band then\b|\balso\b|\bseparately\b|以及|并且|同时|另外|还有)\s*/i)
    .map((x) => x.trim()).filter(Boolean)
    .map((x) => ({ text: x, terms: evidenceTerms(x) })).filter((x) => x.terms.length > 0)
    .slice(0, 8)
  if (pieces.length <= 1) { const terms = evidenceTerms(text); return [{ id: 'aspect-1', text, terms }] }
  return pieces.map((x, i) => ({ id: 'aspect-' + (i + 1), ...x }))
}

/** Assemble literal evidence across the returned documents. Missing terms
 * lower an advisory level; they never gate or delete a candidate. */
export function assembleEvidence(queryInfo, index, selected, pool = selected) {
  const raw = queryInfo.raw
  const den = sumIdf(index, raw)
  const covered = new Set(selected.flatMap((d) => d.matched || []))
  const poolCovered = new Set(pool.flatMap((d) => d.matched || []))
  const missing = raw.filter((t) => !covered.has(t))
  const coverage = den > 0 ? sumIdf(index, raw.filter((t) => covered.has(t))) / den : 0
  const poolCoverage = den > 0 ? sumIdf(index, raw.filter((t) => poolCovered.has(t))) / den : 0
  const facets = extractFacets(queryInfo.query).map((f) => {
    const seen = [...new Set(f.terms)]
    const hit = seen.filter((t) => covered.has(t))
    // Attribute a facet mainly to documents that cover its informative terms.
    // A generic word shared with other pages must not make every page look
    // like a source for every aspect. termEvidence below still lists all
    // direct term occurrences without this primary-source weighting.
    const weights = new Map()
    for (const t of hit) {
      const owners = selected.filter((d) => (d.matched || []).includes(t))
      if (owners.length === 0) continue
      const share = termIdf(index, t) / owners.length
      for (const d of owners) weights.set(d.path, (weights.get(d.path) || 0) + share)
    }
    const maxWeight = Math.max(0, ...weights.values())
    const sources = selected.filter((d) => maxWeight > 0 && (weights.get(d.path) || 0) >= maxWeight * 0.5).map((d) => d.path)
    return { id: f.id, text: f.text, terms: seen, coveredTerms: hit, missingTerms: seen.filter((t) => !hit.includes(t)), sources, status: hit.length === 0 ? 'uncovered' : hit.length === seen.length ? 'covered' : 'partial' }
  })
  const uncovered = facets.filter((f) => f.status === 'uncovered')
  let level = 'literal-terms-present'
  if (raw.length === 0) level = 'no-evidence-terms'
  else if (selected.length === 0) level = 'low-literal-overlap'
  else if (coverage < 0.5) level = 'low-literal-overlap'
  else if (uncovered.length > 0) level = 'aspects-not-found'
  else if (missing.length > 0) level = 'partial-literal-overlap'
  const termEvidence = raw.map((term) => {
    const sources = selected.filter((d) => (d.matched || []).includes(term)).map((d) => d.path)
    return { term, weight: Math.round(termIdf(index, term) * 1000) / 1000, sources }
  }).sort((a, b) => b.weight - a.weight || a.term.localeCompare(b.term))
  return {
    coveredTerms: raw.filter((t) => covered.has(t)), missingTerms: missing,
    termEvidence, facets, uncoveredFacets: uncovered.map((f) => f.id),
    lexicalCoverage: Math.round(coverage * 1000) / 1000,
    poolCoverage: Math.round(poolCoverage * 1000) / 1000,
    advisory: { level, lexicalCoverage: Math.round(coverage * 1000) / 1000, uncoveredFacets: uncovered.map((f) => f.id), missingTermCount: missing.length },
  }
}

/** Conservative diversity: keep the first governed winner fixed, then fill
 * remaining slots by score plus IDF-weighted query terms not yet present in
 * the selected snippets. No LLM, no external evidence, and no hard rejection. */
function diversify(ranked, queryInfo, index, limit, params) {
  const weight = Number(params.rerankEvidence) || 0
  if (!(weight > 0) || ranked.length < 2 || limit < 2) return { ranked, applied: false }
  const selected = [ranked[0]]
  const remaining = ranked.slice(1)
  const covered = new Set(ranked[0].matched || [])
  const den = sumIdf(index, queryInfo.raw) || 1
  while (selected.length < limit && remaining.length > 0) {
    let bestIdx = 0, bestScore = -Infinity, bestNovelty = 0
    for (let i = 0; i < remaining.length; i++) {
      const d = remaining[i]
      const novelty = sumIdf(index, (d.matched || []).filter((t) => !covered.has(t))) / den
      const score = d.governedScore + weight * novelty
      if (score > bestScore + 1e-12) { bestScore = score; bestIdx = i; bestNovelty = novelty }
    }
    const [picked] = remaining.splice(bestIdx, 1)
    selected.push({ ...picked, diversityBoost: Math.round(weight * bestNovelty * 1000) / 1000 })
    for (const t of picked.matched || []) covered.add(t)
  }
  return { ranked: [...selected, ...remaining], applied: true }
}

export function governCandidates(memoryDir, query, options = {}) {
  const limit = Number.isFinite(options.limit) && options.limit > 0 ? Math.trunc(options.limit) : 5
  const params = { ...DEFAULT_GOVERNANCE, ...(options.params || {}) }
  const info = analyzeQuery(query)
  const scored = scoreMemoryCandidates(memoryDir, query, { ...options, index: options.index })
  const index = scored.index
  if (info.raw.length === 0 && !options.allowNoContent) return { info, params, candidates: [], ranked: [], hits: [], abstained: true, reason: 'empty-query', index, evidence: null }
  const pool = Math.max(limit, Number.isFinite(options.poolSize) ? Math.trunc(options.poolSize) : Math.max(24, limit * 4))
  const entries = scored.scored.slice(0, pool)
  const candidates = diagnoseEntries(info, index, entries)
  const feedback = options.feedback instanceof Map ? options.feedback : readFeedback(memoryDir)
  let ranked = candidates.map((d) => ({ ...d, feedbackAdjustment: options.diagnosticsOnly ? 0 : feedbackAdjustment(feedback, d.path), governedScore: 0, conflictPromoted: false }))
  for (const d of ranked) d.governedScore = options.diagnosticsOnly ? d.bm25Norm : rerankScore(d, info, params, feedback)
  ranked.sort((a,b) => b.governedScore - a.governedScore || a.rank - b.rank)
  let promotedPath = null
  if (!options.diagnosticsOnly && info.intent === 'current') {
    const resolved = resolveCurrentUpdates(ranked, params)
    ranked = resolved.ranked; promotedPath = resolved.promotedPath
  }
  let diversityApplied = false
  // Single-request fact lookup keeps its governed order. Diversity is for
  // explicitly multi-aspect requests, where one page rarely covers everything.
  if (!options.diagnosticsOnly && extractFacets(query).length > 1) {
    const diversified = diversify(ranked, info, index, limit, params)
    ranked = diversified.ranked; diversityApplied = diversified.applied
  }
  const selected = ranked.slice(0, limit)
  const evidence = assembleEvidence(info, index, selected, ranked)
  // Empty because BM25 found no lexical candidate, or empty query disallowed.
  // Never abstain merely because literal overlap is low: keep the weak leads
  // and attach an explicit advisory for the model/user instead.
  const abstained = selected.length === 0
  const reason = candidates.length === 0 ? 'no-candidate' : 'retrieved'
  const constraints = matchConstraints(memoryDir, query, { limit: 3 })
  return {
    info, params, candidates, ranked, selected, abstained, index, promotedPath,
    diversityApplied, evidence, reason, constraints,
  }
}

/** Governed search. Output shape matches public searchMemory; extra fields are
 * additive and can be ignored by existing callers. */
export function searchGoverned(memoryDir, query, options = {}) {
  const result = governCandidates(memoryDir, query, options)
  const hits = result.abstained ? [] : result.ranked.slice(0, options.limit || 5).map((d) => ({
    path: d.path, title: d.title,
    score: Math.round(d.governedScore * 1000) / 1000,
    snippet: d.snippet,
    advisory: result.evidence?.advisory || null,
    diversityBoost: d.diversityBoost || 0,
    diagnostics: { support: d.support, bm25Norm: d.bm25Norm, rank: d.rank, governedRank: result.ranked.indexOf(d) + 1, intent: result.info.intent, freshness: d.freshness, updateCue: d.updateCue, conflictPromoted: Boolean(d.conflictPromoted), staleFlag: d.staleFlag },
  }))
  return { hits, abstained: result.abstained, reason: result.reason, intent: result.info.intent, promotedPath: result.promotedPath, evidence: result.evidence, diversityApplied: result.diversityApplied, constraints: result.constraints }
}
