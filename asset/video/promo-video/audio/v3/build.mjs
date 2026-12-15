import { mkdirSync, writeFileSync } from 'node:fs';
import { CUES, SAMPLE_RATE, bs, sectionAt } from '../../src/v3/timeline.js';
import { db, lufs, peak, rate, readWav, writeWav } from '../v1/pcm.mjs';
import {
  tracks, cuts, filters, automate, renderCue, rand, noise, hz, note,
  bell, felt, pad, sing,
} from './voices.mjs';
import {
  kick, cymbal, roll, sub, knock, impact, heart, bowl,
  key, ticks, sparks, zap, air, riser, swipe, scroll, roomTone, trace, ascend,
} from './foley.mjs';
import { at, halfTime, arrange } from './score.mjs';
import { mix } from './mix.mjs';

if (SAMPLE_RATE !== rate) throw Error('时间线与 K 加权采样率不符');
const sparksInOrder = CUES.filter(c => c.type === 'spark' || c.type === 'spark-soft');
arrange();
// Timbre variations follow the occurrence of a cue, independent of its position.
const occurrences = new Map();
const cues = CUES.map(event => {
  const index = occurrences.get(event.type) ?? 0;
  occurrences.set(event.type,index+1);
  const startFrame = renderCue(() => cue(event,index));
  return {type:event.type,beat:event.beat,startFrame,startSeconds:startFrame/rate};
});
const out = new URL('./out/',import.meta.url);
mkdirSync(new URL('stems/',out),{recursive:true});
const file = new URL('nian-v3.wav',out);
writeWav(file,mix(),0x472919);
let seed = 0x104976;
for (const [name,{dry}] of Object.entries(tracks))
  writeWav(new URL(`stems/${name}.wav`,out),dry,seed++);

const pcm = readWav(file);
const report = {
  frames:pcm.length/2,sampleRate:rate,durationSeconds:pcm.length/(2*rate),
  integratedLUFS:lufs(pcm),peakDbFS:db(peak(pcm).value),cues,
};
writeFileSync(new URL('report.json',out),JSON.stringify(report,null,2)+'\n');
console.log(`nian-v3.wav  ${report.frames} frames  ${report.integratedLUFS.toFixed(3)} LUFS  ${report.peakDbFS.toFixed(4)} dBFS  ${cues.length} CUE`);

