/* Guard against classifying conceptual finance questions as numeric comparisons. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/assistant.js'),'utf8');
const sandbox={window:{}};
vm.runInNewContext(source,sandbox,{filename:'assistant.js',timeout:3000});
const assistant=sandbox.window.FinanceAssistant;
const blank={inc:0,exp:0,net:0,fi:0,fe:0,extraExp:0};
const ctx={
 year:2026, selectedMonth:8,
 data:{entries:[],accounts:[],fixedIncome:[],fixedExpenses:[]},
 metric:()=>blank, annual:()=>blank,
 categoriesFor:()=>[],fixedForMonth:()=>[],
 fixedSum:()=>0,accountBalance:()=>0
};
const conceptual=assistant.answer('Was ist der Unterschied zwischen Budget und Reserve?',ctx);
assert.equal(conceptual.type,'fallback','Do not invent a monthly comparison for a conceptual question');
const explicit=assistant.answer('Warum war September teurer als August?',ctx);
assert.equal(explicit.type,'compare','Real month comparisons must keep working');
const expense=assistant.answer('Vergleiche meine Ausgaben im September und August 2026',ctx);
assert.equal(expense.type,'compare','Explicit expense comparisons must keep working');
const annual=assistant.answer('Wie hoch waren meine Fixkosten 2026?',ctx);
assert.equal(annual.type,'fixed','Known finance requests still use the existing engine');
console.log('Offline intent checks passed');
