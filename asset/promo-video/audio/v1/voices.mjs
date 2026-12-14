// Voice library. Event times are beats, envelope times are seconds.
import { bs, DURATION_S } from '../../src/v1/timeline.js';
import { random, rate } from './pcm.mjs';

const tau = 2 * Math.PI;
const { sin, exp, tanh, min, max, sqrt } = Math;
const rand = random(0x4e69616e);
const noise = () => 2 * rand() - 1;
export const frames = Math.round(DURATION_S * rate);
export const frameAt = beat => Math.round(bs(beat) * rate);
export const stereo = () => new Float64Array(frames * 2);
export const tracks = Object.fromEntries(['drums','bass','music','sfx'].map(name => [name, { dry: stereo() }]));
export const kicks = [], hits = [];
export const hz = midi => 440 * 2 ** ((midi - 69) / 12);
export const note = name => ({C:0, Db:1, Eb:3, F:5, Ab:8})[name.slice(0,-1)] + 12 * (+name.at(-1) + 1);
export const ease = x => {
  x = min(1, max(0, x));
  return x*x*(3 - 2*x);
};

// Measure the first voice scheduled by each CUE, including multi-part sounds.
let first;
export function renderCue(render) {
  first = Infinity;
  render();
  if (!Number.isFinite(first)) throw Error('CUE 没有渲染');
  return first;
}

function play(bus, beat, duration, level, wave, {
  pan = 0, attack = .0006, release = .012, room = 0, delay = 0,
} = {}) {
  const track = tracks[bus], start = frameAt(beat);
  const count = min(frames - start, Math.round(duration * rate));
  if (count <= 0 || start < 0) throw Error(`无效音符 @${beat}`);
  first = min(first, start);
  const dry = track.dry;
  const reverb = room && (track.room ??= stereo());
  const echo = delay && (track.delay ??= stereo());
  const l = level * sqrt(1 - pan), r = level * sqrt(1 + pan);
  for (let j = 0, i = 2 * start; j < count; j++, i += 2) {
    const t = j / rate;
    const env = (attack ? ease(t / attack) : 1) * ease((count-1-j) / (rate * release));
    const s = wave(t, t / duration) * env;
    dry[i] += s*l;
    dry[i+1] += s*r;
    if (room) {
      reverb[i] += s*l*room;
      reverb[i+1] += s*r*room;
    }
    if (delay) {
      echo[i] += s*l*delay;
      echo[i+1] += s*r*delay;
    }
  }
}

// Integrate an exponentially falling frequency into phase.
const sweep = (t, base, span, decay) => tau * (base*t + span*decay*(1-exp(-t/decay)));
function saw(initial = 0) {
  let p = initial;
  return f => {
    const dt = f / rate;
    let y = 2*p-1;
    // PolyBLEP correction on either side of the wrap.
    if (p < dt) y += (1 - p/dt) ** 2;
    if (p > 1-dt) y -= (1 + (p-1)/dt) ** 2;
    p += dt;
    if (p >= 1) p--;
    return y;
  };
}

export function lowpass() {
  let y = 0;
  return (x, freq) => y += (1-exp(-tau*freq/rate)) * (x-y);
}
function air() {
  const lo = lowpass(), hi = lowpass(), top = lowpass();
  return (bottom, cutoff) => {
    const n = top(hi(noise(), cutoff), cutoff);
    return n - lo(n, bottom);
  };
}

// Drums. The head, body and short beater have independent decays.
export function kick(b, level = 1) {
  kicks.push(frameAt(b));
  play('drums', b, .41, level, t => {
    const p = sweep(t, 46, 123, .023) + sweep(t, 0, 650, .002);
    const body = sin(p) + .16 * sin(2*p) * exp(-14*t);
    return .71*tanh(1.48*body)*exp(-6.9*t) + .14*noise()*exp(-420*t);
  }, {attack:.00024, release:.065});
}

