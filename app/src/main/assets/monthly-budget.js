/* Offline monthly spending limits. All persisted budgets are integer cents.
 * Financial expenditure comes from the app's existing, read-only metric().
 * Planned fixed amounts are included; account transfers are excluded there.
 */
(function(root) {
'use strict';
const MAX_CENTS=100000000; // 1,000,000.00 EUR per month
function validRecord(r){
 return !!r && typeof r==='object'
  && Number.isInteger(r.year) && r.year>=1900 && r.year<=9999
  && Number.isInteger(r.month) && r.month>=0 && r.month<=11
  && Number.isSafeInteger(r.limitCents)
  && r.limitCents>=1 && r.limitCents<=MAX_CENTS;
}
function parseAmount(text){
 if(typeof text!=='string')return null;
 const trimmed=text.trim();
 if(!/^\d{1,7}(?:[.,]\d{1,2})?$/.test(trimmed))return null;
 const parts=trimmed.replace(',','.').split('.');
 const value=Number(parts[0])*100+Number((parts[1]||'').padEnd(2,'0')||0);
 return Number.isSafeInteger(value)&&value>=1&&value<=MAX_CENTS?value:null;
}
function find(budgets,year,month){
 if(!Array.isArray(budgets))return null;
 for(let i=budgets.length-1;i>=0;i--){
  const row=budgets[i];
  if(row?.year===year && row.month===month)
   return validRecord(row)?row:null;
 }
 return null;
}
function evaluate(budgets,year,month,netExpenseEuros){
 if(!Number.isInteger(year)||year<1900||year>9999
    ||!Number.isInteger(month)||month<0||month>11
    ||!Number.isFinite(netExpenseEuros)
    ||Math.abs(netExpenseEuros)>Number.MAX_SAFE_INTEGER/100)
  return Object.freeze({error:'invalid-data'});
 const row=find(budgets,year,month);
 if(!row)return Object.freeze({enabled:false});
 const spentCents=Math.round(netExpenseEuros*100);
 const remainingCents=row.limitCents-spentCents;
 return Object.freeze({enabled:true,limitCents:row.limitCents,spentCents,
  remainingCents,exceeded:remainingCents<0,
  percentage:Math.min(100,Math.max(0,Math.round(
   100*Math.max(0,spentCents)/row.limitCents)))});
}
function upsert(budgets,year,month,limitCents){
 const row={year,month,limitCents};
 if(!validRecord(row))throw Error('invalid budget');
 return (Array.isArray(budgets)?budgets:[])
  .filter(b=>!(b?.year===year && b.month===month)).concat([row]);
}
function remove(budgets,year,month){
 return (Array.isArray(budgets)?budgets:[])
  .filter(b=>!(b?.year===year && b.month===month));
}
root.MonthlyBudget=Object.freeze({validRecord,parseAmount,find,evaluate,upsert,remove});
})(typeof window!=='undefined'?window:globalThis);
