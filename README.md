# SNAKE MATCH-3: OVERGROWTH

**Play Live (Mobile & Desktop PWA):** https://henryayay.github.io/Snake-/

A fast-paced, mobile-first arcade web game combining classic `16 × 16` Snake tension with Match-3 belly digestion, permanent Gold Tail overgrowth, and 7-second Combo Streaks.

## Core Rules

- **16 × 16 Arena:** Tight grid tension accelerating smoothly from `145 ms/tick` down to `78 ms/tick`.
- **4 Colorblind-Friendly Apples:** Red (Diamond), Cyan (Circle), Lime (Triangle), Violet (Square) — always **2 random regular apples** active on the board.
- **Front-Loading Belly:** Eaten apples enter directly behind the snake's head.
- **3-into-1 Permanent Gold Tail:** A **1x Match-3** clears the matched belly segments and fuses them into **+1 permanent Gold Tail** scale at the tail.
- **7-Second Combo Streak:** Land another Match-3 before the 7-second bar expires to raise your Combo (`2x`, `3x`, `4x`...), earn quadratic bonus points (`150 × combo²`), and **shatter 1 permanent Gold Tail** scale on every `2x+` Combo.
- **Rainbow Apple (Wildcard):** Spawns every 2 Match-3 pops for 12 seconds (pauses when paused) and matches any color (`+25` pts).
- **Body-Only Graze:** Skim adjacent to non-neck body segments for `+5` pts (up to 4 grazes per apple eaten).

## Controls

- **Mobile Touch (Dual Steering):**
  - **Direct Swipe:** Drag anywhere on the board (`20px` threshold with instant anchor reset for single-finger L/U-turns).
  - **Slideable D-Pad:** Toggle on/off with `🎮` (saved to `localStorage`); glide your thumb across arrows without lifting.
- **Desktop Keyboard:** Arrow keys / `WASD` to steer (2-step directional input buffer), `Space` / `P` / `Esc` to pause, `Enter` / `R` to start or restart.

## Development

```bash
npm install
npm test        # Run Vitest unit tests
npm run dev     # Start local Vite dev server
npm run build   # Type-check and build production PWA bundle to dist/
npm run preview # Preview production build
```
