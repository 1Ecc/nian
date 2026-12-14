import { chromium } from 'playwright-core'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import { spawn } from 'node:child_process'
import { writeFile, mkdir, rename } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { once } from 'node:events'
import { serve } from './preview.mjs'

const fps=60, duration=30
const [mode='film',...values]=process.argv.slice(2)
const count=Number(process.env.WORKERS||Math.min(6,Math.max(1,Math.floor(availableParallelism()/2))))
const dir='.cache'
await mkdir(dir,{recursive:true})
await mkdir('release',{recursive:true})
const preview=await serve()
const browser=await chromium.launch({channel:'chrome',args:['--disable-gpu','--disable-background-timer-throttling']})
try {
  const pages=await Promise.all(Array.from({length:Math.min(count,mode==='still'?values.length:count)},async()=>{
    const page=await browser.newPage()
    page.on('pageerror',err=>console.error(err))
    await page.goto(preview.url+'/stage.html')
    await page.waitForFunction(()=>!!window.draw,null,{timeout:10000})
    return page
  }))
  async function paint(page,t,quality) {
    const data=await page.evaluate(([t,q])=>window.draw(t,q),[t,quality])
    return Buffer.from(data,'base64')
  }
  if(mode==='still') {
    let cursor=0
    await Promise.all(pages.map(async page=>{
      while(cursor<values.length) {
        const time=values[cursor++]
        await writeFile(dir+'/'+time+'.png',await paint(page,Number(time)))
      }
    }))
  } else {
    for(const ratio of ['9x16','3x4']) {
      await writeFile('release/cover-'+ratio+'.jpg',await paint(pages[0],ratio,.984))
    }
    if(mode==='film') await encode()
  }
  async function encode() {
    // Keep a bounded number of full-resolution frames in memory and mux in PTS order.
    const file='nian-first-swim.mp4'
    const proc=spawn(ffmpeg.path,['-loglevel','error','-y','-f','image2pipe','-vcodec','mjpeg',
      '-framerate',String(fps),'-i','pipe:0','-i',dir+'/score.wav',
      '-vf','scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
      '-c:v','libx264','-preset','medium','-threads','8','-crf','17','-maxrate','11500k','-bufsize','16M',
      '-profile:v','high','-level:v','4.2','-g','120','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
      '-c:a','aac','-b:a','256k','-ar','48000','-t',String(duration),'-movflags','+faststart',dir+'/'+file],
      {stdio:['pipe','ignore','inherit']})
    const done=once(proc,'close')
    const queue=[]
    const start=Date.now()
    for(let n=0;n<duration*fps+pages.length;n++) {
      if(n<duration*fps) queue.push(paint(pages[n%pages.length],n/fps,.992))
      if(n>=pages.length-1 && queue.length) {
        const data=await queue.shift()
        if(!proc.stdin.write(data)) await once(proc.stdin,'drain')
      }
      if(n%120===0) console.log(n+'/'+(duration*fps),Math.round((Date.now()-start)/1000)+'s')
    }
    proc.stdin.end()
    const [code]=await done
    if(code!==0) throw Error('Encoding failed ('+code+')')
    await rename(dir+'/'+file,'release/'+file)
  }
} finally {
  await browser.close()
  preview.close()
}
