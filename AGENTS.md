# Project agent memory

This file is the project's committed home for project-intrinsic agent knowledge: build, test, release, architecture, and sharp-edge notes that should travel with the code.

Start with `README.md` — it covers layout, commands, the warp-field technique, and the degradation matrix. Only what is *not* obvious from the code lives here.

## Non-negotiables for this site

- **No human figure, anywhere.** Landscape and atmosphere carry the "wanderer above the sea of fog" feeling. The visitor is the wanderer; drawing one takes that role from them. Binding, not stylistic.
- **The spatial metaphor is never the only way in.** Every destination keeps a plain URL that renders when deep-linked with no travel animation, the text nav stays on every page, and ⌘K reaches everything. Content reachable *only* through the star chart is a defect.
- **No component kit and no 3D/animation library.** Hand-rolled CSS on the token layer; raw WebGL on a fullscreen triangle. Adding Tailwind, Three.js, or similar undoes the point of the site.
- Add a destination by editing `src/data/destinations.ts` and nothing else — nav, chart, palette and page headers all derive from it.

## Sharp edges

- **Never read `LINK_STATUS`/`COMPILE_STATUS` synchronously after starting a shader compile.** Doing so blocks the main thread until the driver finishes; for this fragment shader that measured as a single 2,145 ms long task and dropped Lighthouse performance to 72. `src/scripts/warp.ts` polls `KHR_parallel_shader_compile` instead and scores 100.
- **A fixed grid in log-polar space packs stars as 1/r².** Left alone it clumps at the vanishing point until rings merge into solid arcs — the field renders as a rosette, not a starfield. Two mechanisms in `warp.frag.glsl` prevent it (per-pixel thinning at probability r^1.15, and the octave ladder of layers). Changing layer densities or star sizes without keeping the ladder's relationship intact will bring the rosette back; check the centre of the frame at 3-4x zoom after any such edit.
- **Text sits over a live shader or a tinted atmosphere, never a flat colour.** A colour chosen for 4.5:1 against `--c-void` will fail in practice. The ramp in `src/styles/tokens.css` is budgeted against the brightest background the site paints, and the page atmosphere in `Base.astro` is deliberately dim to keep that budget. Verify by sampling rendered pixels, not by computing against a nominal background.
- **`animation-fill-mode: both` on an entrance animation permanently outranks later rules for the animated property.** The star chart's hover-dim silently did nothing until the entrances switched to `backwards`.
- When screenshotting through a browser tool, confirm the served bundle hash matches `dist/` before trusting the image; navigating to an unchanged URL can no-op and serve a cached build.

## Deploy

GitHub Pages must stay on `build_type: workflow` (Actions), not the legacy branch deploy, or `.github/workflows/deploy.yml` publishes nothing. Check with `gh api repos/lukasrhoades/lukasrhoades.github.io/pages`.

## Maintaining this file

Keep this file for knowledge useful to almost every future agent session in this project.
Do not repeat what the codebase already shows; point to the authoritative file or command instead.
Prefer rewriting or pruning existing entries over appending new ones.
When updating this file, preserve this bar for all agents and keep entries concise.
