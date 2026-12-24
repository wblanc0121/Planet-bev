// One canvas draws all three planets, and how one turns into the next.
import { between, calm, clamp } from './voyage.js';
import { band, bare, cutout, inside, lonely, outside, rings, round, slopes, thing, unpack, vertexBall, vertexBand, vertexRound, vertexThing } from './bloom.glsl.js';

const vertexSource = `
  attribute vec2 aPosition;
  varying vec2 vScreen;
  void main() {
    vScreen = aPosition * .5 + .5;
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }`;

const fragmentSource = `
  precision highp float;
  varying vec2 vScreen;
  uniform sampler2D uBefore;   // the planet that fades out
  uniform sampler2D uAfter;    // the planet that fades in
  uniform float uFrom;         // 0: whiskey to beer, 1: beer to wine
  uniform float uFade;         // 0: only the first, 1: only the second. Between them a plain fade, until the stirred glass is here
  uniform vec2 uTimes;         // seconds since each of the two came into view
  uniform vec2 uCover;
  uniform vec2 uAnchor;
  uniform vec2 uPointer;
  uniform float uScroll;
  uniform float uPointerWake;
  uniform float uMobile;
  uniform float uCalm;         // 1: it stands as still as its picture
  float fizz(vec2 p,float rate,float time){
    p.y -= time*rate;
    vec2 cell=floor(p);
    float noise=fract(sin(dot(cell,vec2(41.7,289.2)))*1247.3);
    vec2 d=fract(p)-vec2(.3+.4*noise+.09*sin(time*2.+cell.y),.5);
    float r=length(d);
    float size=.045+.09*noise;
    return step(.62,noise)*(.9-smoothstep(.0,.024,abs(r-size))*.9)*(.6+d.y*3.);
  }
  vec3 planet(sampler2D artwork, float kind, float time, vec2 uv, vec2 q) {
    vec3 base = texture2D(artwork, uv).rgb, color = base;
    float amber = smoothstep(.09,.55,base.r) * smoothstep(.02,.28,base.r-base.b);
    float region = mix(smoothstep(.28,.57,uv.x), 1.0-smoothstep(.50,.64,uv.y), uMobile);
    float weight = amber * region;
    float r=length(q);
    float mask=1.-smoothstep(.33,.44,r);
    float phase=time*1.7+uScroll*16.;
    // Only light liquid moves. The dark around it, most of the picture, needs none of this.
    if (weight > .002) {
      float wake = 0.;
      if (uPointerWake > 0.) {
        float distanceToPointer = length((vScreen - uPointer) * vec2(1.2,1.0));
        wake = sin(distanceToPointer * 57.0 - time * 8.0) * exp(-distanceToPointer * 5.2) * uPointerWake;
      }
      float flow = sin(uv.x * 38.0 - uv.y * 52.0 - time * 1.8 + uScroll * 5.0);
      float refraction = cos(uv.x * 51.0 + uv.y * 39.0 + time * 1.12 - uScroll * 3.5);
      vec2 displacement = vec2(flow * .0024 + wake * .008, refraction * .0034 + wake * .013);
      if(kind>1.5){
        float turn=mask*(.085*sin(phase-r*15.)+.16*sin(.72*phase));
        displacement+=vec2(-q.y,q.x)*turn;
      }else if(kind<.5){
        displacement.y+=.009*mask*sin(phase*1.5+q.x*19.+q.y*7.);
      }
      color = texture2D(artwork, uv + weight * (1. - uCalm) * displacement).rgb;
      float glint = .5 + .5 * sin(uv.x * 12.0 - uv.y * 18.0 - time * .92 + uScroll * 2.0);
      glint *= glint; glint *= glint; glint *= glint;
      color += vec3(.16,.077,.023) * (glint * .33 + wake * .39) * weight * (1. - uCalm);
    }
    if(kind>.5 && kind<1.5 && mask>0.){
      float bubbles=fizz(q*15.,1.2,time)+.6*fizz(q*28.,2.9,time);
      color+=vec3(1.,.9,.54)*bubbles*mask*(1.-uCalm);
    }
    float line=abs(q.y-.39*q.x), rim=max(0.,1.-abs(r-.408)*40.)*step(.002,weight);
    if(line<.18 || rim>0.){
      float wave=.5+.5*cos(q.x*6.-phase*1.7), sweep=wave*wave;
      sweep*=sweep; sweep*=sweep*wave*wave*(1.-uCalm);
      color+=base*exp(-line*32.)*sweep*.95;
      color+=vec3(.95,.6,.36)*rim*rim*rim*sweep*weight;
    }
    return min(color, 1.);
  }

  void main() {
    vec2 uv = (vScreen - uAnchor) * uCover + uAnchor;
    vec2 center = mix(vec2(.68,.50),vec2(.5,.5),uMobile);
    vec2 q=(uv-center)*vec2(mix(1.78,1.,uMobile),1.);
    vec3 color = vec3(0.);
    if (uFade < 1.) color += (1. - uFade) * planet(uBefore, uFrom, uTimes.x, uv, q);
    if (uFade > 0.) color += uFade * planet(uAfter, uFrom + 1., uTimes.y, uv, q);
    gl_FragColor = vec4(color, 1.);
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

// Drops and bubbles look like these two in the picture of the beer, and like these two in that of the wine: middle and radius.
const roundOnes = { 1: [[-.099, .2744, .0335], [-.6448, .2345, .033]], 2: [[.801, -.923, .054], [-.628, .247, .03]] };
const any = (i, k) => (i * k + .37) % 1;   // scattered, but always in the same way

export function startPlanets({ visual, canvas, images, moving }) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;

  const pointer = { x: .75, y: .48 };
  let lastPointer = 0;
  let scroll = 0;
  let from = 0;
  let fade = 0;
  let visible = true;
  let held = false;     // the drink guide lies over the planets
  let frame = 0;
  let state;
  let stir = null;      // what draws the change, once the stirred glass is here
  let planets;
  let view;
  const glass = new Image();
  const since = images.map(() => performance.now());
  const shown = [true, true, true];

  // The share of the full resolution in use now, and the share that fades use on this device.
  let size = 1;
  let fadeSize = 1;
  let gaps = [];
  let lastFrame = 0;
  let lastScroll = 0;
  let lastDrawn = 0;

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
    use(state, { uBefore: 0, uAfter: 1 });
    if (glass.naturalWidth) fillGlass();
  }

  function upload(planet, image) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, planet.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    // WebKit refuses a picture that it is decoding at this moment. The page keeps its still one until a later try works.
    const refused = gl.getError() === gl.INVALID_VALUE;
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
    // From here on, drawings go to the page again.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(target);
    gl.viewport(0, 0, canvas.width, canvas.height);
    return texture;
  }

  // The stirred glass comes last, when the first planet already moves, and only while nobody is on the way.
  async function fillGlass() {
    const mine = state;
    if (!mine || !gl.getExtension('OES_standard_derivatives')) return;
    try {
      const parts = { space: build(vertexBall, outside), ball: build(vertexBall, inside), band: build(vertexBand, band), thing: build(vertexThing, thing), round: build(vertexRound, round) };
      const once = [unpack, slopes, bare, rings, cutout, lonely].map(source => build(vertexSource, source));
      // Asking for a program too early would hold up the page, and so would its first drawing, which is why draw() makes one unseen.
      const parallel = gl.getExtension('KHR_parallel_shader_compile');
      const translated = ({ program }) => !parallel || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR);
      do {
        await calm();
        if (state !== mine) return;
      } while (![...Object.values(parts), ...once].every(translated) || !upload(planets[3], glass));
      if (!planets[3].uploaded) return;
      // Finer steps than a byte has, where the device can draw them.
      const fine = gl.getExtension('OES_texture_half_float_linear') && gl.getExtension('EXT_color_buffer_half_float') && gl.getExtension('OES_texture_half_float');
      const cut = (part, width, height, uPlanet, more) => drawInto(part, width, height, { uPlanet, uCut: view.discs[uPlanet], uAspect: view.uAspect, ...more });
      const lonelyBeer = () => cut(once[5], images[1].naturalWidth, images[1].naturalHeight, 1);   // again for each new picture
      // Where a lot of liquid is pressed into little room, it is seen from further away, or hair-thin lines run over the planet.
      const alsoSmall = texture => {
        show(texture, 0);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
        return texture;
      };
      const made = { parts, planet: images.map(() => ({})), things: [], lonelyBeer, untried: 6 };
      for (const step of [
        () => { made.flow = drawInto(once[0], 1280, 1280, {}, fine ? [fine.HALF_FLOAT_OES, gl.UNSIGNED_BYTE] : [gl.UNSIGNED_BYTE]); },
        () => { made.dye = alsoSmall(drawInto(once[1], 1024, 512)); },
        ...made.planet.map((one, i) => () => {
          one.bare = alsoSmall(cut(once[2], 1024, 1024, i));
          one.ring = cut(once[3], 1024, 256, i);
        }),
        () => { made.things = floating.map(({ planet, box, shape }) => cut(once[4], Math.round(box[2] * 420), Math.round(box[3] * 420), planet, { uBox: box, uShape: shape })); },
        () => {
          gl.deleteTexture(planets[3].texture);
          planets[3].texture = null;
          for (const part of Object.values(parts)) use(part, {});   // a program that has failed says so here
        },
        () => { made.beer = lonelyBeer(); },
      ]) {
        // Each step has a calm moment of its own. The liquids are cut out of all three pictures, so it waits for them, too.
        await calm();
        while (state === mine && images.some((_, i) => !planets[i].uploaded)) {
          if (images.some(image => image.currentSrc && image.complete && !image.naturalWidth)) return;
          await new Promise(done => setTimeout(done, 200));
          await calm();
        }
        if (state !== mine) return;
        step();
      }
      stir = { ...made, since: performance.now() };
      visual.classList.add('has-swirl');   // the checks wait for it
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
    // All three pictures have the same shape.
    const ready = images.find(image => image.naturalWidth);
    if (ready) {
      const mobile = matchMedia('(max-width: 650px)').matches;
      const ratio = canvas.clientWidth / canvas.clientHeight;
      const imageRatio = ready.naturalWidth / ready.naturalHeight;
      view = {
        uCover: [Math.min(1, ratio / imageRatio), Math.min(1, imageRatio / ratio)],
        uAnchor: [.5, mobile ? .43 : .5],
        uMobile: Number(mobile),
        uAspect: imageRatio,
        discs: mobile ? discs.tall : discs.wide,
      };
    }
    schedule();
  }

  function resize() {
    if (!state) return;
    const scale = Math.min(devicePixelRatio || 1, 1.2, 1500 / (canvas.clientWidth || 1)) * size;
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    syncImages();
  }

  // Where fades run slowly, draw the next ones with fewer pixels. Planets at rest always stay sharp.
  function pace(now, still) {
    const gap = now - lastFrame;
    lastFrame = now;
    const fading = fade > 0 && fade < 1;
    // A gap of 400 or more is a pause, not a slow frame.
    if (fading && gap < 400 && gaps.push(gap - (still ? 70 : 0)) === 24) {
      const manyLate = gaps.sort((a, b) => a - b)[17] > 20;
      if (manyLate) fadeSize = Math.max(.7, fadeSize * .85);
      gaps = [];
    }
    const next = fading ? fadeSize : 1;
    if (next !== size) {
      size = next;
      resize();
    }
  }

  // Where the hops and the grapes are at this moment of a change.
  function whereThings(time) {
    const seen = [];
    floating.forEach(({ planet, box, path, when, front, rides, behind }, i) => {
      // The phone's picture ends before the two at the left.
      if (planet !== from && planet !== from + 1 || rides && !from || view.uMobile && box[0] < -1.2) return;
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

  // The front of the new drink throws up drops. They fall back into the ring.
  function whereDrops() {
    const seen = [];
    for (let i = 0; i < 14; i++) {
      const start = 1 - .15 * i, flown = (start - across(fade) + .08) / .42;
      if (flown < 0 || flown > 1) continue;
      const x = start - flown * (.16 + .14 * any(i, .414)), [, y] = orbit(wayTo(x), fade);
      seen.push([x, y + .02 + (.64 + .64 * any(i, .732)) * flown * (1 - flown), .013 + .017 * any(i, .618), i % 2]);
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
    const values = {
      uFrom: from, uFade: fade, ...view, uBefore: 0, uAfter: 1,
      uHere: here,
      uShow: shown,
      uDiscs: [one, two],
      uDisc: one.map((value, i) => value + (two[i] - value) * fade),
      uDye: 2, uFlow: 3, uBareBefore: 4, uBareAfter: 5, uRingBefore: 6, uRingAfter: 7,
      uEnds: ends(fade), uHand: hand(fade), uFront: front, uSag: sag(fade),
      uDrop: Number(fade > (from ? .773 : .796)),   // when stir.py lets the edge beside it turn
      uThin: 10 + 24 * between(fade, .82, .95),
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

  function draw(now) {
    frame = 0;
    // Where nobody scrolls, 30 pictures a second are enough, and for the slow drift in the middle of a change 16.
    const still = now - lastScroll > 250;
    if (still && now - lastDrawn < (fade % 1 ? 60 : 30)) return schedule();
    const [before, after] = [planets[from], planets[from + 1]];
    // Until a picture has arrived, the page shows its own still pictures.
    if (fade < 1 && !before.uploaded || fade > 0 && !after.uploaded) {
      visual.classList.remove('has-liquid');
      return;
    }
    lastDrawn = now;
    pace(now, still);
    // The first drawing with a program takes long. So while nobody scrolls, each step of the change is drawn once where nobody sees
    // it: the planet at rest covers it at once.
    if (stir?.untried && still && !(fade % 1) && before.uploaded && after.uploaded) {
      const rest = fade;
      fade = .5;
      drawChange(now, 1, 1, --stir.untried);
      fade = rest;
    }
    // The swirl begins and ends as the planet at rest. Where it arrives late, it comes in over the plain fade.
    const here = stir ? between(now - stir.since, 0, 600) : 0;
    const edge = Math.min(fade, 1 - fade), shown = here * between(edge, 0, .045);
    if (shown < 1) {
      show(before.texture, 0);
      show(after.texture, 1);
      use(state, {
        uFrom: from, ...view, uBefore: 0, uAfter: 1,
        uFade: here < 1 ? fade : Math.round(fade),
        uCalm: here * between(edge, 0, .03),
        uTimes: [(now - since[from]) / 1000, (now - since[from + 1]) / 1000],
        uScroll: scroll,
        uPointer: [pointer.x, pointer.y],
        uPointerWake: lastPointer && now - lastPointer < 3000 ? Math.exp(-(now - lastPointer) / 470) : 0,
      });
      drawShape('page', gl.TRIANGLES);
    }
    if (here > 0 && fade % 1) drawChange(now, here, shown);
    visual.classList.add('has-liquid');
    if (!glass.src) glass.src = './assets/planet-swirl.webp';
    schedule();
  }

  function schedule() {
    if (state && visible && moving && !held && !document.hidden && !frame) {
      frame = requestAnimationFrame(draw);
    }
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  for (const image of images) image.addEventListener('load', syncImages);
  glass.addEventListener('load', fillGlass);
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
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) schedule();
    else stop();
  }).observe(canvas);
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
    // beer and wine say how far each has faded in, from 0 to 1.
    setScroll(progress, beer, wine) {
      if (scroll !== progress) lastScroll = performance.now();
      scroll = progress;
      from = Number(wine > 0);
      fade = wine || beer;
      [1 - beer, beer - wine, wine].forEach((weight, index) => {
        if (weight > 0 && !shown[index]) since[index] = performance.now();
        shown[index] = weight > 0;
      });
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
        schedule();
      } else {
        stop();
        visual.classList.remove('has-liquid');
      }
    },
  };
}
