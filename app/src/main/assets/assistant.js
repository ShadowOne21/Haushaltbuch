/* Haushaltsbuch local financial QA assistant.
 * Intent parsing and financial arithmetic entirely on device. No network, no LLM.
 * This is explicitly a rules-based prototype, not a generative language model.
 */
(function(root){
'use strict';
const MONTHS=['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
const MONEY=n=>new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(Number(n)||0);
const normalize=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ß/g,'ss').replace(/[^a-z0-9äöü€.,\s/-]/g,' ').replace(/\s+/g,' ').trim();
const synonyms={
 'Wohnen':['wohnen','wohnung','miete','gas','strom','nebenkosten','heizung'],
 'Lebensmittel':['lebensmittel','supermarkt','einkauf','einkaufen','lidl','aldi','rewe','edeka','essen einkaufen'],
 'Essen / Bestellen':['fastfood','fast food','lieferando','bestellen','restaurant','gastronomie','pizza','döner','doner','mc donalds','mcdonalds','essen auswarts','essen ausser haus'],
 'Auto':['auto','autokosten','fahrzeug','kfz','benzin','diesel','tanken','tankstelle','kraftstoff','sprit','werkstatt','reparatur','parken'],
 'Mobilität / ÖPNV':['bahn','bus','ticket','fahrkarte','opnv','öffentliche verkehrsmittel','zug','taxi'],
 'Gesundheit':['gesundheit','medizin','medikamente','arzt','apotheke','zahn','brille'],
 'Familie & Kinder':['familie','kinder','baby','kind','windeln','kita','spielzeug'],
 'Kleidung':['kleidung','bekleidung','schuhe','hose','jacke'],
 'Haushalt':['haushalt','reinigung','haushaltsartikel','möbel','mobel','elektrogerat'],
 'Kommunikation':['telefon','internet','mobilfunk','handy','kommunikation'],
 'Abonnements':['abo','abonnement','streaming','software','mitgliedschaft','cloud'],
 'Versicherungen':['versicherung','haftpflicht','rechtsschutz','hausrat'],
 'Behörden / Gebühren':['behorden','amt','busgeld','gebuhr','dokument'],
 'Bank / Gebühren':['kontofuhrung','bankgebuhr','kontogebuhr'],
 'Freizeit':['freizeit','kino','ausflug','hobby','spiel'],
 'Bildung':['bildung','schule','kurs','bucher','prufung'],
 'Geschenke / Spenden':['geschenk','spende','geschenke'],
 'Sonstiges':['sonstiges']
};
const incomeTargets=[
 {cat:'Familienleistungen',sub:'Kindergeld',words:['kindergeld']},
 {cat:'Familienleistungen',sub:'Elterngeld',words:['elterngeld']},
 {cat:'Sozialleistungen',sub:'Jobcenter',words:['jobcenter','burgergeld','bürgergeld']},
 {cat:'Sozialleistungen',sub:'Agentur für Arbeit',words:['arbeitsagentur','agentur fur arbeit','arbeitslosengeld']},
 {cat:'Einkommen',sub:'Gehalt',words:['gehalt','arbeitslohn','lohn']},
 {cat:'Einkommen',sub:'Nebenjob',words:['nebenjob','nebenverdienst']},
 {cat:'Einkommen',sub:'Trinkgeld',words:['trinkgeld']},
 {cat:'Verkäufe',sub:null,words:['verkauf','kleinanzeigen']},
];
const subSynonyms={
 'Kraftstoff':['benzin','diesel','tanken','kraftstoff','sprit','tankstelle'],
 'Reparatur':['reparatur','reparieren','werkstatt'],
 'Parken':['parken','parkplatz','parkhaus','parkgebuhren'],
 'Fastfood unterwegs':['fastfood','fast food','mcdonalds','burger','doner','döner'],
 'Lieferdienst zuhause':['lieferdienst','bestellen','lieferando','delivery'],
 'Medikamente':['medikamente','tabletten','arznei','medizin'],
 'Miete':['miete'],
 'Strom':['strom'],
 'Gas':['gas'],
 'Internet':['internet'],
 'Mobilfunk':['handy','mobilfunk','handytarif'],
 'Supermarkt':['supermarkt','lidl','aldi','rewe','edeka'],
 'Kindergeld':['kindergeld'],
 'Elterngeld':['elterngeld'],
 'Gehalt':['gehalt','lohn'],
 'Nebenjob':['nebenjob','nebenverdienst'],
};
function matchesText(q,s){return (' '+q+' ').includes(' '+s+' ')}
function extractTarget(q){
 let cat=null,sub=null,best=-1;
 for(const [c,terms] of Object.entries(synonyms))for(const term of terms){
   const t=normalize(term);
   if(matchesText(q,t)&&t.length>best){cat=c;best=t.length;}
 }
 for(const [s,terms] of Object.entries(subSynonyms))for(const term of terms){
  let t=normalize(term);
  if(matchesText(q,t)&&(!sub || t.length>sub.length)){sub=s;}
 }
 if(sub&&!cat){for(const [c,subs] of Object.entries({
   'Auto':['Kraftstoff','Reparatur','Parken'],
   'Essen / Bestellen':['Fastfood unterwegs','Lieferdienst zuhause'],
   'Gesundheit':['Medikamente'],
   'Wohnen':['Miete','Strom','Gas'],
   'Kommunikation':['Internet','Mobilfunk'],
   'Lebensmittel':['Supermarkt']
 }))if(subs.includes(sub))cat=c;}
 if(sub && cat){const allowed={
 'Auto':['Kraftstoff','Reparatur','Parken'],
 'Wohnen':['Miete','Strom','Gas'],
 'Gesundheit':['Medikamente'],
 'Kommunikation':['Internet','Mobilfunk'],
 'Lebensmittel':['Supermarkt'],
 'Essen / Bestellen':['Fastfood unterwegs','Lieferdienst zuhause']
 };if(allowed[cat] && !allowed[cat].includes(sub))sub=null;}
 return {cat,sub};
}
function period(q,ctx){
 let y=ctx.year||new Date().getFullYear(), m=null;
 const yrs=[...q.matchAll(/(?:^|\s)(20\d{2}|19\d{2})(?:\s|$)/g)];
 if(yrs.length)y=Number(yrs[0][1]);
 else if(/vorjahr|letztes jahr|vergangenes jahr/.test(q))y=(ctx.year||new Date().getFullYear())-1;
 let monthMatches=[];
 MONTHS.forEach((n,i)=>{
   const nrm=normalize(n), pos=q.indexOf(nrm);if(pos>=0)monthMatches.push({month:i,pos});
   if(i===2){let special=q.indexOf('maerz');if(special>=0)monthMatches.push({month:i,pos:special});}
 });
 monthMatches=[...new Map(monthMatches.sort((a,b)=>a.pos-b.pos).map(x=>[x.month,x])).values()].sort((a,b)=>a.pos-b.pos).map(x=>x.month);
 if(monthMatches.length===1)m=monthMatches[0];
 if(monthMatches.length===0){
  const calendar=new Date();
  if(/\bpro monat\b|\bjeden monat\b/.test(q) && monthMatches.length===0){m=ctx.selectedMonth??new Date().getMonth();}
  else if(/letzten monat|vergangenen monat|vormonat/.test(q)){
   m=calendar.getMonth()-1;y=yrs.length?y:calendar.getFullYear();if(m<0){m=11;y--}
  } else if(/diesen monat|diesem monat|im aktuellen monat|aktuell.*monat|heute/.test(q)){
   m=calendar.getMonth();if(!yrs.length)y=calendar.getFullYear();
  } else if(/\bmonat\b/.test(q) && !/pro monat|jeden monat|durchschnitt pro monat/.test(q)){
   m=ctx.selectedMonth??calendar.getMonth();
  }
 }
 return {y,m,months:monthMatches};
}
function allIn(ctx,y,m){return (ctx.data.entries||[]).filter(e=>{
  if(!e.date||!/^\d{4}-\d{2}-\d{2}$/.test(e.date))return false;
  return Number(e.date.slice(0,4))===y&&(m===null||Number(e.date.slice(5,7))===m+1)
 });}
function filteredCategory(ctx,y,m,cat,sub){
 const months=m===null?Array.from({length:12},(_,i)=>i):[m];
 let total=0, count=0;
 for(const mm of months){
  for(const f of (ctx.data.fixedExpenses||[])){
   if(Number(f.year)!==y || !((Number(f.startMonth)||1)<=mm+1&&(Number(f.endMonth)||12)>=mm+1))continue;
   if(cat && (f.category||'Sonstiges')!==cat)continue;
   // fixed entries do not have a dedicated subcategory: avoid claiming breakdown
   if(sub){if(!normalize(f.name||'').includes(normalize(sub)) && !(subSynonyms[sub]||[]).some(t=>normalize(f.name||'').includes(normalize(t))))continue;}
   total+=Number(f.amount)||0;count++;
  }
 }
 for(const e of allIn(ctx,y,m)){
  if(e.excludeFromTotals || !['expense','refund'].includes(e.type))continue;
  if(cat&&(e.category||'Sonstiges')!==cat)continue;
  if(sub && e.subcategory!==sub)continue;
  total+=(e.type==='refund'?-1:1)*(Number(e.amount)||0);count++;
 }
 return {total:Math.round(total*100)/100,count};
}
function incomeTarget(q){for(const item of incomeTargets){if(item.words.some(w=>matchesText(q,normalize(w))))return item;}return null}
function incomeFiltered(ctx,y,m,cat,sub){
 let val=0,count=0;
 for(const mm of (m===null?Array.from({length:12},(_,i)=>i):[m]))for(const f of ctx.fixedForMonth('income',y,mm)){
  if((f.category||'Sonstige Einnahmen')!==cat)continue;
  if(sub && !(normalize(f.name||'').includes(normalize(sub)) || (incomeTargets.find(t=>t.sub===sub)?.words||[]).some(t=>normalize(f.name||'').includes(normalize(t))) || ({'Kindergeld':['kg'],'Jobcenter':['jc'],'Agentur für Arbeit':['ba','afa'],'Elterngeld':['eg']}[sub]||[]).includes(normalize(f.name||''))))continue;
  val+=(Number(f.amount)||0);count++;
 }
 for(const e of allIn(ctx,y,m)){
  if(e.type!=='income'||e.excludeFromTotals||e.category!==cat)continue;
  if(sub && e.subcategory!==sub)continue;
  val+=(Number(e.amount)||0);count++;
 }
 return {val:round(val),count};
}
function scopeLabel({y,m}){return m===null?'im Jahr '+y:'im '+MONTHS[m]+' '+y}
function fixedOverview(ctx,y){const income=Array.from({length:12},(_,m)=>ctx.fixedSum('income',y,m)),expense=Array.from({length:12},(_,m)=>ctx.fixedSum('expense',y,m));return {income:income.reduce((a,b)=>a+b,0),expense:expense.reduce((a,b)=>a+b,0)};}
function topCat(ctx,y,m){let out={};for(const mm of (m===null?Array.from({length:12},(_,i)=>i):[m]))for(const [k,v] of ctx.categoriesFor(y,mm)){out[k]=(out[k]||0)+v;}return Object.entries(out).filter(([_,v])=>v>0).sort((a,b)=>b[1]-a[1]);}
function hasRealData(ctx,y,m){
 let real=allIn(ctx,y,m).some(e=>e.type!=='transfer'&&!e.excludeFromTotals);
 if(real)return true;
 const months=m===null?Array.from({length:12},(_,i)=>i):[m];
 return months.some(mm=>(ctx.fixedForMonth('income',y,mm).length+ctx.fixedForMonth('expense',y,mm).length)>0);
}
function variableCategoryRows(ctx,y,m){let totals={};for(const e of allIn(ctx,y,m))if(!e.excludeFromTotals&&['expense','refund'].includes(e.type)){
 let k=e.category||'Sonstiges';totals[k]=(totals[k]||0)+(e.type==='refund'?-1:1)*(Number(e.amount)||0);
 }return Object.entries(totals).filter(([_,v])=>v>0).sort((a,b)=>b[1]-a[1]);}
function round(n){return Math.round(n*100)/100}
function answer(input,ctx){
 const q=normalize(input);
 if(!q)return {text:'Schreibe eine Finanzfrage, zum Beispiel: Wie viel habe ich im September für Benzin ausgegeben?',type:'help'};
 const p=period(q,ctx);
 let {cat,sub}=extractTarget(q);
 const inCategory=!!cat;
 const metric=p.m===null?ctx.annual(p.y):ctx.metric(p.y,p.m);
 const source='Grundlage: lokal gespeicherte Buchungen und geplante Fixbeträge. Fixbeträge gelten nicht automatisch als bezahlt.';
 if(/\b(hilfe|was kannst du|beispiele|fragen|funktion)\b/.test(q))return {text:'Ich kann deine Einnahmen, Ausgaben, Kontostände und Fixbeträge auswerten, Kategorien vergleichen sowie einfache Prognosen und Simulationen berechnen.\n\nBeispiele:\n• Wie viel Benzin im September 2026?\n• Welche Kategorie war 2026 am teuersten?\n• Wie hoch sind meine Fixkosten im Monat?\n• Warum war September teurer als August?\n• Kann ich mir 500 Euro leisten?\n\nIch bin ein lokaler, regelbasierter Finanzassistent – kein großes Sprachmodell.',type:'help'};
 if(/\b(konto|konten|girokonto|bargeld|geldtasche|kontostand|geldbestand)\b/.test(q) && !inCategory){
  const list=ctx.data.accounts||[];
  if(!list.length)return {text:'Du hast noch keine Konten oder Bargeldorte eingerichtet. Im Bereich „Konten“ kannst du sie hinzufügen.',type:'accounts'};
  let wanted=list.find(a=>normalize(a.name).length>2 && q.includes(normalize(a.name)));
  if(wanted)return {text:`${wanted.name}: ${MONEY(ctx.accountBalance(wanted.id))}.\nDer Bestand berücksichtigt Anfangsbetrag, zugeordnete Einträge und Umbuchungen. Nicht zugeordnete Buchungen fehlen im Kontostand.`,type:'accounts'};
  let all=list.reduce((s,a)=>s+ctx.accountBalance(a.id),0);
  return {text:'Bekannter Geldbestand: '+MONEY(all)+'\n'+list.map(a=>'• '+a.name+': '+MONEY(ctx.accountBalance(a.id))).join('\n')+'\n\nKontostände können unvollständig sein, wenn Buchungen keinem Konto zugeordnet wurden.',type:'accounts'};
 }
 if(/\b(prognose|vorhersage|voraussichtlich|nachsten monat|naechsten monat)\b/.test(q)){
  const now=new Date(), m=now.getMonth(), y=now.getFullYear(), prev=[];
  for(let step=0;step<6&&prev.length<3;step++){
   const d=new Date(y,m-step,1),yy=d.getFullYear(),mm=d.getMonth();
   if(allIn(ctx,yy,mm).some(e=>['expense','refund'].includes(e.type)&&!e.excludeFromTotals))prev.push(ctx.metric(yy,mm).extraExp);
  }
  if(prev.length<2)return {text:'Für eine belastbare Schätzung brauche ich Buchungen aus mindestens zwei vergangenen Monaten. Bisher reichen die Daten nicht aus. Trage zunächst regelmäßig deine Ausgaben ein.',type:'forecast'};
  let next=new Date(y,m+1,1),fy=next.getFullYear(),fm=next.getMonth();
  let av=prev.reduce((s,x)=>s+x,0)/prev.length;
  let fe=ctx.fixedSum('expense',fy,fm),fi=ctx.fixedSum('income',fy,fm);
  return {text:`Unverbindliche Schätzung für ${MONTHS[fm]} ${fy}:\n• Variable Ausgaben (Ø aus ${prev.length} Monaten): ${MONEY(av)}\n• Geplante Fixkosten: ${MONEY(fe)}\n• Geschätzte Gesamtausgaben: ${MONEY(av+fe)}\n• Bekannte fixe Einnahmen: ${MONEY(fi)}\n\nSchätzung, keine garantierte Vorhersage. Einmalige Ausgaben und fehlende Einnahmen können das Ergebnis stark verändern.`,type:'forecast'};
 }
 if(/(kann ich mir|leisten|anschaffung|kaufen fur|kaufen für)/.test(q)){
  const mx=input.match(/(\d{1,7}(?:[.,]\d{1,2})?)\s*(?:€|euro)/i);
  if(!mx)return {text:'Nenne mir bitte einen Betrag, etwa: Kann ich mir 500 Euro leisten?',type:'simulate'};
  const amount=Number(mx[1].replace(',','.'));
  if(!(amount>0))return {text:'Bitte einen positiven Betrag angeben.',type:'simulate'};
  const now=new Date();const current=ctx.metric(now.getFullYear(),now.getMonth());
  const after=current.net-amount;
  return {text:`Rechenbeispiel für ${MONTHS[now.getMonth()]} ${now.getFullYear()}:\n• Aktueller geplanter Monatssaldo: ${MONEY(current.net)}\n• Geplante Anschaffung: −${MONEY(amount)}\n• Saldo danach: ${MONEY(after)}\n\n${after<0?'Der Monatssaldo wäre damit negativ.':'Rechnerisch bleibt ein positiver Monatssaldo.'} Das sagt noch nicht aus, ob der Kauf tatsächlich finanzierbar ist: offene Rechnungen, Rücklagen und Kontobestände müssen berücksichtigt werden.`,type:'simulate'};
 }
 if(/(warum|vergleich|verglich|unterschied|teurer als|mehr als|weniger als|verandert|verändert)/.test(q)
  && (p.months.length>=2 || /\b(ausgaben|ausgabe|einnahmen|kosten|teurer|monat|monate|ausgegeben|kategorie)\b/.test(q))
  && (!inCategory||p.months.length>=2)){
  let idxs=p.months.length>=2?p.months.slice(0,2):[];
  let a,b,y1=p.y,y2=p.y;
  if(idxs.length>=2){a=idxs[0];b=idxs[1];}
  else{a=p.m!==null?p.m:(ctx.selectedMonth??new Date().getMonth());b=a-1;if(b<0){b=11;y2=y1-1;}}
  const m1=ctx.metric(y1,a),m2=ctx.metric(y2,b),delta=m1.exp-m2.exp;
  let ca=Object.fromEntries(ctx.categoriesFor(y1,a)),cb=Object.fromEntries(ctx.categoriesFor(y2,b));
  let diffs=[...new Set([...Object.keys(ca),...Object.keys(cb)])].map(k=>[k,(ca[k]||0)-(cb[k]||0)]).filter(([,v])=>Math.abs(v)>0.005).sort((x,y)=>Math.abs(y[1])-Math.abs(x[1]));
  const reason=diffs.length?('\nGrößte Unterschiede:\n'+diffs.slice(0,4).map(([k,v])=>`• ${k}: ${v>0?'+':''}${MONEY(v)}`).join('\n')):'\nKeine kategorisierten Unterschiede vorhanden.';
  return {text:`${MONTHS[a]} ${y1}: ${MONEY(m1.exp)} Ausgaben\n${MONTHS[b]} ${y2}: ${MONEY(m2.exp)} Ausgaben\nDifferenz: ${delta>=0?'+':''}${MONEY(delta)}${reason}\n\n${source}`,type:'compare'};
 }
 if(/(wo.*spar|spartipp|spartipps|einsparen|optimier|sparen konnen|sparen können)/.test(q)){
  const top=variableCategoryRows(ctx,p.y,p.m);
  if(!top.length)return {text:'Noch keine variablen Ausgaben in diesem Zeitraum erfasst. Ohne Buchungen kann ich keine datenbasierten Spartipps ableiten.',type:'tips'};
  let total=top.reduce((s,[,v])=>s+v,0);
  return {text:`Die größten variablen Ausgabenkategorien ${scopeLabel(p)} sind:\n${top.slice(0,4).map(([k,v])=>'• '+k+': '+MONEY(v)).join('\n')}\n\nPrüfe zuerst die freiwilligen Ausgaben in diesen Kategorien. Beispielsweise würden 10 % weniger variable Ausgaben rechnerisch ${MONEY(total*.1)} sparen. Nicht jede Ausgabe lässt sich sinnvoll reduzieren.\n\n${source}`,type:'tips'};
 }
 if(/(grosste|groesste|hochste|teuerste|meiste|wohin geht|wo geht|welche kategorie|kosten am meisten|ausgaben nach kategorie)/.test(q)){
  let ranked=topCat(ctx,p.y,p.m);
  if(!ranked.length)return {text:`Für ${scopeLabel(p)} sind noch keine Ausgaben vorhanden.`,type:'top'};
  return {text:`Größte Ausgabenkategorien ${scopeLabel(p)}:\n${ranked.slice(0,6).map(([k,v],i)=>`${i+1}. ${k}: ${MONEY(v)}`).join('\n')}\n\n${source}`,type:'top'};
 }
 const it=incomeTarget(q);
 if(it&&/\b(wieviel|wie viel|einnahmen|einkommen|erhalten|bekommen|bekomme|gehalt|lohn|kindergeld|elterngeld|verdient|ausgezahlt)\b/.test(q)){
  const v=incomeFiltered(ctx,p.y,p.m,it.cat,it.sub);
  const label=it.sub||it.cat;
  return {text:`${label} ${scopeLabel(p)}: ${MONEY(v.val)}.\n${v.count} berücksichtigte Position(en), geplante fixe Einnahmen eingeschlossen.\n${v.count===0?'Noch keine Einträge hierzu vorhanden.\n':''}\n${source}`,type:'income-category'};
 }
 if(/\b(fixkosten|fixe kosten|feste kosten|fixe einnahmen|feste einnahmen|nach meinen fixkosten)\b/.test(q)){
  if(p.m===null){let f=fixedOverview(ctx,p.y);
   return {text:`Fixbeträge ${scopeLabel(p)}:\n• Geplante fixe Einnahmen: ${MONEY(f.income)}\n• Geplante Fixkosten: ${MONEY(f.expense)}\n• Differenz: ${MONEY(f.income-f.expense)}\n\nDie Werte können sich innerhalb des Jahres ändern. Es handelt sich um geplante Beträge, nicht um Zahlungsbestätigungen.`,type:'fixed'};}
  let inc=ctx.fixedSum('income',p.y,p.m),exp=ctx.fixedSum('expense',p.y,p.m);
  return {text:`Geplante Fixbeträge ${scopeLabel(p)}:\n• Fixe Einnahmen: ${MONEY(inc)}\n• Fixkosten: ${MONEY(exp)}\n• Nach Fixkosten: ${MONEY(inc-exp)}\n\nTatsächliche Zahlungen werden gesondert erfasst.`,type:'fixed'};
 }
 if(inCategory && /(ausgegeben|ausgabe|ausgaben|kostet|kosten|bezahlt|bezahle|fur|für|wieviel|wie viel|summe|gesamt)/.test(q)){
   const v=filteredCategory(ctx,p.y,p.m,cat,sub);
   let label=sub?`${cat} → ${sub}`:cat;
   return {text:`${label} ${scopeLabel(p)}: ${MONEY(v.total)}.\n${v.count} berücksichtigte Position(en), einschließlich geplanter Fixbeträge, sofern passend.\n${v.count===0?'In diesem Zeitraum liegen hierzu noch keine Buchungen vor.\n':''}\n${source}`,type:'category'};
 }
 if(/\b(einnahmen|einkommen|verdient|bekommen|erhalten|eingenommen|lohn|gehalt)\b/.test(q))return {text:`Einnahmen ${scopeLabel(p)}: ${MONEY(metric.inc)}.\nDavon geplante fixe Einnahmen: ${MONEY(p.m===null?fixedOverview(ctx,p.y).income:metric.fi)}.\n\n${source}`,type:'income'};
 if(/\b(saldo|bilanz|ubrig|übrig|rest|verfugbar|verfügbar|gespart|erspart|uberschuss|überschuss)\b/.test(q))return {text:`Rechnerischer Saldo ${scopeLabel(p)}: ${MONEY(metric.net)}.\nEinnahmen: ${MONEY(metric.inc)}\nAusgaben: ${MONEY(metric.exp)}\n\nDer Saldo ist kein verifizierter Bankkontostand. ${source}`,type:'balance'};
 if(/\b(ausgegeben|ausgabe|ausgaben|kostet|kosten|bezahlt|wie viel|wieviel)\b/.test(q))return {text:`Ausgaben ${scopeLabel(p)}: ${MONEY(metric.exp)}.\nDavon geplante Fixkosten: ${MONEY(p.m===null?fixedOverview(ctx,p.y).expense:metric.fe)}.\n\n${source}`,type:'expense'};
 return {text:'Diese Frage kann ich in dieser Testversion noch nicht zuverlässig beantworten. Versuche zum Beispiel „Wie viel habe ich im September für Benzin ausgegeben?“, „Welche Kategorie war am teuersten?“ oder „Wie hoch ist mein Saldo 2026?“.\n\nDieser Assistent nutzt lokale Regeln, kein generatives Sprachmodell.',type:'fallback'};
}
root.FinanceAssistant={answer,normalize,period,extractTarget,filteredCategory};
})(typeof window!=='undefined'?window:globalThis);
