import {W, H, TAU, cos, sin, rng, sat, mix, sheet, layer, fade, box, dot, line, stroke, glow,
  tint, star, silk} from './press.mjs'

export function sky(c,t,light=1) {
  box(c,0,0,W,H,tint(c,0,0,100,H,'#030e1a','#0a263e','#1e5166','#0c2a40','#061324'))
  glow(c,460,850,940,'rgba(244,201,115,'+.155*light+')')
  const rnd=rng(144)
  for(let i=0;i<470;i++) {
    const x=(rnd()*1260+t*(2+rnd()*4))%1260-80, y=rnd()*1660-80
    const r=.6+rnd()**4*1.9, b=.52+.4*sin(i*145+t*2.8)
    fade(c,b,g=>{
      if(i%53===0) {
        glow(g,x,y,48,'#fbd47856')
        star(g,x,y,6+7*b,'#ffebaf')
      } else dot(g,x,y,r,i%3?'#e8cb8e':'#e4ede5')
    })
  }
}
const moonPrint=sheet(1400,1400,c=>{
  c.beginPath(); c.arc(700,700,699,0,TAU); c.clip()
  box(c,0,0,1400,1400,tint(c,310,0,540,1400,'#ffe3a0','#ffd476','#f3ad40','#e68726'))
  const r=rng(211)
  for(let i=0;i<9000;i++) {
    const x=r()*1400,y=r()*1400
    const k=sin(x*.012+sin(y*.021))+sin(y*.045+cos(x*.012))+cos(x*.004-y*.013)
    const w=r()**3*90+1
    line(c,x,y,x+w,y+r()*.4,k>.6?'#ffefbc24':'#95411613',.35+r()*2.7)
  }
  for(let i=0;i<41000;i++){
    const x=r()*1400,y=r()*1400
    dot(c,x,y,.38+r()**3*2.6,r()>.54?'#fffbdd69':'#9946032c')
  }
  c.beginPath(); c.arc(700,700,697,0,TAU); stroke(c,'#fff2bba8',3)
})
export function sun(c,x,y,r) {
  if(r<1) return
  glow(c,x,y,r*1.95,'#ffbc4e89')
  glow(c,x,y,r*1.15,'#ffda7382')
  c.drawImage(moonPrint,x-r,y-r,2*r,2*r)
}
export function gulls(c,t,x,y,s=1,color=silk) {
  for(const [i,[bx,by,w]] of [[-78,24,.55],[0,0,1],[71,-58,.68],[115,-23,.38],[-119,83,.32]].entries()) {
    layer(c,x+(bx+t*(27+i*3))*s,y+(by+12*sin(2*t+i))*s,w*s,-.1+sin(i)*.19,g=>{
      const a=14*sin(3.9*t+i*2)
      g.fillStyle=color; g.beginPath()
      g.moveTo(-40,-14+a); g.quadraticCurveTo(-14,-13+a*.46,0,0)
      g.quadraticCurveTo(11,-14+a*.58,32,-18+a)
      g.quadraticCurveTo(11,-8+a*.48,1,6)
      g.quadraticCurveTo(-17,-7+a*.4,-40,-14+a); g.fill()
    })
  }
}

