import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recognizePdf} from '../public/ocr.js';

function pdfFile(pages=1,text='FACTURE TEST-2026-42 - Total TTC : 120,00 EUR'){
 const objects=['<< /Type /Catalog /Pages 2 0 R >>',`<< /Type /Pages /Count ${pages} /Kids [${Array.from({length:pages},(_,i)=>`${4+i*2} 0 R`).join(' ')}] >>`,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 for(let i=0;i<pages;i++){
  const stream=`BT /F1 12 Tf 30 150 Td (${text}) Tj ET`;
  objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 200] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5+i*2} 0 R >>`,`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
 }
 let pdf='%PDF-1.4\n';const offsets=[0];
 objects.forEach((o,i)=>{offsets.push(Buffer.byteLength(pdf));pdf+=`${i+1} 0 obj\n${o}\nendobj\n`;});
 const xref=Buffer.byteLength(pdf);pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
 return new File([pdf],'test.pdf',{type:'application/pdf'});
}
test('PDF.js installé : lecture de deux pages, fermeture du worker et lecture suivante',async()=>{
 const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');
 const result=await recognizePdf(pdfFile(2),pdfjs,()=>{},()=>assert.fail('Le texte PDF ne nécessite pas un OCR'));
 assert.equal(result.pages,2);assert.equal(result.confidence,null);assert.match(result.text,/Page 2/);assert.match(result.text,/120,00 EUR/);
 assert.match((await recognizePdf(pdfFile(),pdfjs)).text,/FACTURE/);
 await assert.rejects(recognizePdf(pdfFile(21),pdfjs),/Maximum 20 pages/);
 assert.match((await recognizePdf(pdfFile(),pdfjs)).text,/FACTURE/);
});
function scanRuntime({text='',renderError,loadError,destroyError}={}){
 let destroyed=0,cleaned=0;
 const canvas={width:0,height:0,getContext:()=>({})};
 const page={getTextContent:async()=>({items:[{str:text}]}),getViewport:({scale})=>({width:600*scale,height:800*scale}),render:()=>({promise:renderError?Promise.reject(renderError):Promise.resolve()}),cleanup:()=>cleaned++};
 const pdfjs={getDocument:()=>({promise:loadError?Promise.reject(loadError):Promise.resolve({numPages:1,getPage:async()=>page}),destroy:async()=>{destroyed++;if(destroyError)throw destroyError;}})};
 return {pdfjs,canvas,counts:()=>({destroyed,cleaned})};
}
test('PDF scanné : rendu puis OCR, score réel et libération du canvas',async()=>{
 const r=scanRuntime();let called=0;
 const result=await recognizePdf(pdfFile(),r.pdfjs,()=>{},async canvas=>{called++;assert.equal(canvas.width,1200);return {text:'Avis de contravention 1234567890',confidence:92};},()=>r.canvas);
 assert.equal(called,1);assert.equal(result.confidence,92);assert.match(result.text,/contravention/);assert.deepEqual(r.counts(),{destroyed:1,cleaned:1});assert.equal(r.canvas.width,0);
});
test('PDF sans texte reconnu : les marqueurs de page ne créent pas un faux succès',async()=>{
 const r=scanRuntime();await assert.rejects(recognizePdf(pdfFile(),r.pdfjs,()=>{},async()=>({text:' \n',confidence:0}),()=>r.canvas),/Aucun texte reconnu/);
 assert.deepEqual(r.counts(),{destroyed:1,cleaned:1});assert.equal(r.canvas.height,0);
});
test('Erreur de rendu : erreur conservée et ressources libérées',async()=>{
 const error=Error('Rendu impossible'),r=scanRuntime({renderError:error});
 await assert.rejects(recognizePdf(pdfFile(),r.pdfjs,()=>{},()=>assert.fail(),()=>r.canvas),e=>e===error);
 assert.deepEqual(r.counts(),{destroyed:1,cleaned:1});assert.equal(r.canvas.width,0);
});
test('PDF invalide ou protégé : message compréhensible et tâche fermée',async()=>{
 for(const [name,message] of [['InvalidPDFException',/endommagé/],['PasswordException',/mot de passe/]]){
  const r=scanRuntime({loadError:Object.assign(Error('PDF error'),{name})});
  await assert.rejects(recognizePdf(pdfFile(),r.pdfjs),message);assert.equal(r.counts().destroyed,1);
 }
});
test('Erreur de libération : le texte reconnu reste disponible',async t=>{
 t.mock.method(console,'warn',()=>{});
 const r=scanRuntime({text:'FACTURE TEST montant total TTC 120,00 EUR',destroyError:Error('Worker déjà fermé')});
 assert.match((await recognizePdf(pdfFile(),r.pdfjs)).text,/FACTURE TEST/);assert.equal(r.counts().destroyed,1);
});
