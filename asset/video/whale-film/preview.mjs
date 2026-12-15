import { createServer } from 'node:http'
import { createReadStream, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { extname } from 'node:path'

const types = { '.mjs':'text/javascript', '.svg':'image/svg+xml', '.html':'text/html; charset=utf-8',
  '.mp4':'video/mp4', '.jpg':'image/jpeg', '.wav':'audio/wav', '.png':'image/png' }

export async function serve(port=0) {
  const server=createServer((req,res)=>{
    const name=new URL(req.url,'http://localhost').pathname
    const route=name==='/'?'/watch.html':name
    if(!/^\/(watch\.html|stage\.html|brand\/nian-horizontal-lockup-(light|dark)\.svg|src\/[\w-]+\.mjs|release\/[\w.-]+\.(mp4|jpg)|\.cache\/score\.wav)$/.test(route)){
      res.writeHead(404).end(); return
    }
    const file=fileURLToPath(new URL(route.startsWith('/brand/')?'../../../web'+route:'.'+route,import.meta.url))
    const stat=statSync(file,{throwIfNoEntry:false})
    if(!stat){ res.writeHead(404).end(); return }
    const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
    const start=range?Number(range[1]):0, end=range?.[2]?Math.min(Number(range[2]),stat.size-1):stat.size-1
    if(start>end) { res.writeHead(416).end(); return }
    if(range) res.setHeader('Content-Range',`bytes ${start}-${end}/${stat.size}`)
    res.writeHead(range?206:200,{'Content-Type':types[extname(file)],'Cache-Control':'no-store',
      'Accept-Ranges':'bytes','Content-Length':end-start+1})
    const stream=createReadStream(file,{start,end})
    res.on('close',()=>stream.destroy())
    stream.pipe(res)
  })
  await new Promise((ok,no)=>server.once('error',no).listen(port,'127.0.0.1',ok))
  return {url:'http://127.0.0.1:'+server.address().port, close:()=>server.close()}
}
if(import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {url}=await serve(Number(process.env.PORT??4327))
  console.log(url)
}
