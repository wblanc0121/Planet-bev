// One planet turns into the next: the new drink runs along the ring, falls off it into the globe, and the two are stirred.
// The flow is real, but computed beforehand (art/planet-swirl). planet-swirl.webp holds when each drop of both changes turns new,
// what lies under the ring and the hop, how the ring, the hops and the grapes are cut out, and 24 moments of the stirring:
// where each drop came from and where it will end.
export const glass = { page: 'vec2(1024., 3008.)', reach: '1.25', steep: '40.' };

// Places are measured from the middle of the planet. Length 1 is its edge, y points up.
const line = /* glsl */ `
  float ring(float x) { return -.13 + .36 * x + .045 * x * x; }   // the middle of the ring, where it passes in front`;
const places = /* glsl */ `
  attribute vec2 aPosition;
  uniform vec2 uCover, uAnchor;
  uniform vec3 uDisc;
  uniform float uAspect;
  vec4 onPage(vec2 b) {
    vec2 uv = uDisc.xy + b * uDisc.z / vec2(uAspect, 1.);
    return vec4(((uv - uAnchor) / uCover + uAnchor) * 2. - 1., 0., 1.);
  }`;
export const vertexBall = places + /* glsl */ `
  varying vec2 vBall;
  void main() { gl_Position = onPage(vBall = aPosition); }`;

// The space around the planet, with the far side of the ring and its ends.
export const outside = /* glsl */ `
  precision highp float;
  varying vec2 vBall;
  uniform sampler2D uBefore, uAfter, uDye;
  uniform vec3 uDiscs[2];   // middle and radius of both planets in their pictures
  uniform vec3 uEnds;       // how far the new drink has come on the ring: in front, and behind at the right and at the left
  uniform vec3 uHand;       // where it points while it goes around the left end, and how far before or after that it is
  ${line}
  uniform float uAspect, uFrom, uFade, uShow, uHere, uDrop;
  void main() {
    vec2 b = vBall;
    // The planet shines in the colour that it has at its edge, on this side.
    // Light has no edges, so this change is soft, the softer the farther away, and bent like the orbit.
    float r = length(b) - 1., soft = .025 + .1 * r + .09 * smoothstep(0., .25, r);
    float share = smoothstep(-soft, soft, uFade - texture2D(uDye, vec2(.25 + .5 * uFrom, .5) + normalize(b + .3 * r * vec2(-b.y, b.x)) * vec2(.246, .492)).r);
    // The big drop at the lower right lies elsewhere in each picture. It changes in one go, or it would be there twice.
    vec2 drop = b - vec2(.81, -.953);
    share = mix(share, uDrop, 1. - smoothstep(.0075, .011, dot(drop, drop)));
    vec2 at = vec2((b.x + .1) / 1.55, (b.y - .097 - .354 * b.x) / .24);
    float near = 1. - smoothstep(.35, .8, abs(length(at) - 1.));
    // Nearly every spot shows only one of the two pictures, so the other one is not read there.
    vec3 last = vec3(0.), next = last;
    if (share < 1. || near > 0.) last = texture2D(uBefore, uDiscs[0].xy + b * uDiscs[0].z / vec2(uAspect, 1.)).rgb;
    float ringed = 0.;
    if (near > 0.) {
      // In front it is the same round nose as on the band over the planet, so that nothing jumps where one goes on as the other.
      vec2 nose = vec2(max(uEnds.x + .1 - b.x, 0.) / .15, (b.y - ring(b.x) + .012) / .125);
      float far = length(nose) + .0001;
      // Away from the ring there is only its light, so there the front is soft.
      float torn = .1 * (last.g - .3), wide = 1.2 * max(0., abs(length(at) - 1.) - .15), blurred = .12 + (b.x > 0. ? 6. * wide : 0.);   // at the left foam is high
      float front = mix(1., 1. - smoothstep(.94, 1.02, far + .07 * sin(11. * nose.y / far + 9. * uEnds.x)), smoothstep(-blurred, blurred, (uEnds.x + .1 - b.x) / .15));
      // Behind the planet it stands upright too. Around the left end it turns like a hand, or it would cut along the stream.
      float behind = smoothstep(-.02 - wide, .02 + wide, (at.x > 0. ? uEnds.y : uEnds.z) - at.x + torn);
      vec2 turn = vec2(at.x + .75, at.y) * vec2(1.55, .24);
      float swept = uHand.x * turn.y - uHand.y * turn.x + uHand.y * max(0., -turn.y * sign(uHand.y)) + uHand.z;
      float around = smoothstep(-.012 - .3 * wide, .012 + .3 * wide, swept + torn + .012 * sin(38. * length(turn)));
      ringed = turn.x < 0. ? around : mix(front, behind, smoothstep(0., .3, at.y));
    }
    share = mix(share, ringed, near);
    if (share > 0.) next = texture2D(uAfter, uDiscs[1].xy + b * uDiscs[1].z / vec2(uAspect, 1.)).rgb;
    // Colours are mixed as light, or red and gold turn to mud where they meet.
    vec3 color = share <= 0. ? last : share >= 1. ? next : sqrt(mix(last * last, next * next, share));
    gl_FragColor = vec4(color, 1.) * max(uShow, uHere * near * (uFade < .5 ? ringed : 1. - ringed));
  }`;

