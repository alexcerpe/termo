import {junction,material,inputTypes,label} from './engine.mjs'
import {AWAY_J} from './fleet.mjs'
import {changeTier,removeBottlenecks,products,rootIssues,insertJunction,duplicate,reach,percent,bestUpgrades} from './planner.mjs'
import {focusChain,parcel,junctionArt,createMini} from './map-ui.mjs'
import {storage,copies,forget,archiveCopy,encodeProject,decodeProject} from './projects.mjs'
import {openLab} from './lab.mjs'
import {safeRoute,guides} from './routes.mjs'
import {ROBOTS,RECEIVER,MAX_DENSITY,defaultFleet,peak,collection} from './fleet.mjs'
import {sizeFleet,sizeLine,BELTS,TYPES as T,kinds,edgeKey,compatible,isMachine,bonuses,preset,templates,solve,valid} from './engine.mjs'
import {icon} from './icons.mjs'

const $=id=>document.getElementById(id)
const all=(selector,root=document)=>Array.from(root.querySelectorAll(selector))
all('[data-i]').forEach(el=>el.outerHTML=icon(el.dataset.i))
const esc=v=>String(v).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt()+';')
const round=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2})
const currency=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})
const loading=v=>v>0&&v<.0001?'&lt;0,01%':fmt(v*100)+'%'
const fmt=v=>round.format(v),cash=v=>'R$ '+currency.format(v)
const mixed=f=>f?.mode==='away'&&f.r>0&&!f.rRate
const hybrid=()=>project.nodes.some(n=>mixed(n.fleet))
const mk=n=>'MK '+['I','II','III','IV','V','VI','VII','VIII'][n-1]
const art=type=>'<img draggable="false" alt="" src="/moon/assets/'+type+'.webp">'
const button=(i,label,action,cls='icon')=>`<button class="${cls}" title="${label}" aria-label="${label}" data-do="${action}">${icon(i)}${cls.split(' ').includes('icon')?'':label}</button>`
const color=t=>'style="--c:'+T[t].color+'"'
const W=224,H=184,MID=88,EPS=1e-6
const stage=$('stage'),inspector=$('inspector'),dialog=$('dialog')
let project=sizeFleet('refined',defaultFleet()),result,selected=null,wire=null,drag=null
let scale=1,tx=0,ty=0,portrait=false,autoFit=true,timer,stored=true
let backwards=[],forwards=[],picked=null,problems=new Map(),paths=[],labels=[],obstacles=[]
let lastSaved=null,trace=[],showSheet=1
const mini=createMini(stage,(x,y)=>{
  tx=stage.clientWidth/2-x*scale;ty=stage.clientHeight/2-y*scale;autoFit=false;transform()
})
function lab(tab='best',choice=null){
  openLab({p:project,r:result,modal,fmt,cash,art,icon,line,note,apply:replace,update:q=>{dialog.close();edit(()=>project=q)}},tab,choice)
}
const node=id=>project.nodes.find(n=>n.id===Number(id))
const card=id=>$('n'+id)
const pos=n=>portrait?{x:n.mx,y:n.my,rev:n.mrev}:n
function locate(n,x,y){if(portrait){n.mx=x;n.my=y}else{n.x=x;n.y=y}}
function notify(text){
  clearTimeout(timer)
  $('toast').textContent=text;$('toast').hidden=false
  timer=setTimeout(()=>$('toast').hidden=true,3100)
}
function save(){
  try{
    const current=localStorage.getItem(storage)
    if(current&&lastSaved!==current){
      const other=JSON.parse(current)
      if(valid(other))archiveCopy(other)
    }
    const json=JSON.stringify(project)
    localStorage.setItem(storage,json);lastSaved=json;stored=true
  }catch{stored=false;notify('Não foi possível salvar. Exporte seu projeto.')}
  $('saved').title=stored?'Salvo neste navegador':'Sem armazenamento disponível. Exporte seu projeto.'
  $('saved').innerHTML=icon(stored?'cloud':'alert')+'<span>'+(stored?'Salvo':'Sem salvar')+'</span>'
}
function remember(before){
  if(before===JSON.stringify(project))return
  backwards.push(before)
  if(backwards.length>65)backwards.shift()
  forwards=[];save()
}
function edit(fn,fit=false){
  const before=JSON.stringify(project)
  try{
    fn();result=solve(project)
  }catch(err){
    project=JSON.parse(before);selected=null;notify(err.message||'Não foi possível alterar a fábrica.')
  }
  remember(before);render()
  if(fit)frame()
}
function travel(from,to){
  if(!from.length)return
  picked=null;preInspect=null
  to.push(JSON.stringify(project))
  project=JSON.parse(from.pop());selected=null;wire=null;save();render();frame()
}
function replace(p,oldID=null){
  try{solve(p)}catch{notify('Não foi possível abrir este projeto. Confira os dados.');return}
  if(encodeProject(p)===encodeProject(project)){dialog.close();return}
  try{if(project.nodes.length)archiveCopy(project)}catch{
    modal('Proteja seu projeto',note('O armazenamento está cheio ou indisponível. Exporte a montagem atual antes de abrir outra.')+button('download','Exportar atual','export','btn wide')+'<button class="btn danger wide" id="skipSave">Continuar sem cópia</button>')
    $('skipSave').onclick=()=>switchTo(p);return
  }
  switchTo(p)
  if(stored&&oldID)try{forget(oldID)}catch{}
}
function switchTo(p){
  dialog.close();selected=wire=picked=preInspect=null;trace=[]
  edit(()=>project=p,true)
  if(stored)notify('Projeto aberto · versões anteriores em Meus projetos')
}
function menu(){
  const groups=[['Recursos',['dust']],['Produção',kinds.slice(1,-1)],['Logística',['split','merge','sale']]]
  $('palette').innerHTML=groups.map(([group,ts])=>`<div class="group"><h3>${group}</h3>`+ts.map(k=>{
    if(k==='split'||k==='merge'){
      const name=label({type:k})
      return `<button class="tile" data-type="${k}" style="--c:${k==='split'?'#ffcb58':'#7ed8ef'}" title="Adicionar ${name.toLowerCase()}">${junctionArt(k)}<span><b>${name}</b><small>${k==='split'?'Dividir uma linha':'Unir linhas'}</small></span>${icon('grip')}</button>`
    }
    const t=T[k],sub=t.rate?t.name+' · '+t.rate+' kg/min':k==='sale'?'Venda de materiais':'Frota ou vazão manual'
    return `<button class="tile" data-type="${k}" ${color(k)} title="Adicionar ${t.title.toLowerCase()}">${art(k)}<span><b>${t.title}</b><small>${sub}</small></span>${icon('grip')}</button>`
  }).join('')+'</div>').join('')
}
function messages(n){
  const issues=[]
  for (const [type,req] of Object.entries(n.need)){
    const gap=req-n.got[type]
    if(gap>EPS)issues.push(fmt(gap)+' kg/min de '+T[type].name.toLowerCase())
  }
  return issues
}
function underfed(n){return isMachine(n.type)&&problems.has(n.id)}
function diagnose(){
  const alerts=[]
  for(const [id,cause] of problems){
    const n=result.by[id],m=n.fleetData
    const missing=inputTypes(n).filter(k=>!n.ins.some(i=>result.links[i].type===k))
    if(cause==='receiver')alerts.push([id,(m.minimum-m.receivers===1?'Falta 1 receptor':'Faltam '+(m.minimum-m.receivers)+' receptores')+' neste cenário. Retenção de '+fmt(m.blocked)+' kg/min.'])
    else if(cause==='open')alerts.push([id,'Conecte a saída a uma máquina ou ponto de venda.'])
    else if(cause==='missing')alerts.push([id,missing.length?'Conecte '+missing.map(t=>T[t].name.toLowerCase()).join(' e '):'Sem esteira de entrada.'])
    else if(cause==='machine')alerts.push([id,'Capacidade de produção atingida com material ainda disponível. Simule mais máquinas em Expandir.'])
    else if(cause==='spare')alerts.push([id,fmt(n.spare)+' kg/min sem destino. Confira a distribuição e a capacidade dos próximos grupos.'])
    else alerts.push([id,'Capacidade ociosa. Para usar todo o grupo, faltam '+messages(n).join(' e ')+'.'])
  }
  return alerts
}
function spark(index){
  if(trace.length<2)return ''
  const series=trace.map(a=>a[index]),min=Math.min(...series),max=Math.max(...series)
  if(max-min<EPS)return ''
  const points=series.map((v,i)=>[i*50/(series.length-1),17-14*(v-min)/(max-min)].join(',')).join(' ')
  return `<svg class="trendLine" viewBox="0 0 50 20" aria-hidden="true"><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`
}
function stats(){
  const t=result.totals
  const current=[t.raw,t.sold,t.kw,t.revenue]
  if(!trace.length||trace.at(-1).some((v,i)=>Math.abs(current[i]-v)>EPS))trace=[...trace.slice(-11),current]
  const data=[
    ['dust',hybrid()?'Coleta · pico RONI':t.away?'Coleta · à distância':t.peak?'Coleta · pico teórico':'Coleta potencial',fmt(t.raw),'kg/min','#ffcb58'],
    ['box','Saída para venda',fmt(t.sold),'kg/min','#8aafff'],
    ['power','Potência instalada',fmt(t.kw),'kW','#c99bfc'],
    ['trend',t.peak?'Receita teórica':'Receita',cash(t.revenue),'/min','#56e4ac']
  ]
  $('stats').innerHTML=data.map(([i,label,v,unit,c],idx)=>`<button title="Balanço e histórico das últimas alterações" style="--c:${c}"><span class="metricIcon">${icon(i)}${spark(idx)}</span><span><small>${label}</small><b>${v} <em>${unit}</em></b></span></button>`).join('')
  $('summaryStrip').innerHTML=[
    ['Entrega',fmt(t.dust)+' kg/min',''],['Retida',fmt(t.held)+' kg/min',t.held>EPS?'warnVal':''],
    ['Poeira ociosa',fmt(t.idleDust)+' kg/min',t.idleDust>EPS?'warnVal':''],
    ['<span class="lossFull">Perda por transporte</span><span class="lossShort">Perda no trajeto</span>',cash(t.lostRevenue)+'/min',t.lostRevenue>EPS?'lossVal':'']
  ].map(([l,v,cls])=>`<span>${l} <b class="${cls}">${v}</b></span>`).join('')
  const bottlenecks=result.transport.issues.length
  const manual=result.links.filter(e=>e.manual).length
  const alerts=diagnose().length+bottlenecks+manual
  $('fleet').innerHTML=art('joonas')+(t.robots?'Frota · '+fmt(t.robots):'Frota')
  $('speed').classList.toggle('restricted',!!bottlenecks)
  $('balance').innerHTML=`<span class="led"></span>`+(alerts===0?(project.nodes.length?'Fluxo equilibrado':'Mapa vazio'):alerts+' '+(alerts===1?'alerta':'alertas'))+icon('down')
  if(manual&&alerts===manual)$('balance').innerHTML=icon('lock')+manual+(manual===1?' limite manual':' limites manuais')
  if(bottlenecks)$('balance').innerHTML='<span class="led"></span>'+bottlenecks+(bottlenecks===1?' gargalo':' gargalos')+icon('down')
  $('balance').classList.toggle('warn',alerts>0)
  $('speed').innerHTML=icon('belt')+mk(project.mk)+'<span> · '+result.belt+' itens/min</span>'+icon('down')
}

