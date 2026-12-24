// One planet turns into the next: two liquids are stirred into each other.
// The flow is real, but computed beforehand (art/planet-swirl). planet-swirl.webp holds the dye of both changes as it lies when
// they begin, 24 moments of the stirring, that is where each drop came from and where it will end, and the light on each planet.
export const glass = { reach: '.7', turn: '-3.0826', steep: '40.' };

// Places are measured from the middle of the planet. Length 1 is its edge, y points up.
export const vertexBall = /* glsl */ `
  attribute vec2 aPosition;
  uniform vec2 uCover, uAnchor;
  uniform vec3 uDisc;
  uniform float uAspect, uFade;
  varying vec2 vBall, vSide;
  void main() {
    vBall = aPosition;
    // The side of the planet that the new colour has reached. The same for all corners, so no pixel has to work it out.
    float side = 1.5708 + 3.1416 * uFade;
    vSide = 1.2 * uFade * (1. - uFade) * vec2(cos(side), sin(side));
    vec2 uv = uDisc.xy + aPosition * uDisc.z / vec2(uAspect, 1.);
    gl_Position = vec4(((uv - uAnchor) / uCover + uAnchor) * 2. - 1., 0., 1.);
  }`;

const shared = /* glsl */ `
  precision highp float;
  varying vec2 vBall, vSide;
  uniform sampler2D uBefore, uAfter;
  uniform sampler2D uDye;   // red is how early the new liquid shows, green and blue how that changes to the right and up
  uniform vec3 uDiscs[2];   // middle and radius of both planets in their pictures
  uniform float uAspect, uFrom, uFade, uShow;

  float luma(vec3 c) { return sqrt(dot(c * c, vec3(.25, .65, .1))); }
  vec3 before(vec2 b) { return texture2D(uBefore, uDiscs[0].xy + b * uDiscs[0].z / vec2(uAspect, 1.)).rgb; }
  vec3 after(vec2 b) { return texture2D(uAfter, uDiscs[1].xy + b * uDiscs[1].z / vec2(uAspect, 1.)).rgb; }
  // Colours are mixed as light, or red and gold turn to mud where they meet.
  vec3 blend(vec3 a, vec3 b, float share) { return sqrt(mix(a * a, b * b, share)); }
  vec3 dye(vec2 p) { return texture2D(uDye, vec2(.25 + .5 * uFrom, .5) + p * vec2(.25, .5)).rgb; }

  // The space around the planet, and the ring. The new colour runs once around the orbit: it starts behind the planet,
  // passes the left end, then the front, and drags threads and drops of the old one along.
  vec3 around(vec2 b, vec3 old, vec3 new) {
    float lift = (b.y - .097 - .354 * b.x) / .24, wide = (b.x + .1) / 1.55;
    float share = smoothstep(0., 1., uFade + dot(b, vSide) / max(length(b), .001));
    float near = 1. - smoothstep(.2, .7, abs(length(vec2(wide, lift)) - 1.));
    if (near > 0.) {
      float way = fract(atan(lift, wide) / 6.2832 - .25), thread = dye(vec2(-.72 + .4 * way, .35 * lift)).r;
      share = mix(share, smoothstep(-.14, .14, mix(-.33, 1.33, uFade) - way + .34 * (thread - .5) - .14 * (luma(old) - .3)), near);
    }
    return blend(old, new, share);
  }`;

export const outside = shared + /* glsl */ `
  void main() { gl_FragColor = vec4(around(vBall, before(vBall), after(vBall)), 1.) * uShow; }`;

