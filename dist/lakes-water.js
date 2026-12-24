import { clamp, createLoop, refused } from './voyage.js';

// Living whiskey on the still picture of the store map. The still, a dry copy and one strip of data come from
// the same 3D scene, so every wave lies flat on the board and mirrors the lights above the bar.
// Only the lakes and the light around the lamps are drawn. Everywhere else the canvas is clear and the still shows, or the
// dry copy while the lakes are empty.
const views = {
  tall: {
    map: [-8.7202, .9165, 0, 1.5345, 16.7011, -.4245, 3.1142, -9.5717, -.5538],
    cam: [-1.127, -15.671, 19.917],
    // Where the lamps on Walton Boulevard and on Hiller Road light the wood: middle, half the width, half the height.
    pools: [[.513, .359, .369, .173], [.368, .789, .351, .208]],
  },
  wide: {
    map: [-15.7575, 1.9348, 0, 2.7005, 13.1799, -.2828, 9.1754, -8.0343, -.5657],
    cam: [-6.645, -22.962, 23.759],
    pools: [[.678, .29, .183, .193], [.652, .791, .162, .243]],
  },
};
const lamps = ['hiller', 'walton-4290', 'walton-4289'];
const units = ['uStill', 'uData', 'uLights', 'uMarks', 'uDice'];

const vertex = `#version 300 es
layout(location = 0) in vec2 at;
uniform mat3 uMap;
uniform vec3 uCam;
out vec2 uv, km;
out vec3 eye;
void main() {
  uv = at;
  vec3 q = uMap * vec3(at, 1.);
  km = q.xy / q.z;
  eye = normalize(uCam - vec3(km, 0.));
  gl_Position = vec4(at.x * 2. - 1., 1. - at.y * 2., 0., 1.);
}`;

// Drawn once: the lakes and the share of each lamp, from the long strip into the four colors of one small picture, so that
// one look finds them all. The outermost dots of a part have taken on some of its neighbor, so the next ones stand in for them.
const marking = `#version 300 es
precision highp float;
uniform sampler2D uData;
out vec4 color;
void main() {
  int wide = textureSize(uData, 0).x / 5;
  ivec2 at = ivec2(clamp(int(gl_FragCoord.x), 2, wide - 3), int(gl_FragCoord.y)), next = ivec2(wide, 0);
  color = vec4(texelFetch(uData, at, 0).r, texelFetch(uData, at + next * 2, 0).r,
    texelFetch(uData, at + next * 3, 0).r, texelFetch(uData, at + next * 4, 0).r);
}`;

const shared = `#version 300 es
precision highp float;
uniform sampler2D uStill, uData, uLights, uMarks, uDice;
uniform vec4 uPools[2];
uniform vec3 uLamp;
uniform float uTime, uLevel, uScroll;
in vec2 uv, km;
in vec3 eye;
out vec4 color;

// Each shop's lamp has its own share of the light. Here it falls on the wood around it: the still below in a little more or
// less light. The canvas covers it no more than it must, so that the grain stays as sharp as it is there.
vec4 wood(vec3 still, vec4 marks) {
  vec2 a = (uv - uPools[0].xy) * uPools[0].zw, b = (uv - uPools[1].xy) * uPools[1].zw;
  float near = (1. - smoothstep(.6, 1., min(dot(a, a), dot(b, b)))) * (1. - smoothstep(.1, .2, marks.r));
  float more = sqrt(1. + dot(marks.gba, uLamp) * near) - 1., cover = min(4. * abs(more), 1.);
  return vec4(min(still * (more + cover), cover), cover);
}`;

const oak = `${shared}
void main() { color = wood(texture(uStill, uv).rgb, texture(uMarks, uv)); }`;

