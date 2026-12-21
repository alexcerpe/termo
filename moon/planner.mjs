import {BELTS,TYPES as T,kinds,solve,sizeLine,valid,material,isMachine,edgeKey,junction} from './engine.mjs'
import {collection} from './fleet.mjs'

export const products=kinds.slice(0,-1)
export const percent=v=>v>1e-10&&v<.01?'<1%':v>=1-1e-7?'100%':Math.floor(v*100)+'%'
export const serialTypes=[...kinds,'split','merge']
export const clone=obj=>structuredClone(obj)
export function reach(p,id,dir='both'){
  const ids=new Set([id]),queue=[id]
  for(const cur of queue)for(const e of p.edges){
    const next=e.to===cur&&dir!=='out'?e.from:e.from===cur&&dir!=='in'?e.to:null
    if(next!=null&&!ids.has(next)){ids.add(next);queue.push(next)}
  }
  return ids
}
export function rootIssues(p,r){
  const faults=new Map(),hidden=new Set()
  const raise=(id,cause)=>{if(!faults.has(id))faults.set(id,cause)}
  for(const n of Object.values(r.by)){
    if(n.fleetData?.blocked>1e-6)raise(n.id,'receiver')
    if((junction(n)||n.type==='sale')&&!n.ins.length)raise(n.id,'missing')
    if(n.type!=='sale'&&!n.outs.length)raise(n.id,'open')
    if(isMachine(n.type)&&Object.keys(n.need).some(k=>!n.ins.some(i=>r.links[i].type===k)))raise(n.id,'missing')
  }
  const cover=id=>{for(const i of reach(p,id))hidden.add(i)}
  for(const id of faults.keys())cover(id)
  for(const n of Object.values(r.by))if(n.blocked)cover(n.id)
  for(const e of r.links)if(e.blocked||e.manual)cover(e.from)
  // Only report idle input as a supply issue when output isn't already held.
  for(const n of Object.values(r.by)){
    if(hidden.has(n.id)||n.spare<1e-6)continue
    const downstream=[...reach(p,n.id,'out')].map(id=>r.by[id])
    const full=downstream.find(d=>isMachine(d.type)&&d.load>=1-1e-6)
    raise(full?.id??n.id,full?'machine':'spare')
    cover(n.id)
  }
  for(const n of Object.values(r.by)){
    if(hidden.has(n.id)||!isMachine(n.type))continue
    if(n.capacity-n.output>=T[n.type].rate-1e-6){
      raise(n.id,'idle')
      for(const id of reach(p,n.id,'out'))hidden.add(id)
    }
  }
  return faults
}
export function changeTier(p,mk,freeze=false,all=false){
  const q=clone(p)
  if(freeze)for(const n of q.nodes)if(n.fleet&&!n.fleet.receivers)n.fleet.receivers=collection(n.fleet,BELTS[p.mk-1]).receivers
  q.mk=mk
  if(all){
    for(const n of q.nodes)delete n.intakeMk
    for(const e of q.edges)delete e.mk
  }
  return q
}
export function removeBottlenecks(p,r=solve(p)){
  const q=clone(p)
  q.edges.forEach((e,i)=>{if(r.links[i].blocked)e.lanes=r.links[i].minimum})
  for(const n of q.nodes)if(n.type==='sale'&&r.by[n.id].blocked)n.qty=r.by[n.id].minimum
  if(!valid(q))throw Error('O ajuste excede 999 esteiras por trecho ou 9.999 entradas. Use um nível superior ou separe a linha.')
  return q
}

