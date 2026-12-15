import {today} from './today.mjs'
import {finish, H, layer, fly} from './press.mjs'
import {prologue} from './sketchbook.mjs'
import {discovery} from './sift.mjs'
import {saturday, breach, poster} from './breach.mjs'

export function frame(c,t) {
  if(t<4) prologue(c,t)
  else if(t<10.62) discovery(c,t)
  if(t>10.1 && t<20.73) today(c,t)
  if(t>20.34 && t<22.04) saturday(c,t)
  if(t>21.63) {
    const y=H*(1-fly(t,21.63,22.04))
    layer(c,0,y,1,0,g=>breach(g,t))
  }
  finish(c)
}
export function cover(c,ratio) {
  poster(c,ratio==='3x4')
  finish(c)
}