// What the stirring does to a place in the glass.
const stirring = /* glsl */ `
  uniform sampler2D uDye;    // red is when each drop turns new, green and blue how that changes to the right and up
  uniform sampler2D uFlow;   // 24 moments
  uniform vec4 uMoments;     // the places of the two around this one
  uniform vec2 uBetween;     // how far the stirring is, and how far between the two
  uniform float uFrom, uFade;
  // Where the drop here came from, and where it will end, as places in the flat glass: the edge of a ball shows more of the
  // liquid in less room. At the very edge nothing moves.
  vec4 stirred(vec2 b) {
    float depth = sqrt(max(0., 1. - dot(b, b)));
    vec2 p = b / (1. + .5708 * depth);
    vec4 rest = mix(texture2D(uFlow, uMoments.xy + p * .0985), texture2D(uFlow, uMoments.zw + p * .0985), uBetween.y) - .5;
    return p.xyxy + rest * vec4(uBetween.xx, 1. - uBetween.xx) * 2. * ${glass.reach} * smoothstep(.04, .36, depth);
  }
  vec3 dye(vec2 p) { return texture2D(uDye, vec2(.25 + .5 * uFrom, .5) + p * vec2(.25, .5)).rgb; }`;

export const inside = /* glsl */ `
  #extension GL_OES_standard_derivatives : enable
  precision highp float;
  varying vec2 vBall;
  uniform sampler2D uBareBeer, uBareDark;   // the planets without what floats on them: the beer, and the dark drink before or after it
  uniform float uShow, uHere, uTorn, uRisen;
  uniform vec3 uTint;    // what a thin layer of the dark drink swallows of red, green and blue
  uniform vec3 uThin;    // how fast it gets thick, how much more it swallows then, and how soon it ends on the side of the beer
  uniform vec2 uAlone;   // 1 while there are only the first threads of the new drink, and only the last ones of the old one
  ${stirring}
  // Back to the ball: the sine of a quarter turn.
  vec2 shown(vec2 p) { float q = dot(p, p); return p * (.75519 + q * (-.31056 + q * (.03831 - q * .00225))) + .5; }
  // How far the liquid has been drawn out here since it lay as in its picture. 1: not at all.
  float drawn(vec2 at) { return length(vec4(dFdx(at), dFdy(at))) / (.68 * dFdx(vBall.x)); }

  void main() {
    vec4 way = stirred(vBall);
    vec2 inBeer = shown(mix(way.zw, way.xy, uFrom)), inDark = shown(mix(way.xy, way.zw, uFrom)), pull = vec2(drawn(inBeer), drawn(inDark));
    // At the edge of the ball everything is seen from the side. The light of the pictures stays there as it is.
    float low = 1. - dot(vBall, vBall), middling = smoothstep(.02, .12, low);

    vec3 here = dye(way.xy);
    vec2 slope = (here.gb - .5) * ${glass.steep}, change = vec2(dot(slope, dFdx(way.xy)), dot(slope, dFdy(way.xy)));   // from one pixel to the next
    // Where far places have been pressed together, what lay between them is thinner than a hair. It has dissolved.
    float hair = mix(pull.y, pull.x, uFrom), ahead = uFade - here.r + uTorn * clamp(hair - 7.5, 0., 8.) * middling;
    float soft = .004 + .9 * length(change), share = smoothstep(-soft, soft, ahead);

    // Where the two meet, the dark drink is only a thin layer and beer shines through: whiskey is amber and copper there, wine
    // blood orange and ruby. The farther from the beer, the thicker it is, until only its own picture is left.
    float into = mix(-ahead, ahead, uFrom), deep = max(into, 0.) * uThin.x, veil = max(0., 1. - .45 * deep * deep);
    float thick = mix(1. - share, share, uFrom) * (1. - veil * veil * middling);
    // Bubbles do not stretch with the liquid. So the longer it has been drawn out, the softer is its picture, down to broad bands
    // of colour, or fine lines would run through it like the grain of wood. Wine has none, and its folds stay sharp.
    vec2 blur = min(1.5 * log2(max(vec2(1.), pull / 1.15)), 2.6) * vec2(1., 1. - uFrom) - .3;
    vec3 color = vec3(0.);
    if (thick > 0.) color = texture2D(uBareDark, inDark, blur.y).rgb;
    color *= color;   // from here on it is light. Colours mixed as in a picture would turn to mud
    if (thick < 1.) {
      vec3 beer = texture2D(uBareBeer, inBeer, blur.x).rgb, layer = uTint * max(0., 1. + uThin.y * deep - uThin.z * max(-into, 0.));
      // The bubbles lie on top, round and sharp. They go up, and a little along with the swirl.
      float fizz = smoothstep(1.5, 2.8, pull.x) * middling;
      if (fizz > 0.) beer = max(beer + vec3(1., .82, .5) * (texture2D(uBareBeer, mix(vBall / 2.08 + .5, inBeer, .05) - vec2(0., uRisen)).a - .5) * 5. * fizz, 0.);
      color = mix(beer * beer / (1. + layer * (1. + .5 * layer)), color, thick);
    }

    // The light from the right goes through all of it, so what is stirred glows, and each fold has a bright and a dark side.
    float middle = 4. * uFade * (1. - uFade);
    color *= mix(vec3(1.), color * 1.44 / (max(color.r, max(color.g, color.b)) + .001), .45 * middle);
    vec2 fold = change / vec2(dFdx(vBall.x), dFdy(vBall.y));
    float size = length(fold) + .5, far = ahead / size / .011, rim = max(0., 1. - .35 * far * far), side = smoothstep(-.6, .6, far);
    // The first threads and the last ones catch light only themselves. Beside them it would look like a scratch, and so it would
    // where a fold is thinner than a hair.
    rim *= rim * dot(fold, vec2(.83, .56)) / size * middle * (1. - uAlone.x * (1. - side) - uAlone.y * side) * mix(.3, 1., uFrom) * (1. - smoothstep(4., 8., hair));
    color *= 1. + (rim > 0. ? 2.4 : side) * rim;
    gl_FragColor = vec4(sqrt(min(color, 1.)), 1.) * max(uShow, uHere * (uFade < .5 ? share : 1. - share)) * smoothstep(.004, .028, low);
  }`;