export function clap(b, level = 1) {
  for (const pan of [-.38,.38]) {
    const hiss = air();
    play('drums', b, .29, .32*level, t => {
      const slap = t < .029 ? exp(-195*(t % .0098)) : .83*exp(-17*(t-.029));
      return hiss(1000, 5800)*slap + .09*sin(1190*t)*exp(-32*t);
    }, {pan, room:.21});
  }
}

export function metal(b, kind, level, pan = 0) {
  const [dur, decay, vol] = {closed:[.079,61,.105], open:[.28,13,.121], crash:[1.68,3.5,.143]}[kind];
  for (const side of [-1,1]) {
    const hiss = air(), delta = 1 + side*.008;
    play('drums', b, dur, level*vol, t => {
      const ring = sin(tau*delta*5369*t + 2*sin(14300*t)) * sin(19947*t);
      return (hiss(kind === 'crash' ? 3050 : 5900, 14300) + .24*ring)*exp(-decay*t);
    }, {pan:pan+side*.5, room:kind === 'crash' ? .36 : .055, attack:.00045});
  }
}

export function roll(b, end) {
  for (let a = b; a < end; a += (end-a > 1.75 ? .5 : end-a > .75 ? .25 : .125)) {
    const u = (a-b)/(end-b), hiss = air();
    play('drums', a, min(.19, bs(end-a)), .11+.23*u, t =>
      (.53*sin(sweep(t,172+151*u,115,.015))*exp(-26*t) + hiss(880,4100+6300*u)*exp(-19*t)),
    {pan:.17*noise(),room:.14});
  }
}

// Harmonic voices
export function reese(b, midi, length, level) {
  const f = hz(midi), a = saw(.4), c = saw(.55), filter = lowpass();
  play('bass', b, length, level, t => {
    const detune = a(2.013*f) + c(1.989*f);
    const p = tau*f*t;
    const bass = sin(p) + .29*sin(2*p) + .17*sin(3*p) - .35*detune;
    return filter(tanh(1.54*bass), 390 + 1510*exp(-17*t));
  }, {attack:.005,release:.038});
}

export function sub(b, midi, length, level, fall = false) {
  const f = hz(midi);
  play('bass', b, length, level, t => {
    const p = fall ? sweep(t, .33*f, .67*f, .184) : tau*f*t;
    return tanh(2.3*sin(p) + .58*sin(2*p)) * exp(-3*t);
  }, {attack:.006, release:.06});
}

export function chord(b, notes, length, level, kind) {
  // Detuned voices open into the offbeat. Keep the centre clear for the pluck.
  const pad = kind === 'pad', lead = kind === 'lead', stab = kind === 'stab';
  const unison = lead ? 7 : pad ? 3 : 5;
  for (const midi of notes) {
    for (let i = 0; i < unison; i++) {
      const spread = 2*i/(unison-1)-1;
      const f = hz(midi)*2 ** (spread * (lead ? 16 : 9)/1200);
      const osc = saw(rand()), filter = lowpass(), round = lowpass();
      play('music', b, length, level/sqrt(unison*notes.length), (t,u) => {
        const cutoff = pad ? 540+990*sin(Math.PI*u) : (lead ? 3300 : 1130) + 4050*exp(-10*t);
        const v = filter(round(osc(f), cutoff*1.6), cutoff);
        const env = stab ? exp(-6*t) : pad ? 1 : .77 + .23*sin(tau*4*t - .7);
        return env*(v + (pad ? .45*sin(tau*f*t) : 0));
      }, {attack:pad ? .26 : .008, release:pad ? .27 : .065, pan:spread*.75, room:stab ? .54 : .22});
    }
  }
}

export function pluck(b, midi, level, pan) {
  const f = hz(midi), osc = saw(.5), filter = lowpass();
  play('music', b, .36, level, t => {
    const p = tau*f*t, edge = exp(-31*t);
    const string = filter(osc(f*1.004), f*1.45+5100*edge);
    return (sin(p + .59*edge*sin(2*p)) + .61*string + .21*sin(2*p))*exp(-14*t);
  }, {attack:.002, pan, room:.23, delay:.23});
}

