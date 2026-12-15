(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.RecurringPayments=api;})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const clone=value=>JSON.parse(JSON.stringify(value));
  const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
  function sourceLabel(plan){
    return String(plan?.paymentAccount||'').trim()||'未指定扣款账户';
  }
  function recordPayment(state,entryId,payment,options={}){
    const fail=error=>({state,error,changed:false,alreadyRecorded:false});
    if(!state||!Array.isArray(state.recurringEntries)||!Array.isArray(state.recurringPlans))return fail('计划记录尚未就绪。');
    const entry=state.recurringEntries.find(e=>e.id===entryId),plan=entry&&state.recurringPlans.find(p=>p.id===entry.planId);
    if(!entry||!plan||plan.status==='needsReview')return fail('这笔计划尚待核对，不自动认定买入。');
    if(['owner','platform','code'].some(key=>entry[key]!==undefined&&entry[key]!==plan[key]))return fail('原记录与当前计划的产品或账户不同，请先核对。');
    if(['owner','platform','code'].some(key=>payment?.[key]!==undefined&&payment[key]!==plan[key]))return fail('扣款与计划的产品或账户不一致。');
    if(!validDate(payment?.date)||!(typeof payment.amount==='number'&&Number.isFinite(payment.amount)&&payment.amount>0))return fail('请填写有效的已买入日期与金额。');
    const asOf=options.asOf||new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'});if(payment.date>asOf)return fail('未来日期不能登记为已买入。');
    if(entry.status==='confirmed')return {state,error:null,changed:false,alreadyRecorded:true,entry};
    if(entry.status==='paid'){
      if(entry.payment?.date!==payment.date||entry.payment?.amount!==payment.amount)return fail('这笔已买入记录的日期或金额不同，请先核对，避免重复。');
      return {state,error:null,changed:false,alreadyRecorded:true,entry};
    }
    if(!['pending','skipped','planned'].includes(entry.status))return fail('这笔记录的状态暂不支持确认。');
    const next=clone(state),target=next.recurringEntries.find(e=>e.id===entryId);
    target.paymentHistory=[...(target.paymentHistory||[]),{previousStatus:target.status,recordedAt:new Date().toISOString(),source:payment.source||'用户确认'}];
    target.status='paid';target.executionConfirmed=true;target.valuationStatus='pending';
    target.payment={id:target.id,date:payment.date,amount:payment.amount,paymentAccount:payment.paymentAccount||sourceLabel(plan),source:payment.source||'用户确认',sharesKnown:false,bookedToHolding:false,snapshotRelation:'unknown'};
    target.updatedAt=new Date().toISOString();
    return {state:next,error:null,changed:true,alreadyRecorded:false,entry:target};
  }
  return {recordPayment,sourceLabel};
});
