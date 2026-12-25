function buildPlayer() {
  const m=new Surume3D.Model()
  const at=(x:number,y:number,z:number):V=>[x,y,z]
  const coral='#ff6034',boot='#ff7834',metal='#344060'
  const ball=(x:number,y:number,z:number,r:V,c:string,n=10)=>m.ball(at(x,y,z),r,c,n)
  const box=(x:number,y:number,z:number,r:V,c:string)=>m.box(at(x,y,z),r,c)

  // The leg and boot geometry are shared between the two feet.
  const leg=new Surume3D.Model(), shoe=new Surume3D.Model()
  leg.rod([0,0,0],[0,-1,0],.115,dark,.09)
  shoe.box([0,.075,-.05],[.22,.078,.37],milk)
  shoe.ball([0,.15,-.05],[.135,.134,.21],boot)
  shoe.box([0,.19,.135],[.14,.05,.04],metal)
  ball(0,.65,0,[.285,.355,.225],dark)
  ball(0,.85,0,[.34,.21,.23],coral)
  m.rod(at(-.25,.86,0),at(-.36,.6,-.13),.105,metal,.095)
  m.rod(at(-.36,.6,-.13),at(.16,.72,-.46),.09,dark)
  m.rod(at(.23,.84,0),at(.42,.68,.11),.12,coral,.095)
  m.rod(at(.42,.68,.11),at(.49,.74,-.18),.104,dark,.084)
  ball(.5,.75,-.18,[.12,.11,.11],milk)
  // Diving helmet, seal, radio fins and ear protectors.
  ball(0,1.245,0,[.452,.398,.427],coral,18)
  ball(0,1.198,0,[.468,.133,.448],dark,18)
  ball(0,1.094,.01,[.397,.103,.366],boot,14)
  for(const s of [-1,1]) {
    m.rod(at(.263*s,1.46,.035),at(.351*s,1.737,.046),.153,coral,.041,6)
    m.rod(at(.317*s,1.604,.04),at(.351*s,1.748,.046),.087,dark,.036,6)
    m.rod(at(.365*s,1.215,0),at(.47*s,1.215,0),.183,dark,.17,14)
    m.rod(at(.45*s,1.215,0),at(.50*s,1.215,0),.128,milk,.116,12)
    m.rod(at(.495*s,1.215,0),at(.52*s,1.215,0),.07,turquoise)
    box(.081*s,1.202,.445,[.045,.092,.018],turquoise)
  }
  for(let j=0;j<9;j++) {
    const a=.22+PI*j/10,b=a+PI/10
    const pt=(x:number,t:number)=>at(x,1.245+.407*sin(t),.437*cos(t))
    m.quad(pt(-.062,a),pt(.062,a),pt(.062,b),pt(-.062,b),milk,undefined,up)
  }
  // Paint canister and hose on the back.
  box(0,.70,.205,[.415,.522,.22],metal)
  m.rod(at(-.056,.475,.335),at(-.056,.94,.335),.148,turquoise,.148,14)
  for(const y of [.46,.935])m.rod(at(-.056,y-.043,.335),at(-.056,y+.042,.335),.164,dark,.164,14)
  for(const y of [.48,.87])m.rod(at(-.056,y,.335),at(-.056,y+.032,.335),.159,milk)
  box(-.09,.71,.48,[.045,.22,.018],'#bdfff4')
  m.rod(at(.08,.55,.3),at(.43,.46,.22),.042,dark)
  m.rod(at(.43,.46,.22),at(.55,.78,0),.042,dark)

  // The weapon pivots separately with the aim pitch.
  const gun=new Surume3D.Model(), flash=new Surume3D.Model()
  const barrel=(d:number):V=>[0,0,-d]
  gun.rod(barrel(0),barrel(.62),.154,milk,.14,12)
  gun.rod(barrel(-.055),barrel(.014),.134,dark,.152,14)
  gun.rod(barrel(-.069),barrel(-.055),.09,turquoise,.09,12)
  gun.rod(barrel(.13),barrel(.48),.157,metal,.157,12)
  gun.rod(barrel(.53),barrel(.81),.107,coral)
  gun.rod(barrel(.78),barrel(.88),.128,dark)
  gun.rod(barrel(.79),barrel(.835),.133,turquoise)
  flash.ball(barrel(.93),[.12,.12,.12],turquoise,8)

  const swimmer=new Surume3D.Model()
  swimmer.ball([0,.03,0],[.44,.13,.65],turquoise,12)
  swimmer.rod([0,.055,0],[0,.34,.22],.16,navy,.02,6)
  const bomb=new Surume3D.Model()
  bomb.ball([0,0,0],[.24,.24,.24],navy,12)
  bomb.rod([0,-.06,0],[0,.06,0],.25,turquoise)
  bomb.rod([0,.20,0],[0,.29,0],.104,mango)
  return {body:m,leg,shoe,gun,flash,swimmer,bomb,turquoise,milk}
}

