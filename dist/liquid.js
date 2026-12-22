// One canvas draws all three planets and the fade from one to the next.
import { bloom } from './bloom.glsl.js';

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
  uniform float uFade;         // 0: only the first, 1: only the second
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
  ${bloom}
  vec3 planet(sampler2D artwork, float kind, float time, vec2 uv, vec2 q) {
    vec3 base = texture2D(artwork, uv).rgb;
    float amber = smoothstep(.09,.55,base.r) * smoothstep(.02,.28,base.r-base.b);
    float region = mix(smoothstep(.28,.57,uv.x), 1.0-smoothstep(.50,.64,uv.y), uMobile);
    float weight = amber * region;
    vec2 pointerDistance = vScreen - uPointer;
    float distanceToPointer = length(pointerDistance * vec2(1.2,1.0));
    float wake = sin(distanceToPointer * 57.0 - time * 8.0) * exp(-distanceToPointer * 5.2) * uPointerWake;
    float flow = sin(uv.x * 38.0 - uv.y * 52.0 - time * 1.8 + uScroll * 5.0);
    float refraction = cos(uv.x * 51.0 + uv.y * 39.0 + time * 1.12 - uScroll * 3.5);
    vec2 displacement = vec2(flow * .0024 + wake * .008, refraction * .0034 + wake * .013);
    float r=length(q);
    float mask=1.-smoothstep(.33,.44,r);
    float phase=time*1.7+uScroll*16.;
    if(kind>1.5){
      float turn=mask*(.085*sin(phase-r*15.)+.16*sin(.72*phase));
      displacement+=vec2(-q.y,q.x)*turn;
    }else if(kind<.5){
      displacement.y+=.009*mask*sin(phase*1.5+q.x*19.+q.y*7.);
    }
    vec3 color = texture2D(artwork, uv + weight * displacement).rgb;
    if(kind>.5 && kind<1.5){
      float bubbles=fizz(q*15.,1.2,time)+.6*fizz(q*28.,2.9,time);
      color+=vec3(1.,.9,.54)*bubbles*mask;
    }
    // A tilted liquid ring turns around the globe. It stays near the planet,
    // so the painted splash and the headline keep their places.
    float spin=time*.62+uScroll*.25;
    vec2 ringQ=vec2(q.x,q.y/.78);
    float rr=length(ringQ);
    float ang=atan(ringQ.y,ringQ.x);
    float ringR=.52;
    float gap=(rr-ringR)*14.;
    float band=exp(-gap*gap);
    float lap=ang-spin;
    float ridges=.7+.3*sin(lap*3.);
    float crest=pow(max(0.,cos(lap)),4.);
    float crestB=pow(max(0.,cos(lap+3.1416)),6.)*.35;
    float front=smoothstep(-.2,.28,q.y);
    float behindGlass=(1.-smoothstep(.34,.42,r))*(1.-front);
    float seen=1.-behindGlass;
    vec3 metal=mix(vec3(1.,.84,.48),mix(vec3(1.,.94,.66),vec3(.84,.18,.26),clamp(kind-1.,0.,1.)),clamp(kind,0.,1.));
    color+=metal*band*ridges*(.34+.9*crest+.5*crestB)*seen*.62;
    float drops=0.;
    for(int i=0;i<3;i++){
      float a=spin+float(i)*2.0944;
      vec2 p=vec2(cos(a),sin(a)*.78)*ringR;
      vec2 d=q-p;
      drops+=exp(-dot(d,d)/.0034);
    }
    color+=mix(metal,vec3(1.,.98,.9),.55)*min(drops,1.2)*seen*.7;
    float painted=exp(-abs(q.y-.39*q.x)*22.);
    float sweep=pow(.5+.5*cos(lap*1.2),3.);
    color+=base*painted*sweep*.36;
    float glint = pow(.5 + .5 * sin(uv.x * 12.0 - uv.y * 18.0 - time * .92 + uScroll * 2.0), 8.0);
    color += vec3(.16,.077,.023) * (glint * .33 + wake * .39) * weight;
    return min(color, 1.);
  }

  void main() {
    vec2 uv = (vScreen - uAnchor) * uCover + uAnchor;
    vec2 center = mix(vec2(.68,.50),vec2(.5,.5),uMobile);
    vec2 q=(uv-center)*vec2(mix(1.78,1.,uMobile),1.);
    vec3 color = vec3(0.);
    if (uFade < 1.) color += (1. - uFade) * planet(uBefore, uFrom, uTimes.x, uv, q);
    if (uFade > 0.) color += uFade * planet(uAfter, uFrom + 1., uTimes.y, uv, q);
    if (uFade > 0. && uFade < 1.) {
      b_pixel = uCover.y * vScreen.y / gl_FragCoord.y / .408;
      vec4 inside = bloom(q / .408, uFrom, uFade, uTimes.y);
      color = mix(color, inside.rgb, inside.a);
    }
    gl_FragColor = vec4(color, 1.);
  }`;

export function startPlanets({ visual, canvas, images, moving }) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;

  const pointer = { x: .75, y: .48 };
  let lastPointer = 0;
  let scroll = 0;
  let from = 0;
  let fade = 0;
  let visible = true;
  let frame = 0;
  let state;
  let planets;
  const since = images.map(() => performance.now());
  const shown = [true, true, true];

  // The share of the full resolution in use now, and the share that fades use on this device.
  let size = 1;
  let fadeSize = 1;
  let gaps = [];
  let lastFrame = 0;

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  function prepare() {
    const program = gl.createProgram();
    const vertex = compile(gl.VERTEX_SHADER, vertexSource);
    const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    gl.useProgram(program);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'aPosition');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    planets = images.map(() => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      for (const parameter of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
        gl.texParameteri(gl.TEXTURE_2D, parameter, gl.CLAMP_TO_EDGE);
      }
      for (const parameter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) {
        gl.texParameteri(gl.TEXTURE_2D, parameter, gl.LINEAR);
      }
      return { texture, uploaded: '' };
    });
    const names = ['uBefore', 'uAfter', 'uFrom', 'uFade', 'uTimes', 'uCover', 'uAnchor', 'uPointer', 'uScroll', 'uPointerWake', 'uMobile'];
    state = Object.fromEntries(names.map(name => [name, gl.getUniformLocation(program, name)]));
    gl.uniform1i(state.uBefore, 0);
    gl.uniform1i(state.uAfter, 1);
  }

  function syncImages() {
    if (!state) return;
    images.forEach((image, index) => {
      const planet = planets[index];
      if (!image.complete || !image.naturalWidth || planet.uploaded === image.currentSrc) return;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, planet.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
      planet.uploaded = image.currentSrc;
    });
    // All three pictures have the same shape.
    const ready = images.find(image => image.naturalWidth);
    if (ready) {
      const mobile = matchMedia('(max-width: 650px)').matches;
      const ratio = canvas.clientWidth / canvas.clientHeight;
      const imageRatio = ready.naturalWidth / ready.naturalHeight;
      gl.uniform2f(state.uCover, Math.min(1, ratio / imageRatio), Math.min(1, imageRatio / ratio));
      gl.uniform2f(state.uAnchor, .5, mobile ? .43 : .5);
      gl.uniform1f(state.uMobile, Number(mobile));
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
  function pace(now) {
    const gap = now - lastFrame;
    lastFrame = now;
    const fading = fade > 0 && fade < 1;
    // A gap of 400 or more is a pause, not a slow frame.
    if (fading && gap < 400 && gaps.push(gap) === 24) {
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
    const [before, after] = [planets[from], planets[from + 1]];
    // Until a picture has arrived, the page shows its own still pictures.
    if (fade < 1 && !before.uploaded || fade > 0 && !after.uploaded) {
      visual.classList.remove('has-liquid');
      return;
    }
    pace(now);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, before.texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, after.texture);
    gl.uniform1f(state.uFrom, from);
    gl.uniform1f(state.uFade, fade);
    gl.uniform2f(state.uTimes, (now - since[from]) / 1000, (now - since[from + 1]) / 1000);
    gl.uniform1f(state.uScroll, scroll);
    gl.uniform2f(state.uPointer, pointer.x, pointer.y);
    gl.uniform1f(state.uPointerWake, lastPointer ? Math.exp(-(now - lastPointer) / 470) : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    visual.classList.add('has-liquid');
    schedule();
  }

  function schedule() {
    if (state && visible && moving && !document.hidden && !frame) {
      frame = requestAnimationFrame(draw);
    }
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  for (const image of images) image.addEventListener('load', syncImages);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    state = null;
    visual.classList.remove('has-liquid');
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
      scroll = progress;
      from = Number(wine > 0);
      fade = wine || beer;
      [1 - beer, beer - wine, wine].forEach((weight, index) => {
        if (weight > 0 && !shown[index]) since[index] = performance.now();
        shown[index] = weight > 0;
      });
      schedule();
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
