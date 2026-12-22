/**
 * Type declarations for dsh-plugin-memory.
 *
 * The implementation is plain ESM JavaScript (zero build step); these
 * declarations describe its public surface for TypeScript consumers.
 */
import type { Context } from '@deepseek-ai/cordis'

/** Plugin entry name. */
export const name: 'memory'
/** Services required by the plugin. */
export const inject: ['systemPrompt', 'skills', 'agents']

/** User-facing plugin configuration (all fields optional). */
export interface MemoryConfig {
  /** Master switch: stops boot injection AND skill registration. Default `true`. */
  enabled?: boolean
  /** Absolute memory-store path; `~` is expanded. Default `'~/.memory'`. */
  memoryDir?: string
  /** Files injected at session start. Default `['SOUL.md', 'MEMORY.md', 'index.md']`. */
  bootFiles?: string[]
  /** Total character budget of the boot block. Default `12000`. */
  bootMaxChars?: number
  /**
   * Explicit per-file character caps for the boot block (composition-time
   * only). Files without a cap share what is left, with `index.md` taking its
   * share first so the routing table is never starved.
   */
  bootFileBudgets?: Record<string, number>
  /** Stamp `last_access` on the pages a session actually loaded. Default `true`. */
  trackPageAccess?: boolean
  /** Inject the boot block at session start. Default `true`. */
  autoInject?: boolean
  /** Don't inject anything until the session's first real user message. Default `true`. */
  deferUntilUserSpeaks?: boolean
  /** Only inject for the currently active session (most recent user message). Default `true`. */
  activeSessionOnly?: boolean
  /** Register the embedded `memory` skill. Default `true`. */
  registerSkill?: boolean
  /** Create the store layout and templates when missing. Default `true`. */
  scaffold?: boolean
  /** Absolute user-facing config-file path. Default `<dshHome>/memory.json`. */
  configFile?: string
  /** Digest guard: inject a reminder when the store goes unwritten too long. Default `true`. */
  digestNudgeEnabled?: boolean
  /** Minutes of store inactivity before a digest reminder. Default `120`. */
  digestNudgeAfterMinutes?: number
  /** Minimum minutes between digest reminders. Default `180`. */
  digestNudgeCooldownMinutes?: number
  /** Max digest reminders per session. Default `2`. */
  digestNudgeMaxPerSession?: number
  /** Recall nudge: idle-time first-person recall of a real memory. Default `true`. */
  recallEnabled?: boolean
  /** Lower bound (minutes) of the random recall interval. Default `30`. */
  recallIntervalMinMinutes?: number
  /** Upper bound (minutes) of the random recall interval. Default `240`. */
  recallIntervalMaxMinutes?: number
  /** Max recall nudges per session. Default `3`. */
  recallMaxPerSession?: number
  /**
   * Shared proactive-speech cooldown (seconds) with dsh-plugin-heartbeat,
   * via `<dshHome>/proactive-cooldown.json`. `0` turns arbitration off.
   * Default `180`.
   */
  proactiveCooldownSeconds?: number
  /** Inject the context-sensitive tone section after SOUL. Default `true`. */
  toneGuideEnabled?: boolean
  /** Tone intensity: `low` (default) / `medium` / `off` (pure engineering voice). */
  toneIntensity?: 'low' | 'medium' | 'off'
  /** Deliver a weekly first-person growth recap on the recall channel. Default `true`. */
  growthRecapEnabled?: boolean
  /** Days between growth recaps. Default `7`. */
  growthRecapIntervalDays?: number
  /**
   * Workspaces (by session cwd, `~` expanded, path-boundary match) that
   * default to memory **off**. A per-session override still wins.
   * Default `[]`.
   */
  disabledWorkspaces?: string[]
  /**
   * `session` — freeze the rendered boot block for the whole session so a
   * mid-session digest cannot invalidate the prompt-prefix cache (issue #8);
   * `live` (default) — re-read the store on every turn.
   */
  bootSnapshot?: 'live' | 'session'
  /** 0.22.0: also inject query-ranked related memories on top of the boot block. */
  retrievalEnabled?: boolean
  /** Opt-in governed automatic injection: evidence diagnostics, current-fact conflict resolution and diagnostics. Default `false`. */
  retrievalGovernance?: boolean
  /** With governance on, optionally omit weak-evidence automatic hints. Default `false`; enable only after checking false-abstention trade-offs. Explicit search remains un-gated. */
  retrievalAbstain?: boolean
  /** 0.22.1: total character budget of the boot block (hot). */
  bootMaxChars?: number
  /** 0.22.1: per-file character budgets for the boot block (hot). */
  bootFileBudgets?: Record<string, number>
  /** Where per-session overrides live (default `<dshHome>/memory-sessions.json`). */
  sessionStateFile?: string
  /** Days a session override stays valid before it is pruned. Default `7`. */
  sessionTtlDays?: number
  /** Auto-commit the store's git history after a quiet period. Default `true`. */
  autoCommit?: boolean
  /** Seconds of quiet before an auto-commit. Default `60`. */
  autoCommitQuietSeconds?: number
  /** Poll interval (seconds) for the auto-committer. Default `60`. */
  autoCommitIntervalSeconds?: number
}

