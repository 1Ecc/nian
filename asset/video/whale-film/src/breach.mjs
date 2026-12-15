import {W, H, TAU, cos, sin, rng, mix, ease, out, fly, pulse, layer, fade, box, dot, clip,
  line, stroke, tint, star, type, rise, logo, small, ink, paper, night, ochre, sans, song} from './press.mjs'
import {sky, sun, ocean, spray, gulls, arcWake} from './sea.mjs'
import {whale} from './whale.mjs'
import {print} from './sketchbook.mjs'

function filmStrip(c,t) {
  const rush=fly(t,21.48,22.1)
  const v=out(t,20.52,21.02)
  const y=(1-v)*940-rush*2420
  layer(c,540,960+y,1+.6*rush,-.055+1.21*rush,g=>{
    box(g,-1740,-430,3480,860,'#081622')
    for(let j=-1;j<=1;j++) {
      const x=1020*j
      clip(g,x-493,-315,986,630,h=>{
        box(h,x-493,-315,986,635,paper)
        const k=out(t,20.53,21.38)
        print(h,x+13,24,.811,-.19,(j+3)%3*.89)
        line(h,x-441,-245,x+441,-245,'#22303a4a')
        small(h,'IMAGE    /    01',x-442,-182,ink,'left',21)
        type(h,'图生视频',x+441,-179,31,ink,sans,500,'right',2)
        line(h,x-441,258,x+441,258,'#22303a4a',2)
        line(h,x-441,258,x-441+882*k,258,ochre,5)
        dot(h,x-441+882*k,258,12,ochre)
      })
    }
    for(let i=-23;i<24;i++) for(let j of [-1,1]) {
      box(g,i*74-15,374*j-20,32,40,'#f1e3c7',5)
    }
  })
  fade(c,ease(t,21.71,21.54),g=>{
    type(g,'周六，我试了图生视频。',566,397,79,ink,song,900,'center',1.8)
  })
}
export function saturday(c,t) {
  const a=fly(t,20.36,20.69)
  layer(c,1080*(1-a),0,1,0,g=>{
    box(g,0,0,W,H,tint(g,0,0,W,H,'#fffdf1','#f3e8cc','#e8c580'))
    filmStrip(g,t)
  })
}

