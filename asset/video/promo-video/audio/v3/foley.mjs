import { bs, dotBeat, dayBeat } from '../../src/v3/timeline.js';
import { rate } from '../v1/pcm.mjs';
import { frameAt, kicks, voice, sin, noise, rand, ease, band, lowpass, hz } from './voices.mjs';

// Integral of an exponentially falling instantaneous frequency.
const drop = (t,f,sweep,k) => f*t+sweep/k*(1-Math.exp(-k*t));

export function kick(b,v=1,layered=false) {
  kicks.push(frameAt(b));
  const skin = band(1650,1.7);
  voice('drums',b,.4,0,.048,0,t => {
    const p = drop(t,51,119,51)+1.12*(1-Math.exp(-610*t));
    const body = layered ? 1-.46*ease((t-.004)/.006)*(1-ease((t-.025)/.059)) : 1;
    return v*body*(.41*Math.tanh(1.43*sin(p)+.23*sin(2*p))*Math.exp(-7.1*t)
      +.24*skin(noise())*Math.exp(-260*t));
  },.00053);
}
export function snare(b,v,roll=false) {
  const f = roll ? 218+v*91 : 192;
  voice('drums',b,.19,0,.42,0,t =>
    .235*v*sin(drop(t,f,131,82))*Math.exp(-22*t),.00061);
  for (const side of [-1,1]) {
    const wire = band(1870+side*310,.72), air = band(6420,.94);
    voice('drums',b,.32,side*.48,.48,0,t => {
      const x = noise(), s = wire(x)+.48*air(x);
      const clap = !roll && t < .032 ? Math.exp(-230*(t%.0107)) : 0;
      return .31*v*s*(Math.exp(-t*(roll ? 26 : 13))+.87*clap);
    },.00063);
  }
}
export function roll(b,end) {
  for (let t=b; t < end; t += end-t > 1.25 ? .5 : end-t > .5 ? .25 : .125) {
    const u = (t-b)/(end-b);
    snare(t,(.22+.54*u)*(t%1 === 0 ? 1 : .83),true);
  }
}

export function cymbal(b,type,v,pan=0) {
  const crash = type === 'crash', open = type === 'open';
  const d = crash ? 1.95 : open ? .275 : .077;
  for (const side of [-1,1]) {
    const high = band(9110+side*660,1.38), sheen = band(crash ? 4360 : 6830,2.1);
    const metal = band(5380+side*222,13);
    voice('drums',b,d,pan+side*.48,crash ? .61 : .19,0,(t,u) => {
      const x = noise();
      return v*(crash ? .117 : open ? .077 : .061)*(high(x)+.66*sheen(x)+.53*metal(x))
        *(.64*Math.exp(-5*u)+.36*Math.exp(-24*u));
    },crash ? .003 : .00077);
  }
}

export function sub(b,f,v,d=.76) {
  voice('sfx',b,d,0,.055,0,(t,u) => {
    const p = drop(t,f,41,26);
    return v*(sin(p)+.17*sin(2*p))*Math.exp(-4.2*u);
  },.008,.041);
}

// A short, pitched mallet strike with synchronous shell modes. Longer lows
// arrive separately so the attack stays tactile even on a small speaker.
export function knock(b,f,v,pan=0,room=.18) {
  const wood = band(f*3.2,1.7);
  voice('sfx',b,.127,pan,room,0,t => {
    const p = f*t;
    return v*(sin(p)*Math.exp(-43*t)+.47*sin(3.13*p)*Math.exp(-86*t)
      +.33*sin(5.08*p)*Math.exp(-164*t)+.26*wood(noise())*Math.exp(-216*t));
  },.00032);
}
export function impact(b,v,f=137) {
  const felt = band(608,.82);
  voice('sfx',b,.287,0,.32,0,t => {
    const p = drop(t,f,29,98);
    return v*(.73*sin(p)*Math.exp(-33*t)+.35*sin(1.22*p)*Math.exp(-98*t)
      +.21*sin(4.88*p)*Math.exp(-156*t)+.24*felt(noise())*Math.exp(-55*t));
  },.00054);
}

export function heart(b,v) {
  const chest = band(158,1.2);
  voice('sfx',b,.224,0,.2,0,t => {
    const p = drop(t,52,44,30);
    return v*(sin(p)+.32*sin(1.94*p)+1.1*chest(noise()))*Math.exp(-20*t);
  },.007);
}

