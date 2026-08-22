// Log-polar hyperspace field. Ported from the earlier iteration's design
// (stars on a jittered grid in log-polar space around a vanishing point) with
// the visual continuity problems fixed:
//   1. streaks could visually break — the old code clamped trail length to
//      1.85 cells against a 3-row search and used a strong comet falloff, so
//      long trails faded to nothing mid-streak. Now: 4-row search, cap 3.7,
//      gentler falloff, and the speed curve keeps trails well under the cap.
//   2. the field hollowed out around the vanishing point — per-cell thinning
//      and per-layer retirement rings left an empty disc. Now: a thinning
//      floor and a wider retirement band so the centre never empties.
//   3. harsh twinkle / magnitude variance read as "off" lighting. Now: softer
//      twinkle, a shallower magnitude curve, and colour pulled off the
//      extremes of the temperature ramp.
export const WARP_FRAG = `
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform float uSpeed;     // 0 = coasting, 1 = lightspeed
uniform float uTravel[5]; // per-layer travel, pre-wrapped on the host
uniform vec2 uCenter;     // vanishing point offset
uniform float uOpacity;   // crossfade for arrivals/returns
uniform float uStill;     // 1 = reduced motion

#define PI 3.14159265359
#define TAU 6.28318530718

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

vec3 starColour(float t) {
  vec3 cold = vec3(0.60, 0.75, 1.00);
  vec3 bone = vec3(0.96, 0.945, 0.905);
  vec3 warm = vec3(1.00, 0.70, 0.40);
  return t < 0.5 ? mix(cold, bone, t * 2.0) : mix(bone, warm, (t - 0.5) * 2.0);
}

vec3 starLayer(
  vec2 pa, float keepT, float na, float cellH, float travel,
  float streak, float core, float gain, float seed
) {
  streak = min(streak, 3.7);

  float r = max(length(pa), 1e-4);
  float a = atan(pa.y, pa.x);
  float dA = TAU / na;

  vec2 q = vec2((a + PI) / dA, (log(r) - travel) / cellH);
  float qiy = floor(q.y);

  vec3 acc = vec3(0.0);

  // A pixel at q.y can sit on the trail of a star whose head is anywhere in
  // [q.y, q.y + streak]; streak <= 3.7 -> four rows are exhaustive.
  for (int oy = 0; oy <= 3; oy++) {
    float row = qiy + float(oy);
    float qx = q.x - hash11(row * 1.37 + seed);
    float cxi = floor(qx);

    for (int ox = -1; ox <= 1; ox++) {
      float cx = cxi + float(ox);
      vec3 h = hash32(vec2(mod(cx, na), row) + seed);

      float sx = cx + h.x;
      float sy = row + h.y;

      float dx = qx - sx;
      dx -= na * floor(dx / na + 0.5);
      float dy = q.y - sy;

      float ex = dx * dA * r;
      float ey = dy * cellH * r;
      float len = streak * cellH * r;
      float eyc = clamp(ey, -len, 0.0);
      float sd = length(vec2(ex, ey - eyc));

      float x2 = (sd * sd) / (core * core);
      float lum = 1.0 / (1.0 + x2 * 4.0) + 0.10 / (1.0 + x2 * 0.55);

      // Magnitude: a few bright, many faint; shallow curve keeps the field
      // from turning into noise at the dim end.
      float hz = h.z * h.z;
      float mag = pow(hz, 0.85) * step(hash11(cx * 3.71 + row * 7.13 + seed + 5.0), keepT);

      // Twinkle only at rest, softly, never under reduced motion.
      float tw = 1.0 +
        0.22 * sin(uTime * (0.5 + h.x * 1.7) + h.y * TAU) * (1.0 - uSpeed) * (1.0 - uStill);
      mag *= tw;

      float u = len > 1e-6 ? clamp(-eyc / len, 0.0, 1.0) : 0.0;

      // Comet falloff, gentler than before so long trails stay visible end
      // to end instead of dissolving mid-streak.
      lum *= 1.0 - 0.58 * u * u;

      // Colour temperature, pulled off the ramp extremes so nothing reads as
      // a saturated star.
      vec3 col = starColour(0.12 + 0.76 * fract(h.x * 7.13 + h.y * 3.71));

      // Relativistic dispersion: warm leading edge, cold trailing edge.
      vec3 shift = mix(vec3(1.22, 0.84, 0.56), vec3(0.68, 0.84, 1.24), u);
      col *= mix(vec3(1.0), shift, uSpeed * 0.9);

      acc += col * (lum * mag);
    }
  }

  acc *= gain / (1.0 + streak * 0.42);

  // Retirement band: a layer's cells shrink to sub-star width near the
  // vanishing point. Wide smoothstep band, no hard ring.
  acc *= smoothstep(core * 0.35, core * 1.6, dA * r);

  return acc;
}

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
  vec2 pa = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y - uCenter;
  float r = length(pa);

  vec3 col = vec3(0.0235, 0.0275, 0.0431);

  // ---- dust lane ----------------------------------------------------------
  {
    float ca = cos(-0.42), sa = sin(-0.42);
    vec2 dp = mat2(ca, -sa, sa, ca) * pa;
    dp.y *= 2.4;

    vec2 drift = vec2(uTime * 0.0045 * (1.0 - uStill), 0.0);
    float n = fbm(dp * 2.5 + drift);

    if (uSpeed > 0.01) {
      vec2 dir = r > 1e-4 ? pa / r : vec2(0.0);
      float ca2 = cos(-0.42), sa2 = sin(-0.42);
      vec2 sm = mat2(ca2, -sa2, sa2, ca2) * (dir * uSpeed * 0.20);
      sm.y *= 2.4;
      n = mix(n, fbm((dp - sm) * 2.5 + drift), 0.55);
    }

    n = smoothstep(0.32, 0.92, n);
    float band = exp(-dp.y * dp.y * 1.15);

    vec3 warm = vec3(0.36, 0.24, 0.15);
    vec3 cold = vec3(0.10, 0.15, 0.26);
    vec3 tint = mix(cold, warm, exp(-r * r * 2.2));

    col += tint * (n * band * 0.115);
  }

  // ---- stars --------------------------------------------------------------
  float sp = uSpeed;
  float boost = sp * sp * (3.0 - 2.0 * sp); // smoothstep on speed

  // Thinning with a floor: density still gathers toward the convergence
  // point, but the centre never empties into a hollow disc.
  float keepT = clamp(pow(r, 1.15) * 1.06, 0.35, 1.0);

#ifdef LOW_POWER
  col += starLayer(pa, keepT, 28.0, 0.80, uTravel[0], 0.004 + boost * 1.9, 0.0048, 2.30, 0.0);
  col += starLayer(pa, keepT, 96.0, 0.50, uTravel[1], 0.004 + boost * 1.8, 0.0028, 1.85, 91.0);
  col += starLayer(pa, keepT, 320.0, 0.30, uTravel[2], 0.004 + boost * 1.6, 0.0014, 1.55, 211.0);
#else
  col += starLayer(pa, keepT, 28.0, 0.80, uTravel[0], 0.004 + boost * 1.95, 0.0048, 2.30, 0.0);
  col += starLayer(pa, keepT, 64.0, 0.58, uTravel[1], 0.004 + boost * 1.9, 0.0034, 2.00, 37.0);
  col += starLayer(pa, keepT, 128.0, 0.44, uTravel[2], 0.004 + boost * 1.8, 0.0024, 1.78, 91.0);
  col += starLayer(pa, keepT, 256.0, 0.33, uTravel[3], 0.004 + boost * 1.7, 0.0017, 1.60, 143.0);
  col += starLayer(pa, keepT, 512.0, 0.26, uTravel[4], 0.004 + boost * 1.6, 0.0012, 1.42, 211.0);
#endif

  // ---- vanishing point ----------------------------------------------------
  {
    float d1 = 1.0 / (1.0 + r * r * 2400.0);
    float d2 = 1.0 / (1.0 + r * r * 260.0);
    float d3 = 1.0 / (1.0 + r * r * 30.0);
    col += vec3(1.00, 0.88, 0.70) * d1 * (0.030 + boost * 0.5);
    col += vec3(0.96, 0.93, 0.90) * d2 * (0.012 + boost * 0.34);
    col += vec3(0.50, 0.62, 0.88) * d3 * (0.004 + boost * 0.1);
  }

  // ---- grade --------------------------------------------------------------
  vec2 uv = gl_FragCoord.xy / uRes;
  float vig = smoothstep(1.30, 0.34, length((uv - 0.5) * vec2(1.08, 1.0)));
  col *= mix(0.52, 1.0, vig);
  col = max(col, vec3(0.0235, 0.0275, 0.0431) * 0.92);

  // Fine dither, quiet enough to not shimmer the faint trail tails.
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 71.3) - 0.5) / 510.0;

  gl_FragColor = vec4(clamp(col * uOpacity, 0.0, 1.0), 1.0);
}
`;
