# Governed retrieval, evidence, constraints and explicit feedback

This is an **opt-in** layer on top of the markdown memory store. The default remains classic BM25F. There are no models, embeddings, network calls, telemetry or new runtime dependencies in this layer.

## Governed automatic injection

Set in `<DSH_HOME>/memory.json` and hot-reload the store value:

```json
{ "retrievalGovernance": true }
```

- `retrievalGovernance` defaults to `false`, so upgrading does not change existing ranking.
- Governed mode keeps candidates when lexical evidence is thin. There is no support-threshold abstention switch. Weak or partial coverage produces an advisory alongside still-readable candidates. Only an empty query, no content terms, or zero candidates yields no retrieval hits. This is not an assertion that the assistant cannot answer, nor an instruction to ignore the fixed boot layer.
- The fixed boot layer (SOUL / MEMORY / index) is **not** filtered or reranked. Recent activity is history, not query evidence. This layer supplies only the optional related-memory block. Constraint reminders come only from explicitly written active rules that match; they do not replace permissions or judgement.
- Explicit `dsh-memory search` remains classic BM25F and returns candidates.

Flow: BM25F builds up to 24 candidates; each gets evidence diagnostics; narrow current-update resolution can put evidence first; an explicit-feedback adjustment applies where present; a soft diversity pass ranks up to the limit for new information; at most three pages plus any matched constraint reminders are rendered inside the existing 900-character block.

### Soft evidence and multi-aspect assembly

`lib/governance.js` exports `analyzeQuery`, `diagnoseEntries`, `assembleEvidence`, `governCandidates` and `searchGoverned`. Diagnostics include:

- `support`: IDF-weighted coverage of original evidence terms, not synonym-only matches; `expandedSupport` shows additional synonym reach.
- `rawMatched/rawTotal`, `strongMatched/strongTotal`, `strongestMissing`, `matched/missing`. Latin identifiers such as config keys and error symbols receive higher weight. Question boilerplate is removed and Chinese overlapping n-grams come from contiguous runs.
- `bm25`, `bm25Norm`, original `rank`, and source metadata. `date`, `ageDays`, `freshness`, `recencyKnown`, `updateCue`, `staleFlag`.

`assembleEvidence` splits multi-question or multi-clause queries into up to eight aspects (punctuation and coordination words such as `以及`, `同时`, `另外` are candidates for boundaries). Each facet lists its covered and missing terms and primary `sources`. Primary attribution is IDF-weighted and shared among the pages that contain a term: a generic word from another question does not make every page the primary source for that facet. `termEvidence` separately records every page in the returned candidate window that directly contains each term. These are signals about this candidate window, not proof of complete evidence across the whole library.

An advisory names the gap: `no-evidence-terms`, `low-literal-overlap`, `aspects-not-found`, `partial-literal-overlap`, or `literal-terms-present`. It may be attached to a block with hits. The renderer says these are leads, not verified facts. A section that appears only in another candidate is not silently pasted together as an answer. Callers can inspect evidence programmatically; page-level evidence is not a generated multi-document synthesis.

`diversify` activates only when `extractFacets` finds more than one explicit aspect (semicolon/newline/question boundary or an explicit coordination marker such as `以及`/`另外`; generic `and`/`or` does not split a single request). It keeps the first governed winner fixed and adds a bounded novelty term (`rerankEvidence`, default `0.12`) when choosing subsequent candidates for the requested limit. A page contributing terms not yet covered by already-selected candidates can move up; pages are not discarded from the underlying ranked list and no fixed number of pages is forced. This changes the selected window as well as its order. Set `rerankEvidence: 0` to disable the diversity contribution while retaining diagnostics.

These are deterministic heuristics, **not truth probabilities**. They cannot reliably recognise paraphrase, cross-document inference, negation, or a contradiction expressed in new words. Absence of a literal term is an advisory, not proof of missing evidence. Do not market the warning as an answer-qualification gate.

### Current-value conflict resolution

For a query asking for a current value (unless it is explanatory, e.g. “why”), pages with an explicit update/decision phrase and a valid date may be promoted. A competing page can displace the BM25 leader only when the leader is not itself an explicit update/current claim, the competitor is newer, and its support is at least 80% of the best dated update claim. Dates are relative to the newest dated document in the indexed corpus, not the wall clock. Undated pages get no recency advantage; history/explanatory queries are not promoted. Non-temporal collocations such as “当前会话” do not request the newest fact value. If the leader already claims to be current, or several pages explicitly claim to be current, they are left for review rather than decided by a tiny recency edge.

This cannot decide whether an undated assertion is stale, validate the author's sources, or guarantee truth. It resolves a narrow pattern: comparable candidates, explicit update claims and trustworthy dates. Optional frontmatter `date`, `status`, `verified_at`, `supersedes`, `superseded_by` is read; `status: superseded|stale|deprecated|retired|expired` or `superseded_by` marks a stale flag. Metadata does not automatically rewrite or expire a page.

