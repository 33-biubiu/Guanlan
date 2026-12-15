(function(root,factory){
  'use strict';
  const api=factory(typeof module==='object'&&module.exports?require('./recurring-engine.js'):root&&root.RecurringEngine);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.RecurringReserve=api;
})(typeof window!=='undefined'?window:globalThis,function(R){
  'use strict';
  const DAY=86400000,OFFSET=8*3600000;
  function validDate(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;}
  function dateCN(value){
    if(value===undefined)value=Date.now();
    if(validDate(value))return value;
    let time;
    if(typeof value==='number')time=value;
    else if(value instanceof Date||Object.prototype.toString.call(value)==='[object Date]')time=value.valueOf();
    else if(typeof value==='string'){
      const match=/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::([0-5]\d)(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(value);
      if(!match||!validDate(match[1])||!/^([01]\d|2[0-3]):[0-5]\d$/.test(match[2]))return null;
      time=Date.parse(match[1]+'T'+match[2]+':'+(match[3]||'00')+(match[4]?'.'+match[4]:'')+(match[5]||'+08:00'));
    }
    if(!Number.isFinite(time))return null;
    const shifted=new Date(time+OFFSET);return Number.isFinite(shifted.valueOf())?shifted.toISOString().slice(0,10):null;
  }
  function datePlus(date,days){return new Date(Date.parse(date+'T00:00:00Z')+days*DAY).toISOString().slice(0,10);}
  function isoWeekday(date){const n=new Date(date+'T00:00:00Z').getUTCDay();return n===0?7:n;}
  function money(value){return Math.round((value+Number.EPSILON)*100)/100;}
  function codeKey(value){const m=String(value||'').trim().match(/^(?:(?:sh|sz|bj)[.:]?)?(\d{6})(?:[.:](?:sh|sz|bj))?$/i);return m?m[1]:String(value||'');}
  function isActive(plan){return !!plan&&(!plan.status||plan.status==='active')&&plan.paused!==true&&plan.enabled!==false&&plan.needsReview!==true;}
  function sourceLabel(plan){
    return String(plan?.paymentAccount||'').trim()||'未指定扣款账户';
  }
  function accountOrder(a,b){
    return String(a.owner).localeCompare(String(b.owner))||String(a.platform).localeCompare(String(b.platform));
  }
  function summary(plans,options){
    options=options||{};const asOf=dateCN(options.asOf);
    const out={asOf,weekStart:null,nextWeekStart:null,weekEnd:null,accounts:[],totalNormalWeekAmount:null,totalUpcomingWeekAmount:null,available:false,calendarVerified:false,timeZone:'Asia/Shanghai',warnings:[],errors:[]};
    if(!asOf){out.errors.push('预留参考日期无效，请使用北京时间日期或带时区的时间。');return out;}
    out.weekStart=datePlus(asOf,1-isoWeekday(asOf));out.nextWeekStart=datePlus(out.weekStart,7);out.weekEnd=datePlus(out.nextWeekStart,6);
    if(!R||typeof R.validatePlan!=='function'||typeof R.occurrences!=='function'){out.errors.push('定投日历模块尚未加载，未输出预留金额。');return out;}
    if(!Array.isArray(plans)){out.errors.push('定投计划列表格式无效。');return out;}
    const groups=new Map(),seen=new Map(),conflicts=new Set(),valid=[];
    for(const plan of plans){
      if(!isActive(plan))continue;
      const calendarPlan={...plan,code:codeKey(plan.code)};
      const checked=R.validatePlan(calendarPlan),p=checked.normalized;
      if(!checked.valid){out.errors.push({planId:plan.id||'',message:checked.errors.join('；')});continue;}
      const fingerprint=JSON.stringify({owner:p.owner,platform:p.platform,code:codeKey(plan.code),amount:p.amount,type:p.type,time:p.time,weekday:p.weekday,day:p.day,weekdaysOnly:p.weekdaysOnly,nextDate:p.nextDate,startDate:p.startDate,endDate:p.endDate,monthEndPolicy:p.monthEndPolicy,excludedDates:p.excludedDates,paymentAccount:plan.paymentAccount||'',cashId:plan.cashId||plan.paymentAccountId||''});
      if(seen.has(p.id)){
        if(seen.get(p.id)!==fingerprint){conflicts.add(p.id);out.errors.push({planId:p.id,message:'相同计划编号存在不同内容，未重复计入预留，请先核对。'});}
        else out.warnings.push('重复的同一计划编号已只统计一次：'+p.id);
        continue;
      }
      seen.set(p.id,fingerprint);valid.push({plan,calendarPlan,p});
    }
    for(const {plan,calendarPlan,p} of valid){
      if(conflicts.has(p.id))continue;
      const key=JSON.stringify([p.owner,p.platform]);
      if(!groups.has(key))groups.set(key,{owner:p.owner,platform:p.platform,normalWeekAmount:0,upcomingWeekAmount:0,dailyAmount:0,weeklyAmount:0,monthlyUpcomingAmount:0,paymentSourceLabel:'',paymentSources:[],planCount:0,details:[]});
      const account=groups.get(key),scheduled=R.occurrences(calendarPlan,{from:out.nextWeekStart,to:out.weekEnd,holidays:options.holidays,excludedDates:options.excludedDates,maxDays:8,maxOccurrences:8});
      if(scheduled.errors.length){out.errors.push({planId:p.id,message:scheduled.errors.join('；')});continue;}
      if(scheduled.truncated){out.errors.push({planId:p.id,message:'下周排期被截断，未当作完整预留。'});continue;}
      const baseline=p.type==='daily'?p.amount*(p.weekdaysOnly?5:7):p.type==='weekly'&&(!p.weekdaysOnly||p.weekday<=5)?p.amount:0;
      const upcoming=scheduled.entries.reduce((sum,entry)=>sum+entry.amount,0);
      if(!Number.isFinite(baseline)||!Number.isFinite(upcoming)||!Number.isFinite(account.upcomingWeekAmount+upcoming)||!Number.isFinite(account.normalWeekAmount+baseline)){
        out.errors.push({planId:p.id,message:'预留金额超出可计算范围，未输出该计划金额。'});continue;
      }
      account.planCount++;account.normalWeekAmount+=baseline;account.upcomingWeekAmount+=upcoming;
      if(p.type==='daily')account.dailyAmount+=p.amount;
      if(p.type==='weekly')account.weeklyAmount+=p.amount;
      if(p.type==='monthly')account.monthlyUpcomingAmount+=upcoming;
      const source=sourceLabel(plan);if(!account.paymentSources.includes(source))account.paymentSources.push(source);
      account.details.push({planId:p.id,code:plan.code||'',name:plan.name||'',frequency:p.type,amount:p.amount,normalWeekAmount:money(baseline),upcomingWeekAmount:money(upcoming),occurrenceCount:scheduled.entries.length,dates:scheduled.entries.map(entry=>entry.date),paymentSourceLabel:source,calendarVerified:false});
      if(p.type==='monthly'&&!out.warnings.includes('月度计划按下周真实计划日期计入，不按月额除以四。'))out.warnings.push('月度计划按下周真实计划日期计入，不按月额除以四。');
    }
    out.accounts=[...groups.values()].filter(a=>a.planCount>0).sort(accountOrder);
    for(const a of out.accounts){for(const key of ['normalWeekAmount','upcomingWeekAmount','dailyAmount','weeklyAmount','monthlyUpcomingAmount'])a[key]=money(a[key]);a.paymentSourceLabel=a.paymentSources.join('；');}
    const normal=out.accounts.reduce((sum,a)=>sum+a.normalWeekAmount,0),upcoming=out.accounts.reduce((sum,a)=>sum+a.upcomingWeekAmount,0);
    if(!Number.isFinite(normal)||!Number.isFinite(upcoming)){out.errors.push('账户总预留超出可计算范围。');out.accounts=[];return out;}
    out.totalNormalWeekAmount=money(normal);out.totalUpcomingWeekAmount=money(upcoming);out.available=true;
    out.normalWeekIncludesMonthly=false;
    out.warnings.push('预留仅按计划日期及工作日规则估算，未核验完整基金开放日历；不代表已扣款。');
    return out;
  }
  return {summary,timeZone:'Asia/Shanghai'};
});
