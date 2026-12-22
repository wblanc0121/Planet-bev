// The cut glass, the ice and the neck of the bottle, made to match the order picture.
// What shines through is mostly the blurred bar, bent the way glass and ice bend it.
import * as THREE from './assets/vendor/three.module.min.js';

// Middle and edge length of each ice cube, in cm, and how far it is turned. The flight passes between the first and the last.
export const ice = [
  { place: [1.55, 4, -1.6], edge: 2.3, turn: [.08, .14, .05] },
  { place: [-1.7, 3.6, -2], edge: 1.9, turn: [.2, .5, -.12] },
  { place: [1.6, 3.8, 1.65], edge: 2.1, turn: [-.06, -.18, .1] },
];

const CUTS = 20;   // around the glass

const ending = `
    #include <tonemapping_fragment>
    #include <colorspace_fragment>`;

const vertexShader = /* glsl */ `
  varying vec3 vPlace, vNormal, vSpot;
  void main() {
    vSpot = position;
    vPlace = (modelMatrix * vec4(position, 1.)).xyz;
    vNormal = mat3(modelMatrix) * normal;
    gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.);
  }`;

// The lamp that catches every edge. It stands where the light in the drink comes from.
const lamp = /* glsl */ `
  vec3 glint(vec3 way, float sharp) { return vec3(3., 2.1, 1.1) * pow(max(dot(way, normalize(vec3(.45, .82, -.35))), 0.), sharp); }`;

