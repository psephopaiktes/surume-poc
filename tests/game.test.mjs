import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

// Exercise the actual handlers with deterministic input, permission results
// and clocks. This does not test the OS permission sheet or physical sensor.
const source = ['world','stage','input','actors'].map(n=>readFileSync('.build/'+n+'.js','utf8')).join('\n')
function game(overrides={},angle=90) {
  const nodes = new Map()
  const listeners = new Map(), timers = new Map()
  const window = {
    isSecureContext:true,DeviceMotionEvent:{},
    addEventListener(name,fn){listeners.set(name,fn)},
    removeEventListener(name){listeners.delete(name)},
    setTimeout(fn){timers.set(1,fn);return 1},
    clearTimeout(id){timers.delete(id)},
    ...overrides
  }
  const document = {
    hidden:false,
    addEventListener(){},
    getElementById(id){
      if(!nodes.has(id))nodes.set(id,{
        value:1,checked:id==='assist',hidden:id==='chart'||id==='cheer',
        addEventListener(name,fn){this['on'+name]=fn},animate(){},querySelector(){return this},
        classList:{add(){},remove(){}},style:{},dataset:{},setPointerCapture(){},setAttribute(){},
        removeAttribute(){delete this.dataset.error},
        hasAttribute(){return 'error' in this.dataset},
        showModal(){this.open=true}, close(){this.open=false}
      })
      return nodes.get(id)
    }
  }
  const ctx={document,window,listeners,timers,atlas:{},clearTimeout(){},HTMLDialogElement:{prototype:{closedBy:''}},innerWidth:844,innerHeight:390, screen:{orientation:{angle}}}
  return runInNewContext(source+`
  function pointer(fn,id,x,y,timeStamp,type='pointermove'){
    fn({pointerId:id,clientX:x,clientY:y,timeStamp,type,button:0})
  }
  installMotionControls()
  ;({player,trace,advance,camera,ground,motionDelta,onMotion,assist,shots,fire,
    element,showMotionPrompt,allowMotion,motionPrompt,gyroButton,listeners,timers,
    document,installEdgeSwipe,installControls,paused,refreshMap,resetInputs,
    movePlayer,coatWall,blocks,updateWeapon,
    hold:(control,id)=>beginTouch({pointerId:id,clientX:660,clientY:211,button:0},control),
    tap:id=>element(id).onpointerdown({button:0,pointerId:27,isPrimary:false,preventDefault(){}}),
    start:(...a)=>pointer(beginTouch,...a),
    move:(...a)=>pointer(changeTouch,...a),
    end:(...a)=>pointer(endTouch,...a,'pointerup'),
    cancel:(...a)=>pointer(endTouch,...a,'pointercancel'),
    input:()=>({moveX,moveY,throwBomb})})
  `,ctx)
}
const approx=(a,b)=>assert.ok(Math.abs(a-b)<.0001, a+' != '+b)

test('permission is requested in the explicit click, ON waits for actual gyro data',async()=>{
  let calls=0
  const g=game({DeviceMotionEvent:{requestPermission(){calls++;return Promise.resolve('granted')}}})
  g.showMotionPrompt()
  assert.equal(calls,0)
  assert.equal(g.element('touchOnly').hidden,true)
  const request=g.allowMotion.onclick()
  assert.equal(calls,1)
  assert.equal(g.listeners.size,0)
  await request
  assert.equal(g.motionPrompt.open,true)
  const motion=g.listeners.get('devicemotion')
  motion({rotationRate:{alpha:null,beta:null,gamma:null}})
  assert.notEqual(g.gyroButton.dataset.state,'on')
  motion({timeStamp:200,rotationRate:{alpha:0,beta:0,gamma:0}})
  assert.equal(g.motionPrompt.open,false)
  assert.equal(g.gyroButton.dataset.state,'on')
  assert.equal(g.gyroButton.hidden,true)
  assert.equal(g.timers.size,0)
  g.gyroButton.onclick()
  assert.equal(g.listeners.get('devicemotion'),motion)
  assert.equal(g.motionPrompt.open,false)
})

test('denied permission stays visible and can be retried',async()=>{
  let result='denied'
  const g=game({DeviceOrientationEvent:{requestPermission:async()=>result}})
  g.showMotionPrompt()
  await g.allowMotion.onclick()
  assert.equal(g.listeners.size,0)
  assert.equal(g.motionPrompt.open,true)
  assert.match(g.element('motionMessage').textContent,/許可されていません/)
  assert.equal(g.element('touchOnly').hidden,false)
  assert.equal(g.allowMotion.disabled,false)
  result='granted'
  await g.allowMotion.onclick()
  assert.ok(g.listeners.has('devicemotion'))
  assert.ok(g.listeners.has('deviceorientation'))
})

