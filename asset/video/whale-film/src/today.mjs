import {W, H, PI, TAU, sin, rng, mix, ease, out, fly, ramp, layer, fade, box, dot, clip,
  folio, line, stroke, glow, tint, type, rise, small, ink, gold, paper, ochre, red, roman, sans, song, paperShadow} from './press.mjs'
import {print} from './sketchbook.mjs'
import {sun} from './sea.mjs'

const rule='#22212638', gray='#636464', black='#181c21', accent='#ad751c'
function desk(c,t) {
  box(c,0,0,W,H,tint(c,139,0,1000,H,'#fcf9f0','#e5dfcf','#d5cdb9'))
  const x=230*(t-13)
  layer(c,x,-340,1,.54,g=>{
    for(let i=-4;i<6;i++) box(g,i*500,0,225,4200,tint(g,i*500,0,i*500+225,0,'#38261100','#3826110c','#38261100'))
  })
}
function tabs(c,how) {
  type(c,'No. 01',59,92,57,ochre,roman,'italic','left',-1)
  small(c,'/ 03',224,90,gray,'left',28,0)
  for(const [j,[s,x]] of [['概览',461],['怎么做',610],['为什么',773]].entries()){
    type(c,s,x,87,35,j===Math.round(how)?black:gray,sans,j===Math.round(how)?600:400)
  }
  line(c,54,131,844,131,rule,2)
  line(c,417+130*how,131,505+167*how,131,accent,6)
}
function caption(c,en,cn,x,y) {
  small(c,en,x,y,gray,'left',21,1)
  type(c,cn,x+en.length*14+14,y,29,gray,sans,500,'left')
}
function buttons(c,t) {
  const press=ease(t,19.53,19.7)*ease(t,19.89,19.74)
  const show=out(t,18.3,18.75)
  line(c,56,887,844,887,rule,2)
  fade(c,1-show,g=>type(g,'先聊两句',63,993,33,accent,sans,500,'left'))
  const set=[['试一下',334],['再等等',541],['不做',748]]
  set.forEach(([str,x],i)=>{
    const glowX=(t-18.7)*620-160
    const px=mix(x,181+266*i,show)
    layer(c,px,976,1+show*.25-(i===0?press*.09:0),0,g=>{
      const color=i===0?'#b98226':'#fcfbf7'
      box(g,-92,-49,184,98,color,14)
      if(i===0){
        clip(g,-92,-49,184,98,h=>box(h,-92,-49,184,98,tint(h,glowX-85,0,glowX+85,36,'#ffec9900','#ffe09c77','#ffec9900')),14)
      } else {
        g.beginPath(); g.roundRect(-92,-49,184,98,14);stroke(g,'#39332842',2)
      }
      type(g,str,0,14,38,i===0?'#fffefb':black,sans,600)
    })
  })
  const p=fly(t,19.06,19.63)
  const px=mix(701,181,p), py=mix(1110,978,p)-135*sin(PI*p)
  fade(c,ease(t,18.99,19.36)*ease(t,19.93,19.68),g=>{
    dot(g,px,py,24,'#fff7db9c')
    g.beginPath();g.arc(px,py,34+85*ease(t,19.63,19.93),0,TAU);stroke(g,'#fff8db',4)
  })
}