// The ring in front is a band of its own that hangs down into the globe.
export const vertexBand = places + line + /* glsl */ `
  uniform float uSag;
  varying vec2 vRing;
  void main() {
    float x = aPosition.x, off = (x - .22) / .5;
    vRing = vec2(x, mix(-.24, .28, aPosition.y));
    gl_Position = onPage(vec2(x, ring(x) + vRing.y - uSag * exp(-off * off) * max(0., 1. - x * x)));
  }`;
export const band = /* glsl */ `
  #extension GL_OES_standard_derivatives : enable
  precision highp float;
  varying vec2 vRing;
  uniform sampler2D uRingBefore, uRingAfter, uRingBeer;
  uniform float uFrom, uFade, uShow, uHere, uFront, uPour, uTip;
  vec2 strip(float x, float d) { return vec2(x / 2.08 + .5, (d + .24) / .52); }
  float bump(float x) { x = max(0., 1. - .3 * x * x); return x * x; }
  // Bubbles of different sizes, one in each cell at most. The light comes from above on the right, so each has a glint there and a
  // bright lower left. x: how bright it is, y: how dark, z: how much of the place it covers.
  vec3 froth(vec2 p, float share) {
    vec2 cell = floor(p), dice = fract(sin(vec2(dot(cell, vec2(12.71, 31.17)), dot(cell, vec2(26.95, 18.33)))) * 437.5);
    float size = .14 + .32 * dice.x * dice.y;
    vec2 at = (p - cell - .5 - (dice - .5) * (1. - 2. * size)) / size;
    float far = length(at), rim = smoothstep(.4, .95, far), lit = dot(at, vec2(-.55, -.84));
    return vec3(rim * max(lit, 0.) * .85 + smoothstep(.34, .12, length(at - vec2(.3, .42))), rim * max(-lit, 0.), (1. - smoothstep(.85, 1.1, far)) * step(fract(7.3 * (dice.x + dice.y)), share));
  }
  void main() {
    // The front is a wave. The beer pushes whiskey along before it, so there the wave runs ahead.
    float x = vRing.x, off = uFront - x, high = uFrom < .5 ? .34 * bump((off - .07) / .15) : .3 * bump((off + .03) / .11), d = vRing.y / (1. + uTip * high);
    // It ends in a round nose, at least where it comes from behind the planet and goes back there.
    vec2 nose = vec2(max(off + .1, 0.) / .15, (d + .012) / .125);
    float far = length(nose) + .0001, up = nose.y / far;   // 1 is its upper side, -1 its lower one
    far += .07 * sin(11. * up + 9. * uFront);
    // Away from the front only one of the two drinks is there.
    float ahead = smoothstep(-.12, .12, (off + .1) / .15 - 7. * max(0., d - .06));
    vec4 last = vec4(0.), next = last, color;
    float share;
    if (off > -.25) last = texture2D(uRingBefore, strip(x, d));
    if (off < .4) next = texture2D(uRingAfter, strip(x, d));
    if (uFrom < .5 && (off > .47 || off < -.65 || off < -.12 && last.a + next.a <= 0.)) {
      share = step(off, 0.);   // far from the front there is only one of the two, and beside the ring nothing
      color = off < 0. ? next : last;
    } else if (uFrom < .5) {
      // The beer runs into the whiskey in golden tongues, some longer, some shorter. They find their way between the ripples of the
      // whiskey. The foam comes behind them and is only single bubbles at first.
      float over = max(d - .055, 0.), to = off + .06 * (last.g - .4) + over * (1.7 + .9 * sin(18. * d + 9. * x)), bent = d + .018 * sin(15. * to + 6. * uFront) + .3 * max(to, 0.) * (.02 - d);
      vec4 aside = (bent - vec4(.075, .02, -.04, -.095)) / vec4(.03, .036, .026, .03);
      vec4 tongues = vec4(.12, .3, .17, .26) * (1. + .28 * sin(vec4(0., 2.4, 4.1, 1.2) + 11. * uFront)) * max(vec4(0.), 1. - aside * aside);
      float deep = max(max(tongues.x, tongues.y), max(tongues.z, tongues.w)) - to;
      deep = mix(.15 * (1. - ahead * (.02 + far)), deep, uTip);
      // What hangs loose above and below the ring goes as a whole. A sharp front would cut drops in two there.
      float loose = smoothstep(.09, .13, d) + smoothstep(.115, .14, -d);
      share = clamp(.5 + deep / (min(fwidth(deep), .2) + .003 + .07 * loose), 0., 1.);
      float late = -off - .03 + .16 * (next.g - .8) + .3 * d, white = smoothstep(.12, .4, next.b), full = smoothstep(.02, .16, late);
      if (uTip > 0. && share > 0. && full < 1. && (white > 0. || off > -.12)) {
        // At the front there is no foam yet: the same beer, seen where it is golden from edge to edge.
        vec4 gold = texture2D(uRingBeer, strip(x - .5 * uFront, -.02 - .85 * abs(d))) * mix(next.a, max(next.a, last.a), smoothstep(-.12, 0., off));
        vec4 front = mix(gold, next, max(full, 1. - white));
        // Out of its edge come single bubbles, the farther ahead the smaller and the fewer.
        float fizz = smoothstep(-.17, .03, late) * (1. - full) * smoothstep(-.1, .02, d);
        if (fizz > 0.) {
          vec2 place = vec2(x - .5 * uFront, d);
          vec3 one = froth(place * 15., .75 * fizz), two = froth(place * 30. + 7.3, fizz), seen = one.z > two.z ? one : two;
          front.rgb = mix(front.rgb, mix(front.rgb * (1.12 - .5 * seen.y), vec3(1., .95, .8), min(seen.x, 1.)), seen.z * front.a);
        }
        next = mix(next, front, uTip);
      }
      // Where the beer is thin, whiskey lies over it: copper, then amber. The ripples of the whiskey run on through it.
      float thin = uTip * exp(-max(deep, 0.) / .08);
      vec3 layer = vec3(.33, 1.15, 3.2) * 1.2 * thin;
      next.rgb *= mix(1., .5 + 1.2 * last.g, thin * last.a) / sqrt(1. + layer * (1. + .5 * layer));
      color = mix(last, next, share);
    } else {
      // The wine runs into the beer in tongues, some longer, some shorter, with drops before them. Bubbles stand in its way.
      float to = off + .05 * (last.g - .5), bent = d + .012 * sin(22. * to + 5. * uFront);
      vec4 aside = (bent - vec4(.085, .025, -.035, -.1)) / vec4(.035, .042, .03, .036);
      vec4 tongues = vec4(.05, .17, .08, .13) * (1. + .3 * sin(vec4(0., 2., 4., 1.) + 13. * uFront)) * max(vec4(0.), 1. - aside * aside);
      float deep = max(max(tongues.x, tongues.y), max(tongues.z, tongues.w)) - to;
      deep = max(deep, 3. * max(.015 - length(vec2(to - .24, bent - .03)), .011 - length(vec2(to - .17, bent + .068))));
      deep = mix(.15 * (1. - ahead * (.02 + far)), deep, uTip);
      share = clamp(.5 + deep / (fwidth(deep) + .003), 0., 1.);
      // Its colour goes ahead of it into the foam, and where it is thin itself, beer shines through, blood orange and ruby.
      // At both ends of this band there is none of that, or it would break off there.
      float thin = uTip * max(0., 1. - 9. * max(deep, 0.));
      vec3 thick = vec3(.24, 3., 4.4) * uTip * (share * (.5 + 9. * max(deep, 0.)) + .35 * exp(-max(-deep, 0.) / .035));
      last *= smoothstep(-.06, .06, off + .14 * uTip + .16 * (last.g - .5));   // bubble by bubble the foam is gone
      last.rgb /= sqrt(1. + thick * (1. + .5 * thick));
      color = mix(last, mix(next, vec4(last.rgb, max(last.a, next.a)), thin * thin * last.a), share);
    }
    // Where it hangs lowest, its lower side has become the stream that falls into the globe.
    color *= 1. - uPour * bump((x - .25) / .2) * (1. - smoothstep(-.1, .02, d + .25 * (color.g - .35)));
    gl_FragColor = color * max(uShow, uHere * (uFade < .5 ? share : 1. - share));
  }`;

