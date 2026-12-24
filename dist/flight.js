// The camera's way through the pour: it begins close up at the mouth of the bottle, rides down with the whiskey, and flies out
// to where the glass stands beside the order form. All of it is the photograph, cut into two layers: glass, stream and bottle
// in front, the bar and the shelves far behind. How the pictures were made: art/pour.
import { between, calm, clamp, ease, refused } from './voyage.js';

// Places are points of order-pour.webp, counted from the upper left. The glass is 494 of them wide, about 8 cm.
const WIDE = 1900, HIGH = 828;
const FAR = 8830;               // the camera that took the photograph stood this far away,
const EYE = [950, -171];        // and looked from here: 14 cm above the wood
const WINDOW = [420, 0, 540, 740];   // what the close-up shows: left, top, width, height
// On the way: when, the point it looks at, how much larger than at the end, and from where: to the right and from above,
// as shares of the distance. Closer than three times the picture looks painted, and higher up at the start it ends.
const WAY = [
  [0, 724, 150, 3, -.1, .07],
  [.24, 706, 184, 3, -.088, .07],
  [.46, 676, 292, 2.75, -.05, .07],
  [.66, 692, 398, 2.15, -.005, .071],
  [.84, 688, 450, 1.38, .024, .072],
  [1, 684, 470, 1, (EYE[0] - 684) / FAR, (470 - EYE[1]) / FAR],
];
const LONGEST = 1 / 3.2;        // of the way per second, however fast somebody scrolls: a camera needs its time to land
const PULL = 4;                 // how closely it follows the scroll below that speed

// A soft line through all stops. closest: how much larger the picture may get, because in a high window it is large already.
function place(t, closest = 3) {
  const next = Math.max(1, WAY.findIndex(([when]) => when >= t)), stop = i => WAY[clamp(i, 0, WAY.length - 1)];
  const [a, b, c, d] = [stop(next - 2), stop(next - 1), stop(next), stop(next + 1)], long = c[0] - b[0], s = (t - b[0]) / long;
  const value = k => k === 3 ? stop => Math.log(stop[3]) : stop => stop[k];
  const [x, y, zoom, side, up] = [1, 2, 3, 4, 5].map(k => {
    const [p, q, r, w] = [a, b, c, d].map(value(k)), go = (r - p) / (c[0] - a[0] || 1) * long, come = (w - q) / (d[0] - b[0] || 1) * long;
    return (2 * s ** 3 - 3 * s ** 2 + 1) * q + (s ** 3 - 2 * s ** 2 + s) * go + (3 * s ** 2 - 2 * s ** 3) * r + (s ** 3 - s ** 2) * come;
  });
  return { x, y, zoom: 1 + (Math.exp(zoom) - 1) * (closest - 1) / 2, side, up };
}

// How far a point stands in front of the middle of the glass, in the same measure.
const round = x => Math.sqrt(Math.max(0, 1 - ((x - 684) / 248) ** 2));
const front = (x, y) => y < 231 ? 85 + Math.max(0, x - 760) * .4 : 248 * round(x) * (.35 + .6 * between(y, 500, 620));
// To the right of the glass the wood is a mirror: its lights move like the lamps far behind, and only close to the glass one
// sees the wood itself.
function back(x, y) {
  const edge = 528 - (x - 930) * .07, wood = FAR * (1 - 883 / (y + 171));
  return -9000 + (wood + 9000) * between(y, edge - 22, edge + 22) * (1 - between(x, 950, 1330));
}

// What belongs to the places of the photograph comes as one gray picture with four parts: how much the front layer covers, where
// the whiskey falls, where it stands, and where one sees through the front layer, as in the empty glass. They are packed into the
// colors of one picture, so that one look is enough.
const pack = `#version 300 es
precision highp float;
uniform sampler2D uMaps;
in vec2 vPhoto;
out vec4 color;
float part(vec2 corner, vec2 size) {
  return texture(uMaps, (corner + clamp(vec2(vPhoto.x, 1. - vPhoto.y), .003, .997) * size) / vec2(950., 1035.)).r;
}
void main() {
  color = vec4(part(vec2(0., 414.), vec2(475., 207.)), part(vec2(475., 414.), vec2(475., 207.)), part(vec2(0., 621.), vec2(950., 414.)),
    part(vec2(0.), vec2(950., 414.)));
}`;

