import test from 'node:test'
import assert from 'node:assert/strict'
import {solve,preset,sizeFleet,sizeLine,valid,BELTS} from '../engine.mjs'
import {collection,defaultFleet} from '../fleet.mjs'
import {removeBottlenecks,changeTier,rankProducts,expansion,duplicate,insertJunction,planProduct,rootIssues,percent,bestUpgrades} from '../planner.mjs'
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b)
function fan(count,qty,mk=8){
  const p=preset('dust');p.mk=mk;p.nodes[0].qty=qty
  for(let n=2;n<=count;n++){
    p.nodes.push({...p.nodes[1],id:n+1})
    p.edges.push({from:1,to:n+1,lanes:1,cap:null})
  }
  return p
}
test('12 vendas recebem 6 t/min com 13 esteiras e entradas no total',()=>{
  const q=removeBottlenecks(fan(12,6000))
  near(solve(q).totals.sold,6000)
  assert.equal(solve(q).totals.lanes,13)
  assert.equal(q.nodes.slice(1).reduce((s,n)=>s+n.qty,0),13)
})
test('88 casos com ramificações reutilizam o transporte existente',()=>{
  for(let mk=1;mk<=8;mk++)for(let i=2;i<=12;i++){
    const amount=BELTS[mk-1]*i+1
    const q=removeBottlenecks(fan(i,amount,mk))
    const r=solve(q)
    near(r.totals.sold,amount)
    assert.equal(r.totals.lanes,i+1);assert.deepEqual(r.transport.issues,[])
  }
})
test('alertas de uma venda não culpam a linha vizinha ou a coleta',()=>{
  const p=sizeFleet('refined',defaultFleet())
  p.nodes.at(-1).intakeMk=5
  const r=solve(p);near(r.totals.sold,3960);near(r.by[5].output,3960)
  near(r.totals.idleDust,6446.4)
  assert.equal(rootIssues(p,r).size,0)
  assert.deepEqual(r.transport.issues,[6])
})
test('limite manual preservado e ocupação diferente de zero',()=>{
  const p=sizeFleet('refined',defaultFleet())
  p.edges[3].cap=100
  const r=solve(p)
  assert.equal(r.links[3].manual,true);assert.equal(percent(r.links[3].fill),'<1%')
  near(r.totals.sold,100);assert.equal(rootIssues(p,r).size,0)
})
test('travar receptores mantém a estrutura ao trocar o nível e não altera o original',()=>{
  const p=sizeFleet('refined',defaultFleet())
  const q=changeTier(p,1,true)
  assert.equal(q.nodes[0].fleet.receivers,61);near(solve(q).totals.dust,1830)
  assert.equal(p.nodes[0].fleet.receivers,0);assert.equal(solve(changeTier(p,1)).totals.receivers,347)
})
test('coleta à distância e RONI medido',()=>{
  near(collection({...defaultFleet(),mode:'away',j:1,r:0},480).raw,26.46)
  near(collection({...defaultFleet(),mode:'away',rRate:54},480).raw,12*26.46+40*54)
})
test('sete produtos, uma mesma coleta e uma expansão reversível',()=>{
  const p=sizeFleet('refined',defaultFleet())
  const rows=rankProducts(p)
  assert.equal(rows.length,7);assert.equal(rows[0].k,'refined')
  for(const row of rows)near(row.stats.dust,10406.4)
  near(solve(expansion(p,1,'r',1)).totals.raw,10646.4)
  assert.equal(p.nodes[0].fleet.r,40)
  assert.equal(expansion(p,'4-5','belt',2).edges[3].lanes,24)
})
test('divisor alternado, unificador, descarte de ciclos e conservação de material',()=>{
  // Como no jogo: divisor de duas saídas divide ao meio e o de três, em
  // terços, sem opção de fluxo livre; ramal lento limita os demais.
  let q=insertJunction(preset('dust'),'1-2','split')
  q.nodes.push({...q.nodes[1],id:4})
  q.edges.push({from:3,to:4,cap:null,lanes:1})
  let r=solve(q);near(r.by[2].output,150);near(r.by[4].output,150)
  q.nodes.push({...q.nodes[1],id:5});q.edges.push({from:3,to:5,cap:null,lanes:1})
  r=solve(q);near(r.by[2].output,100);near(r.by[4].output,100);near(r.by[5].output,100)
  q.edges.find(e=>e.to===4).cap=50;near(solve(q).totals.sold,150)
  // Unificador alterna as entradas: ramal que seca não trava os demais,
  // mas ramais saturados dividem a saída igualmente.
  let m=insertJunction(preset('dust'),'1-2','merge')
  m.nodes.push({...m.nodes[0],id:4,qty:70});m.edges.push({from:4,to:3,cap:null,lanes:1})
  near(solve(m).totals.sold,370)
  m.edges.find(e=>e.from===3).cap=200
  r=solve(m);near(r.links.find(e=>e.from===1).rate,130);near(r.links.find(e=>e.from===4).rate,70)
  let m2=insertJunction(preset('dust'),'1-2','merge')
  m2.nodes.push({...m2.nodes[0],id:4});m2.edges.push({from:4,to:3,cap:null,lanes:1})
  r=solve(m2);near(r.links.find(e=>e.from===1).rate,240);near(r.links.find(e=>e.from===4).rate,240)
  m.edges.push({from:3,to:3,cap:null,lanes:1});assert.ok(!valid(m))
})
test('cópias preservam os limites e os dois layouts, sem ligação com a original',()=>{
  const p=sizeFleet('glass',defaultFleet())
  p.edges[0].mk=8
  const q=duplicate(p,new Set(p.nodes.map(n=>n.id)),2)
  near(solve(q).totals.sold,3*solve(p).totals.sold)
  near(solve(planProduct(q,'panel')).totals.sold,3*solve(p).totals.sold)
  assert.equal(q.edges.filter(e=>e.mk===8).length,3)
})
test('expansões fora do limite são bloqueadas antes de aplicar',()=>{
  const p=sizeLine('refined',30000)
  p.mk=1
  assert.throws(()=>removeBottlenecks(p),/999/)
})

