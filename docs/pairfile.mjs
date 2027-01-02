import {correctPages} from './alignment.mjs?v=2.16.0';

// Local, explicitly downloaded data. The hashes identify the exact PDFs, not
// the author of the correction file. Always preview imported choices.
const format='overleaf-transform/page-corrections';
export const pairFileLimit=32768;
const invalid='Choose a valid page corrections JSON file.';
const unavailable='PDF fingerprints are unavailable. Try the standalone app or HTTPS in a recent browser.';
const validHash=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
function fields(value,keys){
 return value!==null&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
}
export async function pdfFingerprint(bytes){
 try{
  const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
 }catch{return null;}
}
export function pairIdentity(base,hashes){
 if(hashes.length!==2||!hashes.every(validHash))throw Error(unavailable);
 return hashes.map((sha256,side)=>({sha256,pages:base.filter(r=>r.pages[side]).length}));
}
export function encodePairs(base,hashes,edits){
 const [original,adjusted]=pairIdentity(base,hashes);
 if(!edits.length)throw Error('Set a correction before saving.');
 const corrections=correctPages(base,edits).filter(r=>r.basis==='manual').map(r=>r.pages);
 return JSON.stringify({format,version:1,original,adjusted,corrections})+'\n';
}
export async function readPairs(file,base,hashes){
 if(!file?.size||file.size>pairFileLimit)throw Error('Choose a nonempty corrections file up to 32 KiB.');
 const [left,right]=pairIdentity(base,hashes);
 let parsed;
 try{
  const bytes=await file.arrayBuffer();
  parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 }catch{throw Error(invalid);}
 if(!fields(parsed,['format','version','original','adjusted','corrections'])||parsed.format!==format)throw Error(invalid);
 if(parsed.version!==1)throw Error('Unsupported corrections file version.');
 const {original,adjusted,corrections}=parsed;
 for(const doc of [original,adjusted]){
  if(!fields(doc,['pages','sha256'])||!validHash(doc.sha256)||!Number.isInteger(doc.pages))throw Error(invalid);
 }
 const same=(a,b)=>a.sha256===b.sha256&&a.pages===b.pages;
 if(!same(original,left)||!same(adjusted,right)){
  if(same(original,right)&&same(adjusted,left))throw Error('The PDFs are reversed. Switch the original and adjusted files first.');
  throw Error('These corrections belong to a different PDF pair. Open the exact files used when saving.');
 }
 if(!Array.isArray(corrections)||!corrections.length||corrections.length>left.pages+right.pages)throw Error(invalid);
 // Derive every automatic row anew. No imported object is passed to the UI.
 return correctPages(base,corrections).filter(r=>r.basis==='manual').map(r=>r.pages);
}
