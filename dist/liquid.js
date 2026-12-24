// One canvas draws all three planets, and how one turns into the next.
import { between, calm } from './voyage.js';
import { inside, outside, slopes, unpack, vertexBall } from './bloom.glsl.js';

const vertexSource = `
  attribute vec2 aPosition;
  varying vec2 vScreen;
  void main() {
    vScreen = aPosition * .5 + .5;
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }`;

const fragmentSource = `
  precision highp float;
  varying vec2 vScreen;
  uniform sampler2D uBefore;   // the planet that fades out
  uniform sampler2D uAfter;    // the planet that fades in
  uniform float uFrom;         // 0: whiskey to beer, 1: beer to wine
  uniform float uFade;         // 0: only the first, 1: only the second. Between them a plain fade, until the stirred glass is here
  uniform vec2 uTimes;         // seconds since each of the two came into view
  uniform vec2 uCover;
  uniform vec2 uAnchor;
  uniform vec2 uPointer;
  uniform float uScroll;
  uniform float uPointerWake;
  uniform float uMobile;
  float fizz(vec2 p,float rate,float time){
    p.y -= time*rate;
    vec2 cell=floor(p);
    float noise=fract(sin(dot(cell,vec2(41.7,289.2)))*1247.3);
    vec2 d=fract(p)-vec2(.3+.4*noise+.09*sin(time*2.+cell.y),.5);
    float r=length(d);
    float size=.045+.09*noise;
    return step(.62,noise)*(.9-smoothstep(.0,.024,abs(r-size))*.9)*(.6+d.y*3.);
  }
  vec3 planet(sampler2D artwork, float kind, float time, vec2 uv, vec2 q) {
    vec3 base = texture2D(artwork, uv).rgb, color = base;
    float amber = smoothstep(.09,.55,base.r) * smoothstep(.02,.28,base.r-base.b);
    float region = mix(smoothstep(.28,.57,uv.x), 1.0-smoothstep(.50,.64,uv.y), uMobile);
    float weight = amber * region;
    float r=length(q);
    float mask=1.-smoothstep(.33,.44,r);
    float phase=time*1.7+uScroll*16.;
    // Only light liquid moves. The dark around it, most of the picture, needs none of this.
    if (weight > .002) {
      float wake = 0.;
      if (uPointerWake > 0.) {
        float distanceToPointer = length((vScreen - uPointer) * vec2(1.2,1.0));
        wake = sin(distanceToPointer * 57.0 - time * 8.0) * exp(-distanceToPointer * 5.2) * uPointerWake;
      }
      float flow = sin(uv.x * 38.0 - uv.y * 52.0 - time * 1.8 + uScroll * 5.0);
      float refraction = cos(uv.x * 51.0 + uv.y * 39.0 + time * 1.12 - uScroll * 3.5);
      vec2 displacement = vec2(flow * .0024 + wake * .008, refraction * .0034 + wake * .013);
      if(kind>1.5){
        float turn=mask*(.085*sin(phase-r*15.)+.16*sin(.72*phase));
        displacement+=vec2(-q.y,q.x)*turn;
      }else if(kind<.5){
        displacement.y+=.009*mask*sin(phase*1.5+q.x*19.+q.y*7.);
      }
      color = texture2D(artwork, uv + weight * displacement).rgb;
      float glint = .5 + .5 * sin(uv.x * 12.0 - uv.y * 18.0 - time * .92 + uScroll * 2.0);
      glint *= glint; glint *= glint; glint *= glint;
      color += vec3(.16,.077,.023) * (glint * .33 + wake * .39) * weight;
    }
    if(kind>.5 && kind<1.5 && mask>0.){
      float bubbles=fizz(q*15.,1.2,time)+.6*fizz(q*28.,2.9,time);
      color+=vec3(1.,.9,.54)*bubbles*mask;
    }
    float line=abs(q.y-.39*q.x), rim=max(0.,1.-abs(r-.408)*40.)*step(.002,weight);
    if(line<.18 || rim>0.){
      float wave=.5+.5*cos(q.x*6.-phase*1.7), sweep=wave*wave;
      sweep*=sweep; sweep*=sweep*wave*wave;
      color+=base*exp(-line*32.)*sweep*.95;
      color+=vec3(.95,.6,.36)*rim*rim*rim*sweep*weight;
    }
    return min(color, 1.);
  }

  void main() {
    vec2 uv = (vScreen - uAnchor) * uCover + uAnchor;
    vec2 center = mix(vec2(.68,.50),vec2(.5,.5),uMobile);
    vec2 q=(uv-center)*vec2(mix(1.78,1.,uMobile),1.);
    vec3 color = vec3(0.);
    if (uFade < 1.) color += (1. - uFade) * planet(uBefore, uFrom, uTimes.x, uv, q);
    if (uFade > 0.) color += uFade * planet(uAfter, uFrom + 1., uTimes.y, uv, q);
    gl_FragColor = vec4(color, 1.);
  }`;

