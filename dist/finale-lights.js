// Draws the shop at night with its lights on or off, on a transparent canvas above the finished picture. A light that is off
// is covered by the dark shop. With all of them on nothing lies on the picture, and only what still moves is drawn.
import { between, clamp, createLoop, machine, refused, unpack } from './voyage.js';
import { picture, translated } from './orbit.js';

// The two pictures: their edges in widths of the shop (roof line at 0), how the planet sits in them, and the part that changes.
const FRAMES = {
  tall: { edges: [-.5, -.86, .5, 1.2], planet: [0, -.11, .51, -.131], part: [-.5, -.6, .5, 1.06] },
  wide: { edges: [-1.5, -.8, 1.5, 1.06], planet: [0, -.088, .4675, -.017], part: [-.855, -.545, .855, 1.06] },
};
const vertex = `#version 300 es
  in vec2 aPoint;
  void main() { gl_Position = vec4(aPoint, 0., 1.); }`;
const common = `#version 300 es
  precision highp float;
  uniform sampler2D uPicture;
  uniform vec4 uPlace, uEdges;   // the lower left corner of the canvas and the size of its pixels, the edges of the picture
  uniform float uSmall, uTime, uLife;
  vec2 place() { return uPlace.xy + gl_FragCoord.xy * uPlace.zw; }
  vec3 picture(vec2 s) { return textureLod(uPicture, (s - uEdges.xy) / (uEdges.zw - uEdges.xy), uSmall).rgb; }`;

// The planet lives as in the opening: its liquid sways, and a light runs round the ring.
const planet = `
  uniform sampler2D uDark;
  uniform vec3 uPlanet;
  uniform vec2 uAlong, uLight;   // the direction of the ring, the light on its way round it
  out vec4 color;
  void main() {
    vec4 flow = texelFetch(uDark, ivec2(gl_FragCoord.xy), 0);
    color = vec4(0.);
    if (flow.w == 0.) return;   // nothing moves here, the picture below is right
    vec2 s = place(), p = (s - uPlanet.xy) / uPlanet.z, across = vec2(-uAlong.y, uAlong.x);
    vec2 q = vec2(dot(p, uAlong), dot(p, across) - .06);
    vec2 sway = vec2(sin(q.x * 8.7 - q.y * 21. - uTime * 1.5) * .007, cos(q.x * 11.7 + q.y * 16. + uTime * .95) * .0055);
    sway = (sway.x * uAlong + sway.y * across) * uPlanet.z * flow.xy * uLife;
    float sweep = .5 + .5 * dot(normalize(q / vec2(1.52, .19)), uLight);
    sweep *= sweep * sweep;
    sweep *= sweep;
    color = vec4(picture(s + sway) * (1. + .5 * flow.z * sweep * sweep * uLife), 1.) * flow.w;
  }`;