export function bell(b, midi, level, length, pan = 0, bright = 1) {
  const f = hz(midi);
  play('music', b, length, level, t => {
    const p = tau*f*t;
    const mod = bright*(.17+.64*exp(-19*t))*sin(2.007*p);
    const partials = .22*sin(2.001*p) + .12*sin(3.98*p);
    return (.84*sin(p+mod) + partials*exp(-10*t))*exp(-4.3*t/length);
  }, {attack:.002, pan, room:.39, delay:.21, release:.04});
}

// Foley and transitions
export function knock(b, f, level, pan, decay = 85) {
  const grit = air();
  play('sfx', b, 6/decay, level, t => {
    const p = sweep(t, f, f*.42, .003);
    return (sin(p) + .46*sin(1.68*p) + .65*grit(1600,7700))*exp(-decay*t);
  }, {attack:.00032, pan, room:.13});
}

export function impact(b, level, opening = false) {
  hits.push(frameAt(b));
  const burst = air();
  play('sfx', b, .18, level, t => {
    const snap = sweep(t, 212, 1450, .0035);
    const head = opening ? Math.cos(snap) : sin(snap);
    return .83*tanh(1.55*head)*exp(-258*t) + burst(420,6800)*(.23*exp(-175*t)+.21*exp(-27*t))*ease(t/.0018);
  }, {attack:opening ? 0 : .00021, room:.22});
}

export function boom(b, level, decay) {
  play('sfx', b, 1.9, level, t => {
    const p = sweep(t, 43.65, 65, .034);
    return (sin(p)+.2*sin(2*p))*(.92*exp(-decay*t)+.08*exp(-2.6*t));
  }, {attack:.004,room:.45});
}

export function wind(b, length, level, kind, dir = 1) {
  for (const side of [-1,1]) {
    const hiss = air();
    play('sfx', b, length, level, (t,u) => {
      const launch = kind === 'launch', swish = kind === 'swish' || launch;
      const x = swish ? 1-u : u;
      const env = swish ? 3.55*ease(u*4)*exp(-5*u) : x*x;
      const moving = sqrt(1+side*dir*(u-.5)*1.45);
      const airBand = hiss(220 + 4080*x*x, 660+12700*x*x);
      const tone = launch ? .42*sin(sweep(t,74,780,.086)) : 0;
      return (airBand+tone)*moving*env;
    }, {attack:.006,release:kind === 'reverse' ? .05 : .019, pan:.72*side,room:.1});
  }
}

export function paper(b, level, dir) {
  for (const side of [-1,1]) {
    const rustle = air();
    play('sfx', b, .205, level, (t,u) => {
      const folds = exp(-((u-.18)**2)*120) + .48*exp(-((u-.54)**2)*44);
      return rustle(1350,3000+7500*u)*folds*(.78+.22*sin(460*t));
    }, {pan:.3*dir+.39*side});
  }
  knock(b+.088, 430, level*.56, .24*dir, 127);
}

function keycap(b) {
  const level = .081+.083*rand(), pan = .27+.13*noise();
  const clack = air(), f = 2180+430*noise();
  play('sfx', b, .067, level, t => {
    const p = tau*f*t;
    const shell = .54*sin(p*.26)+.28*sin(p*.52)+.34*sin(p*1.31);
    const contact = clack(1080,9600)*(2.4*exp(-240*t)+.49*exp(-53*t));
    return shell*exp(-119*t) + contact;
  }, {pan, attack:.00065, room:.087});
  knock(b+.046+.015*noise(), f, level*.5, pan, 248);
}

export function mechanism(b, end, kind) {
  for (let a = b, i = 0; a < end; i++) {
    if (kind === 'scroll-ticks') {
      knock(a, 660+148*(a-b)+60*noise(), .14+.04*(i%4 === 0), .42*sin(i*1.6), 126);
      a += a-b < 2 ? .25 : .125;
    } else if (kind === 'clock-ticks') {
      knock(a, i%2 ? 634 : 861, i%2 ? .134 : .178, i%2 ? -.21 : .21, 92);
      a += .5;
    } else {
      keycap(a);
      a += .25;
    }
  }
}