// What floats in front: a hop, or grapes.
export const vertexThing = places + /* glsl */ `
  uniform vec2 uAt, uSize, uTurn;   // the middle, the width and height, and how it is turned
  varying vec2 vPiece, vBall;
  void main() {
    vec2 at = (aPosition - .5) * uSize;
    vPiece = aPosition;
    gl_Position = onPage(vBall = uAt + vec2(at.x * uTurn.x - at.y * uTurn.y, at.x * uTurn.y + at.y * uTurn.x));
  }`;
export const thing = /* glsl */ `
  precision highp float;
  varying vec2 vPiece, vBall;
  uniform sampler2D uThing;
  uniform float uBehind, uHere;   // behind: the planet hides it
  void main() { gl_FragColor = texture2D(uThing, vPiece) * uHere * (uBehind > .5 ? smoothstep(.985, 1., length(vBall)) : 1.); }`;

// Drops and bubbles, all in one drawing. Each is a round piece of a picture.
export const vertexRound = places + /* glsl */ `
  uniform vec4 uRound[16];   // where each is, how big, and which of the two pieces it shows
  uniform vec4 uPieces[2];   // middle and size in the picture
  varying vec2 vPiece, vCorner, vBall, vMiddle;   // vBall: this place on the planet, vMiddle: that of the whole round one
  void main() {
    vec4 one = uRound[int(aPosition.x / 2. + .1)], piece = one.w < .5 ? uPieces[0] : uPieces[1];
    vCorner = vec2(mod(aPosition.x, 2.), aPosition.y) * 2. - 1.;
    vPiece = piece.xy + vCorner * piece.zw;
    vMiddle = one.xy;
    gl_Position = onPage(vBall = one.xy + vCorner * one.z);
  }`;
