'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),
 vm=require('node:vm'),path=require('node:path');
const ctx={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,
 '../app/src/main/assets/fixed-reminders.js'),'utf8'),ctx,{timeout:3000});
const r=ctx.window.FixedReminders;
assert.equal(r.dueDate(2026,2,31),'2026-02-28');
assert.equal(r.dueDate(2028,2,31),'2028-02-29');
assert.equal(r.dueDate(2026,4,31),'2026-04-30');
assert.equal(r.dueDate(2026,12,1),'2026-12-01');
assert.equal(r.dueDate(2026,12,32),null);
assert.equal(r.daysBetween('2026-12-31','2027-01-01'),1);
assert.equal(r.daysBetween('2026-02-27','2026-03-01'),2);
assert.equal(r.daysBetween('2028-02-28','2028-03-01'),2);
assert.equal(r.daysBetween('2026-02-30','2026-03-01'),null);
assert.equal(r.validConfig({}),true); // legacy fixed expense
assert.equal(r.validConfig({dueDay:4,reminderDays:7}),true);
assert.equal(r.validConfig({dueDay:31,reminderDays:0}),true);
assert.equal(r.validConfig({dueDay:0,reminderDays:3}),false);
assert.equal(r.validConfig({dueDay:1}),false);
assert.equal(r.validConfig({reminderDays:5}),false);
assert.equal(r.validateAcks([]),true);
assert.equal(r.validateAcks([{fixedId:'a',year:2026,month:1,acknowledgedAt:'2026-01-04'}]),true);
assert.equal(r.validateAcks([{fixedId:'a',year:2026,month:1,acknowledgedAt:'2026-02-30'}]),false);
assert.equal(r.validateAcks([{fixedId:'a',year:2026,month:1,acknowledgedAt:'2026-01-04'},
{fixedId:'a',year:2026,month:1,acknowledgedAt:'2026-01-05'}]),false);
const jan={id:'rent',name:'Miete',year:2026,startMonth:1,endMonth:12,
 dueDay:3,reminderDays:7,amount:700};
const dec={id:'old',name:'Versicherung',year:2026,startMonth:12,endMonth:12,
 dueDay:31,reminderDays:7,amount:80};
const jan27={id:'new',name:'Strom',year:2027,startMonth:1,endMonth:12,
 dueDay:1,reminderDays:3,amount:60};
const legacy={id:'legacy',name:'Alte Fixkosten',year:2026,startMonth:1,endMonth:12,amount:30};
const xs=[jan,dec,jan27,legacy];
let rows=r.occurrences(xs,[],'2026-10-01');
assert.equal(rows.length,2); // A reminder from September is still overdue.
assert.equal(rows[0].status,'overdue');
assert.equal(rows[0].month,9);
const october=rows.find(x=>x.month===10);
assert.equal(october.status,'upcoming');
assert.equal(october.date,'2026-10-03');
assert.equal(october.daysUntil,2);
rows=r.occurrences(xs,[],'2026-10-03');
assert.equal(rows.find(x=>x.month===10).status,'today');
rows=r.occurrences(xs,[],'2026-10-04');
assert.equal(rows.find(x=>x.month===10).status,'overdue');
assert.equal(rows.find(x=>x.month===10).daysUntil,-1);
rows=r.occurrences(xs,[],'2026-12-29');
assert.equal(rows.some(x=>x.fixedId==='new'),true);
assert.equal(rows.some(x=>x.fixedId==='old'),true);
assert.equal(rows.find(x=>x.fixedId==='new').daysUntil,3);
assert.equal(rows.find(x=>x.fixedId==='old').daysUntil,2);
const marked=r.setAcknowledged([],rows[0],'2026-12-29',true);
assert.equal(marked.length,1);
const replay=r.setAcknowledged(marked,rows[0],'2026-12-30',true);
assert.equal(replay.length,1);
assert.equal(replay[0].acknowledgedAt,'2026-12-30');
const reviewed=r.occurrences(xs,replay,'2026-12-30');
assert.equal(reviewed.find(x=>x.fixedId===rows[0].fixedId).status,'reviewed');
const restored=r.setAcknowledged(replay,rows[0],'2026-12-30',false);
assert.equal(restored.length,0);
assert.equal(replay.length,1);
assert.equal(r.removeForFixed(replay,rows[0].fixedId).length,0);
assert.equal(r.occurrences([legacy],[],'2026-10-01').length,0);
assert.equal(r.occurrences(xs,[],'2026-12-01').some(x=>x.fixedId==='old'),false);
assert.equal(r.occurrences(xs,[],'2027-02-01').some(x=>x.fixedId==='rent'),false);
console.log('Fixed reminders tests passed: leap dates, windows, year crossover, de-duplication and no legacy auto-alerts.');
