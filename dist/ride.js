// A drone the size of an ant follows the whiskey out of the bottle and down into the glass.
// Scrolling says where on the flight it should be. The drone has weight, so it follows a little later.
import * as THREE from './assets/vendor/three.module.min.js';
import { makeWorld } from './ride-world.js';
import { makeLiquor } from './ride-liquor.js';
import { makeGlass } from './ride-glass.js';

const clamp = (n, low = 0, high = 1) => Math.max(low, Math.min(high, n));
const smooth = (from, to, n) => { const t = clamp((n - from) / (to - from)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// Places on the flight: beside the falling whiskey, and at the surface of the drink.
const BESIDE = .24;
const SURFACE = .67;
const STEPS = 700;

// From best to cheapest: share of the full resolution, and how finely edges are smoothed.
const LEVELS = [[1, 4], [.85, 4], [.85, 0], [.7, 0], [.6, 0], [.5, 0]];
const COSTS = [1, .75, .5, .35, .26, .19];   // about how long a frame takes on each level

// The whole flight, worked out in advance: place and direction for every step.
// tall: on an upright phone the whiskey has to stay below or above, because there is no room beside it.
function planFlight({ size, stream }, tall) {
  const drop = size.lip - size.surface;
  const places = [], ahead = new THREE.Vector3(), axis = new THREE.Vector3(), out = new THREE.Vector3(), side = new THREE.Vector3();
  const curve = points => new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));

  // Half around the falling whiskey. fall is the time it has been falling: 0 at the lip, 1 at the drink.
  const START = .37;
  const beside = fall => {
    const y = size.lip - fall * fall * drop;
    axis.set(-4.1, -2 * fall * drop, 0).normalize();
    out.set(0, 0, 1).cross(axis).normalize();
    side.crossVectors(axis, out);
    const around = mix(Math.PI, 2 * Math.PI, smooth(START - .1, .95, fall));
    // Close enough to touch it, but wide at the rim to see the glass fly by.
    const away = 1.15 + 1.1 * smooth(.76, .9, fall) * (1 - smooth(.9, 1, fall));
    return stream(y).addScaledVector(out, away * Math.cos(around)).addScaledVector(side, away * Math.sin(around));
  };
  // It starts above the neck of the bottle, flies out over the lip and tips down with the whiskey, like a boat over a waterfall.
  const launch = curve([[7.6, 37.1, 2.3], [5.8, 36.6, 1.3], [3.9, 36.1, .5], [2, 35, .1], [.95, 33, 0], beside(START).toArray()]);
  // After the plunge it pulls up and glides between the ice cubes to the wall of the glass.
  const inside = curve([[.24, 5.4, -.1], [.22, size.surface, -.05], [.3, 3.75, 0], [.75, 3.3, .05], [1.45, 3.3, .08], [2.2, 3.5, .04], [2.85, 3.75, -.05]]);

  for (let i = 0; i <= STEPS; i++) {
    const trip = i / STEPS;
    if (trip < BESIDE) {
      const way = trip / BESIDE;
      places.push(launch.getPointAt(way * mix(.8, 1, way)));   // gathering speed
    }
    else if (trip < SURFACE) {
      const way = (trip - BESIDE) / (SURFACE - BESIDE);
      places.push(beside(Math.sqrt(mix(START * START, 1, way * mix(.75, 1, way)))));
    }
    else places.push(inside.getPoint(mix(1 / 6, 1, 1 - (1 - (trip - SURFACE) / (1 - SURFACE)) ** 1.6)));
  }

  // Rounds off every corner, as weight would.
  const soften = (list, width) => list.map((_, i) => {
    const sum = new THREE.Vector3();
    let total = 0;
    for (let j = -width; j <= width; j++) {
      const share = Math.exp(-4 * (j / width) ** 2);
      sum.addScaledVector(list[clamp(i + j, 0, list.length - 1)], share);
      total += share;
    }
    return sum.divideScalar(total);
  });
  const path = soften(places, 14);

  const toStream = new THREE.Vector3();
  const noses = soften(path.map((place, i) => {
    // It looks where it is going, and far ahead over the lip.
    const lead = 6 + Math.round(50 * smooth(.02, .09, i / STEPS) * (1 - smooth(.13, .24, i / STEPS)));
    const nose = new THREE.Vector3().subVectors(path[Math.min(STEPS, i + lead)], path[Math.max(0, i - 2)]).normalize();
    // Half an eye stays on the whiskey.
    stream(clamp(place.y, size.surface, size.lip), toStream).sub(place).normalize();
    nose.addScaledVector(toStream, (tall ? .2 : .16) * smooth(.18, .3, i / STEPS) * (1 - smooth(.5, .62, i / STEPS)));
    // At first it looks at the lip, where the whiskey shoots out.
    ahead.set(2.2, 33.2, 0).sub(path[i]).normalize();
    return nose.lerp(ahead, 1 - smooth(.03, .17, i / STEPS)).normalize();
  }), 30).map(nose => nose.normalize());

  const up = new THREE.Vector3(), basis = new THREE.Matrix4(), right = new THREE.Vector3(), back = new THREE.Vector3();
  const tops = soften(path.map((place, i) => {
    const trip = i / STEPS, nose = noses[i];
    // The whiskey stays below, like a river the drone flies over. On wide screens it swings to the side for a while.
    stream(clamp(place.y, size.surface, size.lip), toStream).sub(place);
    toStream.addScaledVector(nose, -toStream.dot(nose)).normalize();
    toStream.applyAxisAngle(nose, -Math.PI * (1 - (tall ? .06 : .3) * smooth(.24, .36, trip) * (1 - smooth(.4, .55, trip))));
    up.set(0, 1, 0).addScaledVector(nose, -nose.y).normalize();
    return toStream.clone().lerp(up, 1 - smooth(.05, .19, trip) + smooth(SURFACE - .01, SURFACE + .08, trip)).normalize();
  }), 26);

  const turns = path.map((_, i) => {
    back.copy(noses[i]).negate();
    right.crossVectors(tops[i], back).normalize();
    // Lean into every turn.
    const bend = ahead.subVectors(noses[Math.min(STEPS, i + 8)], noses[Math.max(0, i - 8)]).dot(right);
    up.crossVectors(back, right).applyAxisAngle(back, -clamp(bend * 1.6, -.6, .6));
    right.crossVectors(up, back);
    return new THREE.Quaternion().setFromRotationMatrix(basis.makeBasis(right, up, back));
  });

  return (trip, camera) => {
    const at = clamp(trip) * STEPS, i = Math.min(STEPS - 1, Math.floor(at));
    camera.position.lerpVectors(path[i], path[i + 1], at - i);
    camera.quaternion.slerpQuaternions(turns[i], turns[i + 1], at - i);
  };
}

