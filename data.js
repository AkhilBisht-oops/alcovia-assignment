import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { DateTime } from 'luxon'

export function load(name) {
  return JSON.parse(readFileSync(new URL('./data/' + name + '.json', import.meta.url), 'utf8'))
}

// Collapse identical copies. A conflicting duplicate must never decide access by file order.
function index(name, field) {
  const records = new Map()
  for (const row of load(name)) {
    const id = row[field]
    if (records.has(id) && !isDeepStrictEqual(records.get(id), row)) {
      throw new Error('Conflicting ' + field + ' in ' + name)
    }
    records.set(id, row)
  }
  return records
}

export const meta = load('meta')
export const now = DateTime.fromISO(meta.now, { zone: meta.timezone })
export const students = index('students', 'student_id')
export const parents = index('parents', 'parent_id')
export const coaches = index('coaches', 'coach_id')
export const roadmaps = index('roadmaps', 'student_id')
const original = index('sessions', 'session_id')

export const progress = load('progress_logs').map(row => {
  const format = row.date.includes('/') ? 'dd/MM/yyyy' : 'yyyy-MM-dd'
  const date = DateTime.fromFormat(row.date, format, { zone: meta.timezone })
  if (!date.isValid) throw new Error('Invalid source date on ' + row.log_id)
  return {
    log_id: row.log_id, student_id: row.student_id.toUpperCase(),
    date: date.toISODate(), text: row.text
  }
}).sort((a, b) => a.date.localeCompare(b.date) || a.log_id.localeCompare(b.log_id))

export function createStore(logFile = new URL('./actions_log.jsonl', import.meta.url)) {
  const sessions = new Map(original)
  const history = []

  function apply(event) {
    if (event.tool === 'reschedule_session') {
      const session = sessions.get(event.session_id)
      if (!session || event.student_id !== session.student_id || event.old_start !== session.start) {
        throw new Error('Action log does not match the schedule')
      }
      sessions.set(event.session_id, { ...session, start: event.new_datetime })
    }
    history.push(event)
  }

  if (existsSync(logFile)) {
    for (const line of readFileSync(logFile, 'utf8').split('\n')) {
      if (line.trim()) apply(JSON.parse(line))
    }
  }

  return {
    sessions, history,
    record(event) {
      // All checks, this append and the state change run in one synchronous request.
      appendFileSync(logFile, JSON.stringify(event) + '\n', { mode: 0o600 })
      apply(event)
    },
    reset() {
      writeFileSync(logFile, '', { mode: 0o600 })
      sessions.clear()
      for (const [id, session] of original) sessions.set(id, session)
      history.length = 0
    }
  }
}
