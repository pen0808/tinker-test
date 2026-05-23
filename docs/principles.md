# Principles at Work

## 1. Persistence

Data outlives a page refresh. The app reads from localStorage on load and writes on every change.

| Lines | How |
|---|---|
| 8 | `localStorage.getItem(STORAGE_KEY)` — read on startup |
| 9 | `JSON.parse(raw)` — deserialize stored string back to array |
| 16 | `localStorage.setItem(STORAGE_KEY, JSON.stringify(letters))` — serialize and save |
| 47 | `useState(loadLetters)` — initial state seeded from persistent storage |
| 53-55 | `useEffect` syncs `letters` → localStorage whenever state changes |

The browser's storage closet is the **durable layer**; React state is the **fast working copy**. They stay in sync via the effect.

---

## 2. Single Source of Truth (SSOT)

Every piece of data lives in exactly one place. Nothing is duplicated or derived from a copy.

| Lines | Source | What it owns |
|---|---|---|
| 47 | `letters` state | The complete list of all letters |
| 48 | `content` state | Current textarea value |
| 49 | `recipient` state | Current recipient input |
| 50 | `unlockDate` state | Current datetime-local value |

No secret caches. No ghost arrays. If you want to know what letters exist, look at `letters`. That's it.

> The form inputs also follow SSOT: `value={recipient}` (line 98), `value={content}` (line 104), `value={unlockDate}` (line 110). The DOM never holds its own copy of the data — React owns it all.

---

## 3. Derived State

Some values are **computed on the fly** from the single source of truth + current time. They are never stored as separate state.

| Lines | Expression | Derives from |
|---|---|---|
| 127 | `isUnlocked(letter.unlockDate)` | `letter.unlockDate` + `Date.now()` |
| 128 | `countdown(letter.unlockDate)` | `letter.unlockDate` + `Date.now()` |
| 152 | `{remaining && <div ...>}` | `countdown()` above |
| 68 | `new Date(unlockDate)` | `unlockDate` string |
| 69 | `unlock <= new Date()` | parsed date + current time |
| 75 | `unlock.toISOString()` | parsed date |

If you stored `unlocked: true` in the letter object, it would go **stale** the second the clock ticked past the unlock time. Deriving it guarantees correctness.

> The button's `disabled` prop (line 116) is also derived state: `!content.trim() || !recipient.trim() || !unlockDate`.

---

## 4. Side Effects Management

Side effects (talking to the outside world) are isolated in `useEffect` or in clearly named IO functions. They don't hide inside event handlers or render logic.

| Lines | Side effect | Why it's a side effect |
|---|---|---|
| 53-55 | `saveLetters(letters)` | Mutates browser localStorage — outside React's world |
| 57-60 | `setInterval` + `clearInterval` | Registers a timer with the browser — must clean up |
| 62-82 | `e.preventDefault()` | Intercepts native browser form behavior |
| 68-69 | `new Date(unlockDate)` / `new Date()` | Reads current clock time — a hidden input from the environment |

The guiding rule: **React state updates are pure. Anything that touches the browser, the clock, or storage is a side effect.**

---

## 5. Defensive Programming (Fail-safe Defaults)

Every place where data could be missing or broken has a safe fallback.

| Lines | Guard | Against what |
|---|---|---|
| 9 | `raw ? JSON.parse(raw) : []` | First launch — nothing stored yet |
| 10-11 | `catch { return [] }` | Corrupted JSON in localStorage |
| 25 | `if (diff <= 0) return null` | Already-unlocked letters shouldn't show countdown |
| 66 | `if (!trimmedContent || !trimmedRecipient || !unlockDate) return` | Incomplete form submission |
| 69 | `if (unlock <= new Date()) return` | Past or present unlock date |
| 116 | `disabled={!content.trim() || ...}` | Prevents submission of empty data |
| 123-124 | `letters.length === 0 ? <p>empty</p>` | Empty state UI instead of blank screen |

The app assumes **the worst will happen** — corrupt data, empty fields, past dates — and handles it gracefully.

---

## 6. Immutability

State is never mutated directly. Every update creates a **new array or object**.

| Lines | Pattern | Old vs New |
|---|---|---|
| 78 | `setLetters(prev => [letter, ...prev])` | Creates a new array with letter at front |
| 85 | `setLetters(prev => prev.filter(l => l.id !== id))` | `filter()` always returns a new array |

Without immutability, React can't tell if state changed (it uses `===` reference comparison). Mutating `letters.push(letter)` then calling `setLetters(letters)` would **not** trigger a re-render because `setLetters` got the same array reference.

---

## 7. Functional State Updates

Updater functions (`prev => ...`) are used instead of reading current state directly.

| Lines | Why it matters |
|---|---|
| 78 | `setLetters(prev => [letter, ...prev])` — guarantees `prev` is the latest array, even if called multiple times in the same render |
| 85 | `setLetters(prev => prev.filter(l => l.id !== id))` — same guarantee |
| 58 | `setTick(t => t + 1)` — inside `setInterval`, the closure captures stale `tick`. The functional form always gets the freshest value. |

