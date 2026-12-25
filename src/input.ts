function element<T extends HTMLElement=HTMLElement>(id:string) {
  return document.getElementById(id) as T
}
const arena=element<HTMLCanvasElement>('arena')
const hud=element('hud'),stick=element('stick'),knob=element('knob')
const options=element<HTMLDialogElement>('options'),chart=element('chart')
const assist=element<HTMLInputElement>('assist'),gain=element<HTMLInputElement>('gain')
const flipX=element<HTMLInputElement>('flipX'),flipY=element<HTMLInputElement>('flipY')
const motionPrompt=element<HTMLDialogElement>('motionPrompt')
const allowMotion=element<HTMLButtonElement>('allowMotion')
const paused=()=>options.open||motionPrompt.open||document.hidden
const setPitch=(amount:number)=>player.pitch=clamp(player.pitch+amount,-1.12,.86)

const gyroButton=element('gyro')
let sensorActive=false,lastEvent=0,motionAttempt=0,sensorTimer=0
let gravity:V|null=null, gravitySign=0
let lastBasis:[V,V,V]|null=null
const orientationAngle=()=>screen.orientation?.angle??Number(window.orientation??0)
function resetSensorFrame(){
  lastEvent=0;lastBasis=null;gravity=null;gravitySign=0
}
function recenter(){
  player.yaw=0
  player.pitch=initialPitch
  // The next sample starts a fresh frame for either sensor stream.
  resetSensorFrame()
}
function gyroStatus(state:'on'|'off'|'ready',message:string) {
  gyroButton.dataset.state=state
  gyroButton.hidden=state!=='off'
  element('sensorInfo').textContent=message
}
function showMotionPrompt(){
  if(sensorActive)return
  resetInputs()
  motionPrompt.removeAttribute('data-error')
  element('touchOnly').hidden=true
  allowMotion.disabled=false
  allowMotion.textContent='ジャイロを有効にする'
  element('motionMessage').textContent='スマホの動きで照準を合わせます。ブラウザの確認が出たら「許可」を選んでください。'
  motionPrompt.showModal()
}
function sensorUnavailable(message:string){
  stopMotion(message)
  motionPrompt.dataset.error=''
  element('touchOnly').hidden=false
  element('motionMessage').textContent=message
  allowMotion.disabled=false
  allowMotion.textContent='もう一度試す'
}

