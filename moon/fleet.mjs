// The published area is not the rate of delivered dust. Only use it in the
// explicitly labelled geometric scenario. Measurements always take priority.
export const ROBOTS = {
  j:{name:'J.O.O.N.A.S.',art:'joonas',width:5.6,speed:2,bin:60},
  r:{name:'R.O.N.I.',art:'roni',width:8,speed:5,bin:500}
}
export const MAX_DENSITY=0.1
// Away from the player, the documented JOONAS sweep is 4.41 m²/s.
// RONI has no confirmed offline rate. A supplied measurement supersedes its ceiling.
export const AWAY_J=4.41*60*MAX_DENSITY
export const RECEIVER={interval:0.35,bin:100,unit:1}
export const peak=k=>ROBOTS[k].width*ROBOTS[k].speed*60*MAX_DENSITY
export function defaultFleet(){
  return {j:12,r:40,mode:'peak',receivers:0}
}
export function validFleet(f){
  const count=v=>Number.isInteger(v)&&v>=0&&v<=9999
  const rate=v=>Number.isFinite(v)&&v>0&&v<=1000000
  if(!f||!count(f.j)||!count(f.r)||!(f.j+f.r)||!count(f.receivers))return false
  if(!['peak','unit','sample','away'].includes(f.mode))return false
  if(f.mode==='unit'&&((f.j&&!rate(f.jRate))||(f.r&&!rate(f.rRate))))return false
  if(f.mode==='away'&&f.rRate!=null&&!rate(f.rRate))return false
  if(f.mode==='sample'&&(!rate(f.kg)||!rate(f.minutes)))return false
  return true
}
export function collection(f,belt){
  if(!validFleet(f))throw Error('Informe a frota e as medições dos robôs em uso.')
  const unit=k=>f.mode==='away'?(k==='j'?AWAY_J:f.rRate??peak('r')):f.mode==='unit'?f[k+'Rate']:peak(k)
  const raw=f.mode==='sample'?f.kg/f.minutes:
    ['j','r'].reduce((sum,k)=>sum+(f[k]?f[k]*unit(k):0),0)
  const per=Math.min(belt*RECEIVER.unit,60*RECEIVER.unit/RECEIVER.interval)
  const minimum=Math.max(1,Math.ceil(raw/per-1e-9))
  if(!Number.isFinite(raw)||raw<=0||raw>1e6||minimum>9999)throw Error('Divida a frota em grupos menores.')
  const receivers=f.receivers||minimum
  const available=Math.min(raw,per*receivers)
  return {raw,per,minimum,receivers,available,blocked:raw-available,buffer:receivers*RECEIVER.bin}
}