function point(n,out,type){
  const {x,y,rev}=pos(n)
  if(junction(n)){
    const dir=(out?!rev:rev)?1:-1
    return {x:x+(dir===1?W:0),y:y+MID,dir}
  }
  const ix=inputTypes(n).indexOf(type)
  const twin=project.nodes.some(v=>v.id!==n.id&&Math.abs(pos(v).x-x)<60&&Math.abs(pos(v).y-y)>H+36&&Math.abs(pos(v).y-y)<H*2)
  const splitGlass=n.type==='glass'&&twin&&project.edges.some(e=>e.to===n.id&&node(e.from).type==='sand'&&pos(node(e.from)).y<y-H)
  if(!out&&splitGlass&&type==='sand')
    return {x:x+(portrait?W/2:46),y,dir:0}
  if(portrait||project.nodes.length===4&&twin&&n.type!=='glass'){
    const neighbor=project.edges.find(e=>{
      if(out?e.from!==n.id:e.to!==n.id||type&&material(node(e.from))!==type)return false
      const source=pos(node(e.from)),target=pos(node(e.to))
      return target.y-source.y>H+36&&Math.abs(source.x-target.x)<60
    })
    if(neighbor)return {x:x+W/2,y:y+(out?H:0),dir:0,down:out}
    if(!out&&type==='dust'&&n.type==='stone'&&project.edges.some(e=>e.to===n.id&&node(e.from).type==='dust'&&pos(node(e.from)).y<y-H))
      return {x:x+36,y,dir:0}
  }
  const dir=(out?!rev:rev)?1:-1
  return {x:x+(dir===1?W:0),y:y+MID+(ix>0&&!out&&!splitGlass?46:0),dir}
}
function port(n,out,type){
  const p=point(n,out,type),input=type||'sale'
  const label=(out?'Saída de ':'Entrada de ')+(type?T[type].name.toLowerCase():'venda')
  return `<button aria-label="${label}" title="${label}" data-port="${out?'out':input}" class="port ${p.dir===0?'vertical':p.dir===1?'east':'west'}" style="${p.dir===0?'left:'+(p.x-pos(n).x-16)+'px;':''}top:${p.y-pos(n).y}px;--c:${T[input].color}"></button>`
}
function station(n){
  if(junction(n)){
    const name=label(n),k=n.material,t=T[k],a=pos(n)
    return `<article class="node junction ${problems.has(n.id)?'problem':''} ${selected===n.id?'selected':''}" id="n${n.id}" data-node="${n.id}" tabindex="0" aria-label="${name} de ${t.name}" style="left:${a.x}px;top:${a.y}px;--c:${t.color}">
    <div class="cardHead"><span class="led"></span><b>${name} · ×${n.qty}</b>${button('more','Detalhes de '+name,'inspect')}</div>
    <div class="machine">${junctionArt(n.type)}<div class="numbers"><b>${n.ins.length} → ${n.outs.length}</b><small>${n.type==='split'?'Divide igualmente':'Alterna as entradas'}</small></div></div>
    <div class="output"><span>${t.name}</span><b>${fmt(n.output)} <em>kg/min</em></b></div>${port(n,false,k)}${port(n,true,k)}</article>`
  }
  const {type:k,qty:q,id}=n,t=T[k],a=pos(n)
  const sale=k==='sale',dust=k==='dust',machine=isMachine(k),rig=!!n.fleet
  const low=underfed(n),alert=problems.has(n.id)||n.blocked
  const desc=dust?'Fornecimento':sale?(q>1?'Entradas':'Entrada'):'Máquinas'
  const head=`<div class="cardHead"><span class="led"></span><b>${rig?'Frota · '+(mixed(n.fleet)?'Pico RONI':modeName[n.fleet.mode]):t.title}</b><button class="icon more" data-do="inspect" aria-label="Detalhes de ${t.title}">${icon('more')}</button></div>`
  const count=`<div class="numbers"><small>${desc}</small>${dust?
    `<button class="source" data-do="inspect">${fmt(q)} ${icon('edit')}</button><small>kg/min</small>`:
    `<div class="counter">${button('minus','Diminuir','dec')}<button data-do="inspect" aria-label="Quantidade">${q}</button>${button('plus','Aumentar','inc')}</div>`}
    ${machine?`<small class="load ${low?'low':''}">${loading(n.load)}</small>`:sale?`<small>${fmt(n.items)} itens/min</small>`:''}</div>`
  const tight=sale?n.revenue>=10000:k==='panel'&&n.output>=100
  const footer=`<div class="output${tight?' compact':''}"><span>${sale?icon('trend'):'<i></i>'}${sale?'Receita':t.name}</span><b>${sale?cash(n.revenue):fmt(n.output)} <em>${sale?'/min':'kg/min'}</em></b></div>`
  const ports=(dust?'':sale?port(n,false):Object.keys(t.inputs).map(type=>port(n,false,type)).join(''))+(sale?'':port(n,true,k))
  return `<article class="node kind-${k} ${n.output>EPS?'running':'idle'} ${rig?'hasFleet':''} ${alert?'problem':''} ${selected===id?'selected':''}" id="n${id}" data-node="${id}" tabindex="0" aria-label="${t.title}, ${fmt(n.output)} kg por minuto" style="left:${a.x}px;top:${a.y}px;--c:${t.color}">${head}${rig?fleetCard(n):'<div class="machine">'+art(k)+'<i class="beacon"></i>'+count+'</div>'}${footer}${ports}</article>`
}
// Round the corners of a rectilinear route without changing its port tangents.
function elbows(points){
  points=points.filter(([x,y],i)=>!i||x!==points[i-1][0]||y!==points[i-1][1])
  const v=(p,q)=>Math.hypot(q[0]-p[0],q[1]-p[1])
  let d='M'+points[0]
  for(let i=1;i<points.length-1;i++){
    const p=points[i],a=points[i-1],b=points[i+1],r=Math.min(22,v(p,a)/2,v(p,b)/2)
    if(!r)continue
    const along=q=>p.map((s,k)=>s+(q[k]-s)*r/v(p,q))
    d+=' L'+along(a)+' Q'+p+' '+along(b)
  }
  return d+' L'+points.at(-1)
}
function route(a,b){
  const p=point(a,true,material(a)),q=point(b,false,b.type==='sale'?undefined:material(a))
  p.id=a.id;q.id=b.id
  const {x,y,dir}=p,X=q.x,Y=q.y,dx=X-x,dy=Y-y
  const A=[x,y],B=[X,Y],cx=(x+X)/2,cy=(y+Y)/2
  let d,lx=cx,ly=cy,clearance=Infinity
  if(!dir&&!q.dir&&Math.abs(dx)>200){
    ly=Y-29;lx=X+Math.sign(dx)*-54
    d=elbows([A,[x,ly],[X,ly],B])
  }else if(!dir&&!q.dir){
    d=`M${A} C${x},${cy} ${X},${cy} ${B}`
  }else if(!q.dir){
    ly=Y-(portrait?70:36);lx=portrait?x+dir*68:X-48
    const bend=x+dir*21
    d=elbows([A,[bend,y],[bend,ly],[X,ly],B])
  }else if(!dir){
    ly=y+48;lx=X+q.dir*58
    d=elbows([A,[x,ly],[lx,ly],[lx,Y],B])
  }else if(dir===-q.dir&&dx*dir>60){
    if(Math.abs(dx)>W+240&&Math.abs(dy)<H){
      ly=Math.max(pos(a).y,pos(b).y)+H+(project.nodes.some(n=>n.type==='glass')?43:56)
      d=elbows([A,[x+dir*19,y],[x+dir*19,ly],[X-dir*46,ly],[X-dir*46,Y],B])
    }else{
      if(Math.abs(dy)<62)clearance=Math.abs(dx)-36
      const t=dx*.46
      d=`M${A} C${x+t},${y} ${X-t},${Y} ${B}`
    }
  }else if(dir===q.dir&&Math.abs(dy)>48){
    lx=(dir>0?Math.max(x,X):Math.min(x,X))+dir*67
    d=elbows([A,[lx,y],[lx,Y],B])
  }else{
    ly=Math.abs(dy)>H+12?(pos(a).y+pos(b).y+H)/2:Math.min(pos(a).y,pos(b).y)-55
    const x1=x+dir*42,x2=X+q.dir*42
    lx=(x1+x2)/2
    d=elbows([A,[x1,y],[x1,ly],[x2,ly],[x2,Y],B])
  }
  return safeRoute(p,q,{d,lx,ly,end:q,clearance},obstacles,labels,elbows)
}
function drawLinks(cursor){
  let svg='',captions=''
  paths=[];labels=[]
  obstacles=project.nodes.map(n=>{const a=pos(n);return {id:n.id,l:a.x-10,t:a.y-10,r:a.x+W+10,b:a.y+H+10}})
  for(const e of result.links){
    const a=node(e.from),b=node(e.to),path=route(a,b),{d,lx,ly,end,clearance,len}=path;paths.push(path)
    const key=edgeKey(e),number=fmt(e.rate),txt=number+' kg/min'
    // Keep digits and touch targets clear of both sockets on short runs.
    const wide=Math.max(83,txt.length*(innerWidth<=610?7.25:6.1)+12)
    const compact=wide>clearance
    const width=compact?Math.max(66,number.length*7.7+12):wide
    const caption=compact?`<text y="4">${number}</text><text y="27" class="unit">kg/min</text>`:`<text y="4">${txt}</text>`
    const lanes='<text class="lanes" y="-19">'+(e.lanes>1?e.lanes+'× ':'')+mk(e.tier)+' · '+(e.blocked?'limite':esc(percent(e.fill)))+'</text>'
    const level=(e.blocked?'limited':e.fill>=1-EPS?'at-cap':'')+(e.cap!=null?' capped':'') 
    const angle=end.dir===0?90:end.dir<0?0:180
    svg+=`<g data-edge="${key}" ${color(e.type)} class="edge ${level} ${e.rate<EPS?'empty':''} ${selected===key?'chosen':''}" tabindex="0" role="button" aria-label="${T[e.type].name}, ${txt}. Editar esteira">
      <path d="${d}" class="hit"/><path class="rail" d="${d}"/><path class="track" d="${d}"/><path class="flow" d="${d}"/>${!drag&&e.rate>EPS&&!stage.classList.contains('static')?parcel(e,d,len):''}
      <path class="tip" transform="translate(${end.x+end.dir*16} ${end.y-(end.dir?0:16)}) rotate(${angle})" d="M-5 -5L1 0 -5 5"/>
    </g>`
    captions+=`<g data-edge="${key}" ${color(e.type)} class="edge ${level} ${selected===key?'chosen':''}" transform="translate(${lx} ${ly})">${lanes}<rect x="${-width/2}" y="-12" width="${width}" height="24" rx="7"/>${caption}${e.cap!=null?`<text y="${compact?41:27}" class="manual">Manual · ${fmt(e.cap)}</text>`:''}</g>`
  }
  if(cursor&&wire){
    const p=point(node(wire.id),wire.port==='out',wire.port==='sale'?undefined:wire.port)
    svg+=`<path d="M${p.x},${p.y} C${p.x+70*p.dir},${p.y} ${cursor.x-70*p.dir},${cursor.y} ${cursor.x},${cursor.y}" class="ghostLine"/>`
  }
  $('belts').innerHTML=svg+captions
  focusChain(project,selected,picked)
  mini.render(project.nodes,paths,pos);mini.view(tx,ty,scale)
}
function render(){
  result=solve(project)
  problems=rootIssues(project,result)
  $('projectName').textContent=project.name
  $('project').setAttribute('aria-label',project.name)
  const key=products.find(k=>templates[k]===project.name)
  $('shortName').textContent=key?T[key].name:project.name
  $('undo').disabled=!backwards.length;$('redo').disabled=!forwards.length
  $('stations').innerHTML=Object.values(result.by).map(station).join('')
  $('empty').hidden=!!project.nodes.length
  stats();drawLinks();showInspector();highlight();selectionBar()
}
function transform(){
  stage.classList.toggle('far',scale<.53)
  stage.classList.toggle('near',scale>=1.24)
  stage.classList.toggle('smallTouch',scale<.58||scale<.83&&(innerWidth<=850||matchMedia('(pointer: coarse)').matches))
  $('sky').style.transform=`translate(${Math.sin(tx/620)*12}px,${Math.sin(ty/620)*5}px) scale(1.05)`
  $('stars').style.backgroundPosition=`${tx*.09}px ${ty*.09}px`
  mini.view(tx,ty,scale)
  $('camera').style.transform=`translate(${tx}px,${ty}px) scale(${scale})`
  $('zoom').textContent=Math.round(scale*100)+'%'
  $('dots').style.backgroundPosition=tx+'px '+ty+'px'
  const size=24*scale*(scale<.55?2:1)
  $('dots').style.backgroundSize=size+'px '+size+'px'
}
function frame(){
  const w=stage.clientWidth,h=stage.clientHeight
  const list=project.nodes.map(pos)
  if(!list.length){tx=w/2;ty=h/2;scale=1;transform();return}
  let left=Math.min(...list.map(n=>n.x)),right=Math.max(...list.map(n=>n.x))+W
  let top=Math.min(...list.map(n=>n.y)),bottom=Math.max(...list.map(n=>n.y))+H
  for(const {lx,ly,pts} of paths){
    for(const [x,y] of pts){
      left=Math.min(left,x-8);right=Math.max(right,x+8)
      top=Math.min(top,y-8);bottom=Math.max(bottom,y+8)
    }
    left=Math.min(left,lx-56);right=Math.max(right,lx+56)
    top=Math.min(top,ly-16);bottom=Math.max(bottom,ly+16)
  }
  const pad=portrait?12:Math.min(42,w*.026)
  scale=Math.max(.06,Math.min((w-pad*2)/(right-left),(h-(h<475?(portrait?118:101):portrait?(innerWidth<=610?122:144):151))/(bottom-top),1.22))
  tx=(w-(right+left)*scale)/2;ty=(h-(top+bottom)*scale)/2-(portrait?2:3)
  autoFit=true;transform()
}
function zoomTo(f,x=stage.clientWidth/2,y=stage.clientHeight/2){
  preInspect=null
  const z=Math.max(.06,Math.min(f,2.7))
  tx=x-(x-tx)*z/scale;ty=y-(y-ty)*z/scale;scale=z;autoFit=false;transform()
}
function world(x,y){return {x:(x-tx)/scale,y:(y-ty)/scale}}
function local(e){
  const r=stage.getBoundingClientRect()
  return {x:e.clientX-r.left,y:e.clientY-r.top}
}
function showEdge(id){
  const point=paths[project.edges.findIndex(e=>edgeKey(e)===id)]
  if(!point)return
  const w=stage.clientWidth,h=stage.clientHeight
  const sheet=innerWidth<=800&&!(innerWidth>=610&&innerHeight<=530&&innerWidth>innerHeight)
  const visible=sheet?w:w-inspector.offsetWidth-22
  const x=tx+point.lx*scale,y=ty+point.ly*scale
  if(!sheet&&scale>=.85&&x>72&&x<visible-72&&y>90&&y<h-100)return
  scale=Math.max(scale,sheet?1.16:1)
  tx=visible/2-point.lx*scale
  ty=(sheet?Math.max(70,h*.23+20):h/2)-point.ly*scale
  autoFit=false;transform()
}
function showNode(n){
  const a=pos(n),w=stage.clientWidth,h=stage.clientHeight
  const landscape=innerWidth>=610&&innerHeight<=530&&innerWidth>innerHeight
  const sheet=innerWidth<=800&&!landscape,available=w-(sheet?0:landscape?Math.min(335,w*.45):350)
  if(sheet||landscape||scale<.72||a.x*scale+tx<8||(a.x+W)*scale+tx>available-8||a.y*scale+ty<45||(a.y+H)*scale+ty>h-54){
    scale=sheet?Math.max(.63,Math.min(1.15,(w-32)/W,(h*.46-58)/H)):Math.min(landscape?Math.max(.7,(h-98)/H):Math.max(.9,Math.min(1.25,scale)),1.25,(available-24)/W)
    tx=available/2-(a.x+W/2)*scale;ty=(sheet?h*.23+23:h/2)-(a.y+H/2)*scale
    autoFit=false;transform()
  }
}

