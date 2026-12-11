import * as THREE from './assets/vendor/three.module.min.js';

const drinks = {
  beer: { color: 0xe4a024, light: 0xffe4a2, dark: 0x4c2204 },
  wine: { color: 0xbd3e65, light: 0xffaacc, dark: 0x37000e },
  spirits: { color: 0xf4873f, light: 0xffd5a4, dark: 0x4d1504 },
};

const surface = /* glsl */ `
  varying vec3 vLocal;
  varying vec3 vView;
  varying vec3 vNormal;
  uniform float uTime;
  uniform vec3 uColor;
  uniform vec3 uLight;
  uniform vec3 uDark;
  float hash(vec3 p) {
    p = fract(p * .3183099 + .13) * 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float field(vec3 p) {
    vec3 cell = floor(p);
    vec3 f = fract(p);
    vec3 s = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(cell),hash(cell+vec3(1,0,0)),s.x),mix(hash(cell+vec3(0,1,0)),hash(cell+vec3(1,1,0)),s.x),s.y),
      mix(mix(hash(cell+vec3(0,0,1)),hash(cell+vec3(1,0,1)),s.x),mix(hash(cell+vec3(0,1,1)),hash(cell+vec3(1,1,1)),s.x),s.y),
      s.z);
  }
`;

const sphereVertex = /* glsl */ `
  varying vec3 vLocal;
  varying vec3 vView;
  varying vec3 vNormal;
  uniform float uTime;
  uniform float uRipple;
  void main() {
    vec3 p = position;
    p *= 1.0 + .014 * sin(p.x * 8.0 + p.y * 7.0 + uTime * .44) * cos(p.z * 8.0);
    p *= 1.0 + uRipple * .012 * sin(p.y * 23.0 - uTime * 10.0);
    vec4 eye = modelViewMatrix * vec4(p, 1.0);
    vLocal = p;
    vView = eye.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * eye;
  }
`;

const sphereFragment = /* glsl */ `
  ${surface}
  void main() {
    vec3 p = normalize(vLocal);
    vec3 v = normalize(-vView);
    vec3 n = normalize(vNormal);
    vec3 key = normalize(vec3(.82,.48,.43));
    float rim = pow(1.0 - max(dot(v,n),0.0), 2.3);
    float glow = max(dot(n, key), 0.0);
    float cloud = field(p * 3.8 + vec3(uTime * .035,0,0));
    float cloudFine = field(p * 12.0 + vec3(cloud * .9));
    float band = .5 + .5 * sin(p.y * 34.0 + p.x * 5.8 + cloud * 9.5 + cloudFine * 1.9 + uTime * .45);
    float stripe = pow(band, 7.0) * (.42 + .58 * cloudFine);
    float grains = smoothstep(.78,.985,field(p * 101.0));
    float softBox = pow(max(dot(n, normalize(key + v)),0.0), 27.0);
    float thinBox = pow(max(dot(n, normalize(vec3(-.2,.94,.45) + v)),0.0), 56.0);
    vec3 color = mix(uDark * .56, uColor * .6, glow * .7 + cloud * .31);
    color += uColor * stripe * (.32 + glow * 1.03);
    color += mix(uLight,uColor,.62) * rim * (.23 + .8*glow);
    color += uLight * (grains * .32 + softBox * (.14 + cloudFine * .30) + thinBox * .55);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

const ringVertex = /* glsl */ `
  varying vec3 vLocal;
  varying vec3 vView;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uRipple;
  uniform float uBurstAge;
  uniform float uOrigin;
  const float TAU = 6.2831853;
  void main() {
    float a = uv.x * TAU;
    float edge = uv.y * 2.0 - 1.0;
    float eventDistance = abs(atan(sin(a-uOrigin), cos(a-uOrigin)));
    float waveFront = eventDistance - uBurstAge * 3.25;
    float wave = sin(waveFront * 19.0) * exp(-waveFront * waveFront * 3.8) * uRipple;
    float width = .29 + .10 * sin(a*3.0 + uTime*.78) + .075*cos(a*7.0-uTime*.54);
    float radius = 1.63 + width * edge + .04*sin(a*4.0 + uTime*.5) + wave * .095;
    float height = .082 * sin(a*3.0 + radius*4.0 - uTime*.97) +
      .038 * sin(a*10.0 - radius*8.5 + uTime*1.14) +
      .025 * sin(a*21.0 + radius*21.0) * pow(abs(edge),.7) +
      wave * .19;
    vec3 p = vec3(cos(a) * radius, height, sin(a) * radius);
    vec4 eye = modelViewMatrix * vec4(p, 1.);
    vLocal = p;
    vView = eye.xyz;
    vUv = uv;
    gl_Position = projectionMatrix * eye;
  }