const ending = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

// 64 cm of dark planks, drawn once: red is the wood, green is a soft cloud for the dancing light.
async function bakeWood({ renderer, drawn }) {
  const wood = new THREE.WebGLRenderTarget(1024, 1024, {
    depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4,
    wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping,
  });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false,
    vertexShader: `varying vec2 vAt; void main() { vAt = position.xy * 32.; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `varying vec2 vAt;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f);
        return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
      }
      void main() {
        vec2 at = vAt + 200.;
        float plank = at.y / 7. + .5, board = floor(plank);
        float grain = .05 + noise(vec2(at.x * .07 + board * 17., at.y * .8)) * .55
          + (noise(vec2(at.x * .2 + board * 31., at.y * 3.6)) - .5) * .26 + .38 * hash(vec2(board, 3.));
        grain *= 1. - .9 * smoothstep(3.3, 3.45, abs(fract(plank) - .5) * 7.);
        gl_FragColor = vec4(clamp(grain, 0., 1.), noise(at * .5), 0., 1.);
      }`,
  }));
  sheet.frustumCulled = false;
  const flat = new THREE.Camera(), bake = () => {
    renderer.setRenderTarget(wood);
    renderer.render(sheet, flat);
    renderer.setRenderTarget(null);
  };
  renderer.compile(sheet, flat);
  await drawn();
  bake();
  await drawn();
  return { texture: wood.texture, bake };
}

// The bar around us, far out of focus, and the counter the glass stands on.
async function makeRoom(world) {
  const object = new THREE.Group();
  const vertexShader = `varying vec3 vPlace; void main() { vPlace = position; gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.); }`;
  const far = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 24), new THREE.ShaderMaterial({
    uniforms: world.uniforms, side: THREE.BackSide, depthWrite: false, vertexShader,
    fragmentShader: `${world.glsl} varying vec3 vPlace;
      void main() { gl_FragColor = vec4(drown(bar(vPlace - cameraPosition, 2.5), vPlace), 1.); ${ending} }`,
  }));
  far.renderOrder = 2;   // after everything that hides it
  const wood = await bakeWood(world);
  const counter = new THREE.Mesh(new THREE.CircleGeometry(120, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { ...world.uniforms, uWood: { value: wood.texture } }, vertexShader,
    fragmentShader: `${world.glsl} uniform sampler2D uWood; varying vec3 vPlace;
      void main() {
        vec3 look = normalize(vPlace - cameraPosition);
        vec2 at = vPlace.xz;
        float middle = dot(at, at);
        vec3 wood = texture2D(uWood, at / 64. + .5).r * vec3(.13, .048, .014) * (.35 + 2.2 * exp(-middle * .006));
        // The glass and the whiskey throw a dancing patch of amber light on the counter.
        vec2 glow = at - vec2(-5.5, 3.5);
        float bright = exp(-dot(glow, glow) * .045);
        if (bright > .01) {
          float swirl = texture2D(uWood, glow * .0094 + uTime * .003).g, folds = 0.;
          for (int i = 0; i < 2; i++) {
            float n = texture2D(uWood, glow * (.0172 + .0156 * float(i)) + vec2(uTime * .0156, -uTime * .011) * float(i + 1) + .22 * swirl).g;
            folds += pow(1. - abs(2. * n - 1.), 5.);
          }
          wood += vec3(1., .36, .05) * (.12 + folds * .8) * bright;
        }
        // The glass shades the wood right under itself.
        wood *= mix(.35, 1., smoothstep(16., 34., middle));
        float skin = .05 + .5 * pow(1. - abs(look.y), 4.);
        vec3 color = wood + bar(reflect(look, vec3(0., 1., 0.)), 4.) * skin;
        gl_FragColor = vec4(drown(mix(color, bar(look, 2.5), smoothstep(45., 115., sqrt(middle))), vPlace), 1.); ${ending}
      }`,
  }));
  counter.renderOrder = 1;
  object.add(far, counter);
  return { object, update() {}, restore: wood.bake };
}

// The lens: a slight bulge, color fringes and shade toward the edges, blur at speed, drops from the splash.
// It also parts the amber at the end.
function makeLens() {
  const uniforms = { uPicture: { value: null }, uShape: { value: new THREE.Vector2(1, 1) }, uRush: { value: 0 }, uWet: { value: 0 }, uPlunge: { value: 0 }, uOpen: { value: 0 }, uSpot: { value: new THREE.Vector2() }, uTime: { value: 0 } };
  const mesh = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false, transparent: true, blending: THREE.NoBlending,
    vertexShader: `varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `
      uniform sampler2D uPicture;
      uniform vec2 uSpot;    // where the amber opens, in the same measure as uShape
      uniform vec2 uShape;   // half the width and height of the picture, where the corner is 1 away from the middle
      uniform float uRush, uWet, uPlunge, uOpen, uTime;
      varying vec2 vAt;
      vec2 random(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
      vec3 seen(vec2 at, float reach) { return texture2D(uPicture, .5 + .5 * at * reach).rgb; }
      void main() {
        vec2 spot = vAt * uShape, at = vAt;
        float edge = dot(spot, spot);
        // Every drop on the glass is a tiny lens that turns the picture upside down.
        float shine = 0.;
        if (uWet > 0.) for (int size = 0; size < 2; size++) {
          float count = size == 0 ? 3.6 : 8.;
          vec2 cell = floor(spot * count + 40.), lot = random(cell), more = random(cell + 7.7);
          float radius = mix(.12, .34, more.x * more.x);
          vec2 away = fract(spot * count + 40.) - .5 - (.5 - radius) * (2. * lot - 1.);
          float far = length(away) / radius;
          if (more.y < uWet * .34 && far < 1.) {
            at -= away / count / uShape * (1.2 + 2.4 * far * far) * (1. - smoothstep(.9, 1., far));
            shine = smoothstep(.55, .95, far) * (1. - smoothstep(.95, 1., far)) * (.4 + dot(away, vec2(.5, .8)) / radius);
          }
        }
        // Going under, the picture swings like the water in front of a diver's mask.
        at += at * .05 * uPlunge * sin(sqrt(edge) * 20. - uTime * 15.) + .02 * uPlunge * sin(at.yx * 7. + uTime * 9.);
        float bulge = (1. + .16 * edge) / 1.16;
        float fringe = .006 * edge;
        vec3 color = vec3(0.);
        int taps = uRush > .02 ? 4 : 1;
        for (int i = 0; i < taps; i++) {
          float reach = bulge * (1. - .10 * uRush * edge * float(i) / 3.);
          color += vec3(seen(at, reach - fringe).r, seen(at, reach).g, seen(at, reach + fringe * step(edge, .98)).b);
        }
        color *= (1. - .55 * edge * edge) / float(taps);
        color += vec3(1., .7, .4) * max(0., shine) * .35 + color * uPlunge * .5;
        gl_FragColor = vec4(color, 1.);
        ${ending}
        // A trace of grain, so that dark slopes of light do not show steps.
        gl_FragColor.rgb += (random(gl_FragCoord.xy + fract(uTime) * 91.).x - .5) / 160.;
        if (uOpen > 0.) {
          // A hole with a round, trembling edge, as in a film of liquid that gives way.
          // site.js cuts the same shape out of the stage, so what shows through can be pressed. Change them together.
          vec2 off = spot - uSpot;
          float turn = atan(off.y, off.x);
          float ripple = .08 * sin(turn * 3. + uOpen * 6.) + .05 * sin(turn * 5. - uOpen * 9.) + .02 * sin(turn * 9. + uTime * 2.1);
          float inside = uOpen * 1.55 * (1. + ripple) - length(off);
          float rim = 1. - smoothstep(0., .1, -inside);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1., .66, .26), rim * rim * .55) + vec3(1., .9, .7) * (1. - smoothstep(0., .02, abs(inside + .035))) * (.25 + .5 * max(0., sin(turn - .6)));
          gl_FragColor *= 1. - smoothstep(-.008, .008, inside);
        }
      }`,
  }));
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