// Geometric swell in layers. Each band occludes the previous one, including its flecks of foam.
function waterline(x,t,j,dist) {
  const a=x*.0064+t*.64+j*1.35
  const b=x*.012-t*.8+j*2.6
  const choppy=sin(x*.049+t*1.6+j)*1.6+sin(x*.115+t*2+j)*.68
  return (.46*sin(a+.8*sin(dist*4+j))+.18*sin(b)+.31*cos(.003*x-t+j)+.06*choppy)
}
export function ocean(c,t,horizon,energy=1,reflect=1,pale=false) {
  const r=rng(1099)
  for(let j=0;j<7;j++) {
    const depth=j/6
    const y=horizon+depth*depth*485, amplitude=(28+depth**1.3*142)*energy
    const base=x=>y+waterline(x,t*.65,j,0)*amplitude
    const shade=pale?['#e2dfcf','#d9d9ca','#c8cfc5','#b4c2ba','#a7b9b1','#849e9d','#73929a']
      :['#265268','#1f4c62','#173c54','#133449','#0d283f','#0b2338','#071b2e']
    c.beginPath()
    for(let x=-10;x<=1100;x+=5) c.lineTo(x,base(x))
    c.lineTo(1100,2240); c.lineTo(-10,2240);c.closePath()
    c.fillStyle=tint(c,0,y-amplitude,0,y+180,shade[j],pale?'#e1decc':'#061727'); c.fill()
    stroke(c,pale?'#486878':j===0?'#f2d492':'#85b1b7',j===0?2.4:1.8)
    for(let i=0;i<22;i++) {
      const dist=i/22
      c.beginPath()
      for(let x=-10;x<=1100;x+=8) {
        const yy=y+3+i*(4+3*depth+i*.22)+amplitude*mix(waterline(x,t*.65,j,dist*.12),waterline(x,t*.5,j+1,dist*.35),dist*.53)
        c.lineTo(x,yy)
      }
      stroke(c,pale?'#35577054':i%4===1?'#6e9fa856':'#a3d6d633',i===0?1.7:1.22)
    }
    for(let i=0;i<470;i++){
      const x=(r()*1180+t*(5+r()*18))%1180-50
      const d=r()**2, yy=base(x)+d*(120+160*depth)+2*sin(t*2+i)
      const beam=reflect*sat(1-Math.abs(x-473+sin(yy*.052+t)*62)/(170+85*depth))
      if(beam>.12 && r()<beam*.55+.31) {
        const w=(5+r()**2*66)*(.6+.36*sin(t*4+i)+beam)
        line(c,x-w*.5,yy,x+w*.5,yy-1,r()<.5?'#f6bb60bb':'#ffeaacaa',r()*3+.6)
      } else {
        dot(c,x,yy,.45+r()*1.3,pale?'#fffaec99':'#f5e7c285')
      }
    }
  }
}
export function spray(c,t,originX,originY,side=1,size=1,density=1) {
  // Ballistic splashes, behind and in front of the breaching body.
  const r=rng(side===1?772:399)
  for(let i=0;i<1550*density;i++){
    const dt=t-r()*.96, age=dt/(.6+r()*1.28)
    const amp=r()**2, u=r(), h=r(), salt=r(), radius=r()**3*4
    if(age<0 || age>1) continue
    const dx=size*side*((u-.34)*160+dt*(70+430*u))
    const x=originX+dx+36*sin(amp*9+dt)
    const vy=age*age-age
    const y=originY+size*(vy*(250+2190*amp)+h*72)
    const rr=size*(radius+.45)*(1-age*age)
    if (i%4===0) line(c,x,y,x-6*side,y+(1-age*2)*18,'#fff4d499',rr*.55)
    dot(c,x,y,rr,salt>.66?'#f8c76f':'#fff6dfd9')
  }
}
export function arcWake(c,t,x,y,side=1,alpha=1) {
  layer(c,x,y,1,0,g=>{
    g.scale(side,1)
    const r=rng(217)
    for(let j=0;j<65;j++){
      const offset=r(),u=r(),l=Math.min(1,t*1.5-offset*.35)
      if(l<0) continue
      g.beginPath()
      for(let k=0;k<=l;k+=.02) {
        const xx=k*(210+u*315)+offset*110+9*sin(k*17+u)
        const yy=-k*(1470-310*offset+110*u)+k*k*(1330+120*u)+5*cos(k*23+u*2)
        g.lineTo(xx,yy)
      }
      stroke(g,j%3?'#f7efcd60':'#f5ce8795',.6+r()*1.8)
    }
  },alpha)
}
