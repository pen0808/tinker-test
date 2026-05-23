# Time-Locked Letters — Line-by-Line (ELI7)

## `main.jsx`

```jsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
```

- `StrictMode` is a React wrapper that doesn't show anything on screen. It just checks that your code follows React's rules and double-runs effects in development to help you catch bugs.
- `createRoot` finds the `<div id="root">` in `index.html` and tells React "render here".
- `StrictMode` wraps `<App />` so React can run its checks on the whole app.
- In development, `StrictMode` causes `useEffect` to run **twice** (mount → unmount → mount again). This is normal and doesn't happen in production. It's like a teacher checking your homework twice.

---

## `App.jsx` — Imports & Constants

```jsx
import { useState, useEffect, useCallback } from 'react'
import './App.css'

const STORAGE_KEY = 'time-locked-letters'
```

- **`useState`** — A React hook that creates a variable React watches. When you change it, React re-renders the parts of the screen that use it.
- **`useEffect`** — A React hook that runs code **after** the component shows up on screen. Beginners often think it runs immediately — nope. It waits until the browser has painted everything, then fires.
- **`useCallback`** — A React hook that "remembers" a function so it doesn't get re-created on every render. It only changes if its dependencies (the array at the end) change. Think of it as a stable box for your function.
- **`STORAGE_KEY`** — Just a string we'll use as the key when saving/loading from `localStorage`. Using a constant avoids typos.

---

## `loadLetters()` — Reading from localStorage

```jsx
function loadLetters() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}
```

- **`localStorage.getItem(STORAGE_KEY)`** — Goes to the browser's storage closet, finds the shelf labeled `'time-locked-letters'`, and pulls down whatever is there. It's always a **string** (or `null` if nothing saved yet).
- **`JSON.parse(raw)`** — `localStorage` can only store text, not arrays or objects. So when we saved our letters, we turned them into a text string with `JSON.stringify`. Now we're turning that text back into a real JavaScript array with `JSON.parse`.
- **`raw ? JSON.parse(raw) : []`** — If `raw` is `null` (nothing stored yet), return an empty array `[]` instead of crashing.
- **`try / catch`** — If the stored data is corrupted (e.g. someone edited localStorage in DevTools and broke the JSON), `JSON.parse` throws an error. The `catch` silently returns `[]` instead of crashing the whole app. This is a **safety net**.

### 🚩 Beginner trap: localStorage is synchronous
Everything in `localStorage` happens right now, instantly — no waiting. That's different from fetching data from a server. No `await`, no promises.

### 🚩 Beginner trap: JSON.parse can fail
If you type `localStorage.setItem('test', 'not-json')` in DevTools, then `JSON.parse('not-json')` crashes. The `try/catch` handles this.

---

## `saveLetters()` — Writing to localStorage

```jsx
function saveLetters(letters) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(letters))
}
```

- **`JSON.stringify(letters)`** — Turns the JavaScript array (with all its objects, strings, dates) into a single text string like `'[{"id":"abc","content":"hi",...}]'`.
- **`localStorage.setItem(STORAGE_KEY, ...)`** — Puts that text string on the shelf labeled `'time-locked-letters'` in the browser's storage closet. It overwrites whatever was there before.
- **No `try/catch`** here — if this fails (e.g. storage is full), the app could have issues. But for a simple app like this, it's fine.

### 🚩 Beginner trap: localStorage only stores strings
You cannot save `{name: "Alex"}` directly. You have to `JSON.stringify` it first. When reading, you `JSON.parse` it back.

### 🚩 Beginner trap: synchronous = can hurt performance
Every `setItem` call is instant, but if you called it 1000 times in a loop, the browser would freeze. Here we only save once per change, so it's fine.

---

## `uid()` — Unique ID generator

```jsx
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
}
```

- **`Date.now()`** — Current time in milliseconds since 1970 (e.g., `1712345678000`).
- **`.toString(36)`** — Converts that number into base-36 (digits 0-9 plus letters a-z). Makes it shorter.
- **`Math.random()`** — A random decimal between 0 and 1.
- **`.toString(36).slice(2, 6)`** — Convert the random decimal to base-36 too, then chop off the `0.` at the start, keeping 4 random characters.
- Combining timestamp + random gives a pretty unique ID without needing a library.

---

## `countdown(target)` — The live countdown timer

```jsx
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
```

