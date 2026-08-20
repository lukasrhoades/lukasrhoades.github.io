# lukasrhoades.github.io

A personal site you travel through: deep space, a knowledge graph, and themed pages.

- `npm run dev` — dev server
- `npm run build` — typecheck + static build (`dist/`)
- `npm run graph:build` — rebuild the SQLite knowledge graph from `content/`
- `npm run graph:query "…"` — recursive multi-hop recall over the graph (agent hook)

## Content

Content lives in `content/*.md`; each doc declares its nodes and links in front
matter. The graph build validates the closed ontology and emits
`data/graph.db` + `src/generated/graph.json` deterministically.