export const inside = /* glsl */ `
  #extension GL_OES_standard_derivatives : enable
  ${shared}
  uniform sampler2D uFlow;   // 24 moments, and the light on each planet
  uniform vec3 uTones[9];    // dark, middle and bright: of the first liquid, of what both become where they touch, of the second
  uniform float uTime;
  const float reach = ${glass.reach}, turn = ${glass.turn}, steep = ${glass.steep};

  vec4 tile(vec2 p, float n) { return texture2D(uFlow, (vec2(mod(n, 5.), 4. - floor(n / 5. + .01)) + p * .4925 + .5) / 5.); }
  vec2 rotate(vec2 p, float angle) { float c = cos(angle), s = sin(angle); return vec2(p.x * c - p.y * s, p.x * s + p.y * c); }
  // From the flat glass to the ball, whose edge shows more of the liquid in less room: the sine of a quarter turn.
  vec2 swell(vec2 p) { float q = dot(p, p); return p * (1.5708 + q * (-.64596 + q * (.07969 - q * .00468))); }
  vec3 weights(float x) { return vec3((1. - x) * (1. - x), 2. * x * (1. - x), x * x); }
  vec3 tones(float share, float light) {
    vec3 s = weights(share), l = weights(light);
    return mat3(uTones[0], uTones[1], uTones[2]) * l * s.x + mat3(uTones[3], uTones[4], uTones[5]) * l * s.y + mat3(uTones[6], uTones[7], uTones[8]) * l * s.z;
  }

  // Where the hop of the beer planet is: x runs along it from -1 to 1, y says how much of it is here.
  vec2 hop(vec2 b) {
    vec2 d = b - vec2(.65, -.45), at = vec2(d.x * .97 + d.y * .24, d.y * .97 - d.x * .24) / vec2(.27, .22);
    return vec2(at.x, 1. - smoothstep(.75, 1.15, length(at)));
  }

  void main() {
    vec2 b = vBall;
    float r = min(length(b), 1.), depth = sqrt(1. - r * r), middle = 4. * uFade * (1. - uFade);

    // Where the drop here came from, and where it will end.
    vec2 p = b / (1. + .5708 * depth);
    float q = dot(p, p), still = max(0., 1. - q), wind = turn * still * still * (1. + 2. * q);
    float at = clamp(uFade + .012 * middle * sin(uTime * .5), 0., 1.), n = min(floor(at * 23.), 22.);
    vec4 rest = (mix(tile(p, n), tile(p, n + 1.), at * 23. - n) - .5) * 2. * reach;
    vec2 was = rotate(p, wind * at) + rest.xy * at, will = rotate(p, wind * (at - 1.)) + rest.zw * (1. - at);

    // The new liquid grows out of the threads of its dye, until everything is new.
    vec3 here = dye(was);
    vec2 slope = (here.gb - .5) * steep, change = vec2(dot(slope, dFdx(was)), dot(slope, dFdy(was)));   // from one pixel to the next
    float soft = .27 + length(change), share = smoothstep(-soft, soft, mix(-soft, 1. + soft, uFade) - 1. + here.r);

    // The light stays where it is in the pictures. What else they show goes along with the liquid.
    vec3 one = uFrom < .5 ? vec3(1., 0., 0.) : vec3(0., 1., 0.), two = uFrom < .5 ? vec3(0., 1., 0.) : vec3(0., 0., 1.);
    vec3 lights = tile(p, 24.).rgb, ball = vec3(b, depth), sun = vec3(.62, .42, .66);
    float dim = dot(lights, one), bright = dot(lights, two), light = .5 * (mix(dim, bright, uFade) + dim * bright / (mix(bright, dim, uFade) + .001));
    vec2 exact = b - swell(p), from = swell(was) + exact, to = swell(will) + exact;   // a drop that has not moved is exactly in its place
    vec3 old = before(from), new = after(to);
    // The hop of the beer planet is not stirred in. The liquid beside it takes its place.
    float leaves = hop(uFrom < .5 ? to : from).y;
    if (leaves > 0.) {
      if (uFrom < .5) new = mix(new, after(to - vec2(.55, 0.)), leaves);
      else old = mix(old, before(from - vec2(.55, 0.)), leaves);
    }
    float oldLight = max(dot(tile(was, 24.).rgb, one), .05), newLight = max(dot(tile(will, 24.).rgb, two), .05);
    float detail = mix(luma(old) / oldLight, luma(new) / newLight, share);

    // Each thread is a fold with a bright and a dark side.
    vec2 fold = change / vec2(dFdx(b.x), dFdy(b.y));
    vec3 facing = normalize(ball - vec3(fold * .05 * middle / (1. + .05 * length(fold)), 0.));
    float shade = dot(facing, sun) - dot(ball, sun), gloss = max(0., dot(facing, vec3(.34, .23, .91)));
    gloss *= gloss; gloss *= gloss; gloss *= gloss; gloss *= gloss; gloss *= gloss;

    float key = light + middle * (.3 * light + .22 * dot(ball, sun) - .06);
    // Beer lets more light through than whiskey and wine.
    float clear = uFrom < .5 ? mix(.84, 1.24, share) : mix(1.48, .95, share);
    float tone = clamp(key * clear * mix(1., clamp(detail, .3, 2.2), .55) + .45 * shade, 0., 1.);
    vec3 seen = blend(old * clamp(key / oldLight, .4, 2.), new * clamp(key / newLight, .4, 2.), share);
    vec3 color = mix(seen, tones(share, tone) + .2 * gloss * gloss, .78 * smoothstep(.3, 1., middle));

    // The ring is in front, and so is the hop of the beer planet. Both are measured from the pictures.
    float line = abs(b.y + .13 - .36 * b.x - .045 * b.x * b.x);
    vec2 leaf = hop(b);
    if (line < .26 || leaf.y > 0. || r > .985) {
      vec3 first = before(b), second = after(b), front = around(b, first, second);
      float ring = max(1. - smoothstep(.1, .16, line), (1. - smoothstep(.14, .26, line)) * smoothstep(.35, .7, luma(front)));
      color = mix(color, front, ring);
      // The hop comes up out of the liquid from its left end on, and goes down again the same way.
      float up = uFrom < .5 ? smoothstep(.72, .97, uFade) : 1. - smoothstep(.03, .3, uFade);
      color = mix(color, uFrom < .5 ? second : first, leaf.y * smoothstep(-.5, .5, up * 3.2 - 1.6 - leaf.x));
      color = mix(color, front, smoothstep(.985, 1., r));
    }
    gl_FragColor = vec4(min(color, 1.), 1.) * uShow;
  }`;

