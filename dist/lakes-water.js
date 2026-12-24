import { clamp, createLoop, refused } from './voyage.js';

// Living whiskey on the still picture of the store map. The still, a dry copy and one strip of data come from
// the same 3D scene, so every wave lies flat on the board and mirrors the lights above the bar.
const views = {
  tall: {
    map: [-8.7202, .9165, 0, 1.5345, 16.7011, -.4245, 3.1142, -9.5717, -.5538],
    cam: [-1.127, -15.671, 19.917],
  },
  wide: {
    map: [-15.7575, 1.9348, 0, 2.7005, 13.1799, -.2828, 9.1754, -8.0343, -.5657],
    cam: [-6.645, -22.962, 23.759],
  },
};
const lamps = ['hiller', 'walton-4290', 'walton-4289'];

const vertex = `#version 300 es
in vec2 at;
out vec2 uv;
void main() { uv = vec2(at.x, 1. - at.y); gl_Position = vec4(at * 2. - 1., 0., 1.); }`;

const fragment = `#version 300 es
precision highp float;
uniform sampler2D uFull, uDry, uData, uLights;
uniform mat3 uMap;
uniform vec3 uCam, uLamp;
uniform float uTime, uLevel, uScroll, uTile;
in vec2 uv;
out vec4 color;

float data(float tile, vec2 p) {
  return texture(uData, vec2((tile + clamp(p.x, uTile, 1. - uTile)) / 5., p.y)).r;
}
// Smooth noise with its slope: x is the height, yz the slope.
float dice(vec2 p) {
  p = fract(p * vec2(.1031, .1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
vec3 swell(vec2 p) {
  vec2 i = floor(p), f = p - i;
  vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.), du = 30. * f * f * (f * (f - 2.) + 1.);
  float a = dice(i), b = dice(i + vec2(1., 0.)), c = dice(i + vec2(0., 1.)), d = dice(i + 1.);
  return vec3(a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y,
    du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx));
}
// The surface: long lazy swells with small ripples drifting across them.
vec3 waves(vec2 p, float t) {
  vec3 a = swell(p * 1.5 + vec2(t * .16, -t * .11));
  vec3 b = swell(mat2(.8, .6, -.6, .8) * p * 2.9 + vec2(-t * .21, t * .17) + a.yz * .35);
  vec3 c = swell(mat2(.28, .96, -.96, .28) * p * 6.1 + vec2(t * .34, t * .23) + b.yz * .3);
  return vec3(a.yz * .052 + b.yz * .036 + c.yz * .020, (a.x - .5) * .9 + (b.x - .5) * .75 + (c.x - .5) * .5);
}
void main() {
  float lake = data(0., uv);
  float due = data(1., uv);
  vec3 shop = vec3(data(2., uv), data(3., uv), data(4., uv));

  vec3 q = uMap * vec3(uv, 1.);
  vec2 km = q.xy / q.z;
  vec3 wave = waves(km, uTime);
  float inside = smoothstep(.35, .95, lake);

  // The whiskey rises from the deep middle of each lake to its shore, Cass Lake first.
  float front = uLevel * 1.12 - due;
  float wet = smoothstep(-.012, .022, front);
  vec2 bent = uv + wave.xy * vec2(.040, .026) * inside * wet;
  vec3 full = texture(uFull, bent).rgb;
  vec3 dry = texture(uDry, uv).rgb;
  full *= full; dry *= dry;
  vec3 light = mix(dry, full, wet);
  float rim = inside * smoothstep(.0, .010, front) * (1. - smoothstep(.012, .060, front)) * step(uLevel, .999);
  light += rim * vec3(1., .52, .14) * .8;

  // Light gathers and thins out on the bottom as the surface bends it.
  light *= 1. + inside * wet * wave.z * .30;

  // The lights above the bar, mirrored in the surface.
  vec3 eye = normalize(uCam - vec3(km, 0.));
  vec3 up = normalize(vec3(-wave.xy, 1.));
  vec3 out_ = reflect(-eye, up);
  vec2 roof = km + out_.xy / max(out_.z, .12) * 14.;
  vec2 lamp = vec2(roof.x / 48. + .5, .5 - (roof.y - 11.) / 30. + uScroll * .55);
  float clear = 1. - max(dot(eye, up), 0.);
  float mirror = .035 + .9 * clear * clear * clear * clear * clear;
  vec3 seen = texture(uLights, vec2(lamp.x, fract(lamp.y))).rgb;
  light += seen * seen * vec3(1., .80, .52) * mirror * 15. * inside * wet;

  // Each shop's lamp has its own share of the light.
  light *= 1. + dot(shop, uLamp);
  light = light / (1. + max(light - .82, 0.) * .55);
  color = vec4(sqrt(max(light, 0.)), 1.);
}`;

function program(gl) {
  const made = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) return null;
  return made;
}

async function picture(file) {
  const image = new Image();
  image.decoding = 'async';
  image.src = new URL(`./assets/${file}`, import.meta.url).href;
  await image.decode();
  return image;
}

