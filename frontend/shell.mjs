import { readdirSync, writeFileSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const paths = ['/index.html', '/manifest.webmanifest', '/pair.svg']
for (const dir of ['assets', 'icons'])
  for (const f of readdirSync('dist/' + dir))
    if (/\.(js|css|woff2|png|svg|ico)$/.test(f)) paths.push('/' + dir + '/' + f)
const hash = createHash('sha256')
for (const path of paths) hash.update(path).update(readFileSync('dist' + path))
writeFileSync(
  'dist/sw.js',
  `
const version='lenssync-${hash.digest('hex').slice(0, 16)}'
const files=${JSON.stringify(paths)}
self.oninstall=e=>e.waitUntil(caches.open(version).then(c=>c.addAll(files)))
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('lenssync-')&&k!==version).map(k=>caches.delete(k)))))
self.onfetch=e=>{
 const r=e.request,u=new URL(r.url)
 if(r.method!=='GET'||u.origin!==location.origin||u.search||r.headers.has('authorization'))return
 if(r.mode==='navigate'&&['/','/camera','/library'].includes(u.pathname))
   e.respondWith(fetch(r).catch(()=>caches.match('/index.html')))
 else if(files.includes(u.pathname))e.respondWith(caches.match(u.pathname).then(hit=>hit||fetch(r)))
}
`,
)