// The picture keeps every value in a grey tile of its own. Four of them become one tile with four channels, twice as fine and
// rounded off by cubic curves: straight lines from cell to cell would show as teeth along the threads.
export const unpack = /* glsl */ `
  precision highp float;
  varying vec2 vScreen;
  uniform sampler2D uGlass;
  float cell(vec2 tile, vec2 p) {
    p = clamp(p, .5, 127.5) / 128.;
    return texture2D(uGlass, vec2((tile.x + p.x) / 8., (1664. - (tile.y + 1. - p.y) * 128.) / 2176.)).r;
  }
  float value(vec2 p, float n) {
    vec2 tile = vec2(mod(n, 8.), floor(n / 8. + .01)), i = floor(p - .5), f = p - .5 - i, g = 1. - f;
    vec2 w0 = g * g * g / 6., w1 = (4. - 6. * f * f + 3. * f * f * f) / 6., w3 = f * f * f / 6., low = w0 + w1;
    vec2 a = i - .5 + w1 / low, b = i + 1.5 + w3 / (1. - low);
    return mix(mix(cell(tile, b), cell(tile, vec2(a.x, b.y)), low.x), mix(cell(tile, vec2(b.x, a.y)), cell(tile, a), low.x), low.y);
  }
  void main() {
    vec2 grid = vScreen * 5., p = fract(grid) * 128.;
    float n = 4. * (5. * (4. - floor(grid.y)) + floor(grid.x));
    gl_FragColor = vec4(value(p, n), value(p, n + 1.), value(p, n + 2.), value(p, n + 3.));
  }`;

// The dye once more, with its slopes worked out beforehand: no pixel of the planet has to look three times.
export const slopes = /* glsl */ `
  precision highp float;
  varying vec2 vScreen;
  uniform sampler2D uGlass;
  float dye(vec2 p) { return texture2D(uGlass, vec2(p.x, (1664. + 512. * clamp(p.y, .001, .999)) / 2176.)).r; }
  void main() {
    vec2 x = vec2(.0029, 0.), y = vec2(0., .0058);   // three cells, in a glass that is two halves wide
    vec2 slope = vec2(dye(vScreen + x) - dye(vScreen - x), dye(vScreen + y) - dye(vScreen - y)) / .0232;
    gl_FragColor = vec4(dye(vScreen), .5 + slope / ${glass.steep}, 1.);
  }`;