// The middle and the radius of each planet, measured from its edge: share of the width, of the height from below, of the height.
const discs = {
  wide: [[.6787, .5058, .4087], [.6762, .5066, .4067], [.6760, .5024, .4107]],
  tall: [[.4996, .5052, .4093], [.4995, .5063, .4073], [.4992, .5021, .4112]],
};
// Dark, middle and bright tone of each liquid, and between them of what two become where they touch: honey, then crimson.
const tones = [
  [[.07, .008, .002], [.62, .13, .008], [1., .56, .16]],
  [[.32, .06, 0.], [1.05, .38, .01], [1., .74, .32]],
  [[.36, .13, 0.], [1.12, .62, 0.], [1., .92, .46]],
  [[.32, .015, 0.], [1.1, .24, 0.], [1., .60, .22]],
  [[.07, 0., .012], [.55, 0., .055], [1., .17, .20]],
];
// The planet is drawn as a fan of triangles, everything else as a frame around it.
const STEPS = 64, circle = Array.from({ length: STEPS + 1 }, (_, i) => [Math.cos(i * 2 * Math.PI / STEPS), Math.sin(i * 2 * Math.PI / STEPS)]);
const corners = new Float32Array([-1, -1, 3, -1, -1, 3, 0, 0, ...circle.flat(), ...circle.flatMap(([x, y]) => [x, y, 8 * x, 8 * y])]);

