import { load, now } from './data.js'

const faqs = load('faqs')
const normalize = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const filler = new Set(('a an the is are be do does can i you my our we how what when where who to ' +
  'for with if of in on it your get about tell me please would like have student students').split(' '))
const aliases = {
  rescheduling: 'reschedule', rescheduled: 'reschedule', reschedules: 'reschedule',
  move: 'reschedule', postpone: 'reschedule',
  refunds: 'refund', moneyback: 'refund', duration: 'long', length: 'long',
  sessions: 'session', workshops: 'workshop', mentors: 'mentor', missed: 'miss', misses: 'miss',
  paused: 'pause', pausing: 'pause', program: 'programme', switch: 'change',
  reports: 'report', parents: 'parent', renewal: 'retention', payments: 'payment',
  discounts: 'discount', privacy: 'protected', protection: 'protected',
  escalations: 'escalation', college: 'university', certificates: 'certificate',
  siblings: 'sibling', tracking: 'tracked', instalments: 'payment',
  installments: 'payment', upi: 'payment', cards: 'payment'
}

function keywords(text) {
  const words = normalize(text).split(' ').filter(w => w && !filler.has(w))
  return new Set(words.map(w => Object.hasOwn(aliases, w) ? aliases[w] : w))
}

export function searchFaqs(role, query) {
  const latest = new Map()
  for (const row of faqs) {
    if (row.audience !== 'all' && !(row.audience === 'internal' && role === 'coach')) continue
    if (row.updated_at > now.toISODate()) continue
    const key = normalize(row.question)
    if (!latest.has(key) || row.updated_at > latest.get(key).updated_at) latest.set(key, row)
  }

  const normalizedQuery = normalize(query)
  const terms = keywords(normalizedQuery)
  if (normalizedQuery.includes('second child')) terms.add('sibling')
  if (terms.has('programme') && terms.has('long')) {
    terms.delete('long')
    terms.add('alcovia')
  }
  if (terms.has('session') && terms.has('change') && !terms.has('mentor')) {
    terms.delete('change')
    terms.add('reschedule')
  }

  // A shared generic noun alone cannot answer a more specific question.
  const broad = new Set(['session', 'mentor', 'coach', 'programme', 'discount', 'progress',
    'parent', 'policy', 'hours', 'offer', 'help', 'change', 'data', 'alcovia', 'long', 'break'])
  const matches = []
  for (const [key, row] of latest) {
    const words = keywords(key)
    const hits = [...terms].filter(w => words.has(w))
    const duration = words.has('long') && terms.has('long') &&
      (terms.has('session') || terms.has('mentor'))
    const exact = normalizedQuery === key
    const complete = hits.length > 0 && hits.length === terms.size
    if (!exact && !complete && !duration && !hits.some(w => !broad.has(w))) continue
    const score = exact ? Infinity : hits.length / (terms.size + words.size - hits.length)
    const { faq_id, question, answer, updated_at } = row
    matches.push({ score, entry: { faq_id, question, answer, updated_at } })
  }
  matches.sort((a, b) => b.score - a.score)
  return matches.filter(m => m.score === matches[0].score).map(m => m.entry)
}