function receiveSensor(timeStamp:number) {
  if(!sensorActive){
    sensorActive=true
    window.clearTimeout(sensorTimer)
    gyroStatus('on','ジャイロ ON')
    if(motionPrompt.open)motionPrompt.close()
  }
  const dt=lastEvent?(timeStamp-lastEvent)/1000:0
  lastEvent=timeStamp
  return !paused()&&dt>0&&dt<=.15?dt:0
}
function adjustAim(x:number,y:number){
  const k=Number(gain.value)
  player.yaw+=x*k*(flipX.checked?-1:1)
  setPitch(y*k*(flipY.checked?-1:1))
}
function onOrientation(e:DeviceOrientationEvent){
  if(![e.alpha,e.beta,e.gamma].every(Number.isFinite))return
  const [a,b,g]=[e.alpha!,e.beta!,e.gamma!].map(deg=>deg*PI/180)
  // Intrinsic Z-X'-Y'' axes. Comparing frames avoids jumps at 359° → 0°
  // or when the browser switches between equivalent Euler angles.
  const x:V=[cos(a)*cos(g)-sin(a)*sin(b)*sin(g),sin(a)*cos(g)+cos(a)*sin(b)*sin(g),-cos(b)*sin(g)]
  const y:V=[-sin(a)*cos(b),cos(a)*cos(b),sin(b)]
  const z=cross(x,y)
  const prev=lastBasis
  lastBasis=[x,y,z]
  if(!receiveSensor(e.timeStamp)||!prev)return
  const delta=mul(add(add(cross(prev[0],x),cross(prev[1],y)),cross(prev[2],z)),.5)
  const angle=orientationAngle()*PI/180
  const right=sub(mul(x,cos(angle)),mul(y,sin(angle)))
  const pitch=delta[0]*right[0]+delta[1]*right[1]+delta[2]*right[2]
  adjustAim(-delta[2],pitch)
}
function onMotion(e:DeviceMotionEvent) {
  const r=e.rotationRate
  if(!r||![r.alpha,r.beta,r.gamma].every(Number.isFinite))return
  // Prefer angular velocity and never apply both streams to a single frame.
  if(!lastEvent||lastBasis){
    window.removeEventListener('deviceorientation',onOrientation)
    lastBasis=null;lastEvent=0
  }
  const dt=receiveSensor(e.timeStamp)
  const a=orientationAngle(),g=e.accelerationIncludingGravity
  if(g && g.x!=null && g.y!=null && g.z!=null) {
    const vertical=g.x*sin(a*PI/180)+g.y*cos(a*PI/180)
    // Some platforms report the opposite sign for acceleration including gravity.
    if(abs(vertical)>3)gravitySign=Math.sign(vertical)
    if(gravitySign){
      const observed=mul([g.x,g.y,g.z],gravitySign)
      gravity=gravity?mix(gravity,observed,.14):observed
    }
  }
  // rotationRate uses X, Y, Z order. Orientation angles above use Z, X, Y.
  if(dt)adjustAim(...motionDelta(r.alpha!,r.beta!,r.gamma!,a,gravity,dt))
}
function stopMotion(message='右ドラッグで視点を動かせます。'){
  ++motionAttempt
  window.clearTimeout(sensorTimer)
  window.removeEventListener('devicemotion',onMotion)
  window.removeEventListener('deviceorientation',onOrientation)
  sensorActive=false
  resetSensorFrame()
  gyroStatus('off',message)
}
type PermissionSource = {requestPermission?:()=>Promise<string>}
async function startMotion() {
  if(allowMotion.disabled||sensorActive)return
  if(!window.isSecureContext){
    sensorUnavailable('安全な接続が必要です。スマホが信頼する証明書のHTTPSで開いてください。');return
  }
  if(!window.DeviceMotionEvent&&!window.DeviceOrientationEvent){
    sensorUnavailable('このブラウザではモーションを取得できません。Safari または Chrome で開いてください。');return
  }
  const attempt=++motionAttempt
  const message=element('motionMessage')
  motionPrompt.removeAttribute('data-error')
  element('touchOnly').hidden=true
  allowMotion.disabled=true
  allowMotion.textContent='確認中…'
  message.textContent='モーションへのアクセスを確認しています。'
  try {
    // Keep the permission call in the button click's user activation. Both
    // APIs request the accelerometer and gyroscope, so ask only once.
    const motion=window.DeviceMotionEvent as PermissionSource|undefined
    const orientation=window.DeviceOrientationEvent as PermissionSource|undefined
    const api=typeof motion?.requestPermission==='function'?motion:orientation
    if(typeof api?.requestPermission==='function'){
      const result=await api.requestPermission()
      if(attempt!==motionAttempt)return
      if(result!=='granted'){
        sensorUnavailable('モーションが許可されていません。ブラウザのサイト設定でモーションセンサーを許可して、もう一度お試しください。');return
      }
    }
    message.textContent='センサーの入力を待っています。スマホを少し動かしてください。'
    if(motion)window.addEventListener('devicemotion',onMotion)
    if(orientation)window.addEventListener('deviceorientation',onOrientation)
    sensorTimer=window.setTimeout(()=>{
      if(attempt===motionAttempt&&!sensorActive){
        sensorUnavailable('ジャイロの入力が届きません。端末とブラウザのセンサー設定、HTTPSの証明書を確認してください。')
      }
    },4500)
  } catch (error) {
    if(attempt!==motionAttempt)return
    const reason=error instanceof Error?error.name:'Error'
    sensorUnavailable('権限を確認できませんでした（'+reason+'）。Safari または Chrome で直接開いてお試しください。')
  }
}
function installMotionControls(){
  gyroStatus('ready','ジャイロのアクセス許可を確認します。')
  allowMotion.onclick=startMotion
  bindPress('reset',recenter)
  const decline=()=>{
    if(sensorActive)return
    const info=motionPrompt.hasAttribute('data-error')?element('motionMessage').textContent:undefined
    stopMotion(info??undefined)
    motionPrompt.close()
  }
  element('touchOnly').onclick=decline
  motionPrompt.oncancel=e=>{e.preventDefault();decline()}
  gyroButton.onclick=showMotionPrompt
}

interface PointerStart { id:number; x:number; y:number }
type Control='move'|'look'|'mainFire'|'sub'|'dive'
interface Contact extends PointerStart {dismissMap:boolean;dragging:boolean}
const contacts=new Map<Control,Contact>()
let moveX=0,moveY=0,throwBomb=false,shotRequested=false