/** Schemastery schema for {@link MemoryConfig}. */
export const Config: import('@deepseek-ai/schemastery').default<MemoryConfig>

/** HTTP route serving the user-facing config to the Settings panel. */
export const CONFIG_ROUTE_PATH: '/api/memory/config'

/** Read-only HTTP route serving the memory-health dashboard payload. */
export const INSIGHTS_ROUTE_PATH: '/api/memory/insights'

/** Read-only HTTP route serving the memory graph payload. */
export const GRAPH_ROUTE_PATH: '/api/memory/graph'

/** Manual control route (`growth-now`): deliver one recap on demand. */
export const CONTROL_ROUTE_PATH: '/api/memory/control'

/** Per-session memory gate: read state (GET) / toggle it (POST). */
export const SESSION_ROUTE_PATH: '/api/memory/session'

/** Basic soul profile (managed SOUL.md block): read fields (GET) / save (POST). */
export const SOUL_ROUTE_PATH: '/api/memory/soul'

/** Reveal a memory page in the OS file manager (POST { id }). */
export const REVEAL_ROUTE_PATH: '/api/memory/reveal'

/** Resolve a memory page to its absolute path (GET ?id=). */
export const PATH_ROUTE_PATH: '/api/memory/path'

/** Read-only HTTP route serving the memory timeline payload. */
export const TIMELINE_ROUTE_PATH: '/api/memory/timeline'

/** Read-only HTTP route for BM25F memory search (GET ?q=&k=). */
export const SEARCH_ROUTE_PATH: '/api/memory/search'

/** User-editable settings (composition config is the base layer). */
export interface MemorySettings {
  enabled?: boolean
  memoryDir?: string
  autoInject?: boolean
  deferUntilUserSpeaks?: boolean
  activeSessionOnly?: boolean
  registerSkill?: boolean
  recallEnabled?: boolean
  recallIntervalMinMinutes?: number
  recallIntervalMaxMinutes?: number
  recallMaxPerSession?: number
  proactiveCooldownSeconds?: number
  toneGuideEnabled?: boolean
  toneIntensity?: 'low' | 'medium' | 'off'
  growthRecapEnabled?: boolean
  growthRecapIntervalDays?: number
  disabledWorkspaces?: string[]
  /** `live` (default) re-reads every turn; `session` freezes the boot block. */
  bootSnapshot?: 'live' | 'session'
  /** 0.22.0: also inject query-ranked related memories on top of the boot block. */
  retrievalEnabled?: boolean
  /** Opt-in governed automatic injection: evidence diagnostics, current-fact conflict resolution and diagnostics. Default `false`. */
  retrievalGovernance?: boolean
  /** With governance on, optionally omit weak-evidence automatic hints. Default `false`; enable only after checking false-abstention trade-offs. Explicit search remains un-gated. */
  retrievalAbstain?: boolean
}