// Small waves that fit together at all edges: how steep they are across and down, how high, and plain grain. 128 x 128.
const SIDE = 128;
function waves() {
  let seed = 11;
  const chance = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const around = Array.from({ length: SIDE }, (_, i) => Math.sin(2 * Math.PI * i / SIDE));
  const sums = [0, 1, 2].map(() => new Float32Array(SIDE * SIDE));
  for (let wave = 0; wave < 56; wave++) {
    const across = Math.round(24 * chance() - 12), down = Math.round(24 * chance() - 12), start = Math.floor(SIDE * chance());
    const steep = Math.hypot(across, down);
    if (steep < 2) continue;
    for (let y = 0, i = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++, i++) {
      const at = across * x + down * y + start + 40 * SIDE * SIDE, slope = around[at % SIDE] / steep;
      sums[0][i] += slope * across;
      sums[1][i] += slope * down;
      sums[2][i] += around[(at + SIDE / 4) % SIDE] * 4 / steep;
    }
  }
  const even = sums.map(sum => 42 / Math.sqrt(sum.reduce((all, value) => all + value * value, 0) / sum.length));
  return Uint8Array.from({ length: SIDE * SIDE * 4 }, (_, i) => i % 4 < 3 ? clamp(128 + sums[i % 4][i >> 2] * even[i % 4], 0, 255) : 256 * chance());
}

// Beside or above the order form stand words. While something bright flies past below them, it is darker there. The grain is
// that of a film, and holds the soft close-up and the sharp page together.
const film = `
uniform sampler2D uWaves;
uniform vec4 uWords;
uniform vec2 uSize, uGrain;
uniform float uNear;
vec3 expose(vec3 seen, vec4 shade) {
  vec2 at = gl_FragCoord.xy / uSize;
  float beside = uWords.x * (1. - smoothstep(uWords.y - .05, uWords.y + .1, uWords.z > 0. ? 1. - at.y : at.x));
  float grain = texture(uWaves, gl_FragCoord.xy / ${SIDE}. + uGrain).a - .5;
  return (seen + grain * .045 * min(1., uNear * 2.)) * shade.a * (1. - beside) + shade.rgb;
}`;

const behind = `#version 300 es
precision highp float;
uniform sampler2D uImage, uBehind, uPlaces;
uniform vec3 uTint;
in vec2 vPhoto;
in vec4 vShade;
in float vDepth;
out vec4 color;
${film}
void main() {
  vec2 at = vec2(vPhoto.x, 1. - vPhoto.y);
  // Below the bar the same picture holds it once more, out of focus. The closer the lens, the more of that.
  vec3 sharp = texture(uBehind, vec2(at.x, min(at.y, .998) * 2. / 3.)).rgb;
  vec3 soft = texture(uBehind, vec2(at.x * .5, (2. + clamp(at.y, .004, .996)) / 3.)).rgb;
  vec3 seen = mix(sharp, soft, uNear * smoothstep(0., 2600., -vDepth));
  // Where the front layer lies there would be a second glass.
  if (uNear < .25) seen = mix(texture(uImage, at).rgb, seen, max(uNear * 4., min(1., 6. * texture(uPlaces, at).a)));
  seen = (seen + .055) * uTint - .055;
  color = vec4(expose(seen, vShade), 1.);
}`;

