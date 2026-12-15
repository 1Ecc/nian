import { BEATS_PER_BAR, CHORDS, SECTIONS, CUES, bs } from '../../src/v3/timeline.js';
import { note, bell, felt, pad, pluck, bass, sing, halo } from './voices.mjs';
import { kick, snare, cymbal } from './foley.mjs';

const section = id => SECTIONS.find(s => s.id === id);
const beatOf = type => CUES.find(c => c.type === type).beat;
const drop = beatOf('collision');
export const sigh = CUES.filter(c => c.type === 'spark').map(c => note(c.pitch));

// Keep the D and A ringing through the changes. The seventh over G carries
// the same F# as the very first tine, now leading into an open major chord.
const voicings = {
  Bm: {root:35, keys:[47,54,57,62,66], arp:[66,71,74,78,81]},
  G:  {root:31, keys:[50,55,59,62,69], arp:[67,71,74,79,81]},
  D:  {root:38, keys:[50,57,62,66,69], arp:[66,69,74,78,81]},
  Em: {root:40, keys:[52,55,59,62,66], arp:[64,67,71,74,78]},
  A:  {root:33, keys:[45,52,57,61,64], arp:[64,69,73,76,81]},
};
export const at = b => voicings[CHORDS[1+Math.floor(b/BEATS_PER_BAR)]];

const pan = i => .57*Math.sin(2.17*i);

// In the river the backbeat starts two beats into a harmonic bar. Look up
// notes at the time of playing so that bass changes stay on the picture.
export function halfTime({from,to,energy}) {
  const hits = CUES.filter(c => c.type === 'stamp').map(c => c.beat);
  for (let t=from; t<to; t++) {
    const beat = (t-from)%4, stamped = hits.includes(t);
    const {root,keys} = at(t);
    if (!beat && !stamped) kick(t,energy*1.1);
    if (beat === 1 && !hits.includes(t+1)) kick(t+.5,.51);
    if (beat === 2 && !stamped) snare(t,.61);
    if (beat === 3 && t < to-2) snare(t+.78,.137,true);
    if (!beat || !(t%4)) {
      const len = !beat ? .65 : .48;
      bass(t,root,len,.191);
      felt(t,keys.slice(1),1.51,.064);
      if (!beat) pad(t,keys,1.1,.058);
    } else if (!stamped) {
      bass(t+(beat === 1 ? .5 : .25),root+(beat === 1 ? 7 : 0),.238,.134);
    }
    if (t >= to-1) break;
    if (!stamped) cymbal(t,'closed',.34,.31);
    cymbal(t+.507,beat === 3 ? 'open' : 'closed',.57,-.22);
    // Leave the five sources, three chimes and three seals a hole in the riff.
    for (const step of [0,.52,.77]) {
      const when = t+step, k = Math.round((when-from)*4)%16;
      if (when < from+3.5 || (when >= from+8 && when < from+10) || stamped) continue;
      const degree = [0,-1,2,-1,-1,-1,1,3,2,-1,-1,1,-1,-1,0,2][k];
      if (degree >= 0) pluck(when,at(when).arp[degree],.093,pan(k),.36);
    }
  }
  felt(to-1.5,[59,62,69],1.27,.077);
}

function melody() {
  const [fs,d,b,low] = sigh;
  // Sigh, answer. The third phrase fragments into the sounds of drafting.
  // Bring the answer back a third higher for the sprint into the reveal.
  const phrases = [
    [0, [
      [.14,fs,.5,'ua'], [.77,d,.38,'ao'], [1.34,b,.76,'ou'], [2.26,low,.38,'oa'],
      [2.8,69,.36,'uo'], [3.25,b,.61,'ao'],
    ]],
    [4, [
      [.04,d,.82,'oa'], [1.04,69,.36,'uo'], [1.54,fs,.46,'ao'],
      [2.29,76,.36,'ua'], [2.78,d,.91,'ou'],
    ]],
    [8, [
      [.26,73,.48,'uo'], [.98,76,.41,'ao'], [2.07,69,.77,'ou'],
      [3.72,73,.23,'ua'], [4.03,d,.62,'ao'], [5.67,b,.37,'uo'], [7.07,low,.56,'ou'],
    ]],
    [16, [
      [.09,67,.48,'oa'], [.74,b,.56,'au'], [2.83,d,.54,'ou'],
      [4.03,73,.31,'ua'], [4.78,76,.46,'oa'], [5.48,81,.47,'ao'],
    ]],
    [22, [
      [.09,76,.58,'oa'], [.79,73,.32,'uo'], [1.22,69,.33,'ua'], [1.6,73,.32,'ao'],
      [2.03,d,.69,'oa'], [2.82,fs,.45,'au'], [3.48,81,.63,'ao'], [4.4,fs,.81,'ou'],
    ]],
  ];
  for (const [bar,phrase] of phrases) {
    let last = phrase[0][1]-2;
    for (const [offset,n,len,vowel] of phrase) {
      const v = bar === 8 || bar === 16 ? .174 : bar === 22 ? .236 : .224;
      sing(drop+bar+offset,n,len,vowel,v,.067*Math.sign(last-n));
      last = n;
    }
  }
}

