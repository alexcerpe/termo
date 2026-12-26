import {collection,validFleet} from './fleet.mjs'
// Quantities are kg/min inside the network, including edges. Belt capacity is items/min.
export const BELTS = [30,60,90,120,180,240,300,480]
export const TYPES = {
  dust: {title:'Entrada de poeira', name:'Poeira', color:'#c1cada', weight:1, price:1, kw:0},
  sand: {title:'Câmara de pressão',name:'Areia',color:'#ffc352', weight:1,price:3,kw:10, seconds:12, batch:5, inputs:{dust:5}},
  stone: {title:'Prensa de pedra',name:'Pedra',color:'#87b4ff', weight:2,price:7,kw:18,seconds:6,batch:2,inputs:{sand:1,dust:1}},
  gravel:{title:'Britadeira I',name:'Brita',color:'#ff905c',weight:1,price:8,kw:15,seconds:6,batch:2,inputs:{stone:2}},
  refined:{title:'Britadeira II',name:'Pedra lisa',color:'#48dfd6',weight:2,price:12,kw:15,seconds:8,batch:2,inputs:{gravel:2}},
  glass: {title:'Fornalha',name:'Vidro',color:'#74d6ff',weight:2,price:10,kw:30,seconds:10,batch:2,inputs:{sand:1,stone:2}},
  panel: {title:'Prensa de moldagem',name:'Painel de vidro',color:'#c596ff',weight:2,price:13,kw:25,seconds:15,batch:2,inputs:{glass:2}},
  sale: {title:'Ponto de venda',name:'Venda',color:'#5fe2a1',kw:0}
}
for (const t of Object.values(TYPES)) if(t.seconds) t.rate=t.batch*60/t.seconds
export const kinds=Object.keys(TYPES)
export const bonuses=[0,6,12,18,28]
export const isMachine=t=>!!TYPES[t]?.inputs
export const junction=n=>n?.type==='split'||n?.type==='merge'
export const material=n=>junction(n)?n.material:n.type
export const junctions={split:'Divisor',merge:'Unificador'}
export const label=n=>junctions[n.type]||TYPES[n.type]?.title
export const inputTypes=n=>junction(n)?[n.material]:Object.keys(TYPES[n.type]?.inputs||{})
export function compatible(a,b){
  return !!a&&!!b&&a.type!=='sale'&&(b.type==='sale'||inputTypes(b).includes(material(a)))
}
export const edgeKey=e=>e.from+'-'+e.to
export function valid(p){
  const integer=(v,m=1000000)=>Number.isInteger(v)&&v>0&&v<=m
  if (!p||p.version!==1||typeof p.name!=='string'||p.name.length>70||!bonuses.includes(p.bonus)||!integer(p.mk,8))return false
  if (!Array.isArray(p.nodes)||p.nodes.length>80||!Array.isArray(p.edges)||p.edges.length>160)return false
  const map=new Map()
  for(const n of p.nodes){
    if(!n||!integer(n.id)||map.has(n.id)||!(kinds.includes(n.type)||junction(n))||!integer(n.qty,n.type==='dust'?1000000:9999)
      ||![n.x,n.y,n.mx,n.my].every(v=>Number.isFinite(v)&&Math.abs(v)<=50000)
      ||typeof n.rev!=='boolean'||typeof n.mrev!=='boolean')return false
    if(n.fleet!=null&&(n.type!=='dust'||!validFleet(n.fleet)))return false
    if(n.intakeMk!=null&&(n.type!=='sale'||!integer(n.intakeMk,8)))return false
    if(junction(n)&&(!kinds.slice(0,-1).includes(n.material)||(n.even!=null&&typeof n.even!=='boolean')))return false
    map.set(n.id,n)
  }
  const seen=new Set()
  for(const e of p.edges){
    if(!e||!compatible(map.get(e.from),map.get(e.to))||seen.has(edgeKey(e))||!integer(e.lanes,999)
      ||(e.cap!==null&&!(Number.isFinite(e.cap)&&e.cap>0&&e.cap<=1000000)))return false
    if(e.mk!=null&&!integer(e.mk,8))return false
    seen.add(edgeKey(e))
  }
  // The material graph used to be acyclic by construction. New junctions
  // can join other junctions, but they must never feed their own input.
  const done=new Set(),path=new Set()
  function visit(n){
    if(done.has(n.id))return true
    if(path.has(n.id))return false
    const outs=p.edges.filter(e=>e.from===n.id),ins=p.edges.filter(e=>e.to===n.id)
    if(outs.length>(n.type==='split'?3:1)||ins.length>(n.type==='merge'?3:1))return false
    path.add(n.id)
    for(const e of outs)if(junction(map.get(e.to))&&!visit(map.get(e.to)))return false
    done.add(n.id);path.delete(n.id)
    return true
  }
  return p.nodes.every(n=>!junction(n)||visit(n))
}
export const templates={refined:'Fábrica de pedra lisa',panel:'Painéis de vidro',glass:'Vidro lunar',gravel:'Linha de brita',stone:'Prensa de pedra',sand:'Produção de areia',dust:'Venda de poeira',empty:'Novo projeto'}
export function preset(key='refined'){
  const p={version:1,name:templates[key],bonus:28,mk:8,nodes:[],edges:[]}
  if (key==='empty')return p
  let chain=['dust','sand','stone',...(['glass','panel'].includes(key)?['glass','panel']:['gravel','refined'])]
  chain=chain.slice(0,chain.indexOf(key)+1)
  const glass=chain.includes('glass')
  const amounts=glass?[180,5,6,10,15]:[300,6,15,15,20]
  if(key==='sand')amounts[1]=12
  chain.push('sale')
  const cols=chain.length<4?chain.length:chain.length===4?2:3
  chain.forEach((type,i)=>{
    const rev=i>=cols,mrev=i%4>=2
    p.nodes.push({id:i+1,type,qty:type==='sale'?1:amounts[i],
      x:(rev?2*cols-1-i:i)*358,y:rev?302:0,rev,
      mx:(mrev?1-i%2:i%2)*340,my:Math.floor(i/2)*282,mrev})
    if(i)p.edges.push({from:i,to:i+1,lanes:1,cap:null})
  })
  if(chain.includes('stone')&&!glass)p.edges.push({from:1,to:3,lanes:1,cap:null})
  if(glass){
    // Vidro pede 2/3 da poeira nas câmaras e 1/3 direto nas prensas:
    // divisor de três vias com dois ramais reunidos nas câmaras.
    p.edges=p.edges.filter(e=>!(e.from===1&&e.to===2))
    p.edges.push({from:2,to:4,lanes:1,cap:null})
    const base=chain.length,sale=p.nodes.at(-1)
    const at=(id,type,x,y)=>({id,type,qty:1,material:'dust',even:true,x,y,rev:false,mx:x,my:y,mrev:false})
    p.nodes.splice(p.nodes.length-1,0,
      at(base+1,'split',180,-300),at(base+2,'merge',540,-300),at(base+3,'merge',540,620))
    p.edges.push({from:1,to:base+1,lanes:1,cap:null},{from:base+1,to:base+2,lanes:1,cap:null},
      {from:base+1,to:base+3,lanes:1,cap:null},{from:base+1,to:3,lanes:1,cap:null},
      {from:base+2,to:2,lanes:1,cap:null},{from:base+3,to:2,lanes:1,cap:null})
    sale.x+=358
  }
  return p
}

