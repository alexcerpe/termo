import test from 'node:test'
import assert from 'node:assert/strict'
import {TYPES,preset,valid,solve} from '../engine.mjs'

function near(x,y){assert.ok(Math.abs(x-y)<1e-6, x+' != '+y)}
for (const [product,dust,sold,revenue] of [
  ['dust',300,300,384],['sand',300,300,1152],['stone',300,300,2688],
  ['gravel',300,300,3072],['refined',300,300,4608],
  ['glass',180,120,1536],['panel',180,120,1996.8]
]){
  test(product+' — fluxo e receita do modelo',()=>{
    const p=preset(product)
    const {totals}=solve(p)
    near(totals.dust,dust);near(totals.sold,sold);near(totals.revenue,revenue)
    near(totals.spare,0)
    p.bonus=0;near(solve(p).totals.revenue,revenue/1.28)
  })
}
test('a prensa sem entrada de poeira não consome areia',()=>{
  const p=preset()
  p.edges.pop()
  const r=solve(p)
  near(r.by[2].spare,150);near(r.by[3].got.sand,0);near(r.totals.sold,0)
})
test('restrição de areia não duplica a poeira disponível',()=>{
  const p=preset()
  p.nodes[0].qty=200;p.edges[0].cap=70
  const r=solve(p)
  near(r.totals.sold,140);near(r.totals.spare,60)
  near(r.by[3].got.dust,70);near(r.by[3].got.sand,70)
})
test('peso limita a brita a 480 kg/min, duas faixas liberam 960 kg/min',()=>{
  const p=preset()
  p.nodes.forEach((n,i)=>n.qty=[960,20,48,48,64,1][i])
  near(solve(p).totals.sold,480)
  p.edges[3].lanes=2
  const r=solve(p)
  near(r.totals.sold,960);near(r.totals.items,480);near(r.totals.revenue,14745.6)
})
test('a entrada da base limita a soma de várias esteiras pelo número de itens',()=>{
  const p=preset('dust');p.nodes.push({...p.nodes[0],id:3})
  p.edges.push({...p.edges[0],from:3})
  near(solve(p).totals.sold,480)
  p.nodes[1].qty=2;near(solve(p).totals.sold,600)
  p.mk=5;near(solve(p).totals.sold,360)
})
test('mistura de pedra lisa e painéis usa uma porta por esteira',()=>{
  // Proporções vêm do manifold: faixas paralelas definem a divisão, como
  // numa árvore de divisores. Cada esteira de venda ocupa uma porta.
  const p=preset()
  p.nodes.forEach((n,i)=>n.qty=[1200,30,48,48,64,2][i])
  p.nodes.push({...p.nodes[1],id:7,type:'glass',qty:80},{...p.nodes[1],id:8,type:'panel',qty:120})
  for(const [from,to] of [[2,7],[3,7],[7,8],[8,6]])p.edges.push({from,to,lanes:1,cap:null})
  const lanes={'1-2':3,'1-3':2,'2-3':2,'2-7':1}
  p.edges.forEach(e=>e.lanes=lanes[e.from+'-'+e.to]||1)
  const r=solve(p)
  near(r.by[6].got.panel,480);near(r.by[6].got.refined,480);near(r.totals.revenue,15360)
  p.nodes[5].qty=1;near(solve(p).totals.items,480)
})
test('rejeita tipos inválidos, arestas duplicadas e conexões incompatíveis',()=>{
  const p=preset();p.edges.push(p.edges[0]);assert.ok(!valid(p))
  p.edges.pop();p.edges[0].from=4;assert.ok(!valid(p))
  p.edges=[];p.nodes[0].type='__proto__';assert.ok(!valid(p))
})
test('conservação de massa em combinações de limites, quantidades e bônus',()=>{
  for(let i=1;i<=200;i++){
    const p=preset(i%2?'refined':'panel')
    p.mk=1+i%8
    p.nodes[0].qty=i*3
    p.nodes[2].qty=i%23+1
    p.edges[1].cap=i/3
    const r=solve(p)
    const loss=p.nodes.filter(n=>n.type==='glass').reduce((s,n)=>s+r.by[n.id].output/2,0)
    near(r.totals.dust,r.totals.sold+r.totals.spare+loss)
    for(const e of r.links)assert.ok(e.rate<=e.limit+1e-6)
    for(const n of Object.values(r.by))for(const [type,qty] of Object.entries(n.need))near(n.got[type],qty*n.load)
  }
})
import {sizeLine} from '../engine.mjs'
test('dimensiona todas as etapas para seis fornalhas',()=>{
  const p=sizeLine('glass',6,'machines')
  assert.deepEqual(p.nodes.map(n=>[n.type,n.qty]),[['dust',108],['sand',3],['stone',4],['glass',6],['split',1],['merge',1],['merge',1],['sale',1]])
  near(solve(p).totals.sold,72)
})
test('dimensiona as doze entradas MK VIII de pedra lisa',()=>{
  const p=sizeLine('refined',11520)
  assert.deepEqual(p.nodes.map(n=>n.qty),[11520,231,576,576,768,12])
  assert.deepEqual(p.edges.map(e=>e.lanes),[12,12,12,24,12,12])
  near(solve(p).totals.revenue,176947.2)
})
test('dimensiona sete produtos com todos os níveis de esteira',()=>{
  for(const k of Object.keys(TYPES).slice(0,-1)){
    for(let mk=1;mk<=8;mk++){
      const t=solve(sizeLine(k,2597,'dust',mk,0)).totals
      near(t.sold,['glass','panel'].includes(k)?2597*2/3:2597)
      near(t.spare,0)
      assert.ok(solve(sizeLine(k,95,'output',mk,12)).totals.sold>=95-1e-6)
    }
  }
})
test('ramificar sem divisor divide igualmente e juntar alterna as entradas',()=>{
  const p=preset('dust');p.bonus=0
  p.nodes.push({...p.nodes[1],id:3},{...p.nodes[0],id:4,qty:70})
  p.edges.push({from:1,to:3,lanes:1,cap:null},{from:4,to:2,lanes:1,cap:null})
  p.nodes[1].qty=2
  let r=solve(p)
  near(r.links.find(e=>e.from===1&&e.to===2).rate,150)
  near(r.links.find(e=>e.from===1&&e.to===3).rate,150)
  near(r.totals.sold,370)
  p.edges.find(e=>e.from===1&&e.to===2).lanes=2
  r=solve(p)
  near(r.links.find(e=>e.from===1&&e.to===2).rate,200)
  near(r.links.find(e=>e.from===1&&e.to===3).rate,100)
})
test('preset de vidro nasce com a árvore de divisores 2:1',()=>{
  const p=preset('panel');p.bonus=0
  assert.equal(p.nodes.filter(n=>n.type==='split').length,1)
  assert.equal(p.nodes.filter(n=>n.type==='merge').length,2)
  near(solve(p).totals.sold,120)
})
