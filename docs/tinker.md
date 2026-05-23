# Tinker: One-Minute Letter

## Setup

Dev server at `localhost:5173`. Source code modified to inject a test letter with `unlockDate = Date.now() + 90_000ms` (90 seconds from page load). The app's exact `countdown()` and `isUnlocked()` functions were extracted and run in Node.js to simulate the behavior at ~200ms sampling rate.

```
Unlock time: 2026-05-23T09:36:35.036Z (90s from start)
```

---

## Prediction (written before running)

### What I expected

1. Card appears with 🔒, countdown reads "1m 30s" (or "90s").
2. Ticks down every second: 89s, 88s, ... 61s, 60s...
3. At the 60-second boundary, format jumps from "1m 0s" → "59s".
4. Continues: 58s, 57s, ... 1s.
5. At the unlock moment, 🔒 vanishes, letter content appears, countdown gone.
6. **"0s" will NOT appear** — because `isUnlocked()` is checked first (line 127-128). If it returns `true`, `countdown()` is never called.

### Rationale for (6)

```js
const unlocked = isUnlocked(letter.unlockDate)    // line 127
const remaining = unlocked ? null : countdown(letter.unlockDate)  // line 128
```

I reasoned: when `Date.now() >= target`, `isUnlocked` returns `true`, so `remaining = null`, and the JSX renders the unlocked branch. The `countdown` function doesn't even run. So "0s" would be skipped.

---

## What Actually Happened

The Node.js simulation ran the exact algorithms (`countdown` from App.jsx:23-34, `isUnlocked` from App.jsx:42-44) at 200ms intervals and logged state changes.

### Key moment (raw output)

```
Remaining: 1s  |  diff=1857ms
Remaining: 0s  |  diff=797ms
>>> UNLOCKED <<<  |  diff=-42ms
```

### Timeline

| diff | unlocked? | countdown() | Rendered |
|---|---|---|---|
| 1,857ms | false | `Math.floor(1857/1000)` = **1** → "1s" | 🔒 + "1s" |
| **797ms** | **false** | `Math.floor(797/1000)` = **0** → **"0s"** | 🔒 + **"0s"** |
| **-42ms** | **true** | not called (null) | Letter content |

**"0s" DID appear** for one observation cycle (~200ms window).

---

## Gaps Between Prediction and Reality

### Gap 1: "0s" appears

| | Prediction | Reality |
|---|---|---|
| Does "0s" show? | **No** — skipped entirely | **Yes** — visible for one tick |
| Why | `unlocked ? null : countdown(...)` short-circuits | `isUnlocked()` and `countdown()` each call `Date.now()` independently; they can return different results in the same render because time advances between calls |

**Root cause:** The two functions on lines 127-128 both call `Date.now()`:

```js
const unlocked = isUnlocked(letter.unlockDate)
//   isUnlocked calls: Date.now() >= new Date(iso).getTime()

const remaining = unlocked ? null : countdown(letter.unlockDate)
//   countdown calls: new Date(target) - Date.now()
```

When `Date.now()` returns **797ms before target**:
- `isUnlocked`: `797ms < target` → **false**
- `countdown`: `diff = 797`, `Math.floor(797 / 1000) = 0` → **"0s"**

The two calls happen microseconds apart, but that's enough. The `isUnlocked` check doesn't prevent "0s" from rendering because by the time `isUnlocked` runs, `Date.now()` hasn't crossed the threshold yet. By the time `countdown` runs, the threshold still hasn't been crossed, but the math rounds the remainder down to 0.

### Gap 2: No format prediction about the 60s boundary

I predicted the "1m 0s" → "59s" transition correctly. No gap.

### Gap 3: Overlooked StrictMode double-render

In development with React.StrictMode, effects run twice (mount → unmount → mount). The `setInterval` at line 57-60 is properly cleaned up, so this causes no issue. But **during the tinker**, each render cycle may run `isUnlocked()` and `countdown()` multiple times. This doesn't change the logic, but it means the "0s" window might be visible for **two short render cycles** instead of one. The simulation (Node.js) didn't replicate StrictMode, so the real app might show "0s" for slightly longer.

### Gap 4: setInterval drift

The real app uses `setInterval(..., 1000)` which drifts (can be delayed by ~4ms on average). The simulation used 200ms sampling, which is more precise. In the real app:
- The "0s" display could last up to ~1 second (between interval ticks)
- The actual unlock could happen up to ~1 second after the real time
- The countdown display could skip numbers if the event loop is busy

### Gap 5: React render delay

In the real app, `setTick` triggers a React re-render, which is asynchronous (batched). There's a measurable delay between `setTick(t => t + 1)` and the DOM updating. The simulation had no such delay (console.log is synchronous). So in the real browser:
- The "0s" gap would be slightly longer (render latency)
- The unlock flip would feel slightly delayed

---

## Summary of Gaps

| # | Prediction | Reality | Who was right? |
|---|---|---|---|
| 1 | "0s" won't appear | "0s" appears for one tick | **Reality** — `isUnlocked` and `countdown` call `Date.now()` separately, so the check doesn't guard the display |
| 2 | Format: "1m 0s" → "59s" at 60s | Matches | **Prediction** — correct |
| 3 | Unlock is instant at the second | "0s" appears for ~200ms before flip | **Reality** — the display flips between ticks, not exactly at the boundary |
| 4 | `isUnlocked` check prevents `countdown` from running after unlock | Correct — `countdown` is never called when unlocked | **Prediction** — correct |

### The lesson

The `isUnlocked` → `countdown` guard (line 127-128) is not a clean fence. The two calls race against `Date.now()`, and the guard can fail to prevent "0s" from rendering because the threshold crossing happens **between** the two calls, not before both of them.

### What would fix it

A single `Date.now()` call shared between the check and the computation:

```js
const now = Date.now()
const unlocked = now >= new Date(letter.unlockDate).getTime()
const remaining = unlocked ? null : countdown(letter.unlockDate)  // countdown should accept 'now' as parameter
```

This would ensure both functions see the same timestamp, eliminating the race.