const whiskey = `${shared}
// Smooth noise with its slope: x is the height, yz the slope.
vec3 swell(vec2 p) {
  vec2 i = floor(p), f = p - i;
  vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.), du = 30. * f * f * (f * (f - 2.) + 1.);
  vec4 high = texelFetch(uDice, ivec2(i) & 127, 0);
  vec3 k = vec3(high.yz - high.x, high.x - high.y - high.z + high.w);
  return vec3(high.x + dot(k, vec3(u, u.x * u.y)), du * (k.xy + k.z * u.yx));
}
// The surface: long lazy swells with small ripples drifting across them.
vec3 waves(vec2 p, float t) {
  vec3 a = swell(p * 1.5 + vec2(t * .16, -t * .11));
  vec3 b = swell(mat2(.8, .6, -.6, .8) * p * 2.9 + vec2(-t * .21, t * .17) + a.yz * .35);
  vec3 c = swell(mat2(.28, .96, -.96, .28) * p * 6.1 + vec2(t * .34, t * .23) + b.yz * .3);
  return vec3(a.yz * .052 + b.yz * .036 + c.yz * .020, (a.x - .5) * .9 + (b.x - .5) * .75 + (c.x - .5) * .5);
}
void main() {
  vec4 marks = texture(uMarks, uv);
  float inside = smoothstep(.35, .95, marks.r), cover = smoothstep(.1, .2, marks.r);
  vec3 wave = waves(km, uTime), still = texture(uStill, uv + wave.xy * vec2(.040, .026) * inside).rgb, light = still * still;

  // The whiskey rises from the deep middle of each lake to its shore, Cass Lake first.
  if (uLevel < 1.) {
    float front = uLevel * 1.12 - texture(uData, vec2((1. + clamp(uv.x, .003, .997)) / 5., uv.y)).r;
    light += inside * smoothstep(.0, .010, front) * (1. - smoothstep(.012, .060, front)) * vec3(1., .52, .14) * .8;
    cover *= smoothstep(-.012, .022, front);
  }
  // Light gathers and thins out on the bottom as the surface bends it.
  light *= 1. + inside * wave.z * .30;

  // The lights above the bar, mirrored in the surface.
  vec3 up = normalize(vec3(-wave.xy, 1.));
  float facing = dot(eye, up), clear = 1. - max(facing, 0.);
  vec3 away = 2. * facing * up - eye;
  vec2 roof = km + away.xy / max(away.z, .12) * 14.;
  float mirror = .035 + .9 * clear * clear * clear * clear * clear;
  vec3 seen = texture(uLights, vec2(roof.x / 48. + .5, .5 - (roof.y - 11.) / 30. + uScroll * .55)).rgb;
  light += seen * seen * vec3(1., .80, .52) * mirror * 15. * inside;

  light *= 1. + dot(marks.gba, uLamp);
  light = light / (1. + max(light - .82, 0.) * .55);
  color = mix(wood(still, marks), vec4(sqrt(min(light, 1.)), 1.), cover);
}`;

function translate(gl, source) {
  const program = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, source]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return { program };
}

// The heights of the waves on a grid, thrown once. Each dot holds the four corners of its square.
function dice() {
  const dots = new Uint8Array(128 * 128 * 4);
  for (let y = -64; y < 64; y++) for (let x = -64; x < 64; x++) {
    const a = (x * .1031 + 64) % 1, b = (y * .1030 + 64) % 1, sum = a * (b + 33.33) + b * (a + 33.33);
    const high = (a + b + sum * 2) * (a + sum) % 1 * 255 + .5;
    for (let corner = 0; corner < 4; corner++) dots[((y - (corner >> 1) & 127) * 128 + (x - (corner & 1) & 127)) * 4 + corner] = high;
  }
  return dots;
}

async function picture(file) {
  const image = new Image();
  image.decoding = 'async';
  image.src = new URL(`./assets/${file}`, import.meta.url).href;
  await image.decode();
  return image;
}

// Triangles for the places where something moves, from 0 to 1 across the board.
const box = (left, top, right, bottom) => [left, top, right, top, left, bottom, left, bottom, right, top, right, bottom];
function pool([x, y, wide, high]) {
  const rim = Array.from({ length: 25 }, (_, i) => [x + 1.01 * wide * Math.cos(i * Math.PI / 12), y + 1.01 * high * Math.sin(i * Math.PI / 12)]);
  return rim.slice(1).flatMap((place, i) => [x, y, ...rim[i], ...place]);
}
// Low strips over the lakes, found in the picture itself. They reach a little over the shore, where the picture blends.
function strips(image) {
  const width = image.naturalWidth / 5, height = image.naturalHeight, found = [];
  const pen = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true });
  pen.drawImage(image, 0, 0);
  const { data } = pen.getImageData(0, 0, width, height);
  for (let top = 0; top < height; top += 3) {
    const bottom = Math.min(top + 3, height);
    let from = 0, until = -1;
    const end = () => { if (until > 0) found.push(...box(from / width, top / height, until / width, bottom / height)); };
    for (let x = 0; x < width; x++) {
      let y = top;
      while (y < bottom && data[(y * width + x) * 4] < 25) y++;
      if (y === bottom) continue;
      if (x - .4 > until) {
        end();
        from = x - .4;
      }
      until = x + 1.4;
    }
    end();
  }
  return found;
}

