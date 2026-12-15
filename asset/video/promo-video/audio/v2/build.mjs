import { mkdirSync, writeFileSync } from 'node:fs';
import { BEATS_PER_BAR, CHORDS, SECTIONS, CUES, SAMPLE_RATE, bs, sectionAt } from '../../src/v2/timeline.js';
import { db, lufs, peak, rate, readWav, writeWav } from '../v1/pcm.mjs';
import {
  tracks, cuts, filters, automate, renderCue, rand, noise, hz, note,
  bell, felt, pad, pluck, bass, sing,
} from './voices.mjs';
import {
  kick, snare, cymbal, roll, sub, knock, impact, heart, bowl,
  key, ticks, sparks, zap, air, riser,
} from './foley.mjs';
import { mix } from './mix.mjs';

if (SAMPLE_RATE !== rate) throw Error('时间线与 K 加权采样率不符');
const section = id => SECTIONS.find(s => s.id === id);
const beatOf = type => CUES.find(c => c.type === type).beat;
const drop = beatOf('collision');
const sigh = CUES.filter(c => c.type === 'spark').map(c => note(c.pitch));

// Keep the D and A ringing through the changes. The seventh over G carries
// the same F# as the very first tine, now leading into an open major chord.
const voicings = {
  Bm: {root:35, keys:[47,54,57,62,66], arp:[66,71,74,78,81]},
  G:  {root:31, keys:[50,55,59,62,69], arp:[67,71,74,79,81]},
  D:  {root:38, keys:[50,57,62,66,69], arp:[66,69,74,78,81]},
  Em: {root:40, keys:[52,55,59,62,66], arp:[64,67,71,74,78]},
  A:  {root:33, keys:[45,52,57,61,64], arp:[64,69,73,76,81]},
};
const at = b => voicings[CHORDS[1+Math.floor(b/BEATS_PER_BAR)]];

function halfTime({from,to,energy}) {
  for (let b=from; b<to; b+=4) {
    const {root,keys,arp} = at(b);
    kick(b,energy*1.12);
    kick(b+1.5,energy*.8);
    snare(b+2,b+4 === to ? .28 : .668);
    for (let j=0; j<8; j++) {
      cymbal(b+j*.5,'closed',j%2 ? .67 : .31,j%2 ? -.23 : .26);
      if (j%3 !== 1) pluck(b+j*.5,arp[[1,2,3,2,0,2,1,3][j]],.079,.46*sinPan(j));
    }
    bass(b,root,.675,.192);
    bass(b+1.5,root,.41,.175);
    bass(b+2.55,root+7,.29,.122);
    bass(b+3.25,root,.34,.159);
    pad(b,keys,2.1,.069);
    felt(b,keys.slice(1),1.42,.065);
    felt(b+2.75,[keys[2],keys[4]],.58,.054);
  }
}
const sinPan = i => Math.sin(i*2.17);

// Call, displaced echo, then turn upward. Leave the second half of bar 13
// to the five syllables of the phone cue instead of doubling its melody.
function melody() {
  const [fs,d,b,low] = sigh;
  const phrase = [
    [.19,fs,.44,'ao'], [.79,d,.37,'ou'], [1.41,b,.72,'oa'], [2.32,low,.42,'ou'],
    [2.81,69,.36,'ua'], [3.27,b,.63,'ao'],
    [4.12,d,.97,'oa'], [5.25,69,.34,'ou'], [5.76,fs,.53,'ao'], [6.45,d,.83,'au'],
    [7.49,69,.37,'uo'], [8.06,73,.69,'oa'], [8.88,76,.42,'ao'],
    [9.58,73,.37,'uo'], [10.15,69,.92,'ao'], [11.25,b,.28,'ua'], [11.62,73,.32,'oa'],
  ];
  phrase.forEach(([offset,n,len,vowel],i) => {
    const prev = phrase[i-1]?.[1] ?? n-3;
    sing(drop+offset,n,len,vowel,i === 0 ? .28 : .224,Math.sign(prev-n)*.073);
  });
}