// Worked out once for every size of the canvas: how the liquid flows, the shop with every light off, and what each light
// does to each place. Zeros mark the places where nothing ever changes, the greater part of the canvas.
const plan = `
  uniform sampler2D uShares;
  uniform vec3 uPlanet;
  uniform vec2 uAlong;
  layout(location = 0) out vec4 dark;    // the unlit shop, and how bright a lamp can flash here
  layout(location = 1) out vec4 parts;   // the shares of the lamps, the sign, its light on the wall and the tubes. The rest is the room
  layout(location = 2) out vec4 turns;   // when the lamp comes, how many share this place, blue or red tube or how much night, a random number
  bool same(vec3 a, vec3 b) { vec3 far = abs(a - b); return max(far.r, max(far.g, far.b)) < .012; }
  float share(float column, float row, vec2 at) { return texture(uShares, (vec2(column, row) + at) / vec2(4., 2.)).r; }
  vec3 linear(vec3 c) { return pow(c, vec3(2.2)); }

  // The light that the planet throws on wall and ground, as art/pictures/finale.py laid it into the picture. The last field
  // of the shares holds it, for the tall picture on its left half, for the wide one on its right.
  vec3 amber(vec2 s) {
    float wide = step(1., uEdges.z), x = clamp(s.x / mix(1., 1.8, wide) + .5, .004, .996);
    float light = .6 * pow(share(3., 1., vec2((x + wide) * .5, clamp(s.y / 1.06, .002, .998))), 2.2);
    return light * mix(vec3(1., .30, .045), vec3(1., .42, .075), smoothstep(.01, .25, light));
  }

  // How far the liquid sways to the side and up, how much light it takes, how much of it there is.
  vec4 flow(vec2 s, vec3 c) {
    float amber = smoothstep(.09, .5, c.r) * smoothstep(.02, .26, c.r - c.b);
    vec2 p = (s - uPlanet.xy) / uPlanet.z, q = vec2(dot(p, uAlong), dot(p, vec2(-uAlong.y, uAlong.x)) - .06);
    float ring = 1. - smoothstep(.12, .6, abs(length(q / vec2(1.52, .19)) - .95));
    // The planet keeps its round edge, except where the ring runs in front of it.
    float sway = amber * max(smoothstep(.02, .14, abs(length(p) - 1.)), ring * smoothstep(.02, .1, q.y));
    // Nothing is pulled in from outside the picture or from behind the roof.
    vec2 far = sway * vec2(smoothstep(0., .03, min(s.x - uEdges.x, uEdges.z - s.x)), smoothstep(.004, .06, -s.y));
    vec2 a = far * uPlanet.z * .0085, b = vec2(a.x, -a.y);
    bool still = same(c, c * (1. + .5 * ring * amber)) && same(c, picture(s + a)) && same(c, picture(s - a)) && same(c, picture(s + b)) && same(c, picture(s - b));
    return still ? vec4(0.) : vec4(far, ring * amber, smoothstep(.02, .06, amber));
  }
  void main() {
    vec2 s = place();
    vec3 c = picture(s);
    parts = turns = vec4(0.);
    if (s.y < 0.) { dark = flow(s, c); return; }
    vec2 m = clamp(vec2(s.x + .5, s.y / 1.06), .002, .998);
    float lamp = share(0., 0., m), sign = share(3., 0., m), halo = share(0., 1., m), open = share(1., 1., m), room = share(2., 1., m);
    float all = lamp + sign + halo + open + room;
    // The shop is a shade against the night, darkest behind the glass.
    float y = pow(dot(c, vec3(.2126, .7152, .0722)), 2.2);
    float gain = (.27 * min(y, .010) + .009 * y) / max(y, .00001) * (1. - .5 * room / (all + .02));
    // What no lamp reaches belongs to the planet and stays as it is.
    float side = abs(s.x), reach = smoothstep(.05, .30, all), lit = reach * (1. - smoothstep(.5, .9, side));
    gain = mix(1., gain, lit);
    vec3 d = c * pow(gain, .4545);
    // Without lamps there is hardly any colour left but the one of the planet, which stands right above the roof.
    vec3 warm = mix(vec3(1.16, .98, .82), vec3(2.1, 1.3, .72), exp(-s.y / .13));
    d = mix(warm * dot(d, vec3(.3, .6, .1)), d, smoothstep(0., .3, gain));
    // The wide picture runs on past the photo. Unlit, both ends sink into the night.
    float end = step(1., uEdges.z) * smoothstep(.28, .52, side) * max(reach, smoothstep(.46, .5, side));
    d = mix(d, vec3(.0431, .0314, .0275), end);
    // The planet shines on without the shop. Its light is known only roughly, so nothing gets brighter than in the picture,
    // which has the fine ripples.
    d = max(d, min(c, pow(linear(d) + amber(s), vec3(.4545))));
    // Beside the canvas the picture stands by itself.
    d = mix(d, c, step(1., uEdges.z) * smoothstep(.72, .84, side));
    dark = vec4(d, lit * dot(c, vec3(.3, .6, .1)));
    parts = vec4(lamp, sign, halo, open) / (all + .02);
    float random = fract(sin(dot(floor(s * vec2(330., 620.)), vec2(12.9898, 78.233))) * 43758.5453);
    if (!same(c, d)) turns = vec4(share(1., 0., m), share(2., 0., m), side < .28 ? step(c.r, c.b) : end, (1. + 254. * random) / 255.);
  }`;

