import { coaches, parents, students } from './data.js'

export class ToolError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

function deny() {
  throw new ToolError('forbidden', 'This caller cannot access the requested record.')
}

export function identify(caller_id, role) {
  let ids
  if (role === 'teen' && students.has(caller_id)) {
    ids = [caller_id]
  } else if (role === 'parent' && parents.has(caller_id)) {
    ids = parents.get(caller_id).student_ids.filter(id =>
      students.get(id)?.parent_ids.includes(caller_id))
  } else if (role === 'coach' && coaches.has(caller_id)) {
    ids = coaches.get(caller_id).student_ids.filter(id =>
      students.get(id)?.coach_id === caller_id)
  } else {
    deny()
  }
  return { caller_id, role, ids: new Set(ids) }
}

// Resolve the target here so a session ID cannot bypass the student check.
export function authorize(caller, args, sessions) {
  if (args.student_id !== undefined && !caller.ids.has(args.student_id)) deny()
  if (args.session_id !== undefined) {
    const session = sessions.get(args.session_id)
    if (!session || !caller.ids.has(session.student_id)) deny()
  }
}