export const round = /* glsl */ `
  precision highp float;
  varying vec2 vPiece, vCorner, vMiddle;
  uniform sampler2D uThing;
  uniform float uHere, uInside;   // inside: these are in the beer, and a fold of the other drink hides them
  ${stirring}
  void main() {
    float share = smoothstep(-.02, .04, uFade - dye(stirred(vMiddle).xy).r);   // each as a whole
    // A drop of beer in the air lets through what is behind it. Solid it looked like a dark pearl on the bright whiskey.
    gl_FragColor = vec4(texture2D(uThing, vPiece).rgb, 1. - .5 * (1. - uInside) * step(uFrom, .5)) * (1. - smoothstep(.88, 1., length(vCorner))) * uHere * mix(1., uFrom < .5 ? share : 1. - share, uInside);
  }`;

// The picture keeps every value in a grey tile of its own. Four of them become one tile with four channels, twice as fine and
// rounded off by cubic curves: straight lines from cell to cell would show as teeth along the threads.
export const unpack = /* glsl */ `
  precision highp float;
  varying vec2 vScreen;
  uniform sampler2D uGlass;
  float cell(vec2 tile, vec2 p) {
    p = clamp(p, .5, 127.5) / 128.;
    return texture2D(uGlass, vec2(tile.x + p.x, 12. - tile.y - 1. + p.y) * 128. / ${glass.page}).r;
  }
  float value(vec2 p, float n) {
    vec2 tile = vec2(mod(n, 8.), floor(n / 8. + .01)), i = floor(p - .5), f = p - .5 - i, g = 1. - f;
    vec2 w0 = g * g * g / 6., w1 = (4. - 6. * f * f + 3. * f * f * f) / 6., w3 = f * f * f / 6., low = w0 + w1;
    vec2 a = i - .5 + w1 / low, b = i + 1.5 + w3 / (1. - low);
    return mix(mix(cell(tile, b), cell(tile, vec2(a.x, b.y)), low.x), mix(cell(tile, vec2(b.x, a.y)), cell(tile, a), low.x), low.y);
  }
  void main() {
    vec2 grid = vScreen * 5., p = fract(grid) * 128.;
    float n = 4. * (5. * (4. - floor(grid.y)) + floor(grid.x));
    gl_FragColor = n > 95. ? vec4(.5) : vec4(value(p, n), value(p, n + 1.), value(p, n + 2.), value(p, n + 3.));
  }`;

