from pathlib import Path
import hashlib,base64,re,json,sys
root=Path(__file__).resolve().parents[1]/'docs'
version=json.loads((root.parent/'package.json').read_text(encoding='utf-8'))['version']
destination=Path(sys.argv[1]) if len(sys.argv)>1 else root.parent/'output'
destination.mkdir(exist_ok=True,parents=True)
def source(name):return (root/name).read_text(encoding='utf-8')
def integrity(body):return "'sha256-"+base64.b64encode(hashlib.sha256(body.encode()).digest()).decode()+"'"
def module(name):
 body=source(name+'.mjs')
 funcs=re.findall(r'^export (?:async )?(?:function|const) (\w+)',body,re.M)
 body=re.sub(r'^export ','',body,flags=re.M)
 def imports(m):
  return 'const {'+m[1].replace(' as ',':')+'}='+m[2]+';'
 body=re.sub(r"^import \{(.+?)\} from '\./(\w+)\.mjs\?v=[^']+';",imports,body,flags=re.M)
 assert not re.search(r'^import |^export |</script',body,re.M|re.I)
 return 'const '+name+'=(()=>{\n'+body+'\nreturn {'+','.join(funcs)+'};\n})();\n'
js=''.join(module(n) for n in ['zip','layout','diagnostics','engine','readiness','repairs','equations','exportid','resize','comparison','recovery','alternatives','app'])
css=source('styles.css')
html=source('index.html').replace("script-src 'self'",'script-src '+integrity(js)).replace("style-src 'self'",'style-src '+integrity(css))
html=re.sub(r'<link rel="stylesheet".*?>',lambda m:'<style>'+css+'</style>',html)
html=re.sub(r'<script type="module".*?</script>',lambda m:'<script type="module">'+js+'</script>',html)
html=html.replace('<html lang="en">','<html lang="en">\n<!--\n'+(root.parent/'LICENSE').read_text(encoding='utf-8')+'\n-->')
if 'v'+version not in html or re.search(r'<(?:link rel="stylesheet"|script [^>]*src=)',html):
 raise ValueError('Check the version and inline resources before packaging.')
output=destination/f'Overleaf_Transform_v{version}.html'
output.write_bytes(html.encode('utf-8'))
print(output.name)
