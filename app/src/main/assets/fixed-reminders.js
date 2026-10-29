/* In-app due reminders for existing yearly fixed expenses. No background
 * notifications, no payment execution and no changes to finance totals.
 * Occurrences are keyed by fixed ID + year + month (1..12).
 */
(function(root){
'use strict';
const ID=/^[a-zA-Z0-9_-]{1,90}$/;
function validDate(s){
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
 const [y,m,d]=s.split('-').map(Number);
 if(y<1900||y>9999||m<1||m>12||d<1||d>31)return false;
 const parsed=new Date(Date.UTC(y,m-1,d));
 return parsed.getUTCFullYear()===y&&parsed.getUTCMonth()===m-1&&parsed.getUTCDate()===d;
}
function validConfig(f){
 if(!f||typeof f!=='object'||Array.isArray(f))return false;
 if(f.dueDay===undefined&&f.reminderDays===undefined)return true;
 return Number.isInteger(f.dueDay)&&f.dueDay>=1&&f.dueDay<=31
  &&Number.isInteger(f.reminderDays)&&f.reminderDays>=0&&f.reminderDays<=30;
}
function validAck(a){
 return !!a&&typeof a==='object'&&!Array.isArray(a)
  &&typeof a.fixedId==='string'&&ID.test(a.fixedId)
  &&Number.isInteger(a.year)&&a.year>=1900&&a.year<=9999
  &&Number.isInteger(a.month)&&a.month>=1&&a.month<=12
  &&validDate(a.acknowledgedAt);
}
function validateAcks(items){
 if(!Array.isArray(items)||items.length>12000)return false;
 const keys=new Set();
 for(const item of items){
  if(!validAck(item))return false;
  const key=item.fixedId+':'+item.year+':'+item.month;
  if(keys.has(key))return false;
  keys.add(key);
 }
 return true;
}
function dueDate(year,month,dueDay){
 if(!Number.isInteger(year)||year<1900||year>9999
  ||!Number.isInteger(month)||month<1||month>12
  ||!Number.isInteger(dueDay)||dueDay<1||dueDay>31)return null;
 const last=new Date(Date.UTC(year,month,0)).getUTCDate();
 return String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0')
  +'-'+String(Math.min(last,dueDay)).padStart(2,'0');
}
function daysBetween(a,b){
 if(!validDate(a)||!validDate(b))return null;
 const utc=date=>{const [y,m,d]=date.split('-').map(Number);return Date.UTC(y,m-1,d)};
 return Math.round((utc(b)-utc(a))/86400000);
}
function occurrences(fixedExpenses,acks,today){
 if(!validDate(today)||!Array.isArray(fixedExpenses)||!validateAcks(acks))return [];
 const [y,m]=today.split('-').map(Number);
 const result=[];
 const byAck=new Set(acks.map(a=>a.fixedId+':'+a.year+':'+a.month));
 for(let offset=-1;offset<=1;offset++){
  const date=new Date(Date.UTC(y,m-1+offset,1));
  const yy=date.getUTCFullYear(), mm=date.getUTCMonth()+1;
  if(yy<1900||yy>9999)continue;
  for(const f of fixedExpenses){
   if(!validConfig(f)||f.dueDay===undefined||!ID.test(f.id||''))continue;
   if(Number(f.year)!==yy)continue;
   const start=Number(f.startMonth)||1,end=Number(f.endMonth)||12;
   if(mm<start||mm>end)continue;
   const dateString=dueDate(yy,mm,f.dueDay);
   const delta=daysBetween(today,dateString);
   // Last 30 days remain visible if not marked as reviewed.
   if(delta<-30||delta>f.reminderDays)continue;
   const key=f.id+':'+yy+':'+mm,acknowledged=byAck.has(key);
   result.push({key,fixedId:f.id,year:yy,month:mm,name:f.name,
    amount:f.amount,date:dateString,daysUntil:delta,acknowledged,
    status:acknowledged?'reviewed':delta<0?'overdue':delta===0?'today':'upcoming'});
  }
 }
 return result.sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name,'de'));
}
function setAcknowledged(acks,entry,today,acknowledged){
 if(!validateAcks(acks)||!entry||!ID.test(entry.fixedId||'')||!validDate(today)
  ||!Number.isInteger(entry.year)||entry.year<1900||entry.year>9999
  ||!Number.isInteger(entry.month)||entry.month<1||entry.month>12)
  throw Error('invalid reminder');
 const match=a=>a.fixedId===entry.fixedId&&a.year===entry.year&&a.month===entry.month;
 const filtered=acks.filter(a=>!match(a));
 if(!acknowledged)return filtered;
 const next=filtered.concat([{fixedId:entry.fixedId,year:entry.year,month:entry.month,acknowledgedAt:today}]);
 if(!validateAcks(next))throw Error('reminder limit reached');
 return next;
}
function removeForFixed(acks,fixedId){
 if(!validateAcks(acks)||!ID.test(fixedId||''))throw Error('invalid reminder');
 return acks.filter(a=>a.fixedId!==fixedId);
}
root.FixedReminders=Object.freeze({validConfig,validAck,validateAcks,dueDate,
 daysBetween,occurrences,setAcknowledged,removeForFixed});
})(typeof window!=='undefined'?window:globalThis);