function freeSpace(x,y,mobile=portrait){
  const occupied=project.nodes.map(n=>mobile?{x:n.mx,y:n.my}:n)
  const ok=(x,y)=>!occupied.some(a=>Math.abs(x-a.x)<W+47&&Math.abs(y-a.y)<H+39)
  if(ok(x,y))return {x,y}
  for(let r=1;r<15;r++){
    for(let j=-r;j<=r;j++)for(let i of [r,-r])if(ok(x+i*345,y+j*275))return {x:x+i*345,y:y+j*275}
    for(let i=1-r;i<r;i++)for(let j of [r,-r])if(ok(x+i*345,y+j*275))return {x:x+i*345,y:y+j*275}
  }
  return {x,y}
}
// Preserve a corridor for sockets when dropping groups close together.
function place(x,y,skip){
  const others=project.nodes.filter(n=>n.id!==skip).map(pos)
  const clear=(a,b)=>!others.some(v=>Math.abs(a-v.x)<W+44&&Math.abs(b-v.y)<H+36)
  if(clear(x,y))return {x,y}
  const choices=[]
  for(const v of others){
    if(Math.abs(x-v.x)>W+44||Math.abs(y-v.y)>H+36)continue
    for(const [a,b] of [[v.x-350,v.y],[v.x+350,v.y],[v.x,v.y-280],[v.x,v.y+280]]){
      if(clear(a,b)&&Math.abs(a)<50000&&Math.abs(b)<50000)choices.push({x:a,y:b,d:Math.hypot(x-a,y-b)})
    }
  }
  return choices.sort((a,b)=>a.d-b.d)[0]||freeSpace(x,y)
}
function link(a,b){
  if(!compatible(a,b))throw Error('Material incompatível com essa entrada.')
  if(junction(a)&&project.edges.filter(e=>e.from===a.id).length>=(a.type==='split'?3:1))throw Error('Todas as saídas dessa junção estão ocupadas.')
  if(junction(b)&&project.edges.filter(e=>e.to===b.id).length>=(b.type==='merge'?3:1))throw Error('Todas as entradas dessa junção estão ocupadas.')
  if(junction(a)&&junction(b)&&reach(project,b.id,'out').has(a.id))throw Error('Esta conexão criaria um ciclo entre junções.')
  if(project.edges.some(e=>e.from===a.id&&e.to===b.id))throw Error('Essa conexão já existe. Edite a esteira para aumentar a capacidade.')
  project.edges.push({from:a.id,to:b.id,lanes:1,cap:null})
}
function newId(){let id=1;while(node(id))id++;return id}
function addNode(type,coords=null,parent=null,rig=null){
  const id=newId(),origin=wire&&node(wire.id)
  if(!parent&&origin&&wire.port!=='out')parent=origin
  const c=world(stage.clientWidth/2,stage.clientHeight/2)
  let x=c.x-W/2,y=c.y-H/2,qty=type==='dust'?300:1
  if(parent&&!['split','merge'].includes(type)&&compatible({type},parent)){
    const prev=result.by[parent.id],demand=prev.need[type]||0
    qty=Math.max(1,Math.ceil((demand-(prev.got[type]||0))/(T[type].rate||1)))
    if(type==='dust'&&!demand)qty=300
    x=pos(parent).x+(pos(parent).rev?358:-358);y=pos(parent).y
  }else if(origin&&compatible(origin,{type,material:material(origin)})){
    x=pos(origin).x+(pos(origin).rev?-358:358);y=pos(origin).y
  }
  const desktop=freeSpace(Math.round(x),Math.round(y),false),mobile=freeSpace(Math.round(x),Math.round(y),true)
  const next={type,id,qty,...desktop,mx:mobile.x,my:mobile.y,rev:false,mrev:false}
  let moved=false
  if(coords){
    const x=clamp(coords.x-W/2),y=clamp(coords.y-H/2)
    const p=place(x,y)
    moved=p.x!==x||p.y!==y
    locate(next,p.x,p.y)
  }
  if(junction(next)){next.even=true;next.material=origin?(wire.port==='out'?material(origin):wire.port==='sale'?'dust':wire.port):'dust'}
  const prevWire=wire
  selected=wire=null;hideMenu()
  edit(()=>{
    if(project.nodes.length>=80)throw Error('Limite de 80 grupos atingido. Aumente a quantidade em um grupo.')
    if(rig){next.fleet=rig.fleet;project.mk=rig.tier}
    project.nodes.push(next)
    if(parent&&compatible(next,parent)&&(prevWire===null||prevWire.port==='sale'||prevWire.port===material(next)))link(next,parent)
    else if(origin&&prevWire.port==='out'&&compatible(origin,next))link(origin,next)
    else if(prevWire)notify('Equipamento adicionado sem ligação. Escolha uma entrada compatível.')
  },!coords||moved)
}
function remove(id){
  selected=wire=null
  edit(()=>{
    project.nodes=project.nodes.filter(n=>n.id!==id)
    project.edges=project.edges.filter(e=>e.from!==id&&e.to!==id&&edgeKey(e)!==id)
  })
}
function changeQty(n,q){
  const max=n.type==='dust'?1000000:9999
  if(!Number.isInteger(q)||q<1||q>max){notify('Use um valor inteiro entre 1 e '+fmt(max)+'.');showInspector();return}
  edit(()=>n.qty=q)
}
function highlight(){
  stage.classList.toggle('wiring',!!wire)
  $('linkHint').hidden=!wire
  if(wire)$('linkHint').textContent=(wire.port==='out'?'Toque no destino':'Toque na origem')+'  ·  Cancelar ×'
  for(const n of project.nodes){
    const el=card(n.id)
    el.classList.toggle('origin',wire?.id===n.id)
    const match=wire&&pair(n)
    el.classList.toggle('match',!!match)
    all('.port',el).forEach(p=>p.classList.toggle('available',!!wire&&!!pair(n,p.dataset.port)))
  }
}
function pair(n,port){
  if(!wire||wire.id===n.id)return null
  const src=node(wire.id),out=wire.port==='out'
  const a=out?src:n,b=out?n:src
  if(!compatible(a,b)||port&&(out?port==='out':port!=='out'))return null
  const input=out?port:wire.port
  if(input&&input!=='sale'&&input!==material(a))return null
  return [a,b]
}
function finishWire(n,port){
  if(!wire)return
  const endpoints=pair(n,port)
  if(n.id===wire.id){cancelWire();return}
  if(!endpoints){notify('Escolha uma porta compatível com o material.');drawLinks();return}
  wire=selected=null;edit(()=>link(...endpoints))
}
function cancelWire(){wire=null;drawLinks();highlight()}
// Soltar uma ligação sobre outra esteira cria a junção no meio dela, como
// colocar o divisor/unificador sobre a esteira existente no jogo.
function connectToEdge(key){
  if(!wire)return
  const edge=project.edges.find(e=>edgeKey(e)===key)
  if(!edge){cancelWire();return}
  const edgeMaterial=material(node(edge.from)),origin=node(wire.id)
  const outgoing=wire.port==='out'
  if(outgoing&&material(origin)!==edgeMaterial){notify('Material incompatível com essa esteira.');cancelWire();return}
  if(!outgoing&&wire.port!=='sale'&&wire.port!==edgeMaterial){notify('Essa esteira carrega '+T[edgeMaterial].name.toLowerCase()+', não o material dessa entrada.');cancelWire();return}
  try{
    const q=insertJunction(project,key,outgoing?'merge':'split')
    const junctionId=q.nodes.at(-1).id
    wire=selected=null
    edit(()=>{project=q;link(outgoing?origin:node(junctionId),outgoing?node(junctionId):origin)})
    select(junctionId)
  }catch(err){notify(err.message);cancelWire()}
}
let preInspect
function select(id){
  if(picked&&typeof id==='number'){togglePick(id);return}
  if(selected!==id)showSheet=1
  if(selected===null&&id!==null)preInspect={tx,ty,scale,autoFit}
  if(selected!==null&&id===null&&preInspect){
    ;({tx,ty,scale,autoFit}=preInspect);preInspect=null
    if(autoFit)frame();else transform()
  }
  if(wire)cancelWire()
  selected=id
  all('.node').forEach(c=>c.classList.toggle('selected',+c.dataset.node===id))
  drawLinks();showInspector()
  if(node(id))showNode(node(id))
  else if(typeof id==='string')showEdge(id)
  focusChain(project,selected,picked)
}
const field=(id,label,value,max,step=1,min=1)=>`<label>${label}<input required type="number" id="${id}" inputmode="${step===1?'numeric':'decimal'}" value="${esc(value)}" min="${min}" max="${max}" step="${step}"></label>`
const line=(title,value)=>`<div class="line"><span>${title}</span><b>${value}</b></div>`
const head=(title,pre='')=>`<div class="sectionHead">${pre}<h2>${title}</h2>${button('close','Fechar','close')}</div>`
const note=text=>`<p class="note">${text}</p>`
function showInspector(){
  if(selected===null){inspector.hidden=true;return}
  let html=''
  if(typeof selected==='string'){
    const e=result.links.find(e=>edgeKey(e)===selected)
    if(!e){selected=null;inspector.hidden=true;return}
    const t=T[e.type],cap=e.physical
    html=head('Esteira de '+t.name.toLowerCase(),icon('belt'))+
      note(label(node(e.from))+' → '+label(node(e.to)))+
      line('Vazão',fmt(e.rate)+' kg/min')+line('Itens',fmt(e.rate/t.weight)+' /min')+
      line('Capacidade física',fmt(cap)+' kg/min')+
      line('Ocupação',loading(e.fill))+
      '<div class="bar usage"><div style="width:'+Math.min(e.fill*100,100)+'%"></div></div>'+
      (e.blocked?'<div class="dangerNote">Este trecho limita a linha. Para '+fmt(e.request)+' kg/min, use '+e.minimum+'× '+mk(e.tier)+(e.bestTier?' ou '+e.lanes+'× '+mk(e.bestTier):'')+'.</div>':note(e.cap!=null&&e.cap<cap-EPS&&e.rate>=e.cap-EPS?'Limite manual de projeto antigo ativo — não existe no jogo. Aplicar os limites abaixo remove esse limite.':e.fill>=1-EPS?'Esteira cheia, sem perda adicional neste cenário.':'Folga de '+fmt(cap-e.rate)+' kg/min nesta ligação.'))+
      '<form id="limits"><label>Esteira deste trecho<select id="edgeTier">'+options(e.mk,'Padrão · '+mk(project.mk))+'</select></label>'+field('lanes','Esteiras paralelas',e.lanes,999)+
      '<div id="edgePreview"></div>'+
      '<button class="btn primary wide">Aplicar limites</button></form>'+
      '<h3>Inserir neste trecho</h3><div class="actions inline">'+button('split','Divisor','addSplit','btn')+button('merge','Unificador','addMerge','btn')+'</div>'+
      button('trash','Desconectar esteira','remove','btn danger wide')
  }else{
    const n=result.by[selected]
    if(!n){selected=null;inspector.hidden=true;return}
    if(junction(n)){
      html=head(label(n)+' · #'+n.id,icon(n.type))+
        line('Vazão',fmt(n.output)+' kg/min')+line('Ligações',n.ins.length+(n.ins.length===1?' entrada':' entradas')+' · '+n.outs.length+(n.outs.length===1?' saída':' saídas'))+
        line('Unidades em paralelo',n.qty)+
        '<label>Material<select id="junctionType" '+(n.ins.length||n.outs.length?'disabled':'')+'>'+products.map(k=>'<option value="'+k+'" '+(n.material===k?'selected':'')+'>'+T[k].name+'</option>').join('')+'</select></label>'+
        note((n.type==='split'?'Uma entrada e até três saídas.':'Até três entradas e uma saída.')+' Cada junção usa um único material. Desconecte os trechos para mudar de material.')+
        note(n.type==='split'?'Alterna as cápsulas entre as saídas conectadas: com duas saídas, metade para cada uma; com três, um terço para cada uma. O ramal mais lento limita os demais.':'Alterna entre as entradas: ramais saturados dividem a saída igualmente, e um ramal que seca entrega sua parte aos demais.')
    }else{
    const k=n.type,t=T[k],sale=k==='sale',dust=k==='dust'
    const units=dust?'Poeira disponível (kg/min)':sale?'Entradas da base':'Máquinas em paralelo'
    html=head(t.title,art(k))+
      '<form class="qtyForm">'+field('qty',units,n.qty,dust?1000000:9999)+'<button class="btn primary">Aplicar</button></form>'
    if(dust){
      const m=n.fleetData
      if(m)html=head('Frota e receptores',art('catcher'))+line('J.O.O.N.A.S. / R.O.N.I.',n.fleet.j+' / '+n.fleet.r)+line(mixed(n.fleet)?'À distância + pico RONI':modeName[n.fleet.mode],fmt(m.raw)+' kg/min')+line('Receptores · '+(n.fleet.receivers?'manual':'auto'),m.receivers+' / '+m.minimum)+line('Capacidade por saída',fmt(m.per)+' kg/min')+line('Armazenamento',fmt(m.buffer)+' kg')+line('Disponível',fmt(m.available)+' kg/min')+
        (m.blocked>EPS?'<div class="dangerNote">Retidos nos robôs · '+fmt(m.blocked)+' kg/min</div>':'')+
        (n.fleet.mode==='peak'?note('Pico geométrico com densidade máxima. Use uma medição para refletir seu terreno.'):'')
      html+=button('settings',m?'Editar frota e coleta':'Calcular pelos robôs','fleet','btn primary wide')
      if(m)html+=button('edit','Usar vazão manual','manual','btn wide')
    }
    if(isMachine(k)){
      const recipe=Object.entries(t.inputs).map(([key,v])=>v+' kg de '+T[key].name.toLowerCase()).join(' + ')
      html+=note(`Por ciclo de ${t.seconds} s, cada máquina transforma ${recipe} em ${t.batch} kg de ${t.name.toLowerCase()}.`)+
        line('Potência total',fmt(n.qty*t.kw)+' kW')+line('Aproveitamento',loading(n.load))+
        '<h3>Consumo por minuto</h3>'
      for(const [kind,need] of Object.entries(n.need)){
        const received=n.got[kind],missing=need-received
        html+=`<div class="resource" ${color(kind)}>${line(T[kind].name,fmt(received)+' / '+fmt(need)+' kg')}<div class="bar"><div style="width:${100*received/need}%"></div></div>`
        if(T[kind].rate)html+='<small class="req">Para 100% · '+Math.ceil(need/T[kind].rate-1e-7)+' × '+T[kind].title+'</small>'
        if(missing>EPS&&underfed(n)){
          const needed=Math.ceil(missing/(T[kind].rate||1)-1e-7)
          html+=`<small>Faltam ${fmt(missing)} kg/min</small>`+button('plus',kind==='dust'?'Adicionar entrada de '+fmt(needed)+' kg/min':'Adicionar '+needed+' × '+T[kind].title,'feed:'+kind,'mini')
        }
        html+='</div>'
      }
      html+='<h3>Produção por minuto</h3>'+line(t.name,fmt(n.output)+' / '+fmt(n.capacity)+' kg')+line('Capacidade por máquina',fmt(t.rate)+' kg/min')
    }else if(sale){
      html+=note('Cada esteira que chega ocupa uma porta da estação e vende no ritmo do nível dela. Há '+n.portsUsed+' esteira(s) ligada(s) para '+n.qty+' porta(s).')+
        (n.blocked?'<div class="dangerNote">Faltam portas: são necessárias '+n.minimum+' para as esteiras ligadas e o fluxo desejado.</div>':'')+
        line('Itens/min',fmt(n.items)+' / '+fmt(n.capacity))+line('Bônus de venda','+'+project.bonus+'%')+line('Receita por minuto',cash(n.revenue))+'<h3>Materiais vendidos por minuto</h3>'
      for(const [kind,v] of Object.entries(n.got))html+=line(T[kind].name+' · '+fmt(v)+' kg',cash(v*result.multiplier*T[kind].price))
      if(!n.ins.length)html+=note('Ligue a saída de um equipamento a esta entrada para vender.')
    }else html+=(n.fleet?'':note('Informe a coleta após os receptores ou configure a frota.'))+line('Poeira utilizada',fmt(n.used)+' kg/min')
    if(!sale)html+=line('Sem destino',fmt(n.spare)+' kg/min')+line('Venda por kg',cash(t.price*result.multiplier))
    if(!sale)html+=button('layout','Dimensionar linha completa','sizing','btn wide')
    }
    html+='<h3>Conexões</h3>'
    for(const i of [...n.ins,...n.outs]){
      const e=result.links[i],out=e.from===n.id,other=node(out?e.to:e.from)
      html+=`<button class="mini connection" data-do="edge:${edgeKey(e)}">${icon(out?'right':'left')}${label(other)}<span>${fmt(e.rate)} kg/min</span></button>`
    }
    if(!n.ins.length&&!n.outs.length)html+=note('Toque em um conector e escolha o equipamento de destino.')
    html+=button('select','Selecionar cadeia para duplicar','module','btn wide')
    html+='<div class="actions">'+button('copy','Duplicar','duplicate','btn')+button('flip','Inverter lados','flip')+button('trash','Excluir equipamento','remove')+'</div>'
  }
  if(inspector.dataset.key!==String(selected))inspector.scrollTop=0
  inspector.dataset.key=selected;inspector.innerHTML=html.replace('<h2>',button('grip','Alternar altura do painel','sheet','icon sheetHandle')+'<h2>');inspector.hidden=false
  inspector.dataset.sheet=showSheet
  if($('junctionType')){
    $('junctionType').onchange=()=>edit(()=>node(selected).material=$('junctionType').value)
  }
  const form=inspector.querySelector('form')
  if(!form)return
  if($('edgeTier')){
    const overview=()=>{
      const e=result.links.find(e=>edgeKey(e)===selected)
      const speed=BELTS[(+$('edgeTier').value||project.mk)-1]
      $('edgePreview').textContent=fmt(speed*(+$('lanes').value)*T[e.type].weight)+' kg/min de capacidade'
    }
    form.oninput=overview;overview()
  }
  form.onsubmit=event=>{
    event.preventDefault()
    if(form.id==='limits'){
      const e=project.edges.find(e=>edgeKey(e)===selected)
      edit(()=>{e.mk=+$('edgeTier').value||null;e.lanes=+$('lanes').value;e.cap=null})
    }else changeQty(node(selected),+$('qty').value)
  }
}
inspector.onclick=e=>{
  const action=e.target.closest('[data-do]')?.dataset.do,n=node(selected)
  if(!action)return
  if(action==='close')select(null)
  if(action==='sheet'&&performance.now()-lastSwipe>300){showSheet=(showSheet+1)%3;inspector.dataset.sheet=showSheet;inspector.scrollTop=0}
  if(action==='module')beginPick(reach(project,n.id))
  if(action==='addSplit'||action==='addMerge'){
    try{
      const q=insertJunction(project,selected,action==='addSplit'?'split':'merge')
      edit(()=>{project=q;selected=null},true)
      select(q.nodes.at(-1).id)
    }catch(err){notify(err.message)}
  }
  if(action==='fleet')fleetDialog(n)
  if(action==='manual')edit(()=>{n.qty=Math.max(1,Math.round(result.by[n.id].capacity));delete n.fleet})
  if(action==='sizing'&&n?.fleet)fleetDialog(n,true)
  else if(action==='sizing')sizeDialog(n.type==='dust'?'refined':n.type,n.type==='dust'?'dust':'machines',n.qty)
  if(action==='remove'){const id=selected;select(null);remove(id);if(autoFit)frame()}
  if(action==='flip')edit(()=>portrait?n.mrev=!n.mrev:n.rev=!n.rev)
  if(action.startsWith('feed:'))addNode(action.split(':')[1],null,n)
  if(action.startsWith('edge:'))select(action.slice(5))
  if(action==='duplicate'){
    const id=newId()
    edit(()=>{
      const a=freeSpace(n.x,n.y+274,false),b=freeSpace(n.mx,n.my+274,true)
      project.nodes.push({...structuredClone(n),id,...a,mx:b.x,my:b.y})
      selected=id
    },true)
    if(node(id))showNode(node(id))
  }
}