function band() {
  const blueprint = section('blueprint').from, build = section('build').from;
  const reveal = beatOf('reveal'), bloom = section('bloom').from;
  for (let t=drop; t<reveal; t++) {
    const {keys,root,arp} = at(t);
    const k = (t-drop)%4, drafting = t >= blueprint && t < build;
    const hot = t >= build, v = hot ? 1.09 : drafting ? .83 : 1;
    if (!drafting || k !== 3) kick(t,t===drop ? .8 : v,t===drop || t===build);
    else kick(t+.5,.62);
    if (k%2) snare(t,.79*v);
    if (t+.5 < reveal) cymbal(t+.5,drafting ? 'closed' : 'open',.99*v,-.13);
    for (let j=0; j<4 && t+j/4<reveal; j++) {
      if (!drafting || (j+k)%2) cymbal(t+j/4,'closed',[.38,.61,.34,.73][j]*v,j%2 ? .28 : -.25);
      const i = k*4+j;
      const a = [0,2,1,3, 2,1,0,2, 3,2,1,4, 2,0,1,2][i];
      if (hot || (drafting ? i%3 === 2 : i%3 !== 0))
        pluck(t+j/4,arp[a]+(hot && j%2 ? 12 : 0),(hot ? .091 : .069)*v,pan(i));
    }
    bass(t,root,k===3 ? .308 : .481,.268*v);
    if (k===3) bass(t+.71,root+12,.131,.162*v);
    if (k===0) {
      pad(t,keys,2.13,.078*v);
      if (drafting) felt(t,keys.slice(1),1.55,.082);
    }
    if (drafting) {
      if (k%2===0) pad(t+.46,keys.slice(1),.43,.102,true);
    } else if (k!==2) {
      pad(t+(k===1 ? .5 : 0),keys.slice(1),k===3 ? .48 : .74,.11*v,true);
    }
  }
  melody();
  // The reminder gets the centre to itself. Keep the pulse in the bass.
  for (let t=Math.ceil(reveal); t<bloom; t++) {
    if (t%2 === 0) kick(t,.62);
    bass(t,at(t).root,.46,.17);
    if (t%4 === 0) pad(t,at(t).keys,bs(bloom-t),.059);
    cymbal(t+.5,'closed',.48,-.29);
  }
  for (let i=0; i<4; i++) {
    const t = bloom+i;
    if (i) kick(t,.96);
    if (i%2) snare(t,.78);
    cymbal(t+.5,'open',.88);
    bass(t,at(t).root,.481,.256);
    sing(t,sigh[3-i],.85,'oa',.155,-.061);
  }
  pad(bloom+1,at(bloom+1).keys,1.39,.105,true);
}

export function arrange() {
  for (const {id,from:b,to} of SECTIONS) {
    const {keys,root} = at(b);
    switch (id) {
      case 'spark':
        halo(b,keys.slice(0,4),bs(to-b),.023);
        break;
      case 'scroll':
        bass(b,root,bs(8-b),.11);
        bass(8,at(8).root,bs(beatOf('cut')-8),.142);
        pad(8,at(8).keys.slice(0,3),bs(beatOf('cut')-8),.059);
        break;
      case 'catch':
        felt(b+.13,keys,2.44,.084);
        bass(b+.23,root,2.79,.168);
        halo(b,[57,62,66,69,76],3.05,.051);
        [66,69,74,76,78].forEach((n,i) => pluck(b+1.5+i*.5,n,.094,pan(i),.63));
        pad(to-2,at(to-2).keys,1.16,.074);
        break;
      case 'nurture':
        for (let t=b; t<to; t+=4) {
          const h = at(t);
          pad(t,h.keys,2.27,.031);
          bass(t,h.root,1.948,.052);
          halo(t,h.keys.slice(1),2.54,.033);
          felt(t,h.keys.slice(1),1.98,.044);
        }
        [78,74,71,66].forEach((n,i) => bell(b+1+i*3,n,.057,2.11,pan(i),1.23));
        break;
      case 'wake':
        pad(b,keys,bs(drop-b),.084);
        bass(b,root,bs(drop-b),.136);
        [69,71,73,76,81].forEach((n,i) => pluck(b+i*.75,n,.116,pan(i),.57));
        band();
        break;
    }
  }
}