export function bowl(b,n,v) {
  const f = hz(n);
  // The bell rim beats slowly against the opposite side.
  for (const s of [-1,1]) {
    voice('sfx',b,3.4,s*.42,.98,.094,t => {
      const p = t*(f+s*.48);
      return v*(sin(p)*Math.exp(-1.4*t)+.44*sin(2.006*p)*Math.exp(-2.2*t)
        +.23*sin(3.017*p)*Math.exp(-3.1*t)+.13*sin(5.39*p)*Math.exp(-6.4*t));
    },.012,.17);
  }
}

export function key(b,v,pan) {
  const f = 423+rand()*412;
  const shell = band(f,4), click = band(3400+rand()*1300,1.75);
  voice('sfx',b,.065,pan,.23,0,t => {
    const x = noise(), y = 2.1*shell(x)+1.13*click(x);
    const lift = t-(.019+.012*(f-423)/412);
    return v*(y+.146*sin(t*f))*(Math.exp(-126*t)+.42*ease(lift/.001)*Math.exp(-173*lift));
  },.00054);
}
export function sparks(b,v,pan) {
  for (let i=0; i<6; i++) {
    const fizz = band(5330+rand()*3710,1.46);
    voice('sfx',b+(i ? rand()*.19 : 0),.025,pan+noise()*.35,.46,0,t =>
      v*fizz(noise())*Math.exp(-422*t),.00019);
  }
}
export function zap(b,f,d,v,pan,fall=.78) {
  voice('sfx',b,d,u => pan*(1-ease(u)),.57,.1,(t,u) => {
    const p = drop(t,f*(1-fall),f*fall,4/d);
    return v*Math.exp(-4*u)*sin(p+.14*sin(p*2.01));
  },.0014);
}

export function air(b,d,v,kind,dir=1) {
  const storm = kind === 'storm', rise = kind === 'rise', burst = kind === 'burst';
  for (const side of [-1,1]) {
    const hp = lowpass(), lp = lowpass(), whistle = band(1200+side*321,3);
    const pan = u => side*.43+dir*(storm ? .52*sin(u*1.23) : rise || burst ? 0 : .5*(1-2*u));
    voice('sfx',b,d,pan,.43,0,(t,u) => {
      const motion = .5+.5*sin(1.71*u+side*.12);
      const center = storm ? 335+1790*motion : rise ? 380*22**u : burst ? 13650 : 850+5800*sin(.5*u);
      const x = noise();
      const lowCut = storm ? 94 : burst ? 255 : center*.32;
      const y = lp(x-hp(x,lowCut),center);
      const level = burst ? Math.exp(-6*u) : storm ? .79+.21*sin(3.4*u)
        : rise ? .07+.93*u**2 : sin(.5*u)**1.55;
      return v*level*(y+(storm ? .93 : .39)*whistle(x));
    },burst ? .006 : .005,rise ? .021 : .036);
  }
}

export function riser(b,end,v,reverse=false) {
  const d = bs(end-b);
  air(b,d,v,'rise');
  for (const side of [-1,1]) {
    let p = 0;
    voice('sfx',b,d,side*.63,.7,0,(t,u) => {
      p += (reverse ? 370 : 92.5*8**u)*(1+side*.006)/rate;
      return v*.29*u**3*(sin(p)+.46*sin(2*p)+.24*sin(3*p));
    },.004,.02);
  }
}

// The paper edge and the soft friction have different trajectories. Each
// stroke accelerates through the centre, then closes as it leaves the screen.
export function swipe(b,d,v,pan,f) {
  const body = band(f,1.85), edge = band(2.35*f,2.9), lp = lowpass();
  voice('sfx',b,d,u => pan*(2*ease(u)-1),.16,0,(t,u) => {
    const x = noise(), arc = sin(.5*u);
    const y = lp(x,f*(.4+2.2*arc));
    return v*(y+.89*body(x)+.4*edge(x))*arc**2*(1.3-.6*u);
  },.002,.005);
}