/** Schemastery schema for {@link MemorySettings}. */
export const SettingsSchema: import('@deepseek-ai/schemastery').default<MemorySettings>

/** JSON config store: base + user layer, atomic persist, in-process watch. */
export class MemoryConfigStore {
  constructor(options?: { path?: string; base?: MemorySettings })
  readonly path: string
  get(): MemorySettings
  update(patch: Partial<MemorySettings>): MemorySettings
  watch(callback: (config: MemorySettings) => void): () => void
}

/** Default config-file path (`<dshHome>/memory.json`). */
export function defaultConfigPath(): string

/** Expand `~` and resolve `dir` to an absolute path. */
export function resolveMemoryDir(dir: string): string

/** Callable Cordis plugin entry plus metadata consumed by the DSH loader. */
export interface MemoryPlugin {
  (ctx: Context, config?: MemoryConfig): () => void
  readonly name: 'memory'
  readonly inject: ['systemPrompt', 'skills', 'agents']
  readonly Config: import('@deepseek-ai/schemastery').default<MemoryConfig>
}

/** Cordis plugin entry. Returns the effect disposer. */
export function apply(ctx: Context, config?: MemoryConfig): () => void

declare const plugin: MemoryPlugin

export default plugin

/** Render the boot memory block injected at session start. */
export function renderBootBlock(
  memoryDir: string,
  options?: {
    bootFiles?: string[]
    bootMaxChars?: number
    bootFileBudgets?: Record<string, number>
  },
): string

/** Files injected at session start when the config does not override them. */
export const DEFAULT_BOOT_FILES: string[]

/**
 * Split the boot budget across the injected files: explicit per-file caps
 * first, then `index.md`'s share, then an even split, each clamped to the
 * file's real size.
 */
export function allocateBootBudget(
  memoryDir: string,
  options?: {
    files?: string[]
    total?: number
    perFile?: Record<string, number>
  },
): Map<string, number>

/** Walk a store and return every page path relative to its root. */
export function listPagePaths(memoryDir: string, dirs?: string[]): string[]

/** Extract the real, store-relative pages a rendered boot block refers to. */
export function extractReferencedPages(text: string, memoryDir: string, dirs?: string[]): string[]

/** Stamp `last_access` (`YYYY-MM-DD`, today by default) on the given pages. */
export function touchPages(
  memoryDir: string,
  paths: string[],
  options?: { date?: string; dirs?: string[] },
): string[]

/** Rewrite one page's `last_access` when it differs. Returns true when written. */
export function touchPageFile(filePath: string, date?: string): boolean

/** Today as `YYYY-MM-DD` (local time). */
export function today(): string

/** Store-wide `last_access` summary used by `dsh-memory status`. */
export function accessSummary(
  memoryDir: string,
  options?: { staleDays?: number; now?: Date },
): { total: number; missing: number; stale: string[]; oldest?: { path: string; lastAccess: string } }

/** Create the memory-store layout if missing. Returns created paths. */
export function ensureMemoryScaffold(memoryDir: string): string[]

/**
 * Per-agent activity tracker behind the two polite-injection gates
 * (`deferUntilUserSpeaks` + `activeSessionOnly`).
 */
export class ActivityTracker {
  constructor(options?: { agents?: unknown; logger?: unknown })
  attach(agent: unknown): void
  noteUserMessage(id: string): void
  detach(id: string): void
  hasUserSpoken(id: string): boolean
  isActive(id: string): boolean
  shouldInject(id: string, config?: { deferUntilUserSpeaks?: boolean; activeSessionOnly?: boolean }): boolean
  dispose(): void
}