// A standard line consumes dust directly at one or two destinations. Each
// source needs at least ceil(rate / belt) lanes. With two destinations a
// contiguous allocation splits only one source and costs at most one more.
// Search the feasible ranges of flow for an allocation at the lower bound.
export function inputLanes(rates,demand,belt){
  const up=v=>Math.max(1,Math.ceil(v/belt-1e-8)),eps=1e-7
  const counts=rates.map(up)
  if(demand.length===1)return counts.map(k=>[k])
  const order=rates.map((_,i)=>i).sort((a,b)=>rates[b]-rates[a])
  const suffix=Array(rates.length+1).fill(0)
  for(let j=rates.length-1;j>=0;j--)suffix[j]=suffix[j+1]+rates[order[j]]
  const plan=[],miss=new Set()
  let budget=40000
  function feasible(j,lo,hi){
    if(lo>suffix[j]+eps||hi< -eps||lo>hi+eps||--budget<0)return false
    if(j===order.length)return true
    lo=Math.max(0,lo);hi=Math.min(suffix[j],hi)
    const key=j+'/'+lo+'/'+hi
    if(miss.has(key))return false
    const i=order[j],qty=counts[i],rate=rates[i]
    // Assign k lanes to destination A. Between min and max kg can travel
    // on those lanes while the other lanes take all remaining dust to B.
    const attempt=k=>{
      const min=Math.max(0,rate-(qty-k)*belt),max=Math.min(rate,k*belt)
      if(!feasible(j+1,lo-max,hi-min))return false
      plan[i]=[k,qty-k]
      return true
    }
    if(attempt(qty)||attempt(0))return true
    const high=Math.min(qty-1,Math.floor((hi+qty*belt-rate+eps)/belt))
    const low=Math.max(1,Math.ceil((lo-suffix[j+1]-eps)/belt))
    for(let k=high;k>=low&&budget>0;k--)if(attempt(k))return true
    miss.add(key);return false
  }
  if(up(demand[0])+up(demand[1])<=counts.reduce((s,v)=>s+v,0)&&feasible(0,demand[0],demand[0]))return plan
  let remaining=demand[0]
  return rates.map(rate=>{
    const a=Math.min(rate,Math.max(0,remaining))
    remaining-=a
    return [a>eps?up(a):0,rate-a>eps?up(rate-a):0]
  })
}


// Shared machines are rounded once. Preserve each dust source and its collection
// method, including manual measurements, when rebuilding for another product.
export function planProduct(p,product,ideal=false){
  const sources=clone(p.nodes.filter(n=>n.type==='dust'))
  const belt=BELTS[p.mk-1]
  if(!sources.length)throw Error('Adicione uma entrada de poeira ou uma frota ao mapa.')
  const rates=sources.map(n=>{
    if(!n.fleet)return n.qty
    if(ideal)n.fleet.receivers=0
    return collection(n.fleet,belt).available
  })
  const total=rates.reduce((a,b)=>a+b,0)
  const q=sizeLine(product,total,'fleet',p.mk,p.bonus)
  const dust=q.nodes[0],targets=q.edges.filter(e=>e.from===dust.id)
  const first=solve(q)
  const demand=targets.map(e=>first.links.find(t=>edgeKey(t)===edgeKey(e)).rate)
  const inputs=inputLanes(rates,demand,belt)
  q.edges=q.edges.filter(e=>e.from!==dust.id)
  const base=q.nodes.length
  for(const [i,source] of sources.entries()){
    const n={...dust,id:i?base+i:1,qty:source.qty,x:-358*Math.ceil(i/2),y:(i%2)*300,mx:-340*Math.ceil(i/2),my:(i%2)*282}
    if(source.fleet)n.fleet=source.fleet
    if(i)q.nodes.push(n);else q.nodes[0]=n
    targets.forEach((e,k)=>{
      const lanes=inputs[i][k]
      if(lanes)q.edges.push({...e,from:n.id,lanes})
    })
  }
  if(!valid(q))throw Error('O plano ficou grande demais para uma única linha. Separe as entradas em módulos.')
  return q
}
export function rankProducts(p,ideal=false){
  return products.map(k=>{
    try{
      const plan=planProduct(p,k,ideal)
      return {k,plan,stats:solve(plan).totals}
    }catch(err){return {k,error:err.message}}
  }).sort((a,b)=>(b.stats?.revenue??-1)-(a.stats?.revenue??-1))
}
export function expansion(p,id,part,amount,freeze=false){
  if(!Number.isInteger(amount)||amount<=0||amount>9999)throw Error('Use uma quantidade entre 1 e 9.999.')
  const q=clone(p)
  if(part==='belt')q.edges.find(e=>edgeKey(e)===id).lanes+=amount
  else{
    const n=q.nodes.find(n=>n.id===id)
    if(!n)throw Error('Selecione o grupo no mapa.')
    if(part==='receivers'){
      n.fleet.receivers=collection(n.fleet,BELTS[p.mk-1]).receivers+amount
    }else if(part==='j'||part==='r'){
      if(n.fleet.mode==='sample'||(n.fleet.mode==='unit'&&!n.fleet[part+'Rate']))throw Error('Informe uma taxa por robô em Frota para simular esta expansão.')
      if(freeze&&!n.fleet.receivers)n.fleet.receivers=collection(n.fleet,BELTS[p.mk-1]).receivers
      n.fleet[part]+=amount
    }else n.qty+=amount
  }
  if(!valid(q))throw Error('A expansão ultrapassa o limite do grupo. Divida a montagem em módulos.')
  return q
}