// When each drop turns new once more, with its slopes worked out beforehand: no pixel of the planet has to look three times.
export const slopes = /* glsl */ `
  precision highp float;
  varying vec2 vScreen;
  uniform sampler2D uGlass;
  float dye(vec2 p) { return texture2D(uGlass, vec2(p.x * 1024., 2496. + 512. * clamp(p.y, .001, .999)) / ${glass.page}).r; }
  void main() {
    vec2 x = vec2(.0029, 0.), y = vec2(0., .0058);   // three cells, in a glass that is two halves wide
    vec2 slope = vec2(dye(vScreen + x) - dye(vScreen - x), dye(vScreen + y) - dye(vScreen - y)) / .0232;
    gl_FragColor = vec4(dye(vScreen), .5 + slope / ${glass.steep}, 1.);
  }`;

// The pictures taken apart: the planet, its ring, and the things that float on them.
const pieces = /* glsl */ `
  precision highp float;
  varying vec2 vScreen;
  uniform sampler2D uPicture, uGlass;
  uniform vec3 uCut;       // middle and radius of the planet in its picture
  uniform float uAspect, uPlanet;
  ${line}
  vec3 photo(vec2 b) { return texture2D(uPicture, uCut.xy + b * uCut.z / vec2(uAspect, 1.)).rgb; }
  vec3 piece(vec4 where, vec2 at) { return texture2D(uGlass, (where.xy + clamp(at, .004, .996) * where.zw) / ${glass.page}).rgb; }
  // Lays such a piece over the picture, without a seam.
  vec3 patched(vec3 color, vec4 where, vec4 box, vec2 b) {
    vec2 at = (b - box.xy) / box.zw, edge = smoothstep(0., .1, at) * (1. - smoothstep(.9, 1., at));
    return mix(color, piece(where, at), edge.x * edge.y);
  }`;