export function scroll(b,end) {
  for (let t=b,i=0; t<end; i++) {
    const u = (t-b)/(end-b), gap = .066+.76*(1-u)**1.55;
    const side = (i%2 ? 1 : -1)*(.52+.39*rand());
    const f = (390+2330*u*u)*(.92+.16*rand());
    swipe(t,Math.min(bs(end-t),.057+.4*gap),.11+.022*u,side,f);
    // A little movement below the rush, like the cards snapping into place.
    knock(t,221+410*u,.034+.031*u,-side*.6,.09);
    t += gap*(1+.065*noise());
  }
  for (const side of [-1,1]) {
    const low = lowpass(), wind = band(385+side*46,.87);
    voice('sfx',b,bs(end-b),side*.66,.09,0,(t,u) => {
      const x = noise();
      return (.029+.104*u*u)*(low(x,300+1900*u*u)+1.35*wind(x));
    },.07,.008);
  }
}

export function roomTone(b,end,f) {
  const d = bs(end-b);
  for (const side of [-1,1]) {
    const low = lowpass(), window = band(410+side*42,.95);
    voice('sfx',b,d,side*.66,.08,0,(t,u) => {
      const x = noise();
      return (.024+.005*sin(.34*t))*(.56*low(x,2570)+window(x))*(1-.68*ease(7*u-4));
    },.092,.42);
  }
  voice('sfx',b,d,0,0,0,(t,u) =>
    .013*(sin(t*f)+.33*sin(t*f*1.998))*(1-ease((u-.45)/.14)),.4,.3);
}

// Calendar escapement, river counter and star clock share a pair of modes.
// Each contact gets its own sample-accurate onset, even inside a video frame.
export function ticks({type,beat,until,count}) {
  const day = type === 'day-ticks', dot = type === 'dot-ticks';
  const total = count ?? (day ? 43 : 48);
  // Wind up at the cue. The first numbered day follows at dayBeat(1).
  if (day) swipe(beat,bs(dayBeat(1)-beat),.052,-.63,628);
  for (let i=0; i<total; i++) {
    const x = i/total;
    const t = day ? dayBeat(i+1) : dot ? dotBeat(i) : beat+(until-beat)*x;
    const u = (t-beat)/(until-beat);
    const f = day ? (i%2 ? 831 : 635) : dot ? 1370+340*(i%2)+133*noise() : 1050+2080*x;
    const pan = day ? .48*sin(.68*u) : dot ? .53*(2*(i%12)/11-1) : .45*(2*x-1);
    const v = day ? .133 : dot ? (.041-.019*x)*(i%12 ? .9 : 1.38) : .063;
    const edge = band(f*2.1,1.45), damp = day ? 142 : dot ? 462 : 289;
    voice('sfx',t,day ? .067 : .024,pan,day ? .59 : .14,0,s =>
      v*(sin(s*f)+.48*sin(s*f*1.54)+1.23*edge(noise()))*Math.exp(-s*damp),.00027,.004);
  }
}

// Moving bandpass with fixed pole radius. The zeroes at DC and Nyquist keep
// the sweep airy at the extremes. Use the same gesture for a pencil on paper.
export function trace(b,d,v,pencil=false) {
  const r = Math.exp(-Math.PI*(pencil ? 625 : 310)/rate);
  let y1=0, y2=0, x1=0, x2=0;
  const graphite = band(3550,1.1);
  voice('sfx',b,d,u => .86*(2*ease(u)-1),.28,.066,(t,u) => {
    const f = pencil ? 1920+870*u+240*sin(41*t) : 320*19**ease(u);
    const x = noise();
    const y = (1-r)*(x-x2)+2*r*Math.cos(2*Math.PI*f/rate)*y1-r*r*y2;
    x2=x1; x1=x; y2=y1; y1=y;
    const line = pencil ? .4*graphite(x)*(.7+.3*sin(62*t+.14*sin(11*t))) : 0;
    return v*((pencil ? .61 : 1)*y+line)*sin(.5*u)**.61;
  },.004,.014);
}

export function ascend(b,d,f,v) {
  for (const side of [-1,1]) {
    let p = 0;
    voice('sfx',b,d,u => side*(.06+.71*u),.81,.12,(t,u) => {
      p += f*2**ease(u)*(1+side*.0019)/rate;
      return v*(sin(p)+.23*sin(2.003*p))*sin(.5*u)**2;
    },.009,.09);
  }
}
