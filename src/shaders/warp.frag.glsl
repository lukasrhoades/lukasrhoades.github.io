// =============================================================================
// Warp field
// -----------------------------------------------------------------------------
// A hyperspace star field on a single fullscreen triangle.
//
// The technique: stars live on a jittered grid in LOG-POLAR space around the
// vanishing point. That choice does all the work.
//
//   * A distant star is a direction, not a position, so anchoring stars to an
//     angle is physically the right model.
//   * Travel toward the vanishing point makes a star's apparent radius grow
//     exponentially. In log-radius that is a plain uniform translation, so
//     animating the field is one addition, and a 3x3 neighbourhood search is
//     exact rather than approximate.
//   * A motion streak becomes a fixed-length segment in log-polar space. Mapped
//     back to the screen it is short near the vanishing point and long at the
//     edges — which is what warp actually looks like, and what field-of-dots
//     starfields get wrong.
//
// What log-polar costs, and how it is paid for: a fixed grid in that space
// packs stars as 1/r^2, so a single layer clumps at the vanishing point until
// its rings collapse into solid arcs. Two things fix it. Cells are thinned per
// pixel with probability r^1.15, and the layers form an OCTAVE LADDER — angular
// density doubles as star size falls — so each one covers a different band of
// the frame and retires before its own cells get narrower than its own stars.
//
// Stars carry a colour temperature; under acceleration each streak is tinted
// along its length — warm at the leading edge, cold at the trailing edge —
// which reads as relativistic dispersion and keeps the palette
// warm-against-cold at speed.
// =============================================================================

precision highp float;

uniform vec2 uRes; // drawing-buffer size, px
uniform float uTime; // seconds since start
uniform float uSpeed; // 0 = coasting, 1 = lightspeed
uniform float uTravel[5]; // per-layer travel in log-radius units, pre-parallaxed
                          // and pre-wrapped on the host so it stays exact in fp32
uniform vec2 uCenter; // vanishing point, in the same space as `pa`
uniform float uDust; // nebula opacity, dropped as the page scrolls away
uniform float uStill; // 1 = reduced motion: no twinkle, no drift

#define PI 3.14159265359
#define TAU 6.28318530718