export const bare = pieces + /* glsl */ `
  void main() {
    vec2 b = (vScreen * 2. - 1.) * 1.04;
    float d = b.y - ring(b.x);
    vec3 color = photo(b * min(1., .985 / length(b)));   // around the planet goes on what it shows at its edge
    // The thin line of light that the hop follows. Beside it is the same liquid.
    float off = b.y + .685 - .203 * b.x - .13 * b.x * b.x;
    if (uPlanet > .5 && uPlanet < 1.5) color = mix(color, .5 * (photo(b + vec2(0., .075)) + photo(b - vec2(0., .075))), 1. - smoothstep(.025, .05, abs(off)));
    if (uPlanet > .5 && uPlanet < 1.5) color = patched(color, vec4(640., 2346., 204., 150.), vec4(.3, -.72, .68, .5), b);
    vec3 under = piece(vec4(0., 2336. - 160. * uPlanet, 640., 160.), vec2(b.x / 2.08 + .5, (d + .24) / .52));
    gl_FragColor = vec4(mix(color, under, smoothstep(-.235, -.2, d) * (1. - smoothstep(.24, .275, d))), 1.);
  }`;
// The bare beer, with its bubbles alone in the fourth channel: what is left of the picture without its broad colours.
export const bubbles = /* glsl */ `
  precision highp float;
  varying vec2 vScreen;
  uniform sampler2D uBare;
  void main() {
    vec4 color = texture2D(uBare, vScreen);
    float alone = dot(color.rgb - texture2D(uBare, vScreen, 3.5).rgb, vec3(.4, .4, .2)) * (1. - smoothstep(.44, .47, length(vScreen - .5)));
    gl_FragColor = vec4(color.rgb, .5 + .5 * max(alone, .4 * alone));   // a bubble is bright, and only a little darker around that
  }`;