function modal(title,body){
  dialog.innerHTML=head(esc(title)).replace('<h2>','<h2 id="dialogTitle">')+body
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
}
function options(tier,auto){
  return (auto?'<option value="0">'+auto+'</option>':'')+
    BELTS.map((v,i)=>`<option value="${i+1}" ${tier===i+1?'selected':''}>${mk(i+1)} · ${v} itens/min</option>`).join('')
}
const modeName={away:'À distância',peak:'Pico teórico',unit:'Por robô',sample:'Frota medida'}
function fleetCard(n){
  const f=n.fleet
  return `<div class="rig">`+['j','r','c'].map(k=>{
    const t=ROBOTS[k]||{art:'catcher',name:'Receptores'}
    const amount=k==='c'?n.fleetData.receivers:f[k]
    return `<div class="rigRow">${art(t.art)}<span>${t.name}</span><div class="counter">${button('minus','Diminuir '+t.name,'remove-'+k)}<button data-do="fleet" aria-label="Editar ${t.name}">${amount}</button>${button('plus','Aumentar '+t.name,'add-'+k)}</div></div>`
  }).join('')+'</div>'
}
function adjustFleet(n,k,d){
  const f=n.fleet
  if(k!=='c'&&f.mode==='sample'){fleetDialog(n);return}
  const q=(k==='c'?result.by[n.id].fleetData.receivers:f[k])+d
  if(q<0||q>9999||(!q&&(k==='c'||!(k==='r'?f.j:f.r))))return
  if(f.mode==='unit'&&k!=='c'&&!f[k+'Rate']){fleetDialog(n);return}
  edit(()=>{n.fleet={...f,[k==='c'?'receivers':k]:q}})
}
function fleetDialog(source,build=false){
  const sources=project.nodes.filter(n=>n.type==='dust')
  if(!source&&sources.length>1){
    modal('Escolha a entrada',note('Atribua cada robô a uma única entrada para não somar sua coleta duas vezes.')+
      sources.map((n,i)=>button('right','Entrada '+(i+1)+' · '+fmt(result.by[n.id].capacity)+' kg/min','fleet:'+n.id,'btn wide')).join(''))
    return
  }
  const n=source||sources[0],f=n?.fleet??defaultFleet()
  const end=project.edges.find(e=>node(e.to).type==='sale')
  const product=end?material(node(end.from)):'refined'
  const row=k=>{
    const t=ROBOTS[k]
    return `<div class="fleetCell">${art(t.art)}${field('bots'+k,t.name,f[k],9999,1,0)}<small>${fmt(t.width*t.speed)} m²/s · ${t.bin} kg</small></div>`
  }
  modal('Coleta da frota',`<form id="fleetForm">
    <div class="fleetGrid">${row('j')}${row('r')}</div>
    <label>Como calcular a coleta<select id="rateMode">
      <option value="peak">Pico teórico da área varrida</option>
      <option value="away">Coleta à distância · segundo plano</option>
      <option value="unit">Medição por robô · kg/min</option>
      <option value="sample">Medição da frota inteira</option>
    </select></label>
    <div id="rateFields"></div>
    <div class="fleetCell receiver">${art('catcher')}
      <label>Receptores de cápsulas<input type="number" id="catchers" min="1" max="9999" step="1" inputmode="numeric" placeholder="Automático" value="${f.receivers||''}"></label>
      <button type="button" id="autoCatch" class="btn">Auto</button>
    </div>
    <label>Esteira padrão do projeto<select id="fleetTier">${options(project.mk)}</select></label>
    <div id="forecast" aria-live="polite"></div>
    <label>Aplicar ao mapa<select id="fleetAction">
      <option value="input">${n?'Atualizar só a entrada de poeira':'Adicionar entrada ao mapa'}</option>
      <option value="build">Dimensionar a fábrica inteira</option></select></label>
    <label id="fleetTarget">Produto para venda<select id="fleetProduct">${kinds.slice(0,-1).map(k=>`<option value="${k}" ${k===product?'selected':''}>${T[k].name}</option>`).join('')}</select></label>
    <div id="buildNote"></div>
    <button class="btn primary" id="applyFleet">Aplicar frota</button></form>
    ${button('help','Ver valores e fontes','data','btn wide')}`)
  $('rateMode').value=f.mode
  $('fleetAction').value=build||!project.nodes.length?'build':'input'
  let data,plan
  function fields(){
    const mode=$('rateMode').value
    if(mode==='peak'){
      $('rateFields').innerHTML=note('Limite geométrico, com 0,1 kg/m², sem curvas, sobreposição ou pausas. J.O.O.N.A.S. até '+fmt(peak('j'))+' e R.O.N.I. até '+fmt(peak('r'))+' kg/min. A coleta real varia por setor.')
    }else if(mode==='away'){
      $('rateFields').innerHTML=note('J.O.O.N.A.S. à distância · 4,41 m²/s × 0,1 kg/m², até '+fmt(AWAY_J)+' kg/min. Não há taxa à distância confirmada para o R.O.N.I. Sem medição, ele continua no pico teórico.')+
        '<label>R.O.N.I. à distância · kg/min por unidade<input type="number" id="awayR" min="0.000001" max="1000000" step="any" inputmode="decimal" value="'+(f.mode==='away'?esc(f.rRate??''):'')+'" placeholder="Opcional · pico de 240 kg/min"></label>'
    }else if(mode==='unit'){
      $('rateFields').innerHTML='<div class="two">'+['j','r'].map(k=>field('measure'+k,ROBOTS[k].name+' · kg/min',f[k+'Rate']??'',1e6,'any',0.000001)).join('')+'</div>'+note('Use kg coletados ÷ minutos ÷ robôs do mesmo modelo, medidos sem acúmulo nos receptores.')
    }else{
      $('rateFields').innerHTML='<div class="two">'+field('measuredKg','Poeira recebida (kg)',f.kg??'',1e6,'any',0.000001)+field('minutes','Tempo (min)',f.minutes??'',1e6,'any',0.000001)+'</div>'+note('Meça toda a frota com saída livre. Para outra composição, repita o teste. A taxa das duas máquinas não pode ser deduzida de um único total.')
    }
  }
  function preview(){
    const build=$('fleetAction').value==='build',tier=+$('fleetTier').value
    $('fleetTarget').hidden=!build
    $('applyFleet').textContent=build?'Montar esta fábrica':'Aplicar frota'
    $('buildNote').innerHTML=''
    try{
      const mode=$('rateMode').value
      data={mode,j:+$('botsj').value,r:+$('botsr').value,receivers:+$('catchers').value}
      if(mode==='away'){
        $('awayR').disabled=!data.r
        if(data.r&&$('awayR').value)data.rRate=+$('awayR').value
      }
      if(mode==='unit')for(const k of ['j','r']){
        $('measure'+k).disabled=!data[k]
        if(data[k])data[k+'Rate']=+$('measure'+k).value
      }
      if(mode==='sample'){data.kg=+$('measuredKg').value;data.minutes=+$('minutes').value}
      const m=collection(data,BELTS[tier-1])
      $('forecast').innerHTML='<div class="summary">'+
        line(mode==='away'&&data.r&&!data.rRate?'À distância + pico RONI':modeName[mode],fmt(m.raw)+' kg/min')+
        line('Saída por receptor',fmt(m.per)+' kg/min')+
        line(mode==='peak'?'Receptores para o pico':'Receptores necessários',fmt(m.minimum))+
        line('Para a fábrica',fmt(m.available)+' kg/min')+'</div>'+
        (m.blocked>EPS?note((m.minimum-m.receivers===1?'Falta 1 receptor':'Faltam '+(m.minimum-m.receivers)+' receptores')+' para escoar mais '+fmt(m.blocked)+' kg/min.'):'')
      plan=null
      if(build){
        plan=sizeFleet($('fleetProduct').value,data,tier,project.bonus)
        const {totals:t}=solve(plan)
        $('buildNote').innerHTML=line('Máquinas de produção',fmt(t.machines))+
          line('Entradas da base',plan.nodes.at(-1).qty)+line('Bônus de venda','+'+project.bonus+'%')+line('Receita '+(['peak','away'].includes(mode)?'teórica':'prevista'),cash(t.revenue)+'/min')+
          note('A montagem atual fica em Meus projetos.')
      }
      $('applyFleet').disabled=false
    }catch(err){
      data=null;plan=null;$('forecast').textContent=err.message;$('applyFleet').disabled=true
    }
  }
  $('fleetForm').oninput=e=>{
    if(e.target===$('rateMode'))fields()
    if(e.target.id.startsWith('bots')&&$('measuredKg'))$('measuredKg').value=''
    preview()
  }
  $('autoCatch').onclick=()=>{$('catchers').value='';preview()}
  $('fleetForm').onsubmit=e=>{
    e.preventDefault();preview();if(!data)return
    if(plan){replace(plan);return}
    const tier=+$('fleetTier').value
    dialog.close()
    if(n)edit(()=>{n.fleet=data;project.mk=tier})
    else addNode('dust',null,null,{fleet:data,tier})
  }
  fields();preview()
}
function speedDialog(){
  const issues=result.transport.issues
  modal('Esteiras e entradas',`<form id="speedForm">
    <label>Nível padrão<select id="defaultTier">${options(project.mk)}</select></label>
    ${result.totals.robots?'<label class="toggle"><input id="freeze" type="checkbox" checked>Fixar os '+result.totals.receivers+' receptores atuais</label>':''}
    <label class="toggle"><input id="allTiers"  type="checkbox">Usar este nível também nos trechos personalizados</label>
    <div class="summary" id="beltPreview"></div>
    <button class="btn primary">Aplicar nível</button></form>
    <h3>Trechos atuais</h3>`+
    (result.links.length?result.links.map(e=>{
      const name=t=>t.type==='dust'&&t.fleet?'Frota':label(t)
      return `<button class="road ${e.blocked?'limited':''}" data-do="road:${edgeKey(e)}">
        ${art('belt')}<span><b>${name(node(e.from))} → ${name(node(e.to))}</b>
        <small>${e.lanes}× ${mk(e.tier)} · ${fmt(e.items)} / ${fmt(e.speed*e.lanes)} itens/min</small>
        ${e.blocked?'<em>Para destravar · '+e.minimum+' esteiras</em>':''}</span>${icon('right')}</button>`
    }).join(''):note('Conecte dois equipamentos para verificar a vazão.'))+
    (issues.length?button('layout','Ver gargalos e ajustar','balance','btn wide'):'')+
    note('Cada entrada recebe uma esteira final. O limite é por item. Um bloco de 2 kg ocupa o mesmo espaço que uma cápsula de 1 kg.'))
  const getPlan=()=>changeTier(project,+$('defaultTier').value,$('freeze')?.checked&&+$('defaultTier').value!==project.mk,$('allTiers').checked)
  const preview=()=>{
    try{
      const {totals:t,transport:g}=solve(getPlan())
      $('beltPreview').innerHTML=line('Saída prevista',fmt(t.sold)+' kg/min')+
        (t.robots?line('Receptores na montagem',fmt(t.receivers))+(t.held>EPS?line('Retida nos robôs',fmt(t.held)+' kg/min'):''):'')+
        line('Limites de transporte',g.issues.length)+
        line('Receita'+(t.peak?' teórica':''),cash(t.revenue)+'/min')
      $('speedForm').querySelector('button').disabled=false
    }catch(err){$('beltPreview').textContent=err.message;$('speedForm').querySelector('button').disabled=true}
  }
  $('speedForm').oninput=preview
  $('speedForm').onsubmit=e=>{e.preventDefault();const p=getPlan();dialog.close();edit(()=>project=p)}
  preview()
}
function dataDialog(){
  const source=(url,label)=>`<a target="_blank" rel="noopener noreferrer" href="${url}">${label} ↗</a>`
  modal('Valores do jogo',note('Referência 1.1.2 · conferência em 26/12/2026. Potência em plena carga, sem custo de energia. Valores de venda abaixo sem bônus.')+
    '<h3>Receitas de produção</h3>'+kinds.filter(isMachine).map(k=>{
      const t=T[k]
      const input=Object.entries(t.inputs).map(([type,qty])=>qty+' kg de '+T[type].name.toLowerCase()).join(' + ')
      return `<div class="datum">${art(k)}<div><b>${t.title} · ${t.seconds} s · ${t.kw} kW</b><small>${input} → ${t.batch} kg de ${t.name.toLowerCase()}</small></div></div>`
    }).join('')+
    note('Britadeira I e II representam as duas receitas da mesma britadeira. A fornalha consome 3 kg e entrega 2 kg.')+
    '<h3>Venda por kg · peso de cada item</h3>'+kinds.slice(0,-1).map(k=>line(T[k].name+' · '+T[k].weight+' kg',cash(T[k].price))).join('')+
    note('Contratos de mercado somam 6% por nível, até 18%. A bolsa lunar acrescenta 10 pontos percentuais, chegando a 28%.')+
    '<h3>Esteiras · itens por minuto</h3><div class="tierList">'+BELTS.map((v,i)=>line(mk(i+1),v)).join('')+'</div>'+
    '<h3>Coleta e armazenamento</h3>'+
    Object.values(ROBOTS).map(t=>line(t.name,fmt(t.width)+' m × '+fmt(t.speed)+' m/s · '+t.bin+' kg')).join('')+
    line('Receptor',RECEIVER.bin+' kg · 1 kg / '+fmt(RECEIVER.interval)+' s')+
    note('A largura multiplicada pela velocidade fornece a área nominal. O pico calcula essa área por minuto × '+fmt(MAX_DENSITY)+' kg/m², sem perdas. Nenhuma taxa fixa em kg/min foi confirmada para os dois robôs. Para a produção real, use uma medição do seu save.')+
    note('A saída do receptor usa o intervalo publicado pela Wikily, limitada por uma esteira padrão por receptor. Os cálculos usam médias contínuas com divisão ideal entre as máquinas. Não simulam posição, curvas, atrasos, estoque intermediário ou bloqueios causados pela distribuição física.')+
    note('Segundo plano com o jogo em execução · o J.O.O.N.A.S. varre 4,41 m²/s longe do jogador segundo a Wikily. Com o R.O.N.I. sem medição, usamos o pico nominal dele. Junções representam fluxo agregado do mesmo material. Divisores alternam as cápsulas igualmente entre as saídas e unificadores alternam as entradas, como no jogo; ramificar ou juntar sem junção explícita segue a mesma regra, com a divisão proporcional às esteiras paralelas de cada ramal.')+
    '<h3>Referências</h3><div class="sources refs">'+[
      ['https://steamcommunity.com/app/5335510/allnews/','Atualizações da Steam'],
      ['https://wikily.gg/moon-sweepers/materials','Pesos e receitas'],
      ['https://indiegameswikis.com/moon-sweepers/production/','Produção e preços'],
      ['https://wikily.gg/moon-sweepers/selling-and-income','Vendas e bônus'],
      ['https://indiegameswikis.com/moon-sweepers/robots/','Robôs e esteiras'],
      ['https://wikily.gg/moon-sweepers/joonas-robots/j-o-o-n-a-s','Poeira por área'],
      ['https://wikily.gg/moon-sweepers/machines/capsule-catcher','Receptores']
    ].map(a=>source(...a)).join('')+'</div>')
}
function upgradeLabel(u){
  if(u.kind==='lane')return '+1 esteira paralela em '+T[u.type].name.toLowerCase()+' ('+label(node(u.from))+' → '+label(node(u.to))+')'
  if(u.kind==='tier')return 'Subir o trecho de '+T[u.type].name.toLowerCase()+' para '+mk(u.tier)
  if(u.kind==='entry')return '+1 porta na estação'
  if(u.kind==='receiver')return '+1 receptor'
  return 'Subir todas as esteiras para '+mk(u.tier)
}
function transportSummary(){
  const {issues,freeRevenue,freeSold}=result.transport
  if(!issues.length)return ''
  const upgrades=bestUpgrades(project,result).slice(0,3)
  return '<h3>Gargalos de transporte</h3>'+issues.map(issue=>{
    if(typeof issue==='number'){
      const n=result.by[issue]
      return `<button class="alertRow" data-do="show:${n.id}">${icon('alert')}<span><b>Ponto de venda · ${mk(n.finalMk)}</b>${n.minimum} entradas necessárias para ${fmt(n.request)} itens/min. Há ${n.qty}.</span>${icon('right')}</button>`
    }
    const e=result.links.find(l=>edgeKey(l)===issue)
    return `<button class="alertRow" data-do="road:${issue}">${icon('alert')}<span><b>${T[e.type].name} · ${e.lanes}× ${mk(e.tier)}</b>${fmt(e.physical)} kg/min de capacidade para ${fmt(e.request)} kg/min. Use ${e.minimum} esteiras${e.bestTier?' ou '+mk(e.bestTier):''}.</span>${icon('right')}</button>`
  }).join('')+note('Ampliando um upgrade físico por vez, a simulação permite '+fmt(freeSold)+' kg/min vendidos e '+cash(freeRevenue)+'/min. ')+
    (upgrades.length?'<h3>Melhor próximo upgrade</h3>'+upgrades.map(u=>line(upgradeLabel(u),'+'+cash(u.gain)+'/min')).join('')+note('Ganho bruto de receita de cada mudança isolada, sem custo de construção.'):'' )+
    button('belt','Ajustar esteiras e entradas','relieve','btn primary wide')
}
function fixTransport(){
  try{
    const q=removeBottlenecks(project,result)
    dialog.close()
    edit(()=>project=q)
  }catch(err){modal('Divida a montagem',note(err.message))}
}