/** Memory-health dashboard payload (read-only, computed per request). */
export interface MemoryInsights {
  generatedAt: string
  store: string
  overview: {
    pages: number
    chars: number
    bytes: number
    indexEntries: number
    indexBytes: number
    logBytes: number
    lastWrite: string | null
    neverAccessed: number
  }
  byType: Array<{ type: string, label: string, count: number }>
  bySalience: Array<{ level: 1 | 2 | 3, count: number }>
  freshness: {
    buckets: Array<{ key: string, label: string, count: number }>
    never: number
  }
  stalePages: Array<{
    path: string
    title: string
    salience?: number
    daysSinceAccess: number | null
  }>
  recent: string[]
  health: {
    score: number
    checks: Array<{ id: string, ok: boolean, label: string, detail: string }>
  }
}

/** Build the dashboard payload from the store on disk (never writes). */
export function collectInsights(memoryDir: string): MemoryInsights

/** Newest-first `log.md` headlines for the dashboard. */
export function readRecentLog(memoryDir: string, count?: number): string[]

/** Render the tone section injected after SOUL ('' when intensity is off). */
export function buildToneGuide(options?: {
  intensity?: 'low' | 'medium' | 'off'
  language?: 'zh' | 'en'
}): string

/** Shared proactive-speech cooldown values. */
export const TONE_INTENSITIES: ReadonlyArray<'low' | 'medium' | 'off'>

/** Claim the shared proactive-speech lock (see lib/proactive-lock.js). */
export function claimProactiveLock(options?: {
  path?: string
  speaker?: string
  cooldownSeconds?: number
  now?: number
}): { ok: true; disabled?: true } | { ok: false; deferredBy: string }

/** Read the shared proactive-speech lock, or undefined when missing/corrupt. */
export function readProactiveLock(path: string):
  | { version: number; speaker: string; at: number }
  | undefined

/** Default lock path: `${DSH_HOME||~/.dsh}/proactive-cooldown.json`. */
export function defaultProactiveCooldownPath(): string

/** One memory timeline event derived from `log.md`. */
export interface TimelineEvent {
  /** Calendar date, `YYYY-MM-DD`. */
  date: string
  /** Raw log kind (fix, feat, publish, decision, note, task, …). */
  kind: string
  /** Five-group classification used by the timeline colours. */
  group: 'fix' | 'feat' | 'publish' | 'decision' | 'other'
  /** Event headline (text after `|`). */
  title: string
  /** Relative page path when the title matches a page (for opening it). */
  path?: string
}

/** Payload of `GET /api/memory/timeline`. */
export interface TimelinePayload {
  events: TimelineEvent[]
  stats: { events: number; first?: string; last?: string; pages: number }
}

/** Build the timeline payload from a memory directory (read-only). */
export function buildTimeline(memoryDir: string): TimelinePayload

/** Build the in-memory BM25F index of the store (meta/raw excluded). */
export function buildMemoryIndex(memoryDir: string): { docs: object[]; df: Map<string, number>; avgLen: number }

/** Rank memory pages against a query. */
export function searchMemory(
  memoryDir: string,
  query: string,
  options?: { limit?: number },
): { path: string; title: string; score: number; snippet: string }[]

/** Format retrieval hits for the `memory-retrieval` prompt segment. */
export function renderRetrievalBlock(hits: { title: string; path: string; snippet: string }[]): string

/** Near-duplicate page pairs (token-set similarity). */
export function findDuplicatePages(
  memoryDir: string,
  options?: { threshold?: number; limit?: number },
): { a: string; b: string; score: number; titles: [string, string] }[]

/** Pages most similar to one page. */
export function similarPages(
  memoryDir: string,
  path: string,
  options?: { limit?: number; threshold?: number },
): { path: string; title: string; score: number }[]

/** Parse log.md into structured timeline events. */
export function buildTimeline(memoryDir: string): { events: object[]; stats: object }
