import { test } from 'node:test'
import assert from 'node:assert/strict'
import Ajv from 'ajv'
import { load } from '../data.js'
import { call, events, refused, request } from './client.js'

const samples = load('sample_calls')
test('catalog describes exactly the eight tools and accepts every sample', async () => {
  const catalog = await request('/tools')
  assert.deepEqual(catalog.map(t => t.name).sort(), samples.map(s => s.tool).sort())
  for (const { name, parameters, description } of catalog) {
    assert.ok(description.length > 30)
    const validate = new Ajv().compile(parameters)
    const args = samples.find(s => s.tool === name).request.args
    assert.ok(validate(args))
    assert.equal(validate({ ...args, role: 'coach' }), false)
  }
})

for (const sample of samples) {
  test('company sample for ' + sample.tool, async () => {
    const result = await request('/tools/' + sample.tool, sample.request)
    const expected = structuredClone(sample.response)
    for (const [key, id] of [['task', 'task_id'], ['feedback', 'feedback_id']]) {
      if (!expected.data[key]) continue
      const value = result.data[key][id]
      assert.ok(typeof value === 'string' && value.length)
      expected.data[key][id] = value
    }
    assert.deepEqual(result, expected)
  })
}

for (const [label, body] of [
  ['malformed JSON', '{'], ['invalid role', { caller_id: 'P001', role: 'admin', args: {} }],
  ['missing caller', { role: 'teen', args: {} }],
  ['null args', { caller_id: 'ST001', role: 'teen', args: null }],
  ['extra top-level field', { caller_id: 'P001', role: 'parent', args: {}, debug: true }],
  ['identity override', { caller_id: 'P001', role: 'parent', args: { caller_id: 'P004' } }]
]) {
  test('invalid request for ' + label, async () => {
    refused(await request('/tools/list_students', body), 'invalid_request')
  })
}

test('only registered tools may run', async () => {
  refused(await call('constructor', 'P001', 'parent'), 'not_found')
})

for (const [id, role] of [['P007', 'coach'], ['C01', 'parent'], ['ST999', 'teen']]) {
  test('no FAQ lookup with invalid identity ' + id, async () => {
    refused(await call('search_faqs', id, role, { query: 'refund' }), 'forbidden')
  })
}

for (const [id, role] of [['P007', 'parent'], ['ST001', 'teen'], ['C02', 'coach']]) {
  for (const [tool, args] of [
    ['get_roadmap', { student_id: 'ST012' }],
    ['list_sessions', { student_id: 'ST012', status: 'upcoming' }],
    ['get_progress', { student_id: 'ST012' }],
    ['reschedule_session', { session_id: 'S060', new_datetime: '2026-12-27T14:00:00+05:30' }],
    ['escalate_to_coach', { student_id: 'ST012', reason: 'change', summary: 'Please call' }],
    ['log_feedback', { student_id: 'ST012', text: 'An unrelated complaint' }]
  ]) {
    test(id + ' cannot use ' + tool + ' for ST012', async () => {
      const result = await call(tool, id, role, args)
      refused(result, 'forbidden')
      assert.doesNotMatch(JSON.stringify(result), /Zoya|ST012|S060/)
      assert.deepEqual(events(), [])
    })
  }
}
