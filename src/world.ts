type V = [number, number, number]
type UV = [number, number]
const { sin, cos, PI, min, max, abs, sqrt, hypot, floor, random } = Math
const TAU = PI * 2
const clamp = (x:number, lo:number, hi:number) => max(lo, min(hi,x))
const add = (a:V, b:V):V => [a[0]+b[0],a[1]+b[1],a[2]+b[2]]
const sub = (a:V, b:V):V => [a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const mul = (v:V, k:number):V => [v[0]*k,v[1]*k,v[2]*k]
const cross = (a:V,b:V):V => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const unit = (a:V) => mul(a,1/(hypot(...a)||1))
const mix = (a:V,b:V,t:number) => add(a,mul(sub(b,a),t))
const up:V = [0,1,0]
const extent = 18
const mapScale = 40
const mapSize = extent * 2 * mapScale
const mapUV = (x:number,z:number):UV => [(x+extent)*mapScale,(z+extent)*mapScale]

type Block = {
  x:number; z:number; w:number; d:number; h:number; slope:number
  kind:'wall'|'box'|'ramp'|'deck'|'cargo'; color:string; label:string
  sides:UV[]
  inkHeights:number[][]
}
const blocks:Block[] = []
function obstacle(x:number,z:number,w:number,d:number,h:number,kind:Block['kind'],color:string,label='',slope=0) {
  blocks.push({x,z,w,d,h,kind,color,label,slope,sides:[],inkHeights:[[],[],[],[]]})
}
const mango = '#ffb528', navy = '#244060', red = '#f44b3d', petrol = '#158ca4'
for (const s of [-1,1]) {
  obstacle(0,17.75*s,36,.5,1.45,'wall',navy)
  obstacle(17.75*s,0,.5,35,1.45,'wall',navy)
}
obstacle(-8,1,6,7,2.5,'deck','#678396','02')
obstacle(-8,7.5,4,6,1.25,'ramp','#596879','',-2.5/6)
obstacle(-8,-5.5,4,6,1.25,'ramp','#596879','',2.5/6)
obstacle(8,-7,6,6,2.5,'deck',navy,'03')
obstacle(8,-1,4,6,1.25,'ramp','#596879','',-2.5/6)
obstacle(8,-13,4,6,1.25,'ramp','#596879','',2.5/6)
obstacle(-12,-12,8,3.3,3.6,'cargo',mango,'CARGO')
obstacle(-14,8.8,3.5,7,3.1,'cargo',red,'09')
obstacle(-9,15,7.2,2.8,2.8,'cargo',petrol,'PORT')
obstacle(13.4,7.8,3,7.5,3,'cargo',mango,'PIER')
obstacle(14,-10,3,6,3.2,'cargo',red,'09')
obstacle(1,-13,7,3.4,3.3,'cargo',petrol,'SURUME')
obstacle(6.8,4.5,5.4,2.7,2.3,'cargo',mango,'09')
obstacle(-3.8,2.1,2.4,2.4,2.2,'box',red,'X')
obstacle(2.1,-3.3,2.8,2.8,1.65,'box','#556787','X')
obstacle(-3,-6.8,2.1,2.1,2.8,'box',mango,'X')
obstacle(7,12,2.4,2.4,2.1,'box',petrol,'X')

const topAt = (b:Block,z:number) => b.h+(z-b.z)*b.slope
function ground(x:number,z:number) {
  let y = 0
  for(const b of blocks) if(abs(x-b.x)<=b.w/2 && abs(z-b.z)<=b.d/2) y=max(y,topAt(b,z))
  return y
}
const initialPitch = -.245
const player = {x:0,z:11,y:0,yaw:0,pitch:initialPitch,dive:false,step:0,walking:0,
  climbFace:-1,needsInk:false,fall:0}
const position = ():V => [player.x,player.y,player.z]

// Wall paint runs down to the floor. Store the highest wet point in each
// 10 cm strip so movement never needs synchronous canvas readback.
function wallColumn(b:Block,face:number,p:V){
  return floor(10*(face%2?p[2]-b.z+b.d/2:p[0]-b.x+b.w/2))
}
function coatWall(b:Block,face:number,p:V,radius:number){
  const strips=b.inkHeights[face],center=wallColumn(b,face,p)
  const reach=Math.ceil(radius*7)
  for(let i=max(0,center-reach);i<=center+reach;i++){
    strips[i]=max(strips[i]??0,p[1]+radius*.85)
  }
}

function advance(dx:number,dz:number) {
  // Resolve each axis independently so movement continues along a wall.
  const p = player
  if(p.dive&&p.climbFace>=0){
    // A diagonal approach shouldn't carry the swimmer off a narrow ink trail.
    const normal=sideNormals[p.climbFace]
    if(dx*normal[0]+dz*normal[2]<0){
      if(normal[0])dz*=.2
      else dx*=.2
    }
  }
  p.climbFace=-1;p.needsInk=false
  const radius=.32
  for(const axis of ['x','z'] as const) {
    const delta = axis==='x'?dx:dz
    if(!delta) continue
    let next = clamp(p[axis]+delta,-17.5+radius,17.5-radius)
    const other = axis==='x'?'z':'x'
    for(const b of blocks) {
      const half = (axis==='x'?b.w:b.d)*.5+radius
      const side = (axis==='x'?b.d:b.w)*.5
      if(abs(next-b[axis])>=half || abs(p[other]-b[other])>=side+radius) continue
      const z = clamp(axis==='z'?next:p.z,b.z-b.d/2,b.z+b.d/2)
      const roof=topAt(b,z)
      if(roof<=p.y+.25||abs(p[axis]-b[axis])<half-.001)continue
      next=b[axis]-Math.sign(delta)*half
      if(!p.dive||b.kind==='wall'||abs(p[other]-b[other])>side||p.climbFace>=0)continue
      const face=axis==='x'?(delta<0?1:3):(delta<0?0:2)
      const strips=b.inkHeights[face],column=wallColumn(b,face,position())
      let wet=0
      for(let i=column-3;i<=column+3;i++)wet=max(wet,strips[i]??0)
      if(!wet||p.y>wet+.02){p.needsInk=true;continue}
      p.climbFace=face
      p.y=min(wet,p.y+abs(delta)*.72)
      p.needsInk=p.y>=wet && wet<roof-.25
      if(p.y>=roof-.25){
        // Clear the collision radius so gravity lands us on the roof.
        next+=Math.sign(delta)*(radius+.04)
        p.y=roof;p.climbFace=-1
      }
    }
    p[axis]=next
    p.y=max(p.y,ground(p.x,p.z))
  }
}

function movePlayer(dt:number,mx:number,my:number){
  const p=player
  p.walking=hypot(mx,my)
  const distance=(p.dive?7.8:4.65)*dt
  const count=Math.ceil(distance/.12)||1
  const dx=(cos(p.yaw)*mx+sin(p.yaw)*my)*distance/count
  const dz=(sin(p.yaw)*mx-cos(p.yaw)*my)*distance/count
  for(let j=0;j<count;j++){
    advance(dx,dz)
    if(p.climbFace>=0){p.fall=0;continue}
    const base=ground(p.x,p.z)
    p.fall+=24*dt/count
    p.y=max(base,p.y-p.fall*dt/count)
    if(p.y<=base)p.fall=0
  }
  p.step+=distance*p.walking*4
}

interface Hit { pos:V; normal:V; distance:number; block?:Block; face:number }
// Clip against the six half-spaces of a box, including a sloped upper face.
// Sides are ordered +Z, +X, -Z, -X, then roof and underside.
const sideNormals:V[] = [[0,0,1],[1,0,0],[0,0,-1],[-1,0,0]]
function trace(from:V,dir:V,limit:number):Hit {
  let distance=limit, normal:V=[0,0,0], block:Block|undefined, face=-1
  if(dir[1]<0 && -from[1]/dir[1]<limit) {
    distance=max(0,-from[1]/dir[1]); normal=up; face=4
  }
  for(const b of blocks) {
    let enter=-Infinity, exit=distance, f=-1
    const x=from[0]-b.x, z=from[2]-b.z
    const gaps=[b.d/2-z,b.w/2-x,b.d/2+z,b.w/2+x,topAt(b,from[2])-from[1],from[1]]
    const rates=[dir[2],dir[0],-dir[2],-dir[0],dir[1]-b.slope*dir[2],-dir[1]]
    for(let i=0;i<6;i++){
      const v=rates[i], gap=gaps[i]
      if(abs(v)<1e-7) {
        if(gap<0){exit=-Infinity;break}
      } else if(v<0) {
        if(gap/v>enter){enter=gap/v; f=i}
      } else exit=min(exit,gap/v)
      if(exit<enter) break
    }
    if(enter<0 || enter>exit || enter>=distance) continue
    distance=enter; block=b; face=f
    normal=f===4?unit([0,1,-b.slope]):f===5?[0,-1,0]:sideNormals[f]
  }
  return {distance,pos:add(from,mul(dir,distance)),normal,block,face}
}

function camera(aspect:number) {
  const p=player
  const forward:V=[sin(p.yaw)*cos(p.pitch),sin(p.pitch),-cos(p.yaw)*cos(p.pitch)]
  const right:V=[cos(p.yaw),0,sin(p.yaw)]
  const center=add(position(),[0,p.dive?1.18:1.65,0])
  const arm=add(mul(forward,-4.35),mul(right,min(1.04,aspect*.94)))
  const length=hypot(...arm)
  const hit=trace(center,unit(arm),length+.16)
  const dist=max(.05,hit.distance-.16)
  const eye=add(center,mul(arm,dist/length))
  const scale=max(.53,min(.84,.54/aspect))
  return {eye,forward,right,scale,dist}
}

// Project the device's angular velocity onto screen-right and gravity-up.
function motionDelta(x:number,y:number,z:number,angle:number,gravity:V|null,seconds:number):UV {
  const a=angle*PI/180
  const pitch=x*cos(a)-y*sin(a)
  const vertical=gravity && hypot(...gravity)>4?unit(gravity):[sin(a),cos(a),0]
  const yaw=x*vertical[0]+y*vertical[1]+z*vertical[2]
  const rad=clamp(seconds,0,.05)*PI/180
  const quiet=(rate:number) => abs(rate)<.6?0:rate*rad
  return [-quiet(yaw),quiet(pitch)]
}