// calm waits for a moment in which a preparation disturbs nobody, near for the moment the pictures are needed.
export async function createWater(board, level, calm, near) {
  const still = board.querySelector('img');
  const wide = matchMedia('(min-width: 721px)');
  const layout = () => wide.matches ? 'wide' : 'tall';
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;

  let mark, ground, lakes, parts, textures = [], dry, across, shape = '', shown = -1, lit = [0, 0, 0], goal = [0, 0, 0], scroll = .5;
  let time = 0, since = 0, drew = false, toll = 0, scrolled = 0;

  function texture(unit, filter, ...content) {
    const made = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texImage2D(gl.TEXTURE_2D, 0, ...content);
    if (refused(gl)) {
      gl.deleteTexture(made);
      gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
      return false;
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, unit === 2 ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    if (filter === gl.LINEAR_MIPMAP_LINEAR) gl.generateMipmap(gl.TEXTURE_2D);
    gl.deleteTexture(textures[unit]);
    textures[unit] = made;
    return true;
  }
  const upload = (image, unit) => texture(unit, unit === 2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR, ...unit === 1 ? [gl.R8, gl.RED] : [gl.RGBA, gl.RGBA], gl.UNSIGNED_BYTE, image);
  const own = (unit, width, height, dots = null) => texture(unit, gl.LINEAR, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, dots);
  const files = (name = layout()) => [`lakes-${name}.webp`, `lakes-${name}-data.webp`, 'lakes-lights.webp', `lakes-${name}-dry.webp`];
  async function fill() {
    const name = layout();
    const images = await Promise.all(files(name).map(picture));
    if (gl.isContextLost() || name !== layout()) return false;
    for (const [unit, image] of images.slice(0, 3).entries()) {
      for (let tries = 0; !upload(image, unit); tries++) {
        if (tries === 50) return false;
        await new Promise(done => setTimeout(done, 60));
      }
    }
    const [width, height] = [images[1].naturalWidth / 5, images[1].naturalHeight], frame = gl.createFramebuffer();
    own(3, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textures[3], 0);
    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, width, height);
    gl.useProgram(mark.program);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(box(0, 0, 1, 1)), gl.STATIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.deleteFramebuffer(frame);

    const { map, cam, pools } = views[name], light = pools.flatMap(pool), water = strips(images[1]);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...light, ...water]), gl.STATIC_DRAW);
    parts = [light.length / 2, water.length / 2];
    for (const one of [ground, lakes]) {
      gl.useProgram(one.program);
      gl.uniform4fv(one['uPools[0]'], pools.flatMap(([x, y, wide, high]) => [x, y, 1 / wide, 1 / high]));
      gl.uniformMatrix3fv(one.uMap, false, map);
      gl.uniform3fv(one.uCam, cam);
    }
    dry?.remove();
    dry = Object.assign(images[3], { className: 'lakes-dry', alt: '' });
    still.closest('picture').after(dry);
    across = images[0].naturalWidth;
    shape = name;
    return true;
  }
  async function setup() {
    const made = [marking, oak, whiskey].map(source => translate(gl, source));
    shape = '';
    // Browsers that can, translate beside the page. Asking too early would hold it up.
    const beside = gl.getExtension('KHR_parallel_shader_compile');
    while (beside && !gl.isContextLost() && made.some(one => !gl.getProgramParameter(one.program, beside.COMPLETION_STATUS_KHR))) await new Promise(done => setTimeout(done, 30));
    await calm();
    for (const one of made) {
      if (!gl.getProgramParameter(one.program, gl.LINK_STATUS)) return false;
      gl.useProgram(one.program);
      for (let i = gl.getProgramParameter(one.program, gl.ACTIVE_UNIFORMS); i--;) {
        const { name } = gl.getActiveUniform(one.program, i), unit = units.indexOf(name);
        one[name] = gl.getUniformLocation(one.program, name);
        if (unit >= 0) gl.uniform1i(one[name], unit);
      }
    }
    [mark, ground, lakes] = made;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(box(0, 0, 1, 1)), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    // The first use of a program takes many times longer than every other one, even for a single dot.
    // Empty pictures of the same kind take the places of the real ones, otherwise WebKit translates it once more.
    textures = [];
    [0, 1, 2].forEach(unit => upload(new ImageData(5, 5), unit));
    own(3, 1, 1);
    own(4, 128, 128, dice());
    gl.viewport(0, 0, 1, 1);
    for (const { program } of made) {
      gl.useProgram(program);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    return true;
  }
  function size() {
    const box = canvas.getBoundingClientRect(), whole = board.getBoundingClientRect();
    if (!box.width) return;
    // More dots than the picture has would show nothing more.
    const ratio = Math.min(devicePixelRatio || 1, 2, across / whole.width, 1500 / whole.height);
    const [width, height, all] = [box.width, box.height, whole.width].map(length => Math.round(length * ratio));
    const changed = canvas.width !== width || canvas.height !== height;
    if (changed) {
      canvas.width = width;
      canvas.height = height;
    }
    // The canvas ends where the board ends on the right, and leaves out the dark left side of the wide one.
    gl.viewport(width - all, 0, all, height);
    if (changed) draw(0);   // a canvas forgets its picture with its size
  }
  function draw(step) {
    if (shape !== layout() || gl.isContextLost()) return false;
    const { top, height } = canvas.getBoundingClientRect();
    const from = Math.max(0, -top), until = Math.min(height, innerHeight - top);
    // The last drawing stays while only an edge of the board is in the window.
    if (step && until - from < innerHeight * .1) return drew = false;
    const aim = level();
    const moving = Math.abs(aim - shown) > .002 || lit.some((value, i) => Math.abs(value - goal[i]) > .01);
    time += step;
    since += step;
    if (drew) toll += (step - toll) * .2;
    drew = false;
    // Water this slow needs no more than twenty drawings a second, whatever the screen can do, and the breath of the lamps ten.
    // Lakes that fill and lamps that change get sixty, unless the page moves too. On a computer that takes long for a
    // drawing, the page gets as much time for itself.
    const pace = toll > .036 ? Math.min(toll * 2, .12) : !moving ? shown ? .045 : .095 : performance.now() - scrolled > 150 ? .015 : .045;
    if (step && since < pace) return true;
    shown = shown < 0 || !step ? aim : shown + (aim - shown) * (1 - Math.exp(-since * 2.6));
    if (Math.abs(aim - shown) < .002 || shown > .95 && aim === 1) shown = aim;   // the last lake is full by then
    lit = lit.map((value, i) => value + (goal[i] - value) * (1 - Math.exp(-Math.min(since, .1) * 10)));
    since = 0;
    drew = step > 0;
    board.classList.toggle('is-dry', shown < 1);
    const lamp = lit.map((value, i) => value + .035 * Math.sin(time * (1.1 + .23 * i) + i * 2));

    gl.disable(gl.SCISSOR_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (step) {
      // Only the rows in the window, and some more for a scroll that runs ahead of the drawing.
      const spare = innerHeight * .3, row = place => Math.round(clamp((height - place) / height) * canvas.height);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, row(until + spare), canvas.width, row(from - spare) - row(until + spare));
    }
    gl.useProgram(ground.program);
    gl.uniform3fv(ground.uLamp, lamp);
    gl.drawArrays(gl.TRIANGLES, 0, parts[0]);
    if (!shown) return true;
    gl.useProgram(lakes.program);
    gl.uniform3fv(lakes.uLamp, lamp);
    gl.uniform1f(lakes.uTime, time);
    gl.uniform1f(lakes.uLevel, shown);
    gl.uniform1f(lakes.uScroll, scroll);
    gl.drawArrays(gl.TRIANGLES, ...parts);
    return true;
  }

  await calm();
  if (!await setup()) return null;
  await near;
  await Promise.all(files().map(picture));   // once they have arrived, only the graphics chip has work to do
  await calm();
  if (!await fill()) return null;
  canvas.setAttribute('aria-hidden', 'true');
  dry.after(canvas);
  size();
  const loop = createLoop(board, draw);
  new ResizeObserver(() => { size(); loop.queue(); }).observe(board);
  wide.addEventListener('change', async () => {
    board.classList.remove('is-dry');
    if (await fill()) { size(); draw(0); loop.queue(); }
  });
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); board.classList.remove('is-live'); });
  canvas.addEventListener('webglcontextrestored', async () => {
    if (await setup() && await fill()) { size(); draw(0); board.classList.add('is-live'); loop.queue(); }
  });
  draw(0);
  board.classList.add('is-live');

  return {
    run(on) { board.classList.toggle('is-live', on && !gl.isContextLost()); loop.run(on); },
    light(store) {
      goal = lamps.map(lamp => !store ? 0 : lamp === store ? .5 : -.28);
      loop.queue();
    },
    scroll(share) {
      scroll = clamp(share, -1, 2);
      scrolled = performance.now();
      if (shown > 0 && !level()) draw(0);   // the section has left the window at the bottom and will begin anew with dry lakes
      loop.queue();
    },
  };
}
