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
  uniform sampler2D uArtwork;
  uniform vec2 uCover;
  uniform vec2 uAnchor;
  uniform vec2 uPointer;
  uniform float uTime;
  uniform float uScroll;
  uniform float uPointerWake;
  uniform float uMobile;
  uniform float uKind;
  float fizz(vec2 p,float rate){
    p.y -= uTime*rate;
    vec2 cell=floor(p);
    float noise=fract(sin(dot(cell,vec2(41.7,289.2)))*1247.3);
    vec2 d=fract(p)-vec2(.3+.4*noise+.09*sin(uTime*2.+cell.y),.5);
    float r=length(d);
    float size=.045+.09*noise;
    return step(.62,noise)*(.9-smoothstep(.0,.024,abs(r-size))*.9)*(.6+d.y*3.);
  }
  void main() {
    vec2 uv = (vScreen - uAnchor) * uCover + uAnchor;
    vec3 base = texture2D(uArtwork, uv).rgb;
    float amber = smoothstep(.09,.55,base.r) * smoothstep(.02,.28,base.r-base.b);
    float region = mix(smoothstep(.28,.57,uv.x), 1.0-smoothstep(.50,.64,uv.y), uMobile);
    float weight = amber * region;
    vec2 pointerDistance = vScreen - uPointer;
    float distanceToPointer = length(pointerDistance * vec2(1.2,1.0));
    float wake = sin(distanceToPointer * 57.0 - uTime * 8.0) * exp(-distanceToPointer * 5.2) * uPointerWake;
    float flow = sin(uv.x * 38.0 - uv.y * 52.0 - uTime * 1.8 + uScroll * 5.0);
    float refraction = cos(uv.x * 51.0 + uv.y * 39.0 + uTime * 1.12 - uScroll * 3.5);
    vec2 displacement = vec2(flow * .0024 + wake * .008, refraction * .0034 + wake * .013);
    vec2 center = mix(vec2(.68,.50),vec2(.5,.5),uMobile);
    vec2 q=(uv-center)*vec2(mix(1.78,1.,uMobile),1.);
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
    color += vec3(.16,.077,.023) * (glint * .33 + wake * .39) * weight;
    gl_FragColor = vec4(color,1.0);
  }`;

export function startLiquidBackdrop(art, moving, kind) {
  const image = art.querySelector('img');
  const canvas = art.querySelector('canvas');
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;

  const pointer = { x: .75, y: .48 };
  let lastPointer = 0;
  let scroll = 0;
  let visible = true;
  let uploaded = '';
  let frame = 0;
  let epoch = performance.now();
  let state;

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

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'aPosition');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    for (const parameter of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
      gl.texParameteri(gl.TEXTURE_2D, parameter, gl.CLAMP_TO_EDGE);
    }
    for (const parameter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) {
      gl.texParameteri(gl.TEXTURE_2D, parameter, gl.LINEAR);
    }
    gl.uniform1i(gl.getUniformLocation(program, 'uArtwork'), 0);
    const names = ['uKind','uCover', 'uAnchor', 'uPointer', 'uTime', 'uScroll', 'uPointerWake', 'uMobile'];
    state = Object.fromEntries(names.map(name => [name, gl.getUniformLocation(program, name)]));
    gl.uniform1f(state.uKind,kind);
    uploaded = '';
  }

  function syncImage() {
    if (!state || !image.complete || !image.naturalWidth || !image.currentSrc) return;
    if (uploaded !== image.currentSrc) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
      uploaded = image.currentSrc;
    }
    const mobile = matchMedia('(max-width: 650px)').matches;
    const ratio = art.clientWidth / art.clientHeight;
    const imageRatio = image.naturalWidth / image.naturalHeight;
    gl.uniform2f(state.uCover, Math.min(1, ratio / imageRatio), Math.min(1, imageRatio / ratio));
    gl.uniform2f(state.uAnchor, .5, mobile ? .43 : .5);
    gl.uniform1f(state.uMobile, Number(mobile));
    schedule();
  }

  function resize() {
    if (!state) return;
    const scale = Math.min(devicePixelRatio || 1, 1.2, 1500 / (art.clientWidth || 1));
    canvas.width = Math.max(1, Math.round(art.clientWidth * scale));
    canvas.height = Math.max(1, Math.round(art.clientHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    syncImage();
  }

  function draw(now) {
    frame = 0;
    gl.uniform1f(state.uTime, (now - epoch) / 1000);
    gl.uniform1f(state.uScroll, scroll);
    gl.uniform2f(state.uPointer, pointer.x, pointer.y);
    gl.uniform1f(state.uPointerWake, lastPointer ? Math.exp(-(now - lastPointer) / 470) : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    art.classList.add('has-liquid');
    schedule();
  }

  function schedule() {
    if (state && uploaded && visible && moving && !document.hidden && !frame) {
      frame = requestAnimationFrame(draw);
    }
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  image.addEventListener('load', syncImage);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    state = null;
    art.classList.remove('has-liquid');
    stop();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    prepare();
    resize();
  });
  new ResizeObserver(resize).observe(art);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) schedule();
    else stop();
  }).observe(art);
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
    setScroll(progress) { scroll = progress; },
    setMotion(enabled) {
      if(moving===enabled)return;
      moving = enabled;
      if (enabled) {
        epoch = performance.now();
        schedule();
      } else {
        stop();
        art.classList.remove('has-liquid');
      }
    },
  };
}
