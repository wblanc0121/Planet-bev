// The camera's way through the pour: it begins close up at the mouth of the bottle, rides down with the whiskey, and flies out
// to where the glass stands beside the order form. All of it is the photograph, cut into two layers: glass, stream and bottle
// in front, the bar and the shelves far behind. How the pictures were made: art/pour.
import { picture, SIDE, translated, whiskey } from './orbit.js';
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

// Beside or above the order form stand words. While something bright flies past below them, it is darker there. The grain is
// that of a film, and holds the soft close-up and the sharp page together.
const film = `
uniform vec4 uWords;
uniform vec2 uSize, uGrain;
uniform float uNear;
vec3 expose(vec3 seen, vec4 shade) {
  if (uWords.x > 0.) {
    vec2 at = gl_FragCoord.xy / uSize;
    shade.a *= 1. - uWords.x * (1. - smoothstep(uWords.y - .05, uWords.y + .1, uWords.z > 0. ? 1. - at.y : at.x));
  }
  if (uNear > 0.) seen += (textureLod(uWaves, gl_FragCoord.xy / ${SIDE}. + uGrain, 0.).a - .5) * .045 * min(1., uNear * 2.);
  return seen * shade.a + shade.rgb;
}`;

const behind = `#version 300 es
precision highp float;
uniform sampler2D uImage, uBehind, uPlaces, uWaves;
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
uniform sampler2D uImage, uClose;
uniform vec4 uWindow;
uniform vec2 uFocus;
uniform float uCut, uFine;
in vec2 vPhoto;
in vec4 vShade;
in float vDepth;
out vec4 color;
${whiskey}
${film}
void main() {
  vec2 at = vec2(vPhoto.x, 1. - vPhoto.y), point = at * vec2(1900., 828.);
  vec4 here = texture(uPlaces, at);
  float whole = uCut > 0. ? here.a : 1.;
  if (whole < .004) discard;
  vec3 bent = ripples(at, here.rg);
  vec2 from = at + bent.xy;

  // The lens is sharp at one distance and loses a little towards the edges.
  float soft = 0., close = 0.;
  if (uNear > 0.) {
    soft = uNear * (1.4 * smoothstep(80., 330., abs(vDepth - 85.)) + .7 * smoothstep(170., 460., distance(point, uFocus)));
    vec2 inside = min(point - uWindow.xy * vec2(1900., 828.), (uWindow.xy + uWindow.zw) * vec2(1900., 828.) - point);
    close = min(1., uNear / .3) * smoothstep(0., 24., min(inside.x, point.y > 700. ? inside.y : 99.));
  }
  vec3 seen = vec3(0.);
  if (close < 1.) seen = textureLod(uImage, from, 0.).rgb * (1. - close);
  if (close > 0.) seen += textureLod(uClose, (from - uWindow.xy) / uWindow.zw, uFine + soft).rgb * close;
  seen = shine(seen, bent.z);
  // In the empty glass and at the edges one sees what lies behind. At the end that is already in the photograph.
  color = vec4(expose(seen, vShade) * whole, whole * (1. - .8 * here.b * smoothstep(0., .5, uNear)));
}`;

export async function loadFlight(small) {
  const images = await Promise.all([small ? 'order-pour-close-small' : 'order-pour-close', 'order-pour-behind'].map(picture));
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
      const mine = [behind, ahead].map(translate);
      await translated(gl, mine.map(one => one.program));
      const ready = one => {
        if (!gl.getProgramParameter(one.program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(one.program));
        const count = gl.getProgramParameter(one.program, gl.ACTIVE_UNIFORMS);
        one.at = Object.fromEntries(Array.from({ length: count }, (_, k) => gl.getActiveUniform(one.program, k).name)
          .map(name => [name, gl.getUniformLocation(one.program, name)]));
        gl.useProgram(one.program);
        const units = { uImage: 0, uShade: 1, uClose: 2, uBehind: 3, uPlaces: 5, uWaves: 6 };   // orbit.js has filled the others
        for (const [name, unit] of Object.entries(units)) if (one.at[name]) gl.uniform1i(one.at[name], unit);
        if (one.at.uWindow) gl.uniform4f(one.at.uWindow, WINDOW[0] / WIDE, WINDOW[1] / HIGH, WINDOW[2] / WIDE, WINDOW[3] / HIGH);
        gl.drawArrays(gl.TRIANGLES, 0, 3);   // three corners in one place, because the first use of a program takes long
      };
      for (const [i, image] of images.entries()) {
        for (let tries = 0; ; tries++) {
          if (await isGone() || tries > 50) return false;
          gl.activeTexture(gl.TEXTURE2 + i);
          if (!tries) {
            gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
            for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, i ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
          }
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
      gl.uniform1f(names.uFine, Math.max(0, Math.log2(images[0].width / WINDOW[2] / dots / zoom)));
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
