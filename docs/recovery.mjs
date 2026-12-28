import {MAX_TOTAL,encode,readZip} from './zip.mjs?v=2.9.0';
import {projectInfo} from './engine.mjs?v=2.9.0';
import {analyzeLog,LOG_LIMIT} from './diagnostics.mjs?v=2.9.0';
import {reconstructLayout} from './resize.mjs?v=2.9.0';
import {compareLayoutLogs} from './comparison.mjs?v=2.9.0';

// ZIP32 archive comment. Only a version and combined digest leave the tab.
// This detects accidental changes. Anyone with the files can recompute it.
const prefix='OT-Resume-1:';
const length=prefix.length+64;
function directory(bytes,n){
 const at=bytes.length-22-n;
 if(at<0)return false;
 const v=new DataView(bytes.buffer,bytes.byteOffset+at,22);
 return v.getUint32(0,true)===0x06054b50&&v.getUint16(20,true)===n&&
  v.getUint32(12,true)+v.getUint32(16,true)===at;
}
async function digest(bytes){
 if(!globalThis.crypto?.subtle)throw Error('Open the offline HTML in a recent browser or use HTTPS to check this download.');
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
}
async function fingerprint(original,layout,before){
 const log=encode(before.replace(/\r\n?/g,'\n').trimEnd());
 return prefix+await digest(encode([prefix,await digest(original),await digest(layout),await digest(log)].join('|')));
}
export async function sealLayout(archive,original,before){
 const data=new Uint8Array(await archive.arrayBuffer());
 if(!directory(data,0)||data.length+length>MAX_TOTAL)throw Error('Cannot add recovery data to this ZIP.');
 const comment=await fingerprint(await original.arrayBuffer(),data,before);
 data[data.length-2]=length;
 return new Blob([data,encode(comment)],{type:'application/zip'});
}
export async function recoverComparison(original,before,layout,after,allowLegacy=false){
 if(!original?.size||!layout?.size||original.size>MAX_TOTAL||layout.size>MAX_TOTAL)throw Error('Choose two project ZIPs up to 180 MiB each.');
 for(const raw of [before,after]){
  if(typeof raw!=='string'||!raw.trim()||raw.length>LOG_LIMIT||raw.includes('\0'))throw Error('Choose two full plain-text logs up to 4 MiB each.');
 }
 const adjusted=new Uint8Array(await layout.arrayBuffer());
 const checksumVerified=directory(adjusted,length);
 if(!checksumVerified){
  if(!directory(adjusted,0))throw Error('Invalid layout ZIP or unsupported recovery data. Use the original download.');
  if(!allowLegacy)throw Error('No recovery checksum. Only enable compatibility for a layout ZIP downloaded with v2.8.0.');
 }
 const source=await original.arrayBuffer();
 let clean=adjusted;
 if(checksumVerified){
  clean=adjusted.subarray(0,adjusted.length-length);
  clean[clean.length-2]=0;
  const expected=encode(await fingerprint(source,clean,before));
  if(!expected.every((b,i)=>adjusted[clean.length+i]===b))
   throw Error('Checksum mismatch. A ZIP changed or the original ZIP and log do not match this layout download.');
 }
 const files=await readZip(source,{preservePaths:true});
 const saved=await readZip(clean,{preservePaths:true});
 const root=analyzeLog(before).root;
 const main=files.has(root)?root:root+'.tex';
 if(!root||!files.has(main))throw Error('The original log does not identify the main document in this ZIP.');
 if(files.get(main).length>2*1024*1024)throw Error('The main document is too large for recovery.');
 const target=projectInfo(new Map([[main,files.get(main)]])).candidates[0];
 if(!target)throw Error('Cannot identify the original template.');
 const report={main,target,files:[...files.keys()].sort()};
 const {plan,ids,spans,exportId,scan}=await reconstructLayout(files,report,before,saved);
 const result=compareLayoutLogs(before,after,report,scan,plan,ids,spans,exportId);
 return {...result,recovered:true,checksumVerified};
}
