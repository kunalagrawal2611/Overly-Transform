// A per-download correlation ID, never a source hash or proof of authorship.
import {LOG_LIMIT} from './diagnostics.mjs?v=2.13.0';

const valid=id=>typeof id==='string'&&id.length===32&&/^[0-9a-f]+$/.test(id);
export function newExportId(){
 if(!globalThis.crypto?.getRandomValues)throw Error('This browser cannot generate a layout ID. Use a recent browser.');
 const bytes=globalThis.crypto.getRandomValues(new Uint8Array(16));
 return Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
}
export function hasExportTag(value){
 return /OT-Layout-Copy\b/i.test(value);
}
export function stampLine(line,id){
 if(!valid(id)||!/^([ \t]*)\\begin\{document\}[ \t]*(?:%[^\r\n]*)?$/.test(line))
  throw Error('Cannot add the layout ID safely. Check the document boundary.');
 return line.replace('\\begin{document}','\\typeout{OT-Layout-Copy: '+id+'}\\begin{document}');
}
export function requireExportId(raw,expected){
 if(!valid(expected))throw Error('Download a new layout ZIP in this tab before comparing.');
 if(typeof raw!=='string'||raw.length>LOG_LIMIT||raw.includes('\0'))throw Error('Choose a plain-text log up to 4 MiB.');
 const first=raw.search(/OT-Layout-Copy\b/i);
 if(first===-1)throw Error('Unverified log. No export ID found. Compile the latest layout ZIP and choose its full log.');
 const marker=/(?:^|\n|\r)OT-Layout-Copy: ([0-9a-f]{32})(?=\r|\n|$)/.exec(raw);
 if(!marker||hasExportTag(raw.slice(first+1)))
  throw Error('Invalid or repeated export ID. Use one complete log from a single build.');
 if(marker[1]!==expected)throw Error('Export ID mismatch. This log belongs to another download. Use the full log from the matching adjusted ZIP.');
}