If line 58 were `setTick(tick + 1)`, the interval would always set tick to `0 + 1 = 1`, forever stuck.

---

## 8. Lazy Initialization

The initial state for `letters` is computed **once**, not on every render.

```jsx
const [letters, setLetters] = useState(loadLetters)  // line 47
```

`loadLetters` is passed as a **function reference** (no parentheses). React calls it exactly once, on mount. If it were `useState(loadLetters())`, React would call `localStorage.getItem` + `JSON.parse` on every single render — wasteful.

---

## 9. Controlled Components

Form inputs do not manage their own value. React state is the single source of truth.

| Lines | Input | State |
|---|---|---|
| 98-99 | recipient input | `recipient` |
| 104-105 | textarea | `content` |
| 110-111 | datetime-local input | `unlockDate` |

Pattern: `value={state}` + `onChange={e => setState(e.target.value)}`. The input displays whatever state says, and every keystroke immediately updates state.

---

## 10. Cleanup in Effects

Effects that create ongoing resources (timers, subscriptions, event listeners) return a cleanup function.

```jsx
useEffect(() => {
  const id = setInterval(() => setTick(t => t + 1), 1000)
  return () => clearInterval(id)
}, [])                              // line 57-60
```

Without `clearInterval`, if this component unmounted and remounted (e.g., React StrictMode in dev), two intervals would run simultaneously, doubling the tick speed. The cleanup kills the old interval before the new one starts.

---

## 11. Stable Callback Identity (`useCallback`)

Event handlers are wrapped in `useCallback` so they keep the same reference between renders.

| Lines | Handler | Stable because |
|---|---|---|
| 62-82 | `addLetter` | Depends on `[content, recipient, unlockDate]` — re-created only when those change |
| 84-86 | `deleteLetter` | Depends on `[]` — never re-created |

Without this, every render would create new function objects. In larger apps with memoized child components, that causes unnecessary re-renders.

---

## 12. Separation of Concerns

Pure logic (no React, no I/O) is extracted into standalone functions outside the component.

| Lines | Function | Concern |
|---|---|---|
| 6-13 | `loadLetters` | Reading + deserializing from storage |
| 15-17 | `saveLetters` | Serializing + writing to storage |
| 19-21 | `uid` | Generating unique IDs |
| 23-34 | `countdown` | Computing display string from a target date |
| 36-40 | `formatDate` | Formatting ISO string for display |
| 42-44 | `isUnlocked` | Comparing current time to unlock time |

Each function does exactly one thing, with no side effects (except `loadLetters`/`saveLetters` which are explicitly IO). They are testable in isolation without mounting React.

---

## 13. Co-location

Related code lives physically close together.

| What | Where |
|---|---|
| STORAGE_KEY constant | Right above `loadLetters`/`saveLetters` that use it (line 4) |
| Helper functions | Above `App()` component that calls them (lines 6-44) |
| CSS imports | Top of file (line 2) — visible immediately |
| Type/interface | No TypeScript, but the letter shape is defined inline at creation (lines 71-77) |

---

## 14. Input Validation at the Boundary

Validation happens at the **entry point** (form submission), not scattered across the codebase.

```jsx
// lines 64-69 — one single validation wall
if (!trimmedContent || !trimmedRecipient || !unlockDate) return
const unlock = new Date(unlockDate)
if (unlock <= new Date()) return
```

All three checks happen in sequence before any state is mutated. If validation passed, the letter is guaranteed valid forever. No downstream code needs to re-validate.

---

## 15. Reconciliation via Keys

Every mapped element has a stable, unique `key`.

```jsx
letters.map(letter => (
  <div key={letter.id} ...>     // line 131
))
```

React uses `key` to match DOM nodes across re-renders. A stable key means React can **move** an existing DOM node instead of destroying and recreating it. An unstable key (like `index` or `Math.random()`) would cause flickering, lost state, and performance waste.

---

## Quick Reference Table

| Principle | Key Lines |
|---|---|
| Persistence | 8, 9, 16, 47, 53-55 |
| Single Source of Truth | 47, 48, 49, 50 |
| Derived State | 127, 128, 68, 69 |
| Side Effects Management | 53-55, 57-60, 62, 68-69 |
| Defensive Programming | 9, 10-11, 25, 66, 69, 116, 123-124 |
| Immutability | 78, 85 |
| Functional State Updates | 58, 78, 85 |
| Lazy Initialization | 47 |
| Controlled Components | 98-99, 104-105, 110-111 |
| Cleanup in Effects | 59 |
| Stable Callback Identity | 62, 84 |
| Separation of Concerns | 6, 15, 19, 23, 36, 42 |
| Co-location | 4, 2, 6-44, 71-77 |
| Validation at Boundary | 64-69 |
| Reconciliation via Keys | 131 |
