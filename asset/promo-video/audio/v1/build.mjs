import { mkdirSync, writeFileSync } from 'node:fs';
import { BEATS_PER_BAR, CHORDS, SECTIONS, CUES, SAMPLE_RATE, bs } from '../../src/v1/timeline.js';
import { db, lufs, peak, rate, readWav, writeWav } from './pcm.mjs';
import {
  tracks, renderCue, note, kick, clap, metal, roll, reese, sub, chord, pluck, bell,
  knock, impact, boom, wind, paper, mechanism,
} from './voices.mjs';
import { mix } from './mix.mjs';

if (SAMPLE_RATE !== rate) throw Error('节拍表与 K 加权采样率不一致');

// Inversions keep the inner lines close across bar changes. Bass uses the root.
const harmony = {
  Fm: { root:29, keys:[53, 60, 65, 68], arp:[65, 68, 72, 77, 80] },
  Db: { root:37, keys:[53, 61, 65, 68], arp:[65, 68, 73, 77, 80] },
  Ab: { root:32, keys:[51, 60, 63, 68], arp:[63, 68, 72, 75, 80] },
  Eb: { root:39, keys:[55, 58, 63, 67], arp:[63, 67, 70, 75, 79] },
};
const at = b => harmony[CHORDS[1 + Math.floor(b/BEATS_PER_BAR)]];

function groove({id, from, to, energy}) {
  const high = ['forge','launch','climax'].includes(id);
  const climax = id === 'climax';
  const level = energy * (climax ? 1.17 : high ? 1.05 : 1);
  const stop = climax ? to-.25 : to;
  for (let b = from; b < stop; b++) {
    const {root, keys, arp} = at(b);
    const beat = b % 4;
    const accent = id === 'stamps' && beat < 3;
    const layered = (climax && beat%2 === 0) || (id === 'launch' && beat === 0);
    kick(b, (accent ? .53 : layered ? .84 : 1)*level);
    if (beat % 2) clap(b, level*(accent ? .63 : 1));
    metal(b+.5, 'open', level*(high ? .85 : 1), -.16);
    for (let j = 0; j < 4 && b+j/4 < stop; j++) {
      const i = beat*4+j;
      metal(b+j/4, 'closed', [.58,.85,.41,.74][j]*level, (i%3-1)*.27);
      const pattern = id === 'cards' || id === 'launch'
        ? [3,2,1,0,2,1,0,1, 3,2,1,0,4,3,2,1]
        : [0,2,3,1,2,0,2,1, 0,2,4,3,2,1,2,0];
      pluck(b+j/4, arp[pattern[i]], [.144,.091,.117,.083][j]*level, .49*Math.sin(i*1.94));
    }
    reese(b, root, beat === 3 ? .166 : .242, .34*level);
    reese(b+.5, root+(beat === 3 ? 12 : 0), beat === 1 ? .15 : .234, (high ? .27 : .306)*level);
    if (beat === 1) reese(b+.8125, root, .09, .24*level);

    // Punctuate the four-on-the-floor pulse with a 3+3+2 eighth-note phrase.
    if (beat === 0 || beat === 3) chord(b, keys, .442, .205*level, 'brass');
    if (beat === 1) chord(b+.5, keys, .55, .214*level, 'brass');
    if (high && beat % 2 === 0) {
      chord(b, keys.slice(1).map(n => n+12), .97, climax ? .29 : .155, 'lead');
      pluck(b+.75, arp[beat ? 3 : 4], .129, -.25);
      pluck(b+1.5, arp[2], .11, .25);
    }
  }
}

function arrange(section) {
  const {id, from:b, to, energy} = section;
  const {keys, root} = at(b);
  switch (id) {
    case 'hook':
      chord(b, keys.map(n => n-12), bs(to-b), .28*energy, 'pad');
      sub(b, root, bs(to-b), .22);
      reese(b+1, root, bs(to-b-1), .159);
      break;
    case 'break': chord(b+2.2, keys, bs(1.94), .095, 'pad'); break;
    case 'logo': chord(b, keys, bs(to-b), .31*energy, 'pad'); break;
    case 'wait':
      kick(b, .83);
      chord(b, keys, bs(to-b)+.12, .40*energy, 'pad');
      break;
    case 'wake': chord(b, keys, bs(to-b), .31*energy, 'pad'); break;
    case 'slams': case 'end': break; // Entirely cue-driven.
    default: groove(section);
  }
}

