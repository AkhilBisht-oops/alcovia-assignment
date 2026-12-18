import { randomUUID } from 'node:crypto'
import { DateTime } from 'luxon'
import { ToolError, authorize, identify } from './access.js'
import { validRequest, validators } from './catalog.js'
import { coaches, meta, progress, roadmaps, students } from './data.js'
import { searchFaqs } from './faqs.js'
import { listSessions, reschedule } from './sessions.js'

const normalize = name => name.toLowerCase().trim().replace(/\s+/g, ' ')

function listStudents(caller, { name = '' }) {
  const query = normalize(name)
  return [...caller.ids].sort().map(id => students.get(id))
    .filter(row => normalize(row.name).includes(query))
    .map(({ student_id, name, grade, coach_id, status }) =>
      ({ student_id, name, grade, coach_id, status }))
}

function getRoadmap({ student_id }) {
  const plan = roadmaps.get(student_id)
  if (!plan) throw new ToolError('not_found', 'No roadmap is available for this student.')
  const goals = plan.goals.map(({ goal_id, title, milestones }) => ({
    goal_id, title,
    milestones: milestones.map(({ milestone_id, title, status, due_date }) =>
      ({ milestone_id, title, status, due_date }))
  }))
  return { student_id, updated_at: plan.updated_at, goals }
}

function getProgress({ student_id, from, to }) {
  for (const day of [from, to]) {
    if (day && !DateTime.fromISO(day, { zone: meta.timezone }).isValid) {
      throw new ToolError('invalid_request', 'Use a real YYYY-MM-DD date.')
    }
  }
  if (from && to && from > to) throw new ToolError('invalid_request', 'from must not follow to.')
  return progress.filter(row => row.student_id === student_id &&
    (!from || row.date >= from) && (!to || row.date <= to))
}

function escalate(store, actor, { student_id, reason, summary }) {
  const coach_id = students.get(student_id).coach_id
  if (!coaches.get(coach_id)?.student_ids.includes(student_id)) {
    throw new ToolError('needs_clarification', 'The assigned coach must be confirmed first.')
  }
  const task = { task_id: randomUUID(), student_id, coach_id, reason }
  store.record({ ...actor, ...task, summary })
  return task
}

function feedback(store, actor, { student_id, text }) {
  const receipt = { feedback_id: randomUUID(), student_id }
  store.record({ ...actor, ...receipt, text })
  return receipt
}

export function execute(store, name, body) {
  const validate = validators.get(name)
  if (!validate) throw new ToolError('not_found', 'Choose a tool from GET /tools.')
  if (!validRequest(body)) {
    throw new ToolError('invalid_request', 'Supply caller_id, role and an args object.')
  }
  const { caller_id, role, args } = body
  const caller = identify(caller_id, role)
  if (!validate(args)) {
    throw new ToolError('invalid_request', 'Check the required fields and formats in GET /tools.')
  }
  authorize(caller, args, store.sessions)
  const actor = { tool: name, caller_id, role, at: meta.now }

  switch (name) {
    case 'list_students': return { students: listStudents(caller, args) }
    case 'get_roadmap': return getRoadmap(args)
    case 'list_sessions': return { sessions: listSessions(store.sessions, args) }
    case 'get_progress': return { entries: getProgress(args) }
    case 'search_faqs': return { results: searchFaqs(role, args.query) }
    case 'reschedule_session': return { session: reschedule(store, actor, args) }
    case 'escalate_to_coach': return { task: escalate(store, actor, args) }
    case 'log_feedback': return { feedback: feedback(store, actor, args) }
    default: throw new ToolError('not_found', 'Unknown tool.')
  }
}
