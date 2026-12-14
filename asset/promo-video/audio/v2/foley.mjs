import { bs } from '../../src/v2/timeline.js';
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
  const f = 518+rand()*315;
  const shell = band(f,4), click = band(3400+rand()*1300,1.75);
  voice('sfx',b,.065,pan,.36,0,t => {
    const x = noise(), y = 2.6*shell(x)+.85*click(x);
    return v*(y+.19*sin(t*f))*(Math.exp(-126*t)+(t>.023 ? .39*Math.exp(-173*(t-.023)) : 0));
  },.00054);
}
export function ticks(b,end,days) {
  let j = 0;
  while (b < end) {
    const step = days ? (end-b > 4 ? .5 : end-b > 2 ? .25 : .125) : 1/24;
    const f = days ? (j%2 ? 907 : 712) : 1350+1910*(1-end+b);
    const v = days ? (j%2 ? .117 : .138) : .102;
    voice('sfx',b,.048,(j%2 ? .23 : -.23),.26,0,t =>
      v*(sin(t*f)+.54*sin(t*f*1.48))*Math.exp(-t*(days ? 202 : 288)),.00045);
    b += step;
    j++;
    if (end-b < 1e-6) break;
  }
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
