const unique=items=>[...new Set(items.filter(Boolean))];
const iso=s=>{if(!s)return '';if(/^\d{2}[/.\-]\d{2}[/.\-]\d{4}$/.test(s))return s.split(/[/.\-]/).reverse().join('-');return s;};
export function extractDocument(text){
 const t=String(text||'').replace(/\u00a0/g,' '),upper=t.toUpperCase();
 const collect=re=>unique([...t.matchAll(re)].map(m=>m[1].trim()));
 const plates=collect(/\b([A-Z]{2}[\s-]?\d{3}[\s-]?[A-Z]{2})\b/gi).map(x=>x.toUpperCase().replace(/[\s-]/g,'')).map(x=>`${x.slice(0,2)}-${x.slice(2,5)}-${x.slice(5)}`);
 const dates=[...collect(/(?:date\s*(?:de\s*(?:facture|l['’]avis)|facture|avis)?|émis(?:e)?\s*le)\s*[:\-]?\s*(\d{2}[/.\-]\d{2}[/.\-]\d{4}|\d{4}-\d{2}-\d{2})/gi),...collect(/facture\s*(?:(?:n[°ºo]|num[eé]ro|#)\s*[:\-]?\s*[A-Z0-9][A-Z0-9_\/-]*\s+)?du\s+(\d{2}[/.\-]\d{2}[/.\-]\d{4}|\d{4}-\d{2}-\d{2})/gi)].map(iso);
 const amounts=collect(/(?:total\s*(?:[àa]\s*payer|t\.?t\.?c\.?)|net\s*[àa]\s*payer|montant\s*(?:de\s*l['’]amende|t\.?t\.?c\.?))\s*[:=]?\s*(\d[\d .]*[,.]\d{2}|\d+)\s*(?:€|EUR)?/gi).map(s=>Number(s.replace(/ /g,'').replace(/\.(?=\d{3})/g,'').replace(',','.')));
 const notices=collect(/(?:num[eé]ro\s*(?:de\s*l['’]avis|d['’]avis)|avis\s*(?:n[°ºo]|num[eé]ro))\s*[:\-]?\s*([0-9][0-9 ]{8,20})/gi).map(x=>x.replace(/ /g,''));
 const invoices=collect(/(?:facture\s*(?:n[°ºo]|num[eé]ro|#)|num[eé]ro\s*de\s*facture)\s*[:\-]?\s*([A-Z0-9][A-Z0-9_\/-]+)/gi);
 const supplier=collect(/(?:fournisseur|[ée]metteur)\s*:\s*([^\r\n]+)/gi);
 const due=collect(/(?:date\s*limite|[àa]\s*d[eé]signer\s*avant\s*le|[eé]ch[eé]ance)\s*[:\-]?\s*(\d{2}[/.\-]\d{2}[/.\-]\d{4}|\d{4}-\d{2}-\d{2})/gi).map(iso);
 const values={plate:unique(plates),date:unique(dates),amount:unique(amounts),noticeNumber:unique(notices),reference:unique(invoices),supplier,deadline:due};
 const fields=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v.length===1?v[0]:'']));
 const warnings=Object.entries(values).filter(([,v])=>v.length>1).map(([k])=>`Plusieurs valeurs possibles pour ${k} : vérification nécessaire.`);
 return {kind:/AVIS DE CONTRAVENTION|INFRACTION|ANTAI/.test(upper)?'PV':/FACTURE|TOTAL TTC|TOTAL T\.T\.C/.test(upper)?'Facture':'Autre',fields,candidates:values,warnings,method:'Reconnaissance locale puis extraction de libellés. Tous les champs doivent être relus.'};
}