export function startPlanets({ visual, canvas, images, moving }) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;

  const pointer = { x: .75, y: .48 };
  let lastPointer = 0;
  let scroll = 0;
  let from = 0;
  let fade = 0;
  let visible = true;
  let held = false;     // the drink guide lies over the planets
  let frame = 0;
  let state;
  let stir = null;      // what draws the change, once the stirred glass is here
  let planets;
  let view;
  const glass = new Image();
  const since = images.map(() => performance.now());
  const shown = [true, true, true];

  // The share of the full resolution in use now, and the share that fades use on this device.
  let size = 1;
  let fadeSize = 1;
  let gaps = [];
  let lastFrame = 0;
  let lastScroll = 0;
  let lastDrawn = 0;

  // Nothing here waits for the translation, so the browser can do it beside the page.
  function build(vertex, fragment) {
    const program = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      return shader;
    });
    gl.bindAttribLocation(program, 0, 'aPosition');
    gl.linkProgram(program);
    return { program, shaders, places: null };
  }

  // Uses the program, and hands it whatever it knows of these values.
  function use(part, values) {
    if (!part.places) {
      if (!gl.getProgramParameter(part.program, gl.LINK_STATUS)) {
        throw new Error(part.shaders.map(shader => gl.getShaderInfoLog(shader)).join() + gl.getProgramInfoLog(part.program));
      }
      part.places = {};
      for (let i = gl.getProgramParameter(part.program, gl.ACTIVE_UNIFORMS); i--;) {
        const { name, type } = gl.getActiveUniform(part.program, i);
        part.places[name.replace('[0]', '')] = { place: gl.getUniformLocation(part.program, name), type };
      }
      for (const shader of part.shaders) gl.deleteShader(shader);
    }
    gl.useProgram(part.program);
    for (const [name, value] of Object.entries(values)) {
      const { place, type } = part.places[name] || {};
      if (!place) continue;
      if (type === gl.SAMPLER_2D) gl.uniform1i(place, value);
      else if (value.length) gl[`uniform${value[0].length || value.length}fv`](place, value.flat());
      else gl.uniform1f(place, value);
    }
  }

  function createTexture() {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const parameter of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
      gl.texParameteri(gl.TEXTURE_2D, parameter, gl.CLAMP_TO_EDGE);
    }
    for (const parameter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) {
      gl.texParameteri(gl.TEXTURE_2D, parameter, gl.LINEAR);
    }
    return texture;
  }

  function prepare() {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    planets = [...images, glass].map(() => ({ texture: createTexture(), uploaded: '', tries: 0 }));
    state = build(vertexSource, fragmentSource);
    use(state, { uBefore: 0, uAfter: 1 });
    if (glass.naturalWidth) fillGlass();
  }

  function upload(planet, image, format = gl.RGB) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, planet.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, format, gl.UNSIGNED_BYTE, image);
    // WebKit refuses a picture that it is decoding at this moment. The page keeps its still one until a later try works.
    const refused = gl.getError() === gl.INVALID_VALUE;
    planet.uploaded = refused ? '' : image.currentSrc;
    return !refused || planet.tries++ >= 50;
  }

  // Draws something once, into a picture of its own that stays in this place.
  function drawInto(place, part, width, height, types) {
    use(part, { uGlass: 0 });
    const texture = createTexture(), target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    for (const type of types) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, type, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) break;
    }
    gl.viewport(0, 0, width, height);
    gl.bindTexture(gl.TEXTURE_2D, planets[3].texture);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // From here on, drawings go to the page again.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(target);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.activeTexture(place);
    gl.bindTexture(gl.TEXTURE_2D, texture);
  }

  // The stirred glass comes last, when the first planet already moves, and only while nobody is on the way.
  async function fillGlass() {
    const mine = state;
    if (!mine || !gl.getExtension('OES_standard_derivatives')) return;
    try {
      const parts = [[vertexBall, inside], [vertexBall, outside], [vertexSource, unpack], [vertexSource, slopes]].map(both => build(...both));
      const [ball, space, tiles, dye] = parts;
      // Asking for a program too early would hold up the page, and so would its first drawing, which is why draw() makes one unseen.
      const parallel = gl.getExtension('KHR_parallel_shader_compile');
      const translated = ({ program }) => !parallel || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR);
      do {
        await calm();
        if (state !== mine) return;
      } while (!parts.every(translated) || !upload(planets[3], glass, gl.LUMINANCE));
      if (!planets[3].uploaded) return;
      // Finer steps than a byte has, where the device can draw them.
      const fine = gl.getExtension('OES_texture_half_float_linear') && gl.getExtension('EXT_color_buffer_half_float') && gl.getExtension('OES_texture_half_float');
      // Each step has a calm moment of its own.
      for (const step of [
        () => drawInto(gl.TEXTURE2, dye, 1024, 512, [gl.UNSIGNED_BYTE]),
        () => drawInto(gl.TEXTURE3, tiles, 1280, 1280, fine ? [fine.HALF_FLOAT_OES, gl.UNSIGNED_BYTE] : [gl.UNSIGNED_BYTE]),
        () => gl.deleteTexture(planets[3].texture),
        () => use(ball, { uBefore: 0, uAfter: 1, uDye: 2, uFlow: 3 }),
        () => use(space, { uBefore: 0, uAfter: 1, uDye: 2 }),
      ]) {
        await calm();
        if (state !== mine) return;
        step();
      }
      stir = { ball, space, since: performance.now(), tried: false };
      visual.classList.add('has-swirl');   // the checks wait for it
      schedule();
    } catch (error) {
      console.warn('The planets fade into each other without a swirl.', error);
    }
  }

  function syncImages() {
    if (!state) return;
    images.forEach((image, index) => {
      const planet = planets[index];
      // A phone turned sideways loads the wide picture. Until it is here the page's still picture stands in, or the upright one is pulled into an egg.
      if (!image.complete) planet.uploaded = '';
      if (!image.complete || !image.naturalWidth || planet.uploaded === image.currentSrc) return;
      if (!upload(planet, image)) setTimeout(syncImages, 60);
    });
    // All three pictures have the same shape.
    const ready = images.find(image => image.naturalWidth);
    if (ready) {
      const mobile = matchMedia('(max-width: 650px)').matches;
      const ratio = canvas.clientWidth / canvas.clientHeight;
      const imageRatio = ready.naturalWidth / ready.naturalHeight;
      view = {
        uCover: [Math.min(1, ratio / imageRatio), Math.min(1, imageRatio / ratio)],
        uAnchor: [.5, mobile ? .43 : .5],
        uMobile: Number(mobile),
        uAspect: imageRatio,
        discs: mobile ? discs.tall : discs.wide,
      };
    }
    schedule();
  }

  function resize() {
    if (!state) return;
    const scale = Math.min(devicePixelRatio || 1, 1.2, 1500 / (canvas.clientWidth || 1)) * size;
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    syncImages();
  }

  // Where fades run slowly, draw the next ones with fewer pixels. Planets at rest always stay sharp.
  function pace(now, still) {
    const gap = now - lastFrame;
    lastFrame = now;
    const fading = fade > 0 && fade < 1;
    // A gap of 400 or more is a pause, not a slow frame.
    if (fading && gap < 400 && gaps.push(gap - (still ? 70 : 0)) === 24) {
      const manyLate = gaps.sort((a, b) => a - b)[17] > 20;
      if (manyLate) fadeSize = Math.max(.7, fadeSize * .85);
      gaps = [];
    }
    const next = fading ? fadeSize : 1;
    if (next !== size) {
      size = next;
      resize();
    }
  }

  function draw(now) {
    frame = 0;
    // Where nobody scrolls, 30 pictures a second are enough, and for the slow drift in the middle of a change 16.
    const still = now - lastScroll > 250;
    if (still && now - lastDrawn < (fade % 1 ? 60 : 30)) return schedule();
    const [before, after] = [planets[from], planets[from + 1]];
    // Until a picture has arrived, the page shows its own still pictures.
    if (fade < 1 && !before.uploaded || fade > 0 && !after.uploaded) {
      visual.classList.remove('has-liquid');
      return;
    }
    lastDrawn = now;
    pace(now, still);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, before.texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, after.texture);
    // The swirl begins and ends as the planet at rest. Where it arrives late, it comes in over the plain fade.
    const here = stir ? between(now - stir.since, 0, 600) : 0;
    const show = here * between(Math.min(fade, 1 - fade), 0, .07);
    const shared = { uFrom: from, uFade: fade, ...view };
    if (show < 1) {
      use(state, {
        ...shared,
        uFade: here < 1 ? fade : Math.round(fade),
        uTimes: [(now - since[from]) / 1000, (now - since[from + 1]) / 1000],
        uScroll: scroll,
        uPointer: [pointer.x, pointer.y],
        uPointerWake: lastPointer && now - lastPointer < 3000 ? Math.exp(-(now - lastPointer) / 470) : 0,
      });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (show > 0 || stir && !stir.tried) {
      stir.tried = true;
      const [one, two] = view.discs.slice(from);
      if (show < 1) gl.enable(gl.BLEND);
      for (const [part, shape, first, count] of [[stir.space, gl.TRIANGLE_STRIP, STEPS + 5, 2 * STEPS + 2], [stir.ball, gl.TRIANGLE_FAN, 3, STEPS + 2]]) {
        use(part, {
          ...shared,
          uShow: show,
          uDiscs: [one, two],
          uDisc: one.map((value, i) => value + (two[i] - value) * fade),
          uTones: tones.slice(2 * from, 2 * from + 3).flat(),
          uTime: now / 1000,
        });
        gl.drawArrays(shape, first, count);
      }
      gl.disable(gl.BLEND);
    }
    visual.classList.add('has-liquid');
    if (!glass.src) glass.src = './assets/planet-swirl.webp';
    schedule();
  }

  function schedule() {
    if (state && visible && moving && !held && !document.hidden && !frame) {
      frame = requestAnimationFrame(draw);
    }
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  for (const image of images) image.addEventListener('load', syncImages);
  glass.addEventListener('load', fillGlass);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    state = stir = null;
    visual.classList.remove('has-liquid', 'has-swirl');
    stop();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    prepare();
    resize();
  });
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) schedule();
    else stop();
  }).observe(canvas);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else schedule();
  });

  prepare();
  resize();
  return {
    setPointer(x, y) {
      pointer.x = (x + 1) * .5;
      pointer.y = (1 - y) * .5;
      lastPointer = performance.now();
    },
    // beer and wine say how far each has faded in, from 0 to 1.
    setScroll(progress, beer, wine) {
      if (scroll !== progress) lastScroll = performance.now();
      scroll = progress;
      from = Number(wine > 0);
      fade = wine || beer;
      [1 - beer, beer - wine, wine].forEach((weight, index) => {
        if (weight > 0 && !shown[index]) since[index] = performance.now();
        shown[index] = weight > 0;
      });
      schedule();
    },
    // At rest behind something, so that the browser works out the blur in front of them only once.
    hold(on) {
      held = on;
      if (held) stop();
      else schedule();
    },
    setMotion(enabled) {
      if (moving === enabled) return;
      moving = enabled;
      if (enabled) {
        since.fill(performance.now());
        schedule();
      } else {
        stop();
        visual.classList.remove('has-liquid');
      }
    },
  };
}
