# lukasrhoades.github.io

Personal site for Lukas Rhoades — a small galaxy you travel through.

Live at **https://lukasrhoades.github.io**

The landing page is deep space with a hand-written WebGL warp field; press and
hold anywhere to accelerate to lightspeed. Below it, a star chart plots the four
destinations. The chart is a way to look at the site, never the only way to move
through it: every destination has a plain URL, a persistent text navigation sits
on every page, and ⌘K opens a command palette.

## Running it

```sh
npm install
npm run dev      # http://localhost:4321
npm run build    # static output to dist/
npm run preview  # serve dist/
npm run check    # astro check (types + templates)
```

Node 20 or newer.

## Deploying

Pushing to `main` builds and publishes to GitHub Pages via
`.github/workflows/deploy.yml`. The repository's Pages source must be set to
**GitHub Actions** (`build_type: workflow`), not the legacy branch deploy.

## How it is put together

```
src/
  data/destinations.ts   One source of truth for the four destinations. The
                         nav, the star chart, the command palette and every
                         page header read from it, so a destination can never
                         exist in one navigation surface and not another.
  shaders/               Hand-written GLSL. warp.frag.glsl is the centrepiece.
  scripts/warp.ts        The WebGL host: resolution budget, throttle spring,
                         adaptive quality, lifecycle.
  styles/tokens.css      Design tokens. Colour, type, space, motion. Nothing
                         else in the codebase declares a raw hex or easing.
  styles/base.css        Reset and shared typographic primitives.
  styles/page.css        The shared destination-page layout.
  components/            Astro components; CSS is scoped to each.
  layouts/Base.astro     Document shell, meta, nav, palette, atmosphere.
```

### The warp field

Stars live on a jittered grid in **log-polar space** around the vanishing point.
That single choice does most of the work:

- Travelling toward the vanishing point is a uniform translation in log-radius,
  so animating the field is one addition per layer.
- A motion streak is a fixed-length segment in that space, which maps back to
  the screen short near the centre and long at the edges — what warp actually
  looks like.
- The neighbourhood search is exactly nine cells per layer.

What it costs, and how that is paid for: a fixed grid in log-polar packs stars
as 1/r², so a naive implementation clumps at the vanishing point until its rings
merge into solid arcs — a rosette. Two things prevent it. Cells are thinned per
pixel with probability r^1.15, and the layers form an **octave ladder** where
angular density doubles as star size falls, so each layer covers its own band of
the frame and retires before its cells get narrower than its own stars.

There is no 3D library. With no scene graph, there would be nothing for one to
manage: the whole scene is one fragment shader on a fullscreen triangle.

### Degrading

| Condition | Behaviour |
| --- | --- |
| No JavaScript | Every page renders in full. The landing shows a composed CSS gradient. |
| No WebGL, or the program fails to link | Same composed gradient; the canvas removes itself. |
| `prefers-reduced-motion` | One still frame, no loop, no twinkle, no drift. The throttle is not shown. |
| Device cannot keep up | Resolution steps down; if the floor is still slow the scene retires to the gradient. |

Shader linking never blocks the boot task — the program is polled through
`KHR_parallel_shader_compile` rather than by reading `LINK_STATUS`, which is
what made the difference between a Lighthouse performance score of 72 and 100.
Where that extension is missing there is no flag to poll, so the one
`LINK_STATUS` read is deferred past first paint and a further wait, leaving the
driver to compile in the background before the thread ever asks.

## Measurements

Run against the production build, mid-tier mobile profile, simulated throttling:

| Page | Perf | A11y | Best practices | SEO | LCP | TBT | CLS |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | 100 | 100 | 100 | 100 | 1.5 s | 0 ms | 0 |
| `/work` | 100 | 100 | 100 | 100 | 1.4 s | 0 ms | 0 |
| `/writing` | 100 | 100 | 100 | 100 | 1.4 s | 0 ms | 0 |
| `/about` | 100 | 100 | 100 | 100 | 1.4 s | 0 ms | 0.001 |
| `/resume` | 100 | 100 | 100 | 100 | 1.4 s | 0 ms | 0 |

Contrast is verified by measurement rather than assumption: a harness walks
every text node, takes its line boxes from `Range.getClientRects()`, hides all
glyphs, screenshots what is actually behind them, and computes WCAG ratios
against those pixels. Every text run on every page clears AA. That method found
three real failures a nominal-background calculation would have missed, all
caused by the live scene or the page atmosphere sitting behind quiet text — see
the notes on the colour ramp in `src/styles/tokens.css`.