function band() {
  const bloom = section('bloom'), reminder = beatOf('reminder-tune');
  for (let b=drop; b < bloom.to; b++) {
    const {root,keys,arp} = at(b);
    const part = (b-drop)%4, lift = b >= bloom.from;
    const phone = b >= reminder-.5 && b < bloom.from;
    const level = phone ? .8 : lift ? 1.1 : 1;
    const accent = b === drop || (lift && !(part%2));
    kick(b,accent ? .82 : level,accent);
    if (part%2) snare(b,.83*level);
    cymbal(b+.5,'open',1.06*level,-.12);
    for (let j=0; j<4; j++) {
      if (b+j/4 >= bloom.to-.25) break;
      cymbal(b+j/4,'closed',[.43,.71,.35,.76][j]*level,j%2 ? .26 : -.24);
    }
    bass(b,root,part === 3 ? .325 : .495,.274*level);
    if (part === 3) bass(b+.72,root+12,.135,.17);
    // Carry a long bed below shorter swells on the syncopations.
    if (!part) pad(b,keys,2.13,.078*level);
    if (part !== 2) pad(b+(part === 1 ? .5 : 0),keys.slice(1),part === 3 ? .51 : .755,.108*level,true);
    const pattern = [0,2,1,3, 2,1,0,2, 3,2,1,4, 2,0,1,2];
    for (let j=0; j<4; j++) {
      const k = 4*part+j;
      if (!lift && (phone || k%3 === 0)) continue;
      pluck(b+j*.25,arp[pattern[k]]+(lift && j%2 ? 12 : 0),lift ? .104 : .066,.61*sinPan(k));
    }
  }
  melody();
  // The lost lights return as harmonics, in reverse order.
  sigh.toReversed().forEach((n,i) => {
    sing(bloom.from+i,n,.91,'oa',.157,-.066);
    bell(bloom.from+i+.25,n+12,.112,1.05,.42*sinPan(i),.94);
  });
}

function arrange() {
  for (const {id,from:b,to} of SECTIONS) {
    const {keys,root} = at(b);
    switch (id) {
      case 'spark':
        pad(b,keys.slice(0,4),bs(to-b),.038);
        bass(b,root,1.91,.076);
        break;
      case 'storm':
        bass(b,root,bs(beatOf('cut')-b),.15);
        break;
      case 'this':
        felt(b+.33,keys.slice(0,4),1.93,.052);
        felt(b+2.12,[66,69],.91,.048);
        break;
      case 'catch':
        felt(b+.16,keys,2.06,.072);
        bass(b+.29,root,1.82,.158);
        [66,69,74,76,78].forEach((n,i) => pluck(b+1.5+i*.5,n,.092,.53*sinPan(i),.62));
        break;
      case 'nurture':
        for (let t=b; t<to; t+=4) {
          const h = at(t);
          kick(t,.29);
          snare(t+2,.24);
          bass(t,h.root,1.84,.071);
          pad(t,h.keys,2.12,.031);
          felt(t,h.keys.slice(1),1.98,.057);
          felt(t+2.28,[h.arp[2],h.arp[0]],.89,.048);
        }
        break;
      case 'wake':
        pad(b,keys,bs(drop-b),.082);
        bass(b,root,bs(drop-b),.132);
        sigh.forEach((n,i) => pluck(b+i*.75,n,.125,.46*sinPan(i),.53));
        band();
        break;
    }
  }
}