### 🚩 Beginner trap: `new Date(target) - Date.now()` — date math
- `new Date(target)` creates a Date object from the ISO string like `"2025-12-25T00:00:00.000Z"`.
- `Date.now()` returns a number (milliseconds).
- When you use the `-` operator between a Date object and a number, JavaScript **converts the Date to a number** (its millisecond timestamp) and subtracts. **Result: a number.**
- Example: `new Date("2025-12-25") - Date.now()` gives you something like `18576000000` (that's 18576 seconds worth of milliseconds).

### 🚩 Beginner trap: diff <= 0 means "already unlocked"
If the difference is 0 or negative, the target time has passed or it's exactly now. Return `null` to show "no countdown needed."

### The math breakdown (magic numbers):
- **`86400000`** = 24 × 60 × 60 × 1000 (milliseconds in one day)
- **`3600000`** = 60 × 60 × 1000 (milliseconds in one hour)
- **`60000`** = 60 × 1000 (milliseconds in one minute)
- **`1000`** = milliseconds in one second

So:
- `diff / 86400000` = how many whole days fit into the difference
- `diff % 86400000` = leftover milliseconds after removing full days
- `Math.floor(...)` rounds **down** so you don't get "2.3 days"

The `if` ladder hides larger units once they hit 0. If it's less than a day, don't show "0d". If less than an hour, don't show "0h". This keeps the display clean.

---

## `formatDate(iso)` — Pretty date string

```jsx
function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
  })
}
```

- **`new Date(iso)`** — Parses the ISO date string into a Date object.
- **`.toLocaleDateString('en-US', {...})`** — Converts to a human-friendly format like `"Dec 25, 2025"`.
- The options `{year: 'numeric', month: 'short', day: 'numeric'}` control what parts appear and how.

---

## `isUnlocked(iso)` — The unlock check

```jsx
function isUnlocked(iso) {
  return Date.now() >= new Date(iso).getTime()
}
```

### 🚩 Beginner trap: `>=` vs `>` matters
- `Date.now()` returns current time in milliseconds.
- `new Date(iso).getTime()` returns the unlock time in milliseconds.
- If current time is **exactly** the unlock time or later, the letter is unlocked. `>=` (greater than **or equal**) means at the exact second it unlocks, it shows.

### 🚩 Beginner trap: Why `.getTime()` and not just `new Date(iso)`?
- `Date.now()` returns a **number**. `new Date(iso)` returns a **Date object**. You can compare a Date to a number in some cases (JS converts), but `.getTime()` makes it a number explicitly. Clearer and safer.

### 🚩 Beginner trap: This only runs on re-render
This function doesn't "watch" the clock. It only runs when React re-renders the component (which happens when `tick` state changes). That's why we have the ticking `useEffect` below — it forces re-renders every second.

---

## `App()` component — State declarations

```jsx
function App() {
  const [letters, setLetters] = useState(loadLetters)
  const [content, setContent] = useState('')
  const [recipient, setRecipient] = useState('')
  const [unlockDate, setUnlockDate] = useState('')
  const [tick, setTick] = useState(0)
```

- **`useState(loadLetters)`** — Notice: `loadLetters` (no parentheses). This is a **lazy initializer**. React calls `loadLetters()` **once** when the component first mounts, and uses the return value as the initial state. If you wrote `useState(loadLetters())`, it would call `loadLetters()` on **every render**, even though the result is only used once. React docs say: pass a function for expensive initial values.

### The five pieces of state:
1. **`letters`** — The array of all saved letters. Initialized from localStorage.
2. **`content`** — What the user is typing in the textarea right now.
3. **`recipient`** — What the user types in the recipient name field.
4. **`unlockDate`** — The selected datetime-local value as a string.
5. **`tick`** — A number that increments every second. Its only purpose is to **force re-renders** so the countdown updates and `isUnlocked` re-checks.

---

## `useEffect` #1 — Persist letters to localStorage

```jsx
  useEffect(() => {
    saveLetters(letters)
  }, [letters])
```

### 🚩 Beginner trap: What this does
Every time `letters` changes (a new letter is added or deleted), this effect runs and saves the whole array to localStorage.

### 🚩 Beginner trap: The dependency array `[letters]`
- Without the array: runs after **every** render (even if unrelated state changes).
- With `[]`: runs only once on mount.
- With `[letters]`: runs only when `letters` changes.
- React compares the **previous value** of `letters` to the **new value**. But with arrays/objects, React uses `===` reference comparison, not deep equality. `setLetters(prev => [newItem, ...prev])` creates a **new** array, so React sees it as changed.

### 🚩 Beginner trap: Why not save in `addLetter` directly?
You could. But using `useEffect` keeps concerns separated: the UI changes state, and the effect reacts to state changes. This is the "React way." Downsides: the effect runs **after** the render, so there's a tiny gap where the new letter is in state but not yet in localStorage. If the user closes the tab in that gap, the letter is lost. For this app, that's acceptable. A more robust approach would save in `addLetter` directly (before the state update).

### The empty dependency array for comparison (effect #2):
```jsx
  useEffect(() => {
    const id = setInterval(() => setTick(t => t + 1), 1000)
    return () => clearInterval(id)
  }, [])
```

### 🚩 Beginner trap: `[]` means "run once, never again"
The dependency array is empty, so this effect runs **once** when the component mounts and never again. But the `setInterval` keeps running forever because it was set up during that one run.

### 🚩 Beginner trap: The cleanup function
- `setInterval` returns an ID number. `clearInterval(id)` cancels the interval.
- The function `() => clearInterval(id)` is the **cleanup**. React calls it when:
  1. The component unmounts (navigates away), OR
  2. The effect needs to re-run (if dependencies changed — but here they never do).
- Without the cleanup, if this component mounted again, you'd have **two** intervals running, making the counter speed up.

### 🚩 Beginner trap: `setTick(t => t + 1)`
This uses the **functional updater** form: `setTick(prev => prev + 1)`. Why not `setTick(tick + 1)`? Because closures capture stale values. If the interval callback ran but `tick` was captured at its old value, you'd get stuck at the same number. The functional form always gets the **latest** state.

### How this makes the countdown work:
1. `setTick(t => t + 1)` changes `tick` from `0` to `1`, `1` to `2`, etc. every second.
2. Changing `tick` triggers a re-render.
3. On re-render, `countdown(letter.unlockDate)` runs again with the current time.
4. The countdown display shows the updated value.
5. `isUnlocked(letter.unlockDate)` also re-runs, checking if it's time.

Without this `tick` trick, the countdown would show the correct time **only when the component first rendered** and never update.

---

## `addLetter` — Creating a new letter

```jsx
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
```

### 🚩 Beginner trap: `e.preventDefault()`
When you submit an HTML form, the browser by default **refreshes the page** (sends a GET request). `e.preventDefault()` says "stop! don't refresh — let me handle this with JavaScript instead."

### 🚩 Beginner trap: `useCallback` with dependencies
- `useCallback` returns the same function reference as long as `[content, recipient, unlockDate]` don't change.
- If you didn't use `useCallback`, React would create a **new** function every render. Not a big deal in small apps, but in larger ones it can cause unnecessary re-renders of child components.
- The dependencies are listed because the function reads those values. If they weren't in the array, the function would capture **stale** values (old content/recipient/date).

### Date validation trap:
```jsx
    const unlock = new Date(unlockDate)
    if (unlock <= new Date()) return
```
- `new Date(unlockDate)` — The `datetime-local` input gives a string like `"2025-06-15T14:30"`. `new Date()` parses this.
- `new Date()` — Current time as a Date object.
- `unlock <= new Date()` — JavaScript converts both Dates to numbers and compares. If the unlock time is in the past, the letter is rejected.

### The letter object:
- `id: uid()` — Unique identifier for this letter.
- `content`, `recipient` — Trimmed (no leading/trailing spaces).
- `unlockDate: unlock.toISOString()` — Converts to ISO 8601 format (`"2025-06-15T14:30:00.000Z"`). This is a **standard format** that `new Date()` can reliably parse anywhere in the world.
- `createdAt: new Date().toISOString()` — Snapshot of "right now" as an ISO string.

### State updates after adding:
```jsx
    setLetters(prev => [letter, ...prev])
    setContent('')
    setRecipient('')
    setUnlockDate('')
```
- `setLetters(prev => [letter, ...prev])` — Adds the new letter to the **front** of the array (newest first). Using the functional updater `prev =>` ensures we're using the latest array, not a stale one.
- The other three `set*('')` clear the form fields.

---

## `deleteLetter`

```jsx
  const deleteLetter = useCallback((id) => {
    setLetters(prev => prev.filter(l => l.id !== id))
  }, [])
```

- `prev.filter(l => l.id !== id)` — Creates a **new** array with all letters EXCEPT the one whose `id` matches. `.filter()` never mutates the original array; it returns a new one.
- `useCallback` with `[]` — The function body only depends on `id` (which is passed as an argument), so it never needs to be re-created.

---

## The Render — return statement

```jsx
  return (
    <div className="app">
      <h1 className="title">Time-Locked Letters</h1>
      <p className="subtitle">words for a future moment</p>
```

- Self-explanatory HTML/JSX. `className` instead of `class` because `class` is a reserved word in JavaScript.

---

## The Form

```jsx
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
```

### 🚩 Beginner trap: Controlled inputs
- `value={recipient}` and `onChange={e => setRecipient(e.target.value)}` — This is a **controlled component**. React "owns" the value. The user types → `onChange` fires → `setRecipient` updates state → React re-renders → the input shows the new value.
- If you forget `value={...}` but keep `onChange`, the input would be **uncontrolled** and the React state would be out of sync with what's on screen. If you forget `onChange` but keep `value`, the input appears frozen (you can't type in it).

