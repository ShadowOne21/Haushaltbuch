/* Offline category limits: independent for each year, month and category.
 * Only integer-cent limits are persisted. Spending comes from categoriesFor(),
 * which includes planned fixed costs and refunds, but excludes transfers.
 */
(function(root){
'use strict';
const MAX_CENTS=100000000;
function validRecord(r){
 return !!r&&typeof r==='object'&&Number.isInteger(r.year)&&r.year>=1900&&r.year<=9999
  &&Number.isInteger(r.month)&&r.month>=0&&r.month<=11
  &&typeof r.category==='string'&&r.category.length>=1&&r.category.length<=100
  &&r.category===r.category.trim()
  &&Number.isSafeInteger(r.limitCents)&&r.limitCents>=1&&r.limitCents<=MAX_CENTS;
}
function matches(r,y,m,c){return r&&r.year===y&&r.month===m&&r.category===c}
function find(rows,y,m,c){
 if(!Array.isArray(rows))return null;
 for(let i=rows.length-1;i>=0;i--){
  if(matches(rows[i],y,m,c))return validRecord(rows[i])?rows[i]:null;
 }
 return null;
}
function period(rows,y,m){
 if(!Array.isArray(rows)||!Number.isInteger(y)||!Number.isInteger(m))return [];
 const found=new Map();
 for(const r of rows)if(validRecord(r)&&r.year===y&&r.month===m)found.set(r.category,r);
 return Object.freeze([...found.values()].sort((a,b)=>a.category.localeCompare(b.category,'de')));
}
function calculate(row,netEuros){
 if(!validRecord(row)||typeof netEuros!=='number'||!Number.isFinite(netEuros)
  ||Math.abs(netEuros)>Number.MAX_SAFE_INTEGER/100)
  return Object.freeze({error:'invalid-data'});
 const spentCents=Math.round(netEuros*100);
 const remainingCents=row.limitCents-spentCents;
 return Object.freeze({category:row.category,limitCents:row.limitCents,
  spentCents,remainingCents,exceeded:remainingCents<0,
  nearing:remainingCents>=0&&Math.max(0,spentCents)*5>=row.limitCents*4,
  percentage:Math.min(100,Math.max(0,Math.round(Math.max(0,spentCents)*100/row.limitCents)))});
}
function upsert(rows,year,month,category,limitCents){
 const record={year,month,category,limitCents};
 if(!validRecord(record))throw Error('invalid category budget');
 if(!Array.isArray(rows))throw Error('invalid budget collection');
 return rows.filter(r=>!matches(r,year,month,category)).concat(record);
}
function remove(rows,year,month,category){
 if(!Array.isArray(rows))throw Error('invalid budget collection');
 return rows.filter(r=>!matches(r,year,month,category));
}
root.CategoryBudget=Object.freeze({validRecord,find,period,calculate,upsert,remove});
})(typeof window!=='undefined'?window:globalThis);
