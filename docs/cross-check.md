# Cross-Check Audit

An independent second look at every claim in `audit.md` and `principles.md`, conducted against the source code in `App.jsx` (166 lines).

Where the two documents agree, we confirm. Where they contradict or gloss over something, we pick a side.

---

## 1 — localStorage Is Full

### The claim (audit.md)

`saveLetters` (lines 15-17) has no `try/catch`. A `QuotaExceededError` propagates through the `useEffect` on lines 53-55, the letter appears in the UI but is never persisted, and on reload it vanishes. The user gets zero feedback.

### Independent verification

```
saveLetters → setItem → throws QuotaExceededError
  ↑ called from useEffect (line 54)
    ↑ React swallows effect errors in production (logs in dev)
      → state already updated (line 78) before effect runs
      → UI shows letter; localStorage does not have it
      → page reload → loadLetters reads old data → letter gone
```

Confirmed. The effect runs *after* the render cycle. By the time `saveLetters` is called, `setLetters` on line 78 has already committed the new letter to in-memory state. The user sees it, trusts it, and loses it on refresh.

### The contradiction

`principles.md` Section 5 ("Defensive Programming") lists seven guards and concludes: *"The app assumes the worst will happen — corrupt data, empty fields, past dates — and handles it gracefully."*

That statement is **false for the write path**. The principle is described as if it covers the whole app, but `saveLetters` is completely unprotected. The read path has a try/catch. The write path does not. One half of the storage contract is guarded; the other is naked.

### Verdict: audit.md wins

The principle is *partially* applied, not fully. `principles.md` overclaims by presenting Defensive Programming as a blanket coverage when it only covers reads. The audit correctly identifies this as "Inconsistent Defensive Programming."

---

## 2 — localStorage Is Disabled

### The claim (audit.md)

| Scenario | Behavior |
|---|---|
| `localStorage` is `null` → `loadLetters` | Caught → returns `[]`. Safe. |
| `localStorage` is `null` → `saveLetters` | Uncaught → app crashes on first write. |

### Independent verification

In Safari private mode (pre-2019) and some embedded webviews, `localStorage` exists but throws on `setItem`. In other environments it may be entirely `undefined`.

- **`loadLetters` (line 8)**: `localStorage.getItem(...)` throws → caught at line 10 → returns `[]`. ✅ Safe.
- **`saveLetters` (line 16)**: `localStorage.setItem(...)` throws → no catch → error propagates into `useEffect` → React logs it in dev, swallows it in production → state and storage diverge silently.

Confirmed, with a nuance the audit didn't mention: in **production builds**, React silently swallows errors thrown inside `useEffect`. The app doesn't "crash" with a white screen — it just silently fails to persist. In **development** (with StrictMode), React logs the error to the console but still doesn't crash. So the audit's wording "app crashes on first write" is slightly too strong.

### Verdict: audit.md is directionally correct, but overstates severity

The app doesn't crash (no white screen). It silently loses data. That's arguably *worse* than crashing, because a crash is visible while silent data loss isn't. The audit's fix recommendation (wrap in try/catch + user feedback) is still the right call.

---

## 3 — System Clock Is Changed

### The claim (audit.md)

Clock backward → locked letters re-lock. Clock forward → locked letters unlock early. No clock-independent authority exists.

### Independent verification

Every time-dependent function reads `Date.now()` or `new Date()` live:

| Function | Line(s) | Clock dependency |
|---|---|---|
| `isUnlocked` | 43 | `Date.now()` compared to stored ISO string |
| `countdown` | 24 | `new Date(target) - Date.now()` |
| `addLetter` validation | 68-69 | `new Date(unlockDate)` vs `new Date()` |
| `uid` | 20 | `Date.now().toString(36)` |
| `createdAt` | 76 | `new Date().toISOString()` |

All five are client-clock-dependent. No server call, no NTP check, no `performance.now()` (which is monotonic but relative, not absolute).

**Clock backward test case:**
1. User creates a letter unlocking at 3:00 PM.
2. It's currently 3:30 PM — letter is unlocked, content visible.
3. User sets clock to 2:00 PM.
4. Next tick: `isUnlocked("...T15:00:00Z")` → `Date.now()` returns 2:00 PM equivalent → `false` → letter re-locks.
5. Content vanishes from the card. The user's letter appears to un-read itself.

**Clock forward test case:**
1. User creates a letter unlocking on Christmas.
2. User sets clock to December 26.
3. Next tick: letter unlocks instantly.

Both confirmed. The audit is accurate.

### What neither document mentions

There's a subtler problem: **the `createdAt` timestamp on line 76 can be spoofed to any date by adjusting the clock before creating a letter.** If this field were ever used for sorting or display (and `principles.md` Section 12 notes it as stored data), it would show a false creation time. Currently `createdAt` is dead data (audit.md Section 5), so this doesn't matter in practice — but it would matter if someone added a "written on" display.

