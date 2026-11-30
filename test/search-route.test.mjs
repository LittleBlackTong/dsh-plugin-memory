import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import plugin, { SEARCH_ROUTE_PATH } from '../lib/index.js'

function makeFakeCtx() {
  const injects = []
  const ctx = {
    systemPrompt: { context: () => () => {} },
    skills: { register: () => () => {} },
    logger: { info() {}, warn() {} },
    on: () => () => {},
    inject(deps, callback) {
      injects.push({ deps, callback })
    },
    effect(fn) {
      const cleanup = fn()
      return () => cleanup?.()
    },
  }
  return { ctx, injects }
}

function makeWebCtx() {
  const routes = new Map()
  const webCtx = {
    webServer: {
      register(route) {
        routes.set(route.path, route)
        return () => routes.delete(route.path)
      },
    },
    effect: () => () => {},
  }
  return { webCtx, routes }
}

function routeCall(route, { method = 'GET', url = SEARCH_ROUTE_PATH } = {}) {
  return new Promise((resolve, reject) => {
    const req = { method, url }
    const res = {
      status: 0,
      body: '',
      writeHead(status) { this.status = status },
      end(body) {
        this.body = body
        resolve({ status: this.status, body: this.body })
      },
    }
    try {
      route.handler(req, res)
    } catch (error) {
      reject(error)
    }
  })
}

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-search-route-'))
  mkdirSync(join(dir, 'projects'), { recursive: true })
  writeFileSync(join(dir, 'projects', 'a.md'), [
    '---',
    'title: 时间轴视图',
    'tags: [timeline]',
    '---',
    '',
    '时间轴按天密度概览，支持搜索与类型过滤。',
  ].join('\n'))
  writeFileSync(join(dir, 'projects', 'b.md'), [
    '---',
    'title: 数据导出',
    'tags: [export]',
    '---',
    '',
    '每周一导出上一周的 5 个 xlsx。',
  ].join('\n'))
  return dir
}

test('GET /api/memory/search returns ranked hits', async () => {
  const dir = fixture()
  const { ctx, injects } = makeFakeCtx()
  const dispose = plugin(ctx, { memoryDir: dir, configFile: join(dir, 'memory-config.json') })
  const { webCtx, routes } = makeWebCtx()
  injects.find((entry) => entry.deps[0] === 'webServer').callback(webCtx)
  const route = routes.get(SEARCH_ROUTE_PATH)
  assert.ok(route !== undefined)
  const result = await routeCall(route, { url: `${SEARCH_ROUTE_PATH}?q=${encodeURIComponent('时间轴')}&k=3` })
  assert.equal(result.status, 200)
  const body = JSON.parse(result.body)
  assert.equal(body.query, '时间轴')
  assert.ok(Array.isArray(body.hits) && body.hits.length > 0)
  assert.equal(body.hits[0].path, 'projects/a.md')
  assert.ok(typeof body.hits[0].snippet === 'string')
  dispose()
})

test('GET /api/memory/search handles empty queries and rejects POST', async () => {
  const dir = fixture()
  const { ctx, injects } = makeFakeCtx()
  const dispose = plugin(ctx, { memoryDir: dir, configFile: join(dir, 'memory-config.json') })
  const { webCtx, routes } = makeWebCtx()
  injects.find((entry) => entry.deps[0] === 'webServer').callback(webCtx)
  const route = routes.get(SEARCH_ROUTE_PATH)

  const empty = await routeCall(route, { url: SEARCH_ROUTE_PATH })
  assert.equal(empty.status, 200)
  assert.deepEqual(JSON.parse(empty.body).hits, [])

  const rejected = await routeCall(route, { method: 'POST' })
  assert.equal(rejected.status, 405)
  dispose()
})
