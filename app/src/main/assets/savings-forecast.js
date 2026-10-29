/* Deterministic, read-only offline savings forecast.
 * A monthly amount is an assumption, not a scheduled transaction.
 * Deposits are assumed on the first of each NEXT calendar month.
 * No interest, withdrawals, inflation or automatic transfers are modeled.
 */
(function(root){
'use strict';
const MAX_FORECAST_MONTHS=1200; // Do not present cent-long plans as credible dates.
function project(goal,asOf){
 if(!root.SavingsGoals||!root.SavingsGoals.validRecord(goal)
  ||typeof asOf!=='string'||asOf===''||!root.SavingsGoals.validDate(asOf))
  return Object.freeze({status:'invalid'});
 const remainingCents=Math.max(0,goal.targetCents-goal.savedCents);
 const monthlyCents=goal.monthlyPlanCents===undefined?0:goal.monthlyPlanCents;
 if(remainingCents===0)
  return Object.freeze({status:'reached',remainingCents,monthlyCents,months:0,
   estimatedDate:null,onTime:true});
 if(monthlyCents===0)
  return Object.freeze({status:'no-plan',remainingCents,monthlyCents,months:null,
   estimatedDate:null,onTime:null});
 const months=Math.ceil(remainingCents/monthlyCents);
 if(!Number.isSafeInteger(months)||months>MAX_FORECAST_MONTHS)
  return Object.freeze({status:'too-far',remainingCents,monthlyCents,months,
   estimatedDate:null,onTime:null});
 const [year,month]=asOf.split('-').map(Number);
 // First monthly contribution is on the first of the NEXT calendar month.
 const d=new Date(Date.UTC(year,month-1+months,1));
 const yr=d.getUTCFullYear();
 if(yr>9999||yr<1900)
  return Object.freeze({status:'too-far',remainingCents,monthlyCents,months,
   estimatedDate:null,onTime:null});
 const estimatedDate=String(yr).padStart(4,'0')+'-'
  +String(d.getUTCMonth()+1).padStart(2,'0')+'-01';
 const onTime=goal.targetDate?estimatedDate<=goal.targetDate:null;
 return Object.freeze({status:'projected',remainingCents,monthlyCents,months,
  estimatedDate,onTime});
}
root.SavingsForecast=Object.freeze({project});
})(typeof window!=='undefined'?window:globalThis);
