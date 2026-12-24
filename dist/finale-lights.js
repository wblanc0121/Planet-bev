// Draws the shop at night with its lights on or off. The finished picture is the source: every light only
// takes its own share of the brightness away, so with all of them on the drawing equals the picture.
import { between, clamp, createLoop, refused } from './voyage.js';

// The two pictures: their edges in widths of the shop (roof line at 0), and how the planet sits in them.
const FRAMES = {
  tall: { edges: [-.5, -.86, .5, 1.2], planet: [0, -.11, .51, -.131] },
  wide: { edges: [-1.5, -.8, 1.5, 1.06], planet: [0, -.088, .4675, -.017] },
};
const vertex = `#version 300 es
  in vec2 aPoint;
  out highp vec2 vPoint;
  void main() {
    vPoint = vec2(aPoint.x, -aPoint.y) * .5 + .5;
    gl_Position = vec4(aPoint, 0., 1.);
  }`;
const fragment = `#version 300 es
  precision highp float;
  in vec2 vPoint;
  out vec4 color;
  uniform sampler2D uPicture, uShares;
  uniform vec4 uEdges, uPlanet;
  uniform vec4 uLevels; // sign, its light on the wall, room, life
  uniform vec2 uOpen;   // red and blue tubes
  uniform float uRun, uTime;

  vec4 picture(vec2 s) { return texture(uPicture, (s - uEdges.xy) / (uEdges.zw - uEdges.xy), -.6); }
  float share(float column, float row, vec2 at) { return texture(uShares, (vec2(column, row) + at) / vec2(4., 2.)).r; }

  // The planet lives as in the opening: its liquid sways, and a light runs round the ring.
  vec3 sky(vec2 s) {
    vec3 still = picture(s).rgb;
    vec2 along = vec2(cos(uPlanet.w), sin(uPlanet.w));
    vec2 p = (s - uPlanet.xy) / uPlanet.z;
    vec2 q = vec2(dot(p, along), dot(p, vec2(-along.y, along.x)) - .06);
    float amber = smoothstep(.09, .5, still.r) * smoothstep(.02, .26, still.r - still.b);
    vec2 orbit = q / vec2(1.52, .19);
    float ring = 1. - smoothstep(.12, .6, abs(length(orbit) - .95));
    vec2 sway = vec2(sin(q.x * 8.7 - q.y * 21. - uTime * 1.5) * .007, cos(q.x * 11.7 + q.y * 16. + uTime * .95) * .0055);
    sway = (sway.x * along + sway.y * vec2(-along.y, along.x)) * uPlanet.z * amber * uLevels.w;
    // The planet keeps its round edge, except where the ring runs in front of it.
    sway *= max(smoothstep(.02, .14, abs(length(p) - 1.)), ring * smoothstep(.02, .1, q.y));
    // Nothing is pulled in from behind the roof or from outside the picture.
    sway.y *= smoothstep(.004, .06, -s.y);
    sway.x *= smoothstep(0., .03, min(s.x - uEdges.x, uEdges.z - s.x));
    vec3 c = picture(s + sway).rgb;
    float sweep = pow(.5 + .5 * cos(atan(orbit.y, orbit.x) + uTime * .55), 12.);
    return c * (1. + .5 * ring * sweep * amber * uLevels.w);
  }

  void main() {
    vec2 s = mix(uEdges.xy, uEdges.zw, vPoint);
    if (s.y < 0.) { color = vec4(sky(s), 1.); return; }

    // Below the kerb the water moves a little, more so close to the eye.
    float near = max(0., s.y - .735);
    float wet = smoothstep(0., .03, near) * uLevels.w;
    vec2 ripple = vec2(sin(s.y * 210. - uTime * 1.3 + 3. * sin(s.x * 11. + uTime * .4)), .7 * sin(s.x * 47. + s.y * 160. + uTime * .9));
    vec2 at = s + ripple * wet * (.0006 + near * .006);
    vec3 c = picture(at).rgb;

    vec2 m = clamp(vec2(at.x + .5, at.y / 1.06), .002, .998);
    float lamp = share(0., 0., m), order = share(1., 0., m), spread = share(2., 0., m) * .5;
    float sign = share(3., 0., m), halo = share(0., 1., m), open = share(1., 1., m), room = share(2., 1., m);

    // A lamp snaps on a little too bright. Light that many lamps share comes up softly.
    float since = uRun - order;
    float single = 1. - smoothstep(.01, .06, spread);
    float lit = smoothstep(-1.8 * max(spread, .025), .03 + 1.8 * spread, since) * (1. + single * exp(-max(since, 0.) * 9.));
    lit *= 1. + .05 * uLevels.w * (.4 + .6 * single) * sin(uTime * 1.5 + order * 44.);
    float neon = c.b > c.r ? uOpen.y : uOpen.x;
    float all = lamp + sign + halo + open + room;
    float on = (lamp * lit + sign * uLevels.x + halo * uLevels.y + open * neon + (room + .02) * uLevels.z) / (all + .02);
    // With every light off the shop is a shade against the night, darkest behind the glass.
    float y = pow(dot(c, vec3(.2126, .7152, .0722)), 2.2);
    float dark = (.27 * min(y, .010) + .009 * y) / max(y, .00001) * (1. - .5 * room / (all + .02));
    // The next lamps in line catch a little of the light around them.
    dark += .05 * lamp * single * clamp(uRun, 0., 1.);
    // What no lamp reaches belongs to the planet and stays as it is.
    float side = abs(s.x), reach = smoothstep(.05, .30, all);
    float gain = mix(1., dark + (1. - dark) * on, reach * (1. - smoothstep(.5, .9, side)));

    // Wet stones glint one after another.
    vec2 grit = floor(vec2(s.x * 330., s.y * 620.));
    float seed = fract(sin(dot(grit, vec2(12.9898, 78.233))) * 43758.5453);
    gain *= 1. + wet * .25 * sin(uTime * (.5 + seed) + seed * 40.);

    c *= pow(gain, .4545);
    // Without light there is hardly any colour left.
    float grey = dot(c, vec3(.3, .6, .1));
    c = mix(vec3(.95, .97, 1.08) * grey, c, smoothstep(0., .3, gain));
    // The wide picture runs on past the photo. Unlit, both ends sink into the night.
    float end = step(1., uEdges.z) * smoothstep(.28, .52, side) * max(reach, smoothstep(.46, .5, side));
    color = vec4(mix(c, vec3(.0431, .0314, .0275), end * clamp(1. - on, 0., 1.)), 1.);
  }`;

