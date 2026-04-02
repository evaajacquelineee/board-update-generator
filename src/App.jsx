import { useState, useEffect } from 'react'
import { BrowserRouter, Routes, Route, useNavigate, useParams, Link } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

// ── Shared helpers ──────────────────────────────────────────────────────────────

function Field({ label, sublabel, id, value, onChange, textarea, rows = 3, placeholder }) {
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {sublabel && <span className="sublabel">{sublabel}</span>}
      </label>
      {textarea ? (
        <textarea
          id={id}
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
      ) : (
        <input
          type="text"
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
      )}
    </div>
  )
}

function Output({ text, loading, error, shareId, type }) {
  const [copied, setCopied] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)

  const handleCopy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  const handleCopyLink = () => {
    const url = `${window.location.origin}/view/${shareId}`
    navigator.clipboard.writeText(url).then(() => {
      setLinkCopied(true)
      setTimeout(() => setLinkCopied(false), 2000)
    })
  }

  if (error) {
    return (
      <div className="output-box output-error">
        <span className="error-icon">⚠</span> {error}
      </div>
    )
  }

  if (!text && !loading) return null

  return (
    <div className="output-wrap">
      <div className="output-header">
        <span className="output-label">
          {loading ? (
            <span className="generating">
              <span className="dot-pulse" />
              Generating…
            </span>
          ) : (
            'Output'
          )}
        </span>
        {text && !loading && (
          <div className="output-actions">
            {shareId && (
              <>
                <Link
                  to={`/view/${shareId}`}
                  target="_blank"
                  className="btn-view"
                >
                  View Board Page →
                </Link>
                <button className="btn-copy" onClick={handleCopyLink}>
                  {linkCopied ? '✓ Link copied' : 'Copy link'}
                </button>
              </>
            )}
            <button className="btn-copy" onClick={handleCopy}>
              {copied ? '✓ Copied' : 'Copy text'}
            </button>
          </div>
        )}
      </div>
      <pre className="output-box">{text}</pre>
    </div>
  )
}

async function streamRequest(endpoint, body, onChunk, onError) {
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      onError(data.error || `Server error ${res.status}`)
      return null
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let fullText = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      const chunk = decoder.decode(value, { stream: true })
      fullText += chunk
      onChunk(chunk)
    }

    return fullText
  } catch (err) {
    onError(err.message || 'Network error — is the server running?')
    return null
  }
}

async function saveUpdate(content, type, meta) {
  try {
    const res = await fetch('/api/save-update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, type, meta }),
    })
    const { id } = await res.json()
    return id
  } catch {
    return null
  }
}

// ── Compose Update Tab ──────────────────────────────────────────────────────────