### The disabled button:
```jsx
disabled={!content.trim() || !recipient.trim() || !unlockDate}
```
- Button is grayed out if: content is empty, OR recipient is empty, OR no date is selected.
- `trim()` removes spaces so `"   "` counts as empty.

---

## The Feed (letter list)

```jsx
      <div className="feed">
        {letters.length === 0 ? (
          <p className="empty">no letters yet. write one for someone.</p>
        ) : (
          letters.map(letter => {
```

- If there are no letters, show a friendly empty message.
- If there are letters, `.map()` over each one and return a card.

## Inside the map — per letter

```jsx
            const unlocked = isUnlocked(letter.unlockDate)
            const remaining = unlocked ? null : countdown(letter.unlockDate)
```

- **`unlocked`** — `true` or `false` based on whether the current time has passed the unlock time.
- **`remaining`** — If unlocked, no countdown needed. If locked, compute the countdown string.

```jsx
            return (
              <div
                key={letter.id}
                className={`card ${unlocked ? 'unlocked' : ''}`}
              >
```

### 🚩 Beginner trap: `key={letter.id}`
React uses the `key` to track which items changed, moved, or were removed. If you used `key={Math.random()}`, React would destroy and re-create every card on every render — bad for performance and would break the countdown animations.

- `className` uses a template literal to add the `'unlocked'` class if the letter is readable, which likely makes the card visually different (green border, brighter colors, etc.).