// Preços Standard (2x a base) da 1.1.2; comprimento de esteira fica fora.
const PRICES={sand:1000,stone:2000,gravel:5000,refined:5000,glass:8000,panel:12000,j:40000,r:120000,receiver:6000}
function buildCost(){
  let total=0
  for(const n of Object.values(result.by)){
    if(n.fleet)total+=n.fleet.j*PRICES.j+n.fleet.r*PRICES.r+n.fleetData.receivers*PRICES.receiver
    else if(junction(n))total+=n.qty*(Math.max(n.ins.length,n.outs.length)>2?40:20)
    else if(PRICES[n.type])total+=n.qty*PRICES[n.type]
  }
  return total
}
function energyLines(){
  const kw=result.totals.kw
  if(!kw)return ''
  const panels=Math.ceil(kw*2.2/16),batteries=Math.max(1,Math.ceil(kw/40))
  return line('Energia dia e noite','≈ '+panels+' Solar Tracker + '+batteries+' bateria(s)')+
    note('Estimativa: geração de 2,2× o consumo para carregar de dia e rodar à noite, bateria de 20 kWh por ~40 kW. Sem energia suficiente as máquinas desaceleram.')
}
function inventory(){
  const t=result.totals,rows=[]
  function row(image,name,qty,sub,act){
    if(!qty)return
    rows.push(`<button class="road" data-do="${act}">${['split','merge'].includes(image)?junctionArt(image):art(image)}<span><b>${name}</b><small>${sub}</small></span><strong>×${fmt(qty)}</strong></button>`)
  }
  for(const n of Object.values(result.by)){
    if(n.fleet){
      for(const k of ['j','r'])row(ROBOTS[k].art,ROBOTS[k].name,n.fleet[k],mixed(n.fleet)&&k==='r'?'Pico teórico':modeName[n.fleet.mode],'fleet:'+n.id)
      row('catcher','Receptor',n.fleetData.receivers,fmt(n.fleetData.per)+' kg/min por saída · '+mk(project.mk),'fleet:'+n.id)
    }else if(junction(n))row(n.type,label(n),n.qty,T[n.material].name+' · '+fmt(n.output)+' kg/min','show:'+n.id)
    else row(n.type,T[n.type].title,n.type==='dust'?1:n.qty,n.type==='sale'?fmt(n.items)+' itens/min · '+mk(n.finalMk):fmt(n.output)+' kg/min · '+T[n.type].name,'show:'+n.id)
  }
  modal('Lista de montagem',line('Robôs e receptores',fmt(t.robots)+' + '+fmt(t.receivers))+
    line('Máquinas de produção',fmt(t.machines))+line('Esteiras entre grupos',fmt(t.lanes))+(t.junctions?line('Junções',t.junctions):'')+
    line('Entradas da base',fmt(project.nodes.reduce((s,n)=>s+(n.type==='sale'?n.qty:0),0)))+line('Custo de construção estimado',cash(buildCost()))+energyLines()+
    '<h3>Equipamentos</h3>'+rows.join('')+'<h3>Ligações</h3>'+
    result.links.map(e=>`<button class="road ${e.blocked?'limited':''}" data-do="road:${edgeKey(e)}">${art('belt')}<span><b>${T[e.type].name} → ${label(node(e.to))}</b><small>${mk(e.tier)} · ${fmt(e.items)} itens/min</small></span><strong>×${e.lanes}</strong></button>`).join('')+
    note('As quantidades de esteiras indicam linhas paralelas entre grupos. A divisão entre máquinas e o comprimento de cada trecho dependem do seu terreno.')+button('help','Valores e fontes','data','btn wide'))
}

