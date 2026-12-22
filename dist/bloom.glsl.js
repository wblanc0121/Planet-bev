// What happens inside a planet while it fades into the next: a head of foam, then a whirl of wine.
export const bloom = /* glsl */ `
  // The size of one canvas pixel, measured like ball below. Bubbles too small to see fade out before they shimmer.
  float b_pixel = .004;

  float b_hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * .1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  vec2 b_hash2(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xx + q.yz) * q.zy);
  }
  float b_noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(b_hash(i), b_hash(i + vec2(1, 0)), f.x),
               mix(b_hash(i + vec2(0, 1)), b_hash(i + vec2(1, 1)), f.x), f.y);
  }
  // Folds of light: bright, thin creases with soft slopes.
  float b_folds(vec2 p) {
    float sum = 0., size = .5;
    for (int i = 0; i < 3; i++) {
      float crease = 1. - abs(2. * b_noise(p) - 1.);
      sum += size * crease * crease;
      p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
      size *= .5;
    }
    return sum;
  }

  // Round bubbles pressed together above a line. Each grows from nothing as the line sinks past it.
  // xyz is the direction the surface faces, w is how much of it covers what is behind.
  vec4 b_froth(vec2 p, float count, float share, float line) {
    // Turned a little, so the rows they are laid out in do not show.
    p = mat2(.88, .475, -.475, .88) * p * count;
    vec2 cell = floor(p), f = fract(p);
    vec3 facing = vec3(0.);
    float top = 0.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 near = vec2(float(x), float(y));
      vec2 random = b_hash2(cell + near);
      float above = dot(cell + near + .5, vec2(-.475, .88)) / count - line;
      float radius = (.34 + .5 * random.x * random.x) * smoothstep(0., .3, above);
      vec2 d = f - near - .5 - .6 * (random.yx - .5);
      float rise = radius * radius - dot(d, d);
      if (random.y < share && rise > top) { top = rise; facing = vec3(d, sqrt(rise)) / radius; }
    }
    return vec4(facing, smoothstep(0., .35, facing.z));
  }

  // The light on small bubbles that climb in strings.
  float b_fizz(vec2 p, float count, float speed, float t) {
    p *= count;
    float column = floor(p.x), lot = b_hash(vec2(column, 5.3));
    p.y -= t * speed * (.7 + .6 * lot) + 31. * b_hash(vec2(column, 9.1));
    vec2 cell = floor(p), random = b_hash2(cell);
    float radius = .1 + .2 * random.x * random.x;
    vec2 d = (fract(p) - .5 - (.44 - radius) * (2. * b_hash2(cell + 17.) - 1.)) / radius;
    float r = length(d), soft = b_pixel * count / radius;
    float rim = smoothstep(.5, 1., r) * (1. - smoothstep(1. - soft, 1. + soft, r)) * max(0., .5 + .5 * dot(d, vec2(.55, .6)));
    float glint = 1. - smoothstep(.1, .3 + soft, length(d - vec2(.36, .42)));
    return step(random.y, .1 + .6 * lot * lot) * (rim + glint);
  }

  // Bubbles climb and gather into a head of foam, which then settles into the one the beer planet wears.
  vec4 b_beer(vec2 p, float fade, float lit, float t) {
    vec3 sun = vec3(.52, .5, .69);
    float thick = b_noise(p * 1.7 + vec2(t * .05, 2.));
    float line = 1.8 - 1.62 * smoothstep(0., .5, fade) + .42 * smoothstep(.5, 1., fade)
      + .6 * (thick - .5) + .22 * (b_noise(p * 5. + 3.) - .5);
    vec4 fine = vec4(0.), middle = vec4(0.), glass = vec4(0.);
    if (p.y > line - .3) {
      fine = b_froth(p, 27., 1., line + .04);
      middle = b_froth(p + 1.7, 12., .5, line + 1.7);
      glass = b_froth(p + 4.1, 5.3, .22, line + 4.04);
    }
    float seen = smoothstep(1.5, 5., .037 / b_pixel);
    float shade = mix(.74, .5 + .42 * dot(fine.xyz, sun), seen);
    shade = mix(shade, .42 + .56 * max(0., dot(middle.xyz, sun)), middle.w);
    // Loose bubbles at the edge, a closed cream further up.
    float cream = smoothstep(.02, .45, p.y - line);
    shade = mix(.5, shade, max(max(fine.w, middle.w), glass.w));
    vec3 color = mix(vec3(.84, .51, .17), vec3(1., .93, .74), smoothstep(.12, .92, shade + .2 * (thick - .5)));
    color += .2 * middle.w * smoothstep(.97, .992, dot(middle.xyz, sun));
    vec3 pane = mix(color * vec3(.95, .68, .30), vec3(1., .94, .80), pow(max(0., 1. - glass.z), 2.2));
    pane += vec3(1., .95, .82) * smoothstep(.968, .985, dot(glass.xyz, sun));
    color = mix(color, pane, glass.w);
    color *= mix(vec3(.50, .27, .08), vec3(1.05, 1., .93), lit);
    float foam = max(cream, .8 * max(max(fine.w, middle.w), .7 * glass.w)) * .6 * (1. - smoothstep(.72, 1., fade));

    float fizz = b_fizz(p, 15., 2.4, t) * seen + b_fizz(p + 1.3, 7., 1.3, t);
    fizz *= 1.1 * smoothstep(0., .25, fade) * (1. - smoothstep(.8, 1., fade)) * (.35 + .65 * lit);
    float a = foam + (1. - foam) * min(fizz, 1.);
    return vec4(mix(vec3(1., .82, .45), color, foam / max(a, .001)), a);
  }

  // The beer turns once around its middle. Its gold and cream are wound up into red wine.
  vec4 b_wine(vec2 p, float fade, float lit, float t) {
    vec2 d = p - vec2(-.02, .28);
    float r = length(d) + .001;
    float cloud = b_noise(p * 2. + 5.);
    float shows = .68 * (1. - smoothstep(-.3, .4, r - 2.1 * smoothstep(0., .5, fade) + .5 * (cloud - .5)))
      * smoothstep(0., .3, fade) * (1. - smoothstep(.5, 1., fade));
    if (shows < .004) return vec4(0.);
    float turn = 1.9 * log(r) + 6.2832 * fade;
    vec2 q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * d / r * 1.7 + vec2(.6 * log(r) + t * .05, .35 * cloud);
    float ink = b_folds(q);
    float slope = clamp(3.4 * (ink - b_folds(q + vec2(.04, .055))), 0., 1.);
    float red = smoothstep(.1, .55, fade + .5 * (.45 - ink));
    vec3 dark = mix(vec3(.26, .10, .006), vec3(.07, .002, .018), red);
    vec3 body = mix(vec3(.80, .45, .04), vec3(.46, .010, .065), red);
    vec3 bright = mix(vec3(1., .88, .62), vec3(.92, .09, .19), red);
    vec3 color = mix(dark, body, smoothstep(.05, .62, ink + .25 * lit));
    color = mix(color, bright, smoothstep(.42, .95, ink) * (.25 + .75 * lit));
    color += mix(vec3(.9, .6, .25), vec3(1., .22, .34), red) * pow(slope, 1.4) * (.15 + .7 * lit);
    color *= (.3 + .8 * lit) * (.35 + .65 * smoothstep(0., .28, r));
    return vec4(color, shows);
  }

  // rgb is what to draw, a is how much of it shows. At rest, when fade is 0 or 1, nothing does.
  // ball: 0 is the middle of the planet, length 1 its edge, y points up. kind: 0 whiskey to beer, 1 beer to wine. t: seconds.
  vec4 bloom(vec2 ball, float kind, float fade, float t) {
    float r = length(ball);
    if (r >= 1. || fade <= 0. || fade >= 1.) return vec4(0.);
    // The ring and the hop of the beer planet are in front, so they stay uncovered. Both are measured from the pictures.
    float ring = abs(ball.y + .11 - .42 * ball.x - .1 * ball.x * ball.x);
    float hop = smoothstep(.21, .3, length(ball - vec2(.63, -.46)));
    float open = smoothstep(.1, .22, ring) * mix(1., hop, smoothstep(.2, .7, kind < .5 ? fade : 1. - fade)) * (1. - smoothstep(.9, 1., r));
    if (open < .004) return vec4(0.);
    // Bend the flat liquid over a globe that is lit from the upper right, like the pictures.
    float depth = sqrt(1. - r * r);
    vec2 p = ball * (r > .001 ? asin(r) / r : 1.);
    float lit = smoothstep(-.6, 1., dot(vec3(ball, depth), vec3(.62, .42, .35))) * (.45 + .55 * smoothstep(0., .7, depth));
    vec4 inside;
    if (kind < .5) inside = b_beer(p, fade, lit, t);
    else inside = b_wine(p, fade, lit, t);
    return vec4(min(inside.rgb, 1.), inside.a * open);
  }
`;