// pause waits for a moment in which a preparation disturbs nobody. alone keeps other scenes still while it runs. cut gives
// the stage the hole that the picture has just been drawn with.
export async function startRide({ canvas, stage, pause, alone, cut }) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'high-performance' });
  if (!context) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: false, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(90, 1, .02, 500);
  const picture = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const lens = makeLens();
  lens.uniforms.uPicture.value = picture.texture;
  const screen = new THREE.Scene().add(lens.mesh);
  const parts = [];
  let fly, tall;
  let trip = 0, target = 0, speed = 0, open = 0, spot = [.5, .5];
  let under, plunge = 0;
  let visible = false, moving = true, lost = false, frame = 0, last = 0;
  let level = 0, settled = false, before = 0, gaps = [];

  // Phones take graphics away and give them back, also while all this is being made ready.
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    stop();
    stage.classList.remove('has-ride');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    // Pictures come back by themselves, but not what was drawn by the graphics card.
    for (const part of parts) part.restore?.();
    request();
  });

  // Waits for the graphics card without holding up the page.
  const drawn = () => new Promise(done => {
    const fence = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
    context.flush();
    (function wait() {
      if (context.isContextLost() || context.clientWaitSync(fence, 0, 0) !== context.TIMEOUT_EXPIRED) done(context.deleteSync(fence));
      else setTimeout(wait, 2);
    })();
  });
  // Everything is made ready piece by piece, so the page can move in between. Parts with a lot to do may
  // take a breath of their own with await world.pause().
  const world = Object.assign(await makeWorld(), { renderer, drawn, pause });
  const parallel = renderer.extensions.has('KHR_parallel_shader_compile');
  const prepare = async (mesh, target) => {
    renderer.setRenderTarget(target);
    if (parallel) await renderer.compileAsync(mesh, camera);
    else renderer.compile(mesh, camera);
    await drawn();
    await pause();
    // The first use of a shader takes time too, so use each one once, in the size of a stamp.
    renderer.setRenderTarget(target);
    renderer.render(mesh, camera);
    renderer.setRenderTarget(null);
    await drawn();
  };
  for (const make of [makeRoom, makeGlass, makeLiquor]) {
    await world.pause();
    const part = await make(world);
    parts.push(part);
    for (const mesh of [...part.object.children]) await prepare(mesh, picture);
    scene.add(part.object);
  }
  await prepare(lens.mesh, null);

  function resize() {
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!width || !height) return;
    const scale = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(1.3e6 / (width * height))) * LEVELS[level][0];
    renderer.setPixelRatio(scale);
    renderer.setSize(width, height, false);
    picture.dispose();
    picture.samples = LEVELS[level][1];
    picture.setSize(Math.round(width * scale), Math.round(height * scale));
    camera.aspect = width / height;
    if (tall !== height > width) fly = planFlight(world, tall = height > width);
    lens.uniforms.uShape.value.set(width, height).divideScalar(Math.hypot(width, height));
    request();
  }

  // Before anyone sees it, draw the two busiest views a few times. That tells how much this device can do,
  // so the flight starts smooth.
  async function rehearse() {
    level = 3;
    resize();
    // Without a size, somebody has taken the ride out of the page in the meantime.
    if (!fly) return true;
    let cost = 0;
    // From this cost on only the cheapest level is left, whatever the other frames take. So a slow device draws no more of them.
    const enough = 14 * COSTS[level] / COSTS.at(-2);
    for (trip of [.35, .6]) {
      if (cost >= enough) continue;
      render(0);
      await drawn();
      let spent = 0;
      // One frame at a time, so the page can move in between.
      for (let i = 0; i < 2 && spent < 2 * enough; i++) {
        await pause();
        const start = performance.now();
        render(0);
        await drawn();
        spent += performance.now() - start;
      }
      cost = Math.max(cost, spent / 2);
    }
    await pause();
    const full = cost / COSTS[level];
    // If the middle of the glass is black, this device cannot draw it.
    const middle = new Uint8Array(16 * 16 * 4);
    render(0);
    context.readPixels((canvas.width >> 1) - 8, (canvas.height >> 1) - 8, 16, 16, context.RGBA, context.UNSIGNED_BYTE, middle);
    level = COSTS.findIndex((share, i) => full * share < 14 || i === COSTS.length - 1);
    resize();
    trip = target;
    under = undefined;
    return middle.some((value, i) => i % 4 < 3 && value > 40);
  }

  // Step down where frames come too slowly. A gap of 400 or more is a pause, not a slow frame.
  function pace(gap) {
    if (settled || gap > 400 || gaps.push(gap) < 16) return;
    const late = gaps.sort((a, b) => a - b)[11];
    gaps = [];
    if (late < 20) return;
    if (level && late < 36 && late > before * .93) {
      // Fewer pixels did not help, so the screen itself is this slow. Take the better picture back.
      level--;
      settled = true;
    } else if (level < LEVELS.length - 1) {
      level = Math.min(LEVELS.length - 1, level + (late > 60 ? 2 : 1));
      before = late;
    } else return;
    resize();
  }

  function draw(now) {
    frame = 0;
    const gap = now - last, seconds = last ? Math.min(gap / 1000, .1) : 0;
    // While nobody scrolls, the whiskey flows on at 30 pictures a second. That keeps phones cool.
    const waiting = Math.abs(target - trip) + Math.abs(speed) < .002;
    if (waiting && gap < 31) return request();
    last = now;
    if (!waiting) pace(gap);
    // A spring that never swings past its target.
    for (let rest = seconds; rest > 0; rest -= .01) {
      const step = Math.min(rest, .01);
      speed += ((target - trip) * 30 - speed * 11) * step;
      trip += speed * step;
    }
    render(seconds);
    cut(spot, open);
    stage.classList.add('has-ride');
    request();
  }

  function render(seconds) {
    const time = world.uniforms.uTime.value += seconds;
    fly(trip, camera);
    const { x, y, z } = camera.position, waves = parts.find(part => part.height);
    const nowUnder = y < (waves ? waves.height(x, z, time) : world.size.surface);
    // The shock of going under fades within a second.
    plunge = under === false && nowUnder ? 1 : plunge * Math.exp(-3.5 * seconds);
    under = nowUnder;
    const rush = clamp(Math.abs(speed) * 1.6 + plunge * .6);
    // It never hangs quite still.
    const nerves = .35 + rush, high = trip > SURFACE ? .5 : 1;
    camera.translateX(.018 * nerves * high * (Math.sin(time * 5.1) + .6 * Math.sin(time * 11.3 + 1)));
    camera.translateY(.018 * nerves * high * (Math.sin(time * 6.7 + 2) + .6 * Math.sin(time * 13.1)));
    camera.rotateZ(.012 * nerves * Math.sin(time * 3.7) + .006 * nerves * Math.sin(time * 9.1));
    camera.rotateX(.006 * nerves * Math.sin(time * 4.3 + 1));
    // A very wide lens, measured corner to corner so that phones and wide screens feel the same. It opens up with speed.
    const corner = Math.tan((116 + 12 * rush) * Math.PI / 360);
    camera.fov = 2 * Math.atan(corner / Math.hypot(1, camera.aspect)) * 180 / Math.PI;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    world.uniforms.uUnder.value = Number(under);
    for (const part of parts) part.update(time, camera, trip);

    lens.uniforms.uRush.value = rush;
    // Wet from the splash until it is under the surface.
    lens.uniforms.uWet.value = under ? 0 : smooth(.6, .645, trip);
    lens.uniforms.uPlunge.value = plunge;
    lens.uniforms.uOpen.value = open;
    lens.uniforms.uTime.value = time;
    // Toward the end it gets darker, like the order picture that waits behind the amber.
    renderer.toneMappingExposure = 1 - .42 * smooth(.78, .96, trip);
    renderer.setRenderTarget(picture);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(screen, camera);
  }

  function request() {
    if (visible && moving && !lost && fly && !document.hidden && !frame) frame = requestAnimationFrame(draw);
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = last = 0;
  }

  await pause();
  if (!await alone(rehearse)) return null;
  new ResizeObserver(() => {
    resize();
    // A new size empties the canvas, so fill it before the page is painted.
    if (visible && moving && !lost && fly) {
      render(0);
      cut(spot, open);
    }
  }).observe(stage);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) request();
    else stop();
  }).observe(stage);
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : request());

  return {
    // While it draws, it also cuts the hole, in the same frame as the glowing rim around it.
    get cuts() { return visible && moving && !lost && stage.classList.contains('has-ride'); },
    // place: where on the flight the scroll is, from 0 to 1. parted: how far the amber has opened at the end,
    // around the point x, y of the stage, counted from its top left corner as 0 to 1.
    setTrip(place, parted, x = .5, y = .5) {
      spot = [x, y];
      lens.uniforms.uSpot.value.set(2 * x - 1, 1 - 2 * y).multiply(lens.uniforms.uShape.value);
      const jumped = Math.abs(place - target) > .2;
      target = place;
      open = parted;
      // Out of sight, switched off or far away in one go, there is nothing to fly past.
      if (!visible || !moving || jumped) {
        trip = target;
        speed = 0;
        under = undefined;
      }
      request();
    },
    setMotion(on) {
      moving = on;
      if (on) request();
      else stop();
    },
  };
}
