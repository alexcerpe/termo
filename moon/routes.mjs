// Preserve the original gentle curves on unobstructed routes. Fallback paths
// use a rectilinear visibility grid, with a cost for changing direction.
const inside=(x,y,r)=>x>r.l&&x<r.r&&y>r.t&&y<r.b
const abs=Math.abs
export function segments(d){
  const pts=[]
  for(const [_,cmd,str] of d.matchAll(/([MLQC])([^MLQC]+)/g)){
    const v=str.trim().split(/[, ]+/).map(Number)
    if(cmd==='M'||cmd==='L')pts.push(v)
    else{
      const a=pts.at(-1),end=v.slice(-2)
      for(let i=1;i<=12;i++){
        const t=i/12,s=1-t
        pts.push([0,1].map(k=>cmd==='C'?s**3*a[k]+3*s*s*t*v[k]+3*s*t*t*v[k+2]+t**3*end[k]:
          s*s*a[k]+2*s*t*v[k]+t*t*end[k]))
      }
    }
  }
  return pts
}
function hits([x,y],[u,v],r){
  if(Math.max(x,u)<=r.l||Math.min(x,u)>=r.r||Math.max(y,v)<=r.t||Math.min(y,v)>=r.b)return false
  if(x===u||y===v)return true
  const x1=(r.l-x)/(u-x),x2=(r.r-x)/(u-x),y1=(r.t-y)/(v-y),y2=(r.b-y)/(v-y)
  return Math.max(0,Math.min(x1,x2),Math.min(y1,y2))<Math.min(1,Math.max(x1,x2),Math.max(y1,y2))
}
export function crosses(points,obstacles){
  for(let i=1;i<points.length;i++)if(obstacles.some(r=>hits(points[i-1],points[i],r)))return true
  return false
}
const stub=p=>[p.x+p.dir*25,p.y+(p.dir?0:p.down?25:-25)]
function avoid(start,end,boxes){
  const a=stub(start),b=stub(end)
  const ax=[start.x,start.y],bx=[end.x,end.y]
  const sorted=xs=>[...new Set(xs)].sort((a,b)=>a-b)
  const X=sorted([a[0],b[0],(a[0]+b[0])/2,...boxes.flatMap(r=>[r.l-10,r.r+10])])
  const Y=sorted([a[1],b[1],(a[1]+b[1])/2,...boxes.flatMap(r=>[r.t-10,r.b+10])])
  const open=[],seen=new Map()
  function push(i,j,dir,dist,parent){
    const x=X[i],y=Y[j],key=(j*X.length+i)*2+dir
    if((seen.get(key)??Infinity)<=dist)return
    seen.set(key,dist)
    const score=dist+abs(x-b[0])+abs(y-b[1])
    const item={i,j,dir,dist,parent,score,key,pt:[x,y]}
    let lo=0,hi=open.length
    while(lo<hi){const mid=(lo+hi)>>1;if(open[mid].score>score)lo=mid+1;else hi=mid}
    open.splice(lo,0,item)
  }
  push(X.indexOf(a[0]),Y.indexOf(a[1]),start.dir?0:1,0,null)
  while(open.length){
    let cur=open.pop()
    if(cur.dist>seen.get(cur.key))continue
    if(cur.pt[0]===b[0]&&cur.pt[1]===b[1]){
      const pts=[bx]
      while(cur){pts.push(cur.pt);cur=cur.parent}
      pts.push(ax);pts.reverse()
      const short=[]
      for(const p of pts){
        const u=short.at(-2),v=short.at(-1)
        if(u&&((p[0]===u[0]&&p[0]===v[0])||(p[1]===u[1]&&p[1]===v[1])))short.pop()
        short.push(p)
      }
      return short
    }
    for(const [di,dj] of [[-1,0],[1,0],[0,-1],[0,1]]){
      const i=cur.i+di,j=cur.j+dj,x=X[i],y=Y[j],dir=dj?1:0
      if(x===undefined||y===undefined||boxes.some(r=>hits(cur.pt,[x,y],r)))continue
      push(i,j,dir,cur.dist+abs(x-cur.pt[0])+abs(y-cur.pt[1])+(dir===cur.dir?0:34),cur)
    }
  }
}
export function safeRoute(start,end,base,boxes,previous,roundPath){
  let pts=segments(base.d)
  const other=boxes.filter(r=>r.id!==start.id&&r.id!==end.id)
  const all=boxes.map(r=>r.id===start.id||r.id===end.id?{...r,l:r.l+10,r:r.r-10,t:r.t+10,b:r.b-10}:r)
  const collision=crosses(pts,other)||crosses(pts,all)
  if(collision){
    const turns=avoid(start,end,boxes)
    if(turns){base.d=roundPath(turns);pts=segments(base.d)}
  }
  const space=(x,y,w)=>!boxes.some(r=>x+w>r.l+9&&x-w<r.r-9&&y+16>r.t+9&&y-32<r.b-9)&&
    !previous.some(r=>abs(r.x-x)<r.w+w+6&&abs(r.y-y)<48)
  const width=base.clearance<115?42:55
  const lengths=[0]
  for(let i=1;i<pts.length;i++)lengths.push(lengths[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]))
  const len=lengths.at(-1)
  if(collision||!space(base.lx,base.ly,width)){
    let best=Infinity
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i],dist=lengths[i]-lengths[i-1]
      for(const f of [.5,.33,.67,.2,.8,.08,.92]){
        const x=a[0]+(b[0]-a[0])*f,y=a[1]+(b[1]-a[1])*f
        const mid=lengths[i-1]+dist*f
        const score=abs(mid-len/2)+Math.max(0,62-Math.min(mid,len-mid))*4
        if(score<best&&space(x,y,width)){
          best=score;base.lx=x;base.ly=y
        }
      }
    }
  }
  previous.push({x:base.lx,y:base.ly,w:width})
  return {...base,pts,len}
}
export function guides(x,y,others,scale){
  let dx=10/scale,dy=dx,gx=null,gy=null
  for(const a of others){
    if(abs(a.x-x)<dx){dx=abs(a.x-x);gx=a.x}
    if(abs(a.y-y)<dy){dy=abs(a.y-y);gy=a.y}
  }
  return {x:gx??x,y:gy??y,gx,gy}
}
