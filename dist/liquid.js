// One canvas draws all three planets, and how one turns into the next.
import { between, calm, clamp, machine, watchSight } from './voyage.js';
import { band, bare, bubbles, copy, cutout, inside, lonely, outside, rings, round, slopes, thing, unpack, vertexBall, vertexBand, vertexRound, vertexThing } from './bloom.glsl.js';

const vertexSource = `
  attribute vec2 aPosition;
  varying vec2 vScreen;
  void main() {
    vScreen = aPosition * .5 + .5;
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }`;

// The middle and the radius of each planet, measured from its edge: share of the width, of the height from below, of the height.
const discs = {
  wide: [[.6787, .5058, .4087], [.6762, .5066, .4067], [.6760, .5024, .4107]],
  tall: [[.4996, .5052, .4093], [.4995, .5063, .4073], [.4992, .5021, .4112]],
};
// The planet is drawn as a fan of triangles, everything else as a frame around it. The ring in front is a band of its own.
const STEPS = 64, steps = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS);
const circle = steps.map(i => [Math.cos(i * 2 * Math.PI), Math.sin(i * 2 * Math.PI)]);
const shapes = [
  ['page', [[-1, -1], [3, -1], [-1, 3]]],
  ['ball', [[0, 0], ...circle]],
  ['space', circle.flatMap(([x, y]) => [[.975 * x, .975 * y], [8 * x, 8 * y]])],   // it reaches a little under the ball
  ['band', steps.flatMap(i => [[2.08 * i - 1.04, 0], [2.08 * i - 1.04, 1]])],
  ['piece', [[0, 0], [1, 0], [0, 1], [1, 1]]],
  ['rounds', Array.from({ length: 16 }, (_, i) => [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]].map(([x, y]) => [2 * i + x, y])).flat()],
];
const corners = new Float32Array(shapes.flatMap(([, points]) => points.flat()));
const where = {};   // the first corner of each shape, and how many it has
shapes.reduce((first, [name, points]) => (where[name] = [first, points.length], first + points.length), 0);

// The new drink runs once around the orbit: it comes out from behind the planet at the right, passes in front, and goes back
// behind it at the left. These say how far it has come at each moment of a change, and how deep the ring hangs into the globe.
// art/planet-swirl/stir.py counts with the same numbers.
const across = fade => 1.05 - 2.1 * (fade - .1) / .32;
const wayTo = x => .25 + Math.acos((x + .1) / 1.55) / (2 * Math.PI);
const way = fade => fade < .1 ? .05 + (wayTo(1.05) - .05) * fade / .1
  : fade < .42 ? wayTo(across(fade)) : wayTo(-1.05) + (.94 - wayTo(-1.05)) * Math.min(1, (fade - .42) / .16);
// The same once more: how far to the right that is in front, and on the oval of the ring behind the planet, right and left.
const ends = fade => {
  const turned = way(fade), at = Math.cos(2 * Math.PI * (.25 - turned));
  return turned < .25 ? [9, at, -2] : turned < .75 ? [1.55 * at - .1, 2, -2] : [-9, 2, at];
};
// Around the left end the front turns like a hand: from down over left to up, while it passes the last quarter of the oval.
// The third number is its way to that place before, and from there afterwards.
const hand = fade => {
  const turned = way(fade), turn = Math.PI * (1 + clamp((.75 - turned) / .23, -.5, .5)), off = 1.55 * Math.max(0, Math.cos(2 * Math.PI * (.25 - turned)) + .75);
  return [Math.cos(turn), Math.sin(turn), turned < .75 ? -off : off];
};
const sag = fade => .3 * between(fade, .08, .36) * (1 - between(fade, .62, .95));
const orbit = (way, fade) => {
  const angle = 2 * Math.PI * (.25 - way), x = -.1 + 1.55 * Math.cos(angle);
  return [x, .097 + .354 * x + .24 * Math.sin(angle) - (way > .25 ? sag(fade) * Math.exp(-(((x - .22) / .5) ** 2)) * Math.max(0, 1 - x * x) : 0)];
};

