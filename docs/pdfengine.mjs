// PDF.js 5.6.205, Apache-2.0. See vendor/LICENSE.
// Each pane owns its worker. A replacement cannot disrupt the other pane.
import {getDocument,PDFWorker} from './vendor/pdf.min.mjs';
const workerURL=new URL('./vendor/pdf.worker.min.mjs',import.meta.url);
export function openPDF(data){
 const port=new Worker(workerURL,{type:'module'});
 let worker,task,timer,rejectOpen;
 const failure=new Promise((_,reject)=>{rejectOpen=reject;});
 function fail(){rejectOpen(Error('renderer'));}
 try{
  port.addEventListener('error',fail);
  worker=new PDFWorker({port,verbosity:0});
  task=getDocument({worker,data,isEvalSupported:false,useWasm:false,useWorkerFetch:false,
   enableXfa:false,disableAutoFetch:true,disableStream:true,disableRange:true,
   isOffscreenCanvasSupported:false,maxImageSize:16000000,stopAtErrors:true,verbosity:0});
  timer=setTimeout(fail,30000);
  return {promise:Promise.race([task.promise,failure]).finally(()=>clearTimeout(timer)),destroy(){
   clearTimeout(timer);fail();
   port.removeEventListener('error',fail);
   task.destroy().catch(()=>{});
   worker.destroy();port.terminate();
  }};
 }catch(e){port.terminate();throw e;}
}
