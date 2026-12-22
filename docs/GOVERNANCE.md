# Governed retrieval, state cards and explicit feedback

This is an **opt-in** layer on top of the markdown memory store. The default remains classic BM25F. There are no models, embeddings, network calls, telemetry or new runtime dependencies in this layer.

## Governed automatic injection

Set in `<DSH_HOME>/memory.json` (hot; no restart needed for this store value):

```json
{ "retrievalGovernance": true, "retrievalAbstain": false }
```

- `retrievalGovernance` defaults to `false`, so upgrading does not change existing ranking.
- `retrievalAbstain` defaults to `false`: opting in to governance enables diagnostics, conservative reranking and explicit feedback, but not abstention. Set it to `true` to opt in to the evidence gate only when withholding weak hints is worth the risk of false abstentions. It never affects explicit search.
- The fixed boot layer (SOUL / MEMORY / index) is **not** filtered. Recent activity is history, not query evidence. This layer only governs the optional related-memory injection.
- Explicit `dsh-memory search` remains classic search and returns candidates.

Flow: BM25F builds up to 24 candidates; each gets evidence diagnostics; current-intent updates and local feedback may rerank them; the optional gate can withhold the top hit; at most three pages are rendered in the existing 900-character block.

### Diagnostics

`lib/governance.js` exports `analyzeQuery`, `diagnoseEntries`, `governCandidates` and `searchGoverned`. A diagnostic includes:

- `support`: IDF-weighted coverage of **original evidence terms**, not synonym-only matches.
- `rawMatched/rawTotal`, `strongMatched/strongTotal`, `strongestMissing`, `matched/missing`.
- `bm25`, `bm25Norm`, original `rank`, `snippet`.
- `date`, `ageDays`, `freshness`, `recencyKnown`, `updateCue`, `staleFlag`, `governedState`.

Question boilerplate (“what is”, “currently”, “原因”…) is removed before coverage is calculated. Latin identifiers such as config keys and error symbols receive higher weight. A synonym-only hit supports recall but not evidence coverage. These are transparent heuristics, **not truth probabilities**. Lexical overlap still cannot recognise paraphrase or a contradiction expressed with new words.

### Current-value conflict resolution

For a query asking for a current value (unless it is explanatory, e.g. “why”), pages with an explicit update/decision phrase and a valid date may be promoted. A competing page can displace the BM25 leader only when the leader is not itself an explicit update/current claim, the competitor is newer, and its support is at least 80% of the best dated update claim. Dates are relative to the newest dated document in the indexed corpus, not the wall clock. Undated pages remain unranked by recency; history/explanatory queries are not promoted. Non-temporal collocations such as “当前会话” (the current conversation) do not request the newest fact value. When several pages explicitly claim to be current, they are left for review or an opt-in recency rerank; the default never uses a tiny recency advantage to decide which claim is true.

This cannot decide whether an undated assertion is stale, validate the author's sources, or guarantee truth. It resolves a narrow pattern: comparable candidates, explicit update claims and trustworthy dates. Pages may opt into metadata using optional frontmatter fields `date`, `status`, `verified_at`, `supersedes`, `superseded_by`; `status: superseded|stale|deprecated|retired|expired` or `superseded_by` marks a stale flag. Metadata does **not** automatically rewrite or expire a page.

### Abstention and limits

With the gate enabled, empty or low-support queries yield no related-memory block instead of noise. Defaults for the automatic hook require non-empty content terms and `support >= 0.12`; programmatic callers may pass stricter thresholds (`minBm25Norm`, `minRawMatched`, `minStrongMatched`, etc.). An optional `diagnosticsOnly: true` exposes scores without changing ranking. This only governs related-memory injection: it does not assert the assistant is unable to answer or change the main conversation. (Evidence weighting is a deterministic heuristic tuned during development, not an independently validated language model.)

## State cards: current ledger separate from history

State cards are explicit, sourced current values plus ordered transitions. They live in `<memoryDir>/.state/<id>.md`, hidden from BM25 on purpose, and are never extracted automatically. The general markdown pages remain the place for narrative and discussion; a state card is a canonical lookup for a changing field.

```sh
dsh-memory state set release channel stable --date 2026-03-01 --evidence "owner decision" --reason "beta graduated"
dsh-memory state set release channel rc --status unresolved --date 2026-06-01 --evidence "meeting notes"
dsh-memory state show release
dsh-memory state show release --as-of 2026-04-01
dsh-memory feedback record projects/example.md confirmed
dsh-memory feedback show projects/example.md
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

An explicit positive adds up to +0.09 to the governed rerank score (three +0.03 steps); a negative subtracts up to 0.36 (two -0.18 steps). The adjustment is bounded, is used only in governed ranking, and does not alter classic BM25F scores. Being retrieved, shown or ignored never reinforces a page. Feedback is not an automatic truth update: it does not overwrite, retire or promote a page's factual status; an explicit state transition or page correction is still needed. No query, conversation, identity, citation pass-rate or model call is recorded. Malformed ledger lines are ignored on read. A local actor who can edit the store can forge feedback; do not treat it as an audited signal.

## Compatibility and verification

New modules: `lib/governance.js`, `lib/state-cards.js`, `lib/feedback.js`. Tests: `test/governance.test.mjs`, `test/state-feedback.test.mjs`, `test/governance-plugin.test.mjs`. The benchmark harness is external; test scores are not a universal guarantee. Before rollout compare on your own memory snapshots for factual regressions, false withholding, latency and corrected-vs-harmful promotions. The implementation has only been validated on the author's Windows environment and listed unit/integration fixtures unless a later report says otherwise.