function makeTumbler(world) {
  const { inner, outer, rim, floor, surface } = world.size;
  const middle = (inner + outer) / 2, round = (outer - inner) / 2;
  const wall = [[0, .02], [outer - .35, 0], [outer - .08, .1], [outer, .35], [outer, 1.75], [outer, rim - round]];
  for (let i = 1; i < 10; i++) wall.push([middle + round * Math.cos(i * Math.PI / 10), rim - round + round * Math.sin(i * Math.PI / 10)]);
  wall.push([inner, rim - round], [inner, surface], [inner, floor + .5], [inner - .15, floor + .15], [inner - .5, floor], [0, floor]);
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(wall.map(([x, y]) => new THREE.Vector2(x, y)), 120), new THREE.ShaderMaterial({
    uniforms: world.uniforms, side: THREE.FrontSide, vertexShader, transparent: true,
    fragmentShader: world.glsl + lamp + /* glsl */ `
      varying vec3 vPlace, vNormal, vSpot;
      float line(float off, float wide, float pixel) { return (1. - smoothstep(wide, wide + pixel * 1.8 + .004, abs(off))) * min(1., (wide + .004) / (pixel * .35 + .0001) + .35); }
      // The cuts on the outside: how the glass leans there, sideways and up, and how close the nearest edge is.
      vec3 cuts(vec3 at) {
        float n = atan(at.z, at.x) * ${CUTS / 2}. / 3.14159;
        // How much n changes from one pixel to the next. Its own slope would jump where the circle closes.
        vec2 right = dFdx(at.xz), up = dFdy(at.xz);
        float pixel = (abs(at.x * right.y - at.z * right.x) + abs(at.x * up.y - at.z * up.x)) / (dot(at.xz, at.xz) + .001) * ${CUTS / 2}. / 3.14159;
        float off = fract(n) - .5, u = abs(off) * 2.;
        if (at.y > 1.75) {
          // Tall blades, pointed at the top.
          float wide = .60 * (1. - smoothstep(2.7, 7.6, at.y)) * smoothstep(1.7, 2.3, at.y);
          float inside = 1. - smoothstep(wide - .02, wide + .02, u);
          return vec3(sign(off) * (.30 + .75 * u / max(wide, .05)) * inside, .10 * inside, max(line(u - wide, .004, 2. * pixel), line(u, .003, 2. * pixel) * inside) * smoothstep(.02, .20, wide));
        }
        // A band of crossed cuts at the foot.
        pixel += fwidth(at.y) / 1.75;
        float a = fract(n + at.y / 1.75) - .5, b = fract(n - at.y / 1.75) - .5;
        return vec3((a > 0. ? .5 : -.5) + (b > 0. ? .3 : -.3), (a > 0. ? .45 : -.45) - (b > 0. ? .45 : -.45),
          max(max(line(a, .006, pixel), line(b, .006, pixel)), line(at.y - 1.72, .01, fwidth(at.y))));
      }
      void main() {
        vec3 look = normalize(vPlace - cameraPosition), normal = normalize(vNormal);
        if (dot(look, normal) > 0.) normal = -normal;
        vec3 outward = normalize(vec3(vPlace.x, 0., vPlace.z) + .0001);
        float facing = clamp(-dot(look, normal), 0., 1.), side = dot(normal, outward);
        float skin = mix(.04, .006, uUnder) + .96 * pow(1. - facing, 5.);
        vec3 color, facet = normal, rounded = outward;
        vec3 edge = vec3(0.);
        if (side > .5) {
          // From outside, through the cuts.
          edge = cuts(vPlace);
          facet = normalize(outward + vec3(-outward.z, 0., outward.x) * edge.x + vec3(0., 1., 0.) * edge.y);
          vec3 inside = refract(look, facet, 1. / 1.5);
          color = bar(inside, 1.5) * .7;
          float lit = .5 + .5 * dot(facet, normalize(vec3(.5, .3, -.6)));
          color = mix(color, mix(vec3(.12, .016, .001), vec3(.95, .27, .02), lit * lit), (1. - smoothstep(${(surface - .3).toFixed(2)}, ${surface.toFixed(2)}, vPlace.y)) * smoothstep(.5, 1.2, vPlace.y));
        } else {
          // From inside, or down through the rim: the light comes in through the cuts on the far side of the wall.
          vec3 inside = refract(look, normal, mix(1., 1.36, uUnder) / 1.5);
          vec3 spot = vPlace + inside * min(2.5, .6 / max(.1, abs(dot(inside, outward))));
          vec3 out2 = normalize(vec3(spot.x, 0., spot.z) + .0001);
          edge = cuts(spot);
          facet = normalize(out2 + vec3(-out2.z, 0., out2.x) * edge.x + vec3(0., 1., 0.) * edge.y);
          rounded = out2;
          vec3 leaving = refract(inside, -facet, 1.5);
          if (dot(leaving, leaving) < .01) leaving = reflect(inside, -facet);
          color = bar(leaving, 1.) * 1.3;
        }
        // Every cut has its own side in the light and its own side in the dark, and only some edges flash.
        float lit = max(0., dot(facet, normalize(vec3(.62, .10, -.78))));
        color = color * (.55 + .9 * lit) + vec3(1., .50, .13) * .30 * pow(lit, 5.);
        if (uUnder > .5) {
          // Close up, the two sides of an edge are far apart in brightness. It takes its light from neither, or it breaks into beads.
          float shine = max(0., dot(rounded, normalize(vec3(.62, .10, -.78))));
          color = mix(color, vec3(1., .60, .24) * (.14 + .75 * shine * shine) + bar(reflect(look, rounded), 1.5) * .8, edge.z * .85);
        } else color += edge.z * (vec3(1., .62, .26) * (.03 + .9 * pow(lit, 3.)) + bar(reflect(look, facet), 0.) * .9) * step(vPlace.y, 8.9);
        vec3 mirrored = reflect(look, normal);
        color = mix(color, bar(mirrored, .7) * 1.4, skin) + glint(mirrored, 60.) * step(.5, 1. - uUnder);
        // The drink climbs a little up the wall.
        color += vec3(1.1, .46, .07) * exp(-pow((vPlace.y - ${(surface + .06).toFixed(2)}) * 9., 2.)) * step(side, -.5);
        // From above, the counter shows through the plain parts of the wall. Whatever is bright covers it.
        float clear = max(uUnder, step(.5, side) * (1. - smoothstep(${surface.toFixed(2)}, ${(surface + .2).toFixed(2)}, vPlace.y)));
        clear = max(clear, clamp(.24 + .7 * abs(edge.x) + skin + edge.z * .5 + dot(color, vec3(.45)), 0., 1.));
        // The closer we get to the wall, the more it stands out of the haze.
        gl_FragColor = vec4(drown(color, mix(cameraPosition, vPlace, .55)), clear);${ending}
      }`,
  }));
  mesh.renderOrder = -2;
  return mesh;
}

