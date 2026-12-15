/* Composes a draft against a snapshot. Only ctx.commit persists a reviewed draft.
 * All cash amounts are in yuan, rounded to cents at the transaction boundary. */
(function(root,factory){
  'use strict';
  const common=typeof module==='object'&&module.exports;
  const api=factory(root,common?require('./engine.js'):root.Engine,common?require('./flows.js'):root.Flows);
  if(common)module.exports=api;
  root.ProductFlows=api;
})(typeof window!=='undefined'?window:globalThis,function(root,E,F){
  'use strict';
  const all=s=>[...(s.familyAssets||[]),...(s.holdings||[])];
  const fund=p=>['bond','mutual','qdii'].includes(p.category);
  const isGold=p=>p.category==='gold'||p.underlyingAsset==='gold'||p.goldExposure||/黄金|\bgold\b/i.test(p.name+' '+p.indexLabel);
  const shares=p=>p.category&&!fund(p)&&p.valuationMode!=='amount';
  const eligible=p=>p&&(!p.currency||p.currency==='CNY')&&!p.inTransit&&!p.excluded&&!p.surrenderedAt&&
    (['stock','etf','bond','mutual','qdii','gold'].includes(p.category)||['wealth','deposit','insurance'].includes(p.group));
  const accounts=s=>all(s).filter(F.isCash);
  const label=p=>[p.owner||'未指定',p.platform||p.institution,p.name,p.accountName!==p.name?p.accountName:'',p.code].filter(Boolean).join(' · ');
  const value=p=>p.category?E.marketValue(p):p.amount;
  const key=p=>p.category?E.importKey(p):JSON.stringify([p.group,p.name,p.institution,p.owner,p.accountName||'']);
  const defined=n=>n!==null&&n!==undefined&&String(n).trim()!=='';
  const validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  const code=v=>String(v||'').replace(/^(?:(?:sh|sz|bj)[.:]?)?(\d{6})(?:[.:](?:sh|sz|bj))?$/i,'$1');
  function check(ok,msg){if(!ok)throw new Error(msg);}
  function round(n){
    const cents=Math.round(n*100);
    check(Number.isSafeInteger(cents),'金额超出可计算范围。');
    return cents/100;
  }
  function moneyInput(raw,title,allowZero=false){
    let cents;
    try { cents=F.cents(raw,allowZero); } catch(_){}
    check(defined(raw)&&Number.isSafeInteger(cents)&&(allowZero?cents>=0:cents>0),title+'请填'+(allowZero?'非负数':'正数')+'，最多两位小数。');
    return cents/100;
  }
  function units(raw,title){
    const s=String(raw??'').trim().replace(/[．。]/g,'.');
    check(/^(?:\d+(?:\.\d{0,10})?|\.\d{1,10})$/.test(s)&&+s>0&&Number.isSafeInteger(Math.ceil(+s)),title+'请填正数，最多十位小数。');
    return +s;
  }
  function resolveEntry(s,id,today){
    const e=s.recurringEntries?.find(x=>x.id===id),p=e&&s.recurringPlans?.find(x=>x.id===e.planId);
    check(e?.status==='pending'&&validDate(e.date)&&e.date<=today&&p&&p.status!=='needsReview'&&!p.needsReview,'只可联动已到期、尚未确认且计划信息明确的定投。');
    const h=s.holdings.find(x=>x.id===p.holdingId);
    check(h&&eligible(h)&&p.code&&code(h.code)===code(p.code)&&h.owner===p.owner&&h.platform===p.platform&&
      (!e.holdingId||e.holdingId===h.id)&&(!e.code||code(e.code)===code(p.code))&&(!e.owner||e.owner===p.owner)&&(!e.platform||e.platform===p.platform),
      '请先在定投计划中关联同一所属人、平台和代码的持仓。');
    check(!h.transactions?.some(t=>t.id===id&&['estimated','confirmed'].includes(t.status))&&!h.appliedEventIds?.includes(id)&&!h.cashFlows?.some(t=>t.id===id),
      '该定投已有入账记录，请核对原流水。');
    return {entry:e,plan:p,holding:h};
  }
  function terms(p,buy){
    if(p.group==='deposit')return buy?'存入':'支取本息';
    if(p.group==='insurance')return buy?'缴保费':'退保';
    if(fund(p)||p.group==='wealth')return buy?'申购':'赎回';
    return buy?'买入':'卖出';
  }
  // A fund may have historical shares but no confirmed quantity for this
  // purchase. Preserve the original snapshot and never infer new shares.
  function changeHolding(p,r,buy,date,meta,warnings){
    const next={...p},oldValue=round(value(p)),sold=!buy,qtyMode=shares(p);
    const fee=defined(r.fee)?moneyInput(r.fee,'手续费',true):0;
    const fees=E.holdingFees(p),dist=E.distributionSummary(p);
    check(!dist.pendingCount,'这笔持仓还有分红待核对，请先处理分红明细。');
    let amount,ratio=1;
    if(qtyMode){
      const quantity=units(r.quantity,'成交数量'),price=units(r.price,'成交单价'),current=E.effectiveQuantity(p);
      check(buy||quantity<=current+1e-10,'卖出数量不能超过现有持仓。');
      const gross=round(quantity*price);
      check(gross>0,'成交金额不足一分，请核对单价和数量。');
      amount=round(gross+(buy?fee:-fee));
      next.quantity=Math.max(0,Number((current+(buy?quantity:-quantity)).toFixed(10)));
      if(sold)ratio=next.quantity/current;
      if(dist.extraShares)next.distributions=p.distributions.map(d=>(d.mode||d.dividendMode||p.dividendMode)==='reinvest'&&d.includedInCurrentQuantity===false?{...d,includedInCurrentQuantity:true}:d);
      Object.assign(meta,{quantity,price,gross});
      if(price!==p.price)warnings.push('成交价只用于计算收付款。持仓仍按原行情估值，价差会计入本次资产变化。');
    }else{
      const entered=moneyInput(r.amount,buy?'实际扣款':'赎回金额');
      amount=buy?entered:round(entered-fee);
      const bookValue=buy?round(entered-fee):defined(r.bookValue)?moneyInput(r.bookValue,'减少的账面金额'):entered;
      check(bookValue>0&&amount>0,'手续费应小于本次金额。');
      check(buy||bookValue<=oldValue,'减少的账面金额不能超过当前持有金额。');
      if(p.valuationMode!=='amount'){
        next.priorShareSnapshots=[...(p.priorShareSnapshots||[]),{date:p.navDate,quantity:p.quantity,unitCost:p.unitCost,price:p.price,effectiveQuantity:E.effectiveQuantity(p)}];
        next.referencePrice=p.price;
        next.referencePriceDate=p.navDate;
        warnings.push('本次按金额入账，原份额和净值已留档。');
      }
      Object.assign(next,{valuationMode:'amount',amount:round(oldValue+(buy?bookValue:-bookValue)),quantity:0,unitCost:0,price:1,navDate:date>p.navDate?date:p.navDate});
      if(sold)ratio=next.amount/oldValue;
      Object.assign(meta,{bookValue,gross:buy?bookValue:entered});
    }
    check(amount>0,'手续费应小于成交金额。');
    meta.fee=fee;
    if(p.costPending){
      warnings.push('原成本待核，本次收付款已单列。补齐总成本前不计算持仓收益。');
    }else{
      const basis=round(E.costValue(p)+fees.appliedFee),remaining=buy?round(basis+amount):round(basis*ratio);
      if(fees.mode==='estimate'&&fees.appliedFee>0){
        warnings.push('原估算费用并入账面成本，仍需按账单核对。');
        next.costBasisNeedsReview=true;
      }
      if(sold)Object.assign(meta,{costReleased:round(basis-remaining),realized:round(amount-basis+remaining)});
      next.investedCost=remaining;
      next.feeMode='included';
      if(qtyMode)next.unitCost=next.quantity?remaining/next.quantity:0;
      if(!qtyMode||'totalCost' in next)next.totalCost=remaining;
    }
    if(sold&&p.brokerPnlAdjustment){
      next.brokerPnlAdjustment=round(p.brokerPnlAdjustment*ratio);
      warnings.push('原券商核对差额按剩余比例保留，请与新对账单复核。');
    }
    next.previousPriceKnown=false;
    next.singlePurchase=false;
    next.hasCashFlows=true;
    if(buy&&Number.isInteger(next.purchaseCount))next.purchaseCount++;
    return {next,amount};
  }

  function changeFamily(p,r,buy,date,meta,warnings){
    const next={...p},old=round(p.amount);
    let amount=moneyInput(r.amount,p.group==='deposit'?'本金':buy?'实际扣款':'到账金额');
    const updated=date>p.valuationDate?date:p.valuationDate;
    if(p.group==='insurance'){
      if(buy){
        next.premiumPaid=round((p.premiumPaid||0)+amount);
        warnings.push('保单现金价值和保障额度保持不变。');
      }else{
        Object.assign(next,{amount:0,currentValueKnown:true,valuationDate:updated,surrenderedAt:date,nextPaymentDate:'',projectionEnabled:false});
        warnings.push('整单退保后现金价值清零，保单资料保留。');
      }
    }else if(p.group==='deposit'){
      const principal=round(p.principal??old);
      check(principal===old,'存款账面金额与本金不同，请先核对本金。');
      check(buy||amount<=principal,'支取本金不能超过现有本金。');
      meta.principal=amount;
      next.principal=next.amount=round(principal+(buy?amount:-amount));
      next.valuationDate=updated;
      if(buy){
        warnings.push('追加本金沿用原利率、起息日和期限。新存单请单独新增。');
      }else{
        meta.interest=moneyInput(r.interest,'实收利息',true);
        amount=round(amount+meta.interest);
        if(p.maturityDate&&date<p.maturityDate)warnings.push('本次早于约定到期日，按提前支取记录。');
        if(next.principal===0){next.projectionEnabled=false;next.redeemedAt=date;}
      }
    }else{
      const principal=round(p.principal||0);
      const book=buy?amount:defined(r.bookValue)?moneyInput(r.bookValue,'减少的账面金额'):amount;
      check(buy||book<=old,'减少的账面金额不能超过银行理财当前余额。');
      next.amount=round(old+(buy?book:-book));
      next.principal=buy?round(principal+amount):round(principal*next.amount/old);
      next.valuationDate=updated;
      next.hasCashFlows=true;
      meta.bookValue=book;
      if(!buy){
        meta.costReleased=round(principal-next.principal);
        meta.realized=round(amount-meta.costReleased);
      }
    }
    return {next,amount};
  }

  function initialProduct(row,meta,warnings){
    const next={...row};
    delete next.flowCashId;
    delete next.flowDate;
    check(!row.costPending,'请先填写首次实际投入成本。');
    const fees=row.category?E.holdingFees(row):null;
    check(fees?.mode!=='estimate','关联扣款需使用实际费用或已含费用的成本，不能用预估费用代替扣款。');
    const amount=moneyInput(row.category?E.costValue(row)+fees.appliedFee:row.group==='insurance'?row.premiumPaid:row.principal??row.amount,'首次实际扣款');
    if(row.category){
      meta.fee=round(fees.appliedFee);
      next.previousPriceKnown=false;
    }
    if(row.group==='deposit')meta.principal=amount;
    if(row.group==='insurance')warnings.push('只扣除实际已缴保费，计入家庭资产的金额按你填写的现金价值单独记录。');
    if(row.group!=='insurance'&&round(value(row))!==amount)warnings.push('产品现值与扣款有差额。请核对金额和日期，避免把已有持仓当作本次新购。');
    return {next,amount};
  }

  function appendEvent(next,p,event){
    const {id,date,type,status,cashFlow}=event;
    next.transactions=[...(p.transactions||[]),event];
    next.appliedEventIds=[...(p.appliedEventIds||[]),id];
    if(Array.isArray(p.cashFlows))next.cashFlows=[...p.cashFlows,{id,date,amount:cashFlow,type,status}];
  }

  // Polling changes only these reference fields on an amount-valued fund.
  // Store the original three values to verify its exact historical guard,
  // without discarding the newest quote when an estimate is reversed.
  const referenceFields=['referencePrice','referencePriceDate','quoteFetchedAt'];
  const referenceOf=h=>Object.fromEntries(referenceFields.filter(k=>h[k]!==undefined).map(k=>[k,h[k]]));
  function withReference(h,quote){
    if(!quote||h.valuationMode!=='amount'||!fund(h))return h;
    const copy={...h};
    for(const k of referenceFields){
      if(quote[k]===undefined)delete copy[k];
      else copy[k]=quote[k];
    }
    return copy;
  }

  // Pass newProduct only after the host form validates the complete candidate.
  function prepare(s,r,iso=new Date().toISOString()){
    const today=F.day(iso),buy=(r.side||'buy')==='buy',fresh=!!r.newProduct,auto=r.auto===true;
    const plan=r.entryId?resolveEntry(s,r.entryId,today):null;
    check(!auto||plan&&buy&&!fresh,'仅支持对已到期的定投买入进行预记。');
    const date=r.date??(auto?plan.entry.date:today);
    check(validDate(date)&&date<=today,'请填写已发生的交易日期。');
    check(buy||r.side==='sell','请选择买入或卖出。');
    const p=r.newProduct||plan?.holding||all(s).find(x=>x.id===r.id);
    check(eligible(p)&&p.id,'请选择可关联的人民币产品。');
    check(!fresh||buy&&!plan&&!all(s).some(x=>x.id===p.id||p.category&&x.category&&key(x)===key(p)),'已有同一持仓，请从原持仓追加买入。');
    check(fresh||all(s).filter(x=>x.id===p.id).length===1,'产品编号重复，请核对后再试。');
    check(!plan||buy&&(!r.id||r.id===p.id),'定投只能记入关联持仓。');
    const cash=accounts(s).find(a=>a.id===r.cashId);
    check(cash&&cash.id!==p.id&&all(s).filter(x=>x.id===cash.id).length===1,'请选择一个可用的人民币账户。');
    const redeem=fund(p)||p.group==='wealth',transit=r.transit===true||r.transit==='on';
    check(!transit||!buy&&redeem,'只有基金和银行理财赎回可以选择待到账。');
    const type=plan?'recurring':p.group==='insurance'?(buy?'premium':'surrender'):buy?'buy':p.group==='deposit'?'mature':redeem?'redeem':'sell';
    const warnings=[],meta={productId:p.id,cashId:cash.id,side:buy?'buy':'sell',newProduct:fresh,inTransit:transit};
    const {next,amount}=fresh?initialProduct(p,meta,warnings):p.category?changeHolding(p,r,buy,date,meta,warnings):changeFamily(p,r,buy,date,meta,warnings);
    if(cash.owner&&p.owner&&cash.owner!==p.owner)warnings.push('资金账户与产品分属不同家庭成员，请核对归属。');
    if(cash.excluded===true&&type!=='premium')warnings.push('此账户未计入储蓄。跨入储蓄的计作新资金，转出计作取用。');
    if(date<(p.navDate||p.valuationDate)||date<(cash.navDate||cash.valuationDate))warnings.push('交易日期早于已有余额或估值日期，请确认尚未计入这笔交易。');
    if(plan)Object.assign(meta,{planId:plan.plan.id,entryId:r.entryId});
    if(auto){
      meta.auto=true;
      if(fund(next)&&next.valuationMode==='amount')meta.quote=referenceOf(next);
    }
    const note=String(r.note||'').trim();
    check(note.length<=300,'交易备注请控制在 300 字以内。');
    const op={type,date,amount,fromId:buy?cash.id:p.id,toId:buy?p.id:cash.id,note,meta,
      duplicateKey:JSON.stringify([cash.id,key(p)])};
    if(type==='premium'){
      op.expense=amount;
      if(cash.group==='liquid'&&cash.excluded===true){
        op.expense=0;op.scope=0;
        warnings.push('保费从未计入家庭资产的账户支付，不计入家庭支出。');
      }
      if(fresh)op.adjustment=round(next.amount);
    }
    let state=transit?s:F.updateCash(s,cash.id,buy?-amount:amount,iso,date);
    if(transit){
      const pending=F.transitAsset(s,p,amount,cash.id,iso,note,date);
      state={...state,familyAssets:[...state.familyAssets,pending]};
      warnings.push('款项先计入待到账，收款账户余额暂不增加。实际收到后在流动资金页确认到账。');
    }
    if(p.category){
      const id=r.entryId||'trade-'+Date.parse(iso).toString(36)+'-'+(s.flows||[]).length;
      const status=auto?'estimated':'confirmed';
      const event={id,type:buy?'buy':'sell',date,amount,cashFlow:buy?-amount:amount,fee:meta.fee||0,feeIncluded:true,status,paymentAccount:label(cash),fundingId:cash.id};
      if(meta.price)Object.assign(event,{price:meta.price,quantity:meta.quantity});
      if(plan)event.planId=plan.plan.id;
      appendEvent(next,p,event);
      if(plan){
        state={...state,recurringEntries:s.recurringEntries.map(e=>e===plan.entry?{...e,status,executionConfirmed:!auto,actual:event,updatedAt:iso}:e)};
      }
    }
    next.lastAdjustedAt=iso;
    const table=p.category?'holdings':'familyAssets';
    state={...state,[table]:fresh?[...state[table],next]:state[table].map(x=>x.id===p.id?next:x)};
    const duplicate=F.duplicate(s,op,iso)||(s.flows||[]).find(x=>!x.undoneAt&&!x.undoOf&&x.date===date&&x.amount===amount&&
      x.meta?.productId===p.id&&x.meta.cashId===cash.id&&x.meta.side===meta.side);
    state=F.record(s,state,op,iso);
    const flow=state.flows.at(-1);
    if(flow.retired?.length)warnings.push('产品金额已变，原银行合计与明细的估值差额已转为校准。');
    return {state,flow,next,before:fresh?null:p,cash,buy,transit,duplicate,warnings};
  }

  const mismatch='定投预记与原流水不一致，请先核对账本。';
  const superseded='关联账户或持仓已手工修改、赎回或发生其他交易，无法安全冲回。请先核对后续记录。';
  const live=f=>!f.undoneAt&&!f.undoOf;
  const autoBuy=f=>f.type==='recurring'&&f.meta?.auto===true&&f.meta.side==='buy'&&
    f.meta.cashId===f.fromId&&f.meta.productId===f.toId&&f.meta.entryId&&live(f);
  const unique=(rows,id)=>{
    const matches=rows?.filter(r=>r.id===id);
    check(matches?.length===1,mismatch);
    return matches[0];
  };
  function priorRow(current,c){
    check(c?.guard&&c.before&&c.after&&F.fingerprint(current)===c.guard,superseded);
    const prior=F.restore(current,c.reverse);
    check(F.fingerprint(prior)===c.original,mismatch);
    return prior;
  }

  // Walk the original chain once per affected holding or cash account. Reject
  // a broken link even when another estimate later touched that same account.
  function trace(s,table,id,start,strict){
    const trail=[];
    let current=unique(s[table],id);
    for(let i=s.flows.length-1;i>=start;i--){
      const f=s.flows[i];
      if(!live(f))continue;
      const c=f.changes.find(x=>x.table===table&&x.id===id);
      if(!c)continue;
      if(strict)check(autoBuy(f)&&f.changes.length===3,superseded);
      if(autoBuy(f)&&table==='holdings'&&f.toId===id&&f.meta.quote&&F.fingerprint(current)!==c.guard)
        current=withReference(current,f.meta.quote);
      // A manual change outside the ledger already invalidated these guards.
      // Confirmation may still verify an intact transaction, never bless an
      // overwritten balance as though it came from an earlier flow.
      if(!strict&&(!c.guard||!c.before||F.fingerprint(current)!==c.guard))break;
      const before=priorRow(current,c);
      trail.push({i,f,c,before,after:current});
      current=before;
    }
    if(strict)check(trail.at(-1)?.i===start,mismatch);
    return trail.reverse();
  }
  function replaceGuard(flows,i,c,before,after){
    const fresh=F.changeFor(c.table,c.id,c.index,before,after);
    // Journal amounts are historical. Only the reverse patch and its guards
    // follow the corrected sequence of remaining events.
    if(c.table!=='recurringEntries'){fresh.before=c.before;fresh.after=c.after;}
    const f=flows[i];
    flows[i]={...f,changes:f.changes.map(x=>x===c?fresh:x)};
  }
  function verifyEntries(s,selected,at){
    const flows=s.flows.slice(),byHolding=new Map(),entries=s.recurringEntries.slice();
    for(const {entry,f,i,c,prior} of selected){
      const after={...entry,status:'confirmed',executionConfirmed:true,verifiedAt:at,updatedAt:at,
        actual:{...entry.actual,status:'confirmed'}};
      entries[entries.indexOf(entry)]=after;
      replaceGuard(flows,i,c,prior,after);
      flows[i]={...flows[i],verifiedAt:at};
      if(!byHolding.has(f.toId))byHolding.set(f.toId,{start:i,ids:new Set()});
      const group=byHolding.get(f.toId);
      group.start=Math.min(group.start,i);
      group.ids.add(entry.id);
    }
    const holdings=s.holdings.map(h=>{
      const group=byHolding.get(h.id);
      if(!group)return h;
      const verify=t=>group.ids.has(t.id)&&t.status==='estimated'?{...t,status:'confirmed'}:t;
      const mark=row=>{
        const updated={...row};
        if(row.transactions)updated.transactions=row.transactions.map(verify);
        if(row.cashFlows)updated.cashFlows=row.cashFlows.map(verify);
        return updated;
      };
      for(const {i,c,before,after} of trace(s,'holdings',h.id,group.start,false)){
        replaceGuard(flows,i,c,mark(before),mark(after));
      }
      return mark(h);
    });
    return {...s,flows,holdings,recurringEntries:entries};
  }
  function skipEntry(s,{entry,f,i,prior},at){
    const flows=s.flows.slice(),next={...s,flows},changes=[];
    function replace(table,id,after){
      const rows=next[table],before=unique(rows,id),index=rows.indexOf(before);
      next[table]=rows.map(row=>row===before?after:row);
      const c=F.changeFor(table,id,index,before,after);
      changes.push({table,id,index,before:c.before,after:c.after});
    }
    // Replay just the two affected rows. An intervening estimate might share
    // only the card, or only the fund. Its other side must remain untouched.
    const cashTable=F.cash(s,f.fromId).category==='cash'?'holdings':'familyAssets';
    for(const [table,id] of [[cashTable,f.fromId],['holdings',f.toId]]){
      const [first,...later]=trace(s,table,id,i,true);
      let row=first.before;
      for(const link of later){
        const flow=link.f;
        let after;
        if(id===f.fromId){
          check(flow.fromId===id,mismatch);
          const one={familyAssets:[],holdings:[],[table]:[row]};
          after=F.updateCash(one,id,-flow.amount,flow.at,flow.date)[table][0];
        }else{
          check(flow.toId===id,mismatch);
          const event=unique(link.after.transactions,flow.meta.entryId);
          check(event.amount===flow.amount&&event.fundingId===flow.fromId&&event.date===flow.date,mismatch);
          row=withReference(row,flow.meta.quote);
          const result=changeHolding(row,event,true,event.date,{},[]);
          check(result.amount===flow.amount,mismatch);
          after=withReference(result.next,flow.meta.quote);
          appendEvent(after,row,event);
        }
        replaceGuard(flows,link.i,link.c,row,after);
        row=after;
      }
      if(id===f.toId)row=withReference(row,referenceOf(unique(s.holdings,id)));
      replace(table,id,{...row,lastAdjustedAt:at});
    }
    replace('recurringEntries',entry.id,{...prior,status:'skipped',executionConfirmed:false,updatedAt:at,skippedAt:at});
    const before=E.familySummary(s).assets,after=E.familySummary(next).assets;
    check(Math.abs(round(after-before)+f.delta)<=0.010001,mismatch);
    const undo={id:'undo-'+f.id,type:'undo',undoOf:f.id,undoneAt:'',date:F.day(at),at,
      fromId:f.toId,toId:f.fromId,fromName:f.toName,toName:f.fromName,amount:f.amount,
      note:'定投未扣款，冲回预记',meta:{type:'recurring',entryId:entry.id},
      assetsBefore:round(before),assetsAfter:round(after),changes};
    for(const k of ['delta','income','expense','scope','adjustment','earnings'])undo[k]=-f[k]||0;
    flows[i]={...f,undoneBy:undo.id,undoneAt:at};
    flows.push(undo);
    return next;
  }
  function resolveAuto(s,ids,action,iso=new Date().toISOString()){
    const requested=Array.isArray(ids)?ids:[ids];
    check(requested.length&&requested.every(id=>typeof id==='string'&&id)&&new Set(requested).size===requested.length,'请选择不重复的定投预记。');
    check(action==='confirm'||action==='skip'&&requested.length===1,'未扣款请逐笔处理。');
    F.day(iso);
    const at=new Date(iso).toISOString();
    check(F.valid(s),mismatch);
    const selected=requested.map(id=>{
      const entry=unique(s.recurringEntries,id);
      check(entry.status==='estimated'&&entry.executionConfirmed===false,'这笔定投已处理或尚未预记。');
      const matches=s.flows.filter(f=>autoBuy(f)&&f.meta.entryId===id);
      check(matches.length===1,mismatch);
      const f=matches[0],i=s.flows.indexOf(f),c=f.changes.find(x=>x.table==='recurringEntries'&&x.id===id);
      check(!f.verifiedAt&&f.meta.planId===entry.planId&&f.changes.length===3,mismatch);
      const prior=priorRow(entry,c),holding=unique(s.holdings,f.toId);
      const event=unique(holding.transactions,id);
      check(prior.status==='pending'&&event.status==='estimated'&&event.type==='buy'&&event.amount===f.amount&&
        event.date===f.date&&event.fundingId===f.fromId&&F.fingerprint(event)===F.fingerprint(entry.actual)&&
        holding.appliedEventIds?.includes(id),mismatch);
      if(Array.isArray(holding.cashFlows)){
        const cf=unique(holding.cashFlows,id);
        check(cf.status==='estimated'&&cf.amount===-f.amount&&cf.date===event.date,mismatch);
      }
      return {entry,f,i,c,prior};
    });
    const result=action==='confirm'?verifyEntries(s,selected,at):skipEntry(s,selected[0],at);
    check(F.valid(result),mismatch);
    return result;
  }

  function cashOptions(ctx,id){
    const {esc,money,state}=ctx;
    return accounts(state).map(a=>
      `<option value="${esc(a.id)}" ${id===a.id?'selected':''}>${esc(label(a))} · ${money(value(a))}${a.excluded?'（不计家庭资产）':''}</option>`).join('');
  }

  function preview(ctx,model){
    const {flow:f,next,before,cash,buy,transit,warnings,duplicate}=model;
    const {esc,money}=ctx;
    const signed=v=>(v>0?'+':'')+money(v);
    const bal=value(cash),after=transit?bal:round(bal+(buy?-f.amount:f.amount));
    const pair=(title,v)=>`<div><span>${title}</span><strong>${v}</strong></div>`;
    const change=(a,b)=>`${money(a)} <i>→</i> ${money(b)}`;
    const m=f.meta;
    const headline=f.type==='recurring'?'确认定投':terms(next,buy);
    return `<section class="pf-preview" tabindex="-1" aria-label="资金变动预览">
      <header><strong>${headline} · ${esc(f.date)}</strong><span>${buy?'实际扣款':transit?'待到账':'实际到账'} <b>${money(f.amount)}</b></span></header>
      <div class="pf-pairs">
        ${pair(esc(label(cash)),change(bal,after))}
        ${transit?pair('新增待到账',money(f.amount)):''}
        ${pair(esc(label(next)),change(before?value(before):0,value(next)))}
        ${m.quantity?pair('成交数量 × 单价',esc(m.quantity)+' × ¥'+esc(m.price)):''}
        ${m.fee?pair('已计入手续费',money(m.fee)):''}
        ${f.type==='mature'?pair('支取本金 ＋ 实收利息',money(m.principal)+' ＋ '+money(m.interest)):''}
        ${defined(m.realized)?pair('按比例结转成本后的已实现盈亏',signed(m.realized)):''}
        ${f.earnings?pair('本次收益变化（含费用及估值差）',signed(f.earnings)):''}
        ${f.income?pair('新资金',money(f.income)):''}
        ${f.expense?pair(f.type==='premium'?'保费支出':'储蓄取用',money(f.expense)):''}
        ${f.adjustment?pair('余额校准',signed(f.adjustment)):''}
        ${f.scope?pair('统计范围变化',signed(f.scope)):''}
        ${pair('家庭总资产变化',signed(f.delta))}
      </div>
      ${warnings.map(w=>`<p>${esc(w)}</p>`).join('')}
      ${f.note?`<p>备注　${esc(f.note)}</p>`:''}
      ${duplicate?'<label class="check-row pf-repeat"><input type="checkbox" data-pf-duplicate>同日已有相同金额的交易，我确认这是另一笔。</label>':''}
    </section>`;
  }

  // Keep the original form intact while the user checks the draft. No inputs
  // from a reviewed draft are trusted after the host state has changed.
  function review(ctx,form,model,afterCommit){
    const original=JSON.stringify(ctx.state),modal=form.closest('.modal');
    if(modal.querySelector('.pf-preview'))return;
    const footer=modal.querySelector('.modal-footer'),body=modal.querySelector('.modal-body');
    const buttons=root.document.createElement('div'),panel=root.document.createElement('div');
    buttons.className='modal-footer';
    buttons.innerHTML='<button type="button" class="btn secondary" data-pf-back>返回修改</button><button type="button" class="btn primary" data-pf-save>确认记账</button>';
    panel.className='modal-body';
    panel.innerHTML=preview(ctx,model)+'<p class="form-error" role="alert"></p>';
    footer.hidden=true;body.hidden=true;
    modal.append(panel,buttons);
    panel.querySelector('.pf-preview').focus();
    const save=buttons.querySelector('[data-pf-save]'),repeat=panel.querySelector('[data-pf-duplicate]');
    if(repeat){save.disabled=true;repeat.onchange=()=>{save.disabled=!repeat.checked;};}
    buttons.querySelector('[data-pf-back]').onclick=()=>{
      buttons.remove();panel.remove();footer.hidden=false;body.hidden=false;
      footer.querySelector('[type="submit"]')?.focus();
    };
    save.onclick=()=>{
      if(save.disabled||repeat&&!repeat.checked)return;
      save.disabled=true;
      try{
        check(!ctx.privacy&&!root.WB?.privacy,'请先显示金额。');
        check(original===JSON.stringify(ctx.state)&&(!root.WB||ctx.state===root.WB.state),'账本已变化，请关闭弹窗后重新录入。');
        const saved=ctx.commit(model.state,model.transit?'赎回已记入待到账，请在实际收到后确认。':'资金与产品已同步记账。');
        if(saved===false){save.disabled=false;return;}
      }catch(err){
        panel.querySelector('.form-error').textContent=err.message;
        save.disabled=false;
        return;
      }
      if(afterCommit)afterCommit();
    };
  }

  function open(ctx,options={}){
    if(ctx.privacy||root.WB?.privacy)return ctx.toast('请先显示金额，再登记交易。');
    const {state:s,esc,money}=ctx,today=F.day(),products=all(s).filter(eligible);
    let plan;
    try{if(options.entryId)plan=resolveEntry(s,options.entryId,today);}
    catch(e){return ctx.toast(e.message);}
    if(!products.length)return ctx.toast('请先新增产品，录入时也可以选择扣款账户。');
    if(!accounts(s).length)return ctx.toast('请先在流动资金页登记一个人民币账户。');
    const initial=plan?.holding.id||options.id||'';
    if(initial&&!products.some(x=>x.id===initial))return ctx.toast('产品不可用，请重新选择。');
    const source=options.cashId||'';
    const sell=options.side==='sell'&&!plan;
    const choices=products.map(p=>`<option value="${esc(p.id)}" ${p.id===initial?'selected':''}>${esc(label(p))}</option>`).join('');
    ctx.modal(plan?'确认定投扣款':'产品交易记账',`<form id="product-flow-form">
      <div class="pf-heading">${plan?`<strong>计划日 ${esc(plan.entry.date)}　${money(plan.entry.amount)}</strong><p>仅当现金和持仓都还没更新时，才在这里同步记账。</p>`:
        `<label class="field"><span>关联产品</span><select name="id" class="select" required><option value="">请选择已有产品</option>${choices}</select></label>`}</div>
      <div data-pf-details></div>
      <div class="form-grid">
        <label class="field full"><span data-pf-cash>资金账户</span><select name="cashId" class="select" required><option value="">请选择资金账户</option>${cashOptions(ctx,source)}</select></label>
        <label class="field"><span>实际交易日期</span><input class="input" type="date" name="date" required value="${esc(plan?.entry.date||today)}" max="${today}"></label>
        <label class="field"><span>备注（选填）</span><input class="input" type="text" name="note" maxlength="300" placeholder="如交易凭证尾号"></label>
      </div>
      <p class="pf-hint">只在本机记账。请按真实成交单填写，确认后才会更新账本。</p>
      <p class="form-error" role="alert"></p>
      </form>`,'<button type="button" class="btn secondary" data-action="close-modal">取消</button><button type="submit" class="btn primary" form="product-flow-form">预览资金变化</button>',true);
    const form=root.document.getElementById('product-flow-form');
    const q=sel=>form.querySelector(sel);
    const current=()=>plan?.holding||products.find(p=>p.id===q('[name="id"]').value);
    let buy=!sell;
    function fields(){
      const p=current(),area=q('[data-pf-details]');
      q('.form-error').textContent='';
      if(!p){area.innerHTML='';return;}
      const dep=p.group==='deposit',insurance=p.group==='insurance',redeem=fund(p)||p.group==='wealth',qty=shares(p);
      const qtyLabel=p.category==='stock'?'股':p.category==='gold'?'克':'份';
      const decimal=(name,title,v='',required=true,ph='')=>`<label class="field"><span>${title}</span><input class="input" name="${name}" inputmode="decimal" autocomplete="off" value="${esc(v)}" placeholder="${esc(ph)}" ${required?'required':''}></label>`;
      let controls='';
      if(qty){
        controls+=decimal('quantity','成交数量（'+qtyLabel+'）')+decimal('price','成交单价（元）');
      }else if(dep){
        controls+=decimal('amount',buy?'本次存入本金（元）':'本次支取本金（元）',buy?'':p.principal??p.amount);
        if(!buy)controls+=decimal('interest','实收利息（元）','',true,'无利息请填 0');
      }else if(insurance){
        controls+=decimal('amount',buy?'本次实付保费（人民币）':'整单退保实收（人民币）');
      }else{
        controls+=decimal('amount',buy?'实际扣款（元，含手续费）':p.category?'卖出金额（元，扣费前）':'赎回实收（元）',plan?.entry.amount??'');
        if(!buy)controls+=decimal('bookValue','减少的账面金额（元，选填）','',false,'默认与上方金额相同');
      }
      if(p.category)controls+=decimal('fee',buy&&!qty?'其中手续费（元）':'另计手续费（元）',0,false);
      if(!buy&&redeem)controls+=`<label class="field"><span>到账状态</span><select name="transit" class="select"><option value="on">待到账，暂不增加可用余额</option><option value="">已到账，立即计入余额</option></select></label>`;
      let hint='';
      if(insurance)hint=buy?'缴费只增加累计保费，现金价值按保单另行更新。':'整单退保后，家庭资产中的保单价值将清零。';
      else if(dep)hint=buy?'同一存款追加本金沿用原期限和利率，其他存单请单独新增。':'按银行实际到账填写，避免把本金计为收益。';
      else if(!buy&&!qty)hint='如赎回全部，请把减少的账面金额填为当前持有金额，到账差额单列为收益变化。';
      else if(fund(p))hint='按确认金额更新基金市值和成本，无需填写份额。';
      else if(qty)hint='按成交单计算收付款，持仓市值仍使用已有行情。';
      const heading=plan?esc(label(p)):esc(p.name);
      area.innerHTML=`<div class="pf-product">
        <div><span>${isGold(p)?'黄金 · ':''}${heading}</span><strong>${money(value(p))}</strong>
          ${qty?`<small>持有 ${esc(Number(E.effectiveQuantity(p).toFixed(10)))} ${qtyLabel}　单价 ¥${esc(p.price)}</small>`:dep&&p.maturityDate?`<small>${esc(p.maturityDate)} 到期</small>`:''}
        </div>
        ${plan?'':`<div class="pf-side" role="group" aria-label="交易方向">${[true,false].map(b=>`<button type="button" data-pf-side="${b?'buy':'sell'}" aria-pressed="${buy===b}">${terms(p,b)}</button>`).join('')}</div>`}
        </div><div class="form-grid">${controls}</div>${hint?`<p class="pf-hint">${hint}</p>`:''}`;
      q('[data-pf-cash]').textContent=buy?'实际扣款账户':'收款账户';
      for(const el of area.querySelectorAll('[data-pf-side]'))el.onclick=()=>{
        if(buy===(el.dataset.pfSide==='buy'))return;
        buy=!buy;fields();
        q('[aria-pressed="true"]')?.focus();
      };
    }
    if(!plan)q('[name="id"]').onchange=fields;
    fields();
    form.onsubmit=event=>{
      event.preventDefault();event.stopPropagation();
      try{
        const data=Object.fromEntries(new root.FormData(form));
        review(ctx,form,prepare(s,{...data,id:current()?.id,entryId:plan?.entry.id,side:buy?'buy':'sell'}));
      }catch(e){q('.form-error').textContent=e.message;}
    };
  }

  function fundingFields(ctx){
    if(ctx.privacy||root.WB?.privacy)return '';
    const options=cashOptions(ctx);
    if(!options)return '';
    return `<div class="pf-funding full">
      <label class="field"><span>购入资金来源（可选）</span><select class="select" name="flowCashId"><option value="">只录已有资产，不扣款</option>${options}</select></label>
      <label class="field pf-funding-date"><span>实际扣款日期</span><input class="input" type="date" name="flowDate" value="${F.day()}" max="${F.day()}"></label>
      <p class="pf-hint">只有本次新购才选择扣款账户。按实际投入成本、存款本金或已缴保费扣款，保存前可预览。</p>
      <p class="form-error" role="alert"></p>
    </div>`;
  }

  function fundNew(ctx,row,data,afterCommit){
    if(!data.flowCashId||!eligible(row))return false;
    const form=root.document.getElementById(row.category?'holding-form':'family-asset-form');
    try{
      const result=prepare(ctx.state,{newProduct:row,cashId:data.flowCashId,date:data.flowDate,side:'buy'});
      review(ctx,form,result,afterCommit);
    }catch(e){
      const error=form?.querySelector('.pf-funding .form-error');
      if(error){error.textContent=e.message;error.scrollIntoView?.({block:'nearest'});}
      else ctx.toast(e.message);
    }
    return true;
  }
  return {prepare,resolveAuto,open,fundingFields,fundNew};
});