function sizeDialog(key='refined',mode='dust',amount=Math.ceil(result.totals.dust)||300){
  modal('Dimensionar uma linha',`<form id="sizing">
    <label>Produto para venda<select id="product">${kinds.slice(0,-1).map(t=>`<option value="${t}" ${t===key?'selected':''}>${T[t].name}</option>`).join('')}</select></label>
    <label>Calcular a partir de<select id="basis"><option value="dust">Poeira disponível (kg/min)</option><option value="output">Saída desejada (kg/min)</option><option value="machines">Quantidade de máquinas finais</option></select></label>
    ${field('amount','Quantidade',amount,1000000)}
    <label>Esteira da linha<select id="sizingTier">${options(project.mk)}</select></label>
    <div id="estimate"></div>
    <button id="generate" class="btn primary">Montar esta linha</button></form>`+
    note('O projeto atual fica em Meus projetos. As quantidades são arredondadas para cima e podem deixar capacidade livre.'))
  $('basis').value=mode
  let plan
  function preview(){
    const k=$('product').value
    const machineOption=$('basis').lastElementChild
    machineOption.disabled=!isMachine(k)
    machineOption.textContent=isMachine(k)?'Máquinas finais · '+T[k].title:'Quantidade de máquinas finais'
    if(!isMachine(k)&&$('basis').value==='machines')$('basis').value='dust'
    try{
      plan=sizeLine(k,+$('amount').value,$('basis').value,+$('sizingTier').value,project.bonus)
      const {totals}=solve(plan)
      $('estimate').innerHTML='<div class="summary">'+line('Poeira necessária',fmt(totals.dust)+' kg/min')+
        line('Saída de '+T[k].name.toLowerCase(),fmt(totals.sold)+' kg/min')+
        line('Receita por minuto',cash(totals.revenue))+'</div>'+
        '<h3>Equipamentos · '+mk(plan.mk)+'</h3>'+
        plan.nodes.slice(1).map(n=>line(n.type==='sale'?'Entradas da base':junction(n)?label(n)+' · '+T[n.material].name:T[n.type].title,fmt(n.qty))).join('')+
        line('Esteiras entre grupos',fmt(plan.edges.reduce((s,e)=>s+e.lanes,0)))+
        (totals.spare>EPS?note('Sobram '+fmt(totals.spare)+' kg/min devido ao arredondamento da entrada de poeira.'):'')
      $('generate').disabled=false
    }catch(err){
      plan=null;$('estimate').textContent=err.message;$('generate').disabled=true
    }
  }
  $('sizing').oninput=preview
  $('sizing').onsubmit=e=>{e.preventDefault();if(plan)replace(plan)}
  preview()
}