// Cracks and tiny frozen bubbles, drawn once.
function makeFrost() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const draw = canvas.getContext('2d');
  let seed = 5;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  draw.fillRect(0, 0, 512, 512);
  draw.globalCompositeOperation = 'lighter';
  draw.lineCap = 'round';
  draw.strokeStyle = '#f00';   // cracks
  draw.fillStyle = '#0f0';     // pits and bubbles
  const crack = (x, y, way, steps, wide) => {
    for (let i = 0; i < steps; i++) {
      const nextX = x + 8 * Math.cos(way), nextY = y + 8 * Math.sin(way);
      draw.globalAlpha = .2 + .3 * wide;
      draw.lineWidth = wide;
      draw.beginPath();
      draw.moveTo(x, y);
      draw.lineTo(nextX, nextY);
      draw.stroke();
      [x, y] = [nextX, nextY];
      way += (random() - .5) * (random() < .25 ? 2.2 : .5);
      if (wide > .5 && random() < .34) crack(x, y, way + (random() < .5 ? -1 : 1) * (.5 + .8 * random()), Math.round(steps * .6), wide * .64);
    }
  };
  for (let i = 0; i < 9; i++) crack(120 + 270 * random(), 120 + 270 * random(), 6.3 * random(), 17, 2.3);
  for (let i = 0; i < 420; i++) {
    draw.globalAlpha = .15 + .5 * random();
    draw.beginPath();
    draw.arc(512 * random(), 512 * random(), .5 + 1.4 * random() ** 3, 0, 7);
    draw.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function makeIce(world, { place, edge, turn }, uFrost) {
  // A block with corners that have melted round, and sides that are no longer quite flat.
  const shape = new THREE.BoxGeometry(1, 1, 1, 14, 14, 14), at = shape.attributes.position, normals = shape.attributes.normal;
  const spot = new THREE.Vector3(), core = new THREE.Vector3(), round = .11, reach = .5 - round;
  for (let i = 0; i < at.count; i++) {
    spot.fromBufferAttribute(at, i);
    core.copy(spot).clampScalar(-reach, reach);
    spot.sub(core).normalize();
    normals.setXYZ(i, spot.x, spot.y, spot.z);
    const melt = 1 + .025 * Math.sin(core.x * 7 + edge * 5) * Math.cos(core.y * 6 + core.z * 5);
    core.addScaledVector(spot, round).multiplyScalar(melt);
    at.setXYZ(i, core.x, core.y, core.z);
  }
  const mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({
    uniforms: { ...world.uniforms, uFrost, uTurn: { value: new THREE.Matrix3() }, uEdge: { value: edge } }, transparent: true,
    vertexShader,
    fragmentShader: world.glsl + lamp + /* glsl */ `
      uniform sampler2D uFrost;
      uniform mat3 uTurn;
      uniform float uEdge;
      varying vec3 vPlace, vNormal, vSpot;
      // A sheet of cracks somewhere inside the block, crossed by the light on its way through.
      float sheet(vec3 from, vec3 way, float end, vec3 face, float at, vec2 shift) {
        face = normalize(face);
        float along = dot(way, face), t = (at - dot(from, face)) / (abs(along) < .03 ? .03 : along);
        if (t < 0. || t > end) return 0.;
        vec3 spot = from + way * t, side = normalize(cross(face, vec3(.31, .17, .93)));
        vec2 uv = vec2(dot(spot, side), dot(spot, cross(face, side)));
        return texture2D(uFrost, uv * .85 + shift).r * (1. - smoothstep(.2, .62, length(uv))) * (.3 + .7 * abs(along));
      }
      // How close a point on the block is to one of its twelve edges: 0 on a side, 1 on the edge.
      float corner(vec3 at) { at = abs(at); return at.x + at.y + at.z - max(at.x, max(at.y, at.z)) - min(at.x, min(at.y, at.z)); }
      void main() {
        vec3 look = normalize(vPlace - cameraPosition), sides = abs(vSpot);
        vec2 flat1 = sides.x > sides.y && sides.x > sides.z ? vSpot.yz : sides.y > sides.z ? vSpot.xz : vSpot.xy;
        // Melting leaves soft waves on the sides.
        vec3 normal = normalize(vNormal + uTurn * (.07 * sin(vSpot.yzx * 11. + uEdge * 4.) + .05 * sin(vSpot.zxy * 23. + 1.)));
        float facing = clamp(-dot(look, normal), 0., 1.);
        // Everything inside the block is worked out in its own space, where it is a cube from -.5 to .5.
        vec3 bent = refract(look, normal, mix(1. / 1.31, 1.03, uUnder));
        if (dot(bent, bent) < .01) bent = look;
        vec3 way = bent * uTurn;
        vec3 ends = (sign(way) * .5 - vSpot) / (sign(way) * max(abs(way), .001));
        float end = max(0., min(ends.x, min(ends.y, ends.z)));
        vec3 far = vSpot + way * end;
        vec3 wall = normalize(sign(far) * pow(abs(far) * 2., vec3(14.)) + .06 * sin(far.yzx * 13. + 2.) + .0001);
        vec3 leaving = refract(way, -wall, mix(1.31, .97, uUnder));
        if (dot(leaving, leaving) < .01) leaving = reflect(way, -wall);
        leaving = uTurn * leaving;
        vec3 exit = vPlace + bent * end * uEdge;
        float cracks = sheet(vSpot, way, end, vec3(.8, .1, .6), .05, vec2(.5)) + .8 * sheet(vSpot, way, end, vec3(-.35, .5, .8), -.12, vec2(.2, .7)) + .7 * sheet(vSpot, way, end, vec3(.2, .95, -.2), .14, vec2(.8, .3));
        // The edges on the far side show through the block. They are what makes it look clear.
        float back = smoothstep(.36, .47, corner(far)), front = smoothstep(.36, .46, corner(vSpot));
        float lit = .5 + .5 * dot(leaving, normalize(vec3(.62, .30, -.72)));
        vec3 mirrored = reflect(look, normal), color;
        float clear = 1.;
        if (uUnder > .5) {
          // Ice almost disappears in whiskey. Its edges, its cracks and the pits in its sides give it away.
          float edge = smoothstep(.80, .985, sqrt(1. - facing * facing)), pits = texture2D(uFrost, flat1 * .8 + .5).g;
          color = mix(amber(leaving), amber(mirrored) * 1.5, edge * .8) * (.62 + .5 * lit) + vec3(1.2, .70, .27) * (cracks * .8 + pits * .35);
          color += vec3(1.1, .52, .12) * (back * .16 + front * .5 * lit) + glint(mirrored, 90.) * .4;
          clear = clamp(.16 + .42 * edge + .7 * cracks + .5 * pits + .22 * back + .45 * front, 0., .96);
        } else {
          vec3 warm = mix(vec3(.05, .007, .0005), vec3(.80, .235, .018), lit * lit * lit);
          color = mix(bar(leaving, .6) * 1.4, warm, 1. - smoothstep(${(world.size.surface - .8).toFixed(2)}, ${(world.size.surface + .5).toFixed(2)}, exit.y));
          color = color * (1. - .55 * back) + vec3(1., .46, .10) * smoothstep(.43, .49, corner(far)) * .5 * lit;
          color += vec3(1., .84, .62) * cracks * .38;
          color = mix(color, bar(mirrored, .5) * 1.6, .03 + .97 * pow(1. - facing, 5.)) + glint(mirrored, 70.) + pow(bar(mirrored, 0.), vec3(1.6)) * .12;
          color += vec3(1., .74, .42) * front * (.10 + .55 * pow(max(0., dot(normal, normalize(vec3(.45, .6, -.6)))), 3.));
        }
        gl_FragColor = vec4(drown(color, vPlace), clear);${ending}
      }`,
  }));
  mesh.position.set(...place);
  mesh.rotation.set(...turn);
  mesh.updateMatrixWorld();
  mesh.material.uniforms.uTurn.value.setFromMatrix4(mesh.matrixWorld);
  mesh.scale.setScalar(edge);
  mesh.renderOrder = -1;   // behind the bubbles
  return mesh;
}