test('orientation fallback crosses north smoothly, then yields to rotation rate',async()=>{
  const g=game({DeviceOrientationEvent:{}})
  g.showMotionPrompt()
  await g.allowMotion.onclick()
  const orient=g.listeners.get('deviceorientation')
  orient({alpha:null,beta:null,gamma:null,timeStamp:300})
  assert.equal(g.motionPrompt.open,true)
  orient({alpha:359,beta:0,gamma:-90,timeStamp:320})
  orient({alpha:1,beta:0,gamma:-90,timeStamp:340})
  assert.equal(g.motionPrompt.open,false)
  approx(g.player.yaw,-2*Math.PI/180)
  orient({alpha:1,beta:0,gamma:-92,timeStamp:360})
  approx(g.player.pitch,-.245+2*Math.PI/180)
  g.listeners.get('devicemotion')({timeStamp:362,rotationRate:{alpha:0,beta:null,gamma:0}})
  assert.equal(g.listeners.has('deviceorientation'),true)
  g.listeners.get('devicemotion')({timeStamp:365,rotationRate:{alpha:0,beta:6,gamma:0}})
  assert.equal(g.listeners.has('deviceorientation'),false)
  approx(g.player.yaw,-2*Math.PI/180)
})

test('orientation-only devices can request permission and start',async()=>{
  const g=game({DeviceMotionEvent:undefined,DeviceOrientationEvent:{requestPermission:async()=>'granted'}})
  g.showMotionPrompt()
  await g.allowMotion.onclick()
  assert.equal(g.listeners.size,1)
  g.listeners.get('deviceorientation')({alpha:15,beta:0,gamma:-80,timeStamp:400})
  assert.equal(g.gyroButton.dataset.state,'on')
})

test('no permission API, no data, insecure origin and manual fallback',async()=>{
  const g=game()
  g.showMotionPrompt()
  await g.allowMotion.onclick()
  assert.ok(g.listeners.has('devicemotion'))
  g.timers.get(1)()
  assert.match(g.element('motionMessage').textContent,/入力が届きません/)
  assert.equal(g.listeners.size,0)
  g.element('touchOnly').onclick()
  assert.equal(g.motionPrompt.open,false)
  assert.equal(g.gyroButton.hidden,false)
  g.gyroButton.onclick()
  assert.equal(g.motionPrompt.open,true)
  const insecure=game({isSecureContext:false})
  insecure.showMotionPrompt()
  await insecure.allowMotion.onclick()
  assert.match(insecure.element('motionMessage').textContent,/HTTPS/)
  assert.equal(insecure.listeners.size,0)
})

test('dismissing the prompt invalidates a pending permission response',async()=>{
  const g=game({DeviceMotionEvent:{requestPermission:async()=>'granted'}})
  g.showMotionPrompt()
  const pending=g.allowMotion.onclick()
  g.motionPrompt.oncancel({preventDefault(){}})
  await pending
  assert.equal(g.listeners.size,0)
  assert.equal(g.gyroButton.dataset.state,'off')
})

