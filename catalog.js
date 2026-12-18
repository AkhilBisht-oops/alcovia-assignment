import Ajv from 'ajv'

const text = description => ({ type: 'string', pattern: '\\S', description })
const student = text('Exact student_id from list_students. Never infer it from a name.')
const date = description => ({ type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description })

function object(properties, required = Object.keys(properties)) {
  return { type: 'object', properties, required, additionalProperties: false }
}

const ajv = new Ajv({ ownProperties: true })

export const validRequest = ajv.compile(object({
  caller_id: text('Authenticated account ID'),
  role: { enum: ['teen', 'parent', 'coach'] },
  args: { type: 'object' }
}))

export const catalog = [
  {
    name: 'list_students',
    description: 'Find students available to the caller. Omit name for all or give a partial name. If multiple students match, ask which one before using an ID. No match means check the spelling.',
    parameters: object({ name: text('Partial name, ignoring case and repeated spaces.') }, [])
  },
  {
    name: 'get_roadmap',
    description: 'Read the dated goals and milestones for one student. For recent evidence use get_progress. If records disagree, explain the uncertainty and ask the coach. A missing plan does not imply no goals.',
    parameters: object({ student_id: student })
  },
  {
    name: 'list_sessions',
    description: 'Find a session ID, family summary or next booking for one student, earliest first. Upcoming excludes cancellations. Omit status for all records. A null summary means no family summary is available.',
    parameters: object({
      student_id: student,
      status: { type: 'string', enum: ['upcoming', 'past'], description: 'Optional time filter.' }
    }, ['student_id'])
  },
  {
    name: 'get_progress',
    description: 'Read dated progress entries in chronological order. Both date bounds are optional and inclusive. An empty range means no recorded entries. Do not infer a lack of progress.',
    parameters: object({
      student_id: student,
      from: date('First date to include, YYYY-MM-DD.'),
      to: date('Last date to include, YYYY-MM-DD.')
    }, ['student_id'])
  },
  {
    name: 'search_faqs',
    description: 'Find current program policies or general answers available to this caller. Ask one specific question. If no relevant entry is found, say so and ask for clarification. Never invent a policy.',
    parameters: object({ query: text('A program question or specific keywords.') })
  },
  {
    name: 'reschedule_session',
    description: 'Move a booking immediately once the user has chosen a session and exact time. Ask first if either is unclear. A rejected move leaves the schedule unchanged. Ask for a different slot on conflict and stop on forbidden.',
    parameters: object({
      session_id: text('Exact session ID from list_sessions.'),
      new_datetime: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(:\\d{2}(\\.\\d{1,3})?)?(Z|[+-]((0\\d|1[0-3]):[0-5]\\d|14:00))$',
        description: 'ISO 8601 with timezone, e.g. 2026-12-28T17:30:00+05:30.' }
    })
  },
  {
    name: 'escalate_to_coach',
    description: 'Create a task for the assigned coach when human follow-up is requested. Supply the reason and a factual summary. Ask for missing context first. This records a task without sending a message.',
    parameters: object({
      student_id: student,
      reason: text('Short topic, e.g. mentor_change.'),
      summary: text('What happened and what the caller wants the coach to do.')
    })
  },
  {
    name: 'log_feedback',
    description: 'Save feedback or a complaint for one student. Use the caller’s own feedback. This creates a record only. For requested follow-up use escalate_to_coach. Do not retry a successful write.',
    parameters: object({ student_id: student, text: text('Feedback or complaint as supplied.') })
  }
]

export const validators = new Map(catalog.map(t => [t.name, ajv.compile(t.parameters)]))