function cue({beat:b, type, until, pitch, pitches}) {
  const { keys, arp } = at(b);
  const dir = b%2 ? -1 : 1;
  switch (type) {
    case 'impact-soft':
      impact(b, 1.17, true);
      kick(b);
      wind(b,.48,.17,'swish');
      break;
    case 'scroll-ticks': case 'clock-ticks': case 'typing':
      mechanism(b, until, type);
      break;
    case 'notify': {
      const n = b < 2 ? 72 : b < 3 ? 77 : 80;
      bell(b,n,.147,.21,.24*dir);
      bell(b+.115,n+(n === 77 ? 7 : 5),.112,.172,-.24*dir);
      break;
    }
    case 'riser': wind(b,bs(until-b),b === 0 ? .145 : .198,'rise'); break;
    case 'reverse-swell': wind(b,bs(until-b),.395,'reverse'); break;
    case 'slam': case 'slam-fall': {
      const n = note(pitch), falling = type === 'slam-fall';
      kick(b,.94);
      clap(b,1.23);
      sub(b,n,.446,.505,falling);
      chord(b,[n+12,n+24,n+31],.366,.422,'stab');
      impact(b,1.32);
      break;
    }
    case 'boom': boom(b,.405,23); break;
    case 'bell': bell(b,note(pitch),b === 10 ? .208 : .184,1.36,0,.69); break;
    case 'chime-arp':
      pitches.forEach((p,i) => bell(b+i*.5,note(p),.184,1.18,(i-1.5)*.26));
      break;
    case 'snare-roll': roll(b,until); break;
    case 'whoosh': wind(b,b === 35 ? .238 : .383,.183,'swish',dir); break;
    case 'drop': impact(b,1.38); metal(b,'crash',1.27); break;
    case 'count-blip': case 'count-blip-big':
      bell(b,arp[b === 18 ? 1 : b === 20 ? 2 : 3],b === 22 ? .214 : .155,.356,.18);
      break;
    case 'crash': metal(b,'crash',1); break;
    case 'paper-flip': paper(b,.267,dir); break;
    case 'stamp':
      boom(b,.355,14);
      impact(b,1.21);
      knock(b,439-53*(b-32),.423,0,41);
      knock(b+.058,830,.167,.15,96);
      paper(b,.273,dir);
      break;
    case 'alarm':
      pitches.forEach((n,i) => bell(b+i*.375,note(n),.24,.54,(i-.5)*.39,1.27));
      break;
    case 'sheen':
      wind(b,.535,.085,'rise');
      [84,87,92,96,99].forEach((n,i) => bell(b+i*.102,n,.066,.843,i*.31-.62));
      break;
    case 'launch':
      impact(b,1.35);
      wind(b,.632,.165,'launch');
      metal(b,'crash',.97);
      break;
    case 'slam-big':
      impact(b,1.54);
      metal(b,'crash',1.26);
      boom(b,.313,11);
      chord(b,keys,.638,.31,'stab');
      break;
    case 'final-hit':
      impact(b,1.59);
      kick(b,.86);
      metal(b,'crash',1.4);
      boom(b,.302,4.8);
      chord(b,[...keys,72,77],1.36,.491,'stab');
      break;
    default: throw Error(`未实现的 CUE ${type}`);
  }
}

SECTIONS.forEach(arrange);
const cues = CUES.map(event => {
  const startFrame = renderCue(() => cue(event));
  return { type:event.type, beat:event.beat, startFrame, startSeconds:startFrame/rate };
});
const out = new URL('./out/', import.meta.url);
mkdirSync(new URL('stems/',out), {recursive:true});
const file = new URL('nian-promo.wav',out);
writeWav(file, mix(), 0x472918);
let seed = 0x104876;
for (const [name, {dry}] of Object.entries(tracks))
  writeWav(new URL(`stems/${name}.wav`,out), dry, seed++);

const pcm = readWav(file);
const report = {
  frames:pcm.length/2, sampleRate:rate, durationSeconds:pcm.length/(2*rate),
  integratedLUFS:lufs(pcm), peakDbFS:db(peak(pcm).value), cues,
};
writeFileSync(new URL('report.json',out), JSON.stringify(report,null,2)+'\n');
console.log(`nian-promo.wav  ${report.frames} frames  ${report.integratedLUFS.toFixed(3)} LUFS  ${report.peakDbFS.toFixed(4)} dBFS  ${cues.length} CUE`);