function resetInputs(){
  for(const control of contacts.keys())elementFor(control).classList.remove('held')
  contacts.clear()
  moveX=moveY=0
  throwBomb=shotRequested=player.dive=false
  stick.classList.remove('active')
}

function elementFor(control:Control){
  return control==='move'||control==='look'?arena:element(control)
}
function beginTouch(e:PointerEvent,control:Control=e.clientX<innerWidth/2?'move':'look') {
  if(paused()||e.button!==0)return
  if(contacts.has(control)){
    if(!chart.hidden&&(control==='move'||control==='look'))setMap(false)
    return
  }
  const x=e.clientX,y=e.clientY,id=e.pointerId
  const target=elementFor(control)
  target.setPointerCapture(id)
  contacts.set(control,{id,x,y,dragging:false,dismissMap:!chart.hidden&&(control==='move'||control==='look')})
  if(control==='move'){
    stick.style.left=x+'px';stick.style.top=y+'px'
    knob.style.transform='none'
    stick.classList.add('active')
  } else if(control!=='look'){
    target.classList.add('held')
    if(control==='dive'){
      player.dive=true
      shotRequested=throwBomb=false
    } else if(!player.dive){
      if(control==='mainFire')shotRequested=true
      if(control==='sub')throwBomb=true
    }
  }
  hud.classList.add('played')
}
function changeTouch(e:PointerEvent) {
  for(const [control,touch] of contacts){
    if(touch.id!==e.pointerId)continue
    const dx=e.clientX-touch.x,dy=e.clientY-touch.y
    const distance=hypot(dx,dy)
    if(distance>6){touch.dismissMap=false;touch.dragging=true}
    if(control==='move'){
      const size=clamp(min(innerWidth,innerHeight)*.12,40,59)
      const force=clamp((distance-4)/(size-4),0,1)/max(1,distance)
      moveX=dx*force;moveY=-dy*force
      knob.style.transform='translate('+moveX*size+'px,'+(-moveY*size)+'px)'
    } else if(touch.dragging&&control!=='sub'&&(assist.checked||!sensorActive)){
      const scale=PI/clamp(innerWidth*.47,190,440)
      player.yaw+=dx*scale
      setPitch(-dy*scale*.78)
      touch.x=e.clientX;touch.y=e.clientY
    }
    return
  }
}
function endTouch(e:PointerEvent) {
  for(const [control,touch] of contacts){
    if(touch.id!==e.pointerId)continue
    contacts.delete(control)
    elementFor(control).classList.remove('held')
    if(control==='move'){
      moveX=moveY=0
      stick.classList.remove('active')
    }
    if(control==='dive')player.dive=false
    if(e.type!=='pointerup'){
      if(control==='mainFire')shotRequested=false
      if(control==='sub')throwBomb=false
    }
    if(touch.dismissMap && e.type==='pointerup')setMap(false)
    return
  }
}

function bindContact(target:HTMLElement,control?:Control){
  target.addEventListener('pointerdown',e=>beginTouch(e,control))
  target.addEventListener('pointermove',changeTouch)
  target.addEventListener('pointerup',endTouch)
  target.addEventListener('pointercancel',endTouch)
  target.addEventListener('lostpointercapture',endTouch)
  target.addEventListener('contextmenu',e=>e.preventDefault())
}

// Secondary touches do not always generate click. Use pointerdown for every
// finger, keeping non-pointer activation available without firing twice.
function bindPress(id:string,action:()=>void){
  const button=element(id)
  button.onpointerdown=e=>{
    if(e.button!==0||paused())return
    e.preventDefault()
    action()
  }
  button.onclick=e=>{if(!e?.detail&&!paused())action()}
}