function models(){
  modal('Modelos de fábrica',button('layout','Dimensionar pela frota','fleetBuild','btn wide')+button('settings','Dimensionar pela coleta ou pelas máquinas','size','btn primary wide')+note('Ao abrir outra linha, a atual fica em Meus projetos.')+
   '<div class="modelList">'+Object.entries(templates).map(([key,name])=>{
     const t=solve({...preset(key),mk:project.mk,bonus:project.bonus}).totals
     return `<button data-do="model:${key}">${key==='empty'?icon('plus'):art(key)}<span><b>${name}</b><small>${key==='empty'?'Começar do zero':fmt(t.dust)+' kg/min de poeira · '+fmt(t.sold)+' kg/min vendidos'}</small></span>${icon('right')}</button>`
   }).join('')+'</div>')
}
function historyPanel(){
  if(trace.length<2)return ''
  const metrics=['Coleta','Venda','Potência','Receita'],units=[' kg/min',' kg/min',' kW','/min']
  const rows=metrics.map((name,i)=>{
    const change=trace.at(-1)[i]-trace.at(-2)[i]
    const suffix=Math.abs(change)<EPS?'Sem alteração':(change>0?'+':'−')+(i===3?cash:fmt)(Math.abs(change))+units[i]
    return `<div class="change"><span>${name}</span>${spark(i)||'<span></span>'}<b>${suffix}</b></div>`
  })
  return '<h3>Última alteração</h3>'+rows.join('')+note('Os gráficos mostram os últimos '+trace.length+' resultados deste projeto na sessão.')
}
function balance(){
  const t=result.totals,alerts=diagnose()
  const loss=Math.max(0,t.dust-t.sold-t.spare)
  const manual=result.links.filter(e=>e.cap!=null)
  modal('Balanço da fábrica',transportSummary()+
    (manual.length?'<h3>Limites manuais</h3>'+manual.map(e=>button('lock',T[e.type].name+' · '+fmt(e.cap)+' kg/min'+(e.manual?' · ativo':''),'road:'+edgeKey(e),'btn wide')).join(''):'')+
    (t.robots?line('Robôs / receptores',t.robots+' / '+t.receivers)+line(hybrid()?'À distância + pico RONI':t.away?'Coleta à distância':t.peak?'Coleta no pico teórico':'Coleta total',fmt(t.raw)+' kg/min')+line('Retida antes da entrada',fmt(t.held)+' kg/min'):'')+
    line('Entregue pelos receptores e entradas',fmt(t.dust)+' kg/min')+line('Poeira usada',fmt(t.processed)+' kg/min')+line('Perda na fornalha',fmt(loss)+' kg/min')+
    line('Material sem destino',fmt(t.spare)+' kg/min')+line('Material vendido',fmt(t.sold)+' kg/min')+
    line('Máquinas de produção',t.machines)+line('Potência instalada',fmt(t.kw)+' kW')+
    line('Receita por minuto',cash(t.revenue))+line('Receita por hora',cash(t.revenue*60))+line('Perda por transporte / min',cash(t.lostRevenue))+
    line('Custo de construção estimado',cash(buildCost()))+(t.revenue>EPS?line('Payback bruto',fmt(buildCost()/t.revenue/60)+' h de venda'):'')+energyLines()+
    historyPanel()+note('A perda por transporte é a diferença de receita ao liberar apenas as esteiras e entradas da base. Receptores e limites manuais permanecem iguais.')+
    '<h3>Diagnóstico</h3>'+(alerts.length?alerts.map(([id,msg])=>`<button class="alertRow" data-do="show:${id}">${icon('alert')}<span><b>${label(node(id))}</b>${msg}</span>${icon('right')}</button>`).join(''):note(result.transport.issues.length?'Veja os limites de transporte acima.':manual.some(e=>e.manual)?'O limite manual controla a vazão. Toque nele acima para ajustar.':project.nodes.length?'Toda a coleta disponível chega à venda ou é consumida nas receitas. Capacidade livre por arredondamento é normal.':'Adicione equipamentos para começar.'))+
    note('Valores em regime contínuo. Custo estimado nos preços Standard, sem comprimento de esteiras nem Belt Motors; payback é bruto, sem eletricidade.')+
    button('grid','Lista de montagem','inventory','btn wide')+button('settings','Configurar simulação','settings','btn wide'))
}
function settings(){
  modal('Configurar simulação',`<form id="options"><label>Nível das esteiras<select id="tier">${BELTS.map((rate,i)=>`<option value="${i+1}" ${project.mk===i+1?'selected':''}>${mk(i+1)} · ${rate} itens/min</option>`).join('')}</select></label>
    ${result.totals.robots?'<label class="toggle"><input type="checkbox" id="holdTier" checked>Se mudar de nível, manter os receptores atuais</label>':''}
    <label>Bônus de venda<select id="bonus">${bonuses.map((rate,i)=>`<option value="${rate}" ${project.bonus===rate?'selected':''}>${['Sem bônus','Market Contracts I','Market Contracts II','Market Contracts III','Contratos III + Lunar Exchange'][i]} · +${rate}%</option>`).join('')}</select></label>
    <label class="toggle"><input type="checkbox" id="motion" ${stage.classList.contains('static')?'':'checked'}>Animar o fluxo de materiais</label>
    <button class="btn primary wide">Aplicar ajustes</button></form>
    <h3>Valores de venda por kg</h3><div id="prices"></div>`+note('Receitas de referência do Moon Sweepers 1.1.2. A venda por kg já considera o bônus selecionado. Comprar Belt Motors desbloqueia o nível; cada trecho pode ser atualizado individualmente, como no jogo. O nível padrão vale para os receptores e as ligações sem personalização.')+
    button('help','Conferir valores do jogo','data','btn wide')+'<br><br>'+
    '<div class="sources"><a target="_blank" rel="noopener" href="https://wikily.gg/moon-sweepers/materials">Materiais e receitas ↗</a><a target="_blank" rel="noopener" href="https://wikily.gg/moon-sweepers/selling-and-income">Vendas e bônus ↗</a></div>')
  const prices=()=>$('prices').innerHTML=kinds.slice(0,-1).map(k=>line(T[k].name+' · '+T[k].weight+' kg/un.',cash(T[k].price*(1+$('bonus').value/100)))).join('')
  prices();$('bonus').onchange=prices
  $('options').onsubmit=e=>{
    e.preventDefault()
    stage.classList.toggle('static',!$('motion').checked)
    try{localStorage.setItem(storage+'.motion',$('motion').checked?'on':'off')}catch{}
    edit(()=>{project=changeTier(project,+$('tier').value,$('holdTier')?.checked&&+$('tier').value!==project.mk);project.bonus=+$('bonus').value})
    dialog.close()
  }
}
function help(){
  modal('Como usar o Moonflow',`<div class="guide">
    <b>Coleta e esteiras</b><p>Em Frota, informe os robôs, o método e os receptores. Aplique apenas à entrada ou monte a fábrica para o produto escolhido. O pico teórico é um limite de área, sujeito à densidade de poeira. Um toque na ligação permite alterar a esteira daquele trecho. Vermelho indica onde ampliar o transporte, amarelo indica 100% de uso. A lista de montagem mostra todas as quantidades.</p>
    <b>1. Monte a linha</b><p>Arraste um equipamento para o mapa ou toque para adicionar. Cada bloco pode agrupar várias máquinas. Use − e + ou toque no bloco para digitar uma quantidade.</p>
    <b>2. Conecte as portas</b><p>Arraste do conector de saída para a entrada de outra máquina. Também dá para tocar em um conector e depois no destino iluminado. A prensa usa areia e poeira. A fornalha usa areia e pedra.</p>
    <b>3. Ajuste o consumo</b><p>Abra cada grupo para ver a entrada real, a demanda e quanto falta. Toque na vazão de uma ligação para mudar o nível daquele trecho ou adicionar esteiras paralelas.</p>
    <b>4. Acompanhe a venda</b><p>Somente os materiais que chegam aos pontos de venda geram receita, uma esteira por porta da estação. Ramificar divide igualmente entre os ramais e juntar alterna as entradas, como no jogo; para mudar uma proporção, mude o número de esteiras paralelas de cada ramal ou monte uma árvore de divisores.</p>
    <b>5. Planeje e salve</b><p>Use Planejar para comparar os sete produtos, redimensionar e testar expansões. O nome da fábrica abre Meus projetos. O gráfico de cada indicador acompanha as últimas alterações desta sessão. O botão de seleção permite marcar um conjunto e duplicar suas ligações internas.</p>
    <b>6. Construa ramais</b><p>Arraste um divisor ou unificador da paleta e solte sobre uma esteira, ou arraste uma ligação e solte sobre outra esteira para criar a junção no meio dela. Também dá para inserir pelo inspetor da esteira. Os ramais admitem até três ligações do mesmo material; divisor de duas saídas divide ao meio e o de três, em terços.</p>
    <b>7. Navegue</b><p>Arraste o fundo para mover o mapa. Use a roda do mouse ou dois dedos para o zoom. A tecla F enquadra tudo, Esc fecha a seleção e Ctrl Z desfaz. As posições em telas verticais e horizontais são independentes.</p></div>`+
    note('Simulador independente para Moon Sweepers 1.1.2. Calcula médias contínuas, sem atrasos nem estoques; custos de construção são estimados no balanço, sem o comprimento das esteiras. A potência indica o consumo com as máquinas em plena carga. Os dados ficam no seu navegador.')+
    button('settings','Configurações e fontes','settings','btn wide'))
}
function projectMenu(){
  modal('Meus projetos',`<form id="nameForm"><label>Nome do projeto<input required id="name" maxlength="70" value="${esc(project.name)}"></label><button class="btn primary wide">Salvar nome</button></form>`+
    note(stored?'As alterações são salvas automaticamente neste navegador. Exporte uma cópia antes de limpar os dados do site.':'O salvamento local está indisponível. Exporte uma cópia para guardar seu projeto.')+
    button('copy','Salvar uma cópia','snapshot','btn wide')+button('plus','Novo projeto','model:empty','btn primary wide')+
    '<h3>Projetos guardados neste navegador</h3>'+(
      copies().map(({id,time,p})=>`<div class="archive"><button class="road" data-do="open:${id}">${icon('layout')}<span><b>${esc(p.name)}</b><small>${new Date(time).toLocaleString('pt-BR')} · ${p.nodes.length} grupos</small></span>${icon('right')}</button>${button('trash','Remover cópia','forget:'+id)}</div>`).join('')||note('Aqui ficam suas cópias e os projetos anteriores ao trocar de montagem.'))+button('download','Exportar projeto (.json)','export','btn wide')+button('upload','Importar projeto','import','btn wide')+button('help','Como usar','help','btn wide'))
  $('nameForm').onsubmit=e=>{
    e.preventDefault()
    const name=$('name').value.trim()
    if(!name)return
    edit(()=>project.name=name);dialog.close()
  }
}
function share(){
  const url=new URL('/moon/',location.origin)
  url.hash='m1='+encodeProject(project)
  modal('Compartilhar projeto',note('O link abre uma cópia da sua fábrica com os equipamentos, ligações e configurações atuais.')+
   `<input readonly id="shareUrl" aria-label="Link de compartilhamento" value="${esc(url.href)}">`+
   button('copy','Copiar link','copy','btn primary wide')+button('download','Exportar projeto (.json)','export','btn wide'))
}
function incoming(){
  if(location.hash==='#frota'){fleetDialog(null,true);history.replaceState(null,'',location.pathname);return}
  if(!location.hash.startsWith('#m1='))return
  try{
    const p=decodeProject(location.hash.slice(4))
    const name=p.name
    if(stored&&localStorage.getItem(storage)&&encodeProject(p)!==encodeProject(project)){
      modal('Abrir projeto compartilhado?',note('“'+esc(name)+'” será aberto como um projeto separado. Sua fábrica atual fica em Meus projetos.')+button('download','Exportar fábrica atual','export','btn wide')+'<button id="acceptLink" class="btn primary wide">Abrir cópia</button>')
      $('acceptLink').onclick=()=>replace(p)
    }else replace(p)
  }catch{notify('Não foi possível abrir este link.')}
  history.replaceState(null,'',location.pathname)
}
function download(){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}))
  a.download=(project.name.replace(/[^a-zA-Z0-9À-ÿ_-]+/g,'-')||'Moonflow')+'.json'
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
$('file').onchange=async e=>{
  const f=e.target.files[0];if(!f)return
  dialog.close()
  try{
    if(f.size>150000)throw Error()
    replace(JSON.parse(await f.text()))
  }catch{notify('Arquivo inválido. Selecione um projeto do Moonflow.')}
  e.target.value=''
}
dialog.onclick=async e=>{
  if(e.target===dialog){
    const r=dialog.getBoundingClientRect()
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()
  }
  const a=e.target.closest('[data-do]')?.dataset.do
  if(!a)return
  if(a==='close')dialog.close()
  if(a==='snapshot'){
    try{archiveCopy(project,true);projectMenu()}catch{notify('Sem espaço disponível. Exporte o projeto.')}
  }
  if(a.startsWith('open:')){
    const entry=copies().find(c=>c.id===a.slice(5))
    if(entry)replace(entry.p,entry.id)
  }
  if(a.startsWith('forget:')){
    const id=a.slice(7)
    modal('Remover esta cópia?',note('Isso remove apenas a versão guardada. A fábrica aberta será mantida.')+button('trash','Remover cópia','confirm:'+id,'btn danger wide')+button('left','Voltar','projects','btn wide'))
  }
  if(a.startsWith('confirm:')){try{forget(a.slice(8))}catch{}projectMenu()}
  if(a==='projects')projectMenu()
  if(a==='duplicateGroup'){
    try{
      const q=duplicate(project,picked,+$('copies').value)
      dialog.close();picked=null;edit(()=>project=q,true)
    }catch(err){$('copyError').textContent=err.message}
  }
  if(a==='export')download()
  if(a==='import')$('file').click()
  if(a==='settings')settings()
  if(a==='size')sizeDialog()
  if(a==='help')help()
  if(a==='inventory')inventory()
  if(a==='fleetBuild')fleetDialog(null,true)
  if(a==='balance')balance()
  if(a==='relieve')fixTransport()
  if(a==='data')dataDialog()
  if(a.startsWith('fleet:'))fleetDialog(node(a.slice(6)))
  if(a.startsWith('road:')){dialog.close();select(a.slice(5))}
  if(a.startsWith('show:')){dialog.close();select(+a.split(':')[1])}
  if(a.startsWith('model:')){
    const p=preset(a.split(':')[1])
    p.mk=project.mk;p.bonus=project.bonus
    replace(p)
  }
  if(a==='copy'){
    const input=$('shareUrl')
    input.select()
    try{await navigator.clipboard.writeText(input.value)}
    catch{if(!document.execCommand('copy')){input.focus();input.select();return}}
    dialog.close();notify('Link copiado')
  }
}

