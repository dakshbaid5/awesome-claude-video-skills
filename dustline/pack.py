"""Packs Dustline Trials into an HTML file and a data folder beside it that run offline from a double-click: python3 pack.py out.html

Browsers refuse fetch() on file:// pages but allow scripts, so every asset becomes a small script holding base64, loaded when asked for."""
import base64, json, os, posixpath, re, shutil, sys
G = os.path.dirname(os.path.abspath(__file__)); out = sys.argv[1]
skip = re.compile(r'plan\.json|CREDITS')
bare = {'three': 'vendor/three.module.js', 'postprocessing': 'vendor/postprocessing.js'}
mods = {}
def key(spec, at):
    if spec in bare: return bare[spec]
    if spec.startswith('three/examples/jsm/'): return 'vendor/addons/' + spec[19:]
    return posixpath.normpath(posixpath.join(posixpath.dirname(at), spec)) if spec.startswith('.') else None
def add(p):
    if p in mods: return
    mods[p] = ''; s = open(f'{G}/{p}', encoding='utf8').read()
    def sub(m):
        k = key(m[3], p)
        if not k or not os.path.exists(f'{G}/{k}'): return m[0]
        add(k); return f"{m[1]}{m[2]}#{k}{m[2]}"
    s = re.sub(r"""((?:\bfrom|\bimport)\s*\(?\s*)(['"])([^'"\n]+)\2""", sub, s)
    mods[p] = s.replace("new URL('./runs.json', import.meta.url)", "'js/trials/runs.json'")
add('js/trials/game.js')
files = ['js/trials/runs.json'] + sorted(os.path.relpath(os.path.join(d, f), G).replace(os.sep, '/') for d, _, fs in os.walk(G + '/assets') for f in fs if not skip.search(f))
mime = {'.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary'}
page = open(G + '/trials.html', encoding='utf8').read()
page = re.sub(r'<script type="importmap">.*?</script>\n?', '', page, flags=re.S)
head, tail = page.split('<script type="module" src="js/trials/game.js"></script>')
boot = """<script>{
const T=%s,F=%s,wait={},dec=(s)=>{s=atob(s);const b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);return b},cut=(e)=>dec(e.textContent);
window.__put=(k,s)=>{wait[k].got=dec(s)};
const get=(k)=>new Promise((ok,no)=>{const e=document.createElement('script'),w=wait[k]={};e.src='data/'+F[k]+'.js';e.onload=()=>{const b=w.got;delete wait[k];e.remove();ok(b)};e.onerror=()=>{e.remove();const m=document.getElementById('loadmsg');if(m)m.textContent='The data folder is missing. Unzip everything first, then open this file from the unzipped folder.';no(new Error('Missing '+k))};document.head.append(e)});
const live={};const net=window.fetch.bind(window);window.fetch=(u,o)=>{const w=u.url||String(u),k=/^(blob|data):/.test(w)?w:decodeURIComponent(new URL(w,location.href).href.slice(new URL('.',location.href).href.length));if(/^(blob|data):/.test(k))return net(u,o);if(!(k in F))return Promise.resolve(new Response('',{status:404}));const p=live[k]||=get(k).finally(()=>delete live[k]);return p.then((b)=>new Response(b.slice(),{headers:{'content-type':T[k.slice(k.lastIndexOf('.'))]||'application/octet-stream'}}))};
const imports={};for(const e of document.querySelectorAll('[data-m]'))imports['#'+e.dataset.m]=URL.createObjectURL(new Blob([cut(e)],{type:'text/javascript'}));
const m=document.createElement('script');m.type='importmap';m.textContent=JSON.stringify({imports});document.head.append(m);
const g=document.createElement('script');g.type='module';g.textContent="import '#js/trials/game.js'";document.body.append(g);
}</script>""" % (json.dumps(mime), json.dumps({p: i for i, p in enumerate(files)}))
b64 = lambda b: base64.b64encode(b).decode()
with open(out, 'w', encoding='utf8', newline='\n') as f:
    f.write(head)
    for k, s in mods.items(): f.write(f'<script type="text/plain" data-m="{k}">{b64(s.encode())}</script>\n')
    f.write(boot + tail)
data = os.path.join(os.path.dirname(out), 'data'); shutil.rmtree(data, ignore_errors=True); os.makedirs(data)
for i, p in enumerate(files):
    with open(f'{data}/{i}.js', 'w', encoding='utf8') as f: f.write(f'__put({json.dumps(p)},"{b64(open(f"{G}/{p}", "rb").read())}")')
print(len(mods), 'modules', len(files), 'files', os.path.getsize(out) // 2**20, 'MB page,', sum(os.path.getsize(f'{data}/{i}.js') for i in range(len(files))) // 2**20, 'MB data')