let nextMapFrame=0
function setMap(visible:boolean){
  chart.hidden=!visible
  element('map').setAttribute('aria-expanded',String(visible))
  if(visible)nextMapFrame=0
}
function refreshMap(time:number) {
  if(chart.hidden||time<nextMapFrame)return
  nextMapFrame=time+.05
  const ctx=element<HTMLCanvasElement>('location').getContext('2d')!
  ctx.drawImage(atlas,0,0,mapSize,mapSize,0,0,720,720)
  for(const b of blocks) {
    if(b.kind==='ramp')continue
    const [x,z]=mapUV(b.x-b.w/2,b.z-b.d/2)
    ctx.strokeStyle=dark;ctx.lineWidth=3
    ctx.fillStyle=b.color+'ad'
    ctx.fillRect(x/2,z/2,b.w*20,b.d*20)
    ctx.strokeRect(x/2,z/2,b.w*20,b.d*20)
  }
  ctx.save()
  ctx.translate(360+player.x*20,360+player.z*20);ctx.rotate(player.yaw)
  ctx.fillStyle=milk;ctx.strokeStyle=dark;ctx.lineWidth=6
  ctx.beginPath();ctx.moveTo(0,-32);ctx.lineTo(19,19);ctx.lineTo(0,11);ctx.lineTo(-19,19);ctx.closePath();ctx.fill();ctx.stroke()
  ctx.restore()
}

function installEdgeSwipe(){
  // On browsers without element fullscreen, leave both strips to native scrolling.
  const root=document.documentElement
  if(!document.fullscreenEnabled||!root.requestFullscreen)return
  const game=element('game')
  game.classList.add('fullscreen-swipe')
  let swipe:PointerStart|undefined
  game.addEventListener('pointerdown',e=>{
    // Only the edge strips target #game. Canvas gestures and HUD buttons bubble here too.
    if(e.target!==game||e.button!==0||swipe||paused()||!game.classList.contains('fullscreen-swipe'))return
    swipe={id:e.pointerId,x:e.clientX,y:e.clientY}
    game.setPointerCapture(e.pointerId)
  })
  const cancelSwipe=(e:PointerEvent)=>{
    if(swipe?.id===e.pointerId)swipe=undefined
  }
  game.addEventListener('pointercancel',cancelSwipe)
  game.addEventListener('lostpointercapture',cancelSwipe)
  game.addEventListener('pointerup',async e=>{
    if(swipe?.id!==e.pointerId)return
    const dx=e.clientX-swipe.x,dy=swipe.y-e.clientY
    swipe=undefined
    if(paused()||abs(dy)<40||abs(dy)<abs(dx))return
    try {
      if(dy>0&&!document.fullscreenElement)await root.requestFullscreen({navigationUI:'hide'})
      else if(dy<0&&document.fullscreenElement===root)await document.exitFullscreen()
    } catch {
      // Embedded browsers may expose the API but deny the request.
      game.classList.remove('fullscreen-swipe')
    }
  })
}

function installControls(){
  installEdgeSwipe()
  bindContact(arena)
  for(const key of ['dive','mainFire','sub'] as const)bindContact(element(key),key)
  window.addEventListener('blur',resetInputs)
  const resetFrame=()=>{resetSensorFrame();resetInputs()}
  document.addEventListener('visibilitychange',resetFrame)
  if(screen.orientation?.addEventListener)screen.orientation.addEventListener('change',resetFrame)
  else window.addEventListener('orientationchange',resetFrame)
  installMotionControls()
  element('settings').onclick=()=>{setMap(false);resetInputs();options.showModal()}
  bindPress('map',()=>setMap(!!chart.hidden))
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!chart.hidden)setMap(false)})
  element('game').addEventListener('pointerdown',e=>{if(e.target===e.currentTarget)setMap(false)})
  let cheerTimer=0
  bindPress('nice',()=>{
    const el=element('cheer')
    el.hidden=false
    el.animate([{scale:.5,opacity:0},{scale:1.14,opacity:1},{scale:1}],{duration:240})
    clearTimeout(cheerTimer);cheerTimer=window.setTimeout(()=>el.hidden=true,1050)
  })
  options.querySelector('button.close')!.addEventListener('click',()=>options.close())
  if(!('closedBy' in HTMLDialogElement.prototype)){
    options.onclick=e=>{
      if(e.target!==options)return
      const r=options.getBoundingClientRect()
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)options.close()
    }
  }
  for(const input of [gain,assist,flipX,flipY]){
    const key='surume-v1-'+input.id
    try {
      const saved=localStorage.getItem(key)
      if(saved!==null) {
        if(input.type==='range')input.value=saved
        else input.checked=saved==='true'
      }
    } catch { /* Storage is optional, including for standalone HTML. */ }
    const label=()=>{
      element('gainOut').textContent=Number(gain.value).toFixed(1)+' 倍'
    }
    input.oninput=()=>{
      label()
      try {localStorage.setItem(key,input.type==='range'?input.value:String(input.checked))}catch{}
    }
    label()
  }
}
