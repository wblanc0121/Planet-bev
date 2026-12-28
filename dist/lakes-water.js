import { clamp, createLoop, machine, refused, unpack } from './voyage.js';
import { translated } from './orbit.js';

// Living whiskey on the still picture of the store map. The empty lakes are a picture of carved oak, and a second one holds
// how deep the whiskey is. Whiskey is clear: the wood below shows through, golden at the shore and red-brown where it is deep,
// and on top lie the lights above the bar. art/lakes/fill.py makes the still picture in exactly the same way.
// Only the lakes and the light around the lamps are drawn. Everywhere else the canvas is clear and the still shows, or the
// empty lakes until they are full.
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
// The long lights of the bar: where on the board the whiskey mirrors each of them while the page rests, and half their size.
// They lie on the large lakes, beside their names.
const lights = [[2.6, -3.95, 1.1, .16], [2.9, -7, 1.2, .16], [-4.1, -5.2, 1.1, .16], [-5.3, 2.15, .8, .16]];
const lamps = ['hiller', 'walton-4290', 'walton-4289'];
const units = ['uWood', 'uData', 'uMarks', 'uDice'];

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

// The data picture holds, from top to bottom: how deep the whiskey is, how much light comes back out of it, and at half their
// size when it arrives, and the share of each lamp in the light.
const parts = `
uniform sampler2D uData;
vec4 large(float row, vec2 at) { return texture(uData, vec2(at.x, (row + clamp(at.y, .001, .999)) / 3.)); }
vec4 small(vec2 part, vec2 at) { return texture(uData, (part + vec2(0., 4.) + clamp(at, .003, .997)) / vec2(2., 6.)); }`;

// Drawn once: the depth and the lamps in the four colors of one small picture, so that one look finds them all.
const marking = `#version 300 es
precision highp float;
out vec4 color;
${parts}
void main() {
  ivec2 size = textureSize(uData, 0);
  vec2 at = gl_FragCoord.xy / vec2(size.x, size.y / 3);
  color = vec4(texelFetch(uData, ivec2(gl_FragCoord.xy), 0).r, small(vec2(1., 0.), at).r, small(vec2(0., 1.), at).r, small(vec2(1., 1.), at).r);
}`;

const shared = `#version 300 es
precision highp float;
uniform sampler2D uWood, uMarks, uDice;
uniform vec4 uPools[2];
uniform vec3 uLamp;
uniform float uTime, uLevel, uScroll;
in vec2 uv, km;
in vec3 eye;
out vec4 color;
${parts}

// Each shop's lamp has its own share of the light. Here it falls on the wood around it: the still below in a little more or
// less light. The canvas covers it no more than it must, so that the grain stays as sharp as it is there.
vec4 wood(vec3 still, vec4 marks) {
  vec2 a = (uv - uPools[0].xy) * uPools[0].zw, b = (uv - uPools[1].xy) * uPools[1].zw;
  float near = (1. - smoothstep(.6, 1., min(dot(a, a), dot(b, b)))) * (1. - smoothstep(0., .12, marks.r));
  float more = sqrt(1. + dot(marks.gba, uLamp) * near) - 1., cover = min(4. * abs(more), 1.);
  return vec4(min(still * (more + cover), cover), cover);
}`;

const oak = `${shared}
void main() { color = wood(texture(uWood, uv).rgb, texture(uMarks, uv)); }`;

