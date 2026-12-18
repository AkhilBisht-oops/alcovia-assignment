import { test } from 'node:test'
import assert from 'node:assert/strict'
import { call, events, refused, request, start, stop } from './client.js'

function move(id, session_id, new_datetime) {
  const role = id.startsWith('P') ? 'parent' : 'teen'
  return call('reschedule_session', id, role, { session_id, new_datetime })
}

async function schedule(id) {
  return (await call('list_sessions', id, 'teen', { student_id: id })).data.sessions
}

test('a parent move is visible to the teen, survives restart, and is undone by reset', async () => {
  const original = await schedule('ST014')
  const target = '2026-12-28T17:30:00+05:30'
  const result = await move('P014', 'S005', target)
  assert.equal(result.data.session.start, target)
  assert.equal(events().length, 1)
  assert.equal(events()[0].old_start, '2026-12-29T16:30:00+05:30')
  assert.equal(events()[0].at, '2026-12-21T10:00:00+05:30')
  const getStart = async () => (await schedule('ST014')).find(s => s.session_id === 'S005').start
  assert.equal(await getStart(), target)
  await stop()
  await start()
  assert.equal(await getStart(), target)
  await request('/reset', {})
  assert.deepEqual(await schedule('ST014'), original)
  assert.deepEqual(events(), [])
})

for (const [why, id, sid, time = '2026-12-27T15:00:00+05:30'] of [
  ['stale scheduled row', 'ST002', 'S006'],
  ['only 90 minutes of notice', 'ST007', 'S007'],
  ['cancelled session', 'ST004', 'S009'],
  ['completed session', 'ST003', 'S010'],
  ['past target', 'ST001', 'S001', '2026-12-20T18:00:00+05:30'],
  ['11 hours 59 minutes of notice', 'ST001', 'S001', '2026-12-21T21:59:00+05:30'],
  ['same instant in UTC', 'ST001', 'S001', '2026-12-22T12:30:00Z'],
  ['ambiguous local time', 'ST001', 'S001', '2026-12-27T14:00:00'],
  ['impossible date', 'ST001', 'S001', '2027-02-30T12:00:00Z'],
  ['invalid offset', 'ST001', 'S001', '2026-12-27T12:00:00+25:00'],
  ['winter break start', 'ST001', 'S001', '2026-12-30T00:00:00+05:30'],
  ['overlap into winter break', 'ST001', 'S001', '2026-12-29T23:30:00+05:30'],
  ['winter break end in IST', 'ST001', 'S001', '2027-01-03T18:00:00Z'],
  ['same student overlap', 'ST006', 'S003', '2026-12-24T17:15:00+05:30'],
  ['same mentor overlap', 'ST006', 'S003', '2026-12-25T18:15:00+05:30']
]) {
  test(why + ' cannot change the log or schedule', async () => {
    const original = await schedule(id)
    const result = await move(id, sid, time)
    refused(result, 'invalid_request')
    assert.doesNotMatch(result.error.message, /ST005|S032|S004|Kabir/)
    assert.deepEqual(await schedule(id), original)
    assert.deepEqual(events(), [])
  })
}

test('exactly 12 hours of notice is allowed', async () => {
  assert.equal((await move('P001', 'S001', '2026-12-21T16:30:00Z')).data.session.start,
    '2026-12-21T22:00:00+05:30')
})

test('a slot starting at the end of S004 does not overlap', async () => {
  assert.equal((await move('P004', 'S003', '2026-12-24T17:45:00+05:30')).ok, true)
})

test('known and unknown out-of-scope session IDs give the same refusal', async () => {
  const attempt = sid => move('P004', sid, '2026-12-26T14:00:00+05:30')
  const result = await attempt('S001')
  refused(result, 'forbidden')
  assert.deepEqual(result, await attempt('S999'))
  assert.deepEqual(events(), [])
})

test('a monthly limit belongs to the student across both parents and the teen', async () => {
  const attempt = (caller, day) => move(caller, 'S044', '2026-12-' + day + 'T12:00:00+05:30')
  assert.equal((await attempt('P006', 23)).ok, true)
  assert.equal((await attempt('ST008', 24)).ok, true)
  assert.equal((await attempt('P007', 25)).ok, true)
  refused(await attempt('P006', 26), 'invalid_request')
  assert.equal(events().length, 3)
  await request('/reset', {})
  assert.equal((await attempt('P006', 26)).ok, true)
})

test('concurrent moves for the same mentor and slot cannot both win', async () => {
  const time = '2026-12-27T12:00:00+05:30'
  const replies = await Promise.all([move('P001', 'S001', time), move('P004', 'S002', time)])
  assert.equal(replies.filter(r => r.ok).length, 1)
  assert.equal(events().length, 1)
})

test('task routing and multiline feedback produce separate records with unique IDs', async () => {
  const args = { student_id: 'ST009', reason: 'mentor_change', summary: 'Please follow up.' }
  const task = async () => (await call('escalate_to_coach', 'P009', 'parent', args)).data.task
  const first = await task()
  const second = await task()
  assert.equal(first.coach_id, 'C02')
  assert.notEqual(first.task_id, second.task_id)
  const text = 'First line\nSecond line'
  const feedback = await call('log_feedback', 'ST009', 'teen', { student_id: 'ST009', text })
  assert.deepEqual(Object.keys(feedback.data.feedback).sort(), ['feedback_id', 'student_id'])
  assert.equal(events().length, 3)
  assert.equal(events()[0].summary, args.summary)
  assert.equal(events()[2].text, text)
})

for (const [tool, args] of [
  ['log_feedback', { text: '   ' }],
  ['escalate_to_coach', { reason: 'help', summary: '' }],
  ['escalate_to_coach', { reason: 'help', summary: 'Details', coach_id: 'C03' }],
  ['reschedule_session', { session_id: 'S001', new_datetime: '2026-12-23T12:00:00Z' }]
]) {
  test('reject bad action arguments ' + JSON.stringify(args), async () => {
    refused(await call(tool, 'P001', 'parent', { student_id: 'ST001', ...args }), 'invalid_request')
    assert.deepEqual(events(), [])
  })
}
