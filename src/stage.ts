const turquoise='#04e6cc', berry='#fc437e'
const milk='#fff8dc'
const dark='#19273c'
const skyBlue='#93c9e5'

function splatter(x:number,y:number,r:number,color:string) {
  ink.fillStyle=color
  const seed=random()*TAU
  ink.beginPath()
  for(let i=0;i<60;i++){
    const a=i*TAU/60
    const radius=r*(.92+.1*sin(5*a+seed)+.06*cos(9*a-seed)+.05*random())
    ink.lineTo(x+radius*cos(a),y+radius*sin(a))
  }
  ink.closePath();ink.fill()
  for(let i=0;i<18;i++) {
    const a=random()*TAU, size=.035+random()**3*.20, dist=(.82+random()*.75)*r
    ink.beginPath()
    ink.ellipse(x+cos(a)*dist,y+sin(a)*dist,r*size*1.3,r*size,a,0,TAU)
    ink.fill()
  }
}
function wallUV(b:Block,face:number,p:V):UV {
  const [x,y]=b.sides[face]
  const width=face%2?b.d:b.w
  const dx=[p[0]-b.x,b.z-p[2],b.x-p[0],p[2]-b.z][face]
  return [x+(width/2+dx)*wallScale,y+(b.h+abs(b.slope)*b.d/2-p[1])*wallScale]
}
function paintHit(gpu:Renderer|null,hit:Hit,radius:number) {
  if(hit.face<0 || hit.face===5) return
  const p=hit.pos,face=hit.face
  let x0=0,y0=0,w=mapSize,h=mapSize
  let [x,y]=mapUV(p[0],p[2]),r=radius*mapScale
  if(hit.block && face<4) {
    const b=hit.block
    ;[x0,y0]=b.sides[face]
    w=(face%2?b.d:b.w)*wallScale
    h=(b.h+abs(b.slope)*b.d/2)*wallScale
    ;[x,y]=wallUV(b,face,p)
    r=radius*wallScale
  }
  ink.save()
  ink.beginPath();ink.rect(x0,y0,w,h);ink.clip()
  const onWall=hit.block&&face<4
  if(hit.block&&onWall){
    coatWall(hit.block,face,p,radius)
    // Paint flows down the wall in a continuous, climbable stripe.
    ink.fillStyle=turquoise
    ink.fillRect(x-r*.7,y,r*1.4,y0+h-y)
    for(let v=y+r*.65;v<y0+h;v+=r*.8){
      splatter(x+(random()-.5)*r*.32,v,r*.76,turquoise)
    }
  }
  splatter(x,y,r,turquoise)
  ink.restore()
  const left=max(0,floor(x-2*r)),top=max(0,floor(y-2*r))
  const right=min(atlasSize,Math.ceil(x+2*r)),bottom=min(atlasSize,Math.ceil(onWall?y0+h:y+2*r))
  if(right>left && bottom>top)gpu?.patch(left,top,right-left,bottom-top)
}

function floorArt(){
  ink.fillStyle='#c1c8cf';ink.fillRect(0,0,atlasSize,atlasSize)
  for(let x=0;x<mapSize;x+=120)for(let y=0;y<mapSize;y+=120) {
    ink.fillStyle='#8796a2';ink.fillRect(x,y,120,120)
    ink.fillStyle=['#ccd0cf','#c8cdcc','#c6cdcf','#d0d1cc'][floor(random()*4)]
    ink.fillRect(x+1,y+1,119,119)
    ink.fillStyle='#f0eee8';ink.fillRect(x+1,y+1,118,1)
    ink.fillStyle='#9fa9b2'
    for(const a of [6,114])for(const b of [6,114])ink.fillRect(x+a,y+b,2,2)
  }
  for(let i=0;i<65000;i++){
    ink.fillStyle=i%2?'#222e4a0f':'#ffffff30'
    ink.fillRect(random()*mapSize,random()*mapSize,random()*3,1.5)
  }
  for(const d of [0,1]){
    ink.save()
    if(d){ink.translate(mapSize,mapSize);ink.rotate(PI)}
    ink.fillStyle=milk
    ink.fillRect(40,40,1360,6); ink.fillRect(40,40,6,1360)
    for(let i=0;i<22;i++)ink.fillRect(550,70+60*i,5,32)
    ink.fillStyle='#ffc33a'
    ink.fillRect(58,58,1324,6);ink.fillRect(58,58,6,1324)
    ink.restore()
  }
  for(const b of blocks) {
    if(b.kind==='wall') continue
    const [x,y]=mapUV(b.x-b.w/2,b.z-b.d/2)
    const w=b.w*mapScale,d=b.d*mapScale
    ink.save()
    ink.shadowBlur=15;ink.shadowColor='#263954bc';ink.fillStyle='#98a5b3'
    ink.fillRect(x,y,w,d)
    ink.restore()
    ink.fillStyle='#384e64'
    for(const i of [0,w-7]) ink.fillRect(x+i,y,7,d)
    if(b.kind!=='ramp')continue
    ink.save()
    ink.translate(x+w/2,y+d/2)
    if(b.slope>0)ink.rotate(PI)
    for(const i of [-1,1]) {
      ink.fillStyle=mango
      ink.fillRect(i*(w/2-12)-3,-d/2,6,d)
    }
    for(let j=-75;j<=75;j+=50){
      ink.strokeStyle=milk;ink.lineWidth=9
      ink.beginPath();ink.moveTo(-32,j+8);ink.lineTo(0,j-8);ink.lineTo(32,j+8);ink.stroke()
    }
    ink.restore()
  }
  // Independent lanes of dried pigment give the practice area a sense of direction.
  for(const [x,z,r] of [[-3,8,1.2],[-2,10,1.6],[-.3,11.2,1.85],[1.8,12,1.1],[-9,-8,2],[6,-2,1.5]]) {
    splatter(...mapUV(x,z),r*mapScale,turquoise)
  }
  for(const [x,z,r] of [[5,8,1.25],[4,7,1],[3.4,6.5,.6],[-5,-1,1.8],[11,-9,2],[-2,-9,1.6]]) {
    splatter(...mapUV(x,z),r*mapScale,berry)
  }
}

