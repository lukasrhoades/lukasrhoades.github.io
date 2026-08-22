# lukasrhoades.github.io

A personal site you travel through: deep space, a knowledge graph, and themed pages.
Vite + TypeScript + Three.js, hand-rolled CSS, no UI framework.

## Run

- `npm run dev` — dev server (http://localhost:5173)
- `npm run build` — typecheck (`tsc --noEmit`) + static build into `dist/` (+ `dist/404.html` for GitHub Pages SPA fallback)
- `npm run preview` — serve the production build locally
- `npm test` — headless Playwright harnesses in `scripts/*.mjs` (requires `npx playwright install chromium`)

## What's built

The site is a small galaxy. You arrive in a 3D starfield and look around with the cursor
(cursor position sets the pan rate — up is up, right is right, holding an edge keeps
turning; roll is cancelled). Content nodes are star systems on the knowledge graph:

- **Travel follows the graph** — you can only jump to a system one hop from where you are.
- **Star map** (HUD button) — a pannable/zoomable 2D graph map with search; jump anywhere from it.
- **⌘K** — a quick-jump search that teleports (no hyperspace).
- **Themed planet pages** — deep links like `/about`, `/writing`, `/vin` render directly.
- **Hyper space** only happens when you travel to the *next* system; leaving a planet is a quiet fade.

The galaxy is deterministic: node positions come from a seeded graph layout shared by the
3D space and the 2D map. Reduced-motion and no-WebGL degrade to static scenes.

## Content model (milestone 2 — not built yet)

The knowledge graph is currently hand-rolled in `src/core/data.ts` (`SYSTEMS` nodes with
`related` edges, themes, keywords). The plan is to move content to `content/*.md` with a
closed-ontology SQLite graph built at build time (deterministic, agent-queryable), and to
generate routes/search/star positions from it. Until then, edit `src/core/data.ts`.

## Deploy

The `main` branch deploys to GitHub Pages once a workflow is added (the repo remote is
`lukasrhoades/lukasrhoades.github.io`). Not deployed yet — the deploy workflow is a remaining step; do not promote the site publicly until real content replaces the placeholders.