test('left thumb anchor is relative, two contacts remain independent',()=>{
  const g=game()
  g.start(11,166,270,10)
  g.move(11,166,180,55)
  g.hold('dive',7)
  assert.equal(g.player.dive,true)
  approx(g.input().moveY,1)
  g.move(7,640,210,200)
  g.move(7,690,210,355)
  g.end(7,730,210,370)
  assert.ok(g.player.yaw>0)
  assert.equal(g.player.dive,false)
  assert.equal(g.input().throwBomb,false)
  approx(g.input().moveY,1)
  g.cancel(11,166,180,390)
  approx(g.input().moveY,0)
})
test('main fire is manual, repeats while held, and a short tap still fires once',()=>{
  const g=game()
  const tick=()=>g.updateWeapon(g.camera(2),.04,1)
  tick()
  assert.equal(g.shots.length,0)
  g.hold('mainFire',1)
  tick();tick();tick();tick()
  assert.equal(g.shots.length,2)
  assert.ok(g.shots.every(s=>!s.bomb))
  g.end(1,660,211,240)
  for(let i=0;i<5;i++)tick()
  assert.equal(g.shots.length,2)
  g.hold('mainFire',2)
  g.end(2,660,211,300)
  tick()
  assert.equal(g.shots.length,3)
  g.hold('mainFire',3)
  g.hold('dive',4)
  for(let i=0;i<5;i++)tick()
  assert.equal(g.shots.length,3)
  g.resetInputs()
  tick()
  assert.equal(g.shots.length,3)
  assert.equal(g.player.dive,false)
})
test('sub fires once per press, cancellation and a flick on empty space never throw',()=>{
  const g=game()
  g.start(1,550,281,10)
  g.move(1,550,180,50)
  assert.equal(g.player.dive,false)
  g.end(1,550,170,70)
  assert.equal(g.input().throwBomb,false)
  assert.ok(g.player.pitch>-.245)
  g.hold('sub',3)
  g.cancel(3,660,211,80)
  g.updateWeapon(g.camera(2),.02,1)
  assert.equal(g.shots.length,0)
  g.hold('sub',4)
  for(let i=0;i<10;i++)g.updateWeapon(g.camera(2),.04,1+i*.04)
  assert.equal(g.shots.length,1)
  assert.ok(g.shots[0].bomb)
})
test('bottom row works with a captured stick and live map without pausing fire or movement',()=>{
  const g=game()
  g.installControls()
  const positions=[]
  g.element('location').getContext=()=>new Proxy({translate:(x,y)=>positions.push([x,y])},
    {get:(t,k)=>t[k]??(()=>{})})
  g.start(1,130,260,10)
  g.move(1,130,190,20)
  g.hold('mainFire',2)
  g.tap('map')
  g.element('map').onclick({detail:1})
  assert.equal(g.element('chart').hidden,false)
  assert.equal(g.paused(),false)
  g.refreshMap(.01)
  g.player.yaw=1
  g.tap('nice')
  g.tap('reset')
  assert.equal(g.element('cheer').hidden,false)
  approx(g.player.yaw,0)
  approx(g.input().moveY,1)
  for(let i=0;i<10;i++){
    g.movePlayer(.02,g.input().moveX,g.input().moveY)
    g.updateWeapon(g.camera(2),.02,i*.02)
    g.refreshMap(i*.02)
  }
  assert.ok(positions.length>1)
  assert.ok(positions.at(-1)[1]<positions[0][1])
  assert.equal(g.shots.length,2)
  g.end(2,660,211,260)
  g.start(3,565,135,275)
  g.end(3,565,135,280)
  assert.equal(g.element('chart').hidden,true)
  approx(g.input().moveY,1)
  g.end(1,130,190,310)
  approx(g.input().moveY,0)
})
test('a drag on the empty right half only moves the camera',()=>{
  const g=game()
  g.start(2,650,240,100)
  g.move(2,677,245,150)
  g.move(2,776,252,221)
  g.end(2,779,252,254)
  assert.equal(g.input().throwBomb,false)
  assert.equal(g.player.dive,false)
  assert.ok(g.player.yaw>.5)
  assert.ok(g.player.pitch<-.245)
})
test('vertical drags and gyro pitch combine on the right side, main and dive',()=>{
  for(const control of ['look','mainFire','dive']){
    const g=game()
    const sample=(timeStamp,beta)=>g.onMotion({timeStamp,rotationRate:{alpha:0,beta,gamma:0}})
    sample(100,0)
    assert.equal(g.gyroButton.dataset.state,'on')
    g.hold(control,2)
    const initial=g.player.pitch
    g.move(2,660,171,110)
    const up=g.player.pitch
    assert.ok(up>initial,control+' swipe up')
    approx(g.player.yaw,0)
    sample(120,-20)
    approx(g.player.pitch,up+.4*Math.PI/180)
    g.move(2,680,211,130)
    approx(g.player.pitch,initial+.4*Math.PI/180)
    approx(g.player.yaw,20*Math.PI/(844*.47))
    g.move(2,680,251,140)
    assert.ok(g.player.pitch<initial,control+' swipe down')
    g.end(2,680,251,150)
  }
})
test('same screen-relative movement on both landscape orientations and portrait',()=>{
  const {motionDelta}=game()
  for(const [angle,x,y] of [[90,30,-15],[-90,-30,15],[0,15,30]]) {
    const [yaw,pitch]=motionDelta(x,y,0,angle,null,.02)
    approx(yaw,-.6*Math.PI/180)
    approx(pitch,.3*Math.PI/180)
  }
  const [x,y]=motionDelta(0,.25,0,90,null,.02)
  approx(x,0);approx(y,0)
})
test('gyro-only mode skips drag, gravity sign is normalized',()=>{
  for (const sign of [-1,1]) {
    const g=game()
    const motion={rotationRate:{alpha:45,beta:-10,gamma:0},accelerationIncludingGravity:{x:9.8*sign,y:0,z:0}}
    g.onMotion({...motion,timeStamp:1000})
    g.onMotion({...motion,timeStamp:1020})
    approx(g.player.yaw,-.9*Math.PI/180)
    approx(g.player.pitch,-.245+.2*Math.PI/180)
    g.assist.checked=false
    g.start(1,550,240,1100)
    g.move(1,565,295,1190)
    g.end(1,730,270,1400)
    approx(g.player.yaw,-.9*Math.PI/180)
    approx(g.player.pitch,-.245+.2*Math.PI/180)
  }
})
test('landscape pitch uses rotationRate.beta, independently of yaw and roll',()=>{
  for(const angle of [90,270,-90]){
    const g=game({},angle)
    const side=angle===90?1:-1
    const rotate=(timeStamp,beta,gamma=0)=>g.onMotion({
      timeStamp,rotationRate:{alpha:0,beta,gamma},
      accelerationIncludingGravity:{x:side*9.8,y:0,z:0}
    })
    rotate(10,0)
    rotate(30,-side*40)
    approx(g.player.pitch,-.245+.8*Math.PI/180)
    approx(g.player.yaw,0)
    rotate(50,0,50)
    approx(g.player.pitch,-.245+.8*Math.PI/180)
    rotate(70,side*40)
    approx(g.player.pitch,-.245)
    g.element('flipY').checked=true
    rotate(90,-side*40)
    approx(g.player.pitch,-.245-.8*Math.PI/180)
  }
})
test('recenter preserves movement and gyro and ignores the previous sensor frame',async()=>{
  const g=game()
  g.showMotionPrompt()
  await g.allowMotion.onclick()
  const motion=g.listeners.get('devicemotion')
  const rotate=timeStamp=>motion({timeStamp,rotationRate:{alpha:30,beta:-40,gamma:0}})
  rotate(10);rotate(30)
  g.start(1,106,250,31)
  g.move(1,106,180,34)
  g.element('reset').onclick()
  rotate(50)
  approx(g.input().moveY,1)
  approx(g.player.yaw,0)
  approx(g.player.pitch,-.245)
  assert.equal(g.listeners.get('devicemotion'),motion)
  rotate(70)
  approx(g.player.yaw,-.6*Math.PI/180)
  approx(g.player.pitch,-.245+.8*Math.PI/180)
})
test('recenter also drops the old deviceorientation basis',async()=>{
  const g=game({DeviceMotionEvent:undefined,DeviceOrientationEvent:{}})
  g.showMotionPrompt()
  await g.allowMotion.onclick()
  const orient=g.listeners.get('deviceorientation')
  orient({alpha:0,beta:0,gamma:-60,timeStamp:100})
  orient({alpha:2,beta:0,gamma:-60,timeStamp:120})
  g.element('reset').onclick()
  orient({alpha:28,beta:0,gamma:-80,timeStamp:140})
  approx(g.player.yaw,0)
  approx(g.player.pitch,-.245)
  orient({alpha:28,beta:0,gamma:-82,timeStamp:160})
  approx(g.player.pitch,-.245+2*Math.PI/180)
})
test('only vertical edge swipes request and exit fullscreen, with native scrolling on rejection',async()=>{
  const g=game(), edge=g.element('game'), handlers={}, classes=new Set()
  edge.classList={
    add:name=>classes.add(name),remove:name=>classes.delete(name),contains:name=>classes.has(name)
  }
  edge.addEventListener=(type,fn)=>{handlers[type]=fn}
  const doc=g.document
  const root=doc.documentElement={requestFullscreen:async()=>{doc.fullscreenElement=root}}
  doc.exitFullscreen=async()=>{doc.fullscreenElement=null}
  doc.fullscreenEnabled=false
  g.installEdgeSwipe()
  assert.equal(handlers.pointerdown,undefined)
  assert.equal(classes.size,0)
  doc.fullscreenEnabled=true
  g.installEdgeSwipe()
  const swipe=(dx,dy,target=edge)=>{
    const start={pointerId:1,button:0,target,clientX:10,clientY:220}
    handlers.pointerdown(start)
    return handlers.pointerup({...start,clientX:10+dx,clientY:220+dy})
  }
  await swipe(0,-120,g.element('arena'))
  await swipe(100,-60)
  await swipe(0,-6)
  handlers.pointerdown({pointerId:2,button:0,target:edge,clientX:8,clientY:220})
  handlers.pointercancel({pointerId:2})
  await handlers.pointerup({pointerId:2,clientX:8,clientY:80})
  assert.equal(doc.fullscreenElement,undefined)
  await swipe(0,-80)
  assert.equal(doc.fullscreenElement,root)
  await swipe(0,80)
  assert.equal(doc.fullscreenElement,null)
  root.requestFullscreen=async()=>{throw Error('not allowed')}
  await swipe(0,-80)
  assert.equal(classes.size,0)
})
test('a ramp reaches the raised deck and a side wall blocks walking',()=>{
  const g=game()
  Object.assign(g.player,{x:-8,z:11})
  for(let i=0;i<80;i++)g.advance(0,-.1)
  approx(g.player.y,2.5)
  Object.assign(g.player,{x:0,y:0,z:2.1})
  for(let i=0;i<80;i++)g.advance(-.1,0)
  approx(g.player.x,-2.28)
  const slope=g.trace([-8,5,7.5],[0,-1,0],10)
  approx(slope.pos[1],1.25)
})
test('only the painted face supports a dive, letting go drops the player',()=>{
  const g=game(), p=g.player
  const box=g.blocks.find(b=>b.x===-3.8)
  Object.assign(p,{x:-3.8,z:3.7,dive:true})
  const push=n=>{for(let i=0;i<n;i++)g.movePlayer(1/60,0,1)}
  push(20)
  assert.equal(p.y,0)
  assert.ok(p.needsInk)
  g.coatWall(box,2,[-3.8,2,.9],.55)
  push(20)
  assert.equal(p.y,0)
  g.coatWall(box,0,[-3.8,.35,3.3],.55)
  push(40)
  assert.ok(p.y>.5&&p.y<1)
  assert.ok(p.needsInk)
  p.dive=false
  push(30)
  assert.equal(p.climbFace,-1)
  assert.equal(p.y,0)
  g.coatWall(box,0,[-3.8,2,3.3],.55)
  push(12)
  assert.equal(p.y,0)
  p.dive=true
  push(10)
  assert.equal(p.climbFace,0)
  assert.ok(p.y>0 && p.y<box.h)
  push(16)
  assert.equal(p.climbFace,-1)
  approx(p.y,box.h)
  assert.ok(p.z<3.3)
  g.movePlayer(.05,0,0)
  approx(p.y,box.h)
})
test('all four wall normals lead over the lip, the perimeter stays closed',()=>{
  for(const [face,x,z] of [[0,0,1],[1,1,0],[2,0,-1],[3,-1,0]]){
    const g=game(),p=g.player
    const box=g.blocks.find(b=>b.x===2.1)
    Object.assign(p,{x:box.x+x*1.77,z:box.z+z*1.77,dive:true})
    g.coatWall(box,face,[p.x,1.4,p.z],.55)
    g.movePlayer(.05,-x,z)
    assert.equal(p.climbFace,face)
    for(let i=0;i<6;i++)g.movePlayer(.05,-x,z)
    assert.equal(p.climbFace,-1)
    approx(g.ground(p.x,p.z),box.h)
    approx(p.y,box.h)
  }
  const g=game()
  Object.assign(g.player,{x:0,z:16.8,dive:true})
  g.coatWall(g.blocks.find(b=>b.z===17.75),2,[0,1.4,17.5],.6)
  for(let i=0;i<30;i++)g.movePlayer(.05,0,-1)
  approx(g.player.z,17.18)
  approx(g.player.y,0)
})
test('ray, muzzle and bomb aim into the yard and walls stop shots',()=>{
  const g=game()
  const cam=g.camera(2.1)
  const aim=g.trace(cam.eye,cam.forward,36)
  assert.equal(aim.face,4)
  g.fire(cam,false);g.fire(cam,true)
  assert.equal(g.shots.length,2)
  const [shot,bomb]=g.shots
  assert.equal(shot.hit.face,4)
  approx(shot.hit.pos[1],0)
  assert.equal(bomb.bomb,true)
  assert.equal(bomb.hit.pos[1],0)
  const wall=g.trace([6.8,1,11],[0,0,-1],18)
  assert.equal(wall.face,0)
  approx(wall.pos[2],5.85)
})
test('static build is self-contained',()=>{
  const html=readFileSync('docs/index.html','utf8')
  assert.match(html,/function runGame\(/)
  assert.doesNotMatch(html,/<script[^>]+src=|<link[^>]+href=|\/(?:\* GAME \*|\* STYLE \*)\//)
})