`;

const ringFragment = /* glsl */ `
  ${surface}
  varying vec2 vUv;
  void main() {
    vec3 v = normalize(-vView);
    vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));
    vec3 key = normalize(vec3(.50,.74,.6));
    float gloss = max(dot(reflect(-key,n),v),0.0);
    float rim = pow(1.0 - abs(dot(v,n)),2.2);
    float flow = field(vLocal * 9.0 + vec3(uTime*.31,0.0,0.0));
    float lace = field(vLocal * 27.0 + vec3(flow * .45));
    float filament = pow(.5+.5*sin(vUv.y*93.0 + flow*9.0 + uTime*1.56), 8.0);
    float edge = pow(abs(vUv.y*2.0-1.0), 11.0);
    float foam = smoothstep(.65, .89, lace) * (.26 + .74 * edge);
    vec3 amber = mix(uDark*.82, uColor * .84, .29+flow*.60);
    amber += uColor * (filament*.54 + rim*.7);
    amber += uLight * (pow(gloss,16.0)*.77 + edge*.33 + foam*1.05);
    float alpha = .42 + flow*.23 + edge*.16 + rim*.15;
    gl_FragColor = vec4(amber,alpha);
    #include <colorspace_fragment>
  }
`;

const dustVertex = /* glsl */ `
  attribute float aSeed;
  varying float vStrength;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uRipple;
  void main() {
    float angle = aSeed * 6.28 + uTime * (.055 + fract(aSeed * 18.7) * .075);
    float r = length(position.xz) + uRipple * (.09 + fract(aSeed * 15.7) * .23);
    vec3 p = vec3(cos(angle) * r, position.y + .07 * sin(angle*5.0 + uTime*.7 + aSeed*77.0), sin(angle)*r);
    vec4 eye = modelViewMatrix * vec4(p,1.0);
    gl_Position = projectionMatrix * eye;
    gl_PointSize = mix(1.1,4.5,pow(fract(aSeed*101.2),2.)) * uPixelRatio * (5.6 / -eye.z);
    vStrength = .26 + .69 * fract(aSeed*39.6);
  }
`;

const dustFragment = /* glsl */ `
  uniform vec3 uLight;
  varying float vStrength;
  void main() {
    float r = length(gl_PointCoord - .5);
    float alpha = (1.0-smoothstep(.14,.5,r)) * vStrength;
    if (alpha < .015) discard;
    gl_FragColor = vec4(uLight, alpha);
    #include <colorspace_fragment>
  }
