# SNAKE+

**Play Live (Mobile & Desktop PWA):** https://henryayay.github.io/Snake-/

A minimalist retro arcade web game combining classic `16 × 16` Snake tension with front-loaded Match-3 belly digestion, permanent Gold Tail scales, and untimed 3-apple Combo Chains.

## Core Rules

- **16 × 16 Arena:** Tight grid tension accelerating smoothly from `155 ms/tick` down to `102 ms/tick`.
- **4 Colorblind-Friendly Apples:** Red (Diamond), Cyan (Circle), Lime (Triangle), Violet (Square) — always **2 random regular apples** active on the board.
- **Front-Loading Belly:** Eaten apples enter directly behind the snake's head.
- **3-into-1 Permanent Gold Tail:** A **1x Match-3** clears the matched belly segments and fuses them into **+1 permanent Gold Tail** scale at the tail.
- **Untimed Combo Chain (3-Apple Budget):** Land another Match-3 within **3 apples** (no countdown timer) to raise your Combo (`2x`, `3x`, `4x`...), earn quadratic bonus points (`150 × combo²`), and **shatter 1 permanent Gold Tail** scale on every `2x+` Combo.
- **Rainbow Apple (Wildcard):** Spawns every 2 Match-3 pops for 12 seconds (pauses when paused) and matches any color (`+25` pts).
- **Body-Only Graze:** Skim adjacent to non-neck body segments for `+5` pts (up to 4 grazes per apple eaten).

## Controls

- **Mobile Touch (Swipe + Auto-Drag):** Swipe anywhere on the screen. A quick flick-and-lift fires a single turn (ignoring curved lift-off during a brief grace window), while keeping your finger down lets you drag a second perpendicular turn for a 1-stroke U-turn and then locks until release so an accidental 3rd turn cannot curl into your body. Configurable with `LOW | MID | HIGH` sensitivity presets.
- **Desktop Keyboard:** Arrow keys / `WASD` to steer (2-step directional input buffer), `Space` / `P` / `Esc` to pause, `Enter` / `R` to start or restart.

## Development

```bash
npm install
npm test        # Run Vitest unit tests
npm run dev     # Start local Vite dev server
npm run build   # Type-check and build production PWA bundle to dist/
npm run preview # Preview production build
```