// Primal simplex for x >= 0, Ax <= b. All b >= 0, so the all-off factory is feasible.
// Bland pivot ordering avoids cycling on ties. One variable per link and processing group.
function maximize(rows,objective){
  const n=objective.length,m=rows.length,end=m+n,basis=[],table=[]
  for(let i=0;i<m;i++){
    const a=new Float64Array(end+1)
    for(const [k,v] of rows[i][0])a[k]+=v
    a[end]=rows[i][1];a[n+i]=1;basis.push(n+i);table.push(a)
  }
  const cost=new Float64Array(end+1)
  objective.forEach((v,i)=>cost[i]=-v)
  table.push(cost)
  for(let step=0;step<20000;step++){
    let col=0
    while(col<end&&cost[col]>=-1e-8)col++
    if(col===end){
      const solution=new Float64Array(n)
      basis.forEach((k,i)=>{if(k<n)solution[k]=Math.max(0,table[i][end])})
      return solution
    }
    let row=-1,best=Infinity
    for(let i=0;i<m;i++){
      const a=table[i]
      if(a[col]<=1e-9)continue
      const ratio=a[end]/a[col]
      if(ratio<best-1e-9||(Math.abs(ratio-best)<1e-9&&basis[i]<basis[row])){row=i;best=ratio}
    }
    if(row<0)throw Error('Rede sem limite de capacidade')
    basis[row]=col
    const pivot=table[row],div=pivot[col]
    for(let j=0;j<=end;j++)pivot[j]/=div
    for(let i=0;i<=m;i++)if(i!==row){
      const a=table[i],v=a[col]
      if(!v)continue
      for(let j=0;j<=end;j++)a[j]-=v*pivot[j]
      a[col]=0
    }
  }
  throw Error('Não foi possível equilibrar a rede')
}
function runNetwork(p,unlimited=false,caps=null,focus=null){
  if(!valid(p))throw Error('Projeto inválido')
  const by={},rows=[],objective=p.edges.map(()=>0)
  // In the relaxed solve, prefer unused installed capacity before any
  // expansion. Overflow is charged in equivalent belts / base intakes.
  function transport(terms,capacity,unit){
    if(unlimited){
      const index=objective.push(-.1/unit)-1
      rows.push([[...terms,[index,-1]],capacity])
    }else rows.push([terms,capacity])
  }
  const belt=BELTS[p.mk-1],multiplier=1+p.bonus/100
  const totals={robots:0,junctions:0,receivers:0,held:0,raw:0,peak:false,lanes:0,dust:0,sold:0,items:0,revenue:0,kw:0,machines:0,spare:0}
  for(const n of p.nodes){
    const t=TYPES[material(n)],maker=isMachine(n.type)
    const fleetData=n.fleet?collection(n.fleet,belt):null
    // Each base input is fed by one last belt, which can be a different tier
    // after a merger. By default use the fastest connected tier.
    const incoming=p.edges.filter(e=>e.to===n.id).map(e=>e.mk??p.mk)
    const finalMk=n.intakeMk??(incoming.length?Math.max(...incoming):p.mk)
    const capacity=junction(n)?0:fleetData?fleetData.available:(maker?t.rate:n.type==='sale'?BELTS[finalMk-1]:1)*n.qty
    const info=by[n.id]={...n,fleetData,finalMk,capacity,need:{},got:{},ins:[],outs:[],output:0,used:0,revenue:0,items:0,spare:0}
    if(maker){
      totals.kw+=t.kw*n.qty;totals.machines+=n.qty
      info.index=objective.length
      // Prefer actual sales. Secondary objective keeps open production lines previewable.
      objective.push(focus==null?1:0)
      rows.push([[[info.index,1]],capacity])
      for(const [k,v] of Object.entries(t.inputs)){
        info.need[k]=capacity*v/t.batch;info.got[k]=0
      }
    }
    if(n.type==='dust'){
      totals.dust+=capacity;totals.raw+=fleetData?.raw??capacity
      if(fleetData){
        totals.robots+=n.fleet.j+n.fleet.r;totals.receivers+=fleetData.receivers
        totals.held+=fleetData.blocked;totals.peak||=n.fleet.mode==='peak'||n.fleet.mode==='away';totals.away||=n.fleet.mode==='away'
      }
    }
  }
  const links=p.edges.map((e,i)=>{
    const a=by[e.from],b=by[e.to],t=TYPES[material(a)]
    const tier=e.mk??p.mk,speed=BELTS[tier-1],physical=e.lanes*speed*t.weight
    const limit=Math.min(physical,e.cap??Infinity)
    totals.lanes+=e.lanes
    a.outs.push(i);b.ins.push(i)
    if(e.cap!=null)rows.push([[[i,1]],e.cap])
    if(!unlimited||e.cap==null||e.cap>physical)transport([[i,1]],physical,speed*t.weight)
    if(focus!=null)objective[i]=i===focus?1000:0
    else if(b.type==='sale')objective[i]=t.price*1000
    if(caps?.has(i))rows.push([[[i,1]],caps.get(i)])
    return {...e,type:material(a),tier,speed,physical,limit}
  })
  // A connected factory with an available sales path runs at sustainable
  // throughput. A chain still under construction can preview open outputs.
  for(const n of Object.values(by))if(n.type==='sale'){
    // Each incoming belt occupies one station port and brings only its own
    // tier's throughput; ports beyond the connected belts add nothing.
    const cap=n.intakeMk?BELTS[n.intakeMk-1]:Infinity
    n.portSpeeds=n.ins.flatMap(i=>Array(links[i].lanes).fill(Math.min(BELTS[links[i].tier-1],cap)))
    n.portsUsed=n.portSpeeds.length
    n.capacity=n.portSpeeds.length?n.portSpeeds.slice().sort((a,b)=>b-a).slice(0,n.qty).reduce((a,b)=>a+b,0):BELTS[n.finalMk-1]*n.qty
  }
  const feasible=n=>n.ready??=(n.type==='dust'||(junction(n)?n.ins.some(i=>feasible(by[links[i].from])):
    inputTypes(n).every(k=>n.ins.some(i=>links[i].type===k&&feasible(by[links[i].from])))))
  const outlet=n=>n.canSell??=(n.type==='sale'||n.outs.some(i=>{
    const next=by[links[i].to]
    return feasible(next)&&outlet(next)
  }))
  // Branching always alternates capsules, with or without an explicit
  // splitter: outputs share equally per parallel belt, so a destination
  // fed by two belts receives twice one fed by a single belt. Joining is
  // handled by the fair-share caps in runFair().
  for(const n of Object.values(by))for(const i of n.outs.slice(1)){
    const a=links[n.outs[0]],b=links[i]
    rows.push([[[i,a.lanes],[n.outs[0],-b.lanes]],0],[[[i,-a.lanes],[n.outs[0],b.lanes]],0])
  }
  for(const n of Object.values(by)){
    if(n.type==='sale'){
      transport(n.ins.map(i=>[i,1/TYPES[links[i].type].weight]),n.capacity,BELTS[n.finalMk-1])
      continue
    }
    const outgoing=n.outs.map(i=>[i,1])
    if(n.type==='dust'){rows.push([outgoing,n.capacity]);continue}
    if(junction(n)){
      const net=[...outgoing,...n.ins.map(i=>[i,-1])]
      rows.push([net,0],[net.map(([i,c])=>[i,-c]),0])
      continue
    }
    rows.push([[...outgoing,[n.index,-1]],0])
    if(outlet(n)){
      rows.push([[...outgoing.map(([i])=>[i,-1]),[n.index,1]],0])
      objective[n.index]=0
    }
    for(const [type,amount] of Object.entries(n.need)){
      const input=n.ins.filter(i=>links[i].type===type).map(i=>[i,1])
      input.push([n.index,-amount/n.capacity])
      // Equalities prevent a station consuming one ingredient without its counterpart.
      rows.push([input,0],[input.map(([k,v])=>[k,-v]),0])
    }
  }
  const x=maximize(rows,objective)
  links.forEach((e,i)=>{
    const a=by[e.from],b=by[e.to],t=TYPES[e.type]
    e.rate=x[i];a.used+=x[i];b.got[e.type]=(b.got[e.type]||0)+x[i]
    if(b.type==='sale'){
      b.output+=x[i];b.revenue+=x[i]*t.price*multiplier;b.items+=x[i]/t.weight
    }
  })
  for(const n of Object.values(by)){
    if(n.type==='sale'){
      totals.sold+=n.output;totals.revenue+=n.revenue;totals.items+=n.items
      n.load=n.items/n.capacity
    }else if(junction(n)){
      n.output=n.used;n.capacity=Math.min(...[n.ins,n.outs].map(ids=>ids.reduce((v,i)=>v+links[i].limit,0)))
      n.load=n.capacity?n.output/n.capacity:0
      n.qty=Math.max(1,...(n.type==='split'?n.ins:n.outs).map(i=>links[i].lanes))
      totals.junctions+=n.qty
    }else{
      n.output=n.type==='dust'?n.capacity:x[n.index]
      n.spare=Math.max(0,n.output-n.used);totals.spare+=n.spare
      n.load=n.output/n.capacity
    }
  }
  return {by,links,totals,belt,multiplier}
}

