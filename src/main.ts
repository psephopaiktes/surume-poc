function runGame(){
  const gpu=Surume3D.createRenderer(arena,ink,buildStage(),buildPlayer())
  const state=element('state')
  let previous=0,time=0,firstFrame=true
  installControls()
  function resize(){
    // Follow the CSS viewport as browser toolbars expand and collapse.
    const w=arena.clientWidth,h=arena.clientHeight
    const dpr=min(devicePixelRatio,2,sqrt(1550000/(w*h)))
    const width=max(1,Math.round(w*dpr)),height=max(1,Math.round(h*dpr))
    if(arena.width===width&&arena.height===height)return
    gpu.resize(width,height)
    if(!firstFrame && paused())gpu.draw(camera(arena.width/arena.height),player,time,shotClock/.108)
  }
  resize()
  new ResizeObserver(resize).observe(arena)
  window.addEventListener('resize',resize)
  arena.addEventListener('webglcontextlost',e=>e.preventDefault())
  arena.addEventListener('webglcontextrestored',()=>location.reload())
  function loop(timestamp:number){
    const dt=previous?min(.05,(timestamp-previous)*.001):.016
    previous=timestamp
    if(!paused()){
      const p=player
      time+=dt
      movePlayer(dt,moveX,moveY)
      const cam=camera(arena.width/arena.height)
      updateWeapon(cam,dt,time)
      projectiles(dt,gpu)
      refreshMap(time)
      gpu.draw(cam,p,time,shotClock/.108)
      if(firstFrame){
        firstFrame=false
        showMotionPrompt()
      }
      const label=p.needsInk?'壁を塗ろう':p.climbFace>=0?'壁のぼり':p.dive?'センプク':
        time-bombTime<.56?'ボム投げ':shotClock>0?'メイン射撃':p.walking?'移動中':'待機中'
      if(state.textContent!==label)state.textContent=label
      hud.classList.toggle('diving',p.dive)
    }
    if(!document.hidden)frame=requestAnimationFrame(loop)
  }
  let frame=0
  function start(){
    previous=0
    frame=requestAnimationFrame(loop)
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)cancelAnimationFrame(frame)
    else start()
  })
  start()
}
try {
  runGame()
} catch(e) {
  const message=element('error')
  message.hidden=false
  message.textContent='起動できませんでした。'+(e instanceof Error?e.message:String(e))
  console.error(e)
}
