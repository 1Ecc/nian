import {W, H, TAU, sin, cos, mix, rng, ease, out, ramp, accel, sheet, layer, box, line, stroke,
  dot, type, small, rise, tint, glow, cross, folio, song, roman, ink, gold, ochre, red, night} from './press.mjs'
import {whale} from './whale.mjs'
const plates=new Map()
export function print(c,x,y,s,angle,phase=0) {
  if(!plates.has(phase)) {
    const resolution=phase===0 ? 2.4:1.15
    const raster=sheet(1200*resolution,660*resolution,g=>{
      g.scale(resolution,resolution);g.translate(600,300);whale(g,phase)
    })
    plates.set(phase,raster)
  }
  layer(c,x,y,s,angle,g=>g.drawImage(plates.get(phase),-600,-300,1200,660))
}

export function pencil(c,x,y,w,h,t,color=red) {
  const random=rng(111)
  for(let j=0;j<11;j++){
    const a=random()*3, b=random()*6, d=random()*6
    c.beginPath()
    for(let i=0;i<=t*120;i++) {
      const u=i/120, phi=TAU*(u*1.09+.68)
      const dx=(w*.5+a+u*8)*cos(phi)
      c.lineTo(x+dx+sin(phi*4+b),y+(h*.5+d+u*5)*sin(phi)-dx*.19+sin(phi*3+b)*1.4)
    }
    stroke(c,color+'9c',.65+random()*1.8)
  }
}

function details(c,num) {
  const r=rng(484)
  for(let i=0;i<130;i++) {
    const x=r()*1080, y=r()*680+645
    dot(c,x,y,.6+r()**3*3,i%4?'#15374a59':'#bb772460')
  }
  for (const x of [64,1016]) for(const y of [348,1548]) cross(c,x,y,'#10283c89')
  for(let i=0;i<101;i++) {
    const x=72+i*9.36, h=i%10===0?30:i%5===0?18:10
    line(c,x,1624-h,x,1624,i<num?ochre:'#11283e4a',i%10?1.3:2)
  }
  type(c,'Megaptera novaeangliae',73,1703,36,ink,roman,'italic','left',.5)
  small(c,'Nº  '+String(num).padStart(3,'0')+'   /   100',1008,1700,ink,'right',23)
}
function drawing(c,t,num,pose) {
  const k=out(t,0,.48)
  const stop=out(t,1.84,2.13)
  box(c,0,0,W,H,tint(c,0,0,825,1550,'#fffef5','#f5f0e2','#f7f1e4'))
  folio(c,'WHALE   /   STUDIES')
  details(c,num)
  type(c,'我画了',102,438,96,ink,song,900,'left',4)
  const n=String(num)
  const x=[0,392,257,87][n.length]
  type(c,n,x,800,476,tint(c,0,420,120,870,'#c7861b','#e3ad47','#eaba64'),roman,400,'left',-30)
  type(c,'条鲸',939,735,87,ink,song,900,'right',4)
  const theta=-.245+.04*sin(pose*11)
  print(c,520+(1-k)*-620,984+(1-k)*330+23*sin(pose*7),1.025+.03*cos(pose*2)+(1-k)*2.5,theta,pose)
  if(t>1.84) {
    rise(c,'没一条会游。',553,1431,126,t,1.9,ink,'center',.068,1)
    pencil(c,743,1382,148,156,ease(t,2.64,3.09))
    dot(c,72+936*stop,1608,7*stop,red)
  }
}
// The lifted edge of a sheet has a travelling specular highlight and casts a
// second, wider shadow onto the sheet underneath. Turn speed follows the foley.
export function turn(c,u) {
  if(u<=0||u>=1) return
  const a=1-Math.abs(u*2-1)
  const y=2150-2510*u, curl=40+200*a
  layer(c,540,y,1,-.16+.38*u,g=>{
    const grad=tint(g,0,-curl*.63,0,curl,'#1c110500','#44280f42','#452c126b','#190e0600')
    box(g,-780,-curl*.63,1560,curl*1.63,grad)
    g.beginPath()
    g.moveTo(-760,0);g.bezierCurveTo(-300,15,210,84*a,760,28)
    g.lineTo(760,-curl*.75);g.bezierCurveTo(360,-curl*.32,-300,-curl,-760,-curl)
    g.closePath()
    g.fillStyle=tint(g,0,-curl,0,40*a,'#ab9f84','#ded5bf','#fffdf1','#f7eddb','#cbbd9f')
    g.fill();stroke(g,'#907f6440',1.8)
  })
}
export function prologue(c,t) {
  const index=Math.floor(12*ramp(t,.29,1.87)**1.42)
  const num=t>=1.87?100:[1,2,3,5,8,13,21,32,47,63,78,92][index]
  const pose=index===0||index>=12?0:((index*3)%7)*.89
  const push=accel(t,3.26,4), drift=ease(t,2.08,3.7)*.043
  const x=805,y=959
  layer(c,mix(x,540,push),mix(y,960,push),1+push*7+drift,-.15*push,g=>{
    g.translate(-x,-y)
    drawing(g,t,num,pose)
  })
  const page=8*ramp(t,.36,1.98)**1.58
  if(t<1.98) turn(c,page%1)
  if(t>3.38) {
    const u=ease(t,3.5,4.03), rr=1+accel(t,3.5,4.03)*1310
    const cx=mix(805,540,push),cy=mix(959,960,push)
    glow(c,cx,cy,rr*1.45,'#fff1c3cc')
    dot(c,cx,cy,rr,gold)
    dot(c,cx,cy,rr*ease(t,3.73,4.0),night)
  }
}