type Shot={from:V,hit:Hit,t:number,life:number,bomb:boolean}
type Drop={pos:V,vel:V,life:number,r:number}
const shots:Shot[]=[], drops:Drop[]=[]
let shotClock=0
let bombTime=-1

function updateWeapon(cam:ReturnType<typeof camera>,dt:number,time:number){
  shotClock=max(0,shotClock-dt)
  if(!player.dive){
    if(throwBomb){
      fire(cam,true)
      bombTime=time
    } else if((contacts.has('mainFire')||shotRequested)&&shotClock<=0){
      fire(cam,false)
      shotClock=.108
    }
  }
  throwBomb=shotRequested=false
}

function fire(cam:ReturnType<typeof camera>,bomb:boolean) {
  const aim=trace(cam.eye,cam.forward,36)
  const hand=add(position(),[0,.9,0])
  const muzzle=add(add(hand,mul(cam.right,.55)),mul(cam.forward,.88))
  const arm=sub(muzzle,hand)
  const from=trace(hand,unit(arm),hypot(...arm)+.04).face<0?muzzle:hand
  let target=aim.pos
  if(bomb) {
    // A high throw still lands in the yard.
    const range=min(10,hypot(target[0]-from[0],target[2]-from[2]))
    const x=clamp(from[0]+sin(player.yaw)*range,-17.4,17.4)
    const z=clamp(from[2]-cos(player.yaw)*range,-17.4,17.4)
    target=[x,ground(x,z),z]
  } else {
    target=add(target,[(random()-.5)*.55,0,(random()-.5)*.55])
  }
  const delta=sub(target,from),length=hypot(...delta)
  let hit=trace(from,unit(delta),length+.5)
  if(bomb) {
    hit={pos:target,normal:up,face:4,distance:length}
  }
  shots.push({from,hit,t:0,life:bomb?.56:max(.025,hit.distance/27),bomb})
}
function burst(hit:Hit,bomb:boolean,gpu:Renderer) {
  if(hit.face<0)return
  paintHit(gpu,hit,bomb?2.65:.44+random()*.22)
  const speed=bomb?8:3
  for(let i=0;i<(bomb?44:6);i++){
    const vel=add(mul(hit.normal,speed*.45),[(random()-.5)*speed,random()*speed*.5,(random()-.5)*speed])
    drops.push({pos:hit.pos,vel,life:.18+random()*(bomb?.42:.13),r:(.03+random()*.09)*(bomb?2:1)})
  }
}
function projectiles(dt:number,gpu:Renderer) {
  const m=gpu.effects
  m.reset()
  for(let i=shots.length-1;i>=0;i--){
    const s=shots[i],prev=s.t
    s.t=min(1,s.t+dt/s.life)
    const sample=(f:number):V=>{
      const pos=mix(s.from,s.hit.pos,f)
      if(s.bomb)pos[1]+=4*f*(1-f)*2.9
      return pos
    }
    const pos=sample(s.t)
    if(s.bomb){
      const start=sample(prev),step=sub(pos,start)
      const hit=trace(start,unit(step),hypot(...step))
      if(hit.face>=0){s.hit=hit;s.t=1}
    }
    if(s.t>=1) {
      burst(s.hit,s.bomb,gpu);shots.splice(i,1)
    } else if(s.bomb){
      m.bomb(pos)
    } else {
      m.ball(pos,[.104,.095,.108],turquoise)
      m.ball(sample(max(0,s.t-.037)),[.057,.054,.056],turquoise)
    }
  }
  for(let i=drops.length-1;i>=0;i--){
    const d=drops[i]
    d.vel[1]-=15*dt;d.life-=dt;d.pos=add(d.pos,mul(d.vel,dt))
    if(d.life<0||d.pos[1]<0){drops.splice(i,1);continue}
    const r=d.r*min(1,d.life*6)
    m.ball(d.pos,[r,r*1.35,r],i%5?turquoise:'#98fff0')
  }
}
