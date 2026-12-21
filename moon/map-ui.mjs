import {TYPES as T,material,edgeKey} from './engine.mjs'
import {reach} from './planner.mjs'
const $=id=>document.getElementById(id)
export function focusChain(p,selected,group){
  const connected=new Set()
  const edge=typeof selected==='string'&&p.edges.find(e=>edgeKey(e)===selected)
  if(selected!=null&&!group){
    for(const id of reach(p,edge?edge.from:selected,'in'))connected.add(id)
    for(const id of reach(p,edge?edge.to:selected,'out'))connected.add(id)
  }
  for(const n of p.nodes){
    const el=$('n'+n.id)
    el?.classList.toggle('dimmed',!!connected.size&&!connected.has(n.id))
    el?.classList.toggle('picked',!!group?.has(n.id))
  }
  for(const el of document.querySelectorAll('[data-edge]')){
    const [a,b]=el.dataset.edge.split('-').map(Number)
    el.classList.toggle('dimmed',!!connected.size&&!(connected.has(a)&&connected.has(b)))
  }
}
export function parcel(e,d,len){
  const shapes={
    dust:'<rect x="-4" y="-2.6" width="8" height="5.2" rx="2.6"/>',
    sand:'<circle r="3.6"/>',
    stone:'<rect x="-4" y="-3.8" width="8" height="7.6" rx="1"/>',
    gravel:'<polygon points="-4,-1 -2,-4 2,-3 4,1 2,4 -3,3"/>',
    refined:'<rect x="-5" y="-3.2" width="10" height="6.4" rx="1.6"/>',
    glass:'<polygon points="-5,0 0,-4 5,0 0,4"/>',
    panel:'<rect x="-6" y="-3.6" width="12" height="7.2" rx="1"/>'
  }
  const speed=18+98*Math.min(1,e.fill*e.speed/480)
  const dur=Math.max(.9,len/speed),n=Math.max(1,Math.min(7,Math.floor(len/82)))
  return Array.from({length:n},(_,i)=>`<g class="cargo">${shapes[e.type]}<ellipse cx="-1" cy="-1" rx="1.7" ry=".8"/><animateMotion dur="${dur.toFixed(3)}s" begin="-${(dur*(i+.3)/n).toFixed(3)}s" repeatCount="indefinite" rotate="auto" path="${d}"/></g>`).join('')
}
export function junctionArt(type){
  const split=type==='split'
  return `<svg class="junctionArt" viewBox="0 0 110 94" aria-hidden="true"><g transform="${split?'translate(0 0)':'translate(110 0) scale(-1 1)'}">
  <path fill="#070b13" d="M8 48L55 25 103 48 103 64 55 89 8 65Z"/>
  <path fill="#485666" d="M8 48L55 25 103 48 55 73Z"/>
  <path fill="#9aa8b7" d="M9 48L55 25 102 48 55 70Z"/>
  <path fill="#182534" d="M12 48L55 28 99 48 55 67Z"/>
  <path fill="none" stroke="#5d7087" stroke-width="15" d="M5 48H54L87 24M54 48L87 70"/>
  <path fill="none" stroke="#111a28" stroke-width="10" d="M5 48H54L87 24M54 48L87 70"/>
  <path fill="none" stroke="var(--c)" stroke-width="3" stroke-dasharray="4 3" d="M5 48H54L87 24M54 48L87 70"/>
  <path fill="#263646" stroke="#98acbf" stroke-width="1.6" d="M33 26L49 17 72 25V49L52 59 33 50Z"/>
  <ellipse cx="52" cy="26" rx="20" ry="11" fill="#304356" stroke="var(--c)" stroke-width="4"/>
  <path fill="#e3ecf9" d="M42 26L54 26V22L64 26 54 31V28H42Z"/>
  <path fill="none" stroke="var(--c)" stroke-width="3" d="M35 43L52 51 70 43M12 57L27 65M85 66L99 58"/>
  </g></svg>`
}
export function createMini(stage,go){
  const box=$('mini'),button=$('mapToggle')
  let bounds,drag=false
  const move=e=>{
    if(!bounds||!drag)return
    const r=box.getBoundingClientRect()
    go(bounds.x+bounds.w*(e.clientX-r.left)/r.width,bounds.y+bounds.h*(e.clientY-r.top)/r.height)
  }
  box.onpointerdown=e=>{drag=true;box.setPointerCapture(e.pointerId);move(e)}
  box.onpointermove=move
  box.onpointerup=box.onpointercancel=box.onlostpointercapture=()=>drag=false
  function render(nodes,routes,pos){
    if(!nodes.length){bounds=null;box.innerHTML='';box.hidden=true;button.setAttribute('aria-pressed','false');return}
    const coords=nodes.map(pos)
    const x=Math.min(...coords.map(n=>n.x))-54,y=Math.min(...coords.map(n=>n.y))-54
    let w=Math.max(...coords.map(n=>n.x))+278-x,h=Math.max(...coords.map(n=>n.y))+238-y
    const sx=Math.max(w,h*1.5),sy=sx/1.5
    bounds={x:x-(sx-w)/2,y:y-(sy-h)/2,w:sx,h:sy}
    box.innerHTML=`<svg viewBox="${bounds.x} ${bounds.y} ${sx} ${sy}" preserveAspectRatio="none">`+
      routes.map(r=>`<path d="${r.d}" stroke="#748198" fill="none" stroke-width="8"/>`).join('')+
      nodes.map((n,i)=>`<rect x="${coords[i].x}" y="${coords[i].y}" width="224" height="184" rx="26" fill="${T[material(n)].color}" opacity=".78"/>`).join('')+
      '<rect id="miniView" fill="#ccdfff20" stroke="#fafcff" vector-effect="non-scaling-stroke" stroke-width="1.4"/></svg>'
  }
  function view(tx,ty,z){
    const r=$('miniView')
    if(!r)return
    for(const [k,v] of Object.entries({x:-tx/z,y:-ty/z,width:stage.clientWidth/z,height:stage.clientHeight/z}))r.setAttribute(k,v)
  }
  button.onclick=()=>{
    box.hidden=!box.hidden||!bounds
    button.setAttribute('aria-pressed',String(!box.hidden))
  }
  return {render,view}
}
