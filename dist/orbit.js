import * as THREE from './assets/vendor/three.module.min.js';
import { refused } from './voyage.js';

const lighting = {
  beer: [1.06, 1.12, .89],
  wine: [1.12, .76, 1.26],
  spirits: [1, 1, 1],
  cooler: [.87, 1.10, 1.22],
};

const vertex = /* glsl */ `
  uniform float uAspect;
  uniform vec2 uCover;
  uniform vec2 uAnchor;
  varying vec2 vPhoto;

  void main() {
    // Project the glass, bottle, counter and distant shelves at different depths.
    // The inverse scale keeps the original photograph aligned at the resting angle.
    vec2 screen = (uv - .5) * 1.055 + .5;
    vec2 photo = (screen - uAnchor) * uCover + uAnchor;
    float glass = smoothstep(.212, .249, photo.x) * (1.0 - smoothstep(.466, .508, photo.x))
      * smoothstep(.085, .15, photo.y) * (1.0 - smoothstep(.691, .738, photo.y));
    float bottleEdge = .84 + .37 * (photo.x - .39);
    float bottle = smoothstep(.34, .4, photo.x) * (1.0 - smoothstep(.59, .66, photo.x))
      * smoothstep(bottleEdge, bottleEdge + .04, photo.y);
    float counter = .50 * (1.0 - smoothstep(.0, .36, photo.y));
    float fromGlassCenter = (photo.x - .36) / .135;
    float glassRoundness = 1.0 - min(1.0, fromGlassCenter * fromGlassCenter);
    float depth = max(counter, max(bottle * .64, glass * (.58 + .24 * glassRoundness)));
    vec2 xy = position.xy * vec2(uAspect, 1.) * 1.055 * (1.0 - depth / 4.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(xy, depth, 1.0);
    vPhoto = photo;
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D uImage;
  uniform float uTime;
  uniform float uMotion;
  uniform vec2 uPointer;
  uniform vec3 uLight;
  varying vec2 vPhoto;

  void main() {
    vec2 p = clamp(vPhoto, vec2(0.0001), vec2(.9999));
    float height = clamp((p.y - .38) / .54, 0.0, 1.0);
    float streamX = .319 + .073 * mix(height, height * height, .37);
    float stream = (1.0 - smoothstep(.006, .019, abs(p.x - streamX)))
      * smoothstep(.37, .40, p.y) * (1.0 - smoothstep(.894, .925, p.y));
    float glass = smoothstep(.236, .252, p.x) * (1.0 - smoothstep(.461, .475, p.x))
      * smoothstep(.14, .185, p.y) * (1.0 - smoothstep(.454, .497, p.y));
    float streamFlow = sin(p.y * 121.0 + uTime * 5.0 + 1.6 * sin(p.y * 38.0 + uTime));
    vec2 poolDistance = (p - vec2(.322, .389)) * vec2(2.6, 1.0);
    float impact = sin(length(poolDistance) * 91.0 - uTime * 4.1);
    vec2 wave = vec2(sin(p.y * 88.0 - uTime * 1.1), sin(p.x * 90.0 + uTime * .9));
    vec2 refractOffset = stream * vec2(streamFlow * .0018, cos(p.y * 69.0 + uTime * 3.4) * .0032)
      + glass * (wave * vec2(.0016,.0021) + impact * vec2(.0008,.0017));
    vec3 color = texture2D(uImage, p + uMotion * refractOffset).rgb;
    float liquid = max(glass, stream);
    float coloredLight = .24 + .55 * liquid;
    color *= mix(vec3(1.), uLight, coloredLight);
    float glint = pow(.5 + .5 * sin(p.x * 66.0 - p.y * 34.0 + uTime * 1.4 + uPointer.x * .75), 7.0);
    color += uMotion * vec3(.068,.031,.009) * glint * liquid * smoothstep(.05,.65,color.r);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

export function startOrbit({ stage, canvas, category, moving }) {
  const photo = stage.querySelector('img');
  const section = stage.closest('section') || stage;
  const renderer = new THREE.WebGLRenderer({
    canvas, context: canvas.getContext('webgl2'), antialias: false, alpha: false, powerPreference: 'low-power',
  });
  const world = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(2 * Math.atan(.25) * 180 / Math.PI, 1, .1, 12);
  const texture = new THREE.Texture(photo);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  const targetLight = new THREE.Vector3(...(lighting[category] || lighting.spirits));
  const targetPointer = new THREE.Vector2();
  const uniforms = {
    uImage: { value: texture },
    uCover: { value: new THREE.Vector2(1, 1) },
    uAnchor: { value: new THREE.Vector2(.5, .5) },
    uPointer: { value: new THREE.Vector2() },
    uAspect: { value: 1 },
    uTime: { value: 0 },
    uMotion: { value: Number(moving) },
    uLight: { value: targetLight.clone() },
  };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2, 96, 54),
    new THREE.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader: fragment }),
  );
  mesh.frustumCulled = false;
  world.add(mesh);

  let ready = false;
  let fresh = false;   // the picture has just been handed over
  let tries = 0;
  let visible = false;
  let lost = false;
  let failed = false;
  let frame = 0;
  let last = 0;
  let scrollDepth = 0;

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
  }

  function requestDraw() {
    if (ready && visible && !failed && !lost && !document.hidden && !frame) {
      frame = requestAnimationFrame(draw);
    }
  }

  function readScroll() {
    const rect = section.getBoundingClientRect();
    scrollDepth = THREE.MathUtils.clamp((innerHeight - 2 * rect.top - rect.height) / (innerHeight + rect.height), -1, 1);
  }

  function draw(now) {
    frame = 0;
    if (!ready || !visible || lost || failed || document.hidden) return;
    if (moving && last && now - last < 31) { requestDraw(); return; }

    const delta = last ? Math.min((now - last) / 1000, .1) : 0;
    last = now;
    const ease = moving ? 1 - Math.exp(-delta * 7) : 1;
    const pointer = uniforms.uPointer.value;
    pointer.lerp(targetPointer, ease);
    uniforms.uLight.value.lerp(targetLight, ease);
    uniforms.uTime.value += moving ? delta : 0;
    const horizontal = moving ? .135 * pointer.x + .035 * scrollDepth : 0;
    const vertical = moving ? .072 * pointer.y + .12 * scrollDepth : 0;
    // Push in on the falling stream before pulling back to show the glass.
    const push = moving ? .36 * Math.max(0, -scrollDepth) + .12 * Math.abs(scrollDepth) : 0;
    camera.position.set(horizontal, vertical, 4 - push);
    camera.lookAt(0, 0, .11);
    renderer.render(world, camera);
    if (fresh && refused(renderer.getContext()) && tries++ < 50) {
      texture.needsUpdate = true;
      setTimeout(requestDraw, 60);
      return;
    }
    fresh = false;
    if (!failed) stage.classList.add('has-scene');
    if (moving) requestDraw();
  }

  function resize() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (!width || !height) return;
    const aspect = width / height;
    const imageAspect = (photo.naturalWidth || 1900) / (photo.naturalHeight || 828);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    uniforms.uAspect.value = aspect;
    uniforms.uCover.value.set(Math.min(1,aspect / imageAspect), Math.min(1,imageAspect / aspect));
    // The still picture and the moving one share one framing, set by object-position in the styles.
    uniforms.uAnchor.value.x = parseFloat(getComputedStyle(photo).objectPosition) / 100;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, width > 720 ? 1.4 : 2, 1800 / width));
    renderer.setSize(width, height, false);
    readScroll();
    requestDraw();
  }

  function imageReady() {
    if (!photo.naturalWidth) return;
    texture.needsUpdate = true;
    ready = fresh = true;
    resize();
  }

  renderer.debug.onShaderError = (_gl, program) => {
    failed = true;
    stop();
    stage.classList.remove('has-scene');
    console.warn('Order backdrop shader could not be compiled.', _gl.getProgramInfoLog(program));
  };

  section.addEventListener('pointermove', event => {
    if (!moving || event.pointerType === 'touch') return;
    const rect = section.getBoundingClientRect();
    targetPointer.set(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height);
  });
  section.addEventListener('pointerleave', () => targetPointer.set(0, 0));
  window.addEventListener('scroll', () => { if (visible && moving) readScroll(); }, { passive: true });
  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) { readScroll(); requestDraw(); }
    else stop();
  }).observe(stage);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else requestDraw();
  });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    stop();
    stage.classList.remove('has-scene');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    failed = false;
    imageReady();
  });

  photo.addEventListener('load', imageReady);
  if (photo.complete) imageReady();

  return {
    setMotion(enabled) {
      moving = enabled;
      uniforms.uMotion.value = Number(enabled);
      if (!enabled) { stop(); targetPointer.set(0, 0); }
      requestDraw();
    },
    setCategory(key) {
      targetLight.fromArray(lighting[key] || lighting.spirits);
      requestDraw();
    },
  };
}
