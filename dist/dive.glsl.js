// The liquids inside the three planets, drawn without pictures.
// p is centered on the screen, y points up and one unit is the screen height. t is in seconds.
export const liquids = /* glsl */ `
  // Set this to the size of one pixel in units of p, so fine detail fades out before it shimmers.
  float dv_pixel = .0015;

  float dv_hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * .1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  vec2 dv_hash2(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xx + q.yz) * q.zy);
  }
  float dv_noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(dv_hash(i), dv_hash(i + vec2(1, 0)), f.x),
               mix(dv_hash(i + vec2(0, 1)), dv_hash(i + vec2(1, 1)), f.x), f.y);
  }
  // Folds of light: bright, thin creases with soft slopes.
  float dv_folds(vec2 p) {
    float sum = 0., size = .5;
    for (int i = 0; i < 4; i++) {
      float crease = 1. - abs(2. * dv_noise(p) - 1.);
      sum += size * crease * crease;
      p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
      size *= .5;
    }
    return sum;
  }
  // How well something of this size can still be seen.
  float dv_seen(float size) { return smoothstep(1.5, 5., size / dv_pixel); }

  // Rising bubbles. x is light on the rim and the glint, y is the shade inside.
  vec2 dv_bubbles(vec2 p, float count, float rise, float share, float t) {
    float seen = dv_seen(.16 / count);
    p *= count;
    float column = floor(p.x);
    p.y -= t * rise * (.7 + .6 * dv_hash(vec2(column, 3.7))) + 31. * dv_hash(vec2(column, 9.1));
    vec2 cell = floor(p);
    vec2 random = dv_hash2(cell);
    float radius = .07 + .2 * random.x * random.x;
    vec2 middle = .5 + (.44 - radius) * (2. * dv_hash2(cell + 17.) - 1.);
    middle.x += .05 * sin(t * 2.3 + 6.3 * random.y);
    vec2 d = (fract(p) - middle) / radius;
    float r = length(d);
    float soft = dv_pixel * count / radius;
    float inside = 1. - smoothstep(1. - soft, 1. + soft, r);
    float rim = inside * smoothstep(.62, 1., r) * (.45 + .55 * dot(d, vec2(-.35, .75)));
    float glint = 1. - smoothstep(.1, .3 + soft, length(d - vec2(-.38, .42)));
    float glow = inside * smoothstep(.95, .2, length(d - vec2(.25, -.45))) * .3;
    return step(1. - share, random.y) * seen * vec2(max(rim, 0.) + glint + glow, inside * (1. - r * .6));
  }

  vec3 whiskey(vec2 p, float t) {
    vec2 q = p * vec2(1.1, 1.5);
    vec2 drift = vec2(dv_noise(q * 1.3 + vec2(0., t * .11)), dv_noise(q * 1.3 + vec2(5.2, -t * .09)));
    vec2 flow = q + 1.5 * drift + vec2(-t * .05, t * .035);
    float height = dv_folds(flow);
    float slope = height - dv_folds(flow + vec2(.035, .05));
    float light = smoothstep(-1.1, 1.2, p.x * .55 + p.y * .8 + 1.1 * (drift.x - .4));
    float body = clamp(height * 1.15 - .12 + .35 * light, 0., 1.);
    vec3 color = mix(vec3(.075, .017, .002), vec3(.46, .135, .012), smoothstep(.08, .62, body));
    color = mix(color, vec3(.93, .47, .07), smoothstep(.52, 1.05, body));
    color += vec3(1., .66, .24) * pow(clamp(slope * 4., 0., 1.), 1.5) * (.25 + .7 * light);
    color += vec3(1., .85, .5) * pow(smoothstep(.62, .98, height), 3.) * light * .7;
    vec2 small = dv_bubbles(p + .03 * drift, 15., .55, .16, t);
    vec2 large = dv_bubbles(p + 3.7, 5.5, .3, .2, t);
    color = mix(color, color * .72, max(small.y, large.y) * .6);
    return color + vec3(1., .72, .36) * (small.x * .5 + large.x * .62);
  }

  vec3 beer(vec2 p, float t) {
    float sway = dv_noise(vec2(p.x * 2.3, p.y * .9 - t * .22));
    float cloud = dv_noise(p * vec2(1.6, 1.1) + vec2(sway, -t * .12));
    vec2 flow = p * vec2(2.4, 1.15) + vec2(1.1 * sway, .8 * cloud - t * .1);
    float height = dv_folds(flow);
    float slope = height - dv_folds(flow + vec2(.05, .04));
    float light = smoothstep(-.9, .95, p.y * .75 + p.x * .3 + 1.2 * (cloud - .45));
    vec3 color = mix(vec3(.36, .13, .002), vec3(.86, .45, .015), smoothstep(.0, .8, height * .55 + light * .6));
    color = mix(color, vec3(1., .74, .12), smoothstep(.3, .95, height) * (.25 + .7 * light));
    color += vec3(1., .85, .35) * pow(clamp(slope * 3.5, 0., 1.), 1.4) * (.12 + .4 * light);
    // Fine fizz climbs in strings, as it does in a glass.
    float strings = smoothstep(.45, .8, dv_noise(vec2(p.x * 9. + sway, p.y * .5)));
    vec2 fizz = dv_bubbles(p + vec2(.02 * sway, 0.), 46., 4.2, .25 + .6 * strings, t);
    vec2 small = dv_bubbles(p + 1.3, 21., 2.1, .2 + .5 * strings, t);
    vec2 large = dv_bubbles(p + 5.9, 8., .9, .3, t);
    color *= 1. - .4 * clamp(.7 * small.y + large.y, 0., 1.) * vec3(.4, .7, 1.);
    return color + vec3(1., .92, .6) * (fizz.x * .5 + small.x * .55 + large.x * .7);
  }

  vec3 wine(vec2 p, float t) {
    // Ink in water: the space is folded again and again before the color is laid in.
    vec2 q = p * 1.9 + vec2(1.7, .4);
    float size = .55, turn = 1.3;
    for (int i = 0; i < 5; i++) {
      q += size * sin(q.yx * turn + vec2(t * .16, -t * .12) + float(i) * vec2(1.9, 2.7));
      size *= .62;
      turn *= 1.55;
    }
    float veil = dv_noise(p * 1.7 + vec2(t * .05, 4.));
    float ink = dv_folds(q * .55 + 2.);
    float slope = ink - dv_folds(q * .55 + vec2(2.03, 2.045));
    float light = smoothstep(-1., 1.1, p.x * .5 + p.y * .75 + 1.1 * (veil - .45));
    vec3 color = mix(vec3(.05, .001, .012), vec3(.34, .006, .04), smoothstep(.1, .62, ink + .2 * light));
    color = mix(color, vec3(.72, .025, .085), smoothstep(.42, .95, ink) * (.3 + .8 * light));
    color += vec3(1., .2, .27) * pow(clamp(slope * 4., 0., 1.), 1.5) * (.12 + .6 * light);
    color += vec3(1., .5, .5) * pow(smoothstep(.62, .98, ink), 3.) * light * .5;
    vec2 beads = dv_bubbles(p + 2.1, 8., .22, .12, t);
    return color * (1. - .3 * beads.y) + vec3(1., .5, .52) * beads.x * .5;
  }

  // Foam bubbles as little domes. x is 0 in the middle and 1 at the wall, y is lit from the upper left, z belongs to that bubble.
  vec3 dv_domes(vec2 p, float t) {
    vec2 cell = floor(p), f = fract(p), nearest = vec2(0.);
    float first = 9., second = 9., id = 0.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 near = vec2(float(x), float(y));
      vec2 random = dv_hash2(cell + near);
      vec2 d = f - near - .5 - .34 * sin(t * .5 + 6.283 * random);
      float distance = dot(d, d) * (.7 + .9 * random.x);
      if (distance < first) { second = first; first = distance; id = random.y; nearest = d; }
      else second = min(second, distance);
    }
    return vec3(sqrt(first / second), dot(nearest, vec2(-.6, .8)), id);
  }

  // rgb is the foam, a is how much it hides what is behind it.
  vec4 foam(vec2 p, float t) {
    float thick = dv_noise(p * 2.1 + vec2(t * .06, 2.));
    vec2 q = p + .04 * vec2(thick, dv_noise(p * 4. + 9. - t * .15));
    vec3 large = dv_domes(q * 9., t);
    vec3 small = dv_domes(q * 27. + 4.7, t * 1.4);
    float fine = mix(.5, small.x, dv_seen(.037));
    float big = smoothstep(.5, .56, large.z + .25 * (.5 - thick));
    vec3 cream = mix(vec3(.88, .70, .44), vec3(1., .95, .83), clamp(.2 + .75 * thick + .9 * small.y, 0., 1.));
    cream = mix(cream, vec3(1., .985, .94), smoothstep(.72, .98, fine) * .7);
    float wall = smoothstep(.70, .97, large.x);
    vec3 window = mix(vec3(.80, .50, .16), vec3(1., .86, .6), clamp(.45 + 1.1 * large.y, 0., 1.));
    window += (1. - smoothstep(.1, .24, length(vec2(large.x - .5, large.y - .23) * vec2(1., 2.)))) * .4;
    window = mix(window, vec3(1., .97, .88), wall);
    return vec4(mix(cream, window, big) * (.88 + .14 * thick), mix(1., .55 + .45 * wall, big));
  }
`;