`diagnosticsOnly: true` exposes scores without changing ranking. The governance module still supports optional programmatic score terms (`rerankCoverage`, `rerankFreshness`, `rerankStalePenalty`), but the automatic plugin hook calls the default governed ranker without an abstention threshold or these optional terms. No model call or background fact extraction occurs.

## Sourced polarity constraints

Hard behavioural rules need to preserve who permits or forbids what, under which condition, with date and provenance. Constraint cards are written explicitly, never inferred from your question or a page automatically, and stored under `<memoryDir>/.constraints/<id>.md` (hidden from BM25).

```sh
dsh-memory constraint set release-guard no-autostart "启动流程" "自动开启 SnowLuma 清理" forbidden --condition "批量导入" --date 2026-12-01 --evidence "policies/safety.md"
dsh-memory constraint list
dsh-memory constraint show release-guard
dsh-memory constraint show release-guard --as-of 2026-11-30
```

Each row records `subject`, `relation`, `polarity` (`required|forbidden`), optional `condition`, `status` (`active|retired|unresolved`), as-of date, reason, evidence and revision. Revisions and history are retained; an invalid polarity, status, id, key or date is rejected. Identical last rows are a no-op.

`matchConstraints` uses lexical overlap and a conservative coverage threshold to surface stored active rules under governed injection: it emits the stored polarity and provenance, flags opposing active rules on the same subject/relation/condition as a conflict, and by default omits retired rules. It strips question modality before matching so the phrasing of a question cannot flip a stored rule. Unresolved rules, uncertain lexical matches, semantic aliases, conditional applicability and priority between conflicting rules are not decided automatically. Inspect the card and evidence when conditions matter; a reminder is not a permission check or a proof that a rule is legally valid. Use `--as-of` for an explicit historical lookup.

## State cards: current ledger separate from history

State cards are explicit, sourced current values plus ordered transitions. They live in `<memoryDir>/.state/<id>.md`, hidden from BM25 on purpose, and are never extracted automatically. The general markdown pages remain the place for narrative and discussion; a state card is a canonical lookup for a changing field.

```sh
dsh-memory state set release channel stable --date 2026-03-01 --evidence "owner decision" --reason "beta graduated"
dsh-memory state set release channel rc --status unresolved --date 2026-06-01 --evidence "meeting notes"
dsh-memory state show release
dsh-memory state show release --as-of 2026-04-01
```

When a question depends on the current value or evolution of a tracked project field, the assistant should consult the relevant card explicitly before answering. Use `state list` to discover cards. State cards do not participate in BM25 or appear automatically inside the injected block.

Each transition records key, value, status (`active|retired|unresolved`), as-of date, revision, reason and evidence. Dates for one key are chronological; revisions preserve repeated same-day updates. Repeating the identical last transition is a no-op. `resolveState` / `--as-of YYYY-MM-DD` returns the last transition on or before a date. Retiring a value records a status; it does not delete history. These are claimed dates supplied by the writer, not independently authenticated timestamps; the card does not decide whether the evidence is sufficient.

## Explicit feedback ledger

`<memoryDir>/.feedback.jsonl` is append-only and local. Only explicit outcomes count:

| verdict | polarity |
|---|---|
| `supported` (cited by an answer and supported it), `confirmed` (rechecked and still correct) | positive |
| `wrong` (refuted/incorrect), `stale` (superseded) | negative |
| `ignored` (shown but not used) | neutral |

An explicit positive adds up to +0.09 to the governed rerank score (three +0.03 steps); a negative subtracts up to 0.36 (two -0.18 steps). The adjustment is bounded, is used only in governed ranking, and does not alter classic BM25F scores or constraint/state cards. Being retrieved, shown or ignored never reinforces a page. Feedback is not an automatic truth update: it does not overwrite, retire or promote factual status; an explicit state transition or page correction is still needed. No query, conversation, identity, citation pass-rate or model call is recorded. Malformed ledger lines are ignored on read. A local actor who can edit the store can forge feedback; do not treat it as an audited signal.

## Commands and verification

```sh
dsh-memory feedback record projects/example.md confirmed
dsh-memory feedback show projects/example.md
```

New modules: `lib/governance.js`, `lib/constraints.js`, `lib/state-cards.js`, `lib/feedback.js`. Tests: `test/governance.test.mjs`, `test/constraints.test.mjs`, `test/state-feedback.test.mjs`, `test/governance-plugin.test.mjs`. The benchmark harness is external; public-test scores are not a universal guarantee. Before rollout compare on your own memory snapshots for factual regressions, unsupported guidance, harmful promotions, latency and whether the displayed reminders actually fit the task. Validation is limited to the author's Windows environment and stated unit/integration fixtures unless a later report says otherwise.
