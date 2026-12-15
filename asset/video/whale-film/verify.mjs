// Decode the release, not the drawing canvas. This catches missing/dropped
// frames, audio truncation and colour tags lost at mux time.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import probe from '@ffprobe-installer/ffprobe'

const movie='release/nian-first-swim.mp4'
function inspect(path) {
  return JSON.parse(execFileSync(probe.path,[
    '-v','error','-show_streams','-show_format','-of','json',path
  ]))
}
const {format,streams}=inspect(movie)
const [v,a]=streams
assert.equal(streams.length,2)
assert.equal(Number(format.duration),30)
assert.deepEqual([v.codec_name,v.width,v.height,v.pix_fmt,v.avg_frame_rate,v.color_space],
  ['h264',1080,1920,'yuv420p','60/1','bt709'])
assert.deepEqual([a.codec_name,a.sample_rate,a.channels],['aac','48000',2])
assert.ok(Math.abs(Number(a.duration)-30)<.025,'AAC track should end with picture')
assert.equal(Number(v.nb_frames),1800)
const data=readFileSync(movie)
assert.ok(data.indexOf('moov')>0 && data.indexOf('moov')<data.indexOf('mdat'),'fast start')
for (const [ratio,height] of [['9x16',1920],['3x4',1440]]) {
  const [cover]=inspect('release/cover-'+ratio+'.jpg').streams
  assert.deepEqual([cover.width,cover.height],[1080,height])
}
const width=54, height=96, area=width*height
const frames=execFileSync(ffmpeg.path,['-v','error','-xerror','-i',movie,
  '-vf','scale=54:96:flags=area,format=gray','-f','rawvideo','-an','pipe:1'],{maxBuffer:area*1900})
assert.equal(frames.length/area,1800)
for(let at=0;at<frames.length;at+=area) {
  const p=frames.subarray(at,at+area)
  assert.ok(Math.max(...p)-Math.min(...p)>12,'Flat frame at '+at/area)
}
console.log('30.000 s · 1800 decoded frames · 1080×1920 · 60 fps · BT.709 · AAC stereo · Both covers OK')
