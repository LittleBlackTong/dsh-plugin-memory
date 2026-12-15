import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { collectInsights, parseFrontmatter } from '../lib/insights.js'

const CLI = fileURLToPath(new URL('../scripts/memory.mjs', import.meta.url))

const CRLF_PAGE = [
  '---',
  'title: 测试',
  'date: 2026-12-13',
  'type: user',
  'salience: 2',
  'last_access: 2026-12-13',
  '---',
  '',
  '正文',
].join('\r\n')

function makeStore() {
  const dir = mkdtempSync(join(tmpdir(), 'memory-crlf-'))
  mkdirSync(join(dir, 'user'), { recursive: true })
  writeFileSync(join(dir, 'SOUL.md'), 'SOUL\n')
  writeFileSync(join(dir, 'MEMORY.md'), 'MEM\n')
  writeFileSync(join(dir, 'index.md'), '- [a](user/a.md) — a\n')
  writeFileSync(join(dir, 'log.md'), '# Log\n')
  writeFileSync(join(dir, 'user', 'a.md'), CRLF_PAGE)
  return dir
}

function run(args, store) {
  return execFileSync(process.execPath, [CLI, ...args], {
    encoding: 'utf8',
    env: { ...process.env, MEMORY_DIR: store },
  })
}

test('#19 parseFrontmatter handles CRLF-saved pages like LF ones', () => {
  assert.deepEqual(parseFrontmatter(CRLF_PAGE), {
    title: '测试',
    date: '2026-12-13',
    type: 'user',
    salience: '2',
    last_access: '2026-12-13',
  })
})

test('#19 insights health: a CRLF page no longer reports missing frontmatter fields', () => {
  const dir = makeStore()
  try {
    const result = collectInsights(dir)
    const fm = result.health.checks.find((c) => c.id === 'frontmatter')
    assert.equal(fm.ok, true)
    assert.deepEqual(fm.data, { missingSalience: 0, missingType: 0 })
    const page = result.pages.find((p) => p.path === 'user/a.md')
    assert.equal(page.type, 'user')
    assert.equal(page.salience, 2)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('#19 CLI lint and status read a CRLF page correctly', () => {
  const dir = makeStore()
  try {
    const lint = run(['lint'], dir)
    assert.doesNotMatch(lint, /missing frontmatter/)
    assert.match(lint, /ok/)
    const status = run(['status'], dir)
    assert.match(status, /user/)
    assert.doesNotMatch(status, /unknown/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
