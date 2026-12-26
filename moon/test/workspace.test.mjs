import test from 'node:test'
import assert from 'node:assert/strict'
import {preset,solve,sizeFleet} from '../engine.mjs'
import {defaultFleet} from '../fleet.mjs'
import {insertJunction} from '../planner.mjs'
import {archiveCopy,forget,copies,encodeProject,decodeProject} from '../projects.mjs'
import {segments,crosses,guides,safeRoute} from '../routes.mjs'

test('links m1 originais continuam abrindo a frota e as esteiras personalizadas',()=>{
  const p=sizeFleet('refined',defaultFleet())
  p.name='São João 🌒';p.edges[0].mk=7;p.edges[0].cap=10
  const slim=JSON.parse(Buffer.from(encodeProject(p),'base64url').toString())
  slim[3].forEach(n=>n.splice(11))
  const old=Buffer.from(JSON.stringify(slim)).toString('base64url')
  const copy=decodeProject(old)
  assert.equal(copy.name,p.name)
  assert.deepEqual(copy.nodes[0].fleet,p.nodes[0].fleet)
  assert.equal(copy.edges[0].mk,7)
  assert.equal(copy.edges[0].cap,10)
  assert.deepEqual(solve(copy).totals,solve(p).totals)
})
test('compartilhamento conserva junções, distribuição e coleta à distância',()=>{
  const p=insertJunction(sizeFleet('glass',{...defaultFleet(),mode:'away',rRate:67}),'1-6','split')
  p.nodes.at(-1).even=true
  const code=encodeProject(p),q=decodeProject(code)
  assert.equal(q.nodes.at(-1).even,true)
  assert.equal(q.nodes[0].fleet.rRate,67)
  assert.equal(code,encodeProject(q))
  assert.deepEqual(solve(q).totals,solve(p).totals)
  assert.throws(()=>decodeProject('incorreto'))
})
test('trocar de projeto conserva cópias independentes sem duplicar o mesmo estado',t=>{
  const data=new Map()
  const prev=globalThis.localStorage
  globalThis.localStorage={getItem:key=>data.get(key),setItem:(key,v)=>data.set(key,v)}
  t.after(()=>{if(prev)globalThis.localStorage=prev;else delete globalThis.localStorage})
  const p=preset('panel')
  archiveCopy(p);archiveCopy(p)
  const old=copies()[0]
  p.name='Outra fábrica';archiveCopy(p)
  assert.equal(copies().length,2)
  assert.notEqual(old.p.name,p.name)
  forget(old.id);assert.equal(copies().length,1)
  assert.equal(copies()[0].p.name,p.name)
})
test('esteiras contornam um equipamento intermediário e preservam seus conectores',()=>{
  const start={x:224,y:88,dir:1,id:1},end={x:716,y:88,dir:-1,id:3}
  const boxes=[0,358,716].map((x,i)=>({l:x-10,r:x+234,t:-10,b:194,id:i+1}))
  const base={d:'M224,88 C275,88 680,88 716,88',lx:470,ly:88,clearance:Infinity}
  assert.ok(crosses(segments(base.d),[boxes[1]]))
  const path=safeRoute(start,end,base,boxes,[],pts=>'M'+pts.join(' L'))
  assert.deepEqual(path.pts[0],[224,88])
  assert.deepEqual(path.pts.at(-1),[716,88])
  assert.ok(!crosses(path.pts,[boxes[1]]))
  assert.ok(path.ly<0||path.ly>184)
  assert.ok(path.len>492)
})
test('alinhamento magnético leva em conta o zoom',()=>{
  assert.deepEqual(guides(10,15,[{x:0,y:20}],.5),{x:0,y:20,gx:0,gy:20})
  assert.deepEqual(guides(10,15,[{x:0,y:20}],2),{x:10,y:15,gx:null,gy:null})
})

