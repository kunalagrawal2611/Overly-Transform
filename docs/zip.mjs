/* Minimal ZIP32 reader/writer. Browser-native raw DEFLATE; no external dependency. */
export const MAX_TOTAL=180*1024*1024;
const MAX_FILES=3000, MAX_ENTRY=80*1024*1024;
const enc=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true});
const table=Uint32Array.from({length:256},(_,i)=>{let c=i; for(let j=0;j<8;j++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);return c>>>0;});
export function crc32(b){let c=0xffffffff;for(const x of b)c=table[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function pathSafe(s){if(!s||s.length>600||s.startsWith('/')||s.includes('\\')||s.includes(':')||/[\x00-\x1f]/.test(s)||s.replace(/\/$/,'').split('/').some(x=>!x||x==='.'||x==='..'))throw Error('Unsafe ZIP path: '+s);return s;}
function check(b,at,n){if(at<0||n<0||at+n>b.length)throw Error('Invalid or truncated ZIP archive.');}
// Each package version has an exact allowlist. Nested projects always
// go through the ordinary reader, including its per-entry size limit.
const bundleLimits=new Map([
 ['recovery-v1/converted.zip',MAX_TOTAL],
 ['recovery-v1/layout.zip',MAX_TOTAL],
 ['recovery-v1/original.log',4*1024*1024]
]);
const withPages=new Map([...bundleLimits].map(([key,n])=>[key.replace('v1/','v2/'),n]));
withPages.set('recovery-v2/pages.txt',14);
const bundleTotal=[...bundleLimits.values()].reduce((sum,n)=>sum+n,0);
export const PACKAGE_LIMIT=bundleTotal+1024;
const invalidBundle='Choose an intact recovery package saved by this app. A project ZIP cannot be used here.';
export async function readZip(input,{preservePaths=false}={}){
 return parseZip(input,preservePaths,false);
}
export async function readPackageZip(bytes){
 const entries=await parseZip(bytes,true,true);
 return [...(entries.size===4?withPages:bundleLimits).keys()].map(name=>entries.get(name));
}
export function makePackageZip(original,layout,log,pages){
 const contents=[original,layout,log,pages];
 const limits=pages?withPages:bundleLimits;
 const entries=[...limits.keys()].map((name,i)=>({name,bytes:contents[i]}));
 return buildZip(entries,limits);
}
async function parseZip(input,preservePaths,bundle){
 const b=input instanceof Uint8Array?input:new Uint8Array(input);
 if(bundle&&(b.length<22||b.length>PACKAGE_LIMIT))throw Error(invalidBundle);
 if(!bundle&&(b.length<22||b.length>MAX_TOTAL))throw Error('ZIP is invalid or exceeds the 180 MiB input limit.');
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength),u16=p=>v.getUint16(p,true),u32=p=>v.getUint32(p,true);
 let end=-1;for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--){if(u32(i)===0x06054b50&&i+22+u16(i+20)===b.length){end=i;break;}}
 if(end<0)throw Error('No valid ZIP directory found.');
 const count=u16(end+10),offset=u32(end+16),size=u32(end+12);
 if(u16(end+4)||u16(end+6)||u16(end+8)!==count||count===65535||offset===0xffffffff||size===0xffffffff)throw Error('Multi-disk and ZIP64 archives are not supported.');
 const limits=count===4?withPages:bundleLimits;
 if(bundle&&(count!==limits.size||end+22!==b.length||offset+size!==end))throw Error(invalidBundle);
 if(count>MAX_FILES||offset+size>end)throw Error('ZIP has too many files or an invalid directory.');
 const entries=[],seen=new Set();let total=0,at=offset;
 for(let i=0;i<count;i++){
  check(b,at,46);if(u32(at)!==0x02014b50)throw Error('Invalid central directory entry.');
  const flags=u16(at+8),method=u16(at+10),crc=u32(at+16),cs=u32(at+20),us=u32(at+24),nl=u16(at+28),el=u16(at+30),cl=u16(at+32),attr=u32(at+38),local=u32(at+42);
  check(b,at+46,nl+el+cl);
  let name;try{name=pathSafe(dec.decode(b.subarray(at+46,at+46+nl)));}catch(e){throw Error('ZIP has a path that is unsafe or not UTF-8: '+e.message);}
  const key=name.normalize('NFC').toLowerCase();
  if(seen.has(key))throw Error('Duplicate ZIP path: '+name);
  seen.add(key);
  if(u16(at+34)!==0)throw Error('Multi-disk ZIP entries are not supported.');
  const type=attr>>>16&0xf000;
  if((flags&~0x080e)||![0,8].includes(method)||![0,0x4000,0x8000].includes(type))throw Error('Encrypted, linked, or unsupported ZIP entry: '+name);
  if(bundle&&(!limits.has(name)||!us||us>limits.get(name)||method!==0||flags!==0x800||el||cl||nl!==name.length))throw Error(invalidBundle);
  total+=us;if(total>(bundle?bundleTotal+14:MAX_TOTAL)||(!bundle&&us>MAX_ENTRY)||cs===0xffffffff||us===0xffffffff)throw Error('Expanded archive exceeds safe size limits.');
  if(name.endsWith('/')?us!==0:type===0x4000)throw Error('Invalid ZIP directory record: '+name);
  if(method===0&&cs!==us)throw Error('Stored ZIP entry sizes disagree: '+name);
  entries.push({name,flags,method,crc,cs,us,local,rawName:b.subarray(at+46,at+46+nl)});
  at+=46+nl+el+cl;
 }
 if(at!==offset+size)throw Error('ZIP directory size does not match its contents.');
 // Validate the entire directory and its local records before expanding data.
 // Streaming writers may defer CRC and sizes to a ZIP32 data descriptor.
 for(const key of seen){
  for(let i=key.indexOf('/');i>=0;i=key.indexOf('/',i+1)){
   if(seen.has(key.slice(0,i)))throw Error('File/folder path conflict: '+key);
  }
 }
 let previousEnd=0;
 for(const e of [...entries].sort((a,b)=>a.local-b.local)){
  const p=e.local;
  check(b,p,30);
  if(bundle&&(p!==previousEnd||u16(p+28)!==0))throw Error(invalidBundle);
  if(p<previousEnd)throw Error('Overlapping ZIP entries.');
  if(u32(p)!==0x04034b50||u16(p+6)!==e.flags||u16(p+8)!==e.method)throw Error('Invalid local ZIP header: '+e.name);
  const nl=u16(p+26),extra=u16(p+28);
  check(b,p+30,nl+extra);
  if(nl!==e.rawName.length||!e.rawName.every((c,i)=>c===b[p+30+i]))throw Error('Local ZIP path differs from directory: '+e.name);
  e.start=p+30+nl+extra;
  previousEnd=e.start+e.cs;
  if(previousEnd>offset)throw Error('ZIP entry overlaps directory.');
  const fields=[e.crc,e.cs,e.us],streaming=e.flags&8;
  if(fields.some((n,i)=>{const v=u32(p+14+4*i);return v!==n&&!(streaming&&v===0);}))throw Error('Local ZIP integrity check failed: '+e.name);
  if(streaming){
   const matches=q=>q+12<=offset&&fields.every((n,i)=>u32(q+4*i)===n);
   if(previousEnd+16<=offset&&u32(previousEnd)===0x08074b50&&matches(previousEnd+4))previousEnd+=16;
   else if(matches(previousEnd))previousEnd+=12;
   else throw Error('Invalid ZIP data descriptor: '+e.name);
  }
 }
 if(bundle&&previousEnd!==offset)throw Error(invalidBundle);
 const map=new Map();
 for(const e of entries){
  if(e.name.endsWith('/')||e.name.startsWith('__MACOSX/')||e.name.split('/').pop().startsWith('._'))continue;
  let bytes=bundle?b.subarray(e.start,e.start+e.cs):b.slice(e.start,e.start+e.cs);
  if(e.method===8){
   let reader;
   try{
    reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const pieces=[];let len=0;
    while(true){const{done,value}=await reader.read();if(done)break;len+=value.length;if(len>e.us||len>MAX_ENTRY){await reader.cancel();throw Error('expanded size exceeds directory');}pieces.push(value);}
    bytes=new Uint8Array(len);let pos=0;for(const c of pieces){bytes.set(c,pos);pos+=c.length;}
   }catch(err){throw Error('Cannot decompress '+e.name+': '+err.message);}
  }
  if(bytes.length!==e.us||crc32(bytes)!==e.crc)throw Error('ZIP integrity check failed: '+e.name);
  map.set(e.name,bytes);
 }
 if(!map.size)throw Error('Archive contains no files.');
 // Remove only an unambiguous common enclosing folder, preserving all relative paths.
 while(!preservePaths&&[...map.keys()].every(k=>k.includes('/'))&&new Set([...map.keys()].map(k=>k.split('/')[0])).size===1){
  const prefix=[...map.keys()][0].split('/')[0]+'/';const m=new Map([...map].map(([k,v])=>[k.slice(prefix.length),v]));map.clear();for(const [k,v] of m)map.set(k,v);
 }
 return map;
}
// Use conventional ZIP32 headers with explicit Unix file/directory permissions.
function buildZip(entries,limits=null){
 if(entries.length>MAX_FILES)throw Error('Too many output entries, including folders.');
 const parts=[],central=[];let offset=0,centralBytes=0,total=0,seen=new Set();
 const now=new Date(),year=Math.max(1980,Math.min(2107,now.getFullYear()));
 const date=(year-1980)<<9|(now.getMonth()+1)<<5|now.getDate();
 const time=now.getHours()<<11|now.getMinutes()<<5|(now.getSeconds()>>1);
 for(const {name,bytes,packed=bytes,method=0,directory=false} of entries){
  pathSafe(name);if(seen.has(name.toLowerCase()))throw Error('Duplicate output path '+name);seen.add(name.toLowerCase());
  if(limits&&(!(bytes instanceof Uint8Array)||!bytes.length||!limits.has(name)||bytes.length>limits.get(name)))throw Error(invalidBundle);
  total+=bytes.length;
  if(!limits&&(total>MAX_TOTAL||bytes.length>MAX_ENTRY))throw Error('Output archive exceeds safe size limits.');
  const n=enc.encode(name),crc=crc32(bytes);
  const loc=new Uint8Array(30+n.length),lv=new DataView(loc.buffer);
  lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x800,true);lv.setUint16(8,method,true);lv.setUint16(10,time,true);lv.setUint16(12,date,true);lv.setUint32(14,crc,true);lv.setUint32(18,packed.length,true);lv.setUint32(22,bytes.length,true);lv.setUint16(26,n.length,true);loc.set(n,30);
  const c=new Uint8Array(46+n.length),cv=new DataView(c.buffer);
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,0x0314,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint16(10,method,true);cv.setUint16(12,time,true);cv.setUint16(14,date,true);cv.setUint32(16,crc,true);cv.setUint32(20,packed.length,true);cv.setUint32(24,bytes.length,true);cv.setUint16(28,n.length,true);cv.setUint32(38,directory?((0o40755<<16)|0x10)>>>0:(0o100644<<16)>>>0,true);cv.setUint32(42,offset,true);c.set(n,46);
  parts.push(loc,packed);central.push(c);offset+=loc.length+packed.length;centralBytes+=c.length;
 }
 const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,centralBytes,true);v.setUint32(16,offset,true);
 return new Blob([...parts,...central,end],{type:'application/zip'});
}
const toBytes=input=>typeof input==='string'?enc.encode(input):input instanceof Uint8Array?input:new Uint8Array(input);
export function makeZip(files){
 return buildZip([...files].map(([name,input])=>({name,bytes:toBytes(input)})));
}
const MB=1000*1000;
const EDITABLE=/\.(?:tex|ltx|sty|cls|bst|bib|def|clo|cfg|fd|bbx|cbx|txt|csv|tsv|md|tikz|lua|py|r|dat|bbl|ist|idx|json|xml|yaml|yml)$/i;
// Warnings are intentionally conservative; preserve every file rather than silently dropping it.
export function overleafUploadWarnings(files,archiveSize,main){
 const warnings=[],large=[],unsupported=[];let textBytes=0;
 for(const [name,input] of files){
  const b=toBytes(input);if(b.length>50*MB)large.push(name);
  if(EDITABLE.test(name)){
   if(b.length<=2*MB)textBytes+=b.length;
   try{const text=dec.decode(b);if(/\x00|[\u{10000}-\u{10ffff}]/u.test(text))unsupported.push(name);}catch{unsupported.push(name);}
  }
 }
 if(archiveSize>50*MB)warnings.push('Overleaf upload: ZIP exceeds 50 MB. Upload a smaller starter project and add other files separately.');
 if(files.size>180)warnings.push('Overleaf upload: more than 180 files. Import in smaller batches to avoid missing files.');
 if(files.size>2000)warnings.push('Overleaf upload: project exceeds the 2000-file limit.');
 if(textBytes>7*MB)warnings.push('Overleaf upload: estimated editable text exceeds the 7 MB limit. Review large text files.');
 if(large.length)warnings.push('Overleaf upload: files over 50 MB: '+large.join(', '));
 if(unsupported.length)warnings.push('Overleaf upload: inspect unsupported text characters or encoding in '+unsupported.join(', ')+'.');
 if(main?.includes('/'))warnings.push('Overleaf upload: main document is nested. Move it to the root only after checking relative dependencies.');
 return warnings;
}
// Compressed output with folder entries, a root-level main file first, and byte-for-byte validation.
export async function makeProjectZip(files,main){
 if(!files.size||!files.has(main))throw Error('The project is missing its selected main document.');
 const names=[...files.keys()].sort((a,b)=>Number(b===main)-Number(a===main)||a.localeCompare(b));
 const dirs=new Set(),entries=[];
 for(const name of names){
  pathSafe(name);if(name.endsWith('/'))throw Error('Unexpected directory entry: '+name);
  const parts=name.split('/');for(let i=1;i<parts.length;i++)dirs.add(parts.slice(0,i).join('/')+'/');
 }
 for(const folder of dirs){
  if(names.some(n=>n.toLowerCase()===folder.slice(0,-1).toLowerCase()))throw Error('File/folder path conflict: '+folder);
 }
 for(const name of names){
  const bytes=toBytes(files.get(name));let packed=bytes,method=0;
  // Keep already compressed content stored if DEFLATE would enlarge it.
  if(bytes.length&&typeof CompressionStream==='function'){
   try{const data=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    if(data.length<bytes.length){packed=data;method=8;}
   }catch{/* Stored entries are a valid fallback on older browsers. */}
  }
  entries.push({name,bytes,packed,method});
 }
 // Place directory entries before their child files, while keeping a root main file first.
 const first=entries[0],rest=entries.slice(1),folders=[...dirs].sort().map(name=>({name,bytes:new Uint8Array(),directory:true}));
 const archive=buildZip(main.includes('/')?[...folders,...entries]:[first,...folders,...rest]);
 const reread=await readZip(await archive.arrayBuffer(),{preservePaths:true});
 if(reread.size!==files.size)throw Error('Export verification failed: file count differs.');
 for(const [name,input] of files){
  const original=toBytes(input),restored=reread.get(name);
  if(!restored||restored.length!==original.length||!restored.every((x,i)=>x===original[i]))throw Error('Export verification failed: '+name);
 }
 return {archive,warnings:overleafUploadWarnings(files,archive.size,main)};
}
export const encode=s=>enc.encode(s);
// Some official templates contain Windows-1252 punctuation exclusively in
// full-line comments. Keep strict UTF-8 for active code and literal content.
export function decode(b){
 try{return dec.decode(b);}catch{
  const bytes=toBytes(b), legacy=new TextDecoder('windows-1252'),lines=[];
  let start=0,literal=null;
  const fail=()=>{throw Error('Non-UTF-8 LaTeX content outside ordinary full-line comments; convert it to UTF-8 before uploading.');};
  for(let i=0;i<=bytes.length;i++){
   if(i<bytes.length&&bytes[i]!==10&&bytes[i]!==13)continue;
   if(bytes[i]===13&&bytes[i+1]===10)i++;
   const line=bytes.subarray(start,Math.min(i+1,bytes.length));start=i+1;
   let text;
   try{text=dec.decode(line);}catch{
    if(literal||!/^\s*%/.test(legacy.decode(line)))fail();
    text=legacy.decode(line);
   }
   if(literal){if(text.includes('\\end{'+literal+'}'))literal=null;}
   else if(!/^\s*%/.test(text)){const m=text.match(/\\begin\{(verbatim\*?|Verbatim|lstlisting|minted)\}/);if(m&&!text.includes('\\end{'+m[1]+'}'))literal=m[1];}
   lines.push(text);
  }
  return lines.join('');
 }
}
export function normalizeCommentEncoding(b){
 try{dec.decode(b);return b;}catch{return encode(decode(b));}
}