test('duas entradas de 480 kg/min se juntam e dividem pelo manifold',()=>{
  const p=duplicate(sizeLine('refined',480),new Set([1]))
  const q=planProduct(p,'refined')
  const r=solve(q)
  near(r.totals.sold,960)
  near(r.totals.idleDust,0)
  assert.equal(r.links.filter(e=>e.type==='dust').length,5)
  assert.equal(r.totals.lanes,11)
})
test('roteamento de três fontes usa manifold físico nos oito níveis',()=>{
  for(let mk=1;mk<=8;mk++){
    const belt=BELTS[mk-1]
    const p=duplicate(sizeLine('dust',belt),new Set([1]),2)
    p.mk=mk
    for(const k of ['glass','refined']){
      const r=solve(planProduct(p,k))
      near(r.totals.idleDust,0)
      near(r.totals.sold,belt*(k==='glass'?2:3))
      const lanes=r.links.filter(e=>e.type==='dust').reduce((n,e)=>n+e.lanes,0)
      assert.equal(lanes,k==='glass'?11:10)
    }
  }
})
test('combinações diferentes de fontes mantêm toda a vazão e respeitam o peso dos itens',()=>{
  const p=duplicate(sizeLine('dust',150),new Set([1]),4)
  p.nodes.filter(n=>n.type==='dust').forEach((n,i)=>n.qty=[241,184,72,121,30][i])
  for(const {k,stats,plan} of rankProducts(p)){
    near(stats.idleDust,0)
    near(stats.sold,['glass','panel'].includes(k)?432:648)
    assert.ok(solve(plan).links.every(e=>e.rate<=e.physical+1e-6))
  }
})

test('a prévia de expansão separa o ganho isolado do redimensionamento automático',()=>{
  const p=sizeFleet('refined',defaultFleet())
  const fixed=solve(expansion(p,1,'r',4,true))
  const auto=solve(expansion(p,1,'r',4))
  assert.equal(fixed.totals.receivers,61)
  assert.ok(fixed.totals.held>0)
  assert.ok(auto.totals.receivers>61)
  near(auto.totals.held,0)
  near(fixed.totals.raw,auto.totals.raw)
})

test('melhor upgrade isolado aponta a esteira de brita',()=>{
  const options=bestUpgrades({...preset('refined'),mk:4,bonus:0})
  assert.equal(options[0].kind,'lane');assert.equal(options[0].key,'4-5');assert.equal(options[0].type,'gravel')
  near(options[0].gain,1440);near(options[0].revenue,2880)
  near(options[1].gain,720)
  assert.ok(options.every(option=>option.key==='4-5'||option.kind==='globalTier'))
  assert.deepEqual(bestUpgrades({...preset('refined'),bonus:0}),[])
})
test('melhor upgrade cobre entrada da base e receptor, sem confundir limite manual',()=>{
  const sale=preset('dust');sale.bonus=0
  sale.nodes.push({...sale.nodes[0],id:3});sale.edges.push({...sale.edges[0],from:3})
  const entry=bestUpgrades(sale)
  assert.equal(entry.length,1);assert.equal(entry[0].kind,'entry');near(entry[0].gain,120)
  const fleet=sizeFleet('refined',{...defaultFleet(),receivers:1})
  const receiver=bestUpgrades(fleet)
  assert.equal(receiver[0].kind,'receiver');assert.equal(receiver[0].receivers,2);assert.ok(receiver[0].gain>0)
  const manual={...preset('refined'),bonus:0};manual.edges[3].cap=100
  assert.deepEqual(bestUpgrades(manual),[])
})
