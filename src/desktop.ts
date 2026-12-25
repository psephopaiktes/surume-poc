// Local, offline encoder bundled by scripts/build.mjs.
declare function qrMatrix(url:string):boolean[][]

function isPhoneOrTablet() {
  return /Android|iPhone|iPod|iPad/i.test(navigator.userAgent)
    || (navigator.maxTouchPoints > 1 && /Macintosh/i.test(navigator.userAgent))
    || matchMedia('(pointer: coarse) and (hover: none)').matches
}

function needsLanAddress(hostname:string) {
  return /^(localhost\.?|127\.[\d.]+|0\.0\.0\.0|\[::1\])$/i.test(hostname)
}

function phoneLinks(href:string, lan:string):string[] {
  const url = new URL(href)
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return []
  // Preserve the exact page URL, including its path, query and fragment.
  if (!needsLanAddress(url.hostname)) return [href]
  return lan.split(/\s+/).filter(Boolean).map(address=>{
    const link = new URL(url)
    link.hostname = address
    return link.href
  })
}

function drawQr(canvas:HTMLCanvasElement, url:string) {
  const matrix=qrMatrix(url)
  const margin=4, size=8
  canvas.width=canvas.height=(matrix.length+margin*2)*size
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='#ffffff'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.fillStyle='#101c30'
  matrix.forEach((row,y)=>row.forEach((dark,x)=>{
    if(dark)ctx.fillRect((x+margin)*size,(y+margin)*size,size,size)
  }))
  canvas.hidden=false
}

function showDesktop() {
  document.getElementById('desktop')!.hidden=false
  const help=document.getElementById('scanHelp')!
  const lan=document.querySelector<HTMLMetaElement>('meta[name="surume-lan"]')!.content
  const links=phoneLinks(location.href,lan)
  if (!links.length) {
    help.textContent=location.protocol==='file:'
      ? 'Macで npm run dev を実行し、https://localhost:5173/ を開くとQRコードが表示されます。'
      : 'スマホから接続できるアドレスがありません。Wi-Fiに接続し、npm run dev を再起動してください。'
    return
  }
  if (needsLanAddress(location.hostname)) {
    help.textContent='同じWi-Fiのスマホで読み取ってください。'
  }
  const address=document.getElementById('address') as HTMLSelectElement
  for(const url of links)address.add(new Option(new URL(url).host,url))
  document.getElementById('chooseAddress')!.hidden=links.length<2
  function updateLink() {
    const qr=document.getElementById('qr') as HTMLCanvasElement
    document.getElementById('playUrl')!.textContent=address.value
    try { drawQr(qr,address.value) }
    catch {
      qr.hidden=true
      help.textContent='QRコードを作成できませんでした。下のURLをスマホで開いてください。'
    }
  }
  address.onchange=updateLink
  updateLink()
}
