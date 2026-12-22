// The whiskey: the falling stream, the drops around it, the surface it hits, the splash and the bubbles.
// Along the stream, s is the time a bit of whiskey has been falling: 0 at the lip, 1 at the drink.
// Waves that keep their place in s stretch and speed up on the way down, as they do in a real pour.
import * as THREE from './assets/vendor/three.module.min.js';

// Small waves stored as slopes. The picture repeats without a seam.
function makeRipples() {
  const n = 256, last = n - 1, height = new Float32Array(n * n), data = new Uint8ClampedArray(n * n * 4);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // One row at a time in small functions, which browsers speed up after the first few calls.
  const addRow = (start, edge, places, shares) => {
    for (let x = 0; x < n; x++) height[start + x] += edge[places[x]] * (1 - shares[x]) + edge[places[x] + 1] * shares[x];
  };
  const addSlopes = (here, above, below) => {
    for (let x = 0; x < n; x++) {
      const spot = (here + x) * 4;
      data[spot] = 128 + 900 * (height[here + ((x + 1) & last)] - height[here + ((x - 1) & last)]);
      data[spot + 1] = 128 + 900 * (height[above + x] - height[below + x]);
      data[spot + 3] = 255;
    }
  };
  for (const [cells, strength] of [[6, 1], [13, .5], [29, .22], [61, .09]]) {
    const grid = Float32Array.from({ length: cells * cells }, random), edge = new Float32Array(cells + 1);
    const places = Int32Array.from({ length: n }, (_, x) => x / n * cells);
    const shares = Float64Array.from({ length: n }, (_, x) => { const t = x / n * cells % 1; return t * t * (3 - 2 * t); });
    for (let y = 0; y < n; y++) {
      const above = places[y] * cells, below = (places[y] + 1) % cells * cells;
      for (let i = 0; i <= cells; i++) edge[i] = strength * (grid[above + i % cells] * (1 - shares[y]) + grid[below + i % cells] * shares[y]);
      addRow(y * n, edge, places, shares);
    }
  }
  for (let y = 0; y < n; y++) addSlopes(y * n, ((y + 1) & last) * n, ((y - 1) & last) * n);
  const texture = new THREE.DataTexture(new Uint8Array(data.buffer), n, n);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

// Light that passes through a rounded body of whiskey: bent on the way in, colored inside, bent again on the way out.
// axis is the direction of a stream, or zero for a drop.
const liquor = /* glsl */ `
  uniform sampler2D uRipples;
  vec2 ripples(vec2 at) { return texture2D(uRipples, at).rg * 2. - 1.; }
  vec3 liquor(vec3 place, vec3 normal, vec3 axis, float radius, float depth) {
    vec3 look = normalize(place - cameraPosition);
    float facing = clamp(-dot(look, normal), 0., 1.);
    vec3 inside = refract(look, normal, 1. / 1.36);
    vec3 across = inside - axis * dot(inside, axis);
    float reach = 2. * radius * max(0., -dot(across, normal)) / max(.06, dot(across, across));
    vec3 wall = normalize(normal * radius + across * reach);
    vec3 leaving = refract(inside, -wall, 1.36);
    if (dot(leaving, leaving) < .01) leaving = reflect(inside, -wall);
    vec3 through = bar(leaving, 1.) * 1.25;
    // The glowing drink fills this much of the view straight down, more the closer we are to it.
    float height = max(place.y - 4.6, .3), rimmed = height / sqrt(height * height + 22.);
    through += vec3(1.5, .52, .06) * smoothstep(rimmed - .16, rimmed + .05, -leaving.y) * (.10 + .90 * dot(axis, axis));
    through *= whiskey(reach * depth);
    // Lamps behind the whiskey set it alight, most where it is thin.
    vec3 lamp = normalize(vec3(.62, .30, -.72));
    through += vec3(1.3, .44, .035) * pow(max(dot(look, lamp), 0.), 3.) * exp(-reach * .9);
    // A little light wanders around inside, so thick whiskey glows instead of going black.
    float sun = .5 + .5 * dot(normal, normalize(vec3(.55, .35, -.6)));
    through += vec3(.86, .31, .028) * (.24 + .50 * sun * sun) * smoothstep(0., 1.1, reach);
    // Looking down a stream, it carries light like a glass fiber.
    through += vec3(1.25, .27, .012) * smoothstep(1., 5., reach) * (.35 + .65 * facing);
    vec3 mirrored = reflect(look, normal);
    // The bright rim is often thinner than a pixel. Its average over the whole pixel does not break into dashes.
    float wide = clamp(fwidth(facing), .01, 1.), low = clamp(facing - .5 * wide, 0., .99), high = min(low + wide, 1.);
    float skin = .025 + .975 * (pow(1. - low, 6.) - pow(1. - high, 6.)) / (6. * (high - low));
    vec3 lights = bar(mirrored, .4);
    return mix(through, lights * 1.3, skin) + lights * lights * .055;
  }
`;

const ending = `
    #include <tonemapping_fragment>
    #include <colorspace_fragment>`;

// A tube of many rings. The shader puts them along the curve that world.stream describes.
function makeStream(world, uniforms) {
  const along = 420, around = 48, start = -.55, end = 1.012, wide = around + 1;
  const { lip, surface } = world.size, drop = lip - surface;
  const places = new Float32Array((along + 1) * wide * 2), index = new Uint16Array(along * around * 6);
  const addRing = i => {
    for (let j = 0; j < wide; j++) places.set([j / around * Math.PI * 2, start + (end - start) * i / along], (i * wide + j) * 2);
    for (let j = 0, k = i * wide; i < along && j < around; j++, k++) index.set([k, k + wide, k + 1, k + 1, k + wide, k + wide + 1], (i * around + j) * 6);
  };
  for (let i = 0; i <= along; i++) addRing(i);
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('place', new THREE.BufferAttribute(places, 2));
  shape.setIndex(new THREE.BufferAttribute(index, 1));
  const mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec2 place;
      uniform float uTime;
      varying vec3 vPlace, vNormal, vAround, vAxis;
      varying vec3 vAt;
      // Whiskey leaves a bottle as a flat band that keeps turning, like a loose rope, while waves run down it.
      float bulge(float angle, float s) {
        float calm = smoothstep(-.3, .25, s);
        return 1. + calm * (mix(.34, .24, s) * cos(2. * (angle + 13. * s + .3 * sin(uTime * .6)))
          + .07 * cos(3. * angle - 9. * s + uTime * 1.7)
          + .06 * sin(24. * s - uTime * 6.5) + .035 * sin(61. * s - uTime * 16.5 + 2. * angle));
      }
      void main() {
        float angle = place.x, s = place.y, fall = max(s, 0.), fallen = fall * fall;
        // The middle of the stream here, and which way and how fast it runs.
        vec3 middle = vec3(3.2 - 4.1 * s, ${lip.toFixed(1)} - fallen * ${drop.toFixed(2)}, .35 * sin(fallen * 4.));
        vec3 pace = vec3(-4.1, -2. * fall * ${drop.toFixed(2)}, 2.8 * fall * cos(fallen * 4.));
        vec3 axis = normalize(pace), out1 = normalize(cross(vec3(0., 0., 1.), axis)), side = cross(axis, out1);
        float radius = .78 * pow(1. + fallen * ${(drop / 3.2).toFixed(4)}, -.25);
        // Under the surface the stream runs out into a point.
        radius *= max(.02, 1. - smoothstep(1., 1.011, s));
        vec3 away = out1 * cos(angle) + side * sin(angle);
        vec3 around = side * cos(angle) - out1 * sin(angle);
        float r = radius * bulge(angle, s);
        vec3 alongAngle = around * r + away * radius * (bulge(angle + .02, s) - bulge(angle - .02, s)) / .04;
        vec3 alongStream = pace + away * radius * (bulge(angle, s + .002) - bulge(angle, s - .002)) / .004;
        vNormal = normalize(cross(alongAngle, alongStream));
        if (dot(vNormal, away) < 0.) vNormal = -vNormal;
        vPlace = middle + away * r;
        vAround = around;
        vAxis = axis;
        vAt = vec3(angle / 6.28319, s, r);
        gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.);
      }`,
    fragmentShader: world.glsl + liquor + /* glsl */ `
      varying vec3 vPlace, vNormal, vAround, vAxis;
      varying vec3 vAt;
      void main() {
        // Long soft waves first, then a little fine texture that grows on the way down.
        float s = vAt.y;
        vec2 slope = .34 * ripples(vec2(vAt.x + .5 * s, s * 1.5 - uTime * .41)) + mix(.02, .07, s) * ripples(vec2(vAt.x * 3. - s, s * 4.6 - uTime * 1.24));
        slope /= 1. + .30 * distance(vPlace, cameraPosition);
        vec3 normal = normalize(vNormal + vAround * slope.x + vAxis * slope.y * .6);
        vec3 color = liquor(vPlace, normal, vAxis, vAt.z, 1.7);
        // Light runs down the ropes in long bright streaks.
        vec3 look = normalize(vPlace - cameraPosition);
        float thread = ripples(vec2(vAt.x * 2. + 1.3 * s, s * .55 - uTime * .149)).x + .6 * ripples(vec2(vAt.x * 5. + 2.1 * s, s * 1.1 - uTime * .30)).x;
        // Seen along the stream, the threads are all there is: bright lines that race toward the glass.
        float grazing = pow(1. - abs(dot(look, vNormal)), 2.), lines = smoothstep(-.05, .65, thread);
        color = mix(color, color * (.30 + .9 * lines) + vec3(1.9, .58, .05) * lines * lines * lines, .9 * grazing);
        for (int i = 0; i < 2; i++) {
          vec3 light = i == 0 ? normalize(vec3(.62, .30, -.72)) : normalize(vec3(-.35, .85, .4));
          float along = dot(vAxis, normalize(light - look));
          float shine = pow(max(0., 1. - along * along), 24.) * smoothstep(-.35, .5, dot(normal, light));
          color += (i == 0 ? vec3(3.0, 1.5, .42) : vec3(1.7, .70, .15)) * shine * smoothstep(.05, .60, thread);
        }
        // A thin dark outline, as liquid has. It also hides steps where the device does not smooth edges.
        float edge = abs(dot(look, vNormal));
        color *= mix(.3, 1., smoothstep(.5, 2.5, edge / max(fwidth(edge), .0001)));
        gl_FragColor = vec4(drown(color, vPlace), 1.);${ending}
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

// The top of the drink. Rings run out from the place where the stream hits.
function makeSurface(world, uniforms, hitAt, radius) {
  const shape = new THREE.RingGeometry(0, world.size.inner, 96, 64).rotateX(-Math.PI / 2).translate(0, world.size.surface, 0);
  const waves = /* glsl */ `
    uniform float uTime;
    // Everything that runs in circles around the stream. It presses a hollow into the drink, with a raised collar around it.
    // height() at the end of this file says the same in JavaScript.
    float ring(float d) {
      float rings = .085 * sin(d * 7.5 - uTime * 5.) * exp(-d * .5) + .035 * sin(d * 16. - uTime * 9.) * exp(-d * .8);
      float collar = (d - ${(radius * 1.7).toFixed(3)}) * 4.5;
      return rings * smoothstep(0., .8, d) - .45 * exp(-d * d * ${(1.4 / radius / radius).toFixed(2)}) + .30 * exp(-collar * collar);
    }
    float wave(vec2 at) {
      return ring(distance(at, ${hitAt}.xz)) + .06 * sin(at.x * 1.1 + uTime * .9) + .045 * sin(at.y * 1.5 - uTime * .7);
    }
    vec2 lean(vec2 at) {
      vec2 out1 = at - ${hitAt}.xz;
      float d = max(length(out1), .001);
      return out1 / d * (ring(d + .012) - ring(d - .012)) / .024 + vec2(.066 * cos(at.x * 1.1 + uTime * .9), .0675 * cos(at.y * 1.5 - uTime * .7));
    }`;
  const mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: waves + /* glsl */ `
      varying vec3 vPlace;
      void main() {
        vPlace = position + vec3(0., wave(position.xz), 0.);
        gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.);
      }`,
    fragmentShader: world.glsl + liquor + waves.replace('uniform float uTime;', '') + /* glsl */ `
      varying vec3 vPlace;
      // The cut glass with the lamps behind it, as the surface mirrors it from below.
      vec3 mirror(vec3 from, vec3 way) {
        float a = max(dot(way.xz, way.xz), .001), b = dot(from.xz, way.xz), c = dot(from.xz, from.xz) - ${(world.size.inner ** 2).toFixed(2)};
        float far = min((sqrt(max(0., b * b - a * c)) - b) / a, (from.y - ${world.size.floor.toFixed(1)}) / max(.001, -way.y));
        vec3 spot = from + way * far;
        // On its way out through the glass the light bends once more.
        vec3 inward = -normalize(vec3(spot.x, 0., spot.z) + .0001), leaving = refract(way, inward, 1.36);
        if (dot(leaving, leaving) < .01) leaving = reflect(way, inward);
        vec3 color = bar(leaving, 1.2) * 2.2;
        // Every tall cut turns the light a little further and has a bright edge.
        float off = abs(fract(atan(spot.z, spot.x) * 10. / 3.14159) - .5) * 2.;
        float blade = .6 * (1. - smoothstep(2.7, 7.6, spot.y)) * smoothstep(1.7, 2.3, spot.y), soft = .03 + 1.7 * length(fwidth(spot.xz));
        color = mix(color, bar(leaving + vec3(.4, .1, -.4), 1.2) * 1.4, 1. - smoothstep(blade - soft, blade + soft, off));
        color += vec3(1.3, .6, .13) * (1. - smoothstep(0., soft * 1.5, abs(off - blade))) * smoothstep(1.7, 2.3, spot.y) * min(1., .05 / soft);
        return mix(amber(way), color * whiskey(far * .5), exp(-far * .11));
      }
      void main() {
        vec2 at = vPlace.xz, slope = lean(at);
        slope += .13 * ripples(at * .06 + uTime * vec2(.008, .012)) + .03 * ripples(at * .19 - uTime * vec2(.021, .013));
        slope *= mix(1., .5, smoothstep(1.2, ${world.size.inner.toFixed(1)}, length(at)));
        vec3 normal = normalize(vec3(-slope.x, 1., -slope.y));
        vec3 look = normalize(vPlace - cameraPosition), color;
        if (look.y < 0.) {
          float skin = .04 + .96 * pow(1. - clamp(-dot(look, normal), 0., 1.), 5.);
          vec3 inside = refract(look, normal, 1. / 1.36);
          // Light falls in from the upper right, so waves glow on the side that leans toward it.
          float bright = .11 + .28 * exp(-distance(vPlace, cameraPosition) * 1.2) - 1.15 * dot(slope, vec2(.8, -.6)) + .10 * dot(ripples(at * .07 + inside.xz * .2 - uTime * .01), vec2(.7));
          float lit = max(0., bright) / (.55 + max(0., bright));
          color = mix(vec3(.10, .012, .0009), vec3(1.05, .24, .012), lit);
          // Hardly any light reaches the hollow under the stream.
          color *= mix(.16, 1., smoothstep(${(radius * .7).toFixed(3)}, ${(radius * 2.1).toFixed(3)}, distance(at, ${hitAt}.xz)));
          vec3 lights = bar(reflect(look, normal), .4);
          color = mix(color, lights * 1.5, skin) + lights * lights * .10;
        } else {
          vec3 leaving = refract(look, -normal, 1.36);
          // Straight up we see the bar through the surface. Further out it turns into a mirror.
          if (dot(leaving, leaving) < .01) color = mirror(vPlace, reflect(look, -normal));
          else color = bar(leaving, 1.5) * 2.2 + vec3(.9, .42, .08) * .35;
          color = drown(color, vPlace);
        }
        gl_FragColor = vec4(color, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

// Many small balls drawn at once. Each is a flat square that faces the camera, and the shader makes it round.
// path is shader code that sets center, axis, size and stretch from seed and uTime.
function makeBalls(uniforms, count, path, fragmentShader) {
  const shape = new THREE.InstancedBufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  shape.setIndex([0, 1, 2, 0, 2, 3]);
  let seed = 11 + count;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  shape.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, random), 4));
  shape.instanceCount = count;
  const mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 seed;
      uniform float uTime;
      varying vec3 vCenter, vRight, vUp;
      varying vec2 vAt;
      varying float vRadius;
      void main() {
        vec3 center, axis = vec3(0., 1., 0.);
        float size, stretch = 0.;
        ${path}
        // Drops wobble between long and flat on their way.
        vec3 look = normalize(center - cameraPosition), tall = axis - look * dot(axis, look);
        float side = length(tall), wide = 1. - .45 * stretch;
        vUp = (side > .01 ? tall / side : normalize(cross(look, vec3(1., 0., .01))));
        vRight = cross(look, vUp) * wide * size;
        vUp *= mix(wide, 1. + stretch, side) * size;
        vCenter = center;
        vRadius = size;
        vAt = position.xy;
        gl_Position = projectionMatrix * viewMatrix * vec4(center + vRight * vAt.x + vUp * vAt.y, 1.);
      }`,
    fragmentShader,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

// The start of every ball's shader: where on the ball are we, and how round is the edge. Outside the ball, edge is 0.
const round = /* glsl */ `
    varying vec3 vCenter, vRight, vUp;
    varying vec2 vAt;
    varying float vRadius;
    void main() {
      float r = length(vAt), soft = fwidth(r);
      float edge = 1. - smoothstep(1. - 1.5 * soft - .001, 1., r);
      vec3 look = normalize(vCenter - cameraPosition);
      vec3 normal = normalize((vRight * vAt.x + vUp * vAt.y) / vRadius - look * sqrt(max(0., 1. - r * r)));
      vec3 place = vCenter + normal * vRadius;`;

// It pauses between the bigger steps, so the page can move while the ride gets ready.
export async function makeLiquor(world) {
  const uniforms = { ...world.uniforms, uRipples: { value: makeRipples() } };
  await world.pause();
  const { lip, surface, floor, inner } = world.size, number = value => value.toFixed(3);
  const hit = world.stream(surface), radius = world.streamRadius(surface);
  const hitAt = `vec3(${number(hit.x)}, ${number(surface)}, ${number(hit.z)})`;

  const drop = world.glsl + liquor + round + /* glsl */ `
      vec3 color = liquor(place, normal, vec3(0.), vRadius, 2.6);
      gl_FragColor = vec4(color, edge);${ending}
    }`;

  // Drops that broke off and fall along with the stream.
  const falling = makeBalls(uniforms, 170, /* glsl */ `
    float s = fract(seed.x + uTime * .27), fallen = s * s;
    axis = normalize(vec3(-4.1, -2. * s * ${number(lip - surface)}, 0.));
    vec3 out1 = normalize(cross(vec3(0., 0., 1.), axis)), out2 = cross(axis, out1);
    size = mix(.03, .24, pow(seed.w, 4.)) * smoothstep(0., .1, s);
    float angle = 6.28319 * seed.z + s * 1.5, away = .66 + size + 1.9 * seed.y * seed.y * s;
    if (seed.w > .84) {
      // The big ones keep us company. They fall on the side where the flight goes around the stream, just out of its way.
      angle = 3.14159 * (1. + smoothstep(.27, .95, s)) + (seed.z < .5 ? -1. : 1.) * (.42 + .5 * fract(seed.z * 7.));
      away = 1.15 + .9 * seed.y;
    }
    center = vec3(3.2 - 4.1 * s, ${number(lip)} - fallen * ${number(lip - surface)}, .35 * sin(fallen * 4.))
      + (out1 * cos(angle) + out2 * sin(angle)) * away;
    stretch = .16 * sin(uTime * (7. + 5. * seed.y) + 40. * seed.w) + .22 * s;`, drop);

  // A crown of drops thrown up where the stream hits, over and over.
  const splash = makeBalls(uniforms, 190, /* glsl */ `
    float life = fract(seed.x + uTime * (.45 + .2 * seed.y)), t = life * 1.5, angle = 6.28319 * seed.z;
    vec2 out1 = vec2(cos(angle), sin(angle));
    float rise = 2.2 + 3.4 * seed.w;
    center = ${hitAt} + vec3(out1.x, 0., out1.y) * (.5 + (.35 + 2.1 * seed.y * seed.y) * t) + vec3(0., rise * t - 3.9 * t * t, 0.);
    axis = normalize(vec3(out1.x, 0., out1.y) * .7 + vec3(0., rise - 7.8 * t, 0.));
    size = mix(.018, .15, pow(seed.w, 5.)) * smoothstep(0., .08, life);
    stretch = .5 * exp(-t * 3.) + .12 * sin(uTime * 11. + 30. * seed.w);`, drop);

  // Air pulled under by the stream dives, spreads and climbs again. The rest just climbs.
  const bubbles = makeBalls(uniforms, 620, /* glsl */ `
    float angle = 6.28319 * seed.z;
    vec2 out1 = vec2(cos(angle), sin(angle));
    if (seed.w < .42) {
      float life = fract(seed.x + uTime * (.16 + .14 * seed.y));
      float deep = sin(3.14159 * pow(life, .6));
      center = ${hitAt} + vec3(out1.x, 0., out1.y) * (.12 + (.3 + 1.5 * seed.y) * life) + vec3(0., -(1.2 + 3.2 * seed.w) * deep, 0.);
      size = mix(.012, .10, pow(seed.y, 3.));
    } else {
      float life = fract(seed.x + uTime * (.05 + .10 * seed.y));
      center = vec3(out1.x, 0., out1.y) * ${number(inner * .97)} * sqrt(seed.y) + vec3(0., mix(${number(floor)}, ${number(surface)}, life), 0.);
      size = mix(.007, .075, pow((seed.w - .42) / .58, 6.));
    }
    center.xz += .05 * vec2(sin(uTime * 2.1 + 50. * seed.x), cos(uTime * 1.7 + 50. * seed.y));
    size *= 1. - smoothstep(${number(surface - .15)}, ${number(surface)}, center.y);`, world.glsl + round + /* glsl */ `
      // Beyond this angle air inside a liquid acts as a mirror: a bright ring around a clear middle.
      float mirror = smoothstep(.60, .80, r) * (1. - .8 * smoothstep(.90, 1., r));
      vec3 seen = reflect(look, normal);
      vec3 color = amber(seen) * (1.1 + 2.2 * smoothstep(-.3, .9, seen.y));
      vec2 toLight = vAt - vec2(.34, .42);
      float glint = 1. - smoothstep(.10, .16, length(toLight));
      float echo = .5 - .5 * smoothstep(0., .25, length(vAt + vec2(.40, .46)));
      color = mix(color, vec3(3.2, 2.1, .9), glint) + vec3(1., .5, .1) * echo;
      float away = distance(vCenter, cameraPosition);
      gl_FragColor = vec4(color, max(max(mirror * .8, echo * .5) + .05, glint) * edge * exp(-away * .22) * smoothstep(.02, .10, away));${ending}
    }`);

  await world.pause();
  const stream = makeStream(world, uniforms);
  await world.pause();
  const object = new THREE.Group();
  object.add(stream, falling, splash, makeSurface(world, uniforms, hitAt, radius), bubbles);
  return {
    object,
    update() {
      // Nothing under the surface can be seen from above, and the other way around.
      bubbles.visible = uniforms.uUnder.value > 0;
      falling.visible = splash.visible = !bubbles.visible;
    },
    // How high the drink stands at this place right now. The same waves as in makeSurface.
    height(x, z, time) {
      const d = Math.hypot(x - hit.x, z - hit.z), near = Math.min(1, d / .8), collar = (d - radius * 1.7) * 4.5;
      const rings = .085 * Math.sin(d * 7.5 - time * 5) * Math.exp(-d * .5) + .035 * Math.sin(d * 16 - time * 9) * Math.exp(-d * .8);
      return surface + rings * near * near * (3 - 2 * near) - .45 * Math.exp(-d * d * 1.4 / radius ** 2) + .3 * Math.exp(-collar * collar)
        + .06 * Math.sin(x * 1.1 + time * .9) + .045 * Math.sin(z * 1.5 - time * .7);
    },
  };
}
