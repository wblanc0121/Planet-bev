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
const BESIDE = .18;
const SURFACE = .67;
const STEPS = 700;

// The whole flight, worked out in advance: place and direction for every step.
// tall: on an upright phone the whiskey has to stay below or above, because there is no room beside it.
function planFlight({ size, stream }, tall) {
  const drop = size.lip - size.surface;
  const places = [], ahead = new THREE.Vector3(), axis = new THREE.Vector3(), out = new THREE.Vector3(), side = new THREE.Vector3();
  const curve = points => new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));

  // Three quarters around the falling whiskey. fall is the time it has been falling: 0 at the lip, 1 at the drink.
  const START = .37;
  const beside = fall => {
    const y = size.lip - fall * fall * drop;
    axis.set(-4.1, -2 * fall * drop, 0).normalize();
    out.set(0, 0, 1).cross(axis).normalize();
    side.crossVectors(axis, out);
    const around = mix(Math.PI / 2, 2 * Math.PI, smooth(START - .1, .95, fall));
    // Close enough to touch it, but wide at the rim to see the glass fly by.
    const away = 1.15 + 1.1 * smooth(.76, .9, fall) * (1 - smooth(.9, 1, fall));
    return stream(y).addScaledVector(out, away * Math.cos(around)).addScaledVector(side, away * Math.sin(around));
  };
  // It waits behind the falling whiskey, tucked under the neck of the bottle, and slips out to the side.
  const launch = curve([[4.7, 31.9, .3], [4.1, 31.75, .8], [3.2, 31.3, 1.4], beside(START).toArray()]);
  // After the plunge it pulls up and glides between the ice cubes to the wall of the glass.
  const inside = curve([[.24, 5.4, -.1], [.22, size.surface, -.05], [.3, 3.75, 0], [.75, 3.3, .05], [1.45, 3.3, .08], [2.2, 3.5, .04], [2.85, 3.75, -.05]]);

  for (let i = 0; i <= STEPS; i++) {
    const trip = i / STEPS;
    if (trip < BESIDE) {
      const way = trip / BESIDE;
      places.push(launch.getPointAt(way * mix(.6, 1, way)));   // gathering speed
    }
    else if (trip < SURFACE) places.push(beside(mix(START, 1, (trip - BESIDE) / (SURFACE - BESIDE))));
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
    const nose = new THREE.Vector3().subVectors(path[Math.min(STEPS, i + 6)], path[Math.max(0, i - 2)]).normalize();
    // It looks where it is going, with half an eye on the whiskey.
    stream(clamp(place.y, size.surface, size.lip), toStream).sub(place).normalize();
    nose.addScaledVector(toStream, (tall ? .2 : .16) * smooth(.1, .24, i / STEPS) * (1 - smooth(.5, .62, i / STEPS)));
    // At first it looks up at the lip, where the whiskey shoots out above it.
    ahead.set(2.5, 32.9, -.1).sub(path[i]).normalize();
    return nose.lerp(ahead, 1 - smooth(.03, .21, i / STEPS)).normalize();
  }), 30).map(nose => nose.normalize());

  const up = new THREE.Vector3(), basis = new THREE.Matrix4(), right = new THREE.Vector3(), back = new THREE.Vector3();
  const tops = soften(path.map((place, i) => {
    const trip = i / STEPS, nose = noses[i];
    // The whiskey passes along the right of the picture and ends up below, like a river the drone flies over.
    stream(clamp(place.y, size.surface, size.lip), toStream).sub(place);
    toStream.addScaledVector(nose, -toStream.dot(nose)).normalize();
    toStream.applyAxisAngle(nose, -Math.PI * mix(tall ? .9 : .5, 1, smooth(.2, .55, trip)));
    up.set(0, 1, 0).addScaledVector(nose, -nose.y).normalize();
    return toStream.clone().lerp(up, 1 - smooth(.06, .24, trip) + smooth(SURFACE - .01, SURFACE + .08, trip)).normalize();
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

// The bar around us, far out of focus, and the counter the glass stands on.
function makeRoom(world) {
  const object = new THREE.Group();
  const vertexShader = `varying vec3 vPlace; void main() { vPlace = position; gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.); }`;
  const far = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 24), new THREE.ShaderMaterial({
    uniforms: world.uniforms, side: THREE.BackSide, depthWrite: false, vertexShader,
    fragmentShader: `${world.glsl} varying vec3 vPlace;
      void main() { gl_FragColor = vec4(drown(bar(vPlace - cameraPosition, 2.5), vPlace), 1.); ${ending} }`,
  }));
  far.renderOrder = 2;   // after everything that hides it
  const counter = new THREE.Mesh(new THREE.CircleGeometry(120, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: world.uniforms, vertexShader,
    fragmentShader: `${world.glsl} varying vec3 vPlace;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f);
        return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
      }
      void main() {
        vec3 look = normalize(vPlace - cameraPosition);
        vec2 at = vPlace.xz;
        // Planks of dark wood. Fine grain fades out before it could shimmer.
        float plank = at.y / 7. + .5, board = floor(plank), pixel = fwidth(at.y);
        float grain = noise(vec2(at.x * .09 + board * 17., at.y * .9)) * .6
          + (noise(vec2(at.x * .3 + board * 31., at.y * 4.5)) - .5) * .7 * smoothstep(.16, .04, pixel) + .2 * hash(vec2(board, 3.));
        vec3 wood = mix(vec3(.018, .006, .002), vec3(.13, .048, .014), grain);
        float gap = abs(fract(plank) - .5) * 7.;
        wood *= smoothstep(3.5, 3.5 - .12 - 2. * pixel, gap) * .75 + .25;
        float middle = dot(at, at);
        wood *= .35 + 2.2 * exp(-middle * .006);
        // The glass and the whiskey throw a dancing patch of amber light on the counter.
        vec2 glow = at - vec2(-5.5, 3.5);
        float folds = 0.;
        for (int i = 0; i < 2; i++) {
          float n = noise(glow * (.55 + .5 * float(i)) + vec2(uTime * .5, -uTime * .35) * (1. + float(i)) + 7. * noise(glow * .3 + uTime * .1));
          folds += pow(1. - abs(2. * n - 1.), 5.);
        }
        wood += vec3(1., .36, .05) * (.12 + folds * .8) * exp(-dot(glow, glow) * .045);
        // The glass shades the wood right under itself.
        wood *= mix(.35, 1., smoothstep(16., 34., middle));
        float skin = .05 + .5 * pow(1. - abs(look.y), 4.);
        vec3 color = wood + bar(reflect(look, vec3(0., 1., 0.)), 4.) * skin;
        gl_FragColor = vec4(drown(mix(color, bar(look, 2.5), smoothstep(45., 115., sqrt(middle))), vPlace), 1.); ${ending}
      }`,
  }));
  counter.renderOrder = 1;
  object.add(far, counter);
  return { object, update() {} };
}

