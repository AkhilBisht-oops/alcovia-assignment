import express from 'express'
import { ToolError } from './access.js'
import { catalog } from './catalog.js'
import { createStore } from './data.js'
import { execute } from './tools.js'

export function createApp(logFile) {
  const app = express()
  const store = createStore(logFile)
  app.disable('x-powered-by')
  app.use(express.json())

  app.get('/tools', (req, res) => res.json(catalog))
  app.post('/tools/:name', (req, res) => {
    const data = execute(store, req.params.name, req.body)
    res.json({ ok: true, data })
  })
  app.post('/reset', (req, res) => {
    store.reset()
    res.json({ ok: true, data: {} })
  })
  app.use((req, res) => {
    throw new ToolError('not_found', 'Unknown endpoint.')
  })

  // Use the assignment envelope even for malformed JSON. Never echo a raw error.
  app.use((err, req, res, next) => {
    if (err instanceof ToolError) {
      return res.json({ ok: false, error: { code: err.code, message: err.message } })
    }
    if (err.status >= 400 && err.status < 500) {
      return res.json({ ok: false, error: { code: 'invalid_request', message: 'Check the JSON request.' } })
    }
    console.error('Request failed', err.code || err.name)
    res.status(500).json({ ok: false, error: {
      code: 'invalid_request', message: 'Could not complete the request. Check the service before retrying.'
    } })
  })
  return app
}