// The show in seconds of its own time. It follows the scroll, but never faster than PACE.
const SHOW = 2.8, PACE = 1.6;
// The sign catches in uneven blinks, as such signs do.
const SIGN = [[.88, 0], [.89, .6], [.96, .5], [.97, .03], [1.1, .03], [1.11, .95], [1.19, .7], [1.2, .05], [1.36, .05], [1.37, .45], [1.42, .35], [1.43, 1.15], [1.7, 1]];
// Between these moments nothing stops halfway: a blinking sign or a half lit room goes on to its end.
const STEPS = [[.84, 1.46], [1.84, 2.16], [2.18, SHOW]];

function track(keys, t) {
  const next = keys.findIndex(key => t < key[0]);
  if (next === 0) return keys[0][1];
  if (next < 0) return keys.at(-1)[1];
  const [from, before] = keys[next - 1], [to, after] = keys[next];
  return before + (after - before) * (t - from) / (to - from);
}
function levels(t) {
  const sign = track(SIGN, t);
  return {
    run: 1.04 * clamp(t / .98) + between(t, .9, 1.7),
    sign,
    halo: Math.max(between(t, 1.46, 2), Math.min(sign, 1) * .16),
    red: t < 1.86 ? 0 : t < 1.93 ? .8 : t < 2 ? .15 : 1,
    blue: between(t, 2.06, 2.14),
    room: Math.max(t > 2.2 && t < 2.26 ? .35 : 0, between(t, 2.34, SHOW)),
  };
}

