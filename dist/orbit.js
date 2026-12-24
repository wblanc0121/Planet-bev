// The pour behind the order form. The photograph lies on a net that comes forward where the glass, the bottle and the counter
// stand, so they shift a little against the shelves as the pointer and the page move. The stream and the drink ripple.
import { between, calm, clamp, createLoop, refused } from './voyage.js';

const lighting = {
  beer: [1.06, 1.12, .89],
  wine: [1.12, .76, 1.26],
  spirits: [1, 1, 1],
  cooler: [.87, 1.10, 1.22],
};
const COLUMNS = 96, ROWS = 54;
const FOCUS = .11;         // the camera looks at a point this far in front of the shelves
const PIXELS = 1.3e6;      // about as many as the photograph has. On computers a fifth of them lies outside the window.
const STEPS = 256;         // of the shade, down and across

const vertex = `#version 300 es
in vec3 aPlace;
in vec2 aPhoto;
uniform mat4 uCamera;
uniform sampler2D uShade;
out vec2 vPhoto;
out vec4 vShade;
invariant gl_Position;
void main() {
  gl_Position = uCamera * vec4(aPlace, 1.);
  // The shade stays where it is while the picture moves below it.
  vec2 at = gl_Position.xy / gl_Position.w * .5 + .5;
  vec4 down = texture(uShade, vec2(1. - at.y, .25)), across = texture(uShade, vec2(at.x, .75));
  vShade = vec4(across.rgb * down.a + down.rgb, across.a * down.a);
  vPhoto = aPhoto;
}`;

// Most of the picture only lies on the net. To multiply light means to stretch the colors of the screen, counted from a little
// below black.
const plain = `#version 300 es
precision highp float;
uniform sampler2D uImage;
uniform vec3 uTint;
in vec2 vPhoto;
in vec4 vShade;
out vec4 color;
void main() {
  vec3 seen = (texture(uImage, vec2(vPhoto.x, 1. - vPhoto.y)).rgb + .055) * uTint - .055;
  color = vec4(seen * vShade.a + vShade.rgb, 1.);
}`;

// The stream and the drink ripple, and light glints in them. Only these parts are drawn again while the page stands still.
const liquid = `#version 300 es
precision highp float;
uniform sampler2D uImage;
uniform vec3 uTint, uDeep;
uniform float uTime, uMotion, uPointer;
in vec2 vPhoto;
in vec4 vShade;
out vec4 color;

vec3 toLight(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
vec3 toScreen(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }

void main() {
  vec2 p = vPhoto;
  float height = clamp((p.y - .38) / .54, 0., 1.);
  float middle = .319 + .073 * mix(height, height * height, .37);
  float stream = (1. - smoothstep(.006, .019, abs(p.x - middle)))
    * smoothstep(.37, .40, p.y) * (1. - smoothstep(.894, .925, p.y));
  float glass = smoothstep(.236, .252, p.x) * (1. - smoothstep(.461, .475, p.x))
    * smoothstep(.14, .185, p.y) * (1. - smoothstep(.454, .497, p.y));
  float wet = max(glass, stream);
  float flow = sin(p.y * 121. + uTime * 5. + 1.6 * sin(p.y * 38. + uTime));
  float impact = sin(length((p - vec2(.322, .389)) * vec2(2.6, 1.)) * 91. - uTime * 4.1);
  vec2 wave = vec2(sin(p.y * 88. - uTime * 1.1), sin(p.x * 90. + uTime * .9));
  vec2 bent = p + uMotion * (stream * vec2(flow * .0018, cos(p.y * 69. + uTime * 3.4) * .0032)
    + glass * (wave * vec2(.0016, .0021) + impact * vec2(.0008, .0017)));
  vec3 seen = (texture(uImage, vec2(bent.x, 1. - bent.y)).rgb + .055) * mix(uTint, uDeep, wet) - .055;
  float glint = uMotion * wet * pow(.5 + .5 * sin(p.x * 66. - p.y * 34. + uTime * 1.4 + uPointer * .75), 7.);
  vec3 light = toLight(max(seen, 0.));
  seen = toScreen(light + vec3(.068, .031, .009) * glint * smoothstep(.05, .65, light.r));
  color = vec4(seen * vShade.a + vShade.rgb, 1.);
}`;

