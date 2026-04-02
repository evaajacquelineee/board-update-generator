import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import Anthropic from '@anthropic-ai/sdk'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { randomBytes } from 'crypto'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = join(__dirname, 'data')
const DATA_FILE = join(DATA_DIR, 'updates.json')

// ── File-based persistence ─────────────────────────────────────────────────────

function loadStore() {
  if (!existsSync(DATA_FILE)) return {}
  try { return JSON.parse(readFileSync(DATA_FILE, 'utf8')) } catch { return {} }
}

function saveStore(store) {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true })
  writeFileSync(DATA_FILE, JSON.stringify(store, null, 2))
}

let store = loadStore()

// ── App ────────────────────────────────────────────────────────────────────────

const app = express()
app.use(cors())
app.use(express.json())

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
const MODEL = 'claude-sonnet-4-20250514'

// ── Save & Retrieve ────────────────────────────────────────────────────────────

app.post('/api/save-update', (req, res) => {
  const { content, type, meta } = req.body
  if (!content) return res.status(400).json({ error: 'content is required' })

  const id = randomBytes(5).toString('hex') // 10-char hex id
  store[id] = {
    content,
    type,   // 'update' | 'agenda'
    meta,   // { companyName, period } or { date, length }
    createdAt: new Date().toISOString(),
  }
  saveStore(store)
  res.json({ id })
})

app.get('/api/view/:id', (req, res) => {
  const entry = store[req.params.id]
  if (!entry) return res.status(404).json({ error: 'Not found' })
  res.json(entry)
})

// ── Compose Update ─────────────────────────────────────────────────────────────

app.post('/api/compose-update', async (req, res) => {
  const { companyName, period, warn1, warn2, win, keyMetrics, strategicQuestions, boardAsks } = req.body

  if (!companyName || !period) {
    return res.status(400).json({ error: 'Company name and period are required.' })
  }

  res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('X-Accel-Buffering', 'no')

  const systemPrompt = `You are an expert advisor helping startup CEOs write clear, honest board updates following Brad Feld's Startup Boards framework. Your updates are concise, direct, and never spin bad news. They give board members the information they need to be helpful — not to impress them.`

  const userPrompt = `Write a board update for ${companyName} covering ${period}.

Use the following inputs:

WARNS (Bad News):
1. ${warn1 || '(none provided)'}
2. ${warn2 || '(none provided)'}

WIN (Good News):
${win || '(none provided)'}

KEY METRICS:
${keyMetrics || '(none provided)'}

STRATEGIC QUESTIONS:
${strategicQuestions || '(none provided)'}

BOARD ASKS:
${boardAsks || '(none provided)'}

Format the board update with these sections in order:
1. **Opening** — One sentence summary of where the company stands
2. **Warns** — Lead with the bad news. Be direct, specific, and own it. No spin.
3. **Win** — Celebrate the good news genuinely and briefly.
4. **Key Metrics** — Present the numbers with brief context and trend direction.
5. **Strategic Questions** — Frame as open questions for board discussion.
6. **Board Asks** — Specific, actionable requests. What do you need from the board?

Keep the tone CEO-voice: clear, honest, confident. The whole update should be readable in under 3 minutes.`

  try {
    const stream = anthropic.messages.stream({
      model: MODEL,
      max_tokens: 2000,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    })

    stream.on('text', (text) => res.write(text))
    stream.on('error', (err) => { console.error('Stream error:', err); if (!res.writableEnded) res.end() })

    await stream.finalMessage()
    res.end()
  } catch (err) {
    console.error('API error:', err)
    if (!res.headersSent) res.status(500).json({ error: err.message || 'Failed to generate update.' })
    else if (!res.writableEnded) res.end()
  }
})

// ── Meeting Agenda ─────────────────────────────────────────────────────────────

app.post('/api/meeting-agenda', async (req, res) => {
  const { date, length, attendees, strategicIssues } = req.body

  if (!date || !length) {
    return res.status(400).json({ error: 'Date and length are required.' })
  }

  res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('X-Accel-Buffering', 'no')

  const systemPrompt = `You are an expert advisor helping startup CEOs run effective board meetings following Brad Feld's Startup Boards framework. Effective board meetings focus on the future and strategic issues — not operational reviews. They give board members a chance to be genuinely helpful.`

  const userPrompt = `Create a board meeting agenda for the following:

Date: ${date}
Meeting Length: ${length}
Attendees: ${attendees || '(not specified)'}
Strategic Issues to Discuss: ${strategicIssues || '(none specified)'}

Follow Brad Feld's framework:
- Prioritize strategic discussion over operational updates (management can read the board update in advance)
- Allocate the majority of time to 1–2 key strategic issues
- Keep administrative and financial review brief — assume pre-reading
- Include an executive session (board only, no management) near the end
- End with clear next steps and action owners

Format as a clean timed agenda. Each item should have a time block, topic name, and 1-line description of what will be covered or decided. Time blocks must add up exactly to the stated meeting length.`

  try {
    const stream = anthropic.messages.stream({
      model: MODEL,
      max_tokens: 1500,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    })

    stream.on('text', (text) => res.write(text))
    stream.on('error', (err) => { console.error('Stream error:', err); if (!res.writableEnded) res.end() })

    await stream.finalMessage()
    res.end()
  } catch (err) {
    console.error('API error:', err)
    if (!res.headersSent) res.status(500).json({ error: err.message || 'Failed to generate agenda.' })
    else if (!res.writableEnded) res.end()
  }
})

// ── Serve built frontend (production) ─────────────────────────────────────────

const distPath = join(__dirname, 'dist')
if (existsSync(distPath)) {
  app.use(express.static(distPath))
  // Return index.html for any non-API route (React Router support)
  app.get('*', (req, res) => {
    res.sendFile(join(distPath, 'index.html'))
  })
}

const PORT = process.env.PORT || 3001
app.listen(PORT, () => {
  console.log(`\n  Board Update Generator`)
  console.log(`  → http://localhost:${PORT}\n`)
})