`;

export function startOrbit({ stage, canvas, category, moving }) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    context: canvas.getContext('webgl2'),
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  });
  renderer.setClearColor(0x000000, 0);
  const world = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(39, 1, .1, 30);
  const orbit = new THREE.Group();
  world.add(orbit);

  const uniform = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(drinks[category].color) },
    uLight: { value: new THREE.Color(drinks[category].light) },
    uDark: { value: new THREE.Color(drinks[category].dark) },
    uRipple: { value: 0 },
    uBurstAge: { value: 10 },
    uOrigin: { value: 0 },
    uPixelRatio: { value: 1 },
  };

  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(.99, 80, 60),
    new THREE.ShaderMaterial({ uniforms: uniform, vertexShader: sphereVertex, fragmentShader: sphereFragment }),
  );
  orbit.add(globe);

  const liquid = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1, 200, 28),
    new THREE.ShaderMaterial({
      uniforms: uniform,
      vertexShader: ringVertex,
      fragmentShader: ringFragment,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      forceSinglePass: true,
    }),
  );
  liquid.frustumCulled = false;
  liquid.renderOrder = 1;
  orbit.add(liquid);

  const total = 230;
  const xyz = new Float32Array(total * 3);
  const seeds = new Float32Array(total);
  function random(index) {
    const n = Math.sin((index + 1) * 78.233) * 43758.5453;
    return n - Math.floor(n);
  }
  for (let i = 0; i < total; i++) {
    xyz[i * 3] = 1.25 + .99 * random(i * 3 + 1);
    xyz[i * 3 + 1] = (random(i * 3 + 2) - .5) * (.17 + .56 * random(i * 3 + 3));
    seeds[i] = random(i * 3 + 4);
  }
  const particles = new THREE.BufferGeometry();
  particles.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
  particles.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const dust = new THREE.Points(particles, new THREE.ShaderMaterial({
    uniforms: uniform, vertexShader: dustVertex, fragmentShader: dustFragment,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  dust.frustumCulled = false;
  dust.renderOrder = 2;
  orbit.add(dust);

  const targetColor = new THREE.Color(drinks[category].color);
  const targetLight = new THREE.Color(drinks[category].light);
  const targetDark = new THREE.Color(drinks[category].dark);
  const pointer = new THREE.Vector2();
  const easedPointer = new THREE.Vector2();
  let onstage = true;
  let lost = false;
  let frame = 0;
  let last = 0;
  let elapsed = 0;
  let burstAt = -10;
  let lastPointerRipple = -10;
  let scroll = 0;
  let size;
  const center = new THREE.Vector2();

  function requestDraw() {
    if (!frame && onstage && !lost && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function readScroll() {
    const bounds = stage.getBoundingClientRect();
    scroll = THREE.MathUtils.clamp((innerHeight - bounds.top) / (innerHeight + bounds.height), 0, 1);
    requestDraw();
  }

  function draw(now) {
    frame = 0;
    const delta = last ? Math.min((now - last) / 1000, .04) : 0;
    last = now;
    if (moving) elapsed += delta;
    const ease = moving ? 1 - Math.pow(.004, delta) : 1;
    easedPointer.lerp(moving ? pointer : center, ease);
    orbit.rotation.set(.43 + (moving ? .36 * scroll + .16 * easedPointer.y : 0),
      moving ? -.18 + scroll * .8 + .27 * easedPointer.x : .16,
      .38 + (moving ? .39 * scroll + .14 * easedPointer.x : .08));
    globe.rotation.y = moving ? elapsed * .21 + scroll * 2.25 : .18;
    globe.rotation.z = -.12;
    uniform.uTime.value = moving ? elapsed : 0;
    uniform.uBurstAge.value = elapsed - burstAt;
    uniform.uRipple.value = moving ? Math.max(0, 1 - (elapsed - burstAt) / 1.24) : 0;
    uniform.uColor.value.lerp(targetColor, ease);
    uniform.uLight.value.lerp(targetLight, ease);
    uniform.uDark.value.lerp(targetDark, ease);
    renderer.render(world, camera);
    stage.classList.add('has-scene');
    if (moving) requestDraw();
  }

  function resize() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (width === 0 || height === 0) return;
    size = stage.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, width < 550 ? 1.25 : 1.55);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    uniform.uPixelRatio.value = dpr;
    camera.aspect = width / height;
    camera.position.set(0, .12, Math.max(5.55, 5.8 / camera.aspect));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    readScroll();
  }

  function makeRipple(angle = .8) {
    if (!moving || lost) return;
    uniform.uOrigin.value = angle;
    burstAt = elapsed;
    requestDraw();
  }

  stage.addEventListener('pointermove', event => {
    if (!moving || event.pointerType === 'touch' || !size) return;
    const bounds = stage.getBoundingClientRect();
    const x = 2 * (event.clientX - bounds.left) / size.width - 1;
    const y = 2 * (event.clientY - bounds.top) / size.height - 1;
    if (elapsed - lastPointerRipple > 1.1 && Math.hypot(x - pointer.x, y - pointer.y) > .10) {
      makeRipple(Math.atan2(y, x));
      lastPointerRipple = elapsed;
    }
    pointer.set(x, y);
  });
  stage.addEventListener('pointerleave', () => pointer.set(0, 0));
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    cancelAnimationFrame(frame);
    frame = 0;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    last = 0;
    resize();
  });

  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver(([entry]) => {
    onstage = entry.isIntersecting;
    last = 0;
    if (onstage) readScroll();
    else {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }).observe(stage);
  window.addEventListener('scroll', () => {
    if (onstage) readScroll();
  }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    last = 0;
    if (!document.hidden) readScroll();
  });
  resize();

  return {
    setCategory(key) {
      const colors = drinks[key];
      targetColor.set(colors.color);
      targetLight.set(colors.light);
      targetDark.set(colors.dark);
      makeRipple(1.7);
      requestDraw();
    },
    setMotion(enabled) {
      moving = enabled;
      if (!enabled) easedPointer.set(0, 0);
      last = 0;
      requestDraw();
    },
  };
}
