/* Offline finance fact contract tests. Run: node tests/test_finance_facts.cjs */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,
  '../app/src/main/assets/finance-facts.js'),'utf8');
const sandbox={window:{}};
vm.runInNewContext(source,sandbox,{filename:'finance-facts.js',timeout:3000});
const facts=sandbox.window.FinanceFacts;
assert.equal(facts.version,1);
const records=new Map([
 ['2025-0',{inc:1000,exp:200,net:800,fi:0,fe:0,cat:[['Auto',200]]}],
 ['2026-0',{inc:1200,exp:100,net:1100,fi:0,fe:0,cat:[['Auto',100]]}],
 ['2026-1',{inc:0,exp:50,net:-50,fi:0,fe:0,cat:[['Auto',50]]}]
]);
const empty={inc:0,exp:0,net:0,fi:0,fe:0,cat:[]};
let called=0;
const ctx={
 year:2026,
 metric:(y,m)=>{called++;return records.get(y+'-'+m)||empty;},
 categoriesFor:(y,m)=>(records.get(y+'-'+m)||empty).cat,
 hasRecords:(y,m)=>records.has(y+'-'+m)
};
function simple(obj){
 return JSON.parse(JSON.stringify(obj));
}
const comparison=simple(facts.evaluate({kind:'compare_years',year:2026,otherYear:2025},ctx));
assert.equal(comparison.ok,true);
assert.equal(comparison.current.expenses,150);
assert.equal(comparison.previous.expenses,200);
assert.equal(comparison.changes.expenses,-50);
assert.equal(comparison.current.balance,1050);
assert.equal(comparison.previous.balance,800);
assert.equal(comparison.readOnly,true);
const fromChat=facts.answer('Vergleiche meine Ausgaben 2026 mit 2025',ctx);
assert.equal(fromChat.fact.kind,'compare_years');
assert.match(fromChat.text,/150,00/);
assert.match(fromChat.text,/200,00/);
assert.match(fromChat.text,/geplante Fixbeträge|geplanten Fixbeträge/);
const monthly=simple(facts.evaluate({kind:'monthly_trend',year:2026},ctx));
assert.equal(monthly.months.length,12);
assert.equal(monthly.months[0].expenseCents,10000);
assert.equal(monthly.months[1].expenseCents,5000);
assert.equal(monthly.months[2].hasRecords,false);
assert.equal(monthly.totals.expenses,150);
assert.match(facts.answer('Ausgaben pro Monat 2026',ctx).text,/keine Einträge/);
assert.equal(facts.answer('Was bedeutet Bargeld?',ctx),null);
const missing=facts.evaluate({kind:'compare_years',year:2026,otherYear:2024},ctx);
assert.equal(missing.code,'missing_data');
assert.doesNotMatch(facts.formatFact(missing),/0,00/);
const cat=facts.evaluate({kind:'category_summary',year:2026,month:null,category:'Auto'},ctx);
assert.equal(cat.amount,150);
assert.equal(facts.evaluate({kind:'year_summary',year:2023},ctx).code,'missing_data');
assert.equal(facts.evaluate({kind:'year_summary',year:1899},ctx).code,'year');
assert.equal(facts.evaluate({kind:'category_summary',year:2026,month:15,category:'Auto'},ctx).code,'month');
assert.equal(facts.evaluate({kind:'delete_entries',year:2026},ctx).code,'unsupported');
// The model-facing object contains aggregates only, no raw bank data or write API.
assert.equal(JSON.stringify(comparison).includes('IBAN'),false);
assert.equal(typeof comparison.write,'undefined');
assert.equal(Object.isFrozen(facts.evaluate({kind:'year_summary',year:2026},ctx)),true);
assert(called>0);
console.log('FinanceFacts checks passed: summaries, years, months, missing data, category, read-only');
