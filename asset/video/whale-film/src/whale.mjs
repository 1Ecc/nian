// 铜版鲸。局部坐标以鼻尖 (500, 0) 与眼睛 (267, 42) 为锚。
// 每条刻线与其附着的皮肤共享骨架，游动、推镜时纸上的细节不会漂移。
const tau = 2 * Math.PI;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = n => Math.max(0, Math.min(1, n));
const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

// 曲线按 [起点, ...三次 Bézier 段] 储存。
function point(curve, u) {
  const n = (curve.length - 2) / 6;
  const k = Math.min(Math.floor(u * n), n - 1);
  const t = u * n - k, s = 1 - t;
  const at = i => s ** 3 * curve[i] + 3 * s * s * t * curve[i + 2]
    + 3 * s * t * t * curve[i + 4] + t ** 3 * curve[i + 6];
  return [at(k * 6), at(k * 6 + 1)];
}

export function whale(ctx, phase = 0, mode = 'ink') {
  phase %= tau;
  const moon = mode === 'moon';
  const black = moon ? '#061527' : '#091d30';
  const dark = moon ? '#0c2845' : '#10283c';
  const blue = moon ? '#1b4b6e' : '#1a4056';
  const wash = moon ? '#407d9c' : '#316078';
  const light = moon ? '#95d2dc' : '#82a0a4';
  const pearl = moon ? '#deeadc' : '#d7d4bf';
  const white = moon ? '#fff6d8' : '#f8f1dc';
  const gold = moon ? '#ffcf70' : '#e9b14f';
  const gilt = moon ? '#e4a74a' : '#bf8847';
  let seed = 291;
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  // 沿脊柱对旋转后的切线积分，保持弧长。把每条刻线固定在当地的法线上。
  // 头部稳定，波峰先过肩背再传至尾柄。沿 x 轴预存局部变换。
  const sin = Math.sin(phase), cos = Math.cos(phase);
  const rest = x => 39 * clamp((240 - x) / 385) - .005 * Math.max(-x - 315, 0) ** 2;
  const tilt = x => {
    const d = clamp((240 - x) / 664);
    return -.68 * d ** 4.5 * (1 - cos) + .38 * d * (1.3 - 1.8 * d) * sin;
  };
  const poses = [];
  let cx = 240, cy = 0;
  for (let x = 240; phase !== 0 && x >= -500; --x) {
    const a = tilt(x), c = Math.cos(a), s = Math.sin(a), y = rest(x);
    poses.push({x: cx + s * y, y: cy - c * y, c, s});
    cx -= c + s * (rest(x - 1) - y);
    cy += c * (rest(x - 1) - y) - s;
  }
  function pose(x,y) {
    if (x >= 240 || phase === 0) return [x, y];
    const k = Math.round(x);
    const p = poses[240 - k];
    return [p.x + p.c * (x - k) - p.s * y, p.y + p.c * y + p.s * (x - k)];
  }
  const alpha = ctx.globalAlpha;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  let bend = false;

  // 先在鲸身坐标上细分，再弯曲，使细碎的刻线和长轮廓在大幅摆尾时仍然对齐。
  function trace(a, close = false) {
    ctx.beginPath();
    const straight = !bend || phase === 0;
    if (straight) ctx.moveTo(a[0], a[1]);
    else ctx.moveTo(...pose(a[0],a[1]));
    for (let i = 0; i + 7 < a.length; i += 6) {
      if (straight || a[i] >= 240 && a[i + 6] >= 240) {
        ctx.bezierCurveTo(a[i+2],a[i+3], a[i+4],a[i+5], a[i+6],a[i+7]);
        continue;
      }
      const n = Math.max(1, Math.ceil(Math.abs(a[i + 6] - a[i]) / 28));
      let x = a[i], y = a[i+1], vx = (a[i+2]-x) / n, vy = (a[i+3]-y) / n;
      for (let j = 1; j <= n; j++) {
        const t = j/n;
        const x1 = mix(a[i+2],a[i+4],t), y1 = mix(a[i+3],a[i+5],t);
        const x2 = mix(mix(a[i],a[i+2],t),x1,t), y2 = mix(mix(a[i+1],a[i+3],t),y1,t);
        const x3 = mix(x1,mix(a[i+4],a[i+6],t),t), y3 = mix(y1,mix(a[i+5],a[i+7],t),t);
        const nx = mix(x2,x3,t), ny = mix(y2,y3,t);
        const tx = (x3-x2)/n, ty = (y3-y2)/n;
        ctx.bezierCurveTo(...pose(x+vx,y+vy), ...pose(nx-tx,ny-ty), ...pose(nx,ny));
        x = nx; y = ny; vx = tx; vy = ty;
      }
    }
    if (close) ctx.closePath();
  }
  function area(a, color, opacity = 1) {
    trace(a, true);
    ctx.globalAlpha = alpha * opacity;
    ctx.fillStyle = color; ctx.fill();
  }
  function line(a, color, width = 1, opacity = 1) {
    trace(a);
    ctx.globalAlpha = alpha * opacity;
    ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke();
  }
  function spot(x, y, r, color, opacity = 1, height = r, angle = 0) {
    ctx.globalAlpha = alpha * opacity;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, r, height, angle, 0, tau);
    ctx.fill();
  }
  function band(a, b, n, color, w = 1, opacity = 1) {
    for (let i = 0; i < n; i++) {
      line(blend(a, b, (i + rand() * .35) / n), color, w * (.52 + .85 * rand()), opacity);
    }
  }
  function stardust(a, b, n, color, radius, opacity = 1) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const u = rand(), v = rand();
      const p = point(a, u), q = point(b, u);
      let x = mix(p[0], q[0], v), y = mix(p[1], q[1], v);
      if (bend) [x,y] = pose(x,y);
      const r = radius * (.12 + rand() ** 3);
      const h = r * (.28 + rand()), k = r * (.8 - 1.2 * rand());
      // 小颗粒用两刀刻出尖梭形，省去大量细椭圆的光栅化。
      if (r < .3) continue;
      ctx.moveTo(x - r, y + k);
      ctx.quadraticCurveTo(x, y - 1.8*h, x + r, y - k);
      ctx.quadraticCurveTo(x, y + 1.8*h, x - r, y + k);
    }
    ctx.globalAlpha = alpha * opacity;
    ctx.fillStyle = color; ctx.fill();
  }

  // 远侧胸鳍
  ctx.save();
  ctx.translate(...pose(191,75));
  ctx.rotate(-.24 + .29 * Math.sin(phase - .7));
  ctx.scale(.82, .82 + .13 * Math.cos(phase));
  const far = [-54,0, -54,33,-17,76,-21,93, -20,96,-16,99,-17,108,
    -14,114,-9,113,-13,129, -10,130,-3,129,-6,148, 13,163,7,176,12,182,
    18,187,28,209,30,214, 36,231,48,228,51,203, 64,135,38,122,45,92,
    46,80,40,76,45,67, 51,47,72,28,73,6];
  area(far, dark); line(far, moon ? light : black, 1.5);
  ctx.save(); trace(far); ctx.clip();
  area([-13,24, -26,113,54,119,40,243, -77,230,-72,96,-72,21], light);
  band([-18,19, -35,105,58,125,40,235], [44,31, 12,106,74,127,42,225], 17, wash, 1.3);
  band([-26,55, -42,104,34,180,31,220], [-20,25, -29,113,54,119,40,243], 10, white, 1);
  stardust([-30,48,-45,123,25,193,35,220], [53,34,25,127,60,174,39,225], 250, pearl, 1.4);
  ctx.restore(); ctx.restore();

  // 尾鳍的摆动落后于尾柄。
  ctx.save();
  ctx.translate(...pose(-424, -19));
  ctx.rotate(tilt(-424) + .09*sin);
  ctx.scale(.91 + .09*cos, .8 + .2*cos - .24*sin*sin);
  const fluke = [9,33,
    -32,-34,-95,11,-119,-128,
    -102,-108,-92,-112,-85,-105, -74,-90,-68,-100,-62,-89,
    -57,-82,-45,-92,-40,-81, -31,-73,-28,-79,-19,-58,
    -13,-81,-10,-71,2,-82, 13,-93,15,-82,26,-93,
    38,-103,44,-93,55,-102, 63,-108,65,-105,80,-112,
    98,-122,118,-105,146,-124,
    119,-87,99,-36,55,-24, 23,-17,23,-8,25,27];
  const lipA = [-118,-125, -87,7,-32,-41,9,32];
  const lipB = [-118,-125, -53,-74,-37,-93,8,21];
  const lipC = [16,14, 11,-35,83,-12,144,-123];
  const lipD = [1,-13, -10,-92,74,-103,144,-123];
  area(fluke, black);
  ctx.save(); trace(fluke); ctx.clip();
  area([-118,-125, -17,-68,-51,-39,8,20, 52,-69,103,-15,144,-125], blue);
  band(lipA, lipB, 23, wash, 1.5);
  band(lipC, lipD, 28, wash, 1.6);
  band(lipA, blend(lipA,lipB,.28), 8, light, 1.3);
  band(lipD, blend(lipD,lipC,.26), 7, light, 1.1);
  area([-118,-125, -93,-5,-31,-50,15,47, -45,-11,-92,49,-120,-123], pearl);
  area([148,-126, 61,-82,46,-135,-17,-53, -30,-139,71,-164,148,-138], pearl);
  for (let i = 0; i < 95; i++) {
    const side = i % 2, u = rand();
    const [x,y] = point(side ? lipB : lipD,u);
    const k = side ? 1 : -1;
    line([x - 8*k,y - 27, x,y - 3,x + 5*k,y + 2,x + 18*k,y + 14 * rand()], i % 3 ? light : black, rand() + .4, .8);
  }
  stardust(lipA, lipB, 300, white, 1.6);
  stardust(lipC, lipD, 400, pearl, 1.6);
  stardust(lipC, lipD, 50, gold, 2.3);
  line(lipD, moon ? gold : pearl, moon ? 2 : 1.05, .91);
  ctx.restore();
  line(fluke, moon ? white : dark, 1.7);
  line(lipA, gold, .95);
  ctx.restore();

  bend = true;
  // 脊背、尾柄和腹线
  const upper = [-411,-26,
    -386,17,-320,30,-205,-16, -177,-28,-163,-39,-136,-47,
    -73,-65,15,-75,117,-74, 232,-73,305,-57,374,-44,
    421,-34,469,-37,496,-10];
  const side = [-433,-21, -404,48,-301,44,-208,42, -166,42,-150,44,-120,49,
    -33,68,74,84,148,60, 263,24,330,-14,397,-18,
    441,-21,466,-23,496,-10];
  const returnPath = [496,-10, 499,-6,494,-5,499,-2, 509,13,441,55,400,74,
    288,144,232,150,120,145, -26,138,-125,92,-230,75,
    -318,60,-411,88,-440,-13, -442,-24,-425,-33,-411,-26];
  const body = [...upper,...returnPath.slice(2)];
  const dorsal = [-223,1,-175,-25,-144,-47,-165,-65, -132,-67,-120,-35,-71,-45];
  area(dorsal, dark); line(dorsal, moon ? white : black, 1.8);
  band([-159,-63,-127,-54,-151,-27,-73,-35], [-161,-63,-119,-65,-140,-42,-90,-42], 5, light, .8);

  area(body, dark);
  ctx.save();
  trace(body); ctx.clip();
  area([...upper, 390,-18,312,-48,213,-7, 42,60,-33,-19,-184,19, -224,20,-327,47,-415,-25], blue);
  area([-447,-38, -390,52,-288,35,-222,30, -40,17,52,43,214,28,
    117,99,70,161,25,168,-220,158,-464,100,-447,-38], black);
  area([-450,-34, -366,73,-267,38,-204,51, -142,63,-27,65,165,162,
    -174,174,-429,158,-450,-34], blue);
  band(upper, side, 51, wash, .95, .73);
  band([-425,-13,-381,70,-280,25,-210,40,-126,62,-66,65,86,124],
       [-421,-16,-384,71,-277,39,-215,53,-121,68,-74,84,102,127], 9, wash, .89);
  area([-258,42,-137,31,-100,71,77,80,-104,74,-115,34,-258,42], light);
  area([-334,49,-253,56,-150,37,-74,81,-177,45,-251,62,-334,49], light);
  const crest = blend(upper, side, moon ? .255 : .19);
  band(upper, crest, 11, light, 1.3, .94);
  band(upper, blend(upper, side, .060), 4, white, 1.2);
  if (moon) {
    line(blend(upper,side,.075),gold, 2.5);
    line(blend(upper,side,.11),white, 1.6);
  }
  area([-166,-33,-100,-57,40,-72,163,-67, 17,-68,-120,-40,-166,-33], pearl);
  area([157,-68,205,-72,289,-55,319,-47,273,-55,227,-56,157,-68], white, .8);

  const tailA = [-447,-30,-381,94,-276,33,-174,64,-50,102,2,93,115,150];
  const tailB = [-441,0,-393,101,-285,52,-176,91,-50,127,33,153,120,144];
  band(tailA, tailB, 16, light, 1.3);
  band(blend(tailA,tailB,.6),tailB, 7, pearl, 1);
  const shine = [-426,-24,-374,57,-287,32,-170,15,-87,3,7,35,88,23];
  const shadow = [-438,-17,-344,69,-249,27,-168,40,-42,59,34,72,89,104];
  band(shine, shadow, 24, wash, .72);
  line(shine, light, 1.1, .75);
  line(blend(shine,shadow,.12), light, .66, .69);
  line(blend(shine,shadow,.49), gold, .93, .82);
  stardust(upper,side, 3100, light, 1.2, .8);
  stardust(upper,side, 980, white, 1.05, .88);
  stardust(upper,side, 850, black, 2, .7);
  stardust(shine,shadow, 560, light, 1.05, .9);
  stardust(shine,shadow, 150, pearl, .96);
  stardust(tailA,tailB, 520, dark, 1.68);
  stardust(upper,side, 200, gold, moon ? 2.25 : 1.6);
  line([-377,40,-313,55,-244,34,-161,52], moon ? gold : light,1.07);

  // 小片的浅色斑纹与擦痕，沿脊背有方向地分布。
  for (let i = 0; i < 118; i++) {
    const u = rand();
    const [x,y] = point(blend(upper,side,.15 + .77 * rand()),u);
    const l = 5 + 25 * rand();
    const k = (point(upper, Math.min(1, u + .002))[1] - point(upper, u)[1]) * .35;
    const c = i % 12 === 0 ? gold : i % 5 === 0 ? pearl : light;
    area([x,y, x+l*.4,y+k*l*.44-1.8*rand(),x+l*.6,y+k*l*.65,x+l,y+k*l,
      x+l*.7,y+k*l*.6+rand()*2,x+l*.3,y+k*l*.35,x,y], c, .68);
  }
  // 底色里的零星金箔随着转身反光。
  if (moon) {
    const foil = ctx.createLinearGradient(-290 + 215*sin,-56,220 + 215*sin,46);
    foil.addColorStop(0, '#ffe2aa12');
    foil.addColorStop(.4, '#ffd885e0');
    foil.addColorStop(.56, '#fff3bf');
    foil.addColorStop(1, '#ffd16c26');
    line(blend(upper,side,.31), foil,1.3);
    line(blend(upper,side,.4), foil,.6);
    line([-258,41,-147,41,-24,84,83,52,161,30,191,44,251,17],foil,1.34);
    for (let i = 0; i < 41; i++) {
      const u = (i*.618034 + .07) % 1;
      const [x,y] = point(blend(upper,side,.59 + .4 * Math.sin(5*i)),u);
      const r = 1.1 + 5.4 * (.5 + .5*Math.sin(phase*2 + 41*i)) ** 3;
      area([x-r*1.45,y, x,y-r*.093,x,y-.2*r,x,y-r,
        x+.09*r,y,x+.07*r,y,x+1.45*r,y, x+.12*r,y,x,y+.22*r,x,y+r,
        x-r*.09,y+.14*r,x-.12*r,y,x-r*1.45,y], i%3 ? gold : white);
    }
  }
  // 喉腹褶沟：每一条深槽都有偏光缘和对应的窄阴影。
  const jaw = [500,-2, 426,-3,356,-20,292,33, 252,65,130,82,-82,85];
  const keel = [500,-2, 479,51,381,123,233,151, 143,166,-3,142,-82,85];
  area([...jaw,-30,142,133,167,233,151,371,134,488,48,500,-2], white);
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const path = blend(jaw,keel,t);
    // 把直线插值稍加拉弯
    const depth = Math.sin(Math.PI * t);
    path[2] -= 32 * depth;
    path[5] += 18 * depth; path[7] += 5 * depth; path[9] += 10 * depth;
    path[11] -= 6 * depth;
    line(path, dark, 2.65 + rand() * .5);
    const ridge = path.map((v, j) => j % 2 ? v + 2.6 : v);
    line(ridge, wash, 1.68);
    line(ridge.map((v,j)=>j%2?v+1.8:v), light, .88);
    line(ridge.map((v,j)=>j%2?v+3.4:v), moon && i%3===1 ? gold : white, moon ? 2.94 : 2.12);
  }
  stardust(jaw, keel, 1550, dark, .85, .61);
  stardust(jaw, keel, 900, white, 1.46, .8);
  stardust(jaw, keel, 80, gold, 1.8);

  // 胸鳍根部与下颌的阴影
  area([-125,52, -62,49,123,74,238,47, 194,68,214,99,86,100, 22,100,-75,99,-125,52], dark);
  area([279,35, 307,26,303,5,360,-5, 275,15,172,43,114,41, 201,51,206,80,279,35], dark);
  band([-212,43,-157,48,-19,65,88,87],[-154,57,-73,95,71,129,137,134],16,wash,.88,.85);
  band([-116,54,-33,87,142,108,254,48],[-73,51,-5,86,119,66,255,45], 14, wash, 1.2);
  stardust([-96,54,-29,81,118,108,224,54], [-70,48,10,72,122,52,230,31], 340, pearl, 1.63);
  band([166,38,245,29,283,-13,400,-11], [228,49,265,35,304,-2,397,-9], 12, wash, 1);
  line([163,42,227,34,289,-4,393,-9],light,.88);
  line([177,46,239,36,267,11,333,3],pearl,.72);
  line([196,31,235,27,242,21,314,10],gold,.7);
  stardust([148,50,184,33,278,9,405,-10],[211,53,271,31,306,-1,443,-7],245,pearl,1.15);
  // 上下唇缘
  const mouth = [501,-3,441,3,366,-26,302,25,296,31,292,41,279,43];
  line(mouth, black, 7.8);
  line(mouth.map((v,j) => j%2?v+3.7:v), white, 2.85);
  line(mouth.map((v,j) => j%2?v-3.3:v), light, 1.1);
  line([499,1,448,5,333,-27,285,43], gold, 1.4);
  ctx.restore();
  line(body.slice(0,-6),moon ? white : dark, moon ? 2.2 : 1.75);
  line(upper, moon ? gold : black, moon ? 2.2 : 1.7);
  line([-209,-15,-101,-64,33,-79,156,-73],gold,1.15);
  // 尾柄顶部和两叶之间的嵴线连起来，尾鳍转动时仍从躯干里长出。
  area([-450,-39,-418,-7,-413,20,-314,32,-377,27,-417,32,-450,-39], wash);
  line([-447,-39,-419,0,-417,20,-347,28], light, 2.3);
  line([-444,-38,-421,6,-392,19,-330,25], pearl, 1.6);
  line([-430,-36,-426,-13,-398,20,-368,24], wash, 3.5);
  line([-433,-42,-421,-4,-402,7,-385,16], gold, 1.2);
  area([-427,-44,-417,-38,-415,-14,-393,0,-414,-10,-428,-30,-427,-44],wash);
  line([-420,-42,-419,-16,-384,16,-337,13], light, 1.07);
  bend = false;

  // 上颌的感觉结节，近景要能读出其明暗结构
  const snout = [304,-57,385,-38,472,-36,495,-11];
  const row = [324,-19,367,-31,463,-14,494,-11];
  for (let k = 0; k < 2; k++) {
    for (let i = 1; i < 11; i++) {
      const u = i / 11 + .04*rand();
      const [x,y] = point(k ? row : snout, u);
      const r = 1.7 + rand() * 2.1;
      spot(x,y+1,r*1.7,dark,1,r*.9,.21);
      spot(x,y,r*1.46,k ? wash : light,1,r*.76,.21);
      spot(x-1,y-.55*r,r*.98,rand() < .3 ? gold : white,1,r*.3,.15);
      spot(x+1,y,r*.47,black,.8,r*.26);
    }
  }
  // 下巴的疣状突起
  const chin = [499,3,491,27,429,57,391,79];
  for (let i = 0; i < 11; i++) {
    const [x,y] = point(chin,(i+.1)/11 + rand()*.03);
    const r = 1.1 + 2*rand();
    spot(x,y-1,r*1.9,dark,1,r*.84,-.53);
    spot(x+.3,y,r*1.47,i%4 ? pearl : gold,1,r*.71,-.53);
    spot(x-.13,y+.2,r*.83,blue,.9,r*.31,-.53);
  }
  // 眼眶的留白、虹膜和倒映海面的光点
  area([248,34,269,21,277,34,286,37,284,50,274,55,257,51,
    241,48,223,52,202,61,218,52,234,42,248,34],dark);
  band([149,32,233,54,262,-11,307,15],[201,43,229,44,250,17,281,22], 7, wash, .51);
  line([174,40,251,46,270,-5,299,21],light,.58);
  line([198,41,232,52,247,24,270,23], pearl,.46);
  band([196,57,214,50,224,40,246,46],[183,68,225,53,251,54,263,52],8,blue,.55);
  stardust([192,27,234,40,254,11,304,8],[210,57,228,41,276,25,284,36],135,light,.48,.89);
  stardust([192,27,234,40,254,11,304,8],[210,57,228,41,276,25,284,36],60,white,.37,.86);
  const brow = [217,39,238,34,267,14,286,36];
  band(brow, [224,42,248,55,267,14,285,42], 6, light, .58);
  area([230,41,249,44,270,21,285,42,271,57,249,48,230,41],black);
  area([237,44,254,39,272,24,282,41,271,27,252,43,237,44], pearl);
  area([242,45,258,48,265,57,282,42,267,59,257,48,242,45],light);
  line([244,48,254,47,273,61,283,42],wash,.7);
  line([254,50,266,55,274,55,284,43],gold,.68);
  line([277,30,285,37,283,44,293,30],wash,.6);
  line([274,31,285,36,282,48,294,31],light,.46);
  line([249,43,262,35,275,29,280,42],wash,.46);
  spot(267,42,7.4,black);
  spot(267,42,6.2,gilt);
  spot(267,42.5,5.82,gold);
  for (let i=0; i<58; i++) {
    const a = i*tau/58;
    const r = 4.9 + .53*rand();
    spot(267+r*Math.cos(a),42.4+r*Math.sin(a),rand()*.67+.35,
      i%3 ? gilt : white,.79,.11+rand()*.08,a);
  }
  spot(267,42,4.5,black);
  area([262.73,42,263,36,271,36,271.4,42,269,40,265,43,262.73,42],blue);
  area([263,42.7,264,44.8,265.2,44.6,268.4,45.6,265,46.6,263.3,45,263,42.7],wash,.91);
  line([264,44.7,264.8,45.5,265.9,45.8,266.75,45.85],light,.26);
  spot(268.8,40.3,1.13 + .18*sin,white);
  spot(267.08,39.2,.42,white);
  spot(265.7,45.22,.34,light);

  // 前胸鳍从肩关节独立挥动，保留座头鲸独有的波状前缘。
  ctx.save();
  ctx.translate(...pose(159,67));
  ctx.rotate(.19 * Math.sin(phase + .28) - .0525);
  ctx.scale(1-.045*(1-cos), .9 + .10*cos - .09*sin*sin);
  const fin = [-44,-14,
    -88,-4,-100,11,-133,51, -146,62,-161,61,-159,75, -176,79,-184,89,-193,99,
    -198,109,-210,99,-219,120, -238,121,-250,136,-264,148,
    -278,167,-317,181,-303,186, -276,197,-214,175,-183,158,
    -170,148,-154,145,-146,141, -132,138,-136,131,-116,129,
    -101,125,-94,118,-75,115, -59,111,-60,98,-41,91,
    -26,85,-38,80,-20,72, -6,65,-17,58,-1,54,
    10,49,5,44,18,38, 35,29,26,16,51,2, 64,-8,39,-20,26,-18,
    8,-21,-20,-22,-44,-14];
  const inner = [-305,186, -181,113,-94,20,51,-8];
  const edge = [-305,186, -250,214,-65,133,26,53];
  const rear = [-303,186, -225,100,-38,8,-65,-28];
  area(fin, dark);
  ctx.save(); trace(fin); ctx.clip();
  area([-310,186, -176,136,-63,36,63,11,86,114,-208,248,-310,186],pearl);
  band(rear,inner,16,wash,1.3);
  band(inner,edge,30,blue,1);
  band(blend(inner,edge,.34),edge,16,white,2.1);
  band(blend(inner,edge,.71),edge,9,light,1.4);
  area([-298,187, -197,152,-196,121,-164,124, -125,117,-111,102,-127,111,
    -22,80,-95,89,-73,84, -4,63,9,26,42,23,
    29,41,-48,120,-134,141, -213,146,-231,193,-298,187], white);
  line(inner, light, 1.3);
  line([-291,181,-228,150,-118,40,19,12], gold,1.9);
  for (let i = 0; i < 62; i++) {
    const t = rand();
    const [x,y] = point(blend(inner,edge,.13 + .8 * rand()),t);
    const l = 2 + rand()**2 * 19;
    spot(x,y,l,i%4?dark:gold,.85,rand()*1.85+.35,-.43);
  }
  stardust(inner,edge, 1040, black, 1.56, .93);
  stardust(inner,rear, 700, pearl, 1.36);
  stardust(inner,edge, 600, white, 1.3);
  stardust(inner,rear, 110, gold, 1.65);
  ctx.restore();
  line(fin.slice(0,92), moon ? pearl : black, 1.6);
  line(fin.slice(36,86),gold,1.3);
  ctx.restore();
  ctx.restore();
}