// A belt at exactly 100% is not necessarily a bottleneck. For comparison
// keep the same inputs, recipes and user limits and relax only transport.

// A merger takes capsules from its inputs in turn. When the output cannot
// take everything, saturated inputs share it equally, while an input that
// runs dry hands its share to the others (max-min fair allocation). The LP
// alone would starve one branch on ties, so measure each branch's real
// supply with a focused solve and cap inputs at their fair share.
function runFair(p){
  let caps=new Map(),actual=runNetwork(p,false,caps)
  for(let round=0;round<8;round++){
    let changed=false
    for(const n of Object.values(actual.by)){
      const groups={}
      for(const i of n.ins)(groups[actual.links[i].type]??=[]).push(i)
      for(const ins of Object.values(groups)){
        if(ins.length<2)continue
        const rates=ins.map(i=>actual.links[i].rate),total=rates.reduce((a,b)=>a+b,0)
        const perLane=ins.map((i,k)=>rates[k]/actual.links[i].lanes)
        if(total<1e-6||Math.max(...perLane)-Math.min(...perLane)<1e-6)continue
        const supplies=ins.map(i=>{
          const own=new Map([...caps].filter(([k])=>!ins.includes(k)))
          return runNetwork(p,false,own,i).links[i].rate
        })
        if(supplies.reduce((a,b)=>a+b,0)<=total+1e-6)continue
        let remaining=total,pending=supplies.map((v,i)=>[v,i])
        const fair=new Array(supplies.length).fill(0)
        while(pending.length){
          const lanes=pending.reduce((sum,[,i])=>sum+actual.links[ins[i]].lanes,0)
          const level=remaining/lanes
          const dry=pending.filter(([v,i])=>v<=level*actual.links[ins[i]].lanes+1e-9)
          if(!dry.length){for(const [,i]of pending)fair[i]=level*actual.links[ins[i]].lanes;break}
          for(const [v,i]of dry){fair[i]=v;remaining-=v}
          pending=pending.filter(([v,i])=>v>level*actual.links[ins[i]].lanes+1e-9)
        }
        ins.forEach((edge,i)=>{
          if(Math.abs((caps.get(edge)??Infinity)-fair[i])>1e-6){caps.set(edge,fair[i]);changed=true}
        })
      }
    }
    if(!changed)break
    actual=runNetwork(p,false,caps)
  }
  return actual
}
export function solve(p){
  const actual=runFair(p)
  const full=actual.links.some(e=>e.rate>=e.physical-1e-6)||
    Object.values(actual.by).some(n=>n.type==='sale'&&n.load>=1-1e-6)
  const free=full?runNetwork(p,true):actual
  const issues=[]
  const required=(a,b)=>Math.max(1,Math.ceil(a/b-1e-8))
  const more=free.totals.revenue>actual.totals.revenue+1e-6||
    Object.values(actual.by).some(n=>isMachine(n.type)&&free.by[n.id].output>n.output+1e-6)
  for(const [i,e] of actual.links.entries()){
    const weight=TYPES[e.type].weight
    e.items=e.rate/weight
    e.fill=e.rate/e.physical
    e.request=Math.max(e.rate,more?free.links[i].rate:0)
    e.minimum=required(e.request,weight*e.speed)
    e.bestTier=BELTS.findIndex(v=>v*weight*e.lanes>=e.request-1e-6)+1
    e.blocked=e.request>e.physical+1e-6
    if(e.blocked)issues.push(edgeKey(e))
  }
  for(const n of Object.values(actual.by)){
    if(n.type!=='sale')continue
    n.request=Math.max(n.items,more?free.by[n.id].items:0)
    const fastest=Math.max(BELTS[n.finalMk-1],...(n.portSpeeds||[]))
    n.minimum=Math.max(required(n.request,fastest),n.portsUsed||0)
    n.blocked=n.minimum>n.qty
    if(n.blocked)issues.push(n.id)
  }
  for(const e of actual.links){
    e.manual=e.cap!=null&&e.cap<e.physical-1e-6&&e.rate>=e.cap-1e-6
  }
  const t=actual.totals
  t.idleDust=Object.values(actual.by).filter(n=>n.type==='dust').reduce((a,n)=>a+n.spare,0)
  t.processed=t.dust-t.idleDust
  t.lostRevenue=Math.max(0,free.totals.revenue-t.revenue)
  actual.transport={issues,freeRevenue:free.totals.revenue,freeSold:free.totals.sold}
  return actual
}

