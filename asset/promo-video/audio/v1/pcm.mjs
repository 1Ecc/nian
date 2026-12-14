// Shared 48 kHz stereo PCM and BS.1770 meter. Samples are interleaved L, R.
import { readFileSync, writeFileSync } from 'node:fs';

export const rate = 48000;
export const db = x => 20 * Math.log10(x);
export const gain = d => 10 ** (d / 20);

export function random(seed) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
}

export function writeWav(file, data, seed) {
  const buf = Buffer.alloc(44 + data.length * 2);
  buf.write('RIFF');
  buf.writeUInt32LE(buf.length - 8, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(buf.length - 44, 40);
  const rand = random(seed);
  for (let i = 0; i < data.length; i++) {
    const q = Math.round(data[i] * 32768 + (rand() - rand()));
    if (!Number.isFinite(q) || Math.abs(q) > 32767) throw Error(`${file} overflow at ${i}`);
    buf.writeInt16LE(q, 44 + 2 * i);
  }
  writeFileSync(file, buf);
}

export function readWav(file) {
  const buf = readFileSync(file);
  const id = i => buf.toString('latin1', i, i + 4);
  const u32 = i => buf.readUInt32LE(i);
  const u16 = i => buf.readUInt16LE(i);
  if (id(0) !== 'RIFF' || id(8) !== 'WAVE' || u32(4) + 8 !== buf.length)
    throw Error('RIFF/WAVE 文件头或大小错误');
  let fmt, pcm;
  for (let i = 12; i < buf.length;) {
    const n = u32(i + 4), p = i + 8;
    if (p + n > buf.length) throw Error('WAV 数据截断');
    if (id(i) === 'fmt ') {
      if (n < 16 || u16(p) !== 1 || u16(p+2) !== 2 || u32(p+4) !== rate ||
          u32(p+8) !== 4 * rate || u16(p+12) !== 4 || u16(p+14) !== 16)
        throw Error('要求 48000 Hz 双声道 16-bit PCM');
      fmt = true;
    }
    if (id(i) === 'data') {
      if (pcm || n % 4) throw Error('PCM 数据块错误');
      pcm = new Float64Array(n / 2);
      for (let j = 0; j < pcm.length; j++) pcm[j] = buf.readInt16LE(p + j * 2) / 32768;
    }
    i = p + n + (n % 2);
  }
  if (!fmt || !pcm) throw Error('缺少 fmt 或 data');
  return pcm;
}

export function peak(data, start = 0, end = data.length / 2) {
  let value = 0, frame = start;
  for (let i = start * 2; i < end * 2; i++) {
    if (Math.abs(data[i]) > value) {
      value = Math.abs(data[i]);
      frame = Math.floor(i / 2);
    }
  }
  return { value, frame };
}

// Transposed direct form II, a0 normalized to 1.
export function biquad(b0, b1, b2, a1, a2) {
  let z1 = 0, z2 = 0;
  return x => {
    const y = b0*x + z1;
    z1 = b1*x - a1*y + z2;
    z2 = b2*x - a2*y;
    return y;
  };
}

export function lufs(data) {
  const hop = rate / 10;
  const energies = new Float64Array(Math.floor(data.length / (2 * hop)));
  for (let ch = 0; ch < 2; ch++) {
    const shelf = biquad(1.53512485958697, -2.69169618940638, 1.19839281085285,
      -1.69065929318241, 0.73248077421585);
    const rlb = biquad(1, -2, 1, -1.99004745483398, 0.99007225036621);
    let i = ch;
    for (let h = 0; h < energies.length; h++) {
      let sum = 0;
      for (let j = 0; j < hop; j++, i += 2) {
        const y = rlb(shelf(data[i]));
        sum += y * y;
      }
      energies[h] += sum / hop;
    }
  }
  // 400 ms windows, 75% overlap. Gate the summed channel powers before averaging.
  const blocks = [];
  const loudness = power => -0.691 + 10 * Math.log10(power);
  for (let i = 3; i < energies.length; i++) {
    const p = (energies[i-3] + energies[i-2] + energies[i-1] + energies[i]) / 4;
    if (loudness(p) > -70) blocks.push(p);
  }
  if (!blocks.length) return -Infinity;
  const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
  const relative = mean(blocks) / 10;
  return loudness(mean(blocks.filter(p => p > relative)));
}
