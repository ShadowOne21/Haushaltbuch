/* Offline savings goals. Manual tracking never changes accounts or transactions. */
(function(root){
'use strict';
const MAX_GOALS=500,MAX_TARGET_CENTS=100000000,MAX_SAVED_CENTS=200000000;
const ID_RE=/^[A-Za-z0-9_-]{1,90}$/;
function validDate(v){
 if(v==='')return true;
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
 const [y,m,d]=v.split('-').map(Number);
 if(y<1900||y>9999||m<1||m>12||d<1||d>31)return false;
 const t=new Date(Date.UTC(y,m-1,d));
 return t.getUTCFullYear()===y&&t.getUTCMonth()===m-1&&t.getUTCDate()===d;
}
function validRecord(g){
 return !!g&&typeof g==='object'&&!Array.isArray(g)
  &&typeof g.id==='string'&&ID_RE.test(g.id)
  &&typeof g.name==='string'&&g.name===g.name.trim()
  &&g.name.length>=1&&g.name.length<=80
  &&Number.isSafeInteger(g.targetCents)&&g.targetCents>=1&&g.targetCents<=MAX_TARGET_CENTS
  &&Number.isSafeInteger(g.savedCents)&&g.savedCents>=0&&g.savedCents<=MAX_SAVED_CENTS
  &&validDate(g.targetDate===undefined?'':g.targetDate);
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
function create(goals,id,name,targetCents,targetDate=''){
 if(!validateAll(goals)||goals.length>=MAX_GOALS)throw Error('goal count');
 const record={id,name,targetCents,savedCents:0,targetDate};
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
function adjust(goals,id,deltaCents){
 if(!validateAll(goals)||!Number.isSafeInteger(deltaCents)||deltaCents===0)
  throw Error('invalid adjustment');
 let found=false;
 const result=goals.map(g=>{
  if(g.id!==id)return g;
  found=true;
  const amount=g.savedCents+deltaCents;
  if(!Number.isSafeInteger(amount)||amount<0||amount>MAX_SAVED_CENTS)
   throw Error('adjustment out of range');
  return {...g,savedCents:amount};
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
 validDate,validRecord,validateAll,progress,create,update,adjust,remove
});
})(typeof window!=='undefined'?window:globalThis);