// calm waits for a moment in which a preparation disturbs nobody, near for the moment the pictures are needed.
export async function createWater(board, level, calm, near) {
  const still = board.querySelector('img');
  const wide = matchMedia('(min-width: 721px)');
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;

  let uniforms = null, textures = [], shape = '', shown = -1, lit = [0, 0, 0], goal = [0, 0, 0], scroll = .5;
  let time = 0, idle = 0;

  function upload(image, unit) {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    if (refused(gl)) {
      gl.deleteTexture(texture);
      return null;
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, unit === 3 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (unit === 3) gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  }
  const files = (name = wide.matches ? 'wide' : 'tall') => [`lakes-${name}.webp`, `lakes-${name}-dry.webp`, `lakes-${name}-data.webp`, 'lakes-lights.webp'];
  async function fill() {
    const name = wide.matches ? 'wide' : 'tall';
    const images = await Promise.all(files(name).map(picture));
    if (gl.isContextLost()) return false;
    textures.forEach(texture => gl.deleteTexture(texture));
    textures = [];
    for (const [unit, image] of images.entries()) {
      textures[unit] = upload(image, unit);
      for (let tries = 0; !textures[unit] && tries < 50; tries++) {
        await new Promise(done => setTimeout(done, 60));
        textures[unit] = upload(image, unit);
      }
    }
    const view = views[name];
    gl.uniformMatrix3fv(uniforms.uMap, false, view.map);
    gl.uniform3fv(uniforms.uCam, view.cam);
    gl.uniform1f(uniforms.uTile, 2.5 / images[2].naturalWidth * 2.5);
    shape = name;
    return true;
  }
  function setup() {
    const made = program(gl);
    if (!made) return false;
    gl.useProgram(made);
    uniforms = Object.fromEntries(['uFull', 'uDry', 'uData', 'uLights', 'uMap', 'uCam', 'uLamp', 'uTime', 'uLevel', 'uScroll', 'uTile']
      .map(name => [name, gl.getUniformLocation(made, name)]));
    ['uFull', 'uDry', 'uData', 'uLights'].forEach((name, unit) => gl.uniform1i(uniforms[name], unit));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 2, 0, 0, 2]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(made, 'at');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    // The first use of a program takes many times longer than every other one, even for a single dot.
    // Empty pictures of the same kind take the places of the real ones, otherwise WebKit translates it once more.
    textures = Array.from({ length: 4 }, () => new ImageData(3, 3)).map(upload);
    gl.viewport(0, 0, 1, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }
  function size() {
    const box = canvas.getBoundingClientRect();
    const ratio = Math.min(devicePixelRatio || 1, innerWidth > 720 ? 1.4 : 2, 1500 / Math.max(1, box.height));
    const [width, height] = [Math.round(box.width * ratio), Math.round(box.height * ratio)];
    if (width && (canvas.width !== width || canvas.height !== height)) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  function draw(step) {
    if (!shape || gl.isContextLost()) return false;
    const aim = level();
    const moving = Math.abs(aim - shown) > .002 || lit.some((value, i) => Math.abs(value - goal[i]) > .01);
    // At rest every second frame is plenty.
    idle = moving ? 0 : idle + 1;
    time += step;
    if (idle % 2) return true;
    shown = shown < 0 || !step ? aim : shown + (aim - shown) * (1 - Math.exp(-step * 2.6));
    if (Math.abs(aim - shown) < .002) shown = aim;
    lit = lit.map((value, i) => value + (goal[i] - value) * (1 - Math.exp(-Math.min(step * 2, .2) * 5)));
    gl.uniform1f(uniforms.uTime, time);
    gl.uniform1f(uniforms.uLevel, shown);
    gl.uniform1f(uniforms.uScroll, scroll);
    gl.uniform3fv(uniforms.uLamp, lit.map((value, i) => value + .035 * Math.sin(time * (1.1 + .23 * i) + i * 2)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  await calm();
  if (!setup()) return null;
  await near;
  await Promise.all(files().map(picture));   // once they have arrived, only the graphics chip has work to do
  await calm();
  if (!await fill()) return null;
  canvas.setAttribute('aria-hidden', 'true');
  still.closest('picture').after(canvas);
  size();
  const loop = createLoop(board, draw);
  new ResizeObserver(() => { size(); loop.queue(); }).observe(board);
  wide.addEventListener('change', async () => { if (await fill()) { size(); loop.queue(); } });
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); board.classList.remove('is-live'); });
  canvas.addEventListener('webglcontextrestored', async () => {
    if (setup() && await fill()) { size(); draw(0); board.classList.add('is-live'); loop.queue(); }
  });
  draw(0);
  board.classList.add('is-live');

  return {
    run(on) { board.classList.toggle('is-live', on && !gl.isContextLost()); loop.run(on); },
    light(store) {
      goal = lamps.map(lamp => !store ? 0 : lamp === store ? .5 : -.28);
      loop.queue();
    },
    scroll(share) { scroll = clamp(share, -1, 2); loop.queue(); },
  };
}
