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
// as shares of the distance.
const WAY = [
  [0, 730, 96, 4.5, -.12, .07],
  [.2, 694, 176, 4.7, -.1, .07],
  [.4, 662, 292, 4.4, -.06, .07],
  [.58, 655, 420, 3.6, -.01, .07],
  [.78, 680, 462, 1.85, .03, .072],
  [1, 684, 470, 1, (EYE[0] - 684) / FAR, (470 - EYE[1]) / FAR],
];
const LONGEST = 1 / 2.3;        // of the way per second, however fast somebody scrolls: a camera needs its time to land
const PULL = 5;                 // how closely it follows the scroll below that speed

// A soft line through all stops.
function place(t) {
  const next = Math.max(1, WAY.findIndex(([when]) => when >= t)), stop = i => WAY[clamp(i, 0, WAY.length - 1)];
  const [a, b, c, d] = [stop(next - 2), stop(next - 1), stop(next), stop(next + 1)], long = c[0] - b[0], s = (t - b[0]) / long;
  const value = k => k === 3 ? stop => Math.log(stop[3]) : stop => stop[k];
  const [x, y, zoom, side, up] = [1, 2, 3, 4, 5].map(k => {
    const [p, q, r, w] = [a, b, c, d].map(value(k)), go = (r - p) / (c[0] - a[0] || 1) * long, come = (w - q) / (d[0] - b[0] || 1) * long;
    return (2 * s ** 3 - 3 * s ** 2 + 1) * q + (s ** 3 - 2 * s ** 2 + s) * go + (3 * s ** 2 - 2 * s ** 3) * r + (s ** 3 - s ** 2) * come;
  });
  return { x, y, zoom: Math.exp(zoom), side, up };
}

// How far a point stands in front of the middle of the glass, in the same measure.
const round = x => Math.sqrt(Math.max(0, 1 - ((x - 684) / 248) ** 2));
const front = (x, y) => y < 231 ? 85 + Math.max(0, x - 760) * .4 : 248 * round(x) * (.35 + .6 * between(y, 500, 620));
function back(x, y) {
  const edge = 528 - (x - 930) * .07, wood = FAR * (1 - 883 / (y + 171));
  return -9000 + (wood + 9000) * between(y, edge - 22, edge + 22);
}

// What belongs to the places of the photograph comes as one gray picture with five parts: how much the front layer covers, where
// the whiskey runs, how far it runs during one turn across and down, and where the glass is empty. They are packed into the
// colors of one picture, so that one look is enough: the run, its way, and last the cover, which counts double for empty glass.
const pack = `#version 300 es
precision highp float;
uniform sampler2D uMaps;
in vec2 vPhoto;
out vec4 color;
float part(vec4 box) { return texture(uMaps, box.xy + clamp(vec2(vPhoto.x, 1. - vPhoto.y), .003, .997) * box.zw).r; }
void main() {
  color = vec4(part(vec4(0., 414., 950., 414.) / vec4(950., 1242., 950., 1242.)),
    part(vec4(0., 828., 475., 207.) / vec4(950., 1242., 950., 1242.)), part(vec4(475., 828., 475., 207.) / vec4(950., 1242., 950., 1242.)),
    .5 * part(vec4(0., 0., 950., 414.) / vec4(950., 1242., 950., 1242.)) + .5 * part(vec4(0., 1035., 475., 207.) / vec4(950., 1242., 950., 1242.)));
}`;

// Beside the order form words stand on the left. While something bright flies past below them, it is darker there.
const words = `
uniform vec2 uWords;
float shadow() { return 1. - uWords.x * (1. - smoothstep(.12, .46, gl_FragCoord.x / uWords.y)); }`;

const behind = `#version 300 es
precision highp float;
uniform sampler2D uImage, uBehind, uPlaces;
uniform vec3 uTint;
uniform float uNear;
in vec2 vPhoto;
in vec4 vShade;
in float vDepth;
out vec4 color;
${words}
void main() {
  vec2 at = vec2(vPhoto.x, 1. - vPhoto.y);
  // The closer the lens, the softer everything far behind.
  vec3 seen = textureLod(uBehind, at, uNear * 3.4 * smoothstep(0., 2600., -vDepth)).rgb;
  if (uNear < .25) seen = mix(texture(uImage, at).rgb, seen, max(uNear * 4., min(1., 2. * texture(uPlaces, at).a)));
  seen = (seen + .055) * uTint - .055;
  color = vec4(seen * vShade.a * shadow() + vShade.rgb, 1.);
}`;

