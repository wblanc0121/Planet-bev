// Sizes, places and light that every part of the ride shares.
// 1 unit is 1 cm. y points up, and the glass stands around the middle, on y 0.
import * as THREE from './assets/vendor/three.module.min.js';

export const size = {
  lip: 34,        // height of the bottle's lip, where the whiskey comes out
  rim: 9,         // top of the glass
  inner: 3.7,     // radius inside the glass
  outer: 4.3,
  surface: 4.6,   // top of the drink
  floor: .8,      // bottom of the drink
};

// The middle of the stream at height y. It leaves the bottle sideways and falls into a curve.
export function stream(y, target = new THREE.Vector3()) {
  const fallen = Math.max(0, size.lip - y) / (size.lip - size.surface);
  return target.set(3.2 - 4.1 * Math.sqrt(fallen), y, .35 * Math.sin(fallen * 4));
}

// Whiskey gets thinner as it falls faster.
export const streamRadius = y => .78 * (1 + Math.max(0, size.lip - y) / 3.2) ** -.25;

// The blurred bar around us, cut from the lights and the wood in the order picture and laid around the whole horizon.
async function makeBar() {
  const picture = new Image();
  picture.src = './assets/order-pour.webp';
  await picture.decode();
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const draw = canvas.getContext('2d');
  const night = draw.createLinearGradient(0, 0, 0, 512);
  for (const [stop, color] of [[0, '#120805'], [.35, '#1c0d06'], [.56, '#2b1408'], [.75, '#170a05'], [1, '#0a0403']]) night.addColorStop(stop, color);
  draw.fillStyle = night;
  draw.fillRect(0, 0, 1024, 512);
  // Bright toward the back and the right, as in the picture. Dimmer behind the camera.
  for (const [left, bright, flip] of [[205, 1, false], [615, .75, true], [-205, .5, true], [819, .5, true]]) {
    draw.save();
    draw.globalAlpha = bright;
    draw.translate(flip ? left + 410 : left, 0);
    draw.scale(flip ? -1 : 1, 1);
    draw.drawImage(picture, 930, 0, 970, 415, 0, 105, 410, 180);
    draw.drawImage(picture, 930, 440, 970, 388, 0, 285, 410, 130);
    draw.restore();
  }
  // Straight down, the wood ends in the glow of the drink itself.
  const glow = draw.createLinearGradient(0, 330, 0, 512);
  for (const [stop, color] of [[0, 'rgba(48,20,7,0)'], [.45, 'rgba(58,24,8,.85)'], [.75, 'rgba(92,40,11,1)'], [1, 'rgba(140,64,16,1)']]) glow.addColorStop(stop, color);
  draw.fillStyle = glow;
  draw.fillRect(0, 330, 1024, 182);
  // Lamps above the counter.
  draw.globalCompositeOperation = 'lighter';
  for (const [x, y, radius, strength] of [[330, 62, 46, .9], [470, 40, 34, .7], [690, 70, 40, .55], [120, 55, 30, .4]]) {
    const lamp = draw.createRadialGradient(x, y, 0, x, y, radius);
    lamp.addColorStop(0, `rgba(255,214,150,${strength})`);
    lamp.addColorStop(.55, `rgba(255,160,70,${strength * .55})`);
    lamp.addColorStop(1, 'rgba(255,120,40,0)');
    draw.fillStyle = lamp;
    draw.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

// For the shaders of every part. Colors are linear. End main() with <tonemapping_fragment> and <colorspace_fragment>.
export const glsl = /* glsl */ `
  uniform sampler2D uBar;
  uniform float uTime;
  uniform float uUnder;   // 1 while the camera is below the surface of the drink

  // What the bar looks like in this direction. blur 0 is sharpest, 3 is soft, 6 only a mood.
  vec3 bar(vec3 way, float blur) {
    way = normalize(way);
    vec2 at = vec2(atan(way.z, way.x) / 6.28319 + .5, asin(clamp(way.y, -1., 1.)) / 3.14159 + .5);
    vec3 light = textureLod(uBar, at, blur).rgb;
    return light * (1. + 7. * light.r * light.r);   // lamps are far brighter than a picture can hold
  }
  // What is left of white light after this many cm of whiskey: gold when thin, amber, then deep red brown.
  vec3 whiskey(float cm) { return exp(-cm * vec3(.10, .52, 1.75)); }
  // The glow of the drink itself, looking this way from inside it. Shafts of light come down from the upper right.
  vec3 amber(vec3 way) {
    vec3 sun = normalize(vec3(.45, .82, -.35));
    float near = dot(way, sun);
    vec3 off = way - sun * near;
    float turn = atan(off.z, off.x);
    float shafts = (.5 + .5 * sin(turn * 7. + uTime * .35)) * (.5 + .5 * sin(turn * 17. - uTime * .5)) + .4 * (.5 + .5 * sin(turn * 41. + uTime * .3));
    vec3 color = mix(vec3(.10, .014, .001), vec3(.98, .235, .013), smoothstep(-.95, .8, near));
    return color + vec3(1.2, .50, .07) * (pow(max(near, 0.), 14.) * 1.1 + shafts * smoothstep(-.2, .9, near) * .26);
  }
  // Seen from below the surface, everything sinks into that glow with distance. Above the surface nothing changes.
  vec3 drown(vec3 color, vec3 place) {
    vec3 way = place - cameraPosition;
    float far = length(way) * uUnder;
    return far > 0. ? mix(amber(way / far), color * whiskey(far * .5), exp(-far * .2)) : color;
  }
`;

export async function makeWorld() {
  const bar = await makeBar();
  return { size, stream, streamRadius, glsl, uniforms: { uBar: { value: bar }, uTime: { value: 0 }, uUnder: { value: 0 } } };
}