const ahead = `#version 300 es
precision highp float;
uniform sampler2D uImage, uClose, uPlaces;
uniform vec3 uTint, uDeep;
uniform vec4 uWindow;
uniform vec2 uFocus;
uniform float uTime, uMotion, uPointer, uCut, uFine;
in vec2 vPhoto;
in vec4 vShade;
in float vDepth;
out vec4 color;
${film}
vec3 toLight(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
vec3 toScreen(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main() {
  vec2 at = vec2(vPhoto.x, 1. - vPhoto.y), point = at * vec2(1900., 828.);
  vec4 here = texture(uPlaces, at);
  float whole = uCut > 0. ? here.a : 1.;
  if (whole < .004) discard;
  float height = clamp((vPhoto.y - .38) / .54, 0., 1.), middle = .319 + .073 * mix(height, height * height, .37);

  // Ripples run down the stream and through the drink. They bend and brighten what one sees through them, as real ones do. What
  // is solid stays where it is, and so does the rim of the glass in front of the stream.
  vec3 bent = vec3(0.);
  if (here.r * uMotion > .004) {
    vec2 down = vec2(point.x - middle * 1900., point.y);
    vec4 one = texture(uWaves, vec2(down.x / 170., (down.y - uTime * 340.) / 640.)), two = texture(uWaves, vec2(down.x / 104. + .4, (down.y - uTime * 265.) / 370.));
    bent += here.r * smoothstep(2., 15., abs(point.y - 232.5)) * vec3(one.rg + two.rg - 1., one.b + two.b - 1.) * vec3(4., 9., .8);
  }
  if (here.g * uMotion > .004) {
    vec4 one = texture(uWaves, (point + vec2(16., -10.) * uTime) / 430.), two = texture(uWaves, (point + vec2(-13., 18.) * uTime) / 270.);
    vec2 away = (point - vec2(616., 500.)) * vec2(1., 1.5);
    float far = length(away);
    bent += here.g * vec3((one.rg + two.rg - 1.) * 5. + away / (far + 1.) * sin(far * .15 - uTime * 8.) * exp(-far / 75.) * 2.5, (one.b + two.b - 1.) * .45);
  }
  vec2 from = at + bent.xy * uMotion / vec2(1900., 828.);

  // The lens is sharp at one distance and loses a little towards the edges.
  float soft = uNear * (1.4 * smoothstep(80., 330., abs(vDepth - 85.)) + .7 * smoothstep(170., 460., distance(point, uFocus))), close = 0.;
  if (uNear > 0.) {
    vec2 inside = min(point - uWindow.xy * vec2(1900., 828.), (uWindow.xy + uWindow.zw) * vec2(1900., 828.) - point);
    close = min(1., uNear / .3) * smoothstep(0., 24., min(inside.x, point.y > 700. ? inside.y : 99.));
  }
  vec3 seen = vec3(0.);
  if (close < 1.) seen = texture(uImage, from).rgb * (1. - close);
  if (close > 0.) seen += textureLod(uClose, (from - uWindow.xy) / uWindow.zw, uFine + soft).rgb * close;
  // Whiskey turns to amber where it darkens, not to green.
  float gleam = bent.z * uMotion * smoothstep(.1, .7, seen.r);
  seen *= 1. + max(gleam, 0.) + min(gleam, 0.) * vec3(.5, .85, 1.2);

  float stream = (1. - smoothstep(.006, .019, abs(vPhoto.x - middle))) * smoothstep(.37, .40, vPhoto.y) * (1. - smoothstep(.894, .925, vPhoto.y));
  float glass = smoothstep(.236, .252, vPhoto.x) * (1. - smoothstep(.461, .475, vPhoto.x)) * smoothstep(.14, .185, vPhoto.y) * (1. - smoothstep(.454, .497, vPhoto.y));
  float wet = max(glass, stream);
  seen = (seen + .055) * mix(uTint, uDeep, wet) - .055;
  if (wet * uMotion > 0.) {
    float glint = uMotion * wet * pow(.5 + .5 * sin(vPhoto.x * 66. - vPhoto.y * 34. + uTime * 1.4 + uPointer * .75), 7.);
    vec3 light = toLight(max(seen, 0.));
    seen = toScreen(light + vec3(.068, .031, .009) * glint * smoothstep(.05, .65, light.r));
  }
  // In the empty glass and at the edges one sees what lies behind. At the end that is already in the photograph.
  color = vec4(expose(seen, vShade) * whole, whole * (1. - .8 * here.b * smoothstep(0., .5, uNear)));
}`;

async function picture(name) {
  const image = new Image();
  image.src = new URL(`./assets/${name}.webp`, import.meta.url);
  await image.decode();
  return image;
}