// How far each place of the photograph comes forward. All places are measured from the lower left of order-pour.webp.
function depth(x, y) {
  const glass = between(x, .212, .249) * (1 - between(x, .466, .508)) * between(y, .085, .15) * (1 - between(y, .691, .738));
  const round = 1 - Math.min(1, ((x - .36) / .135) ** 2);
  const edge = .84 + .37 * (x - .39);
  const bottle = between(x, .34, .4) * (1 - between(x, .59, .66)) * between(y, edge, edge + .04);
  const counter = .5 * (1 - between(y, 0, .36));
  return Math.max(counter, bottle * .64, glass * (.58 + .24 * round));
}
// Whether a cell of the net holds a part of the stream or of the drink, as the program above has them.
function middle(y) {
  const height = clamp((y - .38) / .54);
  return .319 + .073 * (.63 * height + .37 * height * height);
}
const isWet = (left, right, low, high) => right > .236 && left < .475 && high > .14 && low < .497
  || high > .37 && low < .925 && right > middle(low) - .019 && left < middle(high) + .019;

// The shade over the picture is written in the styles: one gradient from top to bottom, and below it one from left to right.
// As a layer of its own it costs the browser as much as the whole picture, drawn along with the picture next to nothing.
// The first row is the way down, the second the way across: the color, and how much is left of the picture.
function readShade(element) {
  const shade = new Uint8Array(STEPS * 8).map((_, i) => i % 4 < 3 ? 0 : 255);
  for (const layer of getComputedStyle(element, '::after').backgroundImage.split('linear-gradient').slice(1)) {
    const stops = [...layer.matchAll(/rgba?\(([^)]+)\)(?: ([\d.]+)%)?/g)].map(([, color, place], i, all) => {
      const [red, green, blue, cover = 1] = color.split(/[ ,/]+/).map(Number);
      return [place ? place / 100 : i / (all.length - 1), red * cover, green * cover, blue * cover, 255 - 255 * cover];
    });
    for (let i = 0; i < STEPS; i++) {
      const at = (i + .5) / STEPS, next = stops.findIndex(([place]) => place > at);
      const to = stops.at(next), from = stops[next - 1] || to, share = clamp((at - from[0]) / (to[0] - from[0] || 1));
      shade.set(from.map((value, k) => Math.round(value + (to[k] - value) * share)).slice(1), 4 * (layer.startsWith('(90deg') ? i + STEPS : i));
    }
  }
  return shade;
}

