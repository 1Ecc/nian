import {W, PI, TAU, cos, sin, abs, exp, rng, ease, out, fly, ramp, layer, fade, box, dot,
  folio, line, stroke, glow, tint, type, rise, logo, small, ink, gold, paper, night, ochre, roman, sans, song, paperShadow} from './press.mjs'
import {sky, ocean, gulls, sun} from './sea.mjs'
import {print} from './sketchbook.mjs'

function dawn(c,t) {
  const q=fly(t,5.54,6.21), v=out(t,4,4.79)
  const x=540-255*q, y=804+420*q
  layer(c,x,y,1+q*1.4,-q*.37,g=>{
    g.translate(-540,-804)
    for(let j=0;j<4;j++) {
      const radius=512+j*19+(1-v)*230
      g.beginPath(); g.arc(540,912,radius,-PI*.94,(-.94+v*.88)*PI)
      stroke(g,j===0?'#ffcc7380':'#ffcc7333',1.3)
    }
    for(let i=0;i<81;i++) {
      const a=PI*(1.065+i*.01085)
      const b=i%5?541:524
      line(g,540+cos(a)*b,912+sin(a)*b,540+cos(a)*550,912+sin(a)*550,'#fac87475',1.5)
    }
    fade(g,v,h=>logo(h,540,785+(1-v)*96,730,true))
    fade(g,out(t,4.28,4.8),h=>{
      type(h,'小念',540,590,53,gold,song,700,'center',18)
      type(h,'你的 AI 决策助手',540,1067+(1-out(t,4.28,4.84))*82,75,paper,song,800,'center',3)
    })
    gulls(g,t-4,773,1266,.66,'#ffdd9a')
    ocean(g,t,1390+(1-v)*440,1.22)
  },ease(t,6.07,5.68))
}