// The bottle lies on its side with the mouth toward the glass. The whiskey inside makes it glow.
function makeBottle(world) {
  const { lip } = world.size;
  const side = [[.92, 3], [.92, .2], [.98, .03], [1.14, 0], [1.33, .04], [1.42, .2], [1.42, .42], [1.34, .58], [1.2, .64]];
  for (let d = .72; d < 2.9; d += .06) side.push([1.19 + .13 * Math.max(0, Math.sin((d - .72) * 8.6)) ** .7, d]);
  side.push([1.2, 2.95], [1.46, 3.02], [1.5, 3.16], [1.46, 3.3], [1.2, 3.4], [1.17, 5.2], [1.3, 6.3], [1.9, 7.6], [2.9, 9], [3.5, 10.6], [3.6, 13], [3.6, 26], [0, 27]);
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(side.map(([x, y]) => new THREE.Vector2(x, y)), 72).rotateZ(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: world.uniforms, side: THREE.FrontSide, vertexShader,
    fragmentShader: world.glsl + lamp + /* glsl */ `
      varying vec3 vPlace, vNormal, vSpot;
      void main() {
        vec3 look = normalize(vPlace - cameraPosition), normal = normalize(vNormal), axis = vec3(1., 0., 0.);
        if (dot(look, normal) > 0.) normal = -normal;
        float facing = clamp(-dot(look, normal), 0., 1.), radius = length(vSpot.yz);
        vec3 inside = refract(look, normal, 1. / 1.45);
        vec3 across = inside - axis * dot(inside, axis);
        float reach = 2. * radius * max(0., -dot(across, normal)) / max(.08, dot(across, across));
        vec3 wall = normalize(normal * radius + across * reach);
        wall = normalize(vec3(0., wall.y, wall.z) + axis * normal.x);
        vec3 leaving = refract(inside, -wall, 1.45);
        if (dot(leaving, leaving) < .01) leaving = reflect(inside, -wall);
        // Clear glass at the lip, whiskey behind it.
        float full = smoothstep(.5, .9, vSpot.x);
        vec3 color = bar(leaving, 1.) * 1.4 * mix(vec3(1., .9, .75), whiskey(reach * .7), full);
        float sun = .5 + .5 * dot(normal, normalize(vec3(.3, -.5, -.6)));
        float flow = .5 + .5 * sin(vSpot.x * 2.1 + uTime * 3. + 2.5 * sin(wall.z * 4. + vSpot.x * .9));
        color += vec3(.86, .27, .020) * (.03 + .30 * sun * sun * flow) * smoothstep(0., 1.6, reach) * full;
        vec3 mirrored = reflect(look, normal);
        float skin = .04 + .96 * pow(1. - facing, 5.);
        color = mix(color, bar(mirrored, .7) * 1.4, skin) + glint(mirrored, 40.) + bar(mirrored, .3) * .10;
        gl_FragColor = vec4(drown(color, vPlace), 1.);${ending}
      }`,
  }));
  mesh.position.set(3.2, lip, 0);
  return mesh;
}

