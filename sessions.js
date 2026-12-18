import { DateTime } from 'luxon'
import { ToolError } from './access.js'
import { meta, now, students } from './data.js'

const local = time => DateTime.fromISO(time, { zone: meta.timezone })
const end = session => local(session.start).plus({ minutes: session.duration_min })

// Only the family summary may leave this module, including on a successful write.
function publicSession(row) {
  const { session_id, student_id, type, mentor_name, start, duration_min, status } = row
  return {
    session_id, student_id, type, mentor_name, start, duration_min, status,
    summary: row.summary_for_family?.trim() || null
  }
}

export function listSessions(sessions, { student_id, status }) {
  return [...sessions.values()].filter(row => {
    if (row.student_id !== student_id) return false
    if (status === 'upcoming') return row.status === 'scheduled' && local(row.start) > now
    if (status === 'past') return row.status !== 'cancelled' && local(row.start) < now
    return true
  }).sort((a, b) => Date.parse(a.start) - Date.parse(b.start)).map(publicSession)
}

function invalid(message) {
  throw new ToolError('invalid_request', message)
}

// F016 covers the full local dates, including sessions that cross midnight.
function inBreak(time) {
  return (time.month === 12 && time.day >= 30) || (time.month === 1 && time.day <= 3)
}

export function reschedule(store, actor, { session_id, new_datetime }) {
  const session = store.sessions.get(session_id)
  const { student_id, mentor_id } = session
  if (students.get(student_id).status !== 'active') {
    throw new ToolError('forbidden', 'Scheduling is unavailable while the program is paused.')
  }
  const old = local(session.start)
  if (session.status !== 'scheduled' || old <= now) invalid('Choose a future scheduled session.')

  const target = local(new_datetime)
  if (!target.isValid || /T24:/.test(new_datetime)) {
    invalid('Use a valid calendar date, time and offset.')
  }
  if (target <= now) invalid('Choose a time in the future.')
  if (target.toMillis() === old.toMillis()) invalid('Choose a different time.')

  // F017 supersedes F002. A change must leave enough notice on both sides.
  const earliest = now.plus({ hours: 12 })
  if (old < earliest || target < earliest) invalid('At least 12 hours of notice is required.')
  const moves = store.history.filter(event =>
    event.tool === 'reschedule_session' && event.student_id === student_id &&
    local(event.at).hasSame(now, 'month'))
  if (moves.length >= 3) invalid('This student has reached the monthly reschedule limit.')

  const finish = target.plus({ minutes: session.duration_min })
  if (inBreak(target) || inBreak(finish.minus(1))) invalid('Choose a time outside winter break.')
  for (const other of store.sessions.values()) {
    if (other.session_id === session_id || other.status !== 'scheduled') continue
    if (other.student_id !== student_id && other.mentor_id !== mentor_id) continue
    if (target < end(other) && local(other.start) < finish) {
      invalid('That time is unavailable. Choose another slot.')
    }
  }

  store.record({
    ...actor, student_id, session_id, old_start: session.start,
    new_datetime: target.toISO({ suppressMilliseconds: true })
  })
  return publicSession(store.sessions.get(session_id))
}
