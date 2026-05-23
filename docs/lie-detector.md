# Lie Detector

## The 5 Statements

Read each one. Four are true. One is a lie.

---

**A.** The `loadLetters` function safely handles corrupted localStorage data by wrapping `JSON.parse` in a try/catch and falling back to an empty array.

**B.** The `saveLetters` function includes error handling that catches `QuotaExceededError` when localStorage is full.

**C.** The `countdown` function computes time remaining by subtracting `Date.now()` from the target date, using `Math.floor` to extract whole days, hours, minutes, and seconds.

**D.** The `isUnlocked` function on line 42 uses `>=` (greater-than-or-equal) comparison, meaning a letter becomes readable at the exact moment its unlock time arrives.

**E.** The `addLetter` function prevents submission if the unlock date is in the past, blocking letters with `unlockDate <= now`.

---

## Investigation

### Statement A — Verdict: TRUE

```js
// lines 6-13
function loadLetters() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}
```

- `JSON.parse(raw)` is inside the `try` block (line 9).
- If the stored string is malformed JSON (corrupted, hand-edited in DevTools, etc.), the `catch` on line 10 fires.
- The catch returns `[]`, an empty array — the app shows "no letters yet" instead of crashing.

Statement A is **true**.

---

### Statement B — Verdict: LIE

```js
// lines 15-17
function saveLetters(letters) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(letters))
}
```

- There is **no try/catch**. The function is a bare single-line call to `setItem`.
- If `setItem` throws (e.g., `QuotaExceededError` when the 5 MB storage limit is hit), the error propagates up unhandled.
- The `useEffect` on line 53-55 that calls `saveLetters` has no `.catch()` either, so the error becomes an unhandled promise rejection (or crashes synchronously depending on the browser).

The statement claims "error handling that catches `QuotaExceededError`" — there is none.

Statement B is a **lie**.

---

### Statement C — Verdict: TRUE

```js
// lines 23-34
function countdown(target) {
  const diff = new Date(target) - Date.now()        // milliseconds between now and target
  if (diff <= 0) return null
  const d = Math.floor(diff / 86400000)             // days
  const h = Math.floor((diff % 86400000) / 3600000)  // hours (remainder after days)
  const m = Math.floor((diff % 3600000) / 60000)    // minutes (remainder after hours)
  const s = Math.floor((diff % 60000) / 1000)        // seconds (remainder after minutes)
  ...
```

- `new Date(target) - Date.now()` subtracts two Date values, yielding milliseconds.
- Each unit division uses `Math.floor` to round down.
- The divisors are correct: 86,400,000 ms/day, 3,600,000 ms/hour, 60,000 ms/min, 1000 ms/s.

Statement C is **true**.

---

### Statement D — Verdict: TRUE

```js
// lines 42-44
function isUnlocked(iso) {
  return Date.now() >= new Date(iso).getTime()
}
```

- Uses `>=` (greater-than-or-equal).
- When `Date.now()` equals exactly `new Date(iso).getTime()`, the function returns `true`.
- The letter unlocks at the precise millisecond of its target time.

Statement D is **true**.

---

### Statement E — Verdict: TRUE

```js
// lines 68-69
const unlock = new Date(unlockDate)
if (unlock <= new Date()) return
```

- `unlock <= new Date()` guards both past dates (strictly before now) **and** the exact current moment.
- If the unlock time is now or earlier, the function returns early — no letter is created.
- The check on line 66 also rejects empty date strings: `if (!trimmedContent || !trimmedRecipient || !unlockDate) return`.

Statement E is **true**.

---

## Conclusion

| Statement | Verdict |
|---|---|
| A — `loadLetters` has try/catch for corrupt data | **True** |
| **B — `saveLetters` has error handling for full storage** | **Lie** |
| C — `countdown` uses subtraction + Math.floor | **True** |
| D — `isUnlocked` uses `>=` comparison | **True** |
| E — `addLetter` blocks past unlock dates | **True** |

**The lie is Statement B.** `saveLetters` (lines 15-17) has zero error handling — no try/catch, no fallback, no user feedback. If localStorage is full, the write fails silently and the app loses data without warning.