// The two independent layouts share one graph. Preserve links and limits on rearrange.
function arrange(){
  const cols=portrait?2:Math.max(3,Math.ceil(Math.sqrt(project.nodes.length*1.2)))
  const template=kinds.slice(0,-1).find(k=>{
    const p=preset(k)
    return p.nodes.length===project.nodes.length&&p.nodes.every(n=>node(n.id)?.type===n.type)
  })
  const order=[],todo=project.nodes.slice()
  while(todo.length){
    const i=todo.findIndex(n=>!project.edges.some(e=>e.to===n.id&&todo.some(o=>o.id===e.from)))
    order.push(todo.splice(Math.max(0,i),1)[0])
  }
  selected=wire=null
  edit(()=>{
    order.forEach((n,i)=>{
      const row=Math.floor(i/cols),rev=row%2===1
      const model=template?preset(template).nodes.find(v=>v.id===n.id):null
      const coord=model?pos(model):{x:(rev?cols-1-i%cols:i%cols)*(portrait?340:358),y:row*(portrait?282:302),rev}
      locate(n,coord.x,coord.y)
      if(portrait)n.mrev=coord.rev;else n.rev=coord.rev
    })
  },true)
}
function hideMenu(){document.body.classList.remove('menu')}
const clamp=v=>Math.max(-49500,Math.min(49500,Math.round(v)))
const pointers=new Map()
const coords=e=>({x:e.clientX,y:e.clientY})
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
function pinch(){
  const [a,b]=[...pointers.values()]
  const r=stage.getBoundingClientRect()
  return {x:(a.x+b.x)/2-r.left,y:(a.y+b.y)/2-r.top,d:Math.max(1,distance(a,b))}
}
function resetDrag(cancel=false){
  if(drag?.kind==='node'){
    const n=node(drag.id)
    if(n&&cancel&&drag.moved){locate(n,drag.a.x,drag.a.y);render()}
    card(drag.id)?.classList.remove('moving')
  }
  if(drag?.kind==='wire'&&cancel)cancelWire()
  $('guides').innerHTML='';drag?.ghost?.remove();stage.classList.remove('panning')
  document.body.classList.remove('dragging')
  drag=null
}
function startPointer(e){
  if(dialog.open||e.button!==0||e.target.closest('#inspector,#mini,#pickBar,.mapTools,.overlay,.tools,.bottomRight,#add,#empty,#linkHint'))return
  const tile=e.target.closest('.tile')
  if(!stage.contains(e.target)&&!tile){if(document.body.classList.contains('menu')&&!$('sidebar').contains(e.target))hideMenu();return}
  const el=e.target.closest('.node'),id=+(el?.dataset.node),port=e.target.closest('[data-port]')?.dataset.port,edge=e.target.closest('[data-edge]')
  if(picked&&el){e.preventDefault();togglePick(id);return}
  if(e.target.closest('button')&&!tile&&!port&&!wire)return
  if(!tile&&document.body.classList.contains('menu')){hideMenu();return}
  if(!tile)pointers.set(e.pointerId,coords(e))
  if(pointers.size>1){
    resetDrag(true);cancelWire()
    const p=pinch()
    drag={kind:'pinch',p,z:scale,anchor:world(p.x,p.y)}
    return
  }
  if(drag)return
  const start={pointer:e.pointerId,start:coords(e),moved:false}
  if(tile)drag={...start,kind:'tile',type:tile.dataset.type}
  else if(wire&&el){drag={...start,kind:'target',id,port}}
  else if(port){
    preInspect=null;select(null);wire={id,port};highlight()
    drag={...start,kind:'wire'}
  }else if(el){
    drag={...start,kind:'node',id,a:{...pos(node(id))},before:JSON.stringify(project)}
  }else if(edge)drag={...start,kind:'edge',key:edge.dataset.edge}
  else drag={...start,kind:'pan',tx,ty}
}
function movePointer(e){
  if(!drag)return
  if(pointers.has(e.pointerId))pointers.set(e.pointerId,coords(e))
  if(drag.kind==='pinch'){
    if(pointers.size<2)return
    const p=pinch()
    scale=Math.max(.06,Math.min(2.7,drag.z*p.d/drag.p.d))
    tx=p.x-scale*drag.anchor.x;ty=p.y-scale*drag.anchor.y;autoFit=false;transform();return
  }
  if(e.pointerId!==drag.pointer)return
  if(!drag.moved&&distance(drag.start,coords(e))<5)return
  const dx=e.clientX-drag.start.x,dy=e.clientY-drag.start.y
  drag.moved=true
  if(drag.kind==='pan'){
    preInspect=null;stage.classList.add('panning');tx=drag.tx+dx;ty=drag.ty+dy;autoFit=false;transform()
  }
  if(drag.kind==='tile'){
    if(!drag.ghost){
      const ghost=document.createElement('div')
      ghost.className='ghost';ghost.innerHTML=(junction(drag)?junctionArt(drag.type):art(drag.type))+'<b>'+label(drag)+'</b>'
      document.body.append(ghost);drag.ghost=ghost
      document.body.classList.add('dragging')
    }
    drag.ghost.style.left=e.clientX+'px';drag.ghost.style.top=e.clientY+'px'
  }
  if(drag.kind==='node'){
    const n=node(drag.id),el=card(n.id)
    const aligned=guides(clamp(drag.a.x+dx/scale),clamp(drag.a.y+dy/scale),project.nodes.filter(v=>v.id!==n.id).map(pos),scale)
    const {x,y}=aligned
    $('guides').innerHTML=(aligned.gx!=null?`<i style="left:${x+W/2}px"></i>`:'')+(aligned.gy!=null?`<i class="horizontal" style="top:${y+H/2}px"></i>`:'')
    locate(n,x,y);el.style.left=x+'px';el.style.top=y+'px';el.classList.add('moving')
    autoFit=false
    for(const v of project.nodes){
      const root=card(v.id)
      for(const pin of all('.port',root)){
        const k=pin.dataset.port
        const c=point(v,k==='out',k==='out'?material(v):k==='sale'?undefined:k)
        pin.className='port '+(!c.dir?'vertical':c.dir===1?'east':'west')
        pin.style.top=c.y-pos(v).y+'px';pin.style.left=c.dir?'':c.x-pos(v).x-16+'px'
      }
    }
    drawLinks()
  }
  if(drag.kind==='wire'&&wire){
    const p=local(e)
    const cursor=world(p.x,p.y)
    let target=null,closest=36/scale
    for(const dst of project.nodes)if(pair(dst)){
      const out=wire.port!=='out',type=out?material(dst):dst.type==='sale'?undefined:material(node(wire.id))
      const pin=point(dst,out,type),distance=Math.hypot(pin.x-cursor.x,pin.y-cursor.y)
      if(distance<closest){closest=distance;target={id:dst.id,port:out?'out':type||'sale',...pin}}
    }
    drag.snap=target;drawLinks(target||cursor)
  }
}
function endPointer(e){
  pointers.delete(e.pointerId)
  if(!drag)return
  if(drag.kind==='pinch'){if(pointers.size<2)resetDrag();return}
  if(drag.pointer!==e.pointerId)return
  const d=drag
  resetDrag(e.type==='pointercancel')
  if(e.type==='pointercancel')return
  const p=local(e)
  if(d.kind==='tile'){
    const hitEdge=d.moved&&['split','merge'].includes(d.type)?document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-edge]'):null
    if(hitEdge){
      try{
        const q=insertJunction(project,hitEdge.dataset.edge,d.type)
        edit(()=>{project=q;selected=null},true)
        select(q.nodes.at(-1).id)
      }catch(err){notify(err.message)}
    }
    else if(!d.moved)addNode(d.type)
    else if(p.x>=0&&p.y>=0&&p.x<=stage.clientWidth&&p.y<=stage.clientHeight){
      const margin=H/2*scale+8,side=W/2*scale+10
      const drop=world(Math.max(side,Math.min(p.x,stage.clientWidth-side)),Math.max(margin,Math.min(p.y,stage.clientHeight-margin)))
      addNode(d.type,drop)
    }
  }
  if(d.kind==='node'){
    if(d.moved){
      const current=node(d.id),a=pos(current),p=place(a.x,a.y,d.id)
      const changed=p.x!==a.x||p.y!==a.y
      locate(current,p.x,p.y);remember(d.before);render()
      if(changed)frame()
    }
    else select(d.id)
  }
  if(d.kind==='wire'&&d.moved){
    const hit=document.elementFromPoint(e.clientX,e.clientY)
    const dest=hit?.closest('.node')
    if(d.snap)finishWire(node(d.snap.id),d.snap.port)
    else if(dest)finishWire(node(dest.dataset.node),hit.closest('[data-port]')?.dataset.port)
    else if(hit?.closest('[data-edge]'))connectToEdge(hit.closest('[data-edge]').dataset.edge)
    else cancelWire()
  }
  if(d.kind==='target')finishWire(node(d.id),d.port)
  if(d.kind==='edge'&&!d.moved){if(wire)connectToEdge(d.key);else select(d.key)}
  if(d.kind==='pan'&&!d.moved){cancelWire();select(null)}
}
document.addEventListener('pointerdown',startPointer)
window.addEventListener('pointermove',movePointer)
window.addEventListener('pointerup',endPointer)
window.addEventListener('pointercancel',endPointer)
window.addEventListener('blur',()=>{pointers.clear();resetDrag(true)})
stage.addEventListener('wheel',e=>{
  if(inspector.contains(e.target))return
  e.preventDefault()
  const p=local(e)
  zoomTo(scale*Math.exp(-Math.max(-220,Math.min(e.deltaY,220))*.0016),p.x,p.y)
},{passive:false})
$('stations').onclick=e=>{
  const el=e.target.closest('.node')
  if(!el||picked)return
  const n=node(el.dataset.node),action=e.target.closest('[data-do]')?.dataset.do
  const port=e.target.closest('[data-port]')?.dataset.port
  if(port&&e.detail===0){
    if(wire)finishWire(n,port)
    else{select(null);wire={id:n.id,port};highlight()}
  }
  if(action==='dec'&&n.qty>1)changeQty(n,n.qty-1)
  if(action==='fleet')fleetDialog(n)
  if(n.fleet&&/^(add|remove)-[jrc]$/.test(action))adjustFleet(n,action.at(-1),action.startsWith('add')?1:-1)
  if(action==='inc')changeQty(n,n.qty+1)
  if(action==='inspect')select(n.id)
}
$('palette').onclick=e=>{
  const tile=e.target.closest('.tile')
  if(!e.detail&&tile)addNode(tile.dataset.type)
}
document.addEventListener('keydown',e=>{
  if(dialog.open||e.target.closest('input,select,textarea'))return
  if(e.key==='Escape'&&picked){beginPick(null);return}
  if(e.key==='Escape'){if(document.body.classList.contains('focus'))focusMode();resetDrag(true);hideMenu();cancelWire();select(null);return}
  if(drag)return
  const ctrl=e.ctrlKey||e.metaKey,key=e.key.toLowerCase()
  if(ctrl&&(key==='z'||key==='y')){
    e.preventDefault()
    if(key==='y'||e.shiftKey)travel(forwards,backwards);else travel(backwards,forwards)
  }else if(!ctrl&&key==='f'){select(null);frame()}
  else if((key==='delete'||key==='backspace')&&selected!==null){e.preventDefault();remove(selected)}
  else if(key==='enter'&&e.target.matches('.node'))select(+e.target.dataset.node)
  else if(key==='enter'&&e.target.matches('.edge'))select(e.target.dataset.edge)
})
$('help').onclick=()=>{hideMenu();help()}
$('mobileHelp').onclick=help
$('share').onclick=share
$('project').onclick=projectMenu
$('balance').onclick=balance
$('stats').onclick=balance
$('config').onclick=settings
$('speed').onclick=speedDialog
$('fleet').onclick=()=>fleetDialog()
$('inventory').onclick=inventory
$('arrange').onclick=arrange
$('models').onclick=models
$('start').onclick=()=>addNode('dust')
$('minus').onclick=()=>zoomTo(scale/1.2)
$('plus').onclick=()=>zoomTo(scale*1.2)
$('fit').onclick=()=>{select(null);frame()}
$('zoom').onclick=()=>zoomTo(1)
$('undo').onclick=()=>travel(backwards,forwards)
$('redo').onclick=()=>travel(forwards,backwards)
$('add').onclick=()=>{if(!wire)select(null);document.body.classList.toggle('menu')}
$('collapse').onclick=()=>{hideMenu();if(innerWidth>800&&innerHeight>530&&!document.body.classList.contains('focus'))document.body.classList.add('narrow')}
$('expand').onclick=()=>document.body.classList.remove('narrow')
$('linkHint').onclick=cancelWire
function focusMode(){
  const on=document.body.classList.toggle('focus')
  $('full').setAttribute('aria-pressed',on)
  $('full').title=on?'Sair da construção':'Tela cheia de construção'
  hideMenu()
  if(!on&&document.fullscreenElement)document.exitFullscreen?.().catch(()=>{})
  else if(on&&document.documentElement.requestFullscreen)document.documentElement.requestFullscreen().catch(()=>{})
  requestAnimationFrame(frame)
}
$('full').onclick=focusMode
document.addEventListener('fullscreenchange',()=>{
  if(!document.fullscreenElement&&document.body.classList.contains('focus'))focusMode()
})
function selectionBar(){
  $('pickBar').hidden=!picked
  stage.classList.toggle('picking',!!picked)
  $('pick').setAttribute('aria-pressed',!!picked)
  if(!picked)return
  $('pickCount').textContent=picked.size?picked.size+(picked.size===1?' marcado':' marcados'):'Toque nos grupos'
  $('copyPick').disabled=!picked.size
  focusChain(project,null,picked)
}
function beginPick(ids){
  select(null);picked=ids;selectionBar();focusChain(project,null,picked)
}
function togglePick(id){
  if(picked.has(id))picked.delete(id);else picked.add(id)
  selectionBar()
}
$('pick').onclick=()=>beginPick(picked?null:new Set())
$('cancelPick').onclick=()=>beginPick(null)
$('allPick').onclick=()=>beginPick(new Set(project.nodes.map(n=>n.id)))
$('copyPick').onclick=()=>{
  const rows=project.edges.filter(e=>picked.has(e.from)&&picked.has(e.to))
  modal('Duplicar módulo',line('Grupos',picked.size)+line('Ligações internas',rows.length)+
    note('Cada cópia inclui as máquinas, os robôs, os receptores e as esteiras entre os grupos escolhidos. Ligações com grupos externos ficam de fora.')+
    field('copies','Quantas cópias?',1,79)+'<p id="copyError" role="alert"></p>'+button('copy','Duplicar módulo','duplicateGroup','btn primary wide'))
}
$('plan').onclick=()=>lab()
$('summaryStrip').onclick=balance
$('collapseStats').onclick=()=>{
  const on=document.body.classList.toggle('hideStats')
  $('collapseStats').setAttribute('aria-expanded',!on)
  $('collapseStats').title=on?'Mostrar indicadores':'Recolher indicadores'
}
let swipe=null,lastSwipe=-Infinity
inspector.addEventListener('pointerdown',e=>{
  if(!e.target.closest('.sheetHandle'))return
  swipe=e.clientY
  e.target.closest('.sheetHandle').setPointerCapture(e.pointerId)
})
inspector.addEventListener('pointerup',e=>{
  if(swipe!==null&&Math.abs(e.clientY-swipe)>18){
    showSheet=Math.min(2,Math.max(0,showSheet+(e.clientY<swipe?1:-1)))
    inspector.dataset.sheet=showSheet;inspector.scrollTop=0
    lastSwipe=performance.now()
  }
  swipe=null
})
inspector.addEventListener('pointercancel',()=>swipe=null)
try{
  lastSaved=localStorage.getItem(storage)
  const saved=JSON.parse(lastSaved)
  if(valid(saved)){solve(saved);project=saved}
  const motion=localStorage.getItem(storage+'.motion')
  stage.classList.toggle('static',motion==='off'||motion===null&&matchMedia('(prefers-reduced-motion: reduce)').matches)
}catch{stored=false}
function resize(){
  const vertical=stage.clientWidth<stage.clientHeight*.98;stage.classList.toggle('portrait',vertical)
  if(vertical!==portrait){portrait=vertical;render();frame()}
  else{drawLinks();if(autoFit)frame();else if(node(selected))showNode(node(selected));else if(typeof selected==='string')showEdge(selected);else transform()}
}
menu();render();resize();incoming()
window.addEventListener('hashchange',incoming)
new ResizeObserver(resize).observe(stage)