const sources=['GitHub','公众号','RSS','Hacker News','X','Product Hunt']
const bits=['创作工具','模型更新','项目开源','独立开发','声音合成','设计手记','创意编程','动画测试','绘本制作','音轨分离','字体设计','视频教程']
// Bent strips are projected through a virtual lens. Sampled tangents keep
// the typesetting pinned to the turning ribbons.
function vortex(c,t) {
  const a=t-6, intens=ease(t,5.55,6.38), lock=fly(t,7.65,8.83)
  const spin=1.22*(a-.22*ease(a,.6,1.93))+lock*1.8
  const particles=rng(412)
  const radius=215+175*(1-intens)-134*lock
  const X=523+41*sin(a*1.3), Y=1133+34*cos(a*1.8)-292*lock
  function at(u,v) {
    const phi=u-spin*.32+.14*sin(1.8*u-t*.68)+v*.002
    const rho=radius+exp(.143*u)*(51+v*.16)
    const z=1250/(1270+.28*rho*cos(phi)+v*.19)
    return [X+rho*cos(phi)*z,Y+(.79*rho*sin(phi)+v+70*sin(.7*u-t*.97))*z,z]
  }
  layer(c,X,Y,.81+.19*intens+.73*lock,-.21+a*.18,g=>{
    g.translate(-X,-Y)
    for(let j=0;j<86;j++) {
      const v=(j-42)*7
      g.beginPath()
      for(let u=-3;u<20;u+=.046) {
        const p=at(u,v)
        g.lineTo(p[0],p[1])
      }
      stroke(g,j%8===0?'#ffdb89a1':j%5?'#9eccd835':'#f7d78959',j%5===0?1.7:1.12)
    }
    for(let j=0;j<1380;j++) {
      const v=particles()*730-365
      const u=((particles()*27-1.36*a+27)%27)-4
      const [x,y,z]=at(u,v)
      const rad=(.45+particles()**4*2.9)*z
      dot(g,x,y,rad,j%3?'#f9fdedb8':'#ffc255cd')
    }
    // Orient the paper along the tangent, keeping the words upright.
    for(let i=0;i<75;i++) {
      const u=(i*.312+23.4-((a+3)*1.15)%23.4)%23.4-2
      const v=165*sin(i*1.34)+94*cos(i*.37)
      const [x,y,z]=at(u,v)
      if(x < -360 || x>1440 || y<90 || y>2150) continue
      const option=i%4===0
      const [nx,ny]=at(u+.012,v)
      const angle=Math.atan2(ny-y,nx-x)
      const w=option?240:96+64*sin(i)**2, h=option?70:49
      const s=z*(.54+.69*ramp(u,0,17))
      layer(g,x,y,s,cos(angle)<0?angle+PI:angle,k=>{
        k.scale(1,.55+.45*abs(cos(u+i)))
        box(k,-w/2,-h/2,w,h,tint(k,-w/2,-32,w/2,32,option?'#db9e3d':'#96a4a5',option?'#ffdc91':'#fffcf0',option?'#e6ad51':'#dfd7bf'))
        if(option) type(k,sources[i/4%sources.length],0,11,31,ink,roman,700)
        else {
          type(k,bits[i%bits.length],0,1,19,ink,sans,600)
          line(k,-w/2+14,12,w/2-14,12,'#132c4444',3)
        }
      },.52+.48*ramp(u,0,10))
    }
    glow(g,X,Y,245,'#fac25688')
    sun(g,X,Y,61+9*sin(3*a)+39*lock)
    for(let i=0;i<3;i++){
      g.beginPath(); g.arc(X,Y,88+((a+3)*90+i*45)%135,0,TAU)
      stroke(g,'#ffeac766',1.3)
    }
  },intens*ease(t,8.5,8.07))
  fade(c,intens*ease(t,8.29,8.09),g=>{
    box(g,0,0,W,946,tint(g,0,145,0,883,night,'#071a2ae0','#071a2a00'))
    folio(g,'THE DAILY SIFT',true)
    rise(g,'每天，替你筛选',95,484,85,t,5.89,paper,'left',.042)
    fade(g,out(t,6.22,6.6),h=>{
      type(h,'AI',89,646,166,gold,roman,700,'left',3)
      type(h,'新动向',304,640,135,paper,song,900,'left',4)
    })
  })
  // One story is pulled out of the spiral and matched to the next sheet.
  const pop=out(t,6.62,7.26), fold=fly(t,8.04,8.6)
  layer(c,540+245*(1-pop),1116+240*(1-pop)-136*fold,.25+.75*pop-.54*fold,
    -.086+.41*(1-pop)+.055*fold,g=>{
      g.shadowColor='#0716239c';g.shadowBlur=39;g.shadowOffsetY=21
      box(g,-388,-95,776,190,tint(g,-333,-100,312,100,'#efb84f','#ffdf92','#f5c565'))
      g.shadowColor='transparent'
      line(g,-364,-74,364,-74,'#90672da3',1.4)
      line(g,-364,74,364,74,'#90672da3',1.4)
      type(g,'工具',-285,17,44,ink,sans,600,'center',3)
      line(g,-211,-39,-211,39,'#88552296',2)
      type(g,'单张图生成动画',67,26,71,ink,song,900)
    },ease(t,6.62,6.96)*ease(t,8.34,8.16))

}

function profile(c,t) {
  const enter=out(t,8.27,8.86), end=fly(t,10.07,10.8)
  const k=enter*(1-end)
  fade(c,k,g=>{
    folio(g,'NIAN   /   PROFILE',true)
    rise(g,'再对照你的目标',540,490,95,t,8.36,paper,'center',.04)
  })
  const p=8.34
  layer(c,540+65*(1-enter)-825*end,1005+(1-enter)*284+end*429,
    .37+enter*.63-.2*end,.55*(1-enter)-.049+.024*(t-p)-.59*end,g=>{
    paperShadow(g,-425,-392,850,784,7)
    small(g,'01',-363,-292,ochre,'left',30)
    type(g,'小念眼里的你',-274,-292,34,ink,sans,500,'left',2)
    logo(g,282,-310,165)
    line(g,-365,-248,365,-248,'#14283760',1.8)
    print(g,0,-60,.66,-.135)
    fade(g,out(t,8.62,8.95),h=>{
      type(h,'想让画里的鲸游起来',0,181,71,ink,song,900)
      type(h,'插画师   /   周末有 2 小时',0,305,44,'#48505a',sans,500,'center',1)
    })
    const u=out(t,9.07,9.76)
    if(u>0) {
      g.beginPath();g.moveTo(-319,213);g.quadraticCurveTo(-319+310*u,213-13*u,-319+638*u,213-16*u+14*u*u)
      stroke(g,'#d79d3fbc',6)
    }
  },k)
}
export function discovery(c,t) {
  sky(c,t)
  if(t<6.1) dawn(c,t)
  if(t>5.53 && t<8.97) vortex(c,t)
  if(t>8.18 && t<10.82) profile(c,t)
}