export const rings = pieces + /* glsl */ `
  void main() {
    vec2 b = vec2(vScreen.x * 2.08 - 1.04, 0.);
    b.y = ring(b.x) + vScreen.y * .52 - .24;
    vec3 color = photo(b);
    if (uPlanet > 1.5) color = patched(color, vec4(844., 2346., 180., 150.), vec4(.08, -.14, .6, .5), b);
    float solid = piece(vec4(0., 1856. - 160. * uPlanet, 640., 160.), vScreen).r;
    gl_FragColor = vec4(color, 1.) * smoothstep(.1, .9, solid) * smoothstep(0., .02, vScreen.y) * (1. - smoothstep(.98, 1., vScreen.y));
  }`;
// The picture of the beer without the two small hops beside the planet. The dark around each of them closes over it, and the
// thin line of light on which it sat runs on.
export const lonely = pieces + /* glsl */ `
  vec3 closed(vec3 color, vec2 b, vec2 middle, vec2 size, vec3 bow) {
    vec2 at = (b - middle) / size;
    if (dot(at, at) > 1.) return color;
    vec4 sum = vec4(0.);
    for (int i = 0; i < 12; i++) {
      float angle = .5236 * float(i) + .28;
      vec2 edge = vec2(cos(angle), sin(angle)), away = at - 1.05 * edge;
      vec3 seen = photo(middle + 1.05 * edge * size);
      sum += vec4(seen, 1.) / ((dot(away, away) * dot(away, away) + .02) * (dot(seen, seen) + .01));   // drops and sparks count little
    }
    vec3 dark = sum.rgb / sum.a;
    float u = b.x - middle.x, off = abs(b.y - bow.x - u * (bow.y + u * bow.z));
    dark += vec3(.10, .07, 0.) * exp(-off / .02);
    return mix(mix(dark, vec3(.93, .82, .33), exp(-off * off / 1.4e-5)), color, smoothstep(.9, 1., length(at)));
  }
  void main() {
    vec2 b = (vScreen - uCut.xy) * vec2(uAspect, 1.) / uCut.z;
    vec3 color = closed(photo(b), b, vec2(1.01, .895), vec2(.18, .13), vec3(.8766, .0155, -.6818));
    gl_FragColor = vec4(closed(color, b, vec2(-1.23, .24), vec2(.155, .125), vec3(.2295, .5332, -.1165)), 1.);
  }`;
export const cutout = pieces + /* glsl */ `
  uniform vec4 uBox, uShape;   // where it is on the planet, and the piece that shows its shape
  void main() {
    vec3 color = photo(uBox.xy + vScreen * uBox.zw);
    // Between the stem and the leaves of a hop beer shines through. Hops are green, beer has more red.
    float beer = uPlanet < 1.5 ? smoothstep(.15, .3, color.r - color.g) : 0.;
    gl_FragColor = vec4(color, 1.) * smoothstep(.15, .85, piece(uShape, vScreen).r) * (1. - beer);
  }`;

// A picture with fewer dots goes onto the canvas.
export const copy = /* glsl */ `
  precision highp float;
  varying vec2 vScreen;
  uniform sampler2D uSmall;
  uniform vec2 uShare, uDot;   // the corner that it fills, and the size of one of its dots
  void main() { gl_FragColor = vec4(texture2D(uSmall, min(vScreen * uShare, uShare - .5 * uDot)).rgb, 1.); }`;
