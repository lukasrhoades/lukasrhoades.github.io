# lukasrhoades.github.io

A personal site you travel through: deep space, a knowledge graph, and themed pages.
Vite + TypeScript + Three.js, hand-rolled CSS, no UI framework.

## Run

- `npm run dev` — dev server (http://localhost:5173)
- `npm run build` — typecheck (`tsc --noEmit`) + static build into `dist/` (+ `dist/404.html` for GitHub Pages SPA fallback)
- `npm run preview` — serve the production build locally
- `npm test` — build, serve the production build on port 5199, and run the headless Playwright harnesses in `scripts/*.mjs` (requires `npx playwright install chromium`); pass specific scripts to run a subset, e.g. `npm test -- verify-vin-demo.mjs`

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

## Content model

Content lives in your Obsidian vault (`/Users/lukas/webby`, configurable in
`content-config.json`) and in `content/` (the fixed site sections). Notes marked
`site: publish` become star systems; wiki-links and tags become graph edges and topics.
`npm run graph:build` validates the closed ontology and emits `data/graph.db`
(SQLite, content-addressed, deterministic, agent-queryable via `npm run graph:query`)
and `src/generated/graph.json`, which the site consumes. See `docs/AUTHORING.md`.

## Deploy

Pushing to `main` deploys to GitHub Pages via `.github/workflows/deploy.yml`
(repo `lukasrhoades/lukasrhoades.github.io`). CI builds from the committed
`content/published/` snapshot (your vault is synced into it by every local
`npm run graph:build`), so the deployed site always matches your last
published build.
