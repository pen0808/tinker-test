# Audit

## localStorage Is Full

`QuotaExceededError` is thrown when storage (typically ~5 MB) is full.

| File | Lines | Issue |
|---|---|---|
| `App.jsx` | 15-17 | `saveLetters` has **no try/catch**. If `setItem` throws, the error propagates unhandled — the `useEffect` on line 53-54 fails silently, the letter appears in the UI but is never persisted, and on reload it vanishes. The user receives zero feedback. |

**Contrast** with `loadLetters` (lines 6-13) which wraps everything in try/catch. The write path is unprotected while the read path is safe. This is inconsistent defensive programming.

**Recommendation:** Wrap `saveLetters` in try/catch, log the error, and surface a user-facing message (e.g., "Storage full — some letters may not save").

---

## localStorage Is Disabled

Some browsers (private modes, old IE, `localStorage = null`) throw on any `localStorage` access.

| Scenario | Lines | Behavior |
|---|---|---|
| `localStorage` is `null` or `undefined` | 8 | `loadLetters`: `null.getItem(...)` throws → caught → returns `[]`. Safe. |
| `localStorage` is `null` or `undefined` | 16 | `saveLetters`: `null.setItem(...)` throws → **uncaught** → app crashes on first write. |
| `localStorage` exists but is full (see above) | 16 | Same crash path. |

The read path is fully guarded, the write path is not. This means the app works fine on first load (empty state), but as soon as the user tries to save a letter, it blows up.

**Recommendation:** Protect `saveLetters` the same way as `loadLetters`.

---

## System Clock Is Changed

The app trusts `Date.now()` entirely. Since `Date.now()` reads the system clock, any clock manipulation propagates everywhere.

### Clock set backward

| Function | Lines | Effect |
|---|---|---|
| `isUnlocked` | 42-44 | Letters that were unlocked revert to **locked**. The user can no longer read their own letters. |
| `countdown` | 23-34 | `diff` becomes positive again → countdown re-appears (showing time remaining until a date **in the past**). Confusing but not destructive. |
| `addLetter` validation | 68-69 | `unlock <= new Date()` — if the clock is set to 2020, the user can create letters with unlock dates in 2021, 2022, etc. These are "future" relative to the faked clock. When the clock is restored, they unlock instantly. |
| `createdAt` | 76 | Timestamps are wrong. |
| `uid` | 20 | ID collision risk increases if `Date.now()` returns the same value repeatedly (clock stuck). |

### Clock set forward

| Function | Lines | Effect |
|---|---|---|
| `isUnlocked` | 42-44 | Locked letters unlock **early**. A letter meant for Christmas unlocks today. |
| `addLetter` validation | 68-69 | Future-dated letters may be rejected if the clock is already past their unlock date. |

### The fundamental problem

The app has **no clock-independent authority**. There is no server time, no cryptographic timestamp, no way to verify "this really is December 25." All time logic is local and mutable by the user.

For a client-only hobby app this is fine. But it means the "time lock" is a soft suggestion, not a real guarantee.

**Recommendation:** Document clearly: "Time locks rely on your device clock. Changing it bypasses them." For real guarantees, use a server with trusted timestamps.

---

## Two Letters Share the Same Unlock Minute

No conflict. The `key` prop uses `letter.id`, not the unlock date.

| Concern | Verdict |
|---|---|
| React keys collide? | No — `uid()` (line 19-21) generates unique IDs per letter. |
| `map` rendering overlaps? | No — each letter gets its own DOM subtree. |
| `countdown` breaks? | No — each letter's countdown is computed independently from its own `unlockDate`. |
| `isUnlocked` interferes? | No — each call is independent. |

The only practical effect: when the clock hits that minute, multiple cards flip from 🔒 to content simultaneously. No data corruption, no rendering bug.

---

## XSS (Cross-Site Scripting)

### Question: User-supplied text is rendered directly. Is that safe?

| Rendering site | Lines | Vector? |
|---|---|---|
| `{letter.recipient}` inside `<span>` | 135 | **Safe** — React escapes text content by default |
| `{letter.content}` inside `<p>` | 146 | **Safe** — same mechanism |
| `{remaining}` inside `<div>` | 152 | **Safe** — `remaining` is app-generated, not user-supplied |
| `{formatDate(letter.unlockDate)}` | 147, 153 | **Safe** — app-formatted, not raw user input |
| `value={content}` / `value={recipient}` | 98, 104 | **Safe** — React escapes attribute values too |
| `title="Delete letter"` | 139 | **Safe** — hardcoded literal |

