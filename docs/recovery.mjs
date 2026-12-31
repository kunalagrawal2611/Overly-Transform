import {MAX_TOTAL,encode,readZip,PACKAGE_LIMIT,makePackageZip,readPackageZip} from './zip.mjs?v=2.14.1';
import {projectInfo} from './engine.mjs?v=2.14.1';
import {analyzeLog,LOG_LIMIT} from './diagnostics.mjs?v=2.14.1';
import {reconstructLayout} from './resize.mjs?v=2.14.1';
import {compareLayoutEvidence,pageSettings} from './comparison.mjs?v=2.14.1';

// Local source names used only to resolve optional SyncTeX mappings.
// Do not serialize these names or retain any of the actual ZIP contents.
const sourceIndexes=new WeakMap();
export function sourceIndex(item){return sourceIndexes.get(item.identity);}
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
const logBytes=before=>encode(before.replace(/\r\n?/g,'\n').trimEnd());
async function baselineKey(original,before){
 return await digest(original)+'|'+await digest(logBytes(before));
}
async function fingerprint(original,layout,before){
 const log=logBytes(before);
 return prefix+await digest(encode([prefix,await digest(original),await digest(layout),await digest(log)].join('|')));
}
export async function sealLayout(archive,original,before){
 const data=new Uint8Array(await archive.arrayBuffer());
 if(!directory(data,0)||data.length+length>MAX_TOTAL)throw Error('Cannot add recovery data to this ZIP.');
 const comment=await fingerprint(await original.arrayBuffer(),data,before);
 data[data.length-2]=length;
 return new Blob([data,encode(comment)],{type:'application/zip'});
}
function checkProjects(original,layout){
 if(!original?.size||!layout?.size||original.size>MAX_TOTAL||layout.size>MAX_TOTAL)throw Error('Choose two project ZIPs up to 180 MiB each.');
}
function checkLog(raw){
 if(typeof raw!=='string'||!raw.trim()||raw.length>LOG_LIMIT||raw.includes('\0'))throw Error('Choose full plain-text logs up to 4 MiB each.');
}
// The verification copy has its ZIP comment length cleared. The original
// Blob is immutable and the package stores the exact marked download.
async function verifyDownloads(source,adjusted,before,allowLegacy){
 const checksumVerified=directory(adjusted,length);
 if(!checksumVerified){
  if(!directory(adjusted,0))throw Error('Invalid layout ZIP or unsupported recovery data. Use the original download.');
  if(!allowLegacy)throw Error('No recovery checksum. Only enable compatibility for a layout ZIP downloaded with v2.8.0.');
 }
 if(checksumVerified){
  const clean=adjusted.subarray(0,adjusted.length-length);
  clean[clean.length-2]=0;
  let expected;
  try{expected=encode(await fingerprint(source,clean,before));}
  finally{clean[clean.length-2]=length;}
  if(!expected.every((b,i)=>adjusted[clean.length+i]===b))
   throw Error('Checksum mismatch. A ZIP changed or the original ZIP and log do not match this layout download.');
 }
 return checksumVerified;
}
export async function createRecoveryPackage(original,before,layout,input={}){
 checkProjects(original,layout);
 checkLog(before);
 const settings=pageSettings(input,input.original?analyzeLog(before).pages:undefined);
 const pages=settings?encode(settings.limit+'\n'+(settings.original??'')+'\n'):undefined;
 const log=encode(before);
 if(log.length>LOG_LIMIT)throw Error('Original log exceeds 4 MiB in UTF-8. Use separate files instead.');
 const source=new Uint8Array(await original.arrayBuffer());
 const adjusted=new Uint8Array(await layout.arrayBuffer());
 await verifyDownloads(source,adjusted,before,false);
 return makePackageZip(source,adjusted,log,pages);
}
// Existing callers receive the same public comparison. The chooser also needs
// the verified baseline and selected edit kinds, never the manuscript or log.
export async function resumePackage(file,after){
 return (await openPackage(file,after)).result;
}
export async function openPackage(file,after){
 if(!file?.size||file.size>PACKAGE_LIMIT)throw Error('Choose a recovery package created by this app within the supported ZIP and log limits.');
 checkLog(after);
 const [source,adjusted,log,pages]=await readPackageZip(new Uint8Array(await file.arrayBuffer()));
 let before;
 try{before=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(log);}
 catch{throw Error('The original log in the package is not valid UTF-8.');}
 checkLog(before);
 const opened=await compareDownloads(source,adjusted,before,after,false);
 if(!pages)return opened;
 // Settings are editable preferences. They have a ZIP CRC, and are separate
 // from the project checksum and the adjusted export ID.
 const match=/^([1-9]\d{0,5})\n([1-9]\d{0,5})?\n$/.exec(String.fromCharCode(...pages));
 if(!match)throw Error('Invalid page settings in the recovery package.');
 const settings=pageSettings({limit:match[1],original:match[2]},opened.result.before.pages);
 return {...opened,result:{...opened.result,pageSettings:settings}};
}
export async function recoverComparison(original,before,layout,after,allowLegacy=false){
 return (await openDownloads(original,before,layout,after,allowLegacy)).result;
}
export async function openDownloads(original,before,layout,after,allowLegacy=false){
 checkProjects(original,layout);
 checkLog(before);
 checkLog(after);
 const source=new Uint8Array(await original.arrayBuffer());
 const adjusted=new Uint8Array(await layout.arrayBuffer());
 return compareDownloads(source,adjusted,before,after,allowLegacy);
}
async function compareDownloads(source,adjusted,before,after,allowLegacy){
 const checksumVerified=await verifyDownloads(source,adjusted,before,allowLegacy);
 const files=await readZip(source,{preservePaths:true});
 const saved=await readZip(adjusted,{preservePaths:true});
 const root=analyzeLog(before).root;
 const main=files.has(root)?root:root+'.tex';
 if(!root||!files.has(main))throw Error('The original log does not identify the main document in this ZIP.');
 if(files.get(main).length>2*1024*1024)throw Error('The main document is too large for recovery.');
 const target=projectInfo(new Map([[main,files.get(main)]])).candidates[0];
 if(!target)throw Error('Cannot identify the original template.');
 const report={main,target,files:[...files.keys()].sort()};
 const {plan,ids,spans,exportId,scan}=await reconstructLayout(files,report,before,saved);
 const {result,evidence}=compareLayoutEvidence(before,after,report,scan,plan,ids,spans,exportId);
 const recovered={...result,recovered:true,checksumVerified};
 if(!checksumVerified)return {result:recovered,identity:null};
 const kinds=plan.changes.filter(c=>ids.includes(c.id)).map(c=>c.kind);
 const baseline=await baselineKey(source,before);
 const identity={baseline,exportId,kinds,evidence};
 sourceIndexes.set(identity,{main:report.main,files:report.files});
 return {result:recovered,identity};
}