function cloud(c,x,y,s,alpha) {
  layer(c,x,y,s,0,g=>{
    const r=rng(135)
    for(let i=0;i<290;i++) {
      const u=r()**2, dy=(r()+r()-1)*70
      const dx=u*860+Math.abs(dy)*6
      line(g,dx,dy,dx+r()*580,dy+.8,r()>.77?'#ffda866b':'#e0eeef21',.3+r()*2)
    }
  },alpha)
}
function lunarDust(c,t,x,y,a) {
  const r=rng(5543)
  fade(c,a,g=>{
    for(let j=0;j<2;j++) {
      const radius=498+32*j+6*sin(t)
      g.beginPath();g.arc(x,y,radius,-2.89+t*.03,-.56+.07*t)
      stroke(g,'#f2c57463',1.26)
    }
    for(let i=0;i<1160;i++) {
      const theta=r()*TAU-t*.052, d=450+r()**1.7*377, u=r(),v=r()
      const px=x+d*cos(theta), py=y+d*sin(theta)
      if (u>.994) star(g,px,py,7+5*sin(3*t+i),paper)
      else dot(g,px,py,2.7*u**5+.5,v>.54?'#f1bd62af':'#fbedc6bf')
    }
  })
}
function jump(c,t) {
  const rel=t-23.88
  const phase=rel*2.78-.62
  // The centre of mass travels on a parabola while the flukes keep beating.
  const x=568+rel*87+rel**3*22
  const y=812+rel*rel*197
  const theta=-.32+rel*.595
  const size=.904-.053*rel*rel
  const rnd=rng(527)
  fade(c,pulse(t,21.7,25.95,.58),g=>{
    for(let i=0;i<470;i++) {
      const d=.12+rnd()*1.42,h=rnd(),dt=rel-d
      const px=568+dt*87+dt**3*22+(h-.6)*260+53*sin(i+rel)
      const py=886+dt**2*197+246*d*d+rnd()*156
      const rad=.8+rnd()**3*4, k=cos(i+t*4)
      if(i%7===0) line(g,px,py,px-4,py+13+11*d,'#e5d9b78a',1.3)
      dot(g,px,py,rad*(.75+.23*k),i%3===0?'#f5a938b8':'#fffcea9a')
    }
  })
  layer(c,x,y,size,theta,g=>whale(g,phase,'moon'))
}
function afterword(c,t,alpha) {
  fade(c,alpha,g=>{
    const settle=out(t,26.46,27.28)
    type(g,'小念   /   你的 AI 决策助手',540,534+(1-settle)*26,46,'#f2d393',sans,500,'center',1)
    logo(g,540,789,732,true)
    rise(g,'它替你盯世界，',570,1096,83,t,26.61,paper,'center',.036)
    rise(g,'你只管拍板。',570,1215,83,t,26.83,paper,'center',.036)
    fade(g,out(t,27.21,27.84),h=>{
      type(h,'nian.eccxai.com',540,1434,42,'#ffe1a3',sans,500,'center',3)
      line(h,356,1461,724,1461,'#ffcd7482',1.7)
    })
  })
}
export function breach(c,t) {
  const settle=fly(t,25.93,26.99), birth=out(t,21.49,22.92)
  const moonX=mix(511+19*sin(t*.51),274,settle)
  const moonY=mix(805+(1-birth)*522+(t-22)*8,852,settle)
  const radius=mix(396+12*(t-22),19.6,settle)
  sky(c,t)
  sun(c,moonX,moonY,radius)
  lunarDust(c,t,moonX,moonY,(1-settle)*birth)
  cloud(c,704-(t-22)*49,642,1,.74*(1-settle))
  cloud(c,361+(t-22)*38,999,-1,.84*(1-settle))
  cloud(c,477-(t-22)*24,1188,1,.46*(1-settle))
  fade(c,1-settle,g=>gulls(g,t-22,137,572,.84,'#fff6da'))
  fade(c,1-settle,g=>gulls(g,t-22,628,1164,.47,'#ffefc4'))
  if(t<26.6){
    spray(c,t-21.83,265,1430,-1,1.28)
    spray(c,t-21.9,270,1410,1,1.17)
    arcWake(c,t-21.71,224,1435,1,pulse(t,21.71,23.34,.54))
    jump(c,t)
    fade(c,ease(t,26.6,26.09),g=>spray(g,t-25.05,936,1396,-1,1.35))
    arcWake(c,t-25.06,915,1403,-1,pulse(t,25.02,26.51,.52))
  }
  ocean(c,t,1359+208*settle,.89+.29*sin(t*2.4),1-.83*settle)
  if(t<26.76){
    spray(c,t-21.94,240,1464,1,1.08,.74)
    spray(c,t-22.03,260,1482,-1,.93,.78)
    fade(c,ease(t,26.74,26.22),g=>spray(g,t-25.16,924,1458,-1,1.23,.83))
  }
  fade(c,ease(t,25.84,25.31),g=>{
    rise(g,'游起来了。',574,331,87,t,23.08,paper,'center',.095,7)
  })
  fade(c,settle,g=>{
    box(g,0,0,W,1533,tint(g,0,0,0,1533,'#04132211','#06182a9c','#06192c00'))
  })
  afterword(c,t,ease(t,26.67,27.04))
}

export function poster(c,short) {
  // Keep the moon, lockup, and headline in the central portrait crop.
  c.canvas.height=short?1440:H
  const delta=short?-196:0
  sky(c,19.3)
  layer(c,0,delta,1,0,g=>{
    logo(g,540,345,348,true)
    type(g,'小念  ·  AI 决策助手',540,468,36,'#ffdf9c',sans,500,'center',3)
    sun(g,538,1004,389)
    lunarDust(g,13,538,1004,.89)
    cloud(g,652,817,1,.77)
    gulls(g,.54,218,815,.78)
    spray(g,1.06,150,1339,1,1.12,.75)
    layer(g,557,979,.949,-.539,h=>whale(h,0,'moon'))
    ocean(g,23.3,1341,.89)
    box(g,0,1293,W,470,tint(g,0,1293,0,1670,'#07192700','#071726d9',night))
    type(g,'让鲸游起来',540,1494,134,paper,song,900,'center',3)
  })
}