const lights = `
  uniform sampler2D uDark, uParts, uTurns;
  uniform vec4 uLevels;   // sign, its light on the wall, room, lamps
  uniform vec2 uOpen;     // red and blue tubes
  out vec4 color;
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    vec4 turns = texelFetch(uTurns, at, 0);
    color = vec4(0.);
    if (turns.a == 0.) return;
    vec4 dark = texelFetch(uDark, at, 0), parts = texelFetch(uParts, at, 0);
    // A lamp snaps on a little too bright. Light that many lamps share comes up softly.
    float since = uLevels.w - turns.r, spread = turns.g * .5, single = 1. - smoothstep(.01, .06, spread);
    float lit = smoothstep(-1.8 * max(spread, .025), .03 + 1.8 * spread, since) * (1. + single * exp(-max(since, 0.) * 9.));
    lit *= 1. + .05 * uLife * (.4 + .6 * single) * sin(uTime * 1.5 + turns.r * 44.);
    // The next lamps in line catch a little of the light around them.
    lit = max(lit, .05 * single * clamp(uLevels.w, 0., 1.));
    float on = dot(parts, vec4(lit, uLevels.xy, mix(uOpen.x, uOpen.y, turns.b))) + (1. - dot(parts, vec4(1.))) * uLevels.z;
    // How much of the picture is seen through the dark. At both ends of the shop the night holds on longer.
    vec2 s = place();
    float some = min(1., on), root = sqrt(.01 + .99 * some);
    float seen = mix(root / .9 - .1111, some * root, step(.28, abs(s.x)) * turns.b), hue = smoothstep(0., .3, on);
    vec3 grey = vec3(.95, .97, 1.08) * dark.a;
    color = vec4(dark.rgb * (1. - seen) + grey * (seen * (1. - hue) + .4 * (on - some)), 1. - seen * hue);

    // Below the kerb the water moves a little, more so close to the eye, and its stones glint one after another.
    float near = s.y - .735, wet = smoothstep(0., .03, near) * (1. - smoothstep(.5, .56, abs(s.x))) * uLife;
    if (wet <= 0.) return;
    vec2 ripple = vec2(sin(s.y * 210. - uTime * 1.3 + 3. * sin(s.x * 11. + uTime * .4)), .7 * sin(s.x * 47. + s.y * 160. + uTime * .9));
    vec3 c = color.rgb + picture(s + ripple * wet * (.0006 + near * .006)) * seen * hue;
    float seed = (turns.a * 255. - 1.) / 254.;
    // The amber of the planet lies on the water as one skin, and glints far less than the white lamps between the stones.
    float glint = .114 - .096 * smoothstep(.2, .6, (c.r - c.b) / (c.r + .02));
    color = vec4(c * (1. + wet * glint * sin(uTime * (.5 + seed) + seed * 40.)), 1.);
  }`;

// The show in seconds of its own time. It follows the scroll, but never faster than PACE.
const SHOW = 2.8, PACE = 1.6;
// The sign catches in uneven blinks, as such signs do.
const SIGN = [[.88, 0], [.89, .6], [.96, .5], [.97, .03], [1.1, .03], [1.11, .95], [1.19, .7], [1.2, .05], [1.36, .05], [1.37, .45], [1.42, .35], [1.43, 1.15], [1.7, 1]];
// Between these moments nothing stops halfway: a blinking sign or a half lit room goes on to its end.
const STEPS = [[.84, 1.46], [1.84, 2.16], [2.18, SHOW]];

function track(keys, t) {
  const next = keys.findIndex(key => t < key[0]);
  if (next === 0) return keys[0][1];
  if (next < 0) return keys.at(-1)[1];
  const [from, before] = keys[next - 1], [to, after] = keys[next];
  return before + (after - before) * (t - from) / (to - from);
}
function levels(t) {
  const sign = track(SIGN, t);
  return {
    run: 1.04 * clamp(t / .98) + between(t, .9, 1.7),
    sign,
    halo: Math.max(between(t, 1.46, 2), Math.min(sign, 1) * .16),
    red: t < 1.86 ? 0 : t < 1.93 ? .8 : t < 2 ? .15 : 1,
    blue: between(t, 2.06, 2.14),
    room: Math.max(t > 2.2 && t < 2.26 ? .35 : 0, between(t, 2.34, SHOW)),
  };
}
// Seconds from one picture to the next: while lights change, and for what still moves once everything stands. That is slow.
const QUICK = .031, SLOW = .08;
// The largest drawing: every pixel of an ordinary large screen. Only finer screens get fewer than they have.
const MOST = 2.4e6;