function cue(event,index) {
  const {type,beat:b,pitch,pitches,until,count} = event;
  const {keys,root} = at(b), scene = sectionAt(b);
  const glass = (t,n,v,p=0,d=.53) => bell(t,n,v,d,p,.48,'sfx');
  switch (type) {
    case 'spark': case 'spark-soft': {
      const soft = type === 'spark-soft';
      const p = soft ? [-.36,.39][index] : [0,-.22,.25,-.1][index];
      bell(b,note(pitch),soft ? .101 : .221,soft ? 1.45 : 2.34,p,1.04);
      sparks(b,soft ? .048 : .087,p);
      if (!soft) sub(b,hz(root),.087,.48);
      break;
    }
    case 'heartbeat-bed':
      for (let t=b; t<until; t++) heart(t,.083);
      break;
    case 'scroll-in':
      air(b,.61,.139,'swish',-1);
      sub(b,hz(root),.24,.78);
      break;
    case 'scroll-bed': scroll(b,until); break;
    case 'spark-die': {
      const f = hz(note(sparksInOrder[index].pitch));
      zap(b,f,.159,.089,index%2 ? -.56 : .56,.165);
      swipe(b,.152,.088,index%2 ? -.45 : .45,f*1.5);
      break;
    }
    case 'caption-hit': sub(b,hz(root),.181,.49); break;
    case 'cut': automate(cuts,b,scene.to); break;
    case 'room-tone': roomTone(b,until,hz(root)); break;
    case 'dot-ticks': case 'day-ticks': case 'counter-ticks': ticks(event); break;
    case 'slam-zero':
      impact(b,.707,123);
      sub(b,hz(note(pitch)),.272,.45);
      break;
    case 'heartbeat':
      heart(b,.249);
      heart(b+.342,.174);
      break;
    case 'glass-appear':
      glass(b,86,.073,-.19);
      air(b,.22,.043,'swish');
      break;
    case 'typing': case 'typing-fast': {
      const fast = type === 'typing-fast', total = count ?? 23;
      for (let i=0; i<total; i++) {
        const time = b+(i+(fast && i ? .19*noise() : 0))*(until-b)/total;
        key(time,(fast ? .252 : .137)*(.76+.43*rand()),noise()*.38);
      }
      break;
    }
    case 'enter':
      key(b,.293,0);
      knock(b,471,.124);
      [76,81,85].forEach((n,i) => glass(b+i*.076,n,.093,.31*(i-1)));
      break;
    case 'riser': {
      const level = {this:.132,catch:.179,wake:.18,build:.119,bloom:.174};
      riser(b,until,level[scene.id]);
      break;
    }
    case 'catch-impact':
      impact(b,.784,155);
      bowl(b,62,.081);
      sub(b,hz(root),.234,1.02);
      pad(b,keys,2.87,.111);
      break;
    case 'whoosh': air(b,.393,.086,'swish'); break;
    case 'portal':
      trace(b,.244,.31);
      air(b,.25,.149,'rise');
      ascend(b,.255,440,.069);
      break;
    case 'groove-in': halfTime(scene); break;
    case 'blip':
      glass(b,[71,74,76,78,81,76,81,86][index],index<5 ? .14 : .159,
        index<5 ? (index-2)*.31 : index%2 ? -.31 : .31,.195);
      break;
    case 'sieve':
      trace(b,.79,.37);
      swipe(b,.76,.087,.91,1790);
      break;
    case 'chime': glass(b,note(pitch),.119,index<3 ? (index-1)*.38 : .14,.661); break;
    case 'cards-in':
      [71,74,78].forEach((n,i) => {
        const p = (i-1)*.52, t = b+i*.134;
        swipe(t,.17,.114,p,1400+i*510);
        glass(t,n,.083,p,.391);
      });
      break;
    case 'stamp':
      impact(b,[.471,.505,.533,.637][index],155-index*4.5);
      knock(b,570-index*19.5,.246);
      knock(b+.047,940,.067,index%2 ? -.24 : .24);
      sub(b,69,.127,.23);
      break;
    case 'seed-rise':
      ascend(b,.974,hz(74),.083);
      air(b,.87,.042,'swish',-1);
      break;
    case 'filter-down': automate(filters,b,scene.to); break;
    case 'filter-up': automate(filters,b,until); break;
    case 'comet':
      zap(b,1830,.84,.139,.93);
      air(b,.63,.146,'swish');
      break;
    case 'snare-roll': roll(b,until); break;
    case 'collision': case 'slam-big': case 'final-hit': {
      const end = type === 'final-hit', big = type === 'slam-big';
      // Anticipate bar 30 by one beat, resolving to D with the logo.
      const chord = end ? at(b+1) : at(b);
      if (big || end) kick(b,end ? .79 : .81,true);
      impact(b,big ? .85 : end ? .74 : .86);
      sub(b,hz(chord.root),big ? .274 : end ? .164 : .226,end ? 1.27 : .78);
      air(b,.67,end ? .139 : .182,'burst');
      cymbal(b,'crash',end ? .95 : 1.37);
      pad(b,[...chord.keys,chord.arp[2]],end ? 2.09 : .72,end ? .096 : .153,true);
      felt(b,chord.keys,end ? 2.04 : .95,big ? .102 : .089);
      if (end) bowl(b+.12,62,.054);
      break;
    }
    case 'wake-chime':
      pitches.forEach((p,i) => glass(b+i*.375,note(p),.16,(i-.5)*.42,.946));
      break;
    case 'tap':
      knock(b,474,.151,.1);
      key(b,.21,.08);
      break;
    case 'sheen':
      swipe(b,.48,.162,.83,1830);
      trace(b,.68,.287);
      [69,73,76,81,88].forEach((n,i) => glass(b+i*.145,n,.077,(i-2)*.32,.54));
      break;
    case 'row':
      knock(b,671+index*63,.103,-.44);
      trace(b,.364,.176,true);
      glass(b+.59,[78,81,86][index],.123,.43,.274);
      break;
    case 'confirm': case 'confirm-soft': {
      const soft = type === 'confirm-soft';
      key(b,soft ? .236 : .364,0);
      glass(b,soft ? 76 : 81,soft ? .112 : .146,-.12);
      glass(b+.226,soft ? 81 : 86,soft ? .129 : .161,.12);
      break;
    }
    case 'launch':
      impact(b,.434);
      air(b,.54,.156,'swish',-1);
      cymbal(b,'crash',.83);
      break;
    case 'ok':
      key(b,.19,0);
      glass(b,index ? 90 : 86,.142,index ? .25 : -.25,.34);
      break;
    case 'reveal':
      impact(b,.547,146);
      sub(b,hz(root),.25,.71);
      pad(b,[...keys,74],1.12,.139,true);
      felt(b,keys,1.54,.107);
      bowl(b,69,.063);
      cymbal(b,'crash',.83);
      break;
    case 'reminder-tune': {
      const syllables = [
        [0,.71,'ua',-.115,'m'], [.87,.46,'ao',-.074,'g'], [1.43,.36,'uo',.069,'ch'],
        [1.89,.59,'oa',-.123,'y'], [2.55,.83,'ou',.112,'l'],
      ];
      pitches.forEach((p,i) => {
        const [offset,len,vowel,slide,onset] = syllables[i];
        sing(b+offset,note(p),len,vowel,.24,slide,onset);
        glass(b+offset,note(p),.079,.06,bs(len)+.19);
      });
      break;
    }
    case 'relight':
      for (let i=0; i<=15; i++) {
        const u = i/15, t = b+(until-b)*(1.6*u-.6*u*u);
        const n = 62+12*Math.floor(i/5)+[0,2,4,7,9][i%5];
        bell(t,n,.115-.038*u,.52-.29*u,.61*Math.sin(i*2.07),.65);
      }
      break;
    case 'bell': bell(b,note(pitch),.196,1.78,(index-1)*.14,1.17); break;
    default: throw Error('未实现的 CUE '+type);
  }
}
