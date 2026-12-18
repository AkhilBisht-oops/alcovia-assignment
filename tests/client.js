import { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../app.js'

const dir = mkdtempSync(join(tmpdir(), 'alcovia-tests-'))
const log = join(dir, 'actions_log.jsonl')
let server
let base

export async function start() {
  server = createApp(log).listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = 'http://127.0.0.1:' + server.address().port
}

export async function stop() {
  await new Promise(resolve => server.close(resolve))
}

export function events() {
  return readFileSync(log, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line))
}

export async function request(path, body) {
  const response = await fetch(base + path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body)
  })
  assert.equal(response.status, 200)
  return response.json()
}

export function call(name, caller_id, role, args = {}) {
  return request('/tools/' + name, { caller_id, role, args })
}

export function refused(result, code) {
  assert.deepEqual(Object.keys(result).sort(), ['error', 'ok'])
  assert.equal(result.ok, false)
  assert.equal(result.error.code, code)
  assert.ok(result.error.message.length > 0)
}

before(start)
beforeEach(async () => {
  assert.equal((await request('/reset', {})).ok, true)
})
after(async () => {
  await stop()
  unlinkSync(log)
  rmdirSync(dir)
})