**React's built-in escaping:** When you write `{userInput}`, React calls `Text(node)` under the hood, which creates a DOM text node — the browser never parses it as HTML. Even `<img src=x onerror=alert(1)>` becomes visible text, not an executed script.

**What would be unsafe:**
```
// Hypothetical — does NOT exist in this codebase
<div dangerouslySetInnerHTML={{ __html: letter.content }} />
<a href={userInput}>click</a>                 // javascript: protocol
```

### Verdict
**No XSS vector exists** in the current code. All user text is rendered through React's safe text interpolation. No `dangerouslySetInnerHTML`, no user-supplied `href`/`src`/`style` attributes.

That said, this is **not** a guarantee against future changes. If someone later adds `dangerouslySetInnerHTML` for rich text support, they must sanitize the input first.

---

## Principle Violations

### 1. Inconsistent Defensive Programming

`loadLetters` (lines 6-13) wraps everything in try/catch. `saveLetters` (lines 15-17) has zero error handling.

```
loadLetters:  ✅ try/catch
saveLetters:  ❌ bare call
```

This is the most significant violation. The write path is the one that interacts with a fallible external system (browser storage), and it's the one left unprotected.

### 2. Silent Data Loss on Write Failure

If `saveLetters` throws, the `useEffect` on lines 53-55 fails silently:
- `setLetters` already updated the in-memory state (line 78)
- The UI shows the new letter
- The user thinks the letter is saved
- On reload, it's gone

No console error, no toast, no fallback. The user is actively misled.

### 3. Artificial State (tick)

`tick` (line 51, set on line 58) is not domain data. Its sole purpose is to force re-renders so the countdown display updates. This is a common React pattern but an abstraction leak — a state variable that represents nothing in the domain model.

A `useRef` + `forceUpdate` or `useSyncExternalStore` with a clock subscription would be more explicit about intent. Alternatively, a `useState` with the current time string would at least be honest about what it stores.

### 4. Full-Tree Re-render Every Second

Because `tick` lives in `App`, changing it re-renders the **entire** component tree. Every letter's `isUnlocked`, `countdown`, and `formatDate` calls re-run. For a dozen letters this is negligible. For hundreds or thousands, it would be janky.

A better approach: push the ticking down to individual letter cards (each with its own `useEffect` interval), so only visible cards re-render.

### 5. Dead Data

Line 76 stores `createdAt` on every letter. It is **never read** anywhere in the component — not displayed, not sorted by, not used for anything.

Either display it (e.g., "written on Dec 25") or remove it.

### 6. Weak Unique ID

`uid()` (line 19-21) combines `Date.now().toString(36)` with four random base-36 characters. Collision probability:

- Within the same millisecond: 36⁴ ≈ 1.7 million possible suffixes
- If two letters are created in the same millisecond (possible via script), collision is improbable but not impossible

Compare to `crypto.randomUUID()` used in `wahala-sorter` (which guarantees uniqueness statistically). For a simple app this is fine, but worth noting.

### 7. No Data Migration Strategy

The localStorage schema is implicit. If a future version adds a field (e.g., `read: true`), old saved data won't have it. Any code reading `letter.newField` would get `undefined`. There is no version number on the stored data and no migration logic.

### 8. Single-Point-of-Failure `useEffect`

The only two effects in the app handle:
- **All persistence** (lines 53-55)
- **All timer logic** (lines 57-60)

Neither has an error fallback. If either breaks, the app degrades without any indication.

### 9. No Error Boundary

If any render crashes (e.g., `letters` somehow becomes `null`), React unmounts the entire app tree, showing a white screen. There is no `<ErrorBoundary>` to catch the crash and show a fallback UI.

---

## Summary of Risk Levels

| Risk | Severity | Lines | Fix priority |
|---|---|---|---|
| Silent data loss on write failure | **High** | 15-17, 53-55 | 1 |
| Clock manipulation breaks time locks | **Medium** | 23-34, 42-44, 68-69 | 2 (document) |
| No error feedback to user | **Medium** | 53-55 | 3 |
| Full re-render every second | **Low** | 51, 58 | 4 (scale-dependent) |
| Weak ID collision (theoretical) | **Low** | 19-21 | 5 |
| Dead `createdAt` data | **Low** | 76 | 6 |
| No data migration | **Low** | (schema) | 7 |
| No error boundary | **Low** | (none) | 8 |
| XSS | **None** | — | — |
| Same-minute letters | **None** | — | — |