const whiskey = `${shared}
// Smooth noise with its slope: x is the height, yz the slope.
vec3 swell(vec2 p) {
  vec2 i = floor(p), f = p - i;
  vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.), du = 30. * f * f * (f * (f - 2.) + 1.);
  vec4 high = texelFetch(uDice, ivec2(i) & 127, 0);
  vec3 k = vec3(high.yz - high.x, high.x - high.y - high.z + high.w);
  return vec3(high.x + dot(k, vec3(u, u.x * u.y)), du * (k.xy + k.z * u.yx));
}
// The long lights above the bar, side by side: how far across and up they hang, and one divided by half their size.
uniform vec4 uLights[4];
void main() {
  vec4 marks = texture(uMarks, uv);
  // The surface: long lazy swells with smaller ones drifting across them.
  vec3 a = swell(km * 1.1 + vec2(uTime * .11, -uTime * .07));
  vec3 b = swell(mat2(.8, .6, -.6, .8) * km * 2.3 + vec2(-uTime * .16, uTime * .12) + a.yz * .35);
  vec2 slope = a.yz * .034 + b.yz * .018;

  // How much light is left on its way down to the wood and up again.
  float clear = 1. - clamp((marks.r - .12) / .88, 0., 1.) * .92, wet = smoothstep(0., .12, marks.r);
  // How much light comes back out of it, and the bright line at the shore across from a lamp.
  float shine = large(1., uv).r;
  // The whiskey rises from the deep middle of each lake to its shore, Cass Lake first.
  if (uLevel < 1.) {
    float front = uLevel * 1.12 - small(vec2(0.), uv).r;
    clear = max(clear, exp(min(-front, 0.) * 22.));
    wet *= smoothstep(0., .008, front);
    // Its edge catches the light here and there, not all the way round like a drawn line.
    shine = max(.55 * smoothstep(.35, .8, b.x) * (1. - smoothstep(.004, .030, front)), shine * smoothstep(0., .08, front));
  }
  vec3 below = texture(uWood, uv + slope * vec2(.030, .020) * (1. - clear)).rgb;
  // Red goes through whiskey, blue is gone first. The waves gather the light on the wood and thin it out.
  vec3 light = below * below * (1. + (a.x + b.x - 1.) * 2.4 * (1. - clear) * clear) * pow(vec3(clear), vec3(.70, 1.38, 3.6));

  // What it mirrors bends far less than the wood below it, or the lights would curl up into thin white loops.
  vec3 up = normalize(vec3(-slope * .14, 1.));
  float facing = dot(eye, up), rest = 1. - max(facing, 0.);
  vec3 away = 2. * facing * up - eye;
  vec2 roof = km + away.xy / away.z * 14. + vec2(0., uScroll);
  // A lamp of the shops lies on it as a long warm path that comes toward the camera. The numbers are the places of the three
  // lamps on the board, as fill.py finds them from its pins.
  vec2 low = km + away.xy / away.z * .775 + slope * 5.;
  vec3 across = (low.x - vec3(-1.024, .59, 1.523)) * 3.33, along = (low.y - vec3(-4.505, 5.018, 4.286)) * 1.05;
  vec3 near = 1. / (1. + across * across + along * along);
  light += dot(near, near) * (.08 + 1.4 * a.x * b.x) * vec3(1., .36, .04);
  // The long lights above the bar, as they lie on it.
  vec4 wide = (roof.x - uLights[0]) * uLights[2], high = (roof.y - uLights[1]) * uLights[3];
  vec4 fade = max(1. - wide * wide - high * high, 0.);
  float seen = dot(fade * fade * fade, vec4(.65, .5, .5, .4));
  seen *= 1. - smoothstep(.90, .975, uv.y);   // the picture ends in the dark
  seen *= (.035 + .9 * rest * rest * rest * rest * rest) * 32.;
  light += seen * (vec3(1., .42, .07) + seen * vec3(0., .34, .22));
  // The waves gather the light on the wood in soft bright lines that come and go along their way.
  float net = 1. - abs(2. * b.x - 1.), amber = shine * shine;
  net *= net; net *= net * smoothstep(.35, .85, a.x);
  light += amber * vec3(1., .04 + .50 * amber, 0.) * (.88 + .75 * net) + smoothstep(.83, 1., shine) * vec3(.25, .35, .32);

  light *= 1. + dot(marks.gba, uLamp);
  color = mix(wood(below, marks), vec4(sqrt(min(light, 1.)), 1.), wet);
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
  const width = image.width >> 1, height = Math.round(image.height / 6), found = [];
  const pen = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true });
  pen.drawImage(image, 0, 0, image.width, image.height / 3, 0, 0, width, height);
  const { data } = pen.getImageData(0, 0, width, height);
  for (let top = 0; top < height; top += 2) {
    const bottom = Math.min(top + 2, height);
    let from = 0, until = -1;
    const end = () => { if (until > 0) found.push(...box(from / width, top / height, until / width, bottom / height)); };
    for (let x = 0; x < width; x++) {
      let y = top;
      while (y < bottom && data[(y * width + x) * 4] < 9) y++;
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

  let mark, ground, lakes, counts, textures = [], dry, across, shape = '', shown = -1, lit = [0, 0, 0], goal = [0, 0, 0], scroll = .5;
  let time = 0, since = 0, drew = false, toll = 0, scrolled = 0;
  let fine = 1, every = false;   // how fine a drawing is, and whether the last one was one of a row without a gap

  function texture(unit, ...content) {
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
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.deleteTexture(textures[unit]);
    textures[unit] = made;
    return true;
  }
  const upload = (image, unit) => texture(unit, ...unit ? [gl.R8, gl.RED] : [gl.RGBA, gl.RGBA], gl.UNSIGNED_BYTE, image);
  const own = (unit, width, height, dots = null) => texture(unit, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, dots);
  const files = (name = layout()) => [`lakes-${name}-dry.webp`, `lakes-${name}-data.webp`];
  async function fill() {
    const name = layout();
    // The first one goes on the page as well.
    const [plain, ...images] = await Promise.all([picture(files(name)[0]), ...files(name).map(file => unpack(new URL(`./assets/${file}`, import.meta.url).href))]);
    await calm();   // only now: while they were unpacked, somebody may have begun to type
    if (gl.isContextLost() || name !== layout()) return false;
    for (const [unit, image] of images.entries()) {
      for (let tries = 0; !upload(image, unit); tries++) {
        if (tries === 50) return false;
        await new Promise(done => setTimeout(done, 60));
      }
    }
    const [width, height] = [images[1].width, images[1].height / 3], frame = gl.createFramebuffer();
    own(2, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textures[2], 0);
    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, width, height);
    gl.useProgram(mark.program);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(box(0, 0, 1, 1)), gl.STATIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.deleteFramebuffer(frame);

    const { map, cam, pools } = views[name], light = pools.flatMap(pool), water = strips(images[1]);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...light, ...water]), gl.STATIC_DRAW);
    counts = [light.length / 2, water.length / 2];
    for (const one of [ground, lakes]) {
      gl.useProgram(one.program);
      gl.uniform4fv(one['uPools[0]'], pools.flatMap(([x, y, wide, high]) => [x, y, 1 / wide, 1 / high]));
      gl.uniformMatrix3fv(one.uMap, false, map);
      gl.uniform3fv(one.uCam, cam);
    }
    // They hang 14 kilometers above the board, in its own measure.
    const hung = lights.map(([x, y, wide, high]) => [x + (x - cam[0]) / cam[2] * 14, y + (y - cam[1]) / cam[2] * 14, 1 / wide, 1 / high]);
    gl.uniform4fv(lakes['uLights[0]'], [0, 1, 2, 3].flatMap(row => hung.map(one => one[row])));
    dry?.remove();
    dry = Object.assign(plain, { className: 'lakes-dry', alt: '' });
    still.closest('picture').after(dry);
    across = images[0].width;
    shape = name;
    return true;
  }
  async function setup() {
    const made = [marking, oak, whiskey].map(source => translate(gl, source));
    shape = '';
    await translated(gl, made.map(one => one.program));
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
    [0, 1].forEach(unit => upload(new ImageData(6, 6), unit));
    own(2, 1, 1);
    own(3, 128, 128, dice());
    gl.viewport(0, 0, 1, 1);
    for (const { program } of made) {
      gl.useProgram(program);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    return true;
  }
  function size(anew = true) {
    const box = canvas.getBoundingClientRect(), whole = board.getBoundingClientRect();
    if (!box.width) return;
    // More dots than the picture has would show nothing more.
    const ratio = Math.min(devicePixelRatio || 1, 2, across / whole.width, 1500 / whole.height) * fine;
    const [width, height, all] = [box.width, box.height, whole.width].map(length => Math.round(length * ratio));
    const changed = canvas.width !== width || canvas.height !== height;
    if (changed) {
      canvas.width = width;
      canvas.height = height;
    }
    // The canvas ends where the board ends on the right, and leaves out the dark left side of the wide one.
    gl.viewport(width - all, 0, all, height);
    if (changed && anew) draw(0);   // a canvas forgets its picture with its size
    return changed;
  }
  function draw(step) {
    if (shape !== layout() || gl.isContextLost()) return false;
    const { top, height } = canvas.getBoundingClientRect();
    const from = Math.max(0, -top), until = Math.min(height, innerHeight - top);
    // The last drawing stays while only an edge of the board is in the window.
    if (step && until - from < innerHeight * .1) return drew = every = false;
    const aim = level();
    const moving = Math.abs(aim - shown) > .002 || lit.some((value, i) => Math.abs(value - goal[i]) > .01);
    time += step;
    since += step;
    if (drew) toll += (step - toll) * .2;
    drew = false;
    // On a computer that has proven itself everything gets every picture. A slow one draws fewer dots while the lakes fill or the page
    // moves, from the first step on, and all of them again afterwards.
    // Water this slow needs no more than twenty drawings a second, whatever the screen can do, and the breath of the lamps ten.
    // Lakes that fill and lamps that change get sixty, unless the page moves too. On a computer that takes long for a
    // drawing, the page gets as much time for itself.
    const pace = machine.quick ? .0095 : toll > .036 ? Math.min(toll * 2, .12) : !moving ? shown ? .045 : .095 : performance.now() - scrolled > 150 ? .015 : .045;
    if (step && since < pace) return true;
    const row = step > 0 && pace < .02;
    if (every && row) machine.tell(since * 1000);
    every = row;
    const enough = machine.slow && (moving || performance.now() - scrolled < 200) ? .7 : 1;
    let whole = !step;
    if (step && enough !== fine) {
      fine = enough;
      whole = size(false);   // empty now, so nothing may be left out
    }
    shown = shown < 0 || !step ? aim : shown + (aim - shown) * (1 - Math.exp(-since * 2.6));
    if (Math.abs(aim - shown) < .002 || shown > .95 && aim === 1) shown = aim;   // the last lake is full by then
    lit = lit.map((value, i) => value + (goal[i] - value) * (1 - Math.exp(-Math.min(since, .1) * 10)));
    since = 0;
    drew = step > 0;
    board.classList.toggle('is-dry', shown < 1);
    const lamp = lit.map((value, i) => value + .035 * Math.sin(time * (1.1 + .23 * i) + i * 2));

    gl.disable(gl.SCISSOR_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!whole) {
      // Only the rows in the window, and some more for a scroll that runs ahead of the drawing.
      const spare = innerHeight * .3, row = place => Math.round(clamp((height - place) / height) * canvas.height);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, row(until + spare), canvas.width, row(from - spare) - row(until + spare));
    }
    gl.useProgram(ground.program);
    gl.uniform3fv(ground.uLamp, lamp);
    gl.drawArrays(gl.TRIANGLES, 0, counts[0]);
    if (!shown) return true;
    gl.useProgram(lakes.program);
    gl.uniform3fv(lakes.uLamp, lamp);
    gl.uniform1f(lakes.uTime, time);
    gl.uniform1f(lakes.uLevel, shown);
    gl.uniform1f(lakes.uScroll, (scroll - .5) * 9);
    gl.drawArrays(gl.TRIANGLES, ...counts);
    return true;
  }

  await calm();
  if (!await setup()) return null;
  await near;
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
