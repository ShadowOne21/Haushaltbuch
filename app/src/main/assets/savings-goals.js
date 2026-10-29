/* Offline savings goals with append-only dated manual movement history.
 * Goal movements are notes, never account transfers or finance entries.
 * Existing savedCents-only records remain valid; their prior total becomes
 * an undated opening balance when the first dated movement is recorded.
 */
(function(root){
'use strict';
const MAX_GOALS=500,MAX_TARGET_CENTS=100000000,MAX_SAVED_CENTS=200000000;
const MAX_MOVEMENTS=500,MAX_MONTHLY_PLAN_CENTS=100000000;
const ID_RE=/^[A-Za-z0-9_-]{1,90}$/;
function validDate(v){
 if(v==='')return true;
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
 const [y,m,d]=v.split('-').map(Number);
 if(y<1900||y>9999||m<1||m>12||d<1||d>31)return false;
 const t=new Date(Date.UTC(y,m-1,d));
 return t.getUTCFullYear()===y&&t.getUTCMonth()===m-1&&t.getUTCDate()===d;
}
function validMovement(m){
 return !!m&&typeof m==='object'&&!Array.isArray(m)
  &&typeof m.id==='string'&&ID_RE.test(m.id)
  &&typeof m.date==='string'&&m.date!==''&&validDate(m.date)
  &&Number.isSafeInteger(m.deltaCents)&&m.deltaCents!==0
  &&Math.abs(m.deltaCents)<=MAX_SAVED_CENTS
  &&typeof m.note==='string'&&m.note.length<=120&&m.note===m.note.trim();
}
function validRecord(g){
 if(!g||typeof g!=='object'||Array.isArray(g)
  ||typeof g.id!=='string'||!ID_RE.test(g.id)
  ||typeof g.name!=='string'||g.name!==g.name.trim()
  ||g.name.length<1||g.name.length>80
  ||!Number.isSafeInteger(g.targetCents)||g.targetCents<1||g.targetCents>MAX_TARGET_CENTS
  ||!Number.isSafeInteger(g.savedCents)||g.savedCents<0||g.savedCents>MAX_SAVED_CENTS
  ||!validDate(g.targetDate===undefined?'':g.targetDate)
  ||(g.monthlyPlanCents!==undefined&&(!Number.isSafeInteger(g.monthlyPlanCents)
    ||g.monthlyPlanCents<0||g.monthlyPlanCents>MAX_MONTHLY_PLAN_CENTS)))return false;
 // Older goal objects legitimately have no opening or movements.
 const hasOpening=Object.prototype.hasOwnProperty.call(g,'openingCents');
 const hasMovements=Object.prototype.hasOwnProperty.call(g,'movements');
 if(!hasOpening&&!hasMovements)return true;
 if(!hasOpening||!hasMovements||!Number.isSafeInteger(g.openingCents)
  ||g.openingCents<0||g.openingCents>MAX_SAVED_CENTS
  ||!Array.isArray(g.movements)||g.movements.length>MAX_MOVEMENTS)return false;
 const ids=new Set();
 let balance=g.openingCents;
 for(const move of g.movements){
  if(!validMovement(move)||ids.has(move.id))return false;
  ids.add(move.id);
  balance+=move.deltaCents;
  if(!Number.isSafeInteger(balance)||balance<0||balance>MAX_SAVED_CENTS)return false;
 }
 return balance===g.savedCents;
}
function validateAll(goals){
 if(!Array.isArray(goals)||goals.length>MAX_GOALS)return false;
 const ids=new Set();
 for(const goal of goals){
  if(!validRecord(goal)||ids.has(goal.id))return false;
  ids.add(goal.id);
 }
 return true;
}
function progress(goal){
 if(!validRecord(goal))return Object.freeze({error:'invalid-goal'});
 return Object.freeze({
  savedCents:goal.savedCents,targetCents:goal.targetCents,
  remainingCents:Math.max(0,goal.targetCents-goal.savedCents),
  percent:Math.min(100,Math.max(0,Math.round(100*goal.savedCents/goal.targetCents))),
  reached:goal.savedCents>=goal.targetCents
 });
}
function history(goal){
 if(!validRecord(goal))return Object.freeze({error:'invalid-goal'});
 return Object.freeze({
  openingCents:goal.openingCents===undefined?goal.savedCents:goal.openingCents,
  undatedLegacy:goal.openingCents===undefined&&goal.savedCents>0,
  movements:Object.freeze((goal.movements||[]).slice())
 });
}
function create(goals,id,name,targetCents,targetDate=''){
 if(!validateAll(goals)||goals.length>=MAX_GOALS)throw Error('goal count');
 const record={id,name,targetCents,savedCents:0,targetDate,openingCents:0,movements:[]};
 if(!validRecord(record)||goals.some(g=>g.id===id))throw Error('invalid goal');
 return [...goals,record];
}
function update(goals,id,name,targetCents,targetDate=''){
 if(!validateAll(goals))throw Error('invalid collection');
 let found=false;
 const result=goals.map(g=>{
  if(g.id!==id)return g;
  found=true;
  const record={...g,name,targetCents,targetDate};
  if(!validRecord(record))throw Error('invalid goal');
  return record;
 });
 if(!found)throw Error('goal missing');
 return result;
}
function adjust(goals,id,deltaCents,date,note='',movementId){
 if(!validateAll(goals)
  ||!Number.isSafeInteger(deltaCents)||deltaCents===0||Math.abs(deltaCents)>MAX_SAVED_CENTS
  ||typeof date!=='string'||date===''||!validDate(date)
  ||typeof note!=='string'||note.length>120||note!==note.trim()
  ||typeof movementId!=='string'||!ID_RE.test(movementId))
  throw Error('invalid adjustment');
 let found=false;
 const result=goals.map(g=>{
  if(g.id!==id)return g;
  found=true;
  const prior=g.movements||[];
  if(prior.length>=MAX_MOVEMENTS||prior.some(m=>m.id===movementId))
   throw Error('history limit or duplicate');
  const amount=g.savedCents+deltaCents;
  if(!Number.isSafeInteger(amount)||amount<0||amount>MAX_SAVED_CENTS)
   throw Error('adjustment out of range');
  const next={...g,savedCents:amount,
   openingCents:g.openingCents===undefined?g.savedCents:g.openingCents,
   movements:prior.concat([{id:movementId,date,deltaCents,note}])};
  if(!validRecord(next))throw Error('history integrity');
  return next;
 });
 if(!found)throw Error('goal missing');
 return result;
}
function setMonthlyPlan(goals,id,monthlyPlanCents){
 if(!validateAll(goals)||!Number.isSafeInteger(monthlyPlanCents)
  ||monthlyPlanCents<0||monthlyPlanCents>MAX_MONTHLY_PLAN_CENTS)
  throw Error('invalid monthly plan');
 let found=false;
 const result=goals.map(goal=>{
  if(goal.id!==id)return goal;
  found=true;
  const updated={...goal,monthlyPlanCents};
  if(!validRecord(updated))throw Error('invalid goal plan');
  return updated;
 });
 if(!found)throw Error('goal missing');
 return result;
}
function remove(goals,id){
 if(!validateAll(goals))throw Error('invalid collection');
 if(!goals.some(g=>g.id===id))throw Error('goal missing');
 return goals.filter(g=>g.id!==id);
}
root.SavingsGoals=Object.freeze({
 validDate,validMovement,validRecord,validateAll,progress,history,
 create,update,adjust,setMonthlyPlan,remove
});
})(typeof window!=='undefined'?window:globalThis);
