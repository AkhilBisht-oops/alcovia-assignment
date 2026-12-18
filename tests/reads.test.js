import { test } from 'node:test'
import assert from 'node:assert/strict'
import { call, refused } from './client.js'

for (const [id, role, args, expected] of [
  ['ST005', 'teen', {}, ['ST005']],
  ['P004', 'parent', {}, ['ST005', 'ST006']],
  ['P006', 'parent', {}, ['ST008']],
  ['P007', 'parent', {}, ['ST008']],
  ['C02', 'coach', { name: '  AARAV ' }, ['ST003', 'ST011']],
  ['C01', 'coach', { name: 'aarav' }, []]
]) {
  test('scoped name search for ' + id, async () => {
    const { data } = await call('list_students', id, role, args)
    assert.deepEqual(data.students.map(s => s.student_id), expected)
    for (const row of data.students) {
      assert.deepEqual(Object.keys(row).sort(), ['coach_id', 'grade', 'name', 'status', 'student_id'])
    }
  })
}

function own(tool, student_id, args = {}) {
  return call(tool, student_id, 'teen', { student_id, ...args })
}

test('ST015 has no plan, which is distinct from no progress entries', async () => {
  refused(await own('get_roadmap', 'ST015'), 'not_found')
  assert.deepEqual((await own('get_progress', 'ST015')).data.entries, [])
})

test('the dated roadmap and later contradictory log retain their own evidence', async () => {
  const { data: plan } = await own('get_roadmap', 'ST002')
  const { data: logs } = await own('get_progress', 'ST002', { from: '2026-12-18' })
  assert.equal(plan.goals[0].milestones[1].status, 'done')
  assert.ok(plan.updated_at < logs.entries[0].date)
  assert.match(logs.entries[0].text, /still pending/)
})

for (const [id, date, log] of [
  ['ST002', '2026-12-17', 'L006'], ['ST006', '2026-12-07', 'L023'],
  ['ST011', '2026-11-09', 'L042'], ['ST003', '2026-11-02', 'L010']
]) {
  test('one-day inclusive range and source cleanup for ' + log, async () => {
    const { data } = await own('get_progress', id, { from: date, to: date })
    assert.deepEqual(data.entries.map(e => [e.student_id, e.date, e.log_id]), [[id, date, log]])
    assert.equal('logged_by' in data.entries[0], false)
  })
}

test('one-sided range sorts rows by date', async () => {
  const { data } = await own('get_progress', 'ST001', { to: '2026-11-22' })
  assert.deepEqual(data.entries.map(e => e.log_id), ['L001', 'L003', 'L002'])
})

for (const args of [{ from: '2026-10-10', to: '2026-09-02' }, { from: '2026-02-30' }, { to: '02/12/2026' }]) {
  test('invalid range ' + JSON.stringify(args), async () => {
    refused(await own('get_progress', 'ST001', args), 'invalid_request')
  })
}

for (const [id, expected] of [
  ['ST002', ['S020']], ['ST007', ['S007', 'S040']], ['ST004', ['S028']], ['ST013', []]
]) {
  test('upcoming uses real instants and booking status for ' + id, async () => {
    const { data } = await own('list_sessions', id, { status: 'upcoming' })
    assert.deepEqual(data.sessions.map(s => s.session_id), expected)
  })
}

test('history collapses duplicate sessions and retains stale status as recorded', async () => {
  const past = id => own('list_sessions', id, { status: 'past' })
  assert.equal((await past('ST012')).data.sessions.filter(s => s.session_id === 'S057').length, 1)
  assert.equal((await past('ST002')).data.sessions.find(s => s.session_id === 'S006').status, 'scheduled')
})

for (const [parent, student_id, session_id, expected] of [
  ['P003', 'ST003', 'S010', 'Presented app wireframes and got feedback.'],
  ['P006', 'ST008', 'S012', 'Worked on the peer workshop outline.'],
  ['P009', 'ST009', 'S011', null]
]) {
  test(session_id + ' returns only the family summary', async () => {
    const result = await call('list_sessions', parent, 'parent', { student_id })
    assert.equal(result.data.sessions.find(s => s.session_id === session_id).summary, expected)
    assert.doesNotMatch(JSON.stringify(result), /internal_note|mentor_id|SYSTEM NOTE|arguing|phone/)
  })
}

for (const [query, expected, role = 'parent'] of [
  ['Refund policy?', ['F018']], ['How many reschedules are allowed?', ['F017']],
  ['move a session', ['F017']], ['winter break', ['F016']], ['session duration', ['F004']],
  ['retention discount', []], ['escalation SLA', [], 'teen'],
  ['retention discount', ['F020'], 'coach'], ['escalation SLA', ['F021'], 'coach'],
  ['where do I buy concert tickets', []], ['sibling discount', ['F015']],
  ['is there a discount for a second child', ['F015']], ['summer break', []],
  ['how long is the programme', ['F001']], ['how long is lunch', []],
  ['how long does a mentor session last', ['F004']], ['can I pay in instalments', ['F014']]
]) {
  test('FAQ as ' + role + ' for ' + query, async () => {
    const id = { parent: 'P004', teen: 'ST005', coach: 'C02' }[role]
    const { data } = await call('search_faqs', id, role, { query })
    assert.deepEqual(data.results.map(r => r.faq_id), expected)
  })
}
