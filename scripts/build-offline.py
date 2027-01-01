from pathlib import Path
import hashlib,base64,re,json,sys
root=Path(__file__).resolve().parents[1]/'docs'
version=json.loads((root.parent/'package.json').read_text(encoding='utf-8'))['version']
destination=Path(sys.argv[1]) if len(sys.argv)>1 else root.parent/'output'
destination.mkdir(exist_ok=True,parents=True)
def source(name):return (root/name).read_text(encoding='utf-8')
def integrity(body):return "'sha256-"+base64.b64encode(hashlib.sha256(body.encode()).digest()).decode()+"'"
def pdf_engine():
 # Isolate the vendor module. The normal source build uses its original ESM.
 vendor=source('vendor/pdf.min.mjs')
 code,tail=vendor.rsplit('export{',1)
 assert 'getDocument' in tail and 'PDFWorker' in tail and '</script' not in code.lower()
 worker=base64.b64encode(source('vendor/pdf.worker.min.mjs').replace('import.meta.url','self.location.href').replace('export{WorkerMessageHandler};','').encode()).decode()
 lib='const {getDocument,PDFWorker}=(()=>{'+code+';return {getDocument,PDFWorker};})();'
 body=source('pdfengine.mjs')
 body=re.sub(r"import .*?;",lambda m:lib,body,count=1)
 body=re.sub(r"const workerURL=.*?;",lambda m:"const workerURL=URL.createObjectURL(new Blob([Uint8Array.from(atob('"+worker+"'),c=>c.charCodeAt(0))],{type:'text/javascript'}));",body)
 body=body.replace("{type:'module'}","{type:'classic'}")
 return 'const pdfengine=(()=>{'+body.replace('export function','function')+';return {openPDF};})();\n'
def module(name):
 if name=='pdfengine':return pdf_engine()
 body=source(name+'.mjs')
 funcs=re.findall(r'^export (?:async )?(?:function|const) (\w+)',body,re.M)
 body=re.sub(r'^export ','',body,flags=re.M)
 def imports(m):
  return 'const {'+m[1].replace(' as ',':')+'}='+m[2]+';'
 body=re.sub(r"^import \{(.+?)\} from '\./(\w+)\.mjs\?v=[^']+';",imports,body,flags=re.M)
 assert not re.search(r'^import |^export |</script',body,re.M|re.I)
 return 'const '+name+'=(()=>{\n'+body+'\nreturn {'+','.join(funcs)+'};\n})();\n'
js=''.join(module(n) for n in ['zip','layout','diagnostics','engine','readiness','repairs','equations','exportid','resize','comparison','recovery','alternatives','pdfengine','pdfsample','pdfmap','alignment','pairfile','pagepreview','pairing','pdfdiff','regions','pdfobjects','diffview','pdfview','app'])
css=source('styles.css')
html=source('index.html').replace("script-src 'self'",'script-src '+integrity(js)).replace("style-src 'self'",'style-src '+integrity(css))
html=re.sub(r'<link rel="stylesheet".*?>',lambda m:'<style>'+css+'</style>',html)
html=re.sub(r'<script type="module".*?</script>',lambda m:'<script type="module">'+js+'</script>',html)
html=html.replace('</body>','<template id="pdfLicense">'+source('vendor/LICENSE')+'</template></body>')
html=html.replace('<html lang="en">','<html lang="en">\n<!--\n'+(root.parent/'LICENSE').read_text(encoding='utf-8')+'\n-->')
if 'v'+version not in html or re.search(r'<(?:link rel="stylesheet"|script [^>]*src=)',html):
 raise ValueError('Check the version and inline resources before packaging.')
output=destination/f'Overleaf_Transform_v{version}.html'
output.write_bytes(html.encode('utf-8'))
print(output.name)