### Verdict: audit.md is thorough and correct

`principles.md` doesn't discuss clock trust at all. The audit correctly identifies this as "a soft suggestion, not a real guarantee" and recommends documenting the limitation. For a client-only app, that's the proportional fix.

---

## 4 — Two Letters Share the Same Unlock Minute

### The claim (audit.md)

No conflict. `key` uses `letter.id`, not the date. Each card is independent.

### Independent verification

```jsx
// Line 131
<div key={letter.id} ...>
```

`letter.id` comes from `uid()` which combines `Date.now().toString(36)` + 4 random chars. Even if two letters are created in the same second, the random suffix differentiates them.

The rendering pipeline:
- `letters.map(letter => ...)` iterates independently per letter.
- `isUnlocked(letter.unlockDate)` is a pure function of one letter's date and current time.
- `countdown(letter.unlockDate)` is the same.
- No letter's unlock state affects any other letter's unlock state.

**Edge case the audit didn't explore:** What happens visually when 10 letters unlock simultaneously? All 10 cards switch from 🔒 to content in the same tick. The `reveal` CSS animation (lines 167-182 in App.css) runs `revealIn` with a 0.6s ease-out on each. Since all 10 start at the same instant, all 10 animate together — a cascade of blur-to-clear reveals. This is actually a *nice* visual effect, not a bug.

### Verdict: audit.md is correct

No conflict of any kind.

---

## 5 — XSS (Cross-Site Scripting)

### The question

User-supplied text (`letter.content`, `letter.recipient`) is rendered in the DOM. Is there an injection vector?

### Independent verification

Every user-controlled string is rendered via JSX text interpolation:

| Expression | Line | Rendering method |
|---|---|---|
| `{letter.recipient}` | 135 | JSX text node inside `<span>` |
| `{letter.content}` | 146 | JSX text node inside `<p>` |
| `value={recipient}` | 98 | JSX attribute (input value) |
| `value={content}` | 104 | JSX attribute (textarea value) |

React's reconciler creates text nodes via `document.createTextNode()` for `{expressions}` inside JSX. The browser does not parse text nodes as HTML. A string like `<img src=x onerror=alert(1)>` becomes the literal text `<img src=x onerror=alert(1)>` on screen.

**What would break this guarantee:**

1. `dangerouslySetInnerHTML={{ __html: userInput }}` — Not present.
2. `href={userInput}` on an `<a>` tag — `javascript:alert(1)` protocol. Not present.
3. `style={userInput}` with unvalidated CSS — Not present.
4. Writing to `document.innerHTML` via a ref — Not present.

**localStorage as an attack vector?** If an attacker can write to the victim's localStorage (e.g., via a separate XSS on the same origin), they could inject a malformed letter object. But even then, React would render the payload as text, not HTML. The only way this becomes dangerous is if the code is later changed to use `dangerouslySetInnerHTML`.

### Verdict: audit.md is correct — no XSS vector exists

The audit's analysis is thorough and includes the right "what would be unsafe" examples. One addition: the audit could mention that `letter.unlockDate` is also user-influenced (it comes from the datetime-local input), but it's passed through `new Date().toISOString()` on line 75 and then through `formatDate()` / `new Date()` constructor before display, so it's never rendered raw. Even if it were, React's text interpolation would still escape it.

---

## 6 — Principle Violations: Compare and Pick a Side

This is where `audit.md` and `principles.md` make competing claims about the same code. Below, each point of tension is examined and a side is chosen.

---

### 6.1 Defensive Programming — Inconsistent or Comprehensive?

**`principles.md` says:** Seven guards are listed. *"The app assumes the worst will happen and handles it gracefully."*

**`audit.md` says:** `loadLetters` has try/catch; `saveLetters` does not. The claim of comprehensive defensive programming is contradicted by the write path.

**Picking a side: audit.md.** The principles document lists real guards (null-check on `raw`, try/catch on parse, form validation, empty state UI), and those are genuinely good. But it presents them as a complete picture when they're not. The single most important operation — persisting user data — has zero protection. Defensive programming means defending the *critical paths*, not just the convenient ones. The read path being safe while the write path is naked is an asymmetric defense, and the write path is the one that interacts with a quota-limited external system. The principles doc overclaims.

---

### 6.2 Separation of Concerns — Clean or Illusory?

**`principles.md` says:** Pure logic is extracted into standalone functions outside the component. Six functions are listed. Each does one thing.

**`audit.md` says:** (Does not challenge this.)

**Independent finding:** The separation is real at the function level but absent at the file level. All 166 lines live in a single file: storage I/O, ID generation, date math, form handling, rendering, and state management. For a small app this is fine — but `principles.md` presents it as a principle rather than a coincidence. If the app grew, the lack of module boundaries would become a problem.