### Card header:
```jsx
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
```

- Shows "to: [recipient name]" and an ✕ delete button.

### Locked vs Unlocked content:
```jsx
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
```

### 🚩 Beginner trap: `{remaining && <div>...</div>}`
This is short-circuit evaluation. If `remaining` is `null`, React doesn't render anything (because `null && anything` is `null`). If `remaining` is a string like `"12d 4h 32m 10s"`, React renders the countdown div.

**However**, there's a sneaky bug here: if `remaining` is `0` (number zero), React would render `0` on screen (since `0 && JSX` evaluates to `0`). But here `countdown` returns `null` when the time is up, and otherwise returns a string — so `0` never happens. But this is a classic React gotcha.

### Unlocked card shows:
- The actual letter content.
- A heading like "unlocked Dec 25, 2025".

### Locked card shows:
- A padlock emoji (🔒).
- The live countdown (e.g., "12d 4h 32m 10s").
- "unlocks Dec 25, 2025" as a hint.

---

## Data flow summary (the big picture)

```
User types letter → state updates → re-render shows typed text
User clicks "seal letter" → addLetter runs:
  1. Validate date is in future
  2. Create letter object
  3. setLetters(new array with letter at front)
  4. useEffect fires → saveLetters(letters) → localStorage updated
  5. Form fields clear

Every 1 second:
  setTick(t => t + 1) → re-render
  countdown() recomputes → display updates
  isUnlocked() re-checks each letter

On page load:
  useState(loadLetters) reads localStorage → sets initial letters
  If empty storage → empty array
  useEffect [tick] starts → countdown begins ticking
```

---

## Common beginner mistakes recap

| Mistake | Why it's wrong |
|---|---|
| `useState(loadLetters())` with parens | Calls `loadLetters()` every render, not just once |
| Forgetting `e.preventDefault()` in form submit | Page refreshes, app state lost |
| No cleanup in `setInterval` useEffect | Interval keeps running even after component unmounts (memory leak) |
| `setTick(tick + 1)` inside setInterval | Stale closure — always adds 1 to the same old number |
| `if (unlock < new Date())` without `<=` | Allows letter at exactly "now" (shouldn't be allowed) |
| `key={Math.random()}` on mapped items | Every re-render destroys and recreates all DOM nodes |
| `remaining && <Countdown />` when `remaining` could be `0` | React renders the number `0` on screen |
| Comparing dates without `.getTime()` | Works sometimes but can cause confusing type-coercion bugs |
| No `try/catch` around `JSON.parse` | Corrupted localStorage data crashes the whole app on load |