function cue({type,beat:b,pitch,pitches,until,count},index) {
  const {keys,root,arp} = at(b);
  const dir = b%1 ? -1 : 1;
  const glass = (t,n,v,p=0,d=.53) => bell(t,n,v,d,p,.48,'sfx');
  switch (type) {
    case 'spark': {
      const p = .21*[0,-1,1,-.5][index];
      bell(b,note(pitch),.222,2.33,p,1.04);
      sparks(b,.084,p);
      sub(b,hz(root),.086,.47);
      break;
    }
    case 'relight': {
      // 开头那四个音倒着回来：同一个音乐盒音色，轻一点、短一点，冲进 52 拍的重击
      const p = .21*[-.5,1,-1,0][index];
      bell(b,note(pitch),.19,1.4,p,1.04); // 比开头轻一点，但要压得过 51.5 拍后的滚奏
      sparks(b,.05,p);
      break;
    }
    case 'heartbeat-bed':
      for (let t=b; t<until; t++) heart(t,.083);
      break;
    case 'reverse-swell': riser(b,until,.157,true); break;
    case 'storm-hit':
      impact(b,.42);
      sub(b,hz(root),.31,1.21);
      air(b,.66,.247,'burst');
      break;
    case 'storm-bed': air(b,bs(until-b),.291,'storm'); break;
    case 'spark-die':
      zap(b,hz(sigh[index]),.216,.151,dir*.57,.31);
      air(b,.207,.092,'sigh',dir);
      break;
    case 'counter-ticks': ticks(b,until,false); break;
    case 'slam-zero':
      impact(b,.748,123);
      sub(b,hz(note(pitch)),.283,.45);
      break;
    case 'cut': automate(cuts,b,sectionAt(b).to); break;
    case 'heartbeat':
      heart(b,.273);
      heart(b+.342,.197);
      break;
    case 'glass-appear':
      glass(b,86,.078,-.18);
      air(b,.22,.049,'swish');
      break;
    case 'typing': case 'typing-fast': {
      const fast = type === 'typing-fast', total = count ?? 23;
      for (let i=0; i<total; i++) {
        const time = b+(i+(fast && i ? .19*noise() : 0))*(until-b)/total;
        key(time,(fast ? .246 : .123)*(.7+.45*rand()),noise()*.38);
      }
      break;
    }
    case 'enter':
      key(b,.29,0);
      knock(b,471,.121);
      [78,81,86].forEach((n,i) => glass(b+i*.076,n,.094,.31*(i-1)));
      break;
    case 'riser': riser(b,until,sectionAt(b).id === 'this' ? .146 : sectionAt(b).id === 'build' ? .166 : .204); break;
    case 'catch-impact':
      impact(b,.807,155);
      bowl(b,62,.079);
      sub(b,hz(root),.235,1.02);
      pad(b,keys,2.32,.108);
      break;
    case 'whoosh': air(b,.393,.078,'swish'); break;
    case 'groove-in': halfTime(sectionAt(b)); break;
    case 'blip':
      glass(b,arp[[1,2,0,3,4][index%5]],index<5?.138:.1,dir*.48,.146); // 后 3 声是蓝图对话与复制按键，轻一点
      break;
    case 'gate-whoosh':
      air(b,.66,.123,'swish',-1);
      zap(b,1047,.39,.064,.57,.38);
      break;
    case 'chime': glass(b,note(pitch),.117,(index-1)*.4,.67); break;
    case 'stamp':
      impact(b,[.227,.442,.53][index],155-index*4.5);
      knock(b,570-index*19.5,index === 0 ? .165 : .211);
      knock(b+.047,940,.065,dir*.24);
      sub(b,69,.154,.23);
      break;
    case 'filter-down': automate(filters,b,sectionAt(b).to); break;
    case 'day-ticks': ticks(b,until,true); break;
    case 'comet':
      zap(b,1830,.84,.128,.93);
      air(b,.63,.134,'swish');
      break;
    case 'snare-roll': roll(b,until); break;
    case 'collision': case 'slam-big': case 'final-hit': {
      const end = type === 'final-hit', big = type === 'slam-big';
      if (end) kick(b,.79,true);
      impact(b,big ? .88 : end ? .73 : .81);
      sub(b,hz(root),big ? .282 : .226,end ? 1.2 : .78);
      air(b,.67,big ? .195 : .17,'burst');
      cymbal(b,'crash',end ? .99 : 1.34);
      pad(b,[...keys,arp[2]],end ? 1.91 : .72,end ? .134 : .15,true);
      felt(b,keys,end ? 1.85 : .95,big ? .106 : .084);
      if (end) bowl(b,62,.065);
      break;
    }
    case 'wake-chime':
      pitches.forEach((p,i) => glass(b+i*.375,note(p),.164,(i-.5)*.42,.96));
      break;
    case 'sheen':
      air(b,.67,.121,'rise');
      [78,81,86,90,93].forEach((n,i) => glass(b+i*.145,n,.073,(i-2)*.32,.61));
      break;
    case 'row': glass(b,[86,81,78,88][index],.157,b%2 ? -.33 : .33,.257); break;
    case 'confirm':
      key(b,.38,0);
      glass(b,81,.147,-.13);
      glass(b+.23,88,.178,.13);
      break;
    case 'launch':
      impact(b,.422);
      air(b,.54,.16,'swish',-1);
      cymbal(b,'crash',.78);
      break;
    case 'reveal':
      pad(b,keys,.92,.123,true);
      felt(b,keys,1.49,.098);
      bowl(b,71,.059);
      break;
    case 'reminder-tune': {
      // Relative beat, duration, vowels, scoop, consonant gesture.
      const syllables = [
        [0,.71,'ua',-.115,'m'], [.87,.46,'ao',-.074,'g'], [1.43,.36,'uo',.069,'ch'],
        [1.89,.59,'oa',-.123,'y'], [2.55,.83,'ou',.112,'l'],
      ];
      pitches.forEach((pitch,i) => {
        const [offset,len,vowel,slide,onset] = syllables[i];
        sing(b+offset,note(pitch),len,vowel,.247,slide,onset);
      });
      break;
    }
    case 'bell': bell(b,note(pitch),.194,1.71,(index-1)*.14,1.19); break;
    default: throw Error('未实现的 CUE '+type);
  }
}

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
const file = new URL('nian-v2.wav',out);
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
console.log(`nian-v2.wav  ${report.frames} frames  ${report.integratedLUFS.toFixed(3)} LUFS  ${report.peakDbFS.toFixed(4)} dBFS  ${cues.length} CUE`);