**Picking a side: principles.md, with a caveat.** For a 166-line file, extracting pure functions to the top of the file *is* meaningful separation. It makes testing possible without mocking React. The functions are genuinely pure (except `loadLetters`/`saveLetters`). But the principle should be described as "function-level separation within a single module," not unqualified "Separation of Concerns." Co-locating everything in one file works here; it wouldn't work at 500+ lines.

---

### 6.3 The `tick` State — Artificial State or Pragmatic Hack?

**`principles.md` says:** `tick` forces re-renders so countdowns update. It's described matter-of-factly in the explanation as the standard approach.

**`audit.md` says:** `tick` is "Artificial State" — a state variable that represents nothing in the domain model. It's an abstraction leak. Alternatives: `useRef` + `forceUpdate`, `useSyncExternalStore` with a clock subscription, or `useState` storing the actual time string.

**Picking a side: audit.md, but gently.** The `tick` pattern is extremely common in React. Dan Abramov himself used it in the famous "Making setInterval Declarative" blog post. It works. It's well-understood. But audit.md is technically correct: `tick` is not domain state, and the alternatives are more honest about what they represent. In practice, for a 166-line hobby app, this is a pedantic distinction. If this were a library or a component meant for reuse, the audit's objection would carry more weight.

**The real issue** is not that `tick` exists — it's that it lives in `App`, which causes the entire tree to re-render every second (audit.md Section 4: "Full-Tree Re-render Every Second"). If each letter card had its own ticking state, only the locked cards would re-render. For 5 letters, nobody notices. For 500, the app would jank. This is the stronger version of the objection, and audit.md is right to flag it.

---

### 6.4 Dead Data (`createdAt`) — Future-Proofing or Code Smell?

**`principles.md` says:** (Does not mention `createdAt` as a principle.)

**`audit.md` says:** Line 76 stores `createdAt` on every letter. It is never read anywhere. Either display it or remove it.

**`explanation.md` says:** `createdAt: new Date().toISOString()` — *"Snapshot of 'right now' as an ISO string."* Described neutrally without questioning its purpose.

**Picking a side: audit.md.** Storing data you never read violates YAGNI (You Aren't Gonna Need It). It increases the localStorage payload size (each ISO string is 24 bytes × N letters), and it creates a false expectation for anyone reading the code ("where is this displayed?"). Either add a "written on" line to the card UI, or delete the field. Dead code is confusing code.

---

### 6.5 Input Validation — Complete or Partial?

**`principles.md` says:** *"Validation happens at the entry point (form submission), not scattered across the codebase."* Three checks are listed. *"If validation passed, the letter is guaranteed valid forever."*

**`audit.md` says:** (Does not challenge validation at the boundary.)

**Independent finding:** Validation at the *creation* boundary is solid. But there is **no validation at the read boundary**. `loadLetters` parses whatever JSON is in localStorage and trusts it completely:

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

If localStorage contains `[{"id": null, "content": 42, "unlockDate": "not-a-date"}]`, the app will:
- Render `to: undefined` (because `recipient` is missing) — shows as blank.
- Render `42` as the content (number, not string) — works by accident.
- Pass `"not-a-date"` to `new Date()` → `Invalid Date` → `isUnlocked` returns `false` → countdown shows `null` → card appears permanently locked with no countdown.

None of this crashes the app (React handles it), but the UI becomes nonsensical. Someone editing localStorage in DevTools — or a future code change that introduces a new required field — would silently corrupt the display.

**Picking a side: audit.md by omission — but both miss this.** Neither document identifies the lack of schema validation on load. `principles.md` claims validation is complete; audit.md challenges other things but doesn't challenge this. Both are wrong by omission. The letter object's shape is only validated implicitly at creation time. After that, it's trusted forever, even if localStorage is externally modified.

---

### 6.6 Weak Unique IDs — Risk or Non-Issue?

**`principles.md` says:** (Describes `uid()` without questioning it.)

**`audit.md` says:** `uid()` combines `Date.now()` base-36 + 4 random chars. Collision within the same millisecond: 36⁴ ≈ 1.7M possible suffixes. Improbable but not impossible. Notes that `crypto.randomUUID()` would be better.

**Picking a side: audit.md, but it's academic.** For a single-user localStorage app, the collision probability is effectively zero — the user would have to create two letters within the same millisecond. `crypto.randomUUID()` is the better choice on principle (it's a one-line fix: `const uid = () => crypto.randomUUID()`), but the current implementation is not a real bug.

---

### 6.7 No Data Migration — Ticking Time Bomb or Premature Worry?

**`principles.md` says:** (Does not discuss migration.)