// Dave Hoskins' hash. Three uncorrelated values from one 2D cell id.
vec3 hash32(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

// Colour temperature ramp: cold blue-white through bone to spice amber. The
// same warm/cold axis the CSS palette is built on.
vec3 starColour(float t) {
  vec3 cold = vec3(0.60, 0.75, 1.00);
  vec3 bone = vec3(0.96, 0.945, 0.905);
  vec3 warm = vec3(1.00, 0.70, 0.40);
  return t < 0.5 ? mix(cold, bone, t * 2.0) : mix(bone, warm, (t - 0.5) * 2.0);
}

// -----------------------------------------------------------------------------
// One star layer.
//
// pa      position relative to the vanishing point, normalised so the viewport
//         is 1.0 tall
// na      angular cells around the full turn — sets angular density
// cellH    radial cell height in log-radius. Cells are deliberately NOT square:
//         many thin angular divisions give density, tall radial cells give
//         streaks room to run. The two knobs are independent because of it.
// travel  this layer's accumulated travel, in log-radius units
// streak  streak length in cells; clamped to 1.85 so the 3-row search below is
//         exhaustive rather than approximate
// core    star core radius in screen units
// gain    layer brightness
// seed    decorrelates the layers
// -----------------------------------------------------------------------------
vec3 starLayer(
  vec2 pa,
  float keepT,
  float na,
  float cellH,
  float travel,
  float streak,
  float core,
  float gain,
  float seed
) {
  streak = min(streak, 1.85);

  float r = max(length(pa), 1e-4);
  float a = atan(pa.y, pa.x);
  float dA = TAU / na;

  // x: angle, wrapping at `na`. y: log radius, translated by travel so the
  // field flows outward from the vanishing point.
  vec2 q = vec2((a + PI) / dA, (log(r) - travel) / cellH);
  float qiy = floor(q.y);

  vec3 acc = vec3(0.0);

  // A pixel at q.y can be on the trail of a star whose head sits anywhere in
  // [q.y, q.y + streak]. With streak <= 1.85 that is covered by three rows.
  for (int oy = 0; oy <= 2; oy++) {
    float row = qiy + float(oy);

    // Rotate every ring by a random fraction of a cell. Without this the rings
    // stay in phase with each other and the eye assembles them into spokes.
    float qx = q.x - hash11(row * 1.37 + seed);
    float cxi = floor(qx);

    for (int ox = -1; ox <= 1; ox++) {
      float cx = cxi + float(ox);

      // Hash on the angularly-wrapped id so the seam at a = +/-PI is invisible.
      vec3 h = hash32(vec2(mod(cx, na), row) + seed);

      // Star head, jittered inside its cell.
      float sx = cx + h.x;
      float sy = row + h.y;

      // Shortest angular offset, accounting for the wrap.
      float dx = qx - sx;
      dx -= na * floor(dx / na + 0.5);
      float dy = q.y - sy;

      // Into screen units. Angular and radial scales differ, so this is done
      // per axis rather than with a single conformal factor.
      float ex = dx * dA * r;
      float ey = dy * cellH * r;
      float len = streak * cellH * r;
      float eyc = clamp(ey, -len, 0.0);
      float sd = length(vec2(ex, ey - eyc));

      // Two lobes: a tight core and a soft halo. Cheaper than exp(), and it
      // gives a star some bloom without a blur pass. The halo is kept narrow on
      // purpose — a wide one overlaps its neighbours in the ring and the layer
      // starts to glow as a continuous band instead of as points.
      float x2 = (sd * sd) / (core * core);
      float lum = 1.0 / (1.0 + x2 * 4.0) + 0.10 / (1.0 + x2 * 0.55);

      // Magnitude distribution. A real sky is a few bright stars and a great
      // many that are barely there; a flat distribution reads as noise.
      float hz = h.z * h.z;
      float mag = hz * hz * step(hash11(cx * 3.71 + row * 7.13 + seed + 5.0), keepT);

      // Twinkle only while coasting, and never under reduced motion.
      float tw = 1.0 +
        0.30 *
          sin(uTime * (0.5 + h.x * 1.7) + h.y * TAU) *
          (1.0 - uSpeed) *
          (1.0 - uStill);
      mag *= tw;

      // Position along the trail: 0 at the leading edge, 1 at the tail.
      float u = len > 1e-6 ? clamp(-eyc / len, 0.0, 1.0) : 0.0;

      // Comet falloff — the head carries the light.
      lum *= 1.0 - 0.82 * u * u;

      vec3 col = starColour(fract(h.x * 7.13 + h.y * 3.71));

      // Relativistic dispersion: leading edge shifts warm, trailing edge cold.
      vec3 shift = mix(vec3(1.22, 0.84, 0.56), vec3(0.68, 0.84, 1.24), u);
      col *= mix(vec3(1.0), shift, uSpeed * 0.9);

      acc += col * (lum * mag);
    }
  }

  // Spreading a star over a longer trail should not make the frame hotter.
  acc *= gain / (1.0 + streak * 0.42);

  // The one rule that keeps this from turning into a rosette.
  //
  // A grid in log-polar packs stars as 1/r^2, so somewhere inside every layer
  // there is a radius where one angular cell is narrower than a star. Past it,
  // every pixel in a ring has a star sitting inside its core, and the ring
  // stops reading as points and starts reading as a solid arc.
  //
  // So each layer retires at its own radius, set by its own cell width against
  // its own star size. The layers are an octave ladder: coarse cells with small
  // stars survive right up to the vanishing point, fine dense layers only exist
  // further out. Physically that is also correct — near the point of
  // convergence you should see only the smallest, most distant stars.
  //
  // The threshold can sit this low because the thinning above has already
  // widened the spacing between surviving stars by more than an order of
  // magnitude. This is the backstop, not the mechanism.
  acc *= smoothstep(core * 0.6, core * 1.3, dA * r);

  return acc;
}

// -----------------------------------------------------------------------------
// Dust
// -----------------------------------------------------------------------------

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// One fewer octave on low-power devices; at this contrast the fourth octave is
// nearly invisible anyway.
#ifdef LOW_POWER
  #define FBM_OCTAVES 3
#else
  #define FBM_OCTAVES 4
#endif

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < FBM_OCTAVES; i++) {
    v += amp * vnoise(p);
    p = rot * p * 2.03;
    amp *= 0.5;
  }
  return v;
}