function buildStage() {
  floorArt()
  const m=new Surume3D.Model()
  const white='#ffffff'
  function roof(a:V,b:V,c:V,d:V) {
    m.quad(a,b,c,d,white,[a,b,c,d].map(v=>mapUV(v[0],v[2])))
  }
  roof([-18,0,18],[18,0,18],[18,0,-18],[-18,0,-18])
  let sx=2,sy=mapSize+4,line=0
  for(const b of blocks) {
    const x=b.x,z=b.z,w=b.w,d=b.d,h=b.h+abs(b.slope)*d/2
    const corners:V[]=[[x-w/2,0,z+d/2],[x+w/2,0,z+d/2],[x+w/2,0,z-d/2],[x-w/2,0,z-d/2]]
    const high=corners.map(([a,,c]):V=>[a,topAt(b,c),c])
    roof(high[0],high[1],high[2],high[3])
    for(let i=0;i<4;i++){
      const j=(i+1)%4, a=corners[i],e=corners[j],c=high[j],f=high[i]
      const W=(i%2?d:w)*wallScale,H=h*wallScale
      if(sx+W+2>atlasSize){sx=2;sy+=line+5;line=0}
      if(sy+H>atlasSize)throw Error('Texture atlas is full')
      b.sides.push([sx,sy])
      ink.save();ink.translate(sx,sy)
      ink.fillStyle=b.color; ink.fillRect(-1,-1,W+2,H+2)
      ink.beginPath();ink.rect(0,0,W,H);ink.clip()
      ink.fillStyle='#08143355';ink.fillRect(0,H-4,W,4)
      if(b.kind==='cargo') {
        for(let k=4;k<W-2;k+=6){
          ink.fillStyle='#12163435';ink.fillRect(k,3,2,H-6)
          ink.fillStyle='#ffffff42';ink.fillRect(k+2,3,1,H-6)
        }
        if(W>78) {
          ink.fillStyle=b.color===mango?dark:milk
          ink.font='italic 1000 '+(b.label==='09'?44:26)+'px Arial, sans-serif'
          ink.textAlign='center';ink.textBaseline='middle'
          ink.fillText(b.label,W/2,H/2+1,W-12)
        }
        for(const k of [1,W-8]){
          ink.fillStyle=dark;ink.fillRect(k,1,7,5);ink.fillRect(k,H-6,7,5)
          ink.fillStyle=milk;ink.fillRect(k+2,2,3,2)
        }
      } else if (b.kind==='box'){
        ink.strokeStyle='#28354c';ink.lineWidth=3;ink.strokeRect(1,1,W-2,H-2)
        ink.strokeStyle='#ffffff78';ink.lineWidth=2;ink.beginPath()
        ink.moveTo(4,4);ink.lineTo(W-4,H-4);ink.moveTo(W-4,4);ink.lineTo(4,H-4);ink.stroke()
        ink.fillStyle=milk; ink.fillRect(W-12,5,7,4)
      } else {
        for(let k=0;k<W;k+=25){
          ink.fillStyle='#0e1b2d55';ink.fillRect(k,0,1,H)
          ink.fillStyle='#99a3ad';ink.fillRect(k+2,4,1,1)
        }
        if(b.label) {
          ink.fillStyle=milk;ink.font='italic 900 36px Arial';ink.fillText(b.label,10,H-10)
        }
        ink.fillStyle=mango;ink.fillRect(0,0,W,3)
      }
      ink.restore()
      if(c[1]||f[1])m.quad(a,e,c,f,white,[a,e,c,f].map(v=>wallUV(b,i,v)),sideNormals[i])
      sx+=Math.ceil(W)+4;line=max(line,Math.ceil(H))
    }
    if(b.kind==='wall') {
      const along=w>d
      for(let i=-16;i<=16;i+=4)m.box([x+(along?i:0),1.85,z+(along?0:i)],[.09,1.1,.09],navy)
      for(const y of [1.79,2.36])m.box([x,y,z],[along?w:.09,.08,along?.09:d],y>2?mango:navy)
    }
    if(b.kind==='cargo') {
      for(const i of [-1,1])for(const j of [-1,1])m.box([x+i*w/2,h/2,z+j*d/2],[.12,h+.08,.12],navy)
      m.box([x,h,z],[w+.07,.1,d+.07],b.color)
    }
  }
  // A practice route from the starting area up the red crate.
  const practice=trace([-3.8,2,8],[0,0,-1],6)
  paintHit(null,practice,.9)
  for(const z of [3.2,4.6,6.1])splatter(...mapUV(-3.8,z),mapScale*1.05,turquoise)
  scenery(m)
  return m
}

