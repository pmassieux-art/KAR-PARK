let workerPromise,pdfPromise;
let notify=()=>{};
async function ocrWorker(){
 if(!workerPromise)workerPromise=(async()=>{
  if(!window.Tesseract)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/vendor/tesseract.min.js';script.onload=resolve;script.onerror=()=>{script.remove();reject(Error('Moteur OCR non installé.'));};document.head.append(script);});
  return window.Tesseract.createWorker('fra',1,{workerPath:'/vendor/worker.min.js',corePath:'/vendor/core',langPath:'/vendor/lang',workerBlobURL:false,logger:m=>notify(m.status==='recognizing text'?`Lecture du texte : ${Math.round(m.progress*100)} %`:'Initialisation du moteur OCR local…')});
 })().catch(e=>{workerPromise=null;throw e;});
 return workerPromise;
}
const createCanvas=()=>document.createElement('canvas');
const readCanvas=async canvas=>(await(await ocrWorker()).recognize(canvas)).data;
const emptyText=()=>Error('Aucun texte reconnu. Utilisez une image plus nette ou archivez le document sans lecture.');
// The loading task owns the worker in PDF.js 6; the document proxy has no destroy().
export async function recognizePdf(file,pdfjs,progress=()=>{},recognize=readCanvas,canvasFactory=createCanvas){
 const loadingTask=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),standardFontDataUrl:'/vendor/pdf-fonts/',cMapUrl:'/vendor/pdf-cmaps/',cMapPacked:true,wasmUrl:'/vendor/pdf-wasm/',isEvalSupported:false});
 try{
  const pdf=await loadingTask.promise,pages=pdf.numPages,texts=[],scores=[];
  if(pages>20)throw Error('Maximum 20 pages par document. Scindez le PDF.');
  for(let n=1;n<=pages;n++){
   progress(`Page ${n} / ${pages}…`);
   const page=await pdf.getPage(n);
   try{
    const content=await page.getTextContent();
    let text=content.items.map(i=>(i.str||'')+(i.hasEOL?'\n':' ')).join('');
    if(text.replace(/\s/g,'').length<30){
     const original=page.getViewport({scale:1}),scale=Math.min(2,4000/Math.max(original.width,original.height));
     const viewport=page.getViewport({scale}),canvas=canvasFactory();
     try{
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
      const result=await recognize(canvas);text=result.text||'';
      if(Number.isFinite(result.confidence))scores.push(result.confidence);
     }finally{canvas.width=0;canvas.height=0;}
    }
    texts.push(text);
   }finally{page.cleanup();}
  }
  if(!texts.some(text=>text.trim()))throw emptyText();
  return {text:texts.map((text,i)=>`\n--- Page ${i+1} ---\n${text}`).join(''),confidence:scores.length?scores.reduce((a,b)=>a+b,0)/scores.length:null,pages};
 }catch(error){
  if(error.name==='PasswordException')throw Error('PDF protégé par un mot de passe. Importez une copie déverrouillée.');
  if(error.name==='InvalidPDFException')throw Error('PDF illisible ou endommagé. Vérifiez le fichier original.');
  throw error;
 }finally{
  // A release error must not erase recognized text or hide the original failure.
  await loadingTask.destroy().catch(error=>console.warn('Libération du lecteur PDF :',error));
 }
}
export async function recognizeFile(file,progress=()=>{}){
 if(file.size>12_000_000)throw Error('Le document dépasse 12 Mo.');notify=progress;
 if(file.type==='application/pdf'){
  pdfPromise??=import('/vendor/pdf.mjs').catch(error=>{pdfPromise=null;throw error;});
  const pdfjs=await pdfPromise;pdfjs.GlobalWorkerOptions.workerSrc='/vendor/pdf.worker.mjs';
  return recognizePdf(file,pdfjs,progress);
 }
 if(!['image/png','image/jpeg'].includes(file.type))throw Error('Format accepté : PDF, JPEG ou PNG.');
 const bitmap=await createImageBitmap(file),canvas=createCanvas();
 try{
  if(bitmap.width*bitmap.height>25_000_000)throw Error('Image trop grande : maximum 25 mégapixels.');
  canvas.width=bitmap.width;canvas.height=bitmap.height;canvas.getContext('2d').drawImage(bitmap,0,0);
  const result=await readCanvas(canvas);
  if(!result.text?.trim())throw emptyText();
  return {text:result.text,confidence:Number.isFinite(result.confidence)?result.confidence:null,pages:1};
 }finally{bitmap.close();canvas.width=0;canvas.height=0;}
}
export function toBase64(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});}
