/* Minimal ZIP32 reader/writer. Browser-native raw DEFLATE; no external dependency. */
const MAX_TOTAL=180*1024*1024, MAX_FILES=3000, MAX_ENTRY=80*1024*1024;
const enc=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true});
const table=Uint32Array.from({length:256},(_,i)=>{let c=i; for(let j=0;j<8;j++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);return c>>>0;});
export function crc32(b){let c=0xffffffff;for(const x of b)c=table[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function pathSafe(s){if(!s||s.length>600||s.startsWith('/')||s.includes('\\')||s.includes(':')||/[\x00-\x1f]/.test(s)||s.replace(/\/$/,'').split('/').some(x=>!x||x==='.'||x==='..'))throw Error('Unsafe ZIP path: '+s);return s;}
function check(b,at,n){if(at<0||n<0||at+n>b.length)throw Error('Invalid or truncated ZIP archive.');}
export async function readZip(input){
 const b=input instanceof Uint8Array?input:new Uint8Array(input);
 if(b.length<22||b.length>MAX_TOTAL)throw Error('ZIP is invalid or exceeds the 180 MB input limit.');
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength),u16=p=>v.getUint16(p,true),u32=p=>v.getUint32(p,true);
 let end=-1;for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--){if(u32(i)===0x06054b50&&i+22+u16(i+20)===b.length){end=i;break;}}
 if(end<0)throw Error('No valid ZIP directory found.');
 const count=u16(end+10),offset=u32(end+16),size=u32(end+12);
 if(u16(end+4)||u16(end+6)||u16(end+8)!==count||count===65535||offset===0xffffffff||size===0xffffffff)throw Error('Multi-disk and ZIP64 archives are not supported.');
 if(count>MAX_FILES||offset+size>end)throw Error('ZIP has too many files or an invalid directory.');
 const entries=[],seen=new Set();let total=0,at=offset;
 for(let i=0;i<count;i++){
  check(b,at,46);if(u32(at)!==0x02014b50)throw Error('Invalid central directory entry.');
  const flags=u16(at+8),method=u16(at+10),crc=u32(at+16),cs=u32(at+20),us=u32(at+24),nl=u16(at+28),el=u16(at+30),cl=u16(at+32),attr=u32(at+38),local=u32(at+42);
  check(b,at+46,nl+el+cl);
  let name;try{name=pathSafe(dec.decode(b.subarray(at+46,at+46+nl)));}catch(e){throw Error('ZIP has a path that is unsafe or not UTF-8: '+e.message);}
  if(seen.has(name.toLowerCase()))throw Error('Duplicate ZIP path: '+name);seen.add(name.toLowerCase());
  if(flags&1||![0,8].includes(method)||(attr>>>16&0xf000)===0xa000)throw Error('Encrypted, linked, or unsupported ZIP entry: '+name);
  total+=us;if(total>MAX_TOTAL||us>MAX_ENTRY||cs===0xffffffff||us===0xffffffff)throw Error('Expanded archive exceeds safe size limits.');
  entries.push({name,flags,method,crc,cs,us,local});
  at+=46+nl+el+cl;
 }
 if(at!==offset+size)throw Error('ZIP directory size does not match its contents.');
 const map=new Map();
 for(const e of entries){
  if(e.name.endsWith('/')||e.name.startsWith('__MACOSX/')||e.name.split('/').pop().startsWith('._'))continue;
  check(b,e.local,30);if(u32(e.local)!==0x04034b50||u16(e.local+8)!==e.method)throw Error('Invalid local ZIP header: '+e.name);
  const start=e.local+30+u16(e.local+26)+u16(e.local+28);check(b,start,e.cs);
  if(start+e.cs>offset)throw Error('ZIP entry overlaps directory.');
  let bytes=b.slice(start,start+e.cs);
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
 while([...map.keys()].every(k=>k.includes('/'))&&new Set([...map.keys()].map(k=>k.split('/')[0])).size===1){
  const prefix=[...map.keys()][0].split('/')[0]+'/';const m=new Map([...map].map(([k,v])=>[k.slice(prefix.length),v]));map.clear();for(const [k,v] of m)map.set(k,v);
 }
 return map;
}
export function makeZip(files){
 if(files.size>MAX_FILES)throw Error('Too many output files.');
 const parts=[],central=[];let offset=0,centralBytes=0,seen=new Set();
 for(const [name,input] of files){
  pathSafe(name);if(seen.has(name.toLowerCase()))throw Error('Duplicate output path '+name);seen.add(name.toLowerCase());
  const n=enc.encode(name),b=typeof input==='string'?enc.encode(input):input instanceof Uint8Array?input:new Uint8Array(input),crc=crc32(b);
  if(offset+b.length>MAX_TOTAL+20*1024*1024)throw Error('Output archive too large.');
  const loc=new Uint8Array(30+n.length),lv=new DataView(loc.buffer);
  lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x800,true);lv.setUint16(12,0x21,true);lv.setUint32(14,crc,true);lv.setUint32(18,b.length,true);lv.setUint32(22,b.length,true);lv.setUint16(26,n.length,true);loc.set(n,30);
  const c=new Uint8Array(46+n.length),cv=new DataView(c.buffer);
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint16(14,0x21,true);cv.setUint32(16,crc,true);cv.setUint32(20,b.length,true);cv.setUint32(24,b.length,true);cv.setUint16(28,n.length,true);cv.setUint32(42,offset,true);c.set(n,46);
  parts.push(loc,b);central.push(c);offset+=loc.length+b.length;centralBytes+=c.length;
 }
 const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,files.size,true);v.setUint16(10,files.size,true);v.setUint32(12,centralBytes,true);v.setUint32(16,offset,true);
 return new Blob([...parts,...central,end],{type:'application/zip'});
}
export const encode=s=>enc.encode(s);
export function decode(b){try{return dec.decode(b)}catch{throw Error('Non-UTF-8 LaTeX file found; please convert it to UTF-8 before uploading.');}}