**`audit.md` says:** The localStorage schema is implicit. No version number, no migration logic. If a future version adds a field, old data won't have it.

**Picking a side: audit.md, but proportionally.** For a 166-line app with one developer, a migration system would be over-engineering. But the *awareness* matters. If someone adds a `read: boolean` field later and writes `if (letter.read)`, old letters will show as unread (falsy `undefined`). That's probably fine. But if someone adds `letter.tags.length` and old letters don't have `tags`, it crashes. The audit is right to flag the risk. The fix is cheap: add `const SCHEMA_VERSION = 1` and a one-time migration function that fills in defaults.

---

### 6.8 No Error Boundary — Critical Gap or Acceptable Risk?

**`principles.md` says:** (Does not discuss error boundaries.)

**`audit.md` says:** If any render crashes, React unmounts the entire tree — white screen. No `<ErrorBoundary>` to catch it.

**Picking a side: audit.md, mildly.** An error boundary is cheap to add and prevents the worst-case UX (blank page). For a hobby project it's optional. For anything shipped to users, it's table stakes. The audit is right to mention it but correctly rates it "Low" severity.

---

## Summary: Scorecard

| Finding | audit.md | principles.md | Winner |
|---|---|---|---|
| Defensive Programming coverage | Inconsistent (write path unprotected) | Comprehensive (7 guards listed) | **audit.md** — write path is unprotected |
| Separation of Concerns | Not challenged | Clean, function-level extraction | **principles.md** — real and meaningful at this scale |
| `tick` as artificial state | Abstraction leak, re-renders entire tree | Standard React pattern | **audit.md** — technically correct, performance matters at scale |
| Dead `createdAt` field | Code smell, remove or use it | Not mentioned | **audit.md** — dead data is confusing |
| Input validation completeness | Not challenged | Complete at the boundary | **Neither** — both miss schema validation on load |
| Weak `uid()` | Noted, low priority | Not discussed | **audit.md** — correct but academic |
| No data migration | Flagged, low priority | Not discussed | **audit.md** — cheap fix, real risk |
| No error boundary | Flagged, low priority | Not discussed | **audit.md** — cheap to add |
| XSS safety | No vector exists (React escapes) | Not discussed | **audit.md** — thorough and correct |
| Same-minute letters | No conflict | Not discussed | **audit.md** — correct |
| Clock manipulation | Fully client-dependent, documented | Not discussed | **audit.md** — thorough and correct |
| localStorage full / disabled | Write path crashes or loses data | Not discussed | **audit.md** — correct, slightly overstated on "crash" |

---

## Overall Verdict

**`audit.md` is the stronger document.** It asks the right uncomfortable questions and finds real issues. Of 12 findings, 9 are confirmed correct, 1 is slightly overstated (the "crash" on disabled localStorage — it's actually silent data loss), and 2 reveal gaps that even the audit itself missed (schema validation on load, `createdAt` clock-spoofing).

**`principles.md` is accurate but incomplete.** Every principle it describes is genuinely present in the code. But it only describes what the code *does well*, not what it *misses*. The Defensive Programming section overclaims. The Validation at the Boundary section omits load-time validation. It's a fair teaching document; it's not an honest audit.

The two documents serve different purposes: `principles.md` teaches patterns to beginners; `audit.md` stress-tests the code for edge cases. Both are needed. But if you had to trust one to ship the app, trust the audit.

---

## New Issues Found (Not in Either Document)

### N1. No Schema Validation on Load

`loadLetters` trusts whatever `JSON.parse` returns. If the parsed value is not an array, or if individual letter objects are missing required fields (`id`, `content`, `recipient`, `unlockDate`), the app renders broken cards without crashing. Neither document mentions this.

**Fix:** Validate the shape after parsing:
```js
function isValidLetter(obj) {
  return obj && typeof obj.id === 'string'
    && typeof obj.content === 'string'
    && typeof obj.recipient === 'string'
    && typeof obj.unlockDate === 'string'
}

function loadLetters() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter(isValidLetter) : []
  } catch {
    return []
  }
}
```

### N2. `createdAt` Is Clock-Spoofable

If the user sets their clock to 1999 before creating a letter, `createdAt` records 1999. If this field is ever displayed ("written on Jan 1, 1999"), it would look absurd. The fix is the same as for clock manipulation generally: document the limitation or use server timestamps.

### N3. No Maximum Letter Length

`content` and `recipient` accept arbitrarily long strings. A user could paste a 5MB novel into the textarea. `JSON.stringify` would try to write it to localStorage, hit the quota, and trigger the unprotected `saveLetters` failure. Even before that, rendering a 5MB string in a `<p>` tag would cause the browser to lag.

**Fix:** Add a `maxLength` attribute to the textarea and input, and validate in `addLetter`.