export async function loadFlight(small) {
  const images = await Promise.all([small ? 'order-pour-close-small' : 'order-pour-close', 'order-pour-behind', 'order-pour-maps'].map(picture));
  let at = 1, speed = 0, goal = 1;        // 0 at the bottle, 1 at rest in front of the glass
  let closest = 3;
  let gl, programs = [], nets = [];

  // A net over a part of the photograph, bent into depth, and left out where nothing is.
  function weave([left, top, right, bottom], step, depth, there) {
    const columns = Math.round((right - left) / step), rows = Math.round((bottom - top) / step), line = columns + 1, points = [], cells = [];
    for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) {
      const x = left + (right - left) * column / columns, y = top + (bottom - top) * row / rows, z = depth(x, y), size = 1 - z / FAR;
      points.push(EYE[0] + (x - EYE[0]) * size, EYE[1] + (y - EYE[1]) * size, z, x / WIDE, 1 - y / HIGH);
      const a = row * line + column;
      if (row < rows && column < columns && there(x, y, step)) cells.push(a, a + 1, a + line + 1, a, a + line + 1, a + line);
    }
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(cells), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    gl.bindVertexArray(null);
    return { array, count: cells.length };
  }

  // Sees the photograph as it lies on the page at the end, but from a place on the way. { wide, high, anchor }: the part of
  // the photograph that the page shows. middle: the place of the page to which the way begins, as shares of that part. size: of
  // one point of the photograph on the page. More than five times that it looks painted.
  function look({ wide, high, anchor, middle, size: point }) {
    closest = clamp(5 / point, 1.3, 3);
    const { x, y: aim, zoom, side, up } = place(at, closest), far = FAR / zoom, [endX, endY] = WAY.at(-1).slice(1), end = ease((at - .42) / .58);
    const from = [((middle[0] - anchor) * wide + anchor) * WIDE, ((middle[1] - .5) * high + .5) * HIGH];
    const goal = [from[0] + (endX - from[0]) * end, from[1] + (endY - from[1]) * end];
    // Above its upper edge there is no picture.
    const y = Math.max(aim, (goal[1] - (.5 - .5 * high) * HIGH) / zoom), eye = [x + far * side, y - far * up];
    const size = [2 / wide / WIDE, -2 / high / HIGH], move = [2 * (anchor - .5 - anchor / wide), 1 / high];
    const [across, down] = [0, 1].map(k => size[k] * (goal[k] - ([x, y][k] - eye[k]) * zoom) + move[k]);
    return [size[0] * zoom, 0, 0, 0, 0, size[1] * zoom, 0, 0, -across / far, -down / far, 0, -1 / far,
      across - size[0] * eye[0] * zoom, down - size[1] * eye[1] * zoom, 0, 1];
  }

  return {
    get at() { return at; },
    get moves() { return at !== goal; },
    get pours() { return programs[1]; },
    // Back at the bottle, only the next picture knows how far it goes from there.
    jump(to) { [at, speed, goal] = [to, 0, to < 1 ? null : 1]; },
    // Moves on for some seconds towards a place on the way, in small steps, or a slow computer would shoot past it.
    move(to, time) {
      goal = to;
      for (let rest = time; rest > 0; rest -= .01) {
        const step = Math.min(rest, .01);
        speed = clamp(speed + ((goal - at) * PULL - 2 * speed) * PULL * step, -LONGEST, LONGEST);
        at += speed * step;
      }
      if (Math.abs(goal - at) < .0002 && Math.abs(speed) < .002) [at, speed] = [goal, 0];
      at = clamp(at);
    },
    // Brings everything to the graphics chip, a step in each calm moment. isGone: the chip was taken away in between.
    async prepare(chip, translate, isGone) {
      gl = chip;
      const mine = [behind, ahead, pack].map(translate);
      const ready = one => {
        if (!gl.getProgramParameter(one.program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(one.program));
        const count = gl.getProgramParameter(one.program, gl.ACTIVE_UNIFORMS);
        one.at = Object.fromEntries(Array.from({ length: count }, (_, k) => gl.getActiveUniform(one.program, k).name)
          .map(name => [name, gl.getUniformLocation(one.program, name)]));
        gl.useProgram(one.program);
        const units = { uImage: 0, uShade: 1, uClose: 2, uBehind: 3, uMaps: 4, uPlaces: 5, uWaves: 6 };
        for (const [name, unit] of Object.entries(units)) if (one.at[name]) gl.uniform1i(one.at[name], unit);
        if (one.at.uWindow) gl.uniform4f(one.at.uWindow, WINDOW[0] / WIDE, WINDOW[1] / HIGH, WINDOW[2] / WIDE, WINDOW[3] / HIGH);
        gl.drawArrays(gl.TRIANGLES, 0, 3);   // three corners in one place, because the first use of a program takes long
      };
      const hold = (unit, small, over) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, over ? gl.REPEAT : gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      };
      for (const [i, image] of images.entries()) {
        for (let tries = 0; ; tries++) {
          if (await isGone() || tries > 50) return false;
          if (tries) gl.activeTexture(gl.TEXTURE2 + i);
          else hold(2 + i, !i);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
          if (!refused(gl)) break;
          await new Promise(done => setTimeout(done, 60));
        }
        if (!i) gl.generateMipmap(gl.TEXTURE_2D);
      }
      if (await isGone()) return false;
      nets = [
        weave([0, 0, WIDE, HIGH], 26, back, () => true),
        weave([428, 0, 1250, 738], 14, front, (x, y, step) => y + step > 216 ? x < 944 : x > 634 && (y < 118 || x < 766)),
      ];
      mine.forEach(ready);
      hold(6, false, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SIDE, SIDE, 0, gl.RGBA, gl.UNSIGNED_BYTE, waves());
      // The four parts go into one picture.
      const box = [...gl.getParameter(gl.VIEWPORT)], buffer = gl.createFramebuffer(), places = images[2];
      hold(5);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, places.naturalWidth, places.naturalHeight * .4, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0);
      gl.viewport(0, 0, places.naturalWidth, places.naturalHeight * .4);
      gl.disable(gl.SCISSOR_TEST);
      gl.useProgram(mine[2].program);
      gl.uniformMatrix4fv(mine[2].at.uCamera, false, [2 / WIDE, 0, 0, 0, 0, 2 / HIGH, 0, 0, 0, 0, 0, 0, -1, -1, 0, 1]);
      const sheet = weave([0, 0, WIDE, HIGH], 828, () => 0, () => true);
      gl.bindVertexArray(sheet.array);
      gl.drawElements(gl.TRIANGLES, sheet.count, gl.UNSIGNED_SHORT, 0);
      gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(buffer);
      gl.enable(gl.SCISSOR_TEST);
      gl.viewport(...box);
      programs = mine;
      return true;
    },
    // What a program needs to know about this moment. dots: of the canvas for each point of the photograph, at the end.
    // words: how far they reach over the picture, as a share, and whether they stand above it instead of beside it.
    tell(names, dots, [reach, above]) {
      const { x, y, zoom } = place(at, closest);
      gl.uniform1f(names.uNear, at < 1 ? ease((zoom - 1.05) / 1.3) : 0);
      gl.uniform4f(names.uWords, above ? .6 * (1 - between(at, .15, .4)) : .8 * (1 - between(at, .9, 1)), reach, Number(above), 0);
      gl.uniform2f(names.uSize, gl.canvas.width, gl.canvas.height);
      gl.uniform2f(names.uGrain, Math.random(), Math.random());
      if (!names.uWindow) return;
      gl.uniform1f(names.uCut, Number(at < 1));
      gl.uniform2f(names.uFocus, x, y);
      gl.uniform1f(names.uFine, Math.max(0, Math.log2(images[0].naturalWidth / WINDOW[2] / dots / zoom)));
    },
    look,
    // Draws both layers with paint(program, net, isAhead).
    draw(paint) {
      paint(programs[0], nets[0]);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      paint(programs[1], nets[1], true);
      gl.disable(gl.BLEND);
    },
  };
}