// Light that has gone through the glass and the whiskey and falls on the counter in golden streaks.
function makeStreaks(world) {
  const { outer } = world.size;
  const mesh = new THREE.Mesh(new THREE.RingGeometry(outer - .4, 20, 96, 24).rotateX(-Math.PI / 2).translate(0, .03, 0), new THREE.ShaderMaterial({
    uniforms: world.uniforms, vertexShader, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    fragmentShader: world.glsl + /* glsl */ `
      varying vec3 vPlace, vNormal, vSpot;
      void main() {
        float far = length(vPlace.xz) - ${outer.toFixed(1)}, turn = atan(vPlace.z, vPlace.x);
        // They point away from the lamp.
        float away = max(0., dot(normalize(vPlace.xz), normalize(vec2(-.75, .6))));
        float rays = pow(.5 + .5 * sin(turn * ${CUTS}. + .4 * sin(uTime * .5)), 6.) + .6 * pow(.5 + .5 * sin(turn * 31. + 1.3 + .3 * sin(uTime * .7)), 9.) + .35 * pow(.5 + .5 * sin(turn * 67. + far), 4.);
        float waves = .7 + .3 * sin(far * 2.2 - uTime * .8 + 3. * sin(turn * 5.));
        vec3 color = vec3(1.2, .50, .09) * (rays * waves * exp(-far * .24) * pow(away, 1.5) + .55 * exp(-far * 1.1));
        gl_FragColor = vec4(color * smoothstep(-.4, .1, far), 1.);${ending}
      }`,
  }));
  return mesh;
}

export function makeGlass(world) {
  const object = new THREE.Group(), uFrost = { value: makeFrost() };
  const bottle = makeBottle(world), streaks = makeStreaks(world);
  object.add(makeTumbler(world), ...ice.map(cube => makeIce(world, cube, uFrost)), bottle, streaks);
  return {
    object,
    update() { bottle.visible = streaks.visible = !world.uniforms.uUnder.value; },
  };
}