// Walk the recipe graph backwards. All contributions must be added before
// rounding, because glass and stone share the same sand supply.
export function sizeLine(product,amount,mode='dust',mk=8,bonus=28){
  if(!kinds.slice(0,-1).includes(product)||!Number.isFinite(amount)||amount<=0||(mode!=='fleet'&&!Number.isInteger(amount)))throw Error('Escolha uma quantidade inteira positiva.')
  const p=preset(product),belt=BELTS[mk-1]
  const base=runFair({...p,mk:8,bonus:0})
  const productNode=p.nodes.find(n=>n.type===product)
  const scale=mode==='machines'?amount/productNode.qty
    :mode==='output'?amount/base.totals.sold
    :amount/p.nodes[0].qty
  p.bonus=bonus;p.mk=mk
  const up=v=>Math.max(1,Math.ceil(v-1e-8))
  for(const n of p.nodes){
    if(n.type==='sale')n.qty=up(base.totals.sold*scale/TYPES[product].weight/belt)
    else if(junction(n))n.qty=1
    else n.qty=up(n.qty*scale)
  }
  p.edges.forEach((e,i)=>{
    const weight=TYPES[base.links[i].type].weight
    e.lanes=up(base.links[i].rate*scale/(weight*belt))
    e.cap=null
  })
  if(!valid(p))throw Error('Essa vazão ultrapassa os limites de uma linha. Divida em linhas menores.')
  return p
}

export function sizeFleet(product,fleet,mk=8,bonus=28){
  const data=collection(fleet,BELTS[mk-1])
  const p=sizeLine(product,data.available,'fleet',mk,bonus)
  p.nodes[0].fleet={...fleet}
  return p
}