// calm waits for a moment in which a preparation disturbs nobody, near for the moment the pictures are needed.
export async function startLights(section, photo, calm, near) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;
  canvas.setAttribute('aria-hidden', 'true');
  const shares = new Image();

  let at = {}, drawn = '', ready = false, on = false;
  let shown = SHOW, goal = SHOW, life = 0, clock = 0, before = 0;
  let steady = true, slow = 0, tries = 0;

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  function texture(unit, image, format, kind, small) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, kind, gl.UNSIGNED_BYTE, image);
    if (small !== gl.LINEAR) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  function prepare() {
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.enable(gl.SCISSOR_TEST);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const point = gl.getAttribLocation(program, 'aPoint');
    gl.enableVertexAttribArray(point);
    gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);
    at = {};
    for (const name of ['uPicture', 'uShares', 'uEdges', 'uPlanet', 'uLevels', 'uOpen', 'uRun', 'uTime']) at[name] = gl.getUniformLocation(program, name);
    gl.uniform1i(at.uPicture, 0);
    gl.uniform1i(at.uShares, 1);
    for (const unit of [0, 1]) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    }
    // The first use of a program takes many times longer than every other one, even for a single dot. Empty pictures of the
    // same kind take the places of the real ones, otherwise WebKit translates it once more.
    dress(new ImageData(3, 3));
    spread(new ImageData(3, 3));
    drawn = '';
    gl.viewport(0, 0, 1, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function dress(picture) { texture(0, picture, gl.RGBA, gl.RGBA, gl.LINEAR_MIPMAP_LINEAR); }
  function spread(picture = shares) { texture(1, picture, gl.R8, gl.RED, gl.LINEAR); }

  function fit() {
    if (gl.isContextLost()) return;
    // Turned from upright to wide the page picks its other picture. Until that is here, the page shows it by itself.
    if (!photo.complete || !photo.naturalWidth) { hide(); return; }
    if (drawn !== photo.currentSrc) {
      drawn = photo.currentSrc;
      dress(photo);
      if (refused(gl) && tries++ < 50) {
        drawn = '';
        hide();
        setTimeout(fit, 60);
        return;
      }
    }
    const { edges, planet } = FRAMES[drawn.includes('tall') ? 'tall' : 'wide'];
    // The canvas has the same box as the picture, so both land on the same pixels in every browser.
    const box = photo.getBoundingClientRect(), outer = section.getBoundingClientRect();
    const full = Math.min(devicePixelRatio || 1, outer.width > 900 ? 1.5 : 2);
    const scale = steady ? full : Math.max(Math.min(full, 1), full * .7);
    canvas.width = Math.round(box.width * scale);
    canvas.height = Math.round(box.height * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    // What the section cuts off is not drawn.
    gl.scissor(0, Math.floor((box.bottom - outer.bottom) * scale), canvas.width, Math.ceil(outer.height * scale) + 1);
    gl.uniform4fv(at.uEdges, edges);
    gl.uniform4fv(at.uPlanet, planet);
    render();
  }
  function render() {
    const { run, sign, halo, red, blue, room } = levels(shown);
    const hum = 1 - .06 * life * Math.max(0, Math.sin(clock * 23) * Math.sin(clock * 3.1) * Math.sin(clock * .7));
    gl.uniform1f(at.uRun, run);
    gl.uniform4f(at.uLevels, sign, halo, room, life);
    gl.uniform2f(at.uOpen, red * hum, blue * hum);
    gl.uniform1f(at.uTime, clock);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function hide() {
    ready = false;
    life = 0;
    section.classList.remove('has-lights');
  }
  // The canvas takes over only where nobody sees a jump: out of sight, or while everything is lit.
  function show() {
    if (ready || !on || !drawn || gl.isContextLost()) return;
    const { top, bottom } = section.getBoundingClientRect();
    if (goal < SHOW && top < innerHeight && bottom > 0) return;
    ready = true;
    shown = goal;
    render();
    section.classList.add('has-lights');
  }

  function draw(step, now) {
    if (gl.isContextLost()) return false;
    show();
    if (!ready) return;
    // Real time, so the show takes as long on a slow phone as on a fast one.
    const passed = before ? Math.min(now - before, .5) : 0;
    // Once everything stands, half the frames are enough.
    if (shown === goal && passed && passed < .03) return;
    before = now;
    clock += passed;
    life = Math.min(1, life + passed / 1.5);
    shown += clamp(goal - shown, -PACE * passed, PACE * passed);
    // A device that cannot keep up gets fewer pixels, not a slower show.
    slow = passed > .055 ? slow + 1 : Math.max(0, slow - 1);
    if (steady && slow > 24) { steady = false; fit(); } else render();
  }

  await calm();
  prepare();
  await near;
  shares.src = './assets/finale-lights.webp';
  photo.loading = 'eager';
  await Promise.all([shares.decode(), photo.complete && photo.naturalWidth ? null : new Promise((done, fail) => {
    photo.addEventListener('load', done, { once: true });
    photo.addEventListener('error', fail, { once: true });
  })]);
  await calm();
  if (gl.isContextLost()) return null;
  spread();
  for (let again = 0; refused(gl) && again < 50; again++) {
    await new Promise(done => setTimeout(done, 60));
    spread();
  }
  photo.closest('picture').after(canvas);
  const loop = createLoop(canvas, draw);
  photo.addEventListener('load', fit);
  new ResizeObserver(fit).observe(section);
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); hide(); });
  canvas.addEventListener('webglcontextrestored', () => { prepare(); spread(); fit(); loop.queue(); });
  fit();

  return {
    // 0 is the dark shop, 1 has every light on.
    aim(share) {
      const t = share * SHOW;
      goal = STEPS.find(([from, to]) => t > from && t < to)?.[1] ?? t;
      if (!loop.visible) shown = goal;
      show();
      loop.queue();
    },
    run(next) {
      on = next;
      before = 0;
      if (on) show();
      else hide();
      loop.run(on);
    },
  };
}