function front(c,t) {
  const reveal=out(t,12.45,12.98), left=65
  type(c,'让你的鲸，',left,305,100,black,song,900,'left')
  type(c,'先游',left,466,123,black,song,900,'left')
  type(c,'5',343,457,187,accent,roman,'italic','left')
  type(c,'秒',456,466,123,black,song,900,'left')
  const pan=fly(t,11.94,12.64)
  const x=mix(454,738,pan)+65*sin(PI*pan), y=mix(736,326,pan)+87*sin(PI*pan)
  sun(c,x,y,mix(172,106,pan))
  print(c,x,y,mix(.731,.28,pan),mix(-.16,-.83,pan))
  fade(c,reveal,g=>{
    line(g,65,554,65,661,accent,5)
    type(g,'因为',94,626,34,accent,sans,600,'left')
    type(g,'一张画就能试做动画。',202,632,54,black,song,700,'left')
    const progress=out(t,13.05,13.65)
    line(g,209,650,209+476*progress,650,'#e6b8539c',8)
    for(const [i,[en,cn,value,x]] of [
      ['COST','要投入','2 小时',62],['PASS','怎么算成','尾鳍会摆动',285],['ADVICE','它的建议','试一下',622]
    ].entries()) {
      const k=out(t,12.64+i*.145,13.13+i*.145)
      layer(g,x,(1-k)*35,1,0,h=>{
        caption(h,en,cn,0,743)
        if(i===2) dot(h,10,804,9,accent)
        type(h,value,i===2?31:0,823,49,i===2?ochre:black,song,800,'left')
        if(i) line(h,-30,714,-30,836,rule,1.6)
      },k)
    }
  })
}
function steps(c,t) {
  caption(c,'PLAN','你可以这样做',62,227)
  type(c,'先让尾鳍动起来',59,353,84,black,song,900,'left')
  const actions=['选一张鲸的侧面画','导入图生视频工具','输入「轻轻摆动尾鳍」']
  for(const [i,action] of actions.entries()){
    const time=[15.53,16.03,16.53][i], progress=out(t,time,time+.58)
    const y=492+i*146
    layer(c,60+(1-progress)*96,y,1,0,g=>{
      type(g,'0'+(i+1),0,0,62,accent,roman,'italic','left')
      type(g,action,113,-4,55,black,sans,500,'left')
      if(i!==2) line(g,0,52,778,52,rule,1.4)
    },progress)
  }
  const u=out(t,16.92,17.86)
  line(c,350,788,350+395*u,788,'#e9ba5795',8)
}

function seal(c,t,x,y) {
  const u=ramp(t,19.81,20)
  if(u<=0)return
  const k=t<20?1+2.35*(1-u**2):1-.09*sin((t-20)*42)*Math.exp(-11*(t-20))
  layer(c,x,y,k,-.19+.19*(1-u),g=>{
    g.lineJoin='round'
    for (const [r,w] of [[123,12],[105,3]]) {
      g.beginPath();g.roundRect(-r,-r,2*r,2*r,19)
      stroke(g,red,w)
    }
    type(g,'试',0,65,172,red,song,900)
    const r=rng(444)
    for(let i=0;i<820;i++) {
      const x=r()*268-134,y=r()*268-134
      dot(g,x,y,r()**3*3.3,'#f9f5e4a8')
    }
  },ease(t,19.81,19.97))
}
function verdict(c,t) {
  // Isolate the decision rail, keeping all three choices visible until impact.
  rise(c,'试不试，',54,388,107,t,18.27,black,'left',.05)
  rise(c,'你拍板。',54,567,144,t,18.52,black,'left',.055)
  fade(c,out(t,18.74,19.06),g=>{
    type(g,'让你的鲸，先游 5 秒',63,776,52,gray,song,700,'left')
    print(g,714,757,.235,-.22)
  })
  seal(c,t,690,349)
}

function mainCard(c,t) {
  const how=fly(t,15.15,15.72)
  const decide=fly(t,18.04,18.64)
  const thud=t<20?0:Math.exp(-12*(t-20))*sin(54*(t-20))
  layer(c,0,thud*16,1,.005*thud,g=>{
    paperShadow(g,0,0,900,1072,14)
    tabs(g,how)
    clip(g,0,147,900,t<12.68?900:726,h=>{
      layer(h,-855*how,0,1,0,l=>front(l,t),1-how)
      layer(h,814*(1-how),-808*decide,1,0,l=>steps(l,t),how*(1-decide))
      layer(h,0,545*(1-decide),1,0,l=>verdict(l,t),decide)
    })
    if(t<20) fade(g,out(t,12.28,12.86),h=>buttons(h,t))
    else {
      line(g,56,887,844,887,rule,2)
      type(g,'已拍板 · 试一下',61,1000,48,red,song,800,'left')
      type(g,'已放进跟进',841,995,38,gray,sans,400,'right')
    }
    const tap=fly(t,14.68,15.28)
    fade(g,ease(t,14.56,14.85)*ease(t,15.58,15.29),h=>{
      const tx=736-127*tap, ty=325-241*tap-53*sin(PI*tap)
      glow(h,tx,ty,84,'#ffc442b3')
      dot(h,tx,ty,14,gold)
      h.beginPath();h.arc(tx,ty,20+70*ease(t,15.23,15.55),0,TAU);stroke(h,'#e5ab43bb',4)
    })
  })
}