function scenery(m:Model) {
  const grey='#6694b4',cloud='#fffefd'
  for(let i=0;i<54;i++) {
    const angle=i*TAU/54, r=44+random()*18, height=5+random()*15
    const x=r*cos(angle),z=r*sin(angle)
    m.box([x,height/2-3,z],[6,height+4,5],i%3?grey:skyBlue)
    m.box([x,height-.4,z],[3,2,3],grey)
    for(let k=2;k<height-1;k+=1.8)m.box([x,k,z],[6.1,.5,5.1],'#5385a7')
    if(i%4===0){
      for(let k=-2;k<=2;k++)m.ball([x+k*2.3,height+7-abs(k),z],[4.4,3.8-abs(k),3.6],cloud,8)
    }
  }
  for(const i of [-1,1]){
    // Quayside gantry cranes with trussed beams, cable and hanging hook.
    const x=i*17,z=-27+i*4
    for(const j of [-1,1]){
      m.rod([x+j*3,0,z],[x+j,9,z],.48,red,.36,6)
      m.rod([x,14,z],[x+j*8,9,z],.06,navy)
    }
    m.box([x,11,z],[.7,6,.7],red)
    m.box([x,9,z],[18,.48,.58],red)
    m.box([x,10,z],[18,.25,.46],red)
    for(let k=-9;k<9;k++)m.rod([x+k,9+(k%2?1:0),z],[x+k+1,9+(k%2?0:1),z],.085,red,.085,5)
    m.box([x,8.4,z],[2,1.7,1.8],milk)
    m.box([x,8.6,z],[2.1,.72,1.86],navy)
    m.rod([x-i*7,9,z],[x-i*7,5,z],.04,dark)
    m.box([x-i*7,5,z],[.45,.7,.45],mango)
    for(let j=0;j<3;j++){
      m.rod([i*24,-2,j*6-5],[i*24,7,j*6-5],2.7,'#e9f1e9')
      m.rod([i*24,6,j*6-5],[i*24,6.7,j*6-5],2.72,red)
    }
  }
  // A landmark on the far pier.
  const sign=[mapSize+4,4] as const
  const [u,v]=sign,w=580,h=165
  ink.fillStyle=dark;ink.fillRect(u,v,w,h)
  ink.strokeStyle=turquoise;ink.lineWidth=6;ink.strokeRect(u+8,v+8,w-16,h-16)
  ink.fillStyle=turquoise;ink.font='italic 1000 100px Arial, sans-serif';ink.fillText('SURUME',u+18,v+109,436)
  ink.fillStyle=mango;ink.font='italic 1000 82px Arial, sans-serif';ink.fillText('09',u+451,v+108,112)
  ink.font='bold 19px monospace';ink.fillStyle=milk;ink.fillText('M A R I N E    /    T R A I N I N G    Y A R D',u+27,v+142,520)
  m.quad([-6,4,-19],[6,4,-19],[6,7.4,-19],[-6,7.4,-19],'#ffffff',[[u,v+h],[u+w,v+h],[u+w,v],[u,v]])
  for(const x of [-5,5])m.box([x,3,-19.2],[.35,6,.35],navy)
  for(const [x,z] of [[-12,-19],[10,-19],[19,-5],[-20,2],[19,17],[-9,20],[5,19],[-20,-10]]){
    const y=6+random()*3
    m.rod([x-.65,0,z],[x,y,z],.31,'#b55436',.15)
    for(let j=0;j<9;j++){
      const a=j*TAU/9, l=2.6+random()*1.8
      const leaf=(d:number,dy:number,side=0):V=>[x+cos(a)*d-sin(a)*side,y+dy,z+sin(a)*d+cos(a)*side]
      const green=j%2?'#24b879':'#85d44d'
      const p=leaf(0,0),tip=leaf(l,-random()*1.3),mid=leaf(l*.45,.95)
      for(const k of [-1,1])m.quad(p,leaf(l*.48,.52,k*.59),tip,mid,green,undefined,up)
    }
  }
}