void main() {
  // Normalised so the viewport is 1.0 tall and the aspect ratio is honest.
  vec2 pa = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y - uCenter;
  float r = length(pa);

  // Start from the exact page ground so the canvas edge is invisible.
  vec3 col = vec3(0.0235, 0.0275, 0.0431);

  // ---- Dust ---------------------------------------------------------------
  // Not a nebula. A faint oriented band, like a dust lane — it gives the void
  // an axis and a sense of depth without ever becoming a colour field.
  {
    float ca = cos(-0.42), sa = sin(-0.42);
    vec2 dp = mat2(ca, -sa, sa, ca) * pa;
    dp.y *= 2.4;

    vec2 drift = vec2(uTime * 0.0045 * (1.0 - uStill), 0.0);
    float n = fbm(dp * 2.5 + drift);

    // Under acceleration the dust smears radially, like everything else.
    if (uSpeed > 0.01) {
      vec2 dir = r > 1e-4 ? pa / r : vec2(0.0);
      float ca2 = cos(-0.42), sa2 = sin(-0.42);
      vec2 sm = mat2(ca2, -sa2, sa2, ca2) * (dir * uSpeed * 0.20);
      sm.y *= 2.4;
      n = mix(n, fbm((dp - sm) * 2.5 + drift), 0.55);
    }

    n = smoothstep(0.32, 0.92, n);
    float band = exp(-dp.y * dp.y * 1.15);

    // Warm toward the vanishing point, cold out at the edges.
    vec3 warm = vec3(0.36, 0.24, 0.15);
    vec3 cold = vec3(0.10, 0.15, 0.26);
    vec3 tint = mix(cold, warm, exp(-r * r * 2.2));

    col += tint * (n * band * 0.115 * uDust);
  }

  // ---- Stars --------------------------------------------------------------
  // An octave ladder: angular density doubles as star size falls, so each rung
  // covers a different band of the frame and the total density comes out close
  // to flat. The coarse rung reaches the vanishing point; the fine rungs live
  // out at the edges. Parallax is keyed to star size, so the big ones are also
  // the fast ones. Phones run the same ladder with three rungs instead of five.
  float sp = uSpeed;
  float boost = sp * sp * (3.0 - 2.0 * sp); // smoothstep on speed

  // Thinning threshold. Cells in log-polar pack as 1/r^2, so left alone every
  // layer piles into a clump around the vanishing point and leaves the corners
  // empty. Keeping a cell's star with probability r^1.15 pulls that back to
  // r^-0.85: still visibly denser ahead, which is the depth cue worth having,
  // without the clump — the field still gathers toward the point of
  // convergence, which is the whole reason to be looking that way. One pow()
  // for the whole ladder.
  float keepT = min(pow(r, 1.15) * 1.06, 1.0);

  // At rest the streak has to be a small fraction of a star's own core or the
  // field reads as a shower of dashes instead of a sky. `boost` is what turns
  // points into streaks; the base value only keeps them from being perfectly
  // static.
#ifdef LOW_POWER
  col += starLayer(pa, keepT, 28.0, 0.80, uTravel[0], 0.004 + boost * 1.75, 0.0048, 2.30, 0.0);
  col += starLayer(pa, keepT, 96.0, 0.50, uTravel[1], 0.004 + boost * 1.65, 0.0028, 1.85, 91.0);
  col += starLayer(pa, keepT, 320.0, 0.30, uTravel[2], 0.003 + boost * 1.45, 0.0014, 1.55, 211.0);
#else
  col += starLayer(pa, keepT, 28.0, 0.80, uTravel[0], 0.004 + boost * 1.80, 0.0048, 2.30, 0.0);
  col += starLayer(pa, keepT, 64.0, 0.58, uTravel[1], 0.004 + boost * 1.75, 0.0034, 2.00, 37.0);
  col += starLayer(pa, keepT, 128.0, 0.44, uTravel[2], 0.004 + boost * 1.65, 0.0024, 1.78, 91.0);
  col += starLayer(pa, keepT, 256.0, 0.33, uTravel[3], 0.003 + boost * 1.52, 0.0017, 1.60, 143.0);
  col += starLayer(pa, keepT, 512.0, 0.26, uTravel[4], 0.003 + boost * 1.40, 0.0012, 1.42, 211.0);
#endif

  // ---- Vanishing point ----------------------------------------------------
  // Three falloffs rather than one. A single lobe bright enough to matter at
  // speed clips into a hard white disc; stacking a hot core, an inner bloom and
  // a cold outer halo gives it a gradient to bloom along. At rest they add up
  // to a small warm point — a sun somewhere ahead — instead of a grey smudge.
  {
    float d1 = 1.0 / (1.0 + r * r * 2400.0);
    float d2 = 1.0 / (1.0 + r * r * 260.0);
    float d3 = 1.0 / (1.0 + r * r * 30.0);
    col += vec3(1.00, 0.88, 0.70) * d1 * (0.030 + boost * 0.55);
    col += vec3(0.96, 0.93, 0.90) * d2 * (0.012 + boost * 0.38);
    col += vec3(0.50, 0.62, 0.88) * d3 * (0.004 + boost * 0.11);
  }

  // ---- Grade --------------------------------------------------------------
  vec2 uv = gl_FragCoord.xy / uRes;
  float vig = smoothstep(1.30, 0.34, length((uv - 0.5) * vec2(1.08, 1.0)));
  col *= mix(0.52, 1.0, vig);

  // Keep the exact ground colour at the corners so the vignette never crushes
  // the page background to a different black than the CSS around it.
  col = max(col, vec3(0.0235, 0.0275, 0.0431) * 0.92);

  // Ordered-ish dither. Essential: without it, a dark gradient this subtle
  // bands visibly on 8-bit displays.
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 71.3) - 0.5) / 255.0;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
