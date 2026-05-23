import { useState, useEffect, useCallback } from 'react'
import './App.css'

const STORAGE_KEY = 'time-locked-letters'

function loadLetters() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function saveLetters(letters) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(letters))
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
}

function countdown(target) {
  const diff = new Date(target) - Date.now()
  if (diff <= 0) return null
  const d = Math.floor(diff / 86400000)
  const h = Math.floor((diff % 86400000) / 3600000)
  const m = Math.floor((diff % 3600000) / 60000)
  const s = Math.floor((diff % 60000) / 1000)
  if (d > 0) return `${d}d ${h}h ${m}m ${s}s`
  if (h > 0) return `${h}h ${m}m ${s}s`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
  })
}

function isUnlocked(iso) {
  return Date.now() >= new Date(iso).getTime()
}

function App() {
  const [letters, setLetters] = useState(loadLetters)
  const [content, setContent] = useState('')
  const [recipient, setRecipient] = useState('')
  const [unlockDate, setUnlockDate] = useState('')
  const [tick, setTick] = useState(0)

  useEffect(() => {
    saveLetters(letters)
  }, [letters])

  useEffect(() => {
    const id = setInterval(() => setTick(t => t + 1), 1000)
    return () => clearInterval(id)
  }, [])

  const addLetter = useCallback((e) => {
    e.preventDefault()
    const trimmedContent = content.trim()
    const trimmedRecipient = recipient.trim()
    if (!trimmedContent || !trimmedRecipient || !unlockDate) return

    const unlock = new Date(unlockDate)
    if (unlock <= new Date()) return

    const letter = {
      id: uid(),
      content: trimmedContent,
      recipient: trimmedRecipient,
      unlockDate: unlock.toISOString(),
      createdAt: new Date().toISOString(),
    }
    setLetters(prev => [letter, ...prev])
    setContent('')
    setRecipient('')
    setUnlockDate('')
  }, [content, recipient, unlockDate])

  const deleteLetter = useCallback((id) => {
    setLetters(prev => prev.filter(l => l.id !== id))
  }, [])

  return (
    <div className="app">
      <h1 className="title">Time-Locked Letters</h1>
      <p className="subtitle">words for a future moment</p>

      <form className="form" onSubmit={addLetter}>
        <input
          className="field"
          type="text"
          placeholder="Recipient name"
          value={recipient}
          onChange={e => setRecipient(e.target.value)}
        />
        <textarea
          className="field letter-input"
          placeholder="Write your letter…"
          value={content}
          onChange={e => setContent(e.target.value)}
        />
        <input
          className="field"
          type="datetime-local"
          value={unlockDate}
          onChange={e => setUnlockDate(e.target.value)}
        />
        <button
          className="btn"
          type="submit"
          disabled={!content.trim() || !recipient.trim() || !unlockDate}
        >
          seal letter
        </button>
      </form>

      <div className="feed">
        {letters.length === 0 ? (
          <p className="empty">no letters yet. write one for someone.</p>
        ) : (
          letters.map(letter => {
            const unlocked = isUnlocked(letter.unlockDate)
            const remaining = unlocked ? null : countdown(letter.unlockDate)
            return (
              <div
                key={letter.id}
                className={`card ${unlocked ? 'unlocked' : ''}`}
              >
                <div className="card-head">
                  <span className="card-to">to: {letter.recipient}</span>
                  <button
                    className="del"
                    onClick={() => deleteLetter(letter.id)}
                    title="Delete letter"
                  >
                    ✕
                  </button>
                </div>
                {unlocked ? (
                  <div className="card-body reveal">
                    <p className="card-content">{letter.content}</p>
                    <span className="card-date">unlocked {formatDate(letter.unlockDate)}</span>
                  </div>
                ) : (
                  <div className="card-body">
                    <div className="lock-icon">🔒</div>
                    {remaining && <div className="countdown">{remaining}</div>}
                    <span className="card-hint">unlocks {formatDate(letter.unlockDate)}</span>
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

export default App
