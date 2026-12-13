# WS1 — Tokens, scale and lint

## Scope
Make DESIGN.md §5 and §6 the only source of colour, type size, spacing and radius, and add a check that keeps it that way. Mechanical migration of every existing literal. No layout or behaviour changes beyond the colour roles.

## Design
- `src/lib/ui/tokens.css` gains:
  - colour roles: `--effort` (warm amber, around `#f5b54a`; pick a value with ≥3:1 against `--bg-base` and clearly distinct from `--accent` for colour-blind users, e.g. check with a deuteranopia simulation), `--attention` (soft red, around `#f2777a`, ≥4.5:1 as text on `--bg-base`), `--scrim` (replaces the `#000a` literal).
  - type: `--type-caption` 13, `--type-secondary` 15, `--type-body` 17, `--type-title-3` 22, `--type-title-2` 28, `--type-title-1` 34, `--type-metric` 44, `--type-hero` 80, `--type-input` 16.
  - space: `--space-1` 4 … `--space-12` 48 on the 4 px grid (names are the implementer's call; document them in the PR).
  - radius: `--radius-sm` 8, `--radius-md` 12, `--radius-lg` 16 (keep `--radius` as an alias or migrate it), `--radius-pill` 999.
- Map today's 16 sizes onto the 8 roles. Off-scale sizes (12, 14, 16-not-input, 20, 24, 30, 36, 72) move to the nearest role by **meaning**, not by pixel distance: e.g. the 36 px rest timer is `--type-metric`, the 72 px interval timer is `--type-hero`, the 14 px meta values become caption or secondary depending on role. List each mapping in the PR.
- The hard dot (`HardDot.svelte`, the grid's `.dot`, the plan key) uses `--effort`. Nothing else changes colour in this chunk.
- Radius never exceeds half its shape's height: the 30 px desktop grid cell uses `--radius-md` or smaller, not 16.
- **Check**: a policy script (e.g. `scripts/check-tokens.ts`, added to `pnpm policy`) that scans `<style>` blocks of `.svelte` files and any `.css` other than `tokens.css`, and fails on: hex/rgb/hsl colour literals, `font-size` with a px/rem literal, `border-radius` with a px literal other than `0` and `50%`. Exceptions need an inline `/* token-exempt: <why> */` on the same line. Its own spec proves each rule fires.

## Acceptance criteria
1. `pnpm policy` runs the token check and passes on the branch; adding `color: #fff` to any component makes it fail with a file:line message.
2. `grep -rhoE 'font-size: *[0-9]+px' src --include=*.svelte` returns nothing (inputs use the token).
3. No colour literal exists outside `tokens.css` (exempted lines listed in the PR, if any).
4. Hard dots render in `--effort` on Week, Today blocks and the desktop grid and key; screenshots at 390 and 1440 show it.
5. Every other screen is visually unchanged apart from the size remaps listed in the PR. Before/after screenshots of Today, Week, a set step, Progress and the desktop plan at 390 and 1440.
6. CI green.

## Files
`src/lib/ui/tokens.css`, every `.svelte` with literals (mechanical), `scripts/check-tokens.ts` + spec, `package.json` (policy).

## Risks
- Touching every component creates conflicts for later chunks: that is why WS1 is serial and first.
- e2e screenshot or layout assertions tied to exact sizes may move. Rewrite them under the trailer.
