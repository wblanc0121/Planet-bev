// One canvas draws all three planets. Scrolling dives into one and out of the next.
import { liquids } from './dive.glsl.js';

const EDGES = [1 / 3, 2 / 3];
const clamp = n => Math.max(0, Math.min(1, n));
const smooth = n => { const t = clamp(n); return t * t * (3 - 2 * t); };
const toEdge = progress => progress - EDGES[Number(progress > .5)];

// 0 when a planet is at rest, 1 when its liquid fills the screen.
export const closeness = progress => smooth((.165 - Math.abs(toEdge(progress))) / .115);

const vertexSource = `
  attribute vec2 aPosition;
  void main() { gl_Position = vec4(aPosition, 0., 1.); }`;

const fragmentSource = `
  precision highp float;
  uniform sampler2D uArtwork;
  uniform vec2 uCanvas;     // canvas size
  uniform vec4 uArt;        // where the still picture sits: left, bottom, width, height
  uniform vec2 uCover;
  uniform vec2 uAnchor;
  uniform vec2 uPointer;
  uniform float uPointerWake;
  uniform float uTime;
  uniform float uScroll;
  uniform float uMobile;
  uniform float uKind;      // the planet in view
  uniform float uClose;     // closeness
  uniform float uEdge;      // the liquid above the nearest change: 0 whiskey, 1 beer. The one below comes next.
  uniform float uSweep;     // how far the next one has taken over
  uniform float uZoom;      // magnification when uClose is 1
  uniform float uFloor;     // height of the strip that hangs below the hero, over the next section
  uniform float uExit;      // how much of the hero has scrolled away

  ${liquids}

  float fizz(vec2 p,float rate){
    p.y -= uTime*rate;
    vec2 cell=floor(p);
    float noise=fract(sin(dot(cell,vec2(41.7,289.2)))*1247.3);
    vec2 d=fract(p)-vec2(.3+.4*noise+.09*sin(uTime*2.+cell.y),.5);
    float r=length(d);
    float size=.045+.09*noise;
    return step(.62,noise)*(.9-smoothstep(.0,.024,abs(r-size))*.9)*(.6+d.y*3.);
  }

  // The picture with its currents, bubbles and glints, as seen when the planet is at rest.
  vec3 planet(vec2 uv, vec2 q, vec2 screen) {
    vec3 base = texture2D(uArtwork, uv).rgb;
    float amber = smoothstep(.09,.55,base.r) * smoothstep(.02,.28,base.r-base.b);
    float region = mix(smoothstep(.28,.57,uv.x), 1.0-smoothstep(.50,.64,uv.y), uMobile);
    float weight = amber * region;
    float distanceToPointer = length((screen - uPointer) * vec2(1.2,1.0));
    float wake = sin(distanceToPointer * 57.0 - uTime * 8.0) * exp(-distanceToPointer * 5.2) * uPointerWake;
    float flow = sin(uv.x * 38.0 - uv.y * 52.0 - uTime * 1.8 + uScroll * 5.0);
    float refraction = cos(uv.x * 51.0 + uv.y * 39.0 + uTime * 1.12 - uScroll * 3.5);
    vec2 displacement = vec2(flow * .0024 + wake * .008, refraction * .0034 + wake * .013);
    float r=length(q);
    float mask=1.-smoothstep(.33,.44,r);
    float phase=uTime*1.7+uScroll*16.;
    if(uKind>1.5){
      float turn=mask*(.085*sin(phase-r*15.)+.16*sin(.72*phase));
      displacement+=vec2(-q.y,q.x)*turn;
    }else if(uKind<.5){
      displacement.y+=.009*mask*sin(phase*1.5+q.x*19.+q.y*7.);
    }
    vec3 color = texture2D(uArtwork, uv + weight * displacement).rgb;
    if(uKind>.5 && uKind<1.5){
      float bubbles=fizz(q*15.,1.2)+.6*fizz(q*28.,2.9);
      color+=vec3(1.,.9,.54)*bubbles*mask;
    }
    float ring=exp(-abs(q.y-.39*q.x)*32.);
    float sweep=pow(.5+.5*cos(q.x*6.-phase*1.7),10.);
    color+=base*ring*sweep*.95;
    color+=vec3(.95,.6,.36)*pow(max(0.,1.-abs(r-.408)*40.),3.)*sweep*weight;
    float glint = pow(.5 + .5 * sin(uv.x * 12.0 - uv.y * 18.0 - uTime * .92 + uScroll * 2.0), 8.0);
    return color + vec3(.16,.077,.023) * (glint * .33 + wake * .39) * weight;
  }

  vec3 pour(float kind, vec2 p) {
    return kind < .5 ? whiskey(p, uTime) : kind < 1.5 ? beer(p, uTime) : wine(p, uTime);
  }

  // The next liquid pushes up from below. Foam rides on the front, and wine curls through it.
  vec3 depths(vec2 p, float screen) {
    if (uSweep <= 0.) return pour(uEdge, p);
    if (uSweep >= 1.) return pour(uEdge + 1., p);
    float curl = sin(p.x * 3.1 + uTime * .5) * .09 + sin(p.x * 7.3 - uTime * .8 + p.y * 4.) * .05
      + uEdge * .16 * sin(p.y * 6. + sin(p.x * 5. + uTime * .6) * 2.);
    float height = screen + curl - mix(-1.15, 1.25, uSweep);
    float arrived = 1. - smoothstep(-.10, .10, height);
    vec3 color = vec3(0.);
    if (arrived < 1.) color += pour(uEdge, p) * (1. - arrived);
    if (arrived > 0.) color += pour(uEdge + 1., p) * arrived;
    float band = smoothstep(.42, .0, height) * smoothstep(-.62, -.05, height);
    if (band <= 0.) return color;
    vec4 head = foam(p, uTime);
    return mix(color, head.rgb, head.a * band);
  }

  void main() {
    float scale = uArt.w / uCover.y;              // height of the whole picture on the canvas
    vec2 shape = vec2(mix(1.777, 1., uMobile), 1.);
    vec2 center = mix(vec2(.68,.50), vec2(.5,.5), uMobile);
    vec2 rest = uArt.xy + ((center - uAnchor) / uCover + uAnchor) * uArt.zw;
    float hero = uCanvas.y - uFloor;
    vec2 aim = mix(rest, vec2(uCanvas.x * .5, uFloor + hero * .5), smoothstep(0., .75, uClose));
    float zoom = pow(uZoom, uClose);
    vec2 q = (gl_FragCoord.xy - aim) / (scale * zoom);
    vec2 uv = q / shape + center;
    vec2 local = (uv - uAnchor) / uCover + uAnchor;

    vec4 color = vec4(0.);
    float r = length(q);
    // The liquid wells up out of the ring and spreads until it covers everything.
    float shore = abs(q.y - .39 * q.x) + .05 * sin(q.x * 17. + uTime * .6) + .035 * sin(q.y * 29. - q.x * 11. - uTime * .8);
    float reach = 1.5 * pow(smoothstep(.1, .85, uClose), 2.) - .12;
    float liquid = uClose <= 0. ? 0. : smoothstep(-.05, .05, reach - shore - .5 * smoothstep(.36, .6, r));
    if (liquid < 1.) {
      vec2 edge = min(local, 1. - local);
      float soft = .14 * smoothstep(0., .3, uClose);
      float shown = soft > 0. ? smoothstep(0., soft, min(edge.x, edge.y)) : step(0., min(edge.x, edge.y));
      if (shown > 0.) color = vec4(planet(uv, q, local), 1.) * shown;
    }
    if (liquid > 0.) {
      vec2 p = q * uZoom * scale / hero;
      // One current carries the visitor through all three worlds, along the ring of the planets.
      vec3 deep = depths(p + vec2(3.6, 1.4) * (uScroll + .25 * uExit), p.y);
      // A globe is darker toward its rim. The shade opens up as the camera goes in.
      deep *= mix(1., .35 + .65 * sqrt(max(0., 1. - r * r / .19)), 1. - smoothstep(.55, .95, uClose));
      color = mix(color, vec4(deep, 1.), liquid);
    }
    // On the way out the wine runs over the edge of the hero, hangs there and drains away.
    float run = smoothstep(.16, .42, uExit) * (1. - smoothstep(.5, .95, uExit));
    float x = gl_FragCoord.x / hero;
    float wave = .5 + .22 * sin(x * 5.3 + uTime * .7) + .16 * sin(x * 11.7 - uTime * .9) + .12 * sin(x * 2.1 + 1.3);
    float edge = uFloor * (1. - run * (.35 + .6 * wave));
    float above = gl_FragCoord.y - edge;
    color.rgb += vec3(.55, .08, .12) * smoothstep(9., 0., abs(above - 7.)) * run * step(gl_FragCoord.y, uFloor + 40.);
    gl_FragColor = color * smoothstep(-1., 1., above);
  }`;

