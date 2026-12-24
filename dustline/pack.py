"""Packs Dustline Trials into one HTML file that runs offline from a double-click: python3 pack.py out.html"""
import base64, json, os, posixpath, re, sys
G = os.path.dirname(os.path.abspath(__file__)); out = sys.argv[1]
skip = re.compile(r'_[BC](_color)?\.webp|barrier_[ab]_|floodlight_|tyre_[dn]|plan\.json|CREDITS')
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
const T=%s,cut=(e)=>{const s=atob(e.textContent),b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);return b};
const net=window.fetch.bind(window);window.fetch=(u,o)=>{const w=u.url||String(u),k=/^(blob|data):/.test(w)?w:decodeURIComponent(new URL(w,location.href).href.slice(new URL('.',location.href).href.length)),e=document.getElementById('f:'+k);if(!e)return /^(blob|data):/.test(k)?net(u,o):Promise.resolve(new Response('',{status:404}));return Promise.resolve(new Response(cut(e),{headers:{'content-type':T[k.slice(k.lastIndexOf('.'))]||'application/octet-stream'}}))};
const imports={};for(const e of document.querySelectorAll('[data-m]'))imports['#'+e.dataset.m]=URL.createObjectURL(new Blob([cut(e)],{type:'text/javascript'}));
const m=document.createElement('script');m.type='importmap';m.textContent=JSON.stringify({imports});document.head.append(m);
const g=document.createElement('script');g.type='module';g.textContent="import '#js/trials/game.js'";document.body.append(g);
}</script>""" % json.dumps(mime)
b64 = lambda b: base64.b64encode(b).decode()
with open(out, 'w', encoding='utf8', newline='\n') as f:
    f.write(head)
    for k, s in mods.items(): f.write(f'<script type="text/plain" data-m="{k}">{b64(s.encode())}</script>\n')
    for p in files: f.write(f'<script type="text/plain" id="f:{p}">{b64(open(f"{G}/{p}", "rb").read())}</script>\n')
    f.write(boot + tail)
print(len(mods), 'modules', len(files), 'files', os.path.getsize(out) // 2**20, 'MB')
