import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const desktop=readFileSync('.build/desktop.js','utf8')
const source=readFileSync('src/vendor/qr.js','utf8') + desktop
const {phoneLinks,qrMatrix}=runInNewContext(source+'\n;({phoneLinks,qrMatrix})',{URL})

test('loopback links use LAN hosts with the actual port and path',()=>{
  for(const host of ['localhost','127.0.0.1','[::1]','0.0.0.0']){
    const links=phoneLinks('https://'+host+':8150/demo/?k=a','192.168.2.7 10.0.0.6')
    assert.deepEqual(Array.from(links),['https://192.168.2.7:8150/demo/?k=a','https://10.0.0.6:8150/demo/?k=a'])
    assert.equal(phoneLinks('https://'+host+'/','').length,0)
  }
  assert.equal(phoneLinks('file:///sample/index.html','').length,0)
})

test('static hosting keeps its own URL and creates an offline QR matrix',()=>{
  const url='https://example.org/surume/stage/?mode=gyro&v=2#pier-09'
  assert.equal(phoneLinks(url,'')[0],url)
  const matrix=qrMatrix(url)
  assert.ok(matrix.length>=21)
  assert.ok(matrix.every(row=>row.length===matrix.length && row.every(bit=>typeof bit==='boolean')))
  assert.deepEqual(Array.from(matrix[0].slice(0,7)),Array(7).fill(true))
})

test('QR and visible URL match the page, Wi-Fi hint is limited to LAN substitution',()=>{
  function render(href,lan){
    let encoded
    const nodes={
      desktop:{},scanHelp:{textContent:''},chooseAddress:{},playUrl:{},
      address:{add(option){this.value=option.value}},
      qr:{getContext(){return {fillRect(){}}}}
    }
    runInNewContext(desktop+'\nshowDesktop()',{
      URL,location:new URL(href),
      document:{querySelector:()=>({content:lan}),getElementById:id=>nodes[id]},
      Option:class {constructor(label,value){this.value=value}},
      qrMatrix(url){encoded=url;return [[true]]}
    })
    assert.equal(nodes.playUrl.textContent,encoded)
    return {encoded,hint:nodes.scanHelp.textContent}
  }
  for(const [host,lan] of [['play.example.org',''],['10.example.org',''],['play.example.org','192.168.1.2']]){
    const href='https://'+host+'/games/surume/?level=2&name=a%2Bb#spawn'
    const page=render(href,lan)
    assert.equal(page.encoded,href)
    assert.doesNotMatch(page.hint,/Wi-Fi/)
  }
  const local=render('https://localhost:5173/?mode=gyro#spawn','192.168.1.2')
  assert.equal(local.encoded,'https://192.168.1.2:5173/?mode=gyro#spawn')
  assert.match(local.hint,/同じWi-Fi/)
})

test('PC shows the QR, phones and tablets launch the game',()=>{
  function plays(userAgent,maxTouchPoints,coarse=false){
    return runInNewContext(source+'\nisPhoneOrTablet()',{
      navigator:{userAgent,maxTouchPoints},matchMedia:()=>({matches:coarse})
    })
  }
  assert.equal(plays('Macintosh',0),false)
  assert.equal(plays('Windows NT',0),false)
  assert.equal(plays('iPhone',5),true)
  assert.equal(plays('Android',5),true)
  assert.equal(plays('Macintosh',5),true)
  assert.equal(plays('Mobile',1,true),true)
})