// Without WebGL 2 there is no scene, and the still picture stays.
export function startOrbit({ stage, canvas, category, moving }) {
  const photo = stage.querySelector('img');
  const section = stage.closest('section') || stage;
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  if (!gl) return null;

  let programs = [];       // for what rests and for what ripples
  let net = {};
  let ready = false;       // everything is on the graphics chip
  let stale = true;        // everything has to be drawn, not only what ripples
  let aspect = 1, time = 0, waited = 0, passed = 0;   // passed: the frames since the last drawing
  let aim = [0, 0], light = lighting[category] || lighting.spirits;
  let shown = [0, 0, 0, ...light];   // the pointer across and up, the scroll and the light, as they are drawn now

  function translate(source) {
    const program = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, source]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'aPlace');
    gl.bindAttribLocation(program, 1, 'aPhoto');
    gl.linkProgram(program);
    return { program };
  }
  function setup() {
    for (const unit of [gl.TEXTURE1, gl.TEXTURE0]) {
      gl.activeTexture(unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, 60, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    gl.enable(gl.SCISSOR_TEST);
    for (const one of programs) {
      if (!gl.getProgramParameter(one.program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(one.program));
      gl.useProgram(one.program);
      one.at = Object.fromEntries(['uCamera', 'uShade', 'uTint', 'uDeep', 'uTime', 'uMotion', 'uPointer']
        .map(name => [name, gl.getUniformLocation(one.program, name)]));
      gl.uniform1i(one.at.uShade, 1);
      // The first use of a program takes many times longer than every other one, even for three corners in one place.
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  // Lies so that a camera straight in front of it sees the photograph in its usual place.
  function weave() {
    const shape = photo.naturalWidth / photo.naturalHeight, wide = Math.min(1, aspect / shape), high = Math.min(1, shape / aspect);
    // The still picture and the moving one share one framing, set by object-position in the styles.
    const anchor = parseFloat(getComputedStyle(photo).objectPosition) / 100;
    const line = COLUMNS + 1, points = new Float32Array(line * (ROWS + 1) * 5), still = [], wet = [];
    const low = [9, 9, 9], top = [-9, -9, -9];
    for (let row = 0, i = 0; row <= ROWS; row++) for (let column = 0; column <= COLUMNS; column++, i += 5) {
      const across = 1.055 * (column / COLUMNS - .5), up = 1.055 * (row / ROWS - .5);
      const x = (across + .5 - anchor) * wide + anchor, y = up * high + .5, forward = depth(x, y), size = 2 - forward / 2;
      points[i] = across * size * aspect;
      points[i + 1] = up * size;
      points[i + 2] = forward - FOCUS;
      points[i + 3] = x;
      points[i + 4] = y;
    }
    for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
      const a = row * line + column, b = a + 1, c = b + line, d = a + line;
      const moves = isWet(points[a * 5 + 3], points[c * 5 + 3], points[a * 5 + 4], points[c * 5 + 4]);
      (moves ? wet : still).push(a, b, c, a, c, d);
      if (moves) for (const corner of [a, b, c, d]) for (let k = 0; k < 3; k++) {
        low[k] = Math.min(low[k], points[corner * 5 + k]);
        top[k] = Math.max(top[k], points[corner * 5 + k]);
      }
    }
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([...wet, ...still]), gl.STATIC_DRAW);
    net = { wet: wet.length, still: still.length, box: [low, top] };
  }

  function resize() {
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!ready || !width || !height || gl.isContextLost()) return;
    aspect = width / height;
    const ratio = Math.min(devicePixelRatio || 1, width > 720 ? 1.4 : 2, Math.sqrt(PIXELS / (width * height)));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    weave();
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, STEPS, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, readShade(stage));
    // The canvas is empty now, so all of it is filled at once.
    stale = true;
    render([0, 0, canvas.width, canvas.height]);
    stage.classList.add('has-scene');
  }

  // Looks from x, y and z at the point in front of the shelves. The columns of a matrix, without near and far.
  function camera(x, y, z) {
    const flat = Math.hypot(x, z), far = Math.hypot(flat, y), wide = 4 / aspect / flat, high = 4 / flat / far;
    return [z * wide, -x * y * high, 0, -x / far, 0, flat * flat * high, 0, -y / far, -x * wide, -y * z * high, 0, -z / far, 0, 0, 0, far];
  }
  // The part of the canvas in which something ripples: left, bottom, right, top.
  function around(view) {
    const sides = [1, 1, -1, -1];
    for (let corner = 0; corner < 8; corner++) {
      const [x, y, z] = [0, 1, 2].map(k => net.box[corner >> k & 1][k]);
      const [across, up, , far] = [0, 1, 2, 3].map(k => view[k] * x + view[k + 4] * y + view[k + 8] * z + view[k + 12]);
      [across, up].forEach((value, k) => {
        sides[k] = Math.min(sides[k], value / far);
        sides[k + 2] = Math.max(sides[k + 2], value / far);
      });
    }
    return sides.map((side, k) => (side + 1) / 2 * [canvas.width, canvas.height][k % 2]);
  }

  // Draws inside a part of the canvas and says whether something in it ripples.
  function render(part) {
    const [across, up, scroll] = moving ? shown : [0, 0, 0];
    // Push in on the falling stream before pulling back to show the glass.
    const push = .36 * Math.max(0, -scroll) + .12 * Math.abs(scroll);
    const view = camera(.135 * across + .035 * scroll, .072 * up + .12 * scroll, 4 - FOCUS - push);
    const tint = share => shown.slice(3).map(value => (1 + (value - 1) * share) ** (1 / 2.4));
    const paint = ({ program, at }, first, count, [left, bottom, right, top]) => {
      gl.useProgram(program);
      gl.uniformMatrix4fv(at.uCamera, false, view);
      gl.uniform3fv(at.uTint, tint(.24));
      gl.uniform3fv(at.uDeep, tint(.79));
      gl.uniform1f(at.uTime, time);
      gl.uniform1f(at.uMotion, Number(moving));
      gl.uniform1f(at.uPointer, across);
      gl.scissor(left, bottom, right - left, top - bottom);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, first * 2);
    };
    const [rests, ripples] = programs;
    const inner = around(view).map((side, k) => k < 2 ? Math.max(part[k], Math.floor(side)) : Math.min(part[k], Math.ceil(side)));
    const wet = inner[2] > inner[0] && inner[3] > inner[1];
    if (stale) paint(rests, net.wet, net.still, part);
    if (wet) paint(ripples, 0, net.wet, inner);
    stale = false;
    return wet;
  }

  const loop = createLoop(stage, step => {
    if (!ready || gl.isContextLost()) return false;
    const frame = section.getBoundingClientRect(), box = stage.getBoundingClientRect();
    const top = Math.max(box.top, frame.top), bottom = Math.min(box.bottom, frame.bottom), seen = Math.min(bottom, innerHeight) - Math.max(top, 0);
    const scroll = clamp((innerHeight - 2 * frame.top - frame.height) / (innerHeight + frame.height), -1, 1), way = Math.abs(scroll - shown[2]);
    // While less than a tenth of the window shows the pour, the last drawing stays, as long as it was made for about this place.
    if (seen <= 0 || seen < innerHeight / 10 && way < .05) return false;
    waited += step;
    const goal = [...aim, scroll, ...light];
    const arrived = () => goal.every((value, i) => value === shown[i]);
    stale ||= !arrived();
    // 30 drawings a second are plenty for the whiskey. While one scrolls, all of the page has to be drawn anew, so the pour takes
    // part in every second frame at most, also where frames come slowly. The pointer moves nothing but this picture, so it gets
    // every frame of an ordinary screen.
    passed++;
    if (moving && step && (waited < (stale && !way ? .012 : .031) || way && passed < 2)) return true;
    const share = moving ? 1 - Math.exp(-waited * 7) : 1;
    shown = shown.map((value, i) => i === 2 || Math.abs(goal[i] - value) < .002 ? goal[i] : value + (goal[i] - value) * share);
    if (moving) time += waited;
    waited = passed = 0;
    // Only what is in the window, and a little more: the browser scrolls ahead of the script, and the stage moves in its section.
    const wide = canvas.width / box.width, high = canvas.height / box.height;
    return render(moving ? [
      Math.floor(Math.max(0, -box.left) * wide),
      Math.floor(Math.max(0, box.bottom - Math.min(bottom + 15, innerHeight + 120)) * high),
      Math.ceil((Math.min(box.right, innerWidth) - box.left) * wide),
      Math.ceil((box.bottom - Math.max(box.top, top - 15, -120)) * high),
    ] : [0, 0, canvas.width, canvas.height]) || !arrived();
  });

  section.addEventListener('pointermove', event => {
    if (!moving || event.pointerType === 'touch') return;
    const rect = section.getBoundingClientRect();
    aim = [2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height];
    loop.queue();
  });
  section.addEventListener('pointerleave', () => { aim = [0, 0]; if (moving) loop.queue(); });
  addEventListener('scroll', () => { if (moving || stale) loop.queue(); }, { passive: true });
  new ResizeObserver(resize).observe(stage);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    ready = false;
    stage.classList.remove('has-scene');
  });
  canvas.addEventListener('webglcontextrestored', begin);

  // Each step holds up the page, so each waits for a calm moment. A chip that is taken away in between starts all of it anew
  // when it comes back.
  async function begin() {
    try {
      const mine = programs = [plain, liquid].map(translate);
      const isGone = async () => { await calm(); return mine !== programs || gl.isContextLost(); };
      if (await isGone()) return;
      setup();
      if (!photo.complete || !photo.naturalWidth) await new Promise(done => photo.addEventListener('load', done, { once: true }));
      for (let tries = 0; ; tries++) {
        if (await isGone() || tries > 50) return;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photo);
        if (!refused(gl)) break;
        await new Promise(done => setTimeout(done, 60));
      }
      if (await isGone()) return;
      ready = true;
      resize();
      loop.queue();
    } catch (error) {
      console.warn('Planet Beverage is using the static order backdrop.', error);
    }
  }
  loop.run(moving);
  begin();

  return {
    setMotion(enabled) {
      moving = enabled;
      if (!enabled) aim = [0, 0];
      stale = true;
      loop.run(enabled);
    },
    setCategory(key) {
      light = lighting[key] || lighting.spirits;
      stale = true;
      loop.queue();
    },
  };
}