const ahead = `#version 300 es
precision highp float;
uniform sampler2D uImage, uClose, uPlaces;
uniform vec3 uTint, uDeep;
uniform vec4 uWindow;
uniform vec2 uFocus;
uniform float uTime, uMotion, uPointer, uNear, uCut, uFine;
in vec2 vPhoto;
in vec4 vShade;
in float vDepth;
out vec4 color;
${words}
vec3 toLight(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
vec3 toScreen(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }

// The close-up. Where the rim of the glass crosses the stream it has the whiskey once more without the rim, in a dark corner.
vec3 near(vec2 at, float soft) { return textureLod(uClose, (at - uWindow.xy) / uWindow.zw, uFine + soft).rgb; }
vec3 whiskey(vec2 at, float soft) {
  vec2 point = at * vec2(1900., 828.);
  if (abs(point.y - 234.) < 12. && point.x > 640. && point.x < 716.) return near(at + vec2(-210. / 1900., -190. / 828.), soft);
  if (uNear > .3) return near(at, soft);
  vec3 whole = texture(uImage, at).rgb;
  return uNear > 0. ? mix(whole, near(at, soft), uNear / .3) : whole;
}
// Two copies of it move on side by side, and each jumps back while only the other one shows. All of a current takes its turns
// in the same time, or it would tear.
vec3 runs(vec2 at, vec2 way, float turn, float soft) {
  float one = fract(turn), two = fract(turn + .5);
  return mix(whiskey(at - way * (one - .5), soft), whiskey(at - way * (two - .5), soft), abs(one * 2. - 1.));
}
void main() {
  vec2 at = vec2(vPhoto.x, 1. - vPhoto.y), point = at * vec2(1900., 828.);
  vec4 here = texture(uPlaces, at);
  float whole = uCut > 0. ? min(1., here.a * 2.) : 1.;
  if (whole < .004) discard;
  // The lens is sharp at one distance and loses the edges.
  float soft = uNear * (1.6 * smoothstep(60., 330., abs(vDepth - 85.)) + 1.3 * smoothstep(110., 420., distance(point, uFocus)));
  float close = 0.;
  if (uNear > 0.) {
    vec2 inside = min(point - uWindow.xy * vec2(1900., 828.), (uWindow.xy + uWindow.zw) * vec2(1900., 828.) - point);
    close = min(1., uNear / .3) * smoothstep(0., 24., min(inside.x, point.y > 700. ? inside.y : 99.));
  }
  vec3 seen = vec3(0.);
  if (close < 1.) seen = texture(uImage, at).rgb * (1. - close);
  if (close > 0.) seen += near(at, soft) * close;

  if (here.r * uMotion > .004) {
    vec2 far = (here.gb * 2. - 1.) * 48., way = far / vec2(1900., 828.);
    float falls = smoothstep(20., 32., length(far)), start = .3 * sin(point.x * .05 + 2. * sin(point.y * .03));
    vec3 moved = vec3(0.);
    if (falls > 0.) moved += falls * runs(at, way, uTime / .5 + start, soft);
    if (falls < 1.) moved += (1. - falls) * runs(at, way, uTime / 1.25 + start, soft);
    // The rim stands still in front of it.
    float pinned = (1. - smoothstep(3.4, 7., abs(point.y - 232.5))) * step(point.x, 716.) * step(640., point.x);
    seen = mix(seen, moved, here.r * uMotion * (1. - pinned));
  }
  float height = clamp((vPhoto.y - .38) / .54, 0., 1.), middle = .319 + .073 * mix(height, height * height, .37);
  float stream = (1. - smoothstep(.006, .019, abs(vPhoto.x - middle))) * smoothstep(.37, .40, vPhoto.y) * (1. - smoothstep(.894, .925, vPhoto.y));
  float glass = smoothstep(.236, .252, vPhoto.x) * (1. - smoothstep(.461, .475, vPhoto.x)) * smoothstep(.14, .185, vPhoto.y) * (1. - smoothstep(.454, .497, vPhoto.y));
  float wet = max(glass, stream);
  seen = (seen + .055) * mix(uTint, uDeep, wet) - .055;
  if (wet * uMotion > 0.) {
    float glint = uMotion * wet * pow(.5 + .5 * sin(vPhoto.x * 66. - vPhoto.y * 34. + uTime * 1.4 + uPointer * .75), 7.);
    vec3 light = toLight(max(seen, 0.));
    seen = toScreen(light + vec3(.068, .031, .009) * glint * smoothstep(.05, .65, light.r));
  }
  // Through the empty glass one sees what lies behind. At the end that is already in the photograph.
  float clear = .75 * smoothstep(0., .6, uNear) * max(0., here.a * 2. - 1.);
  color = vec4((seen * vShade.a * shadow() + vShade.rgb) * whole, whole * (1. - clear));
}`;

async function picture(name) {
  const image = new Image();
  image.src = new URL(`./assets/${name}.webp`, import.meta.url);
  await image.decode();
  return image;
}

