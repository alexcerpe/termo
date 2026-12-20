import test from 'node:test'
import assert from 'node:assert/strict'
import {solve,preset,valid,sizeFleet,sizeLine,TYPES,BELTS,bonuses} from '../engine.mjs'
import {ROBOTS,MAX_DENSITY,peak,collection,defaultFleet} from '../fleet.mjs'
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`)

test('Dados de referência 1.1.1 — kg/un., $/kg, segundos, kW e kg/min',()=>{
  assert.deepEqual(Object.values(TYPES).slice(0,-1).map(t=>[t.weight,t.price,t.seconds??0,t.kw,t.rate??0]),[
    [1,1,0,0,0],[1,3,12,10,25],[2,7,6,18,20],[1,8,6,15,20],
    [2,12,8,15,15],[2,10,10,30,12],[2,13,15,25,8]
  ])
  assert.deepEqual(BELTS,[30,60,90,120,180,240,300,480])
  assert.deepEqual(bonuses,[0,6,12,18,28])
  assert.deepEqual(Object.values(ROBOTS).map(t=>[t.width,t.speed,t.bin]),[[5.6,2,60],[8,5,500]])
  assert.equal(MAX_DENSITY,0.1)
})
test('Pico geométrico, capacidade e armazenamento são grandezas diferentes',()=>{
  close(peak('j'),67.2);close(peak('r'),240)
  const r=collection(defaultFleet(),480)
  close(r.raw,10406.4);close(r.per,60/.35)
  assert.equal(r.receivers,61);assert.equal(r.buffer,6100)
  const p=sizeFleet('refined',defaultFleet())
  const a=solve(p)
  close(a.totals.sold,10406.4);close(a.totals.revenue,159842.304)
  assert.equal(a.totals.robots,52)
  assert.equal(a.totals.peak,true)
  assert.deepEqual(a.transport.issues,[])
  assert.deepEqual(p.nodes.slice(1).map(n=>n.qty),[209,521,521,694,11])
})
test('Saída do receptor respeita o nível da esteira e a frota manual',()=>{
  const f={...defaultFleet(),receivers:2}
  const a=solve(sizeFleet('refined',f,4))
  close(a.totals.dust,240)
  close(a.totals.held,10166.4)
  close(a.totals.sold,240)
  close(collection(f,480).available,120/.35)
})
test('Coleta unitária, somente um robô e medição em lote',()=>{
  const f={mode:'unit',j:3,r:2,jRate:17.5,rRate:45.1,receivers:0}
  const a=solve(sizeFleet('panel',f))
  close(a.totals.raw,142.7);close(a.totals.sold,142.7*2/3)
  assert.equal(a.totals.peak,false)
  close(collection({mode:'unit',j:0,r:3,rRate:10,receivers:0},480).available,30)
  close(collection({...f,mode:'sample',kg:126,minutes:4},480).available,31.5)
})
test('Todos os níveis e produtos preservam massas fracionárias',()=>{
  for(const k of Object.keys(TYPES).slice(0,-1))for(let i=1;i<=8;i++){
    const f={...defaultFleet(),j:1,r:0}
    const a=solve(sizeFleet(k,f,i))
    close(a.totals.dust,67.2)
    close(a.totals.sold,['panel','glass'].includes(k)?44.8:67.2)
    assert.deepEqual(a.transport.issues,[])
  }
})
test('Restrições de transporte respeitam o peso e o nível local',()=>{
  const p=preset();p.mk=5
  let r=solve(p)
  assert.deepEqual(r.transport.issues,['4-5'])
  close(r.totals.sold,180);close(r.transport.freeSold,300)
  assert.equal(r.links[3].minimum,2)
  assert.equal(r.links[3].bestTier,7)
  p.edges[3].mk=7;r=solve(p)
  close(r.totals.sold,300);close(r.links[3].fill,1)
  assert.deepEqual(r.transport.issues,[])
  p.edges[3].cap=100;r=solve(p)
  close(r.totals.sold,100);assert.deepEqual(r.transport.issues,[])
})
test('Esteira cheia e máquina insuficiente não produzem falso gargalo',()=>{
  const p=preset('dust');p.nodes[0].qty=480
  assert.deepEqual(solve(p).transport.issues,[])
  p.nodes[0].qty=481
  const r=solve(p)
  assert.deepEqual(r.transport.issues,['1-2',2])
  p.edges[0].lanes=2
  assert.deepEqual(solve(p).transport.issues,[2])
  p.nodes[1].qty=2;assert.deepEqual(solve(p).transport.issues,[])
  const q=preset();q.nodes[4].qty=12;q.edges[3].mk=5
  assert.deepEqual(solve(q).transport.issues,[])
})
test('A última esteira define a entrada da base salvo ajuste explícito',()=>{
  const p=preset('dust');p.mk=1;p.edges[0].mk=8
  close(solve(p).totals.sold,300)
  p.nodes[1].intakeMk=2
  const r=solve(p)
  close(r.totals.sold,60);assert.deepEqual(r.transport.issues,[2]);assert.equal(r.by[2].minimum,5)
})
test('O ajuste sugerido remove todos os limites de uma linha',()=>{
  for(const k of ['refined','panel','glass','dust']){
    const p=sizeLine(k,4000)
    p.mk=1
    const r=solve(p)
    assert.ok(r.transport.issues.length>0)
    p.edges.forEach((e,i)=>e.lanes=r.links[i].minimum)
    p.nodes.at(-1).qty=r.by[p.nodes.at(-1).id].minimum
    const fixed=solve(p)
    close(fixed.totals.sold,r.transport.freeSold)
    assert.deepEqual(fixed.transport.issues,[])
  }
})
test('Projetos antigos abrem e dados inválidos são recusados',()=>{
  const p=preset()
  assert.equal(valid(p),true)
  p.nodes[0].fleet={...defaultFleet(),r:-1};assert.equal(valid(p),false)
  p.nodes[0].fleet={...defaultFleet(),mode:'unit'};assert.equal(valid(p),false)
  p.nodes[0].fleet=null;p.edges[0].mk=9;assert.equal(valid(p),false)
  p.edges[0].mk=2;assert.equal(valid(JSON.parse(JSON.stringify(p))),true)
})
