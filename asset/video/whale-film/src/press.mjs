// The print shop. All distances are in master pixels, all times in seconds.
export const W = 1080, H = 1920, TAU = Math.PI * 2
export const ink = '#10273b', paper = '#f7f2e5', gold = '#e9b150', ochre = '#916117',
  night = '#071a2a', red = '#b23b2a', silk = '#fffcf1'
export const song = '"Songti SC", "Noto Serif SC", serif', sans = '"PingFang SC", sans-serif',
  mono = 'Menlo, monospace', roman = 'Baskerville, "Times New Roman", serif'
export const { sin, cos, pow, exp, PI, abs } = Math
export const mix = (a,b,t) => a + (b-a)*t
export const sat = t => Math.max(0,Math.min(1,t))
export const ramp = (t,a,b) => sat((t-a)/(b-a))
export const ease = (t,a=0,b=1) => { const p=ramp(t,a,b); return p*p*(3-2*p) }
export const out = (t,a=0,b=1) => 1-pow(1-ramp(t,a,b),4)
export const accel = (t,a=0,b=1) => pow(ramp(t,a,b),3)
export const fly = (t,a,b) => { const x=2*ramp(t,a,b); return x<1 ? x**3/2 : 1-(2-x)**3/2 }
export const pulse = (t,a,b,d=.28) => ease(t,a,a+d)*ease(t,b,b-d)
export function rng(seed) {
  let n = seed
  return () => ((n = (Math.imul(n,1664525)+1013904223)>>>0) / 4294967296)
}
export function sheet(w,h,paint) {
  const el = document.createElement('canvas')
  el.width=w; el.height=h
  paint(el.getContext('2d'))
  return el
}
export function layer(c,x,y,scale,rotation,draw,alpha=1) {
  if (alpha<=0 || scale===0) return
  c.save()
  c.translate(x,y); c.rotate(rotation); c.scale(scale,scale)
  c.globalAlpha*=sat(alpha)
  draw(c)
  c.restore()
}
export function fade(c,alpha,draw) {
  if (alpha<=0) return
  c.save(); c.globalAlpha*=sat(alpha); draw(c); c.restore()
}
export function clip(c,x,y,w,h,draw,rad=0) {
  c.save(); c.beginPath(); c.roundRect(x,y,w,h,rad); c.clip(); draw(c); c.restore()
}
export function box(c,x,y,w,h,color,r=0) {
  c.fillStyle=color
  if (!r) c.fillRect(x,y,w,h)
  else { c.beginPath(); c.roundRect(x,y,w,h,r); c.fill() }
}
export function line(c,x,y,u,v,color,width=1) {
  c.beginPath(); c.moveTo(x,y); c.lineTo(u,v); stroke(c,color,width)
}
export function stroke(c,color,width=1) {
  c.strokeStyle=color; c.lineWidth=width; c.stroke()
}
export function dot(c,x,y,r,color) {
  if (r<=0) return
  c.fillStyle=color; c.beginPath(); c.arc(x,y,r,0,TAU); c.fill()
}
export function tint(c,x,y,u,v,...colors) {
  const g=c.createLinearGradient(x,y,u,v)
  colors.forEach((s,i)=>g.addColorStop(i/(colors.length-1),s))
  return g
}
export function glow(c,x,y,r,inner,outer='#f0ad4b00') {
  if (r<=0) return
  const g=c.createRadialGradient(x,y,0,x,y,r)
  g.addColorStop(0,inner); g.addColorStop(1,outer)
  box(c,x-r,y-r,r*2,r*2,g)
}
export function type(c,s,x,y,size,color=ink,font=song,weight=800,align='center',spacing=0) {
  c.fillStyle=color; c.textAlign=align; c.textBaseline='alphabetic'
  c.font=weight+' '+size+'px '+font
  c.letterSpacing=spacing+'px'
  c.fillText(s,x+(align==='center'?spacing/2:0),y)
  c.letterSpacing='0px'
}
export function small(c,s,x,y,color=ink,align='center',size=23,spacing=2.5) {
  type(c,s,x,y,size,color,mono,400,align,spacing)
}
// Stagger type by glyph. Align the whole line before revealing any of it.
export function rise(c,s,x,y,size,t,start,color=ink,align='center',step=.045,space=2) {
  const chars=[...s], w=size+space
  const left=x-(align==='center'?chars.length*w/2:0)
  for (const [i,ch] of chars.entries()) {
    const a=start+i*step, k=out(t,a,a+.42)
    layer(c,left+w*(i+.5),y+(1-k)*size*.71,1,(1-k)*.08,g=>{
      type(g,ch,0,0,size,color)
    },ease(t,a,a+.19))
  }
}
export function cross(c,x,y,color,length=11) {
  line(c,x-length,y,x+length,y,color,1.6)
  line(c,x,y-length,x,y+length,color,1.6)
}
export function star(c,x,y,r,color) {
  layer(c,x,y,r,0,g=>{
    g.beginPath(); g.moveTo(0,-1)
    for(let i=0;i<4;i++) { g.quadraticCurveTo(.07,-.055,.74,0); g.rotate(PI/2); g.scale(1/.74,.74) }
    g.fillStyle=color; g.fill()
  })
}

const logos={}
export async function initPress() {
  await Promise.all(['light','dark'].map(async theme=>{
    const img = new Image()
    img.src='/brand/nian-horizontal-lockup-'+theme+'.svg'
    await img.decode(); logos[theme]=img
  }))
}
export function logo(c,x,y,width,dark=false) {
  const h=width*129/498
  c.drawImage(logos[dark?'dark':'light'],x-width/2,y-h/2,width,h)
}
export function folio(c,right,dark=false) {
  const color=dark?'#faf1d7bd':'#163044b0'
  logo(c,158,214,180,dark)
  small(c,right,998,225,color,'right',21,3)
  line(c,74,269,1006,269,color,1.3)
}
export function paperShadow(c,x,y,w,h,r=0) {
  c.save()
  c.shadowColor='#211c1642'; c.shadowBlur=39; c.shadowOffsetY=23; c.shadowOffsetX=5
  box(c,x,y,w,h,tint(c,x,y,x+w,y+h,'#fffcf3','#faf6ec','#f1ecde'),r)
  c.shadowBlur=7; c.shadowOffsetY=3; c.shadowOffsetX=0; c.shadowColor='#38281129'
  box(c,x,y,w,h,tint(c,x,y,x+w,y+h,'#fffcf3','#fcf9f0','#f6f2e8'),r)
  c.restore()
}
// The paper grain is fixed to the print. Fine moving dust is drawn separately.
const grain = sheet(W,H,c=>{
  const r=rng(723), img=c.createImageData(W,H)
  for(let i=0;i<img.data.length;i+=4) {
    const n=r()+r()+r()-1.5
    img.data[i]=img.data[i+1]=img.data[i+2]=n>0?255:8
    img.data[i+3]=Math.abs(n)*10
  }
  c.putImageData(img,0,0)
  for (let i=0;i<18000;i++) {
    const x=r()*W,y=r()*H,d=r()*12,a=r()*TAU
    line(c,x,y,x+cos(a)*d,y+sin(a)*d,r()>.48?'#efe3c620':'#21190c12',.25+r()*.8)
  }
})
export function finish(c) {
  c.save()
  const g=c.createRadialGradient(470,760,370,525,910,1210)
  g.addColorStop(0,'#311b0300'); g.addColorStop(.64,'#28160207'); g.addColorStop(1,'#170e0025')
  box(c,0,0,W,H,g)
  c.drawImage(grain,0,0); c.restore()
}
