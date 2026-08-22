# Authoring — how content becomes the galaxy

You write in your Obsidian vault (`/Users/lukas/webby`). A note becomes part of
the site when its frontmatter carries the publish flag:

```yaml
---
site: publish
---
``

Everything else in the vault — drafts, private notes, daily notes — is never
touched by the site.

## The four kinds of content

| type | what it is | becomes |
|---|---|---|
| `note` | a Substack-style short post | a small star under Writing |
| `essay` | long-form writing | a star under Writing |
| `project` | a case study | a star under Projects |
| `section` | site pages (About/Resume/…) | the section stars — these live in `content/`, not the vault |

## Frontmatter

```yaml
---
site: publish
id: my-post            # stable id; used in URLs and the graph identity
type: note             # note | essay | project
title: My Post
summary: One or two sentences — shown on the star map and in search.
tags: [systems, tools] # become topics (subject clustering)
date: 2026-08-22       # optional — stored, not displayed (for now)
# project only:
repo: https://github.com/lukasrhoades/vin
---
```

Defaults you can leave out: the slug is `/writing/<id>` for notes/essays and
`/<id>` for projects (override with `slug:`), themes are derived from type
(override with `theme: dusk|forge|home|formal`), and `size` controls how
prominent the star is (override with a number around 0.012–0.05).

## Graph edges, for free

- **`[[Wiki-links]]` in the body become `related_to` edges** — the linked
  note becomes one of the "nearest star systems" you can jump to from this one.
  Link to another published note's `id` or title.
- **`#tags`** (frontmatter or inline) become `about` edges to topics —
  they drive subject clustering. Same subject on two notes = one visible
  cluster.
- Every note/essay/project is automatically `part_of` its section (Writing
  or Projects).

## Build & preview

```
npm run graph:build    # rebuild data/graph.db + src/generated/graph.json
npm run dev            # live site (http://localhost:5173)
npm run build          # graph + typecheck + production build
npm run graph:query "vin"            # recursive recall over the graph
npm run graph:query --path vin hub   # shortest path between two notes
```

The build is deterministic: the same vault produces the same galaxy, every
time. It fails loudly if a published note breaks the closed ontology (missing
type/title/summary, unknown type, duplicate slugs), so a mistake never ships
silently.

## The graph itself

`data/graph.db` is a plain SQLite store following the closed-ontology pattern
(`entities`, `relations`, `aliases`; content-addressed `uuid5(type+id)`
identity). Agents can query it directly, or through
`npm run graph:query` — multi-hop facts are walked in SQL, no model calls.
