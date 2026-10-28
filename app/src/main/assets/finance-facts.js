/* Haushaltsbuch financial fact interface – local, read-only, bounded.
 * No IBANs, raw transaction descriptions, mutation methods or external requests
 * ever leave this interface. No generative model is bundled yet.
 */
(function(root) {
'use strict';
const MONTHS=['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
const money=n=>new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(n);
const cents=n=>{
 const v=Number(n);
 if(!Number.isFinite(v)||Math.abs(v)>1e12)throw Error('invalid monetary value');
 return Math.round(v*100);
};
const euroCents=n=>Math.round(n)/100;
const yearOK=n=>Number.isInteger(n)&&n>=1900&&n<=9999;
const monthOK=n=>Number.isInteger(n)&&n>=0&&n<=11;
const fail=(code,description)=>Object.freeze({ok:false,code,description});
function norm(s){return String(s||'').toLocaleLowerCase('de-DE').normalize('NFD')
 .replace(/[\u0300-\u036f]/g,'').replace(/ß/g,'ss')
 .replace(/[^a-z0-9\s./-]/g,' ').replace(/\s+/g,' ').trim();}
function parsedYears(text){return [...new Set([...String(text).matchAll(/\b(?:19|20)\d{2}\b/g)]
 .map(match=>Number(match[0])))];}
function safeMonth(ctx,y,m){
 const x=ctx.metric(y,m);
 if(!x||!['inc','exp','net','fi','fe'].every(k=>Number.isFinite(x[k])))
  throw Error('finance engine returned incomplete data');
 return Object.freeze({month:m+1,name:MONTHS[m],incomeCents:cents(x.inc),
  expenseCents:cents(x.exp),balanceCents:cents(x.net),
  fixedIncomeCents:cents(x.fi),fixedExpenseCents:cents(x.fe),
  hasRecords:Boolean(ctx.hasRecords(y,m))});
}
function getMonths(ctx,y){return Object.freeze(MONTHS.map((_,m)=>safeMonth(ctx,y,m)));}
function totals(rows){
 const add=field=>rows.reduce((s,m)=>s+m[field],0);
 return Object.freeze({
   income:euroCents(add('incomeCents')),
   expenses:euroCents(add('expenseCents')),
   balance:euroCents(add('balanceCents')),
   plannedIncome:euroCents(add('fixedIncomeCents')),
   plannedExpenses:euroCents(add('fixedExpenseCents'))
 });
}
function evaluate(request,ctx){
 if(!ctx||typeof ctx.metric!=='function'||typeof ctx.hasRecords!=='function'
  ||typeof ctx.categoriesFor!=='function')
  return fail('engine','Finanzberechnung nicht verfügbar.');
 if(!request||typeof request!=='object')return fail('request','Ungültige Anfrage.');
 const kind=request.kind,year=Number(request.year);
 if(!['year_summary','compare_years','monthly_trend','category_summary'].includes(kind))
  return fail('unsupported','Diese Finanzabfrage wird noch nicht unterstützt.');
 if(!yearOK(year))return fail('year','Jahr zwischen 1900 und 9999 wählen.');
 try{
  if(kind==='compare_years'){
   const other=Number(request.otherYear);
   if(!yearOK(other)||other===year)return fail('year','Zwei unterschiedliche gültige Jahre wählen.');
   const a=getMonths(ctx,year),b=getMonths(ctx,other);
   if(!a.some(x=>x.hasRecords)||!b.some(x=>x.hasRecords))
    return fail('missing_data','Für mindestens eines der Jahre sind noch keine Finanzdaten erfasst.');
   const now=totals(a),prev=totals(b);
   return Object.freeze({ok:true,kind,year,otherYear:other,
    current:now,previous:prev,
    changes:Object.freeze({expenses:euroCents(cents(now.expenses)-cents(prev.expenses)),
      income:euroCents(cents(now.income)-cents(prev.income)),
      balance:euroCents(cents(now.balance)-cents(prev.balance))}),
    accounting:'actual_and_planned',readOnly:true});
  }
  if(kind==='category_summary'){
   const cat=request.category,month=request.month==null?null:Number(request.month);
   if(typeof cat!=='string'||!cat.trim()||cat.length>100)
    return fail('category','Eine gültige Kategorie auswählen.');
   if(month!==null&&!monthOK(month))return fail('month','Ungültiger Monat.');
   let sum=0,present=false;
   for(const m of (month===null?MONTHS.map((_,i)=>i):[month])){
    present ||= Boolean(ctx.hasRecords(year,m));
    const categories=ctx.categoriesFor(year,m);
    if(!Array.isArray(categories))throw Error('invalid categories');
    for(const item of categories)if(item[0]===cat)sum+=cents(item[1]);
   }
   if(!present)return fail('missing_data','Für diesen Zeitraum liegen keine Buchungen oder Fixbeträge vor.');
   return Object.freeze({ok:true,kind,year,month,category:cat,amount:euroCents(sum),
      accounting:'actual_and_planned',readOnly:true});
  }
  const rows=getMonths(ctx,year);
  if(!rows.some(x=>x.hasRecords))
   return fail('missing_data','Für dieses Jahr sind keine Buchungen oder Fixbeträge vorhanden.');
  const t=totals(rows);
  return Object.freeze(kind==='monthly_trend'
    ? {ok:true,kind,year,months:rows,totals:t,accounting:'actual_and_planned',readOnly:true}
    : {ok:true,kind,year,totals:t,accounting:'actual_and_planned',readOnly:true});
 }catch(_){return fail('engine','Die Finanzdaten konnten nicht zuverlässig berechnet werden.');}
}
function routeQuestion(input,ctx){
 if(typeof input!=='string'||input.length>350)return null;
 const q=norm(input),years=parsedYears(q);
 const selected=yearOK(Number(ctx?.year))?Number(ctx.year):new Date().getFullYear();
 const finance=/\b(ausgaben|einnahmen|kosten|ausgegeben|saldo|bilanz|budget|monatsverlauf|monate|monatsubersicht)\b/.test(q);
 const compare=/\b(vergleich|vergleiche|verglichen|gegenuber|unterschied|vs|vorjahr|letzten jahr|vergangenen jahr)\b/.test(q);
 if(finance&&compare&&(years.length>=2||/vorjahr|letzten jahr|vergangenen jahr/.test(q))){
  const year=years[0]??selected;
  return {kind:'compare_years',year,otherYear:years[1]??year-1};
 }
 if(/monatsverlauf|monatsubersicht|monatsvergleich|ausgaben je monat|ausgaben pro monat|monat fur monat/.test(q)
    &&years.length<=1)return {kind:'monthly_trend',year:years[0]??selected};
 if(/jahresbilanz|jahresubersicht|jahressaldo/.test(q)
    &&years.length<=1)return {kind:'year_summary',year:years[0]??selected};
 return null;
}
function formatFact(f){
 if(!f||!f.ok)return f?.description||'Keine verlässliche Berechnung möglich.';
 const source='Grundlage: lokale Buchungen und geplante Fixbeträge. Fixbeträge sind nicht automatisch bezahlt; Umbuchungen sind keine Ausgaben.';
 if(f.kind==='compare_years'){
  const a=f.current,b=f.previous,d=f.changes;
  return ['Jahresvergleich '+f.year+' gegenüber '+f.otherYear,
   'Ausgaben '+f.year+': '+money(a.expenses),
   'Ausgaben '+f.otherYear+': '+money(b.expenses),
   'Änderung Ausgaben: '+(d.expenses>=0?'+':'')+money(d.expenses),
   'Einnahmen '+f.year+': '+money(a.income),
   'Einnahmen '+f.otherYear+': '+money(b.income),
   'Änderung Einnahmen: '+(d.income>=0?'+':'')+money(d.income),
   'Saldo '+f.year+': '+money(a.balance),
   'Saldo '+f.otherYear+': '+money(b.balance),'',source].join('\n');
 }
 if(f.kind==='monthly_trend')return [
   'Monatsverlauf '+f.year+':',
   ...f.months.map(m=>'• '+m.name+': '+(m.hasRecords?money(euroCents(m.expenseCents)):'keine Einträge')),
   '','Jahresausgaben inklusive Planung: '+money(f.totals.expenses),'',source].join('\n');
 if(f.kind==='year_summary')return ['Jahresübersicht '+f.year+':',
   'Einnahmen: '+money(f.totals.income),
   'Ausgaben: '+money(f.totals.expenses),
   'Saldo: '+money(f.totals.balance),'',source].join('\n');
 return f.category+' '+(f.month===null?'im Jahr '+f.year:'im '+MONTHS[f.month]+' '+f.year)
   +': '+money(f.amount)+'.\n\n'+source;
}
function answer(question,ctx){
 const request=routeQuestion(question,ctx);
 if(!request)return null;
 const fact=evaluate(request,ctx);
 return Object.freeze({type:'verified-fact',text:formatFact(fact),fact});
}
root.FinanceFacts=Object.freeze({version:1,evaluate,routeQuestion,formatFact,answer});
})(typeof window!=='undefined'?window:globalThis);