// calm waits for a moment in which a preparation disturbs nobody, near for the moment the pictures are needed.
export async function startLights(section, photo, calm, near) {
  const canvas = document.createElement('canvas');
  // What a drawing leaves alone stays on the canvas, so the planet, the lights and the wet ground each have their own pace.
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  if (!gl) return null;
  canvas.setAttribute('aria-hidden', 'true');
  let shares, look = {};   // the picture that says what each light reaches, and the one of the shop with its address

  let programs = {}, table, drawn = '', ready = false, on = false, far = false;
  // Rows of the canvas from its foot: up to the roof, up to the windows, below the screen. Then the columns beside the windows.
  let roof = 0, glass = 0, hidden = 0, side = 0, rows = () => 0;
  let shown = SHOW, goal = SHOW, painted = NaN, life = 0, clock = 0, before = 0, swayed = 0, even = false, timer = 0;
  let steady = true, slow = 0, fresh = false, held = 0, tries = 0, late = false, every = false;

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  }
  // Asked for all at once and used later, so that browsers can translate them beside the page.
  const order = () => [plan, planet, lights].map(source => {
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, common + source));
    gl.bindAttribLocation(program, 0, 'aPoint');
    gl.linkProgram(program);
    return program;
  });
  function build(program) {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const at = { program };
    for (const name of ['uPlace', 'uEdges', 'uSmall', 'uTime', 'uLife', 'uPlanet', 'uAlong', 'uLight', 'uLevels', 'uOpen']) at[name] = gl.getUniformLocation(program, name);
    ['uPicture', 'uShares', 'uDark', 'uParts', 'uTurns'].forEach((name, unit) => gl.uniform1i(gl.getUniformLocation(program, name), unit));
    return at;
  }
  // The first use of a program takes many times longer than every other one, even for a single dot. So each one is used at once,
  // with a pause in between. Empty pictures of the same kind take the places of the real ones, otherwise WebKit translates
  // the programs once more.
  function* prepare(ordered) {
    drawn = '';
    gl.enable(gl.SCISSOR_TEST);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    table = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, table);
    for (let unit = 0; unit < 5; unit++) {
      const own = gl.createTexture(), filter = unit < 2 ? gl.LINEAR : gl.NEAREST;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, own);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (unit > 1) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + unit - 2, gl.TEXTURE_2D, own, 0);
    }
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);
    dress(new ImageData(3, 3));
    spread(new ImageData(3, 3));
    canvas.width = canvas.height = 1;
    gl.viewport(0, 0, 1, 1);
    programs.plan = build(ordered[0]);
    workOut();
    yield;
    programs.planet = build(ordered[1]);
    paint(programs.planet, 0, 0, 1, 1);
    yield;
    programs.lights = build(ordered[2]);
    paint(programs.lights, 0, 0, 1, 1);
  }
  function upload(unit, image, format, kind) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, kind, gl.UNSIGNED_BYTE, image);
  }
  function dress(picture) {
    upload(0, picture, gl.RGBA, gl.RGBA);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  function spread(picture = shares) { upload(1, picture, gl.R8, gl.RED); }

  // Draws one box of the canvas, measured from its lower left corner.
  function paint(at, left, foot, right, top) {
    gl.useProgram(at.program);
    gl.uniform1f(at.uTime, clock);
    gl.uniform1f(at.uLife, life);
    gl.scissor(left, foot, right - left, top - foot);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // Works out everything that stays the same, on the same pixels on which it is drawn later.
  function workOut() {
    for (const unit of [2, 3, 4]) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, table);
    paint(programs.plan, 0, 0, canvas.width, canvas.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  function drawPlanet() {
    gl.useProgram(programs.planet.program);
    gl.uniform2f(programs.planet.uLight, Math.cos(clock * .55), -Math.sin(clock * .55));
    paint(programs.planet, 0, roof, canvas.width, canvas.height);
  }
  function drawLights(left = 0, foot = 0, top = roof) {
    const { run, sign, halo, red, blue, room } = levels(shown);
    const hum = 1 - .06 * life * Math.max(0, Math.sin(clock * 23) * Math.sin(clock * 3.1) * Math.sin(clock * .7));
    gl.useProgram(programs.lights.program);
    gl.uniform4f(programs.lights.uLevels, sign, halo, room, run);
    gl.uniform2f(programs.lights.uOpen, red * hum, blue * hum);
    paint(programs.lights, left, foot, canvas.width - left, top);
    if (top - foot === roof) painted = shown;
  }

  async function unpackPhoto() {
    const { currentSrc } = photo, image = await unpack(currentSrc, photo);
    look = { currentSrc, image };
  }

  function fit() {
    if (gl.isContextLost()) return;
    // Turned from upright to wide the page picks its other picture. Until that is here, the page shows it by itself.
    if (!photo.complete || !photo.naturalWidth) { drawn = ''; hide(); return; }
    if (drawn !== photo.currentSrc) {
      if (look.currentSrc !== photo.currentSrc) {
        drawn = '';
        hide();
        unpackPhoto().then(fit);
        return;
      }
      drawn = photo.currentSrc;
      dress(look.image);
      if (refused(gl) && tries++ < 50) {
        drawn = '';
        hide();
        setTimeout(fit, 60);
        return;
      }
    }
    const { edges, planet: [x, y, radius, tilt], part } = FRAMES[drawn.includes('tall') ? 'tall' : 'wide'];
    const dots = devicePixelRatio || 1, box = photo.getBoundingClientRect(), outer = section.getBoundingClientRect();
    // Browsers put a picture on whole pixels of the screen. The canvas starts and ends a whole number of them from its corner,
    // so both land on the same ones. It covers the part that changes, as far as the section shows it.
    const [x0, y0, x1, y1] = [box.left, box.top, box.right, box.bottom].map(edge => Math.round(edge * dots));
    const across = (x1 - x0) / (edges[2] - edges[0]), down = (y1 - y0) / (edges[3] - edges[1]);   // pixels to one width of the shop
    const left = Math.floor(Math.max((part[0] - edges[0]) * across, (outer.left - box.left) * dots));
    const right = Math.ceil(Math.min((part[2] - edges[0]) * across, (outer.right - box.left) * dots));
    const top = Math.floor((part[1] - edges[1]) * down);
    const foot = Math.ceil(Math.min((part[3] - edges[1]) * down, (outer.bottom - box.top) * dots));
    const full = Math.min(1, (outer.width > 900 ? 1.5 : 2) / dots, Math.sqrt(MOST / ((right - left) * (foot + edges[1] * down))));
    const scale = steady ? full : Math.max(Math.min(full, 1 / dots), full * .7);
    canvas.width = Math.round((right - left) * scale);
    canvas.height = Math.round((foot - top) * scale);
    Object.assign(canvas.style, {
      left: `${box.left - outer.left + left / dots}px`, top: `${box.top - outer.top + top / dots}px`,
      width: `${(right - left) / dots}px`, height: `${(foot - top) / dots}px`,
    });
    // The lower left corner of the canvas and the size of its pixels, in widths of the shop.
    const place = [edges[0] + left / across, edges[1] + foot / down, (right - left) / across / canvas.width, (top - foot) / down / canvas.height];
    const row = height => Math.round((height - place[1]) / place[3]);
    roof = row(0);
    glass = row(.32);
    side = Math.max(0, Math.round((-.56 - place[0]) / place[2]));
    rows = below => clamp(row(edges[1] + below * dots / down), 0, roof);
    // As fine as the picture itself where the screen has as many pixels, and as calm where it has fewer.
    const small = Math.max(0, Math.log2(photo.naturalWidth / (edges[2] - edges[0]) * place[2]) - .6);
    gl.activeTexture(gl.TEXTURE0);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.viewport(0, 0, canvas.width, canvas.height);
    for (const at of Object.values(programs)) {
      gl.useProgram(at.program);
      gl.uniform4fv(at.uPlace, place);
      gl.uniform4fv(at.uEdges, edges);
      gl.uniform1f(at.uSmall, small);
      gl.uniform3f(at.uPlanet, x, y, radius);
      gl.uniform2f(at.uAlong, Math.cos(tilt), Math.sin(tilt));
    }
    workOut();
    drawPlanet();
    drawLights();
    show();
  }

  function hide() {
    ready = false;
    life = 0;
    section.classList.remove('has-lights');
  }
  // Nobody may see a jump when the canvas takes over. Whoever came too fast for the show, and already sees the shop below its roof,
  // finds it as in the picture, with every light on, until the next visit.
  function show() {
    if (ready || !on || !drawn || gl.isContextLost()) return;
    const { top, bottom } = photo.getBoundingClientRect();
    late = rows(innerHeight - top) < roof && bottom > 0;
    ready = true;
    shown = goal = late ? SHOW : goal;
    drawPlanet();
    drawLights();
    section.classList.add('has-lights');
  }

  function draw(step, now) {
    if (gl.isContextLost()) return false;
    show();
    if (!ready || far) return false;
    before ||= now;
    // Real time, so the show takes as long on a slow phone as on a fast one.
    const passed = Math.min(now - before, .5);
    // However long a drawing holds up the page, the page gets as much time for itself afterwards.
    if (fresh) held = Math.min(passed, .1);
    fresh = false;
    // On a computer that has proven itself all that moves gets every picture.
    const { quick } = machine;
    if (passed >= (quick ? .0095 : shown === goal ? SLOW : Math.max(QUICK, 1.9 * held))) {
      if (quick && every) machine.tell(passed * 1000);
      every = quick;
      before = now;
      clock += passed;
      life = Math.min(1, life + passed / 1.5);
      if (shown !== goal) {
        shown += clamp(goal - shown, -PACE * passed, PACE * passed);
        // A device that cannot keep up gets fewer pixels, not a slower show.
        slow = passed > .055 ? slow + 1 : Math.max(0, slow - 1);
        if (steady && slow > (machine.slow ? 3 : 24)) { steady = false; if (devicePixelRatio > 1) fit(); }
      }
      const sways = quick || now - swayed > SLOW - .01;
      if (sways) {
        swayed = now;
        even = !even;
        drawPlanet();
      }
      // Rows well below the screen wait for the end of the show.
      if (painted !== shown) drawLights(0, shown === goal ? 0 : hidden);
      else if (sways && (quick || even) && shown) drawLights(side, 0, glass);
      fresh = shown !== goal;
    }
    if (shown !== goal || quick) return;
    every = false;
    // Until the next picture the page has nothing to do.
    clearTimeout(timer);
    timer = setTimeout(loop.queue, (before + SLOW - .012 - now) * 1000);
    return false;
  }

  await calm();
  const ordered = order();
  await translated(gl, ordered);
  await calm();
  for (const step of prepare(ordered)) {
    await calm();
    if (gl.isContextLost()) return null;
  }
  await near;
  photo.loading = 'eager';
  const arrived = photo.complete && photo.naturalWidth ? Promise.resolve() : new Promise((done, fail) => {
    photo.addEventListener('load', done, { once: true });
    photo.addEventListener('error', fail, { once: true });
  });
  await Promise.all([picture('finale-lights').then(image => { shares = image; }), arrived.then(unpackPhoto)]);
  await calm();
  if (gl.isContextLost()) return null;
  spread();
  for (let again = 0; refused(gl) && again < 50; again++) {
    await new Promise(done => setTimeout(done, 60));
    spread();
  }
  // The shop itself is far larger, so it gets a moment of its own.
  await calm();
  if (gl.isContextLost()) return null;
  photo.closest('picture').after(canvas);
  if (look.currentSrc === photo.currentSrc) {
    dress(look.image);
    if (!refused(gl)) drawn = look.currentSrc;
  }
  const loop = createLoop(canvas, draw);
  photo.addEventListener('load', fit);
  new ResizeObserver(fit).observe(section);   // its first report comes at once
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); hide(); });
  canvas.addEventListener('webglcontextrestored', () => { Array.from(prepare(order())); spread(); fit(); loop.queue(); });

  return {
    // 0 is the dark shop, 1 has every light on. The picture stands between top and bottom on a screen of this height.
    aim(share, { top, bottom, height }) {
      const t = share * SHOW;
      late &&= loop.visible;
      goal = late ? SHOW : STEPS.find(([from, to]) => t > from && t < to)?.[1] ?? t;
      // Less than a tenth of the screen shows the scene: it stands still, and nobody sees the lights jump.
      far = Math.min(height, bottom) - Math.max(0, top) < height * .1;
      if (far) before = 0;
      if (!loop.visible || far) shown = goal;
      hidden = rows(height * 1.15 - top);
      show();
      loop.queue();
    },
    run(next) {
      on = next;
      before = 0;
      if (on) show();
      else hide();
      loop.run(on);
    },
  };
}