// Fan out three sheets, then turn the same foreground sheet into the live deck.
function deal(c,t) {
  const open=fly(t,11.95,12.78)
  for(let i=2;i>=0;i--) {
    const start=11.49-.5*i
    const a=out(t,start-.24,start+.42)
    if(a===0) continue
    const mid=out(t,start+.21,start+.87)
    const sign=i===2?-1:1
    let x=540+sign*mid*184
    let y=1064+58*mid
    let angle=sign*(.047+.245*mid)
    let scale=.74-.061*mid
    if(i===0){
      const focus=ease(t,18.04,18.62)
      x=523+17*(1-open)
      y=mix(1084,917,open)+sin(3*t)*3-36*focus
      angle=mix(-.031,0,open)
      scale=mix(.775,1.008,open)+.038*ease(t,12.58,15.05)+.04*focus
    }else{
      x=mix(x,i===2?-423:1486,open)
      y=mix(y,948,open)
      angle*=1-open; scale=mix(scale,.952,open)
    }
    layer(c,x+sign*813*(1-a),y+928*(1-a),scale,angle+sign*(1-a)*.91,g=>{
      g.translate(-450,-536)
      if(!i) mainCard(g,t)
      else {
        paperShadow(g,0,0,900,1072,14)
        type(g,'No. 0'+(i+1),56,139,101,accent,roman,'italic','left')
        line(g,57,214,843,214,rule,2)
        type(g,i===2?'做一本鲸的图鉴':'印一套明信片',55,355,89,ink,song,800,'left')
        if(i===2) {
          for(let j=0;j<3;j++)print(g,455,501+j*179,.412,-.06,j*1.78)
        }else{
          box(g,59,445,782,485,'#e5dbc1')
          sun(g,461,678,189);print(g,458,669,.695,-.29)
        }
      }
    })
  }
}

export function today(c,t) {
  const a=fly(t,10.1,10.62)
  // Lean into the tab as the gold point crosses to "怎么做", then settle
  // above the checklist. Keep the pivot within the paper throughout the move.
  const macro=fly(t,14.49,15.22)*(1-fly(t,15.3,16.19))
  const follow=ease(t,15.6,16.7)*ease(t,18.48,17.94)
  const scale=1+.87*macro+.079*follow
  layer(c,540-161*macro+21*follow,960+1920*(1-a)+659*macro,scale,
    -.082*macro+.015*follow,g=>{
    g.translate(-540,-960)
    desk(g,t)
    folio(g,'TODAY   /   今日')
    const open=fly(t,11.95,12.58)
    layer(g,0,80-106*open,1,0,h=>{
      type(h,'挑出值得你试的事',540,292,54,ink,song,800,'center',4)
      type(h,'每天最多',112,475,88,ink,song,900,'left')
      type(h,'3',482,476,180,ochre,roman,'italic','left')
      type(h,'张主卡',602,475,88,ink,song,900,'left')
    },ease(t,12.2,11.96))
    fade(g,ease(t,12.37,12.68),h=>{
      for(let i=0;i<3;i++)small(h,'0'+(i+1),427+i*96,342,i===0?ink:gray,'center',29,1)
      line(h,401,361,454,361,ink,4)
    })
    deal(g,t)
    fade(g,open*ease(t,18.56,18.2),h=>{
      for(const [j,s] of ['今日','跟进','信号','我'].entries()){
        type(h,s,205+j*218,1582,33,j===0?black:gray,sans,j===0?600:400)
      }
      line(h,98,1512,982,1512,rule,2)
    })
  })
}
