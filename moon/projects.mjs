import {valid,solve} from './engine.mjs'
import {serialTypes} from './planner.mjs'

export const storage='moongraph.v1'
const archive=storage+'.projects'
const load=key=>{try{return JSON.parse(localStorage.getItem(key))}catch{return null}}
export function copies(){
  const list=load(archive)
  return Array.isArray(list)?list.filter(c=>c&&typeof c.id==='string'&&/^[a-z0-9]+$/.test(c.id)&&Number.isFinite(c.time)&&valid(c.p)):[]
}
export function archiveCopy(p,force=false){
  const list=copies()
  if(!force&&list.some(item=>JSON.stringify(item.p)===JSON.stringify(p)))return
  const time=Date.now()
  localStorage.setItem(archive,JSON.stringify([{id:time.toString(36)+Math.random().toString(36).slice(2,7),time,p},...list]))
}
export function forget(id){
  localStorage.setItem(archive,JSON.stringify(copies().filter(c=>c.id!==id)))
}
export function encodeProject(project){
  const slim=[project.name,project.mk,project.bonus,project.nodes.map(n=>[n.id,serialTypes.indexOf(n.type),n.qty,n.x,n.y,+n.rev,n.mx,n.my,+n.mrev,n.fleet??null,n.intakeMk??null,n.material??null,!!n.even]),project.edges.map(e=>[e.from,e.to,e.lanes,e.cap,e.mk??null])]
  const bytes=new TextEncoder().encode(JSON.stringify(slim))
  return btoa(String.fromCharCode(...bytes)).replaceAll('/','_').replaceAll('+','-')
}
export function decodeProject(hash){
  if(hash.length>200000)throw Error()
  const bytes=Uint8Array.from(atob(hash.replaceAll('_','/').replaceAll('-','+')),c=>c.charCodeAt(0))
  const [name,mk,bonus,nodes,edges]=JSON.parse(new TextDecoder().decode(bytes))
  const p={version:1,name,mk,bonus,nodes:nodes.map(([id,i,qty,x,y,rev,mx,my,mrev,fleet,intakeMk,material,even])=>({id,type:serialTypes[i],qty,x,y,rev:!!rev,mx,my,mrev:!!mrev,fleet,intakeMk,material,even})),edges:edges.map(([from,to,lanes,cap,mk])=>({from,to,lanes,cap,mk}))}
  if(!valid(p))throw Error()
  solve(p)
  return p
}