// The lens: a slight bulge, color fringes and shade toward the edges, blur at speed, drops from the splash.
// It also parts the amber at the end.
function makeLens() {
  const uniforms = { uPicture: { value: null }, uShape: { value: new THREE.Vector2(1, 1) }, uRush: { value: 0 }, uWet: { value: 0 }, uOpen: { value: 0 }, uTime: { value: 0 } };
  const mesh = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false, transparent: true, blending: THREE.NoBlending,
    vertexShader: `varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `
      uniform sampler2D uPicture;
      uniform vec2 uShape;   // half the width and height of the picture, where the corner is 1 away from the middle
      uniform float uRush, uWet, uOpen, uTime;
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
            at -= away / count / uShape * (1.2 + 2.4 * far * far) * smoothstep(1., .9, far);
            shine = smoothstep(.55, .98, far) * smoothstep(1., .95, far) * (.4 + dot(away, vec2(.5, .8)) / radius);
          }
        }
        float bulge = (1. + .16 * edge) / 1.16;
        float fringe = .006 * edge;
        vec3 color = vec3(0.);
        int taps = uRush > .02 ? 4 : 1;
        for (int i = 0; i < taps; i++) {
          float reach = bulge * (1. - .10 * uRush * edge * float(i) / 3.);
          color += vec3(seen(at, reach - fringe).r, seen(at, reach).g, seen(at, reach + fringe * step(edge, .98)).b);
        }
        color *= (1. - .55 * edge * edge) / float(taps);
        color += vec3(1., .7, .4) * max(0., shine) * .35;
        gl_FragColor = vec4(color, 1.);
        ${ending}
        if (uOpen > 0.) {
          // A hole with a round, trembling edge, as in a film of liquid that gives way.
          float turn = atan(spot.y, spot.x);
          float ripple = .08 * sin(turn * 3. + uTime * .9) + .05 * sin(turn * 5. - uTime * 1.4) + .02 * sin(turn * 9. + uTime * 2.1);
          float inside = uOpen * 1.45 * (1. + ripple) - length(spot);
          float rim = smoothstep(.10, .0, -inside);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1., .66, .26), rim * rim * .55) + vec3(1., .9, .7) * smoothstep(.02, .0, abs(inside + .035)) * (.25 + .5 * max(0., sin(turn - .6)));
          gl_FragColor *= smoothstep(.008, -.008, inside);
        }
      }`,
  }));
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

export async function startRide({ canvas, stage }) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'high-performance' });
  if (!context) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: false, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0, 0);
  const world = await makeWorld();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(90, 1, .02, 500);
  let fly, tall;
  const parts = [makeRoom(world), makeGlass(world), makeLiquor(world)];
  scene.add(...parts.map(part => part.object));
  const picture = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const lens = makeLens();
  lens.uniforms.uPicture.value = picture.texture;
  const screen = new THREE.Scene().add(lens.mesh);

  // Have the shaders ready before the first frame, so the page does not stall when the ride comes into view.
  renderer.setRenderTarget(picture);
  await renderer.compileAsync(scene, camera);
  renderer.setRenderTarget(null);
  await renderer.compileAsync(screen, camera);

  let trip = 0, target = 0, speed = 0, open = 0;
  let visible = false, moving = true, lost = false, frame = 0, last = 0;
  let quality = 1, gaps = [];

  function resize() {
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!width || !height) return;
    const scale = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(1.9e6 / (width * height))) * quality;
    renderer.setPixelRatio(scale);
    renderer.setSize(width, height, false);
    picture.setSize(Math.round(width * scale), Math.round(height * scale));
    camera.aspect = width / height;
    if (tall !== height > width) fly = planFlight(world, tall = height > width);
    lens.uniforms.uShape.value.set(width, height).divideScalar(Math.hypot(width, height));
    request();
  }

  // Draw fewer pixels where frames come too slowly.
  function pace(gap) {
    if (gap > 400 || gaps.push(gap) < 24) return;
    if (gaps.sort((a, b) => a - b)[17] > 20 && quality > .5) {
      quality = Math.max(.5, quality * .85);
      resize();
    }
    gaps = [];
  }

  function draw(now) {
    frame = 0;
    const gap = now - last, seconds = last ? Math.min(gap / 1000, .1) : 0;
    last = now;
    pace(gap);
    // A spring that never swings past its target.
    for (let rest = seconds; rest > 0; rest -= .01) {
      const step = Math.min(rest, .01);
      speed += ((target - trip) * 30 - speed * 11) * step;
      trip += speed * step;
    }
    const time = world.uniforms.uTime.value += seconds;
    const rush = clamp(Math.abs(speed) * 1.6);

    fly(trip, camera);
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
    world.uniforms.uUnder.value = Number(camera.position.y < world.size.surface);
    for (const part of parts) part.update(time, camera, trip);

    lens.uniforms.uRush.value = rush;
    // Wet from the splash until it is under the surface.
    lens.uniforms.uWet.value = smooth(.6, .645, trip) * Number(camera.position.y > world.size.surface);
    lens.uniforms.uOpen.value = open;
    lens.uniforms.uTime.value = time;
    renderer.setRenderTarget(picture);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(screen, camera);
    stage.classList.add('has-ride');
    request();
  }

  function request() {
    if (visible && moving && !lost && !document.hidden && !frame) frame = requestAnimationFrame(draw);
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = last = 0;
  }

  resize();
  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) request();
    else stop();
  }).observe(stage);
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : request());
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    stop();
    stage.classList.remove('has-ride');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    request();
  });

  return {
    // place: where on the flight the scroll is, from 0 to 1. parted: how far the amber has opened at the end.
    setTrip(place, parted) {
      const jumped = Math.abs(place - target) > .2;
      target = place;
      open = parted;
      // Out of sight, switched off or far away in one go, there is nothing to fly past.
      if (!visible || !moving || jumped) { trip = target; speed = 0; }
      request();
    },
    setMotion(on) {
      moving = on;
      if (on) request();
      else stop();
    },
  };
}