function ComposeUpdate() {
  const [form, setForm] = useState({
    companyName: '',
    period: '',
    warn1: '',
    warn2: '',
    win: '',
    keyMetrics: '',
    strategicQuestions: '',
    boardAsks: '',
  })
  const [output, setOutput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [shareId, setShareId] = useState(null)

  const set = (key) => (val) => setForm((f) => ({ ...f, [key]: val }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.companyName.trim() || !form.period.trim()) {
      setError('Company name and period are required.')
      return
    }
    setError('')
    setOutput('')
    setShareId(null)
    setLoading(true)

    const fullText = await streamRequest(
      '/api/compose-update',
      form,
      (chunk) => setOutput((prev) => prev + chunk),
      (err) => setError(err),
    )

    if (fullText) {
      const id = await saveUpdate(fullText, 'update', {
        companyName: form.companyName,
        period: form.period,
      })
      setShareId(id)
    }

    setLoading(false)
  }

  return (
    <div className="tab-content">
      <p className="tab-description">
        Draft a board update following Brad Feld's framework — bad news first, then wins,
        metrics, strategic questions, and asks.
      </p>

      <form onSubmit={handleSubmit}>
        <div className="form-row">
          <Field label="Company Name" id="companyName" value={form.companyName} onChange={set('companyName')} placeholder="Acme Corp" />
          <Field label="Period" id="period" value={form.period} onChange={set('period')} placeholder="Q1 2025 / March 2025" />
        </div>

        <div className="section-divider">
          <span className="section-tag warn-tag">Warn</span>
          <span className="section-hint">Bad news — be direct, no spin</span>
        </div>

        <Field label="Warn 1" id="warn1" value={form.warn1} onChange={set('warn1')} textarea rows={2}
          placeholder="e.g. Churn increased to 8% MoM — 3 enterprise customers churned due to product gaps in reporting." />
        <Field label="Warn 2" id="warn2" value={form.warn2} onChange={set('warn2')} textarea rows={2}
          placeholder="e.g. Engineering hire fell through — our VP Eng offer was declined. Back to square one." />

        <div className="section-divider">
          <span className="section-tag win-tag">Win</span>
          <span className="section-hint">Good news — celebrate genuinely</span>
        </div>

        <Field label="Win" id="win" value={form.win} onChange={set('win')} textarea rows={2}
          placeholder="e.g. Closed $1.2M in new ARR this quarter, our best quarter ever. 3 of 5 deals sourced from inbound." />

        <div className="section-divider">
          <span className="section-tag neutral-tag">Details</span>
        </div>

        <Field label="Key Metrics" id="keyMetrics" value={form.keyMetrics} onChange={set('keyMetrics')} textarea rows={3}
          placeholder="e.g. ARR: $4.2M (+12% QoQ) | MRR: $350K | CAC: $8,400 | LTV: $52K | NPS: 42 | Runway: 18mo" />
        <Field label="Strategic Questions" id="strategicQuestions" value={form.strategicQuestions} onChange={set('strategicQuestions')} textarea rows={3}
          placeholder="e.g. Should we pause SMB sales and go all-in on enterprise? Is now the right time to explore Series B?" />
        <Field label="Board Asks" id="boardAsks" value={form.boardAsks} onChange={set('boardAsks')} textarea rows={3}
          placeholder="e.g. Intros to 3 VP Eng candidates in your network. Feedback on the enterprise pricing model in the appendix." />

        <button type="submit" className="btn-primary" disabled={loading}>
          {loading ? 'Generating…' : 'Generate Board Update'}
        </button>
      </form>

      <Output text={output} loading={loading} error={error} shareId={shareId} type="update" />
    </div>
  )
}

// ── Meeting Agenda Tab ──────────────────────────────────────────────────────────

function MeetingAgenda() {
  const [form, setForm] = useState({
    date: '',
    length: '',
    attendees: '',
    strategicIssues: '',
  })
  const [output, setOutput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [shareId, setShareId] = useState(null)

  const set = (key) => (val) => setForm((f) => ({ ...f, [key]: val }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.date.trim() || !form.length.trim()) {
      setError('Date and meeting length are required.')
      return
    }
    setError('')
    setOutput('')
    setShareId(null)
    setLoading(true)

    const fullText = await streamRequest(
      '/api/meeting-agenda',
      form,
      (chunk) => setOutput((prev) => prev + chunk),
      (err) => setError(err),
    )

    if (fullText) {
      const id = await saveUpdate(fullText, 'agenda', {
        date: form.date,
        length: form.length,
      })
      setShareId(id)
    }

    setLoading(false)
  }

  return (
    <div className="tab-content">
      <p className="tab-description">
        Generate a structured board meeting agenda that prioritizes strategic discussion
        over operational review — following Brad Feld's framework.
      </p>

      <form onSubmit={handleSubmit}>
        <div className="form-row">
          <Field label="Meeting Date" id="date" value={form.date} onChange={set('date')} placeholder="April 15, 2025" />
          <Field label="Length" id="length" value={form.length} onChange={set('length')} placeholder="3 hours / 2.5 hours" />
        </div>

        <Field label="Attendees" id="attendees" value={form.attendees} onChange={set('attendees')} textarea rows={2}
          placeholder="e.g. CEO, CFO, CTO (management) + 4 board members + 1 observer" />
        <Field label="Strategic Issues" sublabel=" — the 1–2 topics that most need board input"
          id="strategicIssues" value={form.strategicIssues} onChange={set('strategicIssues')} textarea rows={4}
          placeholder="e.g. 1. Go-to-market pivot: enterprise vs. PLG? 2. Fundraising timing and Series B strategy." />

        <button type="submit" className="btn-primary" disabled={loading}>
          {loading ? 'Generating…' : 'Generate Meeting Agenda'}
        </button>
      </form>

      <Output text={output} loading={loading} error={error} shareId={shareId} type="agenda" />
    </div>
  )
}

// ── View Page ───────────────────────────────────────────────────────────────────

function ViewPage() {
  const { id } = useParams()
  const [data, setData] = useState(null)
  const [notFound, setNotFound] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)

  useEffect(() => {
    fetch(`/api/view/${id}`)
      .then((r) => {
        if (!r.ok) throw new Error('not found')
        return r.json()
      })
      .then(setData)
      .catch(() => setNotFound(true))
  }, [id])

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href).then(() => {
      setLinkCopied(true)
      setTimeout(() => setLinkCopied(false), 2000)
    })
  }

  if (notFound) {
    return (
      <div className="view-not-found">
        <h2>Update not found</h2>
        <p>This link may have expired or the server was restarted.</p>
        <Link to="/" className="view-back-link">← Back to generator</Link>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="view-loading">
        <span className="dot-pulse" style={{ display: 'inline-block' }} />
      </div>
    )
  }

  const isUpdate = data.type === 'update'
  const title = isUpdate
    ? `Board Update · ${data.meta?.period || ''}`
    : `Board Meeting Agenda · ${data.meta?.date || ''}`
  const company = data.meta?.companyName || data.meta?.date || ''
  const date = new Date(data.createdAt).toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric',
  })

  return (
    <div className="view-page">
      <div className="view-topbar">
        <Link to="/" className="view-back-link">← Generator</Link>
        <div className="view-topbar-actions">
          <button className="btn-copy" onClick={handleCopyLink}>
            {linkCopied ? '✓ Link copied' : 'Copy link'}
          </button>
          <button className="btn-copy" onClick={() => window.print()}>
            Print / PDF
          </button>
        </div>
      </div>

      <article className="view-article">
        <header className="view-header">
          {company && <p className="view-company">{company}</p>}
          <h1 className="view-title">{isUpdate ? 'Board Update' : 'Board Meeting Agenda'}</h1>
          {(data.meta?.period || data.meta?.date) && (
            <p className="view-period">{data.meta?.period || data.meta?.date}</p>
          )}
          <p className="view-generated">Generated {date}</p>
        </header>

        <div className={`view-content ${isUpdate ? 'view-content--update' : 'view-content--agenda'}`}>
          <ReactMarkdown remarkPlugins={[remarkGfm]}>
            {data.content}
          </ReactMarkdown>
        </div>

        <footer className="view-footer">
          <span>Generated with Board Update Generator · Brad Feld's <em>Startup Boards</em> framework</span>
        </footer>
      </article>
    </div>
  )
}

// ── Main App Shell ──────────────────────────────────────────────────────────────

const TABS = [
  { id: 'compose', label: 'Compose Update' },
  { id: 'agenda', label: 'Meeting Agenda' },
]

function MainApp() {
  const [activeTab, setActiveTab] = useState('compose')

  return (
    <div className="app">
      <header className="header">
        <div className="header-inner">
          <div className="header-title">
            <h1>Board Update Generator</h1>
            <span className="header-badge">Startup Boards framework</span>
          </div>
          <p className="header-sub">
            Powered by Brad Feld's principles for honest, effective board communication.
          </p>
        </div>
      </header>

      <main className="main">
        <div className="tabs">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              className={`tab-btn${activeTab === tab.id ? ' tab-btn--active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'compose' ? <ComposeUpdate /> : <MeetingAgenda />}
      </main>

      <footer className="footer">
        <span>Based on <em>Startup Boards</em> by Brad Feld &amp; Mahendra Ramsinghani</span>
      </footer>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<MainApp />} />
        <Route path="/view/:id" element={<ViewPage />} />
      </Routes>
    </BrowserRouter>
  )
}
