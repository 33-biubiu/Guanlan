(function(root,factory){
  'use strict';
  var core=typeof module==='object'&&module.exports?require('./engine.js'):root.Engine;
  var api=factory(core);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.RecurringEngine=api;
})(typeof window!=='undefined'?window:globalThis,function(E){
  'use strict';
  var DAY=86400000,OFFSET=8*3600000;
  var has=function(o,k){return Object.prototype.hasOwnProperty.call(o||{},k);};
  function numeric(value){
    if(value===null||value===undefined||value===''||typeof value==='boolean')return null;
    var n=Number(value);return Number.isFinite(n)?n:null;
  }
  function validDate(value){
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
    var t=Date.parse(value+'T00:00:00Z');return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===value;
  }
  function validTime(value){return typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);}
  function beijingDate(ms){return new Date(ms+OFFSET).toISOString().slice(0,10);}
  function instant(value,endOfDate){
    if(value instanceof Date)return Number.isFinite(value.valueOf())?value.valueOf():null;
    if(typeof value==='number')return Number.isFinite(value)?value:null;
    if(typeof value!=='string')return null;
    if(validDate(value))return Date.parse(value+'T00:00:00+08:00')+(endOfDate?DAY-1:0);
    var match=/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::([0-5]\d)(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(value);
    if(!match||!validDate(match[1])||!validTime(match[2]))return null;
    var s=match[1]+'T'+match[2]+':'+(match[3]||'00')+(match[4]?'.'+match[4]:'')+(match[5]||'+08:00');
    var t=Date.parse(s);return Number.isFinite(t)?t:null;
  }
  function datePlus(date,days){return new Date(Date.parse(date+'T00:00:00Z')+days*DAY).toISOString().slice(0,10);}
  function weekday(date){var n=new Date(date+'T00:00:00Z').getUTCDay();return n===0?7:n;}
  function monthDays(date){var p=date.split('-').map(Number);return new Date(Date.UTC(p[0],p[1],0)).getUTCDate();}
  function normalizedPlan(plan){
    plan=plan||{};
    var s=plan.schedule&&typeof plan.schedule==='object'?plan.schedule:{};
    var type=typeof plan.schedule==='string'?plan.schedule:s.type||s.frequency||plan.frequency;
    var dayValue=s.day!==undefined?s.day:plan.day!==undefined?plan.day:plan.dayOfMonth!==undefined?plan.dayOfMonth:plan.monthDay;
    var weekValue=s.weekday!==undefined?s.weekday:plan.weekday;
    var week=numeric(weekValue);if(week===0)week=7;
    var time=s.time||s.nextTime||plan.nextTime||plan.time||'00:00';
    var weekdaysOnly=s.weekdaysOnly!==undefined?s.weekdaysOnly===true:plan.weekdaysOnly!==undefined?plan.weekdaysOnly===true:type==='daily';
    return {id:plan.id,owner:plan.owner||'',platform:plan.platform||'',code:plan.code||'',amount:numeric(plan.amount),
      holdingId:plan.holdingId||'',nextDate:plan.nextDate||'',startDate:plan.startDate||'',endDate:plan.endDate||'',
      type:type,time:time,timeKnown:!!(s.time||s.nextTime||plan.nextTime||plan.time),weekday:week,day:numeric(dayValue),
      weekdaysOnly:weekdaysOnly,monthEndPolicy:s.monthEndPolicy||plan.monthEndPolicy||'clamp',
      status:plan.status||'active',paused:plan.paused===true||plan.enabled===false,
      needsReview:plan.needsReview===true||plan.status==='needsReview',excludedDates:[].concat(plan.excludedDates||[],s.excludedDates||[])};
  }
  function validatePlan(plan){
    var p=normalizedPlan(plan),errors=[],warnings=[];
    if(typeof p.id!=='string'||!p.id.trim())errors.push('计划缺少稳定编号。');
    if(typeof p.code!=='string'||!/^(?:(?:sh|sz|bj)[.:]?)?\d{6}$/i.test(p.code.trim()))errors.push('请输入有效的六位产品代码。');
    if(!p.platform||!E?.platforms?.some(x=>x.id===p.platform))errors.push('请选择有效的持有平台。');
    if(!(p.amount>0))errors.push('每次计划金额必须大于零。');
    if(['daily','weekly','monthly'].indexOf(p.type)<0)errors.push('请选择每日、每周或每月计划。');
    if(!validTime(p.time))errors.push('计划时间应为北京时间HH:mm。');
    if(p.type==='weekly'&&(!Number.isInteger(p.weekday)||p.weekday<1||p.weekday>7))errors.push('每周计划需选择星期，周一为1、周日为7。');
    if(p.type==='monthly'&&(!Number.isInteger(p.day)||p.day<1||p.day>31))errors.push('每月计划日期应为1至31。');
    if(['clamp','skip'].indexOf(p.monthEndPolicy)<0)errors.push('月末日期规则应为clamp或skip。');
    if(p.nextDate&&instant(p.nextDate,false)===null)errors.push('下次日期无效。');
    if(p.startDate&&!validDate(p.startDate))errors.push('开始日期无效。');
    if(p.endDate&&!validDate(p.endDate))errors.push('结束日期无效。');
    if(p.startDate&&p.endDate&&p.startDate>p.endDate)errors.push('结束日期不能早于开始日期。');
    if(!p.owner||!E?.owners?.some(x=>x.id===p.owner))errors.push('请选择有效的账户所属人。');
    if(['active','paused','needsReview','cancelled','stopped','draft'].indexOf(p.status)<0)errors.push('计划状态需要核对。');
    if(!p.timeKnown)warnings.push('未填扣款时间，仅按日期提示，具体时点待核。');
    warnings.push('仅按日历与工作日启发式生成计划，未核验完整交易日历，不代表扣款或成交确认。');
    return {valid:errors.length===0,errors:errors,warnings:warnings,normalized:p};
  }
  function active(plan){var p=normalizedPlan(plan);return !p.paused&&!p.needsReview&&p.status==='active';}
  function entryId(planId,date,time){return 'recurring:'+planId+':'+date+':'+time;}
  function occurrences(plan,options){
    options=options||{};
    var checked=validatePlan(plan),p=checked.normalized;
    var result={entries:[],errors:checked.errors.slice(),warnings:checked.warnings.slice(),truncated:false,calendarVerified:false};
    if(!checked.valid||!active(plan))return result;
    var rawFrom=options.from!==undefined?options.from:options.after!==undefined?options.after:options.asOf!==undefined?options.asOf:p.nextDate||p.startDate||Date.now();
    var from=instant(rawFrom,false);
    if(from===null){result.errors.push('查询开始时间无效。');return result;}
    if(options.after!==undefined&&options.from===undefined)from++;
    var anchor=p.nextDate?instant(p.nextDate,false):null;
    var start=p.startDate?instant(p.startDate,false):null;
    if(anchor!==null)from=Math.max(from,anchor);
    if(start!==null)from=Math.max(from,start);
    var to=options.to!==undefined?instant(options.to,true):from+370*DAY;
    if(to===null){result.errors.push('查询结束时间无效。');return result;}
    if(p.endDate)to=Math.min(to,instant(p.endDate,true));
    if(from>to)return result;
    var maximum=Number.isInteger(options.maxOccurrences)?Math.max(1,Math.min(options.maxOccurrences,2000)):400;
    var maximumDays=Number.isInteger(options.maxDays)?Math.max(1,Math.min(options.maxDays,36600)):3660;
    var excluded=new Set();
    [].concat(p.excludedDates,options.holidays||[],options.excludedDates||[]).forEach(function(date){if(validDate(date))excluded.add(date);});
    var date=beijingDate(from),last=beijingDate(to),days=0;
    while(date<=last){
      if(days++>=maximumDays){result.truncated=true;result.warnings.push('日期范围已达上限，请缩短查询窗口。');break;}
      var wd=weekday(date),day=Number(date.slice(8)),scheduled=p.type==='daily'||p.type==='weekly'&&wd===p.weekday||p.type==='monthly'&&(p.monthEndPolicy==='skip'?day===p.day:day===Math.min(p.day,monthDays(date)));
      if(scheduled&&(!p.weekdaysOnly||wd<=5)&&!excluded.has(date)){
        var when=instant(date+'T'+p.time,false);
        if(when>=from&&when<=to){
          if(result.entries.length>=maximum){result.truncated=true;result.warnings.push('计划条目已达上限，请缩短查询窗口。');break;}
          result.entries.push({id:entryId(p.id,date,p.time),planId:p.id,holdingId:p.holdingId,date:date,time:p.time,
            scheduledAt:date+'T'+p.time+':00+08:00',owner:p.owner,platform:p.platform,code:p.code,amount:p.amount,
            status:'planned',calendarVerified:false,calendarStatus:'未核交易日历',executionConfirmed:false});
        }
      }
      date=datePlus(date,1);
    }
    return result;
  }
  function nextOccurrence(plan,options){var found=occurrences(plan,Object.assign({},options||{},{maxOccurrences:1}));return found.entries[0]||null;}
  function dueEntries(plans,asOf,options){
    options=options||{};
    var state=Array.isArray(plans)?null:plans;
    plans=Array.isArray(plans)?plans:state&&Array.isArray(state.recurringPlans)?state.recurringPlans:state&&Array.isArray(state.plans)?state.plans:[];
    var end=instant(asOf===undefined?Date.now():asOf,true);
    var result={entries:[],errors:[],warnings:[],truncated:false,calendarVerified:false};
    if(end===null){result.errors.push('检查到期计划的时间无效。');return result;}
    var seen=new Set(),completed=new Set([].concat(options.completedOccurrenceIds||[],options.confirmedOccurrenceIds||[]));
    if(state&&Array.isArray(state.recurringEntries))state.recurringEntries.forEach(function(e){if(e&&['confirmed','paid','skipped','estimated'].indexOf(e.status)>=0)completed.add(e.id);});
    plans.forEach(function(plan){
      if(!active(plan))return;
      var p=normalizedPlan(plan);
      var from=options.from||p.nextDate||p.startDate||beijingDate(end);
      var anchor=instant(from,false);if(anchor!==null&&anchor>end)return;
      var found=occurrences(plan,Object.assign({},options,{from:from,to:end}));
      found.errors.forEach(function(e){result.errors.push({planId:p.id,message:e});});
      found.warnings.forEach(function(w){if(result.warnings.indexOf(w)<0)result.warnings.push(w);});
      if(found.truncated)result.truncated=true;
      var localCompleted=new Set([].concat(plan.completedOccurrenceIds||[],plan.confirmedOccurrenceIds||[]));
      found.entries.forEach(function(entry){
        if(seen.has(entry.id)||completed.has(entry.id)||localCompleted.has(entry.id))return;
        seen.add(entry.id);result.entries.push(Object.assign({},entry,{status:'pending'}));
      });
    });
    result.entries.sort(function(a,b){return a.scheduledAt.localeCompare(b.scheduledAt)||a.id.localeCompare(b.id);});
    var cap=Number.isInteger(options.maxEntries)?Math.max(1,Math.min(options.maxEntries,5000)):2000;
    if(result.entries.length>cap){result.entries=result.entries.slice(0,cap);result.truncated=true;result.warnings.push('待确认条目已达上限，请分段核对。');}
    return result;
  }

  function buyFailure(holding,message,event){return {holding:holding,event:event||null,duplicate:false,applied:false,error:message,needsReview:true,warnings:[]};}
  function normalizedBuy(event){
    event=event||{};
    if(typeof event.id!=='string'||!event.id.trim())return {error:'成交记录缺少稳定编号。'};
    if(event.status!=='confirmed'||event.type!=='buy')return {error:'只有已确认的买入成交可入账，计划与待确认条目不会增加持仓。'};
    if(!validDate(event.date))return {error:'成交日期无效。'};
    if(event.date>beijingDate(Date.now()))return {error:'未来日期的成交尚不能确认入账。'};
    var amount=numeric(event.amount),quantity=numeric(event.quantity),fee=event.fee===undefined||event.fee===null||event.fee===''?0:numeric(event.fee);
    if(!(amount>0)||!(quantity>0)||fee===null||fee<0)return {error:'请填写实际扣款、确认份额及非负手续费。'};
    var gross=event.feeIncluded===false?amount+fee:amount,net=event.feeIncluded===false?amount:amount-fee;
    if(!(net>0)||!Number.isFinite(gross))return {error:'实际扣款应大于费用，且不得超出计算范围。'};
    var price=event.price===undefined||event.price===null||event.price===''?net/quantity:numeric(event.price);
    if(!(price>0)||!Number.isFinite(quantity*price))return {error:'成交价格或确认份额无效。'};
    var tolerance=Math.max(0.02,net*0.000001);
    if(Math.abs(quantity*price-net)>tolerance)return {error:'成交金额、份额、价格与费用不一致，请以成交确认为准核对。'};
    return {event:Object.assign({},event,{id:event.id.trim(),type:'buy',status:'confirmed',amount:gross,sourceAmount:amount,
      quantity:quantity,price:price,fee:fee,feeIncluded:true,netAmount:net,cashFlow:-gross})};
  }
  function applyConfirmedBuy(holding,event){
    if(!E)return buyFailure(holding,'基础资产引擎未加载。');
    if(!holding||typeof holding!=='object'||!holding.id)return buyFailure(holding,'请先关联工作台已有持仓，不能根据计划自动创建底仓。');
    var normalized=normalizedBuy(event);if(normalized.error)return buyFailure(holding,normalized.error);
    var trade=normalized.event;
    if(trade.holdingId&&trade.holdingId!==holding.id)return buyFailure(holding,'成交关联的持仓编号不一致。',trade);
    if(trade.code&&String(trade.code)!==String(holding.code)||trade.platform&&trade.platform!==holding.platform||trade.owner&&trade.owner!==holding.owner)return buyFailure(holding,'成交与关联持仓的产品、平台或所属人不一致。',trade);
    if(holding.transactions!==undefined&&!Array.isArray(holding.transactions))return buyFailure(holding,'已有交易账本格式待核对，原记录未改动。',trade);
    var transactions=Array.isArray(holding.transactions)?holding.transactions:[];
    var existing=transactions.find(function(t){return t&&t.id===trade.id&&t.status==='confirmed';});
    var ids=Array.isArray(holding.appliedEventIds)?holding.appliedEventIds:[];
    if(existing||ids.indexOf(trade.id)>=0){
      if(existing&&(['date','amount','quantity','fee'].some(function(k){return existing[k]!==trade[k];})||Math.abs(Number(existing.price)-trade.price)>1e-10))return buyFailure(holding,'此成交编号已入账，但内容不同，需要人工核对更正。',trade);
      return {holding:holding,event:existing||trade,duplicate:true,applied:false,error:null,needsReview:false,warnings:[]};
    }
    if(Array.isArray(holding.cashFlows)&&holding.cashFlows.some(function(f){return f&&f.id===trade.id;}))return buyFailure(holding,'现金流已有此成交编号，但持仓入账凭证缺失，请先核对，避免重复增加份额。',trade);
    if(holding.valuationMode==='amount'||numeric(holding.quantity)===null||numeric(holding.quantity)<0)return buyFailure(holding,'原持仓份额未知，请先补充并核对现有份额；不会凭计划金额推算底仓。',trade);
    var distribution=E.distributionSummary(holding);
    if(distribution.pendingCount>0)return buyFailure(holding,'存在尚待核对的分红或再投记录，请先核对后再确认买入。',trade);
    var quantity=E.effectiveQuantity(holding),cost=E.costValue(holding),fees=E.holdingFees(holding),newQuantity=quantity+trade.quantity;
    var allIn=cost+fees.appliedFee+trade.amount;
    if(!Number.isFinite(quantity)||quantity<0||!Number.isFinite(cost)||cost<0||!Number.isFinite(allIn)||!Number.isFinite(newQuantity)||!(newQuantity>0))return buyFailure(holding,'持仓数量或成本超出计算范围。',trade);
    var next=Object.assign({},holding),warnings=[];
    if(!next.ledgerBaseline)next.ledgerBaseline={capturedAt:trade.date,quantity:holding.quantity,effectiveQuantity:quantity,cost:cost,appliedFee:fees.appliedFee,feeMode:holding.feeMode||'legacy',returnBasis:holding.returnBasis||''};
    next.quantity=newQuantity;next.investedCost=allIn;next.totalCost=allIn;next.unitCost=allIn/newQuantity;
    next.valuationMode='shares';next.feeMode='included';next.previousPriceKnown=false;
    if(Array.isArray(holding.distributions))next.distributions=holding.distributions.map(function(d){
      if(!d||typeof d!=='object')return d;
      var mode=d.mode||d.dividendMode||holding.dividendMode||'cash';
      return mode==='reinvest'&&d.includedInCurrentQuantity===false?Object.assign({},d,{includedInCurrentQuantity:true}):d;
    });
    var index=transactions.findIndex(function(t){return t&&t.id===trade.id;});
    next.transactions=transactions.slice();if(index>=0)next.transactions[index]=trade;else next.transactions.push(trade);
    next.appliedEventIds=ids.indexOf(trade.id)>=0?ids.slice():ids.concat(trade.id);
    if(Array.isArray(holding.cashFlows))next.cashFlows=holding.cashFlows.concat({id:trade.id,date:trade.date,amount:trade.cashFlow,status:'confirmed',type:'buy'});
    var knownEmptyOrigin=holding.historyStartsFromZero===true&&quantity===0&&cost===0&&distribution.cashReceived===0&&transactions.length===0;
    var complete=holding.cashFlowHistoryComplete===true||knownEmptyOrigin;
    next.cashFlowHistoryComplete=complete;
    next.transactionHistoryRequiresReview=!complete;
    if(knownEmptyOrigin&&!validDate(next.firstPurchaseDate))next.firstPurchaseDate=trade.date;
    if(quantity>0||transactions.some(function(t){return t&&t.type==='buy'&&t.status==='confirmed';}))next.singlePurchase=false;
    else if(knownEmptyOrigin)next.singlePurchase=true;
    next.returnBasis=complete?'cashflows':'incomplete';
    if(Number.isInteger(holding.purchaseCount)&&holding.purchaseCount>=0)next.purchaseCount=holding.purchaseCount+1;
    if(!complete)warnings.push('本次已确认入账，但原始历史现金流仍不完整，未自动计算精确年化。');
    if(fees.mode==='estimate'&&fees.appliedFee>0){next.costBasisNeedsReview=true;warnings.push('旧成本含估算费用，已保留其口径，仍需账单核对。');}
    if(!(numeric(holding.price)>0)||!validDate(holding.navDate)||holding.navDate<trade.date){
      next.price=trade.price;next.navDate=trade.date;next.priceSource='confirmed-transaction';next.valuationNeedsReview=true;
      warnings.push('最近确认成交价暂作估值参考，尚非最新行情。');
    }
    return {holding:next,event:trade,duplicate:false,applied:true,error:null,needsReview:!complete,warnings:warnings};
  }

  function xirr(flows){
    var result={available:false,rate:null,roots:[],reason:'',iterations:0,method:'xirr'};
    if(!Array.isArray(flows)||flows.length<2){result.reason='至少需要两笔有日期的现金流。';return result;}
    if(flows.length>5000){result.reason='现金流条数超过核算上限，请分段核对。';return result;}
    var grouped=new Map();
    for(var i=0;i<flows.length;i++){
      var flow=flows[i],amount=flow&&numeric(flow.amount);
      if(!flow||!validDate(flow.date)||amount===null){result.reason='现金流日期或金额无效。';return result;}
      grouped.set(flow.date,(grouped.get(flow.date)||0)+amount);
    }
    var rows=Array.from(grouped,function(pair){return {date:pair[0],amount:pair[1]};}).sort(function(a,b){return a.date.localeCompare(b.date);}).filter(function(f){return Math.abs(f.amount)>1e-12;});
    if(rows.length<2||!rows.some(function(f){return f.amount<0;})||!rows.some(function(f){return f.amount>0;})){result.reason='现金流需同时包含投入与回收，才能求解XIRR。';return result;}
    var first=Date.parse(rows[0].date+'T00:00:00Z');
    rows.forEach(function(f){f.years=(Date.parse(f.date+'T00:00:00Z')-first)/(365*DAY);});
    if(!(rows[rows.length-1].years>0)){result.reason='同一天的现金流不能年化。';return result;}
    var scale=Math.max.apply(null,rows.map(function(f){return Math.abs(f.amount);}));
    rows.forEach(function(f){f.amount/=scale;});
    function npv(y){
      var exponents=rows.map(function(f){return Math.log(Math.abs(f.amount))-f.years*y;});
      var max=Math.max.apply(null,exponents),sum=0;
      for(var j=0;j<rows.length;j++)sum+=(rows[j].amount>0?1:-1)*Math.exp(exponents[j]-max);
      return sum;
    }
    var low=-18.420680743952367,high=18.420680743952367,steps=2048,lastY=low,last=npv(low),ys=[];
    function add(y){if(!ys.some(function(v){return Math.abs(v-y)<1e-7;}))ys.push(y);}
    for(i=1;i<=steps;i++){
      var y=low+(high-low)*i/steps,value=npv(y);
      if(Math.abs(value)<1e-12)add(y);
      if(last*value<0){
        var a=lastY,b=y,fa=last;
        for(var iteration=0;iteration<100;iteration++){
          var mid=(a+b)/2,fm=npv(mid);result.iterations++;
          if(Math.abs(fm)<1e-13||b-a<1e-12){a=b=mid;break;}
          if(fa*fm<=0)b=mid;else{a=mid;fa=fm;}
        }
        add((a+b)/2);
      }
      lastY=y;last=value;
    }
    result.roots=ys.map(function(y){return Math.expm1(y);}).filter(Number.isFinite).sort(function(a,b){return a-b;});
    if(result.roots.length!==1){result.reason=result.roots.length>1?'现金流存在多个收益率根，结果不唯一，需人工核对。':'未能在有界范围内求得收益率，需核对现金流水。';return result;}
    var signChanges=0;
    for(i=1;i<rows.length;i++)if(rows[i].amount*rows[i-1].amount<0)signChanges++;
    if(signChanges>1){result.reason='现金流多次变号，候选收益率的唯一性未确认，需人工核对。';return result;}
    result.available=true;result.rate=result.roots[0];return result;
  }

  function holdingPerformance(holding,options){
    holding=holding||{};options=options||{};
    var asOf=options.asOf||holding.navDate||beijingDate(Date.now());
    var value=E?E.marketValue(holding):null,cost=E?E.costValue(holding):null;
    var fees=E?E.holdingFees(holding).appliedFee:0,cash=E?E.distributionSummary(holding).cashReceived:0;
    var result={firstDate:null,days:null,asOf:asOf,marketValue:value,investedCost:cost,profit:E?E.profit(holding):null,
      holdingReturn:cost+fees>0?(value+cash-cost-fees)/(cost+fees):null,simpleAnnualized:null,compoundAnnualized:null,
      annualized:null,xirr:null,method:'unavailable',available:false,ledgerComplete:holding.cashFlowHistoryComplete===true,
      cashFlowCount:0,reason:'',warnings:[]};
    if(!E||!validDate(asOf)||!Number.isFinite(value)||value<0){result.reason='估值日期或持仓金额待核对。';return result;}
    var manualFirst=[holding.firstPurchaseDate,holding.startDate,holding.purchaseDate].filter(validDate).sort()[0];
    if(manualFirst){result.firstDate=manualFirst;result.days=(Date.parse(asOf+'T00:00:00Z')-Date.parse(manualFirst+'T00:00:00Z'))/DAY;}
    var transactions=Array.isArray(holding.transactions)?holding.transactions.filter(function(t){return t&&t.status==='confirmed';}):[];
    var hasMultipleBuys=transactions.filter(function(t){return t.type==='buy';}).length>1;
    var single=(holding.singlePurchase===true||holding.returnBasis==='single'||holding.historyMode==='single'||holding.purchaseCount===1)&&!hasMultipleBuys&&holding.transactionHistoryRequiresReview!==true&&holding.hasCashFlows!==true&&holding.externalCashFlow!==true&&holding.hasExternalFlows!==true;
    if(!result.ledgerComplete){
      if(!single){result.reason='持有期间可能存在多次投入，历史现金流未完整，暂不计算年化。';return result;}
      var historical=E.historicalReturn({principal:cost+fees,amount:value,cashDistributions:cash,startDate:manualFirst||'',valuationDate:asOf,holdingDays:holding.holdingDays,holdingPeriodMode:holding.holdingPeriodMode},{asOf:asOf});
      result.method='single';result.firstDate=manualFirst||null;result.days=historical.days;result.available=historical.available;
      result.simpleAnnualized=historical.simpleAnnualized;result.compoundAnnualized=historical.compoundAnnualized;result.annualized=historical.compoundAnnualized;result.reason=historical.reason;
      if(cash>0)result.warnings.push('单次投入的现金红利按期末合并近似，不代表逐笔现金流XIRR。');
      return result;
    }
    var flows=[],seen=new Map(),explicit=Array.isArray(holding.cashFlows);
    var source=explicit?holding.cashFlows:transactions;
    for(var i=0;i<source.length;i++){
      var t=source[i];if(!t||t.status&&t.status!=='confirmed')continue;
      var amount=explicit?numeric(t.amount):t.type==='buy'?numeric(t.cashFlow):numeric(t.cashFlow);
      if(!validDate(t.date)||amount===null){result.reason='确认交易的现金流日期或实际扣款不完整。';return result;}
      if(t.type==='terminal'||t.type==='valuation'){result.reason='现金流账本应仅记录实际资金进出，期末市值由引擎计入一次。';return result;}
      if(t.id&&seen.has(t.id)){
        var previous=seen.get(t.id);
        if(previous.date!==t.date||previous.amount!==amount){result.reason='同一现金流编号存在不同内容，需先核对。';return result;}
        continue;
      }
      if(t.id)seen.set(t.id,{date:t.date,amount:amount});
      if(t.date>asOf){result.reason='估值日期早于已确认现金流，请先更新持仓估值。';return result;}
      flows.push({id:t.id,date:t.date,amount:amount});
    }
    if(!explicit){
      var distribution=E.distributionSummary(holding),legacy=holding.distributionsReplaceLegacy===true?0:Math.max(0,numeric(holding.dividend)||0),covered=0;
      if(distribution.pendingCount){result.reason='存在尚待核对的分红或再投记录，暂不核算完整现金流年化。';return result;}
      var ledger=Array.isArray(holding.distributions)?holding.distributions:[],dividendIds=new Set();
      for(i=0;i<ledger.length;i++){
        var d=ledger[i];if(!d||d.id&&dividendIds.has(d.id))continue;if(d.id)dividendIds.add(d.id);
        var mode=d.mode||d.dividendMode||holding.dividendMode||'cash';if(mode!=='cash')continue;
        var net=numeric(d.amount)-(numeric(d.fee)||0);
        if(!validDate(d.date)||!Number.isFinite(net)||net<0||d.date>asOf){result.reason='现金红利明细日期或金额不完整。';return result;}
        flows.push({id:d.id,date:d.date,amount:net});
        if(d.includedInLegacyDividend===true)covered+=net;
      }
      if(Math.abs(legacy-covered)>.01){result.reason='旧现金分红累计缺少逐笔日期，无法核算完整XIRR。';return result;}
    }
    var outflows=flows.filter(function(f){return f.amount<0;});
    if(!outflows.length){result.reason='完整账本中尚无有效投入现金流。';return result;}
    var first=outflows.map(function(f){return f.date;}).sort()[0];
    result.firstDate=first;result.days=(Date.parse(asOf+'T00:00:00Z')-Date.parse(first+'T00:00:00Z'))/DAY;
    if(!(result.days>0)){result.reason='至少持有一天后才可计算现金流年化。';return result;}
    var withTerminal=flows.concat({date:asOf,amount:value});
    var solved=xirr(withTerminal);result.method='xirr';result.cashFlowCount=withTerminal.length;result.xirr=solved;
    result.available=solved.available;result.annualized=solved.rate;result.reason=solved.reason;
    if(result.days<30)result.warnings.push('持有期较短，年化数值可能明显放大。');
    return result;
  }

  return {validatePlan:validatePlan,occurrences:occurrences,nextOccurrence:nextOccurrence,dueEntries:dueEntries,
    occurrenceId:entryId,applyConfirmedBuy:applyConfirmedBuy,xirr:xirr,holdingPerformance:holdingPerformance,
    timeZone:'Asia/Shanghai',calendarVerified:false};
});
