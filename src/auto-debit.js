(function(root){
  'use strict';
  const common=typeof module==='object' && module.exports;
  const E=common?require('./engine.js'):root.Engine;
  const R=common?require('./recurring-engine.js'):root.RecurringEngine;
  const P=common?require('./product-flows.js'):root.ProductFlows;
  const F=common?require('./flows.js'):root.Flows;
  const Pay=common?require('./recurring-payments.js'):root.RecurringPayments;
  const now=()=>new Date().toISOString();
  const code=x=>String(x||'').replace(/^(?:(?:sh|sz|bj)[.:]?)?(\d{6})(?:[.:](?:sh|sz|bj))?$/i,'$1');
  const active=p=>(p.status||'active')==='active'&&!p.paused&&p.enabled!==false&&!p.needsReview;
  const all=s=>[...(s.holdings||[]),...(s.familyAssets||[])];
  const place=a=>a.platform||a.institution||'';
  const describe=a=>[...new Set([E?.platforms?.find(x=>x.id===place(a))?.label||place(a),a.name,a.accountName].filter(Boolean))].join(' · ')+(a.excluded?'（未计入家庭资产）':'');
  function timed(p){return (p.schedule?.time||p.schedule?.nextTime||p.nextTime||p.time)?p:{...p,nextTime:'15:00'};}
  const options=(s,owner)=>all(s).filter(a=>F.isCash(a)&&a.owner===owner&&!!owner&&a.id)
    .map(a=>({id:a.id,label:describe(a),balance:F.balance(a)}));
  function sourceId(s,p){
    const available=all(s).filter(a=>a.id&&F.isCash(a)&&!a.excluded&&a.owner===p.owner&&p.owner);
    const id=p.cashId||p.paymentAccountId;
    if(p.cashId&&p.paymentAccountId&&p.cashId!==p.paymentAccountId)return '';
    if(!id&&String(p.paymentAccount||'').trim())return '';
    const matches=id?available.filter(a=>a.id===id):
      available.filter(a=>a.reserveForRecurring===true&&place(a)===p.platform);
    return matches.length===1?matches[0].id:'';
  }
  function valid(s){
    const arr=s.autoDebits;
    return arr==null||Array.isArray(arr)&&arr.every(x=>x&&typeof x.planId==='string'&&
      typeof x.cashId==='string'&&typeof x.enabled==='boolean'&&typeof x.signature==='string'&&typeof x.scope==='string'&&
      typeof x.through==='string'&&Number.isFinite(Date.parse(x.through))&&(!x.enabled||!!x.cashId))&&
      new Set(arr.map(x=>x.planId)).size===arr.length;
  }
  function rows(s,iso=now()){
    return (s.recurringPlans||[]).filter(active).map(plan=>{
      const chk=R.validatePlan(timed(plan)),n=chk.normalized;
      const scope=JSON.stringify([plan.owner,plan.platform,plan.paymentAccount||'',plan.cashId||'',plan.paymentAccountId||'',plan.code]);
      const signature=JSON.stringify([scope,n,plan.autoRevision||'']);
      const saved=(s.autoDebits||[]).find(x=>x.planId===plan.id);
      const prev=saved?.scope===scope?saved:null;
      const candidates=options(s,plan.owner);
      const h=(s.holdings||[]).find(a=>a.id===plan.holdingId);
      let reason='';
      if(!chk.valid||!plan.owner)reason=chk.errors[0]||'待指定所属人';
      else if((s.recurringPlans||[]).filter(x=>x.id===plan.id).length!==1)reason='计划编号重复，请核对';
      else if(!h||h.owner!==plan.owner||h.platform!==plan.platform||code(h.code)!==code(plan.code))reason='请先关联同一人的对应持仓';
      else if(!['bond','qdii','mutual'].includes(h.category)||h.currency&&h.currency!=='CNY')reason='仅支持人民币金额记账的基金';
      const blocked=!!reason;
      const hint=sourceId(s,plan);
      const guess=prev?.manual?prev.cashId:
        prev?.cashId?(prev.cashId===hint?hint:''):(!saved||prev?hint:'');
      const identity=a=>a&&JSON.stringify([a.owner,place(a),!!a.excluded,a.name,a.accountName]);
      const row=all(s).find(a=>a.id===guess);
      const account=prev?.identity&&prev.identity!==identity(row)?null:candidates.find(a=>a.id===guess);
      const cashId=account?.id||'';
      const source=account?.label||Pay?.sourceLabel(plan)||'未指定扣款账户';
      if(!reason&&!cashId)reason=!candidates.length?'请先添加该成员的流动资金账户':prev?.cashId?'原账户已变动，请重新指定':'请选择扣款账户';
      const enabled=!reason&&(prev?.manual?prev.enabled:(!saved||!!prev));
      const next=R.nextOccurrence(timed(plan),{after:iso});
      return {plan,source,candidates,cashId,account,identity:account?identity(row):'',enabled,reason,blocked,next:next?next.date+' '+next.time:'',
         scope,signature,saved,manual:!!prev?.manual||!!(saved&&!prev)||!!(prev?.cashId&&!cashId)};
    });
  }
  const start=(r,iso)=>({planId:r.plan.id,scope:r.scope,signature:r.signature,cashId:r.cashId,enabled:r.enabled,
    manual:r.manual,identity:r.identity,through:iso,from:iso,blocked:r.blocked});
  function configure(s,changes,iso=now()){
    const bindings=new Map((s.autoDebits||[]).map(x=>[x.planId,x])),plans=rows(s,iso);
    for(const change of changes){
      const r=plans.find(x=>x.plan.id===change.planId);
      if(!r||r.blocked||typeof change.enabled!=='boolean')throw Error('计划已变化，请重新核对关联持仓。');
      if((change.cashId||change.enabled)&&!r.candidates.some(a=>a.id===change.cashId))throw Error('请选择该成员本人的流动资金账户。');
      if(r.saved&&change.enabled===r.enabled&&change.cashId===r.cashId)continue;
      const account=all(s).find(a=>a.id===change.cashId);
      const identity=account?JSON.stringify([account.owner,place(account),!!account.excluded,account.name,account.accountName]):'';
      bindings.set(change.planId,{...start(r,iso),cashId:change.cashId||'',identity,enabled:change.enabled,manual:true});
    }
    return {...s,autoDebits:[...bindings.values()]};
  }
  function run(s,iso=now()){
    if(!valid(s)||!Number.isFinite(Date.parse(iso)))throw Error('扣款配置或时间异常，请先核对。');
    const bindings=new Map((s.autoDebits||[]).map(x=>[x.planId,x])),queue=[];
    let state=s,changed=false,count=0,issues=0;
    const current=rows(s,iso);
    for(const b of bindings.values())if(!current.some(r=>r.plan.id===b.planId)&&!b.paused){
      bindings.set(b.planId,{...b,paused:true});changed=true;
    }
    for(const r of current){
      const b=r.saved;
      if(!b||b.paused||b.signature!==r.signature||b.cashId!==r.cashId||b.enabled!==r.enabled||b.blocked!==r.blocked){
        bindings.set(r.plan.id,start(r,iso));changed=true;continue;
      }
      if(!b.enabled||Date.parse(b.through)>=Date.parse(iso))continue;
      const due=R.occurrences(timed(r.plan),{after:b.through,to:iso}).entries;
      for(const e of due)queue.push({e,r});
    }
    queue.sort((a,b)=>a.e.scheduledAt.localeCompare(b.e.scheduledAt));
    const automatic=new Map();
    for(const f of s.flows||[])if(f.meta?.auto&&!f.undoneAt){
      automatic.set(f.fromId,f.at);automatic.set(f.toId,f.at);
    }
    for(const {e,r} of queue.slice(0,150)){
      const b=bindings.get(e.planId);
      bindings.set(e.planId,{...b,through:e.scheduledAt});changed=true;
      const list=state.recurringEntries||[];
      const matches=list.filter(x=>x.planId===e.planId&&x.date===e.date);
      if(matches.length>1||matches.some(x=>x.status!=='pending'||x.autoReason||x.executionConfirmed))continue;
      if([...(r.plan.completedOccurrenceIds||[]),...(r.plan.confirmedOccurrenceIds||[])].includes(e.id))continue;
      const item=matches[0]||{...e,status:'pending',createdAt:iso};
      const staged=matches[0]?state:{...state,recurringEntries:[...list,item]};
      try{
        const product=s.holdings.find(x=>x.id===e.holdingId),cash=F.cash(s,b.cashId);
        if(cash.owner!==e.owner||!e.owner)throw Error('扣款账户所属人不符');
        if(item.amount!==e.amount||item.time&&item.time!==e.time)throw Error('原计划金额或时间与当前设置不符');
        if([cash,product].some(x=>(x.navDate||x.valuationDate||'')>e.date||(Date.parse(x.lastAdjustedAt)>Date.parse(e.scheduledAt)&&Date.parse(automatic.get(x.id))!==Date.parse(x.lastAdjustedAt))))
          throw Error('扣款后账户或持仓已调整，请先确认是否已计入');
        if(list.some(x=>x.planId!==e.planId&&x.date===e.date&&x.owner===e.owner&&x.platform===e.platform&&code(x.code)===code(e.code)&&
            +x.amount===e.amount&&x.status!=='skipped')||product.transactions?.some(t=>t.type==='buy'&&t.date===e.date&&+t.amount===e.amount))
          throw Error('同日有相同产品和金额，请核对是否重复');
        const post=P.prepare(staged,{id:e.holdingId,entryId:item.id,cashId:b.cashId,date:e.date,amount:e.amount,side:'buy',auto:true,note:'按定投计划预记'},iso);
        if(post.duplicate)throw Error('疑似重复扣款，请核对原流水');
        if(post.flow.retired?.length)throw Error('涉及银行对账差额，请先手动核对');
        if(!post.flow.meta?.auto||post.state.recurringEntries.find(x=>x.id===item.id)?.status!=='estimated')throw Error('预记模块需更新');
        state=post.state;count++;
      }catch(error){
        issues++;
        state={...staged,recurringEntries:staged.recurringEntries.map(x=>x.id===item.id?{...x,autoReason:error.message||'需手动核对'}:x)};
      }
    }
    if(changed)state={...state,autoDebits:[...bindings.values()]};
    return {state,count,issues,changed,remaining:Math.max(0,queue.length-150)};
  }
  function entries(s){
    return (s.recurringEntries||[]).filter(x=>x.status==='estimated').map(x=>({
      id:x.id,planId:x.planId,date:x.date,name:s.holdings.find(h=>h.id===x.holdingId)?.name||x.code,
      owner:x.owner,amount:x.amount,source:x.actual?.paymentAccount||''
    })).sort((a,b)=>b.date.localeCompare(a.date));
  }
  const resolve=(s,ids,action,iso=now())=>P.resolveAuto(s,ids,action,iso);
  const api={rows,configure,timed,run,entries,resolve,valid,options};
  if(common)module.exports=api;
  root.AutoDebit=api;
})(typeof window!=='undefined'?window:globalThis);