export async function loadFlight(small) {
  const images = await Promise.all([small ? 'order-pour-close-small' : 'order-pour-close', 'order-pour-behind', 'order-pour-maps'].map(picture));
  let at = 1, speed = 0;        // 0 at the bottle, 1 at rest in front of the glass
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
  // the photograph that the page shows. middle: the place of the page to which the way begins, as shares of that part.
  function look({ wide, high, anchor, middle }) {
    const { x, y, zoom, side, up } = place(at), far = FAR / zoom, [endX, endY] = WAY.at(-1).slice(1), end = ease((at - .42) / .58);
    const from = [((middle[0] - anchor) * wide + anchor) * WIDE, ((middle[1] - .5) * high + .5) * HIGH];
    const eye = [x + far * side, y - far * up], goal = [from[0] + (endX - from[0]) * end, from[1] + (endY - from[1]) * end];
    const size = [2 / wide / WIDE, -2 / high / HIGH], move = [2 * (anchor - .5 - anchor / wide), 1 / high];
    const [across, down] = [0, 1].map(k => size[k] * (goal[k] - ([x, y][k] - eye[k]) * zoom) + move[k]);
    return [size[0] * zoom, 0, 0, 0, 0, size[1] * zoom, 0, 0, -across / far, -down / far, 0, -1 / far,
      across - size[0] * eye[0] * zoom, down - size[1] * eye[1] * zoom, 0, 1];
  }

  return {
    get at() { return at; },
    get moves() { return speed !== 0; },
    get pours() { return programs[1]; },
    jump(to) { [at, speed] = [to, 0]; },
    // Moves on for some seconds towards a place on the way, in small steps, or a slow computer would shoot past it.
    move(goal, time) {
      for (let rest = time; rest > 0; rest -= .01) {
        const step = Math.min(rest, .01);
        speed = clamp(speed + ((goal - at) * PULL - 2 * speed) * PULL * step, -LONGEST, LONGEST);
        at += speed * step;
      }
      if (Math.abs(goal - at) < .002 && Math.abs(speed) < .02) [at, speed] = [goal, 0];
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
        const units = { uImage: 0, uShade: 1, uClose: 2, uBehind: 3, uMaps: 4, uPlaces: 5 };
        for (const [name, unit] of Object.entries(units)) if (one.at[name]) gl.uniform1i(one.at[name], unit);
        if (one.at.uWindow) gl.uniform4f(one.at.uWindow, WINDOW[0] / WIDE, WINDOW[1] / HIGH, WINDOW[2] / WIDE, WINDOW[3] / HIGH);
        gl.drawArrays(gl.TRIANGLES, 0, 3);   // three corners in one place, because the first use of a program takes long
      };
      const hold = (unit, small) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      };
      for (const [i, image] of images.entries()) {
        for (let tries = 0; ; tries++) {
          if (await isGone() || tries > 50) return false;
          if (tries) gl.activeTexture(gl.TEXTURE2 + i);
          else hold(2 + i, i < 2);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
          if (!refused(gl)) break;
          await new Promise(done => setTimeout(done, 60));
        }
        if (i < 2) gl.generateMipmap(gl.TEXTURE_2D);
      }
      if (await isGone()) return false;
      nets = [
        weave([0, 0, WIDE, HIGH], 26, back, () => true),
        weave([428, 0, 1250, 738], 14, front, (x, y, step) => y + step > 216 ? x < 944 : x > 634 && (y < 118 || x < 766)),
      ];
      mine.forEach(ready);
      // The five parts go into one picture.
      const box = [...gl.getParameter(gl.VIEWPORT)], buffer = gl.createFramebuffer(), places = images[2];
      hold(5);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, places.naturalWidth, places.naturalHeight / 3, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0);
      gl.viewport(0, 0, places.naturalWidth, places.naturalHeight / 3);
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
    tell(names, dots) {
      const { x, y, zoom } = place(at);
      const near = at < 1 ? ease((zoom - 1.05) / 1.3) : 0;
      gl.uniform1f(names.uNear, near);
      gl.uniform2f(names.uWords, innerWidth > 720 ? .82 * near : 0, gl.canvas.width);
      if (!names.uWindow) return;
      gl.uniform1f(names.uCut, Number(at < 1));
      gl.uniform2f(names.uFocus, x, y);
      gl.uniform1f(names.uFine, Math.max(0, Math.log2(images[0].naturalWidth / WINDOW[2] / dots / zoom)));
    },
    look,
    // Draws both layers with paint(program, net).
    draw(paint) {
      paint(programs[0], nets[0]);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      paint(programs[1], nets[1]);
      gl.disable(gl.BLEND);
    },
  };
}
