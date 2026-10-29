'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),
 vm=require('node:vm'),path=require('node:path');
const sandbox={window:{}};
for(const f of ['savings-goals.js','savings-forecast.js']){
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,
 '../app/src/main/assets',f),'utf8'),sandbox,{filename:f,timeout:3000});
}
const goals=sandbox.window.SavingsGoals,forecast=sandbox.window.SavingsForecast;
const created=goals.create([],'g1','Notreserve',100000,'2027-01-31');
const plan=goals.setMonthlyPlan(created,'g1',20000);
assert.equal(created[0].monthlyPlanCents,undefined);
assert.equal(goals.validateAll(plan),true);
let x=forecast.project(plan[0],'2026-10-29');
assert.equal(x.status,'projected');
assert.equal(x.remainingCents,100000);
assert.equal(x.months,5);
assert.equal(x.estimatedDate,'2027-03-01');
assert.equal(x.onTime,false);
assert.equal(Object.isFrozen(x),true);
assert.equal(forecast.project(plan[0],'2026-12-31').estimatedDate,'2027-05-01');
const adjusted=goals.adjust(plan,'g1',75000,'2026-10-29','Sparbetrag','m1');
x=forecast.project(adjusted[0],'2026-10-29');
assert.equal(x.months,2);
assert.equal(x.estimatedDate,'2026-12-01');
assert.equal(x.onTime,true);
assert.equal(adjusted[0].movements.length,1);
assert.equal(adjusted[0].savedCents,75000);
assert.equal(adjusted[0].monthlyPlanCents,20000);
const reached=goals.adjust(adjusted,'g1',25000,'2026-10-30','','m2');
assert.equal(forecast.project(reached[0],'2026-10-30').status,'reached');
const disabled=goals.setMonthlyPlan(adjusted,'g1',0);
assert.equal(forecast.project(disabled[0],'2026-10-30').status,'no-plan');
assert.equal(disabled[0].savedCents,75000);
assert.equal(disabled[0].movements.length,1);
assert.equal(goals.validateAll(disabled),true);
assert.throws(()=>goals.setMonthlyPlan(disabled,'g1',-1));
assert.throws(()=>goals.setMonthlyPlan(disabled,'g1',1.2));
assert.throws(()=>goals.setMonthlyPlan(disabled,'g1',100000001));
assert.throws(()=>goals.setMonthlyPlan(disabled,'missing',10000));
assert.equal(forecast.project(plan[0],'2026-02-30').status,'invalid');
assert.equal(forecast.project(plan[0],'').status,'invalid');
assert.equal(forecast.project({},'2026-10-29').status,'invalid');
const slow=goals.setMonthlyPlan(created,'g1',1);
assert.equal(forecast.project(slow[0],'2026-10-29').status,'too-far');
const short=goals.setMonthlyPlan(goals.create([],'g2','Ausflug',5000,''),'g2',5000);
assert.equal(forecast.project(short[0],'2026-12-31').estimatedDate,'2027-01-01');
assert.equal(forecast.project(short[0],'2026-12-31').onTime,null);
// Old persisted goals and goals with movement ledgers are backwards-compatible.
const legacy={id:'old',name:'Alt',targetCents:100000,savedCents:50000,targetDate:''};
assert.equal(forecast.project(legacy,'2026-10-29').status,'no-plan');
const legacyPlanned=goals.setMonthlyPlan([legacy],'old',10000);
assert.equal(forecast.project(legacyPlanned[0],'2026-10-29').estimatedDate,'2027-03-01');
assert.equal(legacyPlanned[0].savedCents,50000);
assert.equal(goals.history(legacyPlanned[0]).undatedLegacy,true);
const invalid={...legacy,monthlyPlanCents:-100};
assert.equal(goals.validRecord(invalid),false);
assert.equal(goals.validateAll([invalid]),false);
console.log('Savings forecast tests passed: next-month timing, calendar, goal dates, validation, ledger preservation, no plan and long horizons.');
