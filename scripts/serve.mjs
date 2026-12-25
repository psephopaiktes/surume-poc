import { networkInterfaces } from 'node:os'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:https'
import { createRequire } from 'node:module'

const addresses = Object.entries(networkInterfaces())
  .sort(([a], [b]) => Number(b.startsWith('en')) - Number(a.startsWith('en')))
  .flatMap(([, entries]) => entries)
  .filter(a => !a.internal && a.family === 'IPv4').map(a => a.address)
function credentials() {
  if (process.env.TLS_KEY && process.env.TLS_CERT) {
    return { key: readFileSync(process.env.TLS_KEY), cert: readFileSync(process.env.TLS_CERT) }
  }
  const dir = mkdtempSync(tmpdir() + '/surume-')
  try {
    const san = ['DNS:localhost','IP:127.0.0.1', ...addresses.map(ip => 'IP:' + ip)].join(',')
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2',
      '-subj', '/CN=localhost', '-addext', 'subjectAltName=' + san,
      '-keyout', dir + '/key.pem', '-out', dir + '/cert.pem'], {stdio:'ignore'})
    console.log('開発用の自己署名証明書を使用しています。')
    return { key: readFileSync(dir + '/key.pem'), cert: readFileSync(dir + '/cert.pem') }
  } finally {
    rmSync(dir, {recursive:true, force:true})
  }
}
const port = Number(process.env.PORT ?? 5173)
const server = createServer(credentials(), (req, res) => {
  if (req.url?.split('?')[0] !== '/'){ res.writeHead(404).end(); return }
  res.writeHead(200, {'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store'})
  const page = readFileSync('docs/index.html', 'utf8')
  // Give a browser on this Mac a usable alternative to a loopback URL.
  // Never bake development network addresses into the distributable file.
  const local = req.socket.remoteAddress?.startsWith('127.')
  res.end(local ? page.replace('name="surume-lan" content=""',
    'name="surume-lan" content="' + addresses.join(' ') + '"') : page)
})
server.on('error', error => {
  console.error('HTTPSサーバーを起動できませんでした。', error.message)
  process.exitCode = 1
})
server.listen(port, '0.0.0.0', () => {
  const url = host => 'https://' + host + ':' + server.address().port + '/'
  console.log('同じWi-Fiのスマホで開いてください。')
  for (const host of [...addresses, 'localhost']) console.log(url(host))
  // npm may bundle a QR renderer. Showing the text URL works without it too.
  if (addresses.length && process.env.npm_execpath) {
    try {
      const qr = createRequire(process.env.npm_execpath)('qrcode-terminal')
      qr.generate(url(addresses[0]), { small: true })
    } catch { /* Optional convenience for local development. */ }
  }
})