export function duplicate(p,ids,count=1){
  const picked=p.nodes.filter(n=>ids.has(n.id)),links=p.edges.filter(e=>ids.has(e.from)&&ids.has(e.to))
  if(!picked.length||!Number.isInteger(count)||count<1)throw Error('Escolha pelo menos um grupo.')
  if(p.nodes.length+picked.length*count>80||p.edges.length+links.length*count>160)throw Error('O mapa comporta 80 grupos e 160 trechos. Reduza as cópias.')
  const q=clone(p)
  let next=1
  const offset=(x,y)=>Math.max(...p.nodes.map(n=>n[y]))-Math.min(...picked.map(n=>n[y]))+298
  const h=offset('x','y'),mh=offset('mx','my')
  const stride=k=>Math.max(...picked.map(n=>n[k]))-Math.min(...picked.map(n=>n[k]))+298
  for(let j=0;j<count;j++){
    const mapping=new Map()
    for(const n of picked){
      while(q.nodes.some(v=>v.id===next))next++
      mapping.set(n.id,next)
      q.nodes.push({...clone(n),id:next++,y:n.y+h+j*stride('y'),my:n.my+mh+j*stride('my')})
    }
    for(const e of links)q.edges.push({...e,from:mapping.get(e.from),to:mapping.get(e.to)})
  }
  if(!valid(q))throw Error('Organize o mapa antes de duplicar este módulo.')
  return q
}
export function insertJunction(p,key,type){
  const q=clone(p),edge=q.edges.find(e=>edgeKey(e)===key)
  const start=q.nodes.find(n=>n.id===edge.from),end=q.nodes.find(n=>n.id===edge.to)
  let id=1
  while(q.nodes.some(n=>n.id===id))id++
  const item={id,type,qty:1,material:material(start),rev:start.rev,mrev:start.mrev,even:false}
  for(const [x,y] of [['x','y'],['mx','my']]){
    const dx=end[x]-start[x],dy=end[y]-start[y],axis=Math.abs(dx)>=Math.abs(dy)?x:y
    const d=axis===x?dx:dy,sign=Math.sign(d)||1
    if(Math.abs(d)<(axis===x?668:556)){
      for(const n of q.nodes)if(n!==start&&(n[axis]-start[axis])*sign>0)n[axis]+=sign*(axis===x?358:296)
    }
    item[x]=Math.round((start[x]+end[x])/2)
    item[y]=Math.round((start[y]+end[y])/2)
    while(q.nodes.some(n=>Math.abs(item[x]-n[x])<258&&Math.abs(item[y]-n[y])<215))item[y]+=282
  }
  q.nodes.push(item)
  q.edges.push({from:id,to:edge.to,lanes:edge.lanes,mk:edge.mk??null,cap:null})
  edge.to=id
  if(!valid(q))throw Error('Não há espaço para outra junção. Separe a linha em módulos.')
  return q
}