export function startDive({ visual, canvas, images, art, moving }) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;

  const pointer = { x: .75, y: .48 };
  let lastPointer = 0;
  let scroll = 0;
  let exit = 0;
  let visible = true;
  let frame = 0;
  let epoch = performance.now();
  let state;
  let textures;
  let pictureRatio = 1;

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
    textures = images.map(() => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      for (const parameter of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, parameter, gl.CLAMP_TO_EDGE);
      for (const parameter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, parameter, gl.LINEAR);
      return { texture, source: '' };
    });
    const names = ['uCanvas', 'uArt', 'uCover', 'uAnchor', 'uPointer', 'uPointerWake', 'uTime', 'uScroll', 'uMobile', 'uKind', 'uClose', 'uEdge', 'uSweep', 'uZoom', 'uFloor', 'uExit'];
    state = Object.fromEntries(names.map(name => [name, gl.getUniformLocation(program, name)]));
  }

  function syncImages() {
    if (!state) return;
    images.forEach((image, index) => {
      const slot = textures[index];
      if (!image.complete || !image.naturalWidth || slot.source === image.currentSrc) return;
      gl.bindTexture(gl.TEXTURE_2D, slot.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
      slot.source = image.currentSrc;
      slot.ratio = image.naturalWidth / image.naturalHeight;
    });
    schedule();
  }

  // Position inside the hero, without the tilt that follows the mouse.
  function place(element) {
    let x = 0, y = 0;
    for (; element && element !== visual; element = element.offsetParent) { x += element.offsetLeft; y += element.offsetTop; }
    return { x, y };
  }

  function resize() {
    if (!state || !canvas.clientWidth || !canvas.clientHeight) return;
    const scale = Math.min(devicePixelRatio || 1, 1.2, 1500 / canvas.clientWidth);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    const picture = place(art), surface = place(canvas);
    const width = art.offsetWidth * scale, height = art.offsetHeight * scale;
    gl.uniform2f(state.uCanvas, canvas.width, canvas.height);
    gl.uniform4f(state.uArt, (picture.x - surface.x) * scale, canvas.height - (picture.y - surface.y) * scale - height, width, height);
    gl.uniform1f(state.uFloor, Math.max(0, surface.y + canvas.clientHeight - visual.clientHeight) * scale);
    pictureRatio = width / height;
    syncImages();
  }

  function draw(now) {
    frame = 0;
    const kind = Math.min(2, Math.floor(scroll * 3));
    const { texture, source, ratio } = textures[kind];
    if (!source) { visual.classList.remove('has-liquid'); return; }
    const mobile = matchMedia('(max-width: 650px)').matches;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform2f(state.uCover, Math.min(1, pictureRatio / ratio), Math.min(1, ratio / pictureRatio));
    gl.uniform2f(state.uAnchor, .5, mobile ? .43 : .5);
    gl.uniform1f(state.uMobile, Number(mobile));
    gl.uniform1f(state.uZoom, 6);
    gl.uniform1f(state.uClose, Math.max(closeness(scroll), smooth(exit / .4)));
    gl.uniform1f(state.uExit, exit);
    gl.uniform1f(state.uKind, kind);
    gl.uniform1f(state.uEdge, Number(scroll > .5));
    gl.uniform1f(state.uSweep, clamp(toEdge(scroll) / .1 + .5));
    gl.uniform1f(state.uTime, (now - epoch) / 1000);
    gl.uniform1f(state.uScroll, scroll);
    gl.uniform2f(state.uPointer, pointer.x, pointer.y);
    gl.uniform1f(state.uPointerWake, lastPointer ? Math.exp(-(now - lastPointer) / 470) : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    visual.classList.add('has-liquid');
    schedule();
  }

  function schedule() {
    if (state && visible && moving && !document.hidden && !frame) frame = requestAnimationFrame(draw);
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
  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  sizes.observe(art);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) schedule();
    else stop();
  }).observe(visual);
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
    setScroll(progress) {
      scroll = progress;
      schedule();
    },
    setExit(share) {
      exit = share;
      schedule();
    },
    setMotion(enabled) {
      if (moving === enabled) return;
      moving = enabled;
      if (enabled) {
        epoch = performance.now();
        schedule();
      } else {
        stop();
        visual.classList.remove('has-liquid');
      }
    },
  };
}