// What floats around the planets, the hops of the beer and the grapes of the wine: where each is in its picture (left, low, width,
// height), and the piece of planet-swirl.webp that shows its shape. All of them stay whole. They come and go behind the planet.
// A hop has a path to its place. It comes between the first two moments in the change to beer, and leaves between the last two
// in the change to wine. From one share of its path on it is in front of the planet.
// Grapes ride on the ring, with the front of the wine or a little behind it, until they are in their place on the orbit.
const curve = ([a, b, c]) => t => [0, 1].map(i => (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * b[i] + t * t * c[i]);
const floating = [
  { planet: 1, box: [.3, -.72, .68, .5], shape: [640, 2196, 204, 150], path: curve([[.6, -.06], [2.15, .02], [.64, -.47]]), when: [.42, .84, .05, .46], front: .5 },
  { planet: 1, box: [.85, .77, .32, .25], shape: [640, 2096, 128, 100], path: curve([[.5, .62], [.78, .82], [1.01, .895]]), when: [.3, .7, .05, .4] },
  { planet: 1, box: [-1.37, .13, .28, .22], shape: [768, 2096, 128, 100], path: curve([[-.68, .42], [-.95, .36], [-1.23, .24]]), when: [.35, .75, .05, .4] },
  { planet: 2, box: [.82, .66, .23, .22], shape: [640, 2016, 128, 80], rides: .1206, behind: 0 },
  { planet: 2, box: [.08, -.14, .6, .5], shape: [844, 2196, 180, 150], rides: .4553, behind: .05 },
  { planet: 2, box: [-1.335, -.47, .29, .26], shape: [768, 2016, 128, 80], rides: .63, behind: 0 },
];

// A planet at rest. What moves it looks at the place alone, never at the colour there: neighbours move together, and nothing is torn.
// Places are measured from the middle of the planet, as in bloom.glsl.js: length 1 is its edge, y points up.
const ringLine = 'float ring(float x) { return -.13 + .36 * x + .045 * x * x; }';   // the middle of the ring in front
// Hops and grapes stand still: 0 on them, 1 beside them.
const besideFruit = planet => floating.filter(one => one.planet === planet)
  .map(({ box: [x, y, wide, high] }) => `clear(b, vec4(${[x + wide / 2, y + high / 2, 2 / wide, 2 / high].map(n => n.toFixed(4))}))`).join(' * ');
const fragmentSource = `
  precision highp float;
  varying vec2 vScreen;
  uniform sampler2D uPicture;
  uniform vec3 uDisc;          // middle and radius of the planet in its picture
  uniform float uKind;         // 0: whiskey, 1: beer, 2: wine
  uniform float uTime;         // seconds since it came into view
  uniform float uShare;        // less than 1: it fades in over another one, until the stirred glass is here
  uniform float uCalm;         // 1: it stands as still as its picture
  uniform float uAspect, uScroll, uPointerWake;
  uniform vec2 uCover, uAnchor, uPointer;
  ${ringLine}
  // From -1 to 1 and back in every whole step of x, as smooth as a sine and much cheaper.
  float wave(float x) { x = abs(fract(x) - .5) * 4. - 1.; return x * (1.5 - .5 * x * x); }
  float clear(vec2 b, vec4 fruit) { vec2 at = (b - fruit.xy) * fruit.zw; return smoothstep(1.3, 2.2, dot(at, at)); }
  // Wine turns in two streams, one above the ring and one below it. Each runs along the ring, over the grapes, and back along
  // the edge of the planet. Like every liquid it is nowhere squeezed: its way is the slope of a hill, turned by a quarter.
  vec2 stream(vec2 b) {
    float beside = b.x - .4, grapes = max(0., 1. - 2.4 * beside * beside), high = b.y - ring(b.x), side = high > 0. ? 1. : -1.;
    float off = max(0., high > 0. ? high - .13 - .27 * grapes * grapes : -high - .2), low = max(0., 1. - dot(b, b));
    float hill = side * off * off / (off * off + .22), steep = .44 * off / ((off * off + .22) * (off * off + .22));
    float bent = .36 + .09 * b.x - (high > 0. ? 2.6 * beside * grapes : 0.);
    return low * vec2(low * steep - 4. * b.y * hill, 4. * b.x * hill + low * steep * bent);
  }
  void main() {
    vec2 uv = (vScreen - uAnchor) * uCover + uAnchor, b = (uv - uDisc.xy) * vec2(uAspect, 1.) / uDisc.z;
    float r = length(b), turns = uTime * .27 + uScroll * 2.55, wake = 0.;
    if (uPointerWake > 0.) {
      float away = length((vScreen - uPointer) * vec2(1.2, 1.));
      wake = wave(away * 9. - uTime * 1.27) * exp(-away * 5.2) * uPointerWake;
    }
    vec2 move = vec2(wave(uv.x * 5.2 - uv.y * 7.1 - uTime * .286 + uScroll * .8) * .0026 + wake * .008,
      wave(uv.x * 7. + uv.y * 5.3 + uTime * .178 - uScroll * .56) * .0037 + wake * .013);
    // The liquid heaves slowly.
    if (r < 1.) move.y += .02 * uDisc.z * (1. - smoothstep(.75, 1., r)) * wave(turns * 1.5 + b.x * 1.24 + b.y * .46);
    move *= smoothstep(.01, .1, abs(r - 1.));
    if (uKind > 1.5) {
      move *= ${besideFruit(2)};
      if (r < 1.) move += stream(b) * (.032 * wave(.72 * turns) + .015 * wave(turns - r * .64)) * uDisc.z / vec2(uAspect, 1.);
    } else if (uKind > .5) move *= ${besideFruit(1)} * smoothstep(.02, .14, abs(b.y + .685 - b.x * (.203 + .13 * b.x)));   // and the thread of light
    vec3 color = texture2D(uPicture, uv + (1. - uCalm) * move).rgb;

    // Light runs over the liquid, and quicker along the ring and the edge.
    float glint = .5 + .5 * wave(uv.x * 1.91 - uv.y * 2.86 - uTime * .146 + uScroll * .32);
    glint *= glint; glint *= glint; glint *= glint;
    color += vec3(.16, .077, .023) * (glint * .33 + wake * .39) * smoothstep(.09, .55, color.r) * smoothstep(.02, .28, color.r - color.b) * (1. - uCalm);
    float line = abs(b.y - ring(b.x)), rim = max(0., 1. - abs(r - .998) * 16.);
    if (r < 1.8 && (line < .44 || rim > 0.)) {
      float near = .5 + .5 * wave(b.x * .39 - turns * 1.7), sweep = near * near;
      sweep *= sweep; sweep *= sweep * near * near * (1. - uCalm);
      // Foam is near white already and takes little of it, or its bubbles would vanish.
      sweep *= (1. - .8 * smoothstep(.15, .5, color.b)) * (.95 * exp(-line * 13.) + rim * rim * rim);
      color += sweep * mix(color, dot(color, vec3(.3, .6, .1)) * vec3(1., .9, .6), .65);
      // What is brighter than a screen can show turns pale, as in a photograph. Only cut off, gold would turn green.
      float over = max(1., max(color.r, max(color.g, color.b)));
      color = .5 * (min(color, 1.) + mix(color / over, vec3(1.), .8 - .8 / over));
    }
    gl_FragColor = vec4(min(color, 1.), 1.) * uShare;
  }`;

// A bubble that rises through the beer at rest: the light of a photographed one, and clear where that is dark. The ring, the
// hop and the foam are in front of it.
const bubble = `
  precision highp float;
  varying vec2 vPiece, vCorner, vBall;
  uniform sampler2D uThing, uRing, uHop;
  uniform vec3 uDisc;
  uniform vec4 uBox;    // where the hop is
  uniform float uAspect, uShow;
  uniform vec2 uSoft;   // four looks beside each other, or a small bubble would glitter on its way
  ${ringLine}
  void main() {
    vec3 seen = .25 * (texture2D(uThing, vPiece + uSoft).rgb + texture2D(uThing, vPiece - uSoft).rgb
      + texture2D(uThing, vPiece + uSoft * vec2(1., -1.)).rgb + texture2D(uThing, vPiece - uSoft * vec2(1., -1.)).rgb);
    // Foam and ring heave a little with the liquid, so the bubble keeps away from them by that much.
    float foam = smoothstep(.2, .42, texture2D(uThing, uDisc.xy + (vBall + vec2(0., .03)) * uDisc.z / vec2(uAspect, 1.)).b);
    vec2 strip = vec2(vBall.x / 2.08 + .5, (vBall.y - ring(vBall.x) + .24) / .52);
    float band = max(texture2D(uRing, strip + vec2(0., .055)).a, texture2D(uRing, strip - vec2(0., .055)).a);
    float hop = texture2D(uHop, (vBall - uBox.xy) / uBox.zw).a;
    gl_FragColor = vec4(seen, 1.) * smoothstep(.3, .62, seen.r) * (1. - smoothstep(.85, 1., length(vCorner))) * (1. - max(foam, max(band, hop))) * uShow;
  }`;

// On a slow computer a change has this share of the width and the height at first, and never less than the second. Below 440 dots
// from top to bottom the bright edge of the planet would fall apart into beads.
const FEWER = .6, LEAST = .5, ROWS = 440;

// Drops and bubbles look like these two in the picture of the beer, and like these two in that of the wine: middle and radius.
const roundOnes = { 1: [[-.099, .2744, .0335], [-.6448, .2345, .033]], 2: [[.801, -.923, .054], [-.628, .247, .03]] };
const any = (i, k) => (i * k + .37) % 1;   // scattered, but always in the same way

const swirl = './assets/planet-swirl.webp';   // art/planet-swirl

// The drawing follows the scroll like something with a little weight: a notch of the mouse wheel is no jerk in the swirl. It never
// swings over, and it arrives. This is the exact way of a damped spring, so it is the same at every frame rate.
const FOLLOW = 20;   // per second. At a steady scroll the drawing is 2 / 20 of a second behind
export function follow({ place, speed }, goal, seconds) {
  const off = place - goal, pull = speed + FOLLOW * off, left = Math.exp(-FOLLOW * seconds);
  const next = { place: goal + (off + pull * seconds) * left, speed: (speed - FOLLOW * pull * seconds) * left };
  return Math.abs(next.place - goal) < 2e-4 && Math.abs(next.speed) < 4e-3 ? { place: goal, speed: 0 } : next;
}

export function startPlanets({ visual, canvas, images, moving }) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;

  const pointer = { x: .75, y: .48 };
  let lastPointer = 0;
  let goal = 0;         // where the page is in the opening, from 0 to 1
  let drawn = null;     // where the drawing is on its way there, and how fast. null: it starts at the goal
  let turned = null;    // site.js: how far a drink has faded in at a place of the opening
  let scroll = 0;       // the place that is drawn now, and what follows from it
  let from = 0;
  let fade = 0;
  let ahead = 0;        // how close a change is, from 0 to 1
  let calmed = 0;       // how still the planet at rest stands for it
  let visible = true;
  let held = false;     // the drink guide lies over the planets
  let frame = 0;
  let state;
  let stir = null;      // what draws the change, once the stirred glass is here
  let planets;
  let view;
  const glass = new Image();
  const phone = matchMedia('(max-width: 650px)');
  const since = images.map(() => performance.now());
  const shown = [true, true, true];

  // A change on a slow computer has fewer dots, down to LEAST of the width and the height. A planet at rest is always sharp.
  let least = 1;        // the share that changes use on this computer
  let size = 1;         // the share in use now
  let good = 0;         // how many pictures in a row came without delay
  let needed = 60;      // after so many of them this computer is given its full sharpness again
  let gaps = [];
  let small = null;     // the picture that the fewer dots are drawn into
  let aim = [null, 1, 1];   // where drawings go now, and how big that is
  let lastTick = 0;     // the last frame in which something was drawn. 0: there was a pause after it
  let lastMove = 0;     // when the drawing last was on its way
  let lastDrawn = 0;
  let lastWalk = 0;
  let resized = false;  // the page has not told its new place yet

  // Nothing here waits for the translation, so the browser can do it beside the page.
  function build(vertex, fragment) {
    const program = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      return shader;
    });
    gl.bindAttribLocation(program, 0, 'aPosition');
    gl.linkProgram(program);
    return { program, shaders, places: null };
  }

  // Uses the program, and hands it whatever it knows of these values.
  function use(part, values) {
    if (!part.places) {
      if (!gl.getProgramParameter(part.program, gl.LINK_STATUS)) {
        throw new Error(part.shaders.map(shader => gl.getShaderInfoLog(shader)).join() + gl.getProgramInfoLog(part.program));
      }
      part.places = {};
      for (let i = gl.getProgramParameter(part.program, gl.ACTIVE_UNIFORMS); i--;) {
        const { name, type } = gl.getActiveUniform(part.program, i);
        part.places[name.replace('[0]', '')] = { place: gl.getUniformLocation(part.program, name), type };
      }
      for (const shader of part.shaders) gl.deleteShader(shader);
    }
    gl.useProgram(part.program);
    for (const [name, value] of Object.entries(values)) {
      const { place, type } = part.places[name] || {};
      if (!place) continue;
      if (type === gl.SAMPLER_2D) gl.uniform1i(place, value);
      else if (value.length) gl[`uniform${value[0].length || value.length}fv`](place, value.flat());
      else gl.uniform1f(place, value);
    }
  }

  function createTexture() {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const parameter of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
      gl.texParameteri(gl.TEXTURE_2D, parameter, gl.CLAMP_TO_EDGE);
    }
    for (const parameter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) {
      gl.texParameteri(gl.TEXTURE_2D, parameter, gl.LINEAR);
    }
    return texture;
  }

  function prepare() {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    planets = [...images, glass].map(() => ({ texture: createTexture(), uploaded: '', tries: 0 }));
    state = build(vertexSource, fragmentSource);
    small = null;
  }

  function upload(planet, image) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, planet.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    // WebKit refuses a picture that it is decoding at this moment, and a chip may be short of memory for one. The page keeps
    // its still picture until a later try works.
    const refused = gl.getError() !== gl.NO_ERROR;
    planet.uploaded = refused ? '' : image.currentSrc;
    return !refused || planet.tries++ >= 50;
  }

  function show(texture, unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
  }

  function drawShape(name, kind = gl.TRIANGLE_STRIP, count = where[name][1]) {
    gl.drawArrays(kind, where[name][0], count);
  }

  // Draws something once, into a picture of its own.
  function drawInto(part, width, height, values = {}, types = [gl.UNSIGNED_BYTE]) {
    const texture = createTexture(), target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    for (const type of types) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, type, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) break;
    }
    gl.viewport(0, 0, width, height);
    show(planets[3].texture, 0);
    if (values.uPlanet >= 0) show(planets[values.uPlanet].texture, 1);
    use(part, { uGlass: 0, uPicture: 1, ...values });
    drawShape('page');
    // From here on, drawings go where they went before.
    gl.deleteFramebuffer(target);
    aimAt(...aim);
    return texture;
  }

  function aimAt(target, width, height) {
    aim = [target, width, height];
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, width, height);
  }

  // Fewer dots go into a corner of a picture that is as big as the canvas, and from there onto the canvas. So the share can change in
  // any frame, and nothing has to be set up anew. That would hold up the page.
  function aimSmall() {
    const { width, height } = canvas;
    if (small?.width !== width || small.height !== height) {
      if (small) {
        gl.deleteFramebuffer(small.target);
        gl.deleteTexture(small.texture);
      }
      small = { width, height, texture: createTexture(), target: gl.createFramebuffer(), part: small?.part || build(vertexSource, copy) };
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, small.target);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, small.texture, 0);
    }
    aimAt(small.target, Math.round(width * size), Math.round(height * size));
  }
  function showSmall() {
    const [, width, height] = aim;
    aimAt(null, canvas.width, canvas.height);
    show(small.texture, 0);
    use(small.part, { uSmall: 0, uShare: [width / small.width, height / small.height], uDot: [1 / small.width, 1 / small.height] });
    drawShape('page', gl.TRIANGLES);
  }

  // Now the stirred glass. The first swipe comes about a second after the first planet, and the next one leads into a change. So as
  // long as a change is ahead, the steps wait for no calm moment. They are small, and each has a frame of its own.
  const soon = () => scroll < .75;
  async function fillGlass() {
    const mine = state;
    mine.filled = mine.filling = true;
    await prepareGlass(mine);
    mine.filling = false;
  }
  async function prepareGlass(mine) {
    if (!gl.getExtension('OES_standard_derivatives')) return;
    // Waits for its turn, and until all that is needed is there. False: it is not worth waiting any longer.
    const turn = async (...needed) => {
      do {
        await (soon() ? new Promise(requestAnimationFrame) : calm(soon));
        if (state !== mine || [...images, glass].some(image => image.currentSrc && image.complete && !image.naturalWidth)) return false;
      } while (!needed.every(ready => ready()));
      return true;
    };
    try {
      const parts = {
        space: build(vertexBall, outside), ball: build(vertexBall, inside), band: build(vertexBand, band),
        thing: build(vertexThing, thing), round: build(vertexRound, round), bubble: build(vertexRound, bubble),
      };
      const once = [unpack, slopes, bare, rings, cutout, lonely, bubbles].map(source => build(vertexSource, source));
      // Asking for a program too early would hold up the page, and so would its first drawing, which is why draw() makes one unseen.
      const parallel = gl.getExtension('KHR_parallel_shader_compile');
      const translated = () => [...Object.values(parts), ...once].every(({ program }) => !parallel || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR));
      if (!await turn(translated, () => glass.naturalWidth && glass.complete && upload(planets[3], glass)) || !planets[3].uploaded) return;
      // Finer steps than a byte has, where the device can draw them.
      const fine = gl.getExtension('OES_texture_half_float_linear') && gl.getExtension('EXT_color_buffer_half_float') && gl.getExtension('OES_texture_half_float');
      const cut = (part, width, height, uPlanet, more) => drawInto(part, width, height, { uPlanet, uCut: view.discs[uPlanet], uAspect: view.uAspect, ...more });
      const lonelyBeer = () => cut(once[5], images[1].naturalWidth, images[1].naturalHeight, 1);   // again for each new picture
      // Where a lot of liquid is pressed into little room, it is seen from further away, or hair-thin lines run over the planet.
      // smooth: from one size to the next without a step. Whiskey and beer need it, because they are softened on purpose.
      const alsoSmall = (texture, smooth) => {
        show(texture, 0);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, smooth ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR_MIPMAP_NEAREST);
        return texture;
      };
      // The bubbles of the beer once more, alone, in the fourth channel of its picture.
      const withBubbles = texture => {
        show(texture, 2);
        const both = alsoSmall(drawInto(once[6], 1024, 1024, { uBare: 2 }), true);
        gl.deleteTexture(texture);
        return both;
      };
      const made = { parts, planet: images.map(() => ({})), things: [], tall: 0, lonelyBeer, untried: 16, since: Infinity };
      for (const step of [
        () => { made.flow = drawInto(once[0], 1280, 1280, {}, fine ? [fine.HALF_FLOAT_OES, gl.UNSIGNED_BYTE] : [gl.UNSIGNED_BYTE]); },
        () => { made.dye = alsoSmall(drawInto(once[1], 1024, 512)); },
        ...made.planet.map((one, i) => () => {
          one.bare = alsoSmall(cut(once[2], 1024, 1024, i), i < 2);
          if (i === 1) one.bare = withBubbles(one.bare);
          one.ring = cut(once[3], 1024, 256, i);
        }),
        () => { made.things = floating.map(({ planet, box, shape }) => cut(once[4], Math.round(box[2] * 420), Math.round(box[3] * 420), planet, { uBox: box, uShape: shape })); made.tall = view.uMobile; },
        () => {
          gl.deleteTexture(planets[3].texture);
          planets[3].texture = null;
          for (const part of Object.values(parts)) use(part, {});   // a program that has failed says so here
        },
        () => { made.beer = lonelyBeer(); },
      ]) {
        // The liquids are cut out of all three pictures.
        if (!await turn(() => images.every((_, i) => planets[i].uploaded))) return;
        step();
      }
      stir = made;
      schedule();
    } catch (error) {
      console.warn('The planets fade into each other without a swirl.', error);
    }
  }

  function syncImages() {
    if (!state) return;
    images.forEach((image, index) => {
      const planet = planets[index];
      // A phone turned sideways loads the wide picture. Until it is here the page's still picture stands in, or the upright one is pulled into an egg.
      if (!image.complete) planet.uploaded = '';
      if (!image.complete || !image.naturalWidth || planet.uploaded === image.currentSrc) return;
      if (!upload(planet, image)) setTimeout(syncImages, 60);
      if (stir?.beer) {
        gl.deleteTexture(stir.beer);
        stir.beer = null;
      }
    });
    // The stirred glass travels together with the two later planets, as soon as the first one is here.
    // Where the page opens further down it waits, and leaves the line to what is seen there.
    if (visible && images[0].complete && images[0].naturalWidth) glass.src ||= swirl;
    // All three pictures have the same shape.
    const ready = images.find(image => image.naturalWidth);
    if (ready) {
      const mobile = phone.matches;
      const [across, down] = getComputedStyle(ready).objectPosition.split(' ').map(place => parseFloat(place) / 100);
      const ratio = canvas.clientWidth / canvas.clientHeight;
      const imageRatio = ready.naturalWidth / ready.naturalHeight;
      view = {
        uCover: [Math.min(1, ratio / imageRatio), Math.min(1, imageRatio / ratio)],
        uAnchor: [across, 1 - down],   // the still pictures and this one share a place, set in the styles
        uMobile: Number(mobile),
        uAspect: imageRatio,
        discs: mobile ? discs.tall : discs.wide,
      };
    }
    schedule();
  }

  function resize() {
    if (!state) return;
    const { clientWidth: width, clientHeight: height } = canvas;
    // A phone has up to three dots for each point of the page. It gets a few more than the 800 of its picture: a liquid that moves is
    // read between them, and would look softer than the still picture.
    const most = phone.matches ? Math.max(1.2, Math.min(2, 900 / Math.max(width, height, 1))) : Math.min(1.2, 1500 / (width || 1));
    const scale = Math.min(devicePixelRatio || 1, most);
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    aimAt(null, canvas.width, canvas.height);
    syncImages();
  }

  // Everything that is drawn follows from this one place. So the same place always shows the same picture, from above and from below.
  function placeAt(place) {
    scroll = place;
    ahead = 1 - between(Math.min(Math.abs(place - 1 / 3), Math.abs(place - 2 / 3)), .125, .16);   // site.js says where each change is
    const beer = turned(1 / 3, place), wine = turned(2 / 3, place);
    from = Number(wine > 0);
    fade = wine || beer;
    [1 - beer, beer - wine, wine].forEach((weight, index) => {
      if (weight > 0 && !shown[index]) since[index] = performance.now();
      shown[index] = weight > 0;
    });
  }

  // One step towards the page. Over a far jump, as by a link, it does not play the whole journey, and it never stays far behind.
  function walk(now) {
    if (!turned) return;
    if (!drawn) drawn = { place: goal, speed: 0 };
    else if (drawn.place !== goal || drawn.speed) {
      drawn = follow(drawn, goal, Math.max(0, now - lastWalk) / 1000);
      drawn.place = clamp(drawn.place, goal - .3, goal + .3);
      lastMove = now;
    }
    lastWalk = now;
    placeAt(drawn.place);
  }

  // Learns from the milliseconds since the last picture how many dots a change may have here. A change costs about three times as much
  // as a planet at rest. So a computer that is late now and then on the way to one starts it with fewer dots at once.
  function pace(gap) {
    machine.tell(gap);
    if (gap >= 400) return;   // a pause
    good = gap > 24 ? 0 : good + 1;
    gaps.push(gap);
    if (gaps.length > 8) gaps.shift();
    if (least === 1) {
      if (!machine.slow && gaps.filter(one => one > 24).length < 4) return;
      least = FEWER;
      gaps = [];
    } else if (ahead === 1 && gaps.length > 5) {
      const middle = gaps.sort((a, b) => a - b)[gaps.length >> 1];
      if (middle > 20) least = Math.max(LEAST, least * Math.sqrt(17 / middle));
      gaps = [];
    } else if (machine.quick && !ahead && good > needed) {
      // A second without delay: perhaps it was something else that was slow. So this computer gets another chance, and each time it
      // has to wait twice as long for the next one. It begins where a planet is at rest, so that nobody sees it.
      [least, needed, gaps] = [1, needed * 2, []];
    }
  }

  // Where the hops and the grapes are at this moment of a change.
  function whereThings(time) {
    const seen = [];
    floating.forEach(({ planet, box, path, when, front, rides, behind }, i) => {
      // The phone's picture ends before the two at the left. What was cut out of it lacks them, too, after the phone was turned.
      if (planet !== from && planet !== from + 1 || rides && !from || (view.uMobile || stir.tall) && box[0] < -1.2) return;
      let at, end, size, turn, hidden;
      if (path) {
        const [a, b, c, d] = when, there = from ? 1 - between(fade, c, d) : between(fade, a, b);
        if (!there) return;
        [at, end] = [path(there), path(1)];
        turn = (1 - there) * (front ? 1.1 : -.5);
        size = front ? .7 + .3 * between(there, .1, .9) : .85 + .15 * there;
        hidden = there < (front || 1);
      } else {
        // It comes along with the front of the wine and stays behind in its place.
        const late = rides - (way(fade) - behind), k = .012, on = late > k ? rides - late : late < -k ? rides : rides - (late + k) ** 2 / (4 * k);
        const near = way => .8 - .2 * Math.sin(2 * Math.PI * (.25 - way));
        [at, end] = [orbit(on, fade), orbit(rides, 0)];
        at[1] += .03 * fade * (1 - fade) * Math.sin(time * .8 + i);
        turn = 2.2 * (rides - on);
        size = near(on) / near(rides);
        hidden = on < .25;
      }
      seen.push({
        texture: stir.things[i], uBehind: Number(hidden),
        uAt: [0, 1].map(k => box[k] + box[k + 2] / 2 + at[k] - end[k]), uSize: [box[2] * size, box[3] * size], uTurn: [Math.cos(turn), Math.sin(turn)],
      });
    });
    return seen;
  }

  // The front of the new drink throws up drops. They fall back into the ring. The beer is thinner than the wine: it throws more of
  // them, of more different sizes, and ahead of its front.
  function whereDrops() {
    const seen = [];
    for (let i = 0; i < (from ? 14 : 24); i++) {
      const start = 1 - (from ? .15 : .085) * i, flown = (start - across(fade) + .08) / .42;
      if (flown < 0 || flown > 1) continue;
      const x = start - flown * ((from ? .16 : .4) + .14 * any(i, .414)), [, y] = orbit(wayTo(x), fade);
      seen.push([x, y + .02 + (.64 + .64 * any(i, .732)) * flown * (1 - flown), from ? .013 + .017 * any(i, .618) : .009 + .022 * any(i, .618) ** 2, i % 2]);
    }
    return seen;
  }

  // Bubbles go up through the beer, from the ring to the foam.
  function whereBubbles(time) {
    const seen = [];
    for (let i = 0; i < 26; i++) {
      const begin = from ? .02 + .4 * any(i, .618) : .24 + .34 * any(i, .618), risen = (fade - begin) / .4;
      if (risen < 0 || risen > 1 || seen.length === 16) continue;
      const x = -.62 + 1.3 * any(i, .7549) + .014 * Math.sin(8 * risen + i);
      const y = -.62 + .5 * any(i, .5698) + (.55 + .4 * any(i, .414)) * risen + .02 * fade * (1 - fade) * Math.sin(time * .7 + i);
      if (Math.hypot(x, y) < .93) seen.push([x, y, (.011 + .02 * any(i, .732) ** 2) * between(risen, 0, .15) * (1 - between(risen, .9, 1)), i % 2]);
    }
    return seen;
  }

  function drawRounds(values, all, planet, uInside) {
    if (!all.length) return;
    const [x, y, r] = view.discs[planet];
    show(planets[planet].texture, 0);
    use(stir.parts.round, {
      ...values, uThing: 0, uInside,
      uRound: [...all, ...Array(16 - all.length).fill([0, 0, 0, 0])],
      uPieces: roundOnes[planet].map(([atX, atY, size]) => [x + atX * r / view.uAspect, y + atY * r, size * r / view.uAspect, size * r]),
    });
    drawShape('rounds', gl.TRIANGLES, 6 * all.length);
  }

  // A planet at rest, or a part of it over the one before.
  function drawRest(now, planet, uShare, uCalm) {
    show(planets[planet].texture, 0);
    use(state, {
      ...view, uPicture: 0, uDisc: view.discs[planet], uKind: planet, uShare, uCalm,
      uTime: (now - since[planet]) / 1000,
      uScroll: scroll,
      uPointer: [pointer.x, pointer.y],
      uPointerWake: lastPointer && now - lastPointer < 3000 ? Math.exp(-(now - lastPointer) / 470) : 0,
    });
    if (uShare < 1) gl.enable(gl.BLEND);
    drawShape('page', gl.TRIANGLES);
    gl.disable(gl.BLEND);
  }

  // The beer at rest. Bubbles rise in thin columns, the big ones faster, and are gone before they reach the foam.
  function drawBubbles(time, uShow) {
    const all = [];
    for (let i = 0; i < 128; i++) {
      const x = -.86 + 1.72 * any(i % 37, .618), side = Math.sqrt(1 - x * x), low = -.92 * side, high = Math.min(.52, .9 * side);
      const size = .007 + .016 * any(i, .732) ** 3, risen = (time * (.13 + 7 * size) / (high - low) + any(i, .5698)) % 1;
      all.push([x + .006 * Math.sin(3 * time + i), low + (high - low) * risen, size * between(risen, 0, .1) * (.75 + .25 * risen) * (1 - between(risen, .93, 1)), i % 2]);
    }
    const [x, y, r] = view.discs[1], [, , size] = roundOnes[1][0];
    show(planets[1].texture, 0);
    show(stir.planet[1].ring, 1);
    show(stir.things[0], 2);
    use(stir.parts.bubble, {
      ...view, uDisc: view.discs[1], uThing: 0, uRing: 1, uHop: 2, uBox: floating[0].box, uShow,
      uSoft: [.07 * size * r / view.uAspect, .07 * size * r],
      uPieces: roundOnes[1].map(([atX, atY, size]) => [x + atX * r / view.uAspect, y + atY * r, size * r / view.uAspect, size * r]),
    });
    gl.enable(gl.BLEND);
    for (let i = 0; i < all.length; i += 16) {
      use(stir.parts.bubble, { uRound: all.slice(i, i + 16) });
      drawShape('rounds', gl.TRIANGLES);
    }
    gl.disable(gl.BLEND);
  }

  function drawThings(values, all) {
    if (all.length) use(stir.parts.thing, { ...values, uThing: 0 });
    for (const { texture, ...how } of all) {
      show(texture, 0);
      use(stir.parts.thing, how);
      drawShape('piece');
    }
  }

  // Draws the change over what is there, or only one step of it. here: 0 to 1, where the stirred glass has arrived late.
  function drawChange(now, here, shown, only) {
    stir.beer ||= stir.lonelyBeer();
    const [one, two] = view.discs.slice(from), { parts, flow, dye, planet } = stir;
    [dye, flow, planet[from].bare, planet[from + 1].bare, planet[from].ring, planet[from + 1].ring].forEach((texture, i) => show(texture, 2 + i));
    // A slow drift: the stirring goes a little to and fro by itself.
    const at = fade + .032 * fade * (1 - fade) * Math.sin(now / 2000), n = Math.min(Math.floor(at * 23), 22), front = across(fade);
    const last = 10 + 24 * between(fade, .82, .95);   // in the end thin layers have to be gone
    const values = {
      uFrom: from, uFade: fade, ...view, uBefore: 0, uAfter: 1,
      uHere: here,
      uShow: shown,
      uDiscs: [one, two],
      uDisc: one.map((value, i) => value + (two[i] - value) * fade),
      uDye: 2, uFlow: 3, uBareBeer: from ? 4 : 5, uBareDark: from ? 5 : 4, uRingBefore: 6, uRingAfter: 7,
      uEnds: ends(fade), uHand: hand(fade), uFront: front, uSag: sag(fade),
      uDrop: Number(fade > (from ? .773 : .796)),   // when stir.py lets the edge beside it turn
      uTint: from ? [.084, 1.05, 1.54] : [.33, 1.15, 3.2],   // wine, or whiskey
      uThin: from ? [last, 3.7, 28] : [30 - 22 * between(fade, .1, .45), 2.5, last + 14],
      uRisen: .22 * fade,   // the bubbles go up on the way
      uTorn: .1 * between(fade, .25, .6) - .05,
      uAlone: [1 - between(fade, .3, .45), between(fade, .52, .68)],
      uMoments: [n, n + 1].flatMap(moment => [(moment % 5 + .5) / 5, (4.5 - Math.floor(moment / 5)) / 5]),
      uBetween: [at, at * 23 - n],
    };
    gl.enable(gl.BLEND);
    const around = whereThings(now / 1000);
    show(from ? stir.beer : planets[from].texture, 0);
    show(from ? planets[from + 1].texture : stir.beer, 1);
    const steps = [
      () => {
        use(parts.space, values);
        drawShape('space');
      },
      () => drawThings(values, around.filter(one => one.uBehind)),
      () => {
        use(parts.ball, values);
        drawShape('ball', gl.TRIANGLE_FAN);
      },
      () => {
        drawRounds(values, whereBubbles(now / 1000), 1, 1);
        drawRounds(values, whereDrops(), from + 1, 0);
      },
      () => {
        use(parts.band, { ...values, uRingBeer: from ? 6 : 7, uTip: 1 - between(Math.abs(front), .8, 1), uPour: between(fade, .2, .42) * (1 - between(fade, .66, .9)) });
        drawShape('band');
      },
      () => drawThings(values, around.filter(one => !one.uBehind)),
    ];
    for (const step of only === undefined ? steps : [steps[only]]) step();
    gl.disable(gl.BLEND);
  }

  function draw(now, atOnce) {
    frame = 0;
    walk(now);
    // Where nobody scrolls, a fast computer still draws every picture. For others 30 a second have to be enough, and for the slow drift
    // in the middle of a change 16. One that is not known yet goes on for a moment after the scroll, to show what it can do, and
    // for one after loading.
    const quick = machine.quick && least === 1, rests = now - lastMove > (quick || machine.slow ? 400 : 1100);
    const trying = rests && machine.learning && !state.filling, still = rests && !trying;
    if (still && !quick && !atOnce && !stir?.untried && now - lastDrawn < (fade % 1 ? 60 : 30)) {
      lastTick = 0;
      return schedule();
    }
    const [before, after] = [planets[from], planets[from + 1]];
    // Until a picture has arrived, the page shows its own still pictures.
    if (fade < 1 && !before.uploaded || fade > 0 && !after.uploaded) {
      visual.classList.remove('has-liquid');
      lastTick = 0;
      return;
    }
    // Before a change the liquid settles with the scroll, and after it, it wakes up slowly.
    calmed = Math.max(ahead, calmed - (now - lastDrawn) / 900);
    // Only pictures one right after the other tell how fast this computer is, and only while nothing is being prepared beside them.
    // That first trial does not decide yet how many dots a change gets: the page may still be busy.
    if (lastTick && !state.filling && !stir?.untried && (quick || !still)) (trying ? machine.tell(now - lastTick) : pace(now - lastTick));
    lastTick = now;
    lastDrawn = now;
    // The first drawing with a program takes long. So each step of the change, the bubbles and the planet are drawn once where nobody
    // sees it: the planets cover it. And once more into the smaller picture, because a chip gets a program ready for each of the two.
    if (stir?.untried) {
      const real = fade, turn = --stir.untried, step = turn % 8;
      fade = .5;
      size = FEWER;
      if (turn > 7) aimSmall();
      if (step < 6) drawChange(now, 1, 1, step);
      else if (step === 6) drawBubbles(now / 1000, 1);
      else drawRest(now, from, 1, 1);
      if (turn > 7) aimAt(null, canvas.width, canvas.height);
      if (turn === 8) showSmall();
      fade = real;
      if (!stir.untried) {
        stir.since = now;
        visual.classList.add('has-swirl');   // the checks wait for it
      }
    }
    // Fewer dots come and go with the place of the scroll, and after it the planet gets sharp within a quarter of a second.
    const share = 1 - (1 - Math.min(1, Math.max(least, ROWS / canvas.height))) * ahead * (1 - between(now - lastMove, 120, 370));
    size = atOnce || share > .98 ? 1 : share;
    // The swirl begins and ends as the planet at rest. Where it arrives late, it comes in over the plain fade.
    const here = stir ? between(now - stir.since, 0, 600) : 0;
    const edge = Math.min(fade, 1 - fade), shown = here * between(edge, 0, .045);
    if (size < 1) aimSmall();
    if (shown < 1) {
      const rest = here < 1 ? fade : Math.round(fade);
      if (rest < 1) drawRest(now, from, 1, here * calmed);
      if (rest > 0) drawRest(now, from + 1, rest, here * calmed);
    }
    if (here > 0 && fade % 1) drawChange(now, here, shown);
    if (here > 0 && !(fade % 1) && from + fade === 1) drawBubbles(now / 1000, here * (1 - calmed));
    if (size < 1) showSmall();
    visual.classList.add('has-liquid');
    glass.src ||= swirl;
    if (!state.filled) fillGlass();
    schedule();
  }

  function schedule() {
    if (state && visible && moving && !held && !document.hidden && !frame) {
      frame = requestAnimationFrame(draw);
    }
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = lastTick = 0;
  }

  for (const image of images) image.addEventListener('load', syncImages);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    state = stir = null;
    visual.classList.remove('has-liquid', 'has-swirl');
    stop();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    prepare();
    resize();
  });
  // A new size empties the canvas, so it is filled again before anybody sees that, also behind the open guide.
  new ResizeObserver(() => {
    resize();
    resized = true;
    if (!state || !moving || !lastDrawn) return;
    stop();
    draw(performance.now(), true);
  }).observe(canvas);
  watchSight(canvas, sight => {
    visible = sight;
    if (visible) schedule();
    else stop();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else schedule();
  });

  prepare();
  resize();
  return {
    setPointer(x, y) {
      pointer.x = (x + 1) * .5;
      pointer.y = (1 - y) * .5;
      lastPointer = performance.now();
    },
    // progress: from 0 to 1. fadedIn(edge, progress): how far the drink whose change is at this edge has faded in there.
    setScroll(progress, fadedIn) {
      turned = fadedIn;
      // Out of sight, and over a far jump, it is there at once. So it is in a window of a new size, where the same scroll is another place.
      if (!visible || !lastDrawn || resized || Math.abs(progress - goal) > .3) drawn = null;
      resized = false;
      goal = progress;
      schedule();
    },
    // At rest behind something, so that the browser works out the blur in front of them only once.
    hold(on) {
      held = on;
      if (held) stop();
      else schedule();
    },
    setMotion(enabled) {
      if (moving === enabled) return;
      moving = enabled;
      if (enabled) {
        since.fill(performance.now());
        drawn = null;
        schedule();
      } else {
        stop();
        visual.classList.remove('has-liquid');
      }
    },
  };
}
