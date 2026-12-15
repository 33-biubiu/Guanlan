(function(root){
  'use strict';
  let C,filter='all',pendingLimit=100;
  const R=()=>root.RecurringEngine,E=()=>root.Engine,W=()=>C.WB;
  const esc=v=>W().escape(v),money=v=>W().money(v),num=v=>W().privacy?'••••':W().num(v);
  const ownerLabel=id=>E().owners.find(x=>x.id===id)?.label||id||'未指定';
  const platformLabel=id=>E().platforms.find(x=>x.id===id)?.label||id||'未指定';
  const entryTime=record=>W().entryTime?.(record)||'';
  const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'});
  const stamp=()=>new Date().toISOString();
  const q=s=>document.querySelector(s);
  const label=p=>p.frequency==='weekly'?`每周${['','一','二','三','四','五','六','日'][p.weekday||1]}`:p.frequency==='monthly'?`每月${p.day||1}日`:'每日（工作日计划）';
  const uid=()=>`plan-local-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
  function init(context){
    C=context;
    if(!R())return;
    const state=W().state;
    if(!Array.isArray(state.recurringPlans))state.recurringPlans=[];
    if(!Array.isArray(state.recurringEntries))state.recurringEntries=[];
    if(!state.recurringPlans.length)return;
    const linked=linkExactPlans(),generated=generateDue();
    if(linked||generated)C.save();
  }
  function linkExactPlans(){
    let changed=false;
    for(const p of W().state.recurringPlans||[]){
      const candidates=eligible(p);
      if(p.holdingId&&candidates.some(h=>h.id===p.holdingId))continue;
      if(p.holdingId){delete p.holdingId;changed=true;}
      if(candidates.length===1){p.holdingId=candidates[0].id;changed=true;}
    }
    return changed;
  }
  function normalizeCode(value){const match=String(value||'').toLowerCase().match(/^(?:(?:sh|sz|bj)[.:]?)?(\d{6})(?:[.:](?:sh|sz|bj))?$/);return match?match[1]:String(value||'');}
  const timed=p=>root.AutoDebit?.timed(p)||p;
  const nextFor=p=>R().nextOccurrence(timed(p),{after:stamp()});
  function generateDue(){
    if(!R())return false;
    const entries=W().state.recurringEntries||(W().state.recurringEntries=[]),seen=new Set(entries.map(e=>e.planId+'|'+e.date));let changed=false;
    const due=R().dueEntries((W().state.recurringPlans||[]).map(p=>{
      const row=timed(p);
      return row.autoRevision&&(!row.nextDate||Date.parse(row.autoRevision)>Date.parse(row.nextDate+'T00:00:00+08:00'))?{...row,nextDate:row.autoRevision}:row;
    }),stamp());
    for(const e of due.entries||[]){if(!seen.has(e.planId+'|'+e.date)){entries.push({...e,createdAt:stamp()});seen.add(e.planId+'|'+e.date);changed=true;}}
    return changed;
  }
  function associated(h){return (W().state.recurringPlans||[]).filter(p=>p.holdingId===h.id||(p.code&&normalizeCode(h.code)===p.code&&h.owner===p.owner&&h.platform===p.platform));}
  function reserveCard(reserve,auto){
    if(!reserve?.available||!reserve.accounts.length)return '';
    const groups=new Map();
    for(const a of reserve.accounts)for(const d of a.details){
      const account=auto?.get(d.planId)?.account;
      const key=JSON.stringify([a.owner,account?.id||'',account?'':a.platform,account?'':d.paymentSourceLabel]);
      if(!groups.has(key))groups.set(key,{owner:a.owner,account,platforms:new Set(),paymentSourceLabel:account?.label||d.paymentSourceLabel+' · 待匹配',dailyAmount:0,weeklyAmount:0,monthlyUpcomingAmount:0,upcomingWeekAmount:0});
      const b=groups.get(key);b.platforms.add(a.platform);
      b.upcomingWeekAmount+=d.upcomingWeekAmount;
      if(d.frequency==='daily')b.dailyAmount+=d.amount;
      if(d.frequency==='weekly')b.weeklyAmount+=d.amount;
      if(d.frequency==='monthly')b.monthlyUpcomingAmount+=d.upcomingWeekAmount;
    }
    const rows=[...groups.values()].map(a=>{
      const matches=a.account?[a.account]:[];
      const balance=matches.reduce((sum,h)=>sum+Math.round((h.balance??E().marketValue(h))*100),0);
      const after=balance-Math.round(a.upcomingWeekAmount*100);
      const outlook=!matches.length?'—':W().privacy?'••••••':`${after<0?'短缺':'剩余'} ${money(Math.abs(after)/100)}`;
      const schedule=[
        a.dailyAmount?`每个工作日 ${money(a.dailyAmount)}`:'',
        a.weeklyAmount?`每周固定 ${money(a.weeklyAmount)}`:'',
        a.monthlyUpcomingAmount?`下周月度扣款 ${money(a.monthlyUpcomingAmount)}`:''
      ].filter(Boolean).join('<br>');
      return `<tr><td><strong>${esc(ownerLabel(a.owner))} · ${esc([...a.platforms].map(platformLabel).join(" / "))}</strong></td><td>${W().privacy?"已隐藏":esc(a.paymentSourceLabel)}</td><td>${schedule}</td>
        <td class="num-cell"><strong>${money(a.upcomingWeekAmount)}</strong></td>
        <td class="num-cell">${matches.length?money(balance/100):'未登记'}</td><td class="num-cell">${outlook}</td></tr>`;
    }).join('');
    return `<section class="card"><div class="card-head"><div><h2 class="card-title">每周需要准备多少钱</h2><p class="card-subtitle">下一完整周 ${esc(reserve.nextWeekStart)} 至 ${esc(reserve.weekEnd)}</p></div></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>账户</th><th>钱预留在哪里／扣款来源</th><th>定投安排</th><th class="num-cell">下周预留</th><th class="num-cell">扣款账户余额</th><th class="num-cell">扣除下周预算后</th></tr></thead>
      <tbody>${rows}</tbody><tfoot><tr><td colspan="3">合计应准备</td><td class="num-cell"><strong>${money(reserve.totalUpcomingWeekAmount)}</strong></td><td colspan="2"></td></tr></tfoot></table></div>
      <div class="card-body"><p class="muted">下周预留按计划日期估算，暂停和待核计划不计入，节假日以实际扣款为准。同一扣款账户的计划合并计算，余额采用绑定账户的账面金额。待匹配项只算预算，不扣余额。</p></div></section>`;
  }
  function paidCard(plans){
    const rows=(W().state.recurringEntries||[]).filter(e=>e.status==='paid'||e.status==='confirmed').sort((a,b)=>(b.payment?.date||b.actual?.date||b.date).localeCompare(a.payment?.date||a.actual?.date||a.date));
    if(!rows.length)return '';
    return `<section class="card"><div class="card-head"><div><h2 class="card-title">已买入记录</h2><p class="card-subtitle">份额不用填写；核实自动预记不会重复扣款或增加持仓</p></div></div><div class="table-wrap"><table class="data-table"><thead><tr><th>买入日期</th><th>所属人／基金</th><th>金额</th><th>扣款来源</th><th>状态</th></tr></thead><tbody>${rows.slice(0,100).map(e=>{const p=plans.find(p=>p.id===e.planId),payment=e.payment||e.actual||{};return `<tr><td>${esc(payment.date||e.date)}</td><td>${esc(ownerLabel(p?.owner||e.owner))} · ${esc(p?.name||e.code||e.planId)}${entryTime(e)}</td><td>${money(payment.amount??e.amount)}</td><td>${W().privacy?"已隐藏":esc(payment.paymentAccount||root.RecurringPayments?.sourceLabel(p)||'未指定扣款账户')}</td><td><span class="badge positive">已买入</span><div class="asset-code">${e.status==='paid'?'账户估值待同步':'已同步成交明细'}</div></td></tr>`;}).join('')}</tbody></table></div></section>`;
  }
  function render(){
    if(!R())return '<div class="notice warning">定投模块未加载。</div>';
    const plans=W().state.recurringPlans||[],active=plans.filter(p=>p.status==='active'),visible=plans.filter(p=>filter==='all'||p.owner===filter);
    const auto=new Map((root.AutoDebit?.rows(W().state)||[]).map(r=>[r.plan.id,r]));
    const reserve=root.RecurringReserve?.summary(plans,{asOf:today()});
    const next=active.map(plan=>({plan,next:nextFor(plan)})).filter(x=>x.next).sort((a,b)=>a.next.scheduledAt.localeCompare(b.next.scheduledAt));
    const pending=(W().state.recurringEntries||[]).filter(e=>e.status==='pending'),daily=active.filter(p=>p.frequency==='daily').reduce((n,p)=>n+p.amount,0),weekly=active.filter(p=>p.frequency==='weekly').reduce((n,p)=>n+p.amount,0);
    return `<div class="kpi-grid"><section class="kpi-card"><span class="kpi-label">定投计划</span><strong class="kpi-value">${plans.length} 项</strong><p>${active.length} 项进行中 · ${plans.filter(p=>p.status==='needsReview').length} 项待核</p></section><section class="kpi-card"><span class="kpi-label">每日计划投入</span><strong class="kpi-value">${money(daily)}</strong><p>按工作日生成，不认定已扣款</p></section><section class="kpi-card"><span class="kpi-label">每周预留合计</span><strong class="kpi-value">${money(reserve?.totalNormalWeekAmount??daily*5+weekly)}</strong><p>每日计划按5个工作日，加上每周固定扣款</p></section><section class="kpi-card"><span class="kpi-label">待确认记录</span><strong class="kpi-value">${pending.length} 笔</strong><p>未计入正式持仓与家庭资产</p></section></div>
    ${reserveCard(reserve,auto)}<div class="notice info"><div><strong>计划关联已有持仓，不新建底仓。</strong><p>按所属人、平台和产品代码匹配。未关联的计划请先点「关联已有持仓」，再到「扣款设置」选账户。早于启用时间的记录保留原样。</p></div></div>
    <section class="card"><div class="card-head"><div><h2 class="card-title">定投计划与原有持仓</h2><p class="card-subtitle">按北京时间排期，预记后仍需核实实际成交。</p></div><div class="form-actions"><button class="btn primary small" data-action="plan-new">新增计划</button><button class="btn secondary small" data-action="plan-generate">按当前时间核对计划</button><button class="btn ghost small" data-action="plan-export">导出计划与记录</button></div></div><div class="chips">${['all',...E().owners.map(x=>x.id)].map(owner=>`<button class="chip ${filter===owner?'active':''}" data-action="plan-filter" data-owner="${esc(owner)}">${owner==='all'?'全部所属人':esc(ownerLabel(owner))}</button>`).join('')}</div><div class="table-wrap"><table class="data-table"><thead><tr><th>所属人／平台</th><th>产品名／代码</th><th>计划金额与频次</th><th>下次计划日期</th><th>已有持仓关联</th><th>状态</th><th></th></tr></thead><tbody>${visible.map(p=>{
      const h=(W().state.holdings||[]).find(h=>h.id===p.holdingId),n=p.status==='active'?nextFor(p):null,a=auto.get(p.id);
      return `<tr><td>${esc(ownerLabel(p.owner))}<div class="asset-code">${esc(platformLabel(p.platform))}</div><div class="asset-code">扣款：${W().privacy?"已隐藏":esc(a?.account?.label||root.RecurringPayments?.sourceLabel(p)||'未指定扣款账户')}</div></td><td class="name-cell"><strong>${esc(p.name)}</strong>${entryTime(p)}<div class="asset-code">${esc(p.code||'代码待核')} · ${p.dividendMode==='reinvest'?'红利再投':'现金分红'}</div></td><td>${money(p.amount)}<div class="asset-code">${esc(label(p))}${n?' '+esc(n.time):''}</div></td><td>${esc(n?.date||'—')}<div class="asset-code">${esc(a?.reason||(a?.enabled?'自动预记':a?'手动记账':'暂停排期'))}</div></td><td>${h?`<span class="badge positive">已关联</span><div class="asset-code">${esc(h.name)}</div>`:'<span class="badge warning">需关联原有持仓</span>'}<button class="btn ghost small" data-action="plan-link" data-id="${esc(p.id)}">${h?'核对关联':'关联已有持仓'}</button></td><td><span class="badge ${p.status==='active'?'positive':p.status==='paused'?'neutral':'warning'}">${p.status==='active'?'进行中':p.status==='paused'?'已暂停':'待核'}</span></td><td><button class="btn ghost small" data-action="plan-edit" data-id="${esc(p.id)}">编辑</button><button class="btn ghost small" data-action="plan-toggle" data-id="${esc(p.id)}">${p.status==='active'?'暂停':p.status==='needsReview'?'保持待核':'恢复'}</button></td></tr>`;
    }).join('')||'<tr><td colspan="7">暂无计划。点击「新增计划」开始设置。</td></tr>'}</tbody></table></div></section>
    <section class="card" id="au-attention"><div class="card-head"><div><h2 class="card-title">已到计划日 · 待确认</h2><p class="card-subtitle">已在余额中体现的旧记录请选「仅登记已买入」，尚未入账才选「扣款并更新持仓」。</p></div></div><div class="table-wrap"><table class="data-table"><thead><tr><th>计划日期</th><th>所属人／产品</th><th>计划金额</th><th>状态</th><th></th></tr></thead><tbody>${pending.slice().sort((a,b)=>Number(!!b.autoReason)-Number(!!a.autoReason)||b.date.localeCompare(a.date)).slice(0,pendingLimit).map(e=>{const p=plans.find(p=>p.id===e.planId);return `<tr><td>${esc(e.date)} ${esc(e.time||'')}</td><td>${esc(ownerLabel(e.owner||p?.owner))} · ${esc(p?.name||e.planId)}${entryTime(e)}<div class="asset-code">${W().privacy?"已隐藏":esc(auto.get(e.planId)?.account?.label||root.RecurringPayments?.sourceLabel(p)||'')}</div></td><td>${money(e.amount)}</td><td>${esc(e.autoReason||'待确认是否已买入')}</td><td><button class="btn secondary small" data-action="flow-recurring" data-id="${esc(e.id)}">扣款并更新持仓</button><button class="btn ghost small" data-action="plan-confirm" data-id="${esc(e.id)}">仅登记已买入</button><button class="btn ghost small" data-action="plan-skip" data-id="${esc(e.id)}">未扣／跳过</button></td></tr>`;}).join('')||'<tr><td colspan="5">暂无到期未核记录；后续按计划日自动生成。</td></tr>'}</tbody></table></div>${pending.length>pendingLimit?`<button class="btn secondary small" data-action="plan-more">查看更多 · 还有 ${pending.length-pendingLimit} 笔</button>`:''}</section>
    ${paidCard(plans)}<section class="card"><div class="card-head"><div><h2 class="card-title">各计划下次扣款 · 最早十项</h2><p class="card-subtitle">仅按工作日规则排期；基金开放日、境内外休市及平台顺延需以实际扣款为准</p></div></div><div class="plan-calendar">${next.slice(0,10).map(({plan:p,next:n})=>`<article><span class="badge neutral">${esc(n.date)} ${esc(n.time||'')}</span><strong>${esc(ownerLabel(p.owner))} · ${esc(p.name)}</strong><span>${money(p.amount)} · ${esc(platformLabel(p.platform))}</span></article>`).join('')}</div></section>`;
  }
  function eligible(p){
    return (W().state.holdings||[]).filter(h=>h.id&&h.owner===p.owner&&h.platform===p.platform&&
      p.code&&normalizeCode(h.code)===normalizeCode(p.code)&&h.category!=='cash');
  }
  function linkForm(id){
    const p=W().state.recurringPlans.find(p=>p.id===id);if(!p)return;
    const rows=eligible(p);
    C.modal('关联原有持仓',`<form id="plan-link-form" data-id="${esc(id)}"><p><strong>${esc(ownerLabel(p.owner))} · ${esc(platformLabel(p.platform))} · ${esc(p.name)}（${esc(p.code||'代码待核')}）</strong>${entryTime(p)}</p><label class="field"><span>选择已有持仓</span><select class="select" name="holdingId" required><option value="">请选择，不会新建仓位</option>${rows.map(h=>`<option value="${esc(h.id)}" ${p.holdingId===h.id?'selected':''}>${esc(h.name)} / ${esc(h.code)} / ${esc(ownerLabel(h.owner))}</option>`).join('')}</select></label><p class="muted">仅显示同一成员、同一平台、同一产品代码的持仓。关联后保留全部持仓资料。</p><p id="plan-error" class="form-error"></p></form>`,`<button class="btn secondary" data-action="close-modal">取消</button><button class="btn primary" type="submit" form="plan-link-form">关联这笔已有持仓</button>`);
  }
  function planForm(id,holdingId){
    const existing=id&&W().state.recurringPlans.find(p=>p.id===id),h=holdingId&&(W().state.holdings||[]).find(h=>h.id===holdingId);
    const p=existing||{id:'',name:h?.name||'',code:normalizeCode(h?.code),owner:h?.owner||'',platform:h?.platform||'',holdingId:h?.id||'',amount:'',frequency:'weekly',weekday:1,nextDate:today(),nextTime:'',status:'active',dividendMode:h?.dividendMode||'cash'};
    C.modal(existing?'编辑定投计划':'为已有持仓设置定投',`<form id="plan-form" data-id="${esc(p.id)}"><input type="hidden" name="holdingId" value="${esc(p.holdingId||'')}"><div class="form-grid"><label class="field"><span>所属人</span><select class="select" name="owner" required><option value="">请选择所属人</option>${E().owners.map(x=>`<option value="${esc(x.id)}" ${p.owner===x.id?'selected':''}>${esc(x.label)}</option>`).join('')}</select></label><label class="field"><span>持有平台</span><select class="select" name="platform" required>${E().platformOptions(p.platform||'')}</select></label><label class="field"><span>产品名称</span><input class="input" name="name" value="${esc(p.name)}" required>${existing?entryTime(existing):''}</label><label class="field"><span>产品代码（六位数字）</span><input class="input" name="code" value="${esc(p.code)}" maxlength="6" pattern="[0-9]{6}" required></label><label class="field"><span>每次计划金额（元）</span><input class="input" name="amount" inputmode="decimal" value="${esc(p.amount)}" required></label><label class="field"><span>频次</span><select class="select" name="frequency"><option value="daily" ${p.frequency==='daily'?'selected':''}>每日，按工作日排期</option><option value="weekly" ${p.frequency==='weekly'?'selected':''}>每周</option><option value="monthly" ${p.frequency==='monthly'?'selected':''}>每月</option></select></label><label class="field"><span>每周星期几</span><select class="select" name="weekday">${[1,2,3,4,5,6,7].map(d=>`<option value="${d}" ${p.weekday===d?'selected':''}>星期${['','一','二','三','四','五','六','日'][d]}</option>`).join('')}</select></label><label class="field"><span>每月日期</span><input class="input" type="number" min="1" max="31" name="day" value="${p.day||1}"></label><label class="field"><span>下次／起始计划日期</span><input class="input" type="date" name="nextDate" value="${esc(p.nextDate)}" required></label><label class="field"><span>扣款时间（北京时间，缺省 15:00）</span><input class="input" type="time" name="nextTime" value="${esc(p.nextTime||'')}"></label><label class="field"><span>状态</span><select class="select" name="status"><option value="active" ${p.status==='active'?'selected':''}>进行中</option><option value="paused" ${p.status==='paused'?'selected':''}>暂停</option><option value="needsReview" ${p.status==='needsReview'?'selected':''}>待核，不计入执行计划</option></select></label><label class="field"><span>扣款来源备注（选填，仅供核对）</span><input class="input" name="paymentAccount" value="${esc(p.paymentAccount||'')}"></label></div><label class="check-row"><input type="checkbox" name="reinvest" ${p.dividendMode==='reinvest'?'checked':''}><span>红利再投</span></label><p class="muted">修改只影响今后排期。可在「扣款设置」指定来源。未填写备注时可匹配同一成员、同一平台唯一的定投储备账户。</p><p class="form-error" id="plan-error"></p></form>`,`<button class="btn secondary" data-action="close-modal">取消</button><button class="btn primary" type="submit" form="plan-form">保存计划</button>`,true);
  }
  function confirmForm(id){
    const entry=W().state.recurringEntries.find(e=>e.id===id),p=entry&&W().state.recurringPlans.find(p=>p.id===entry.planId);
    if(!entry||entry.status!=='pending'||!p)return;
    const source=root.AutoDebit?.rows(W().state).find(r=>r.plan.id===p.id)?.account?.label||root.RecurringPayments?.sourceLabel(p)||'未指定扣款账户';
    C.modal('确认这笔已买入',`<form id="plan-confirm-form" data-id="${esc(id)}"><p>${esc(ownerLabel(p.owner))} · ${esc(platformLabel(p.platform))} · ${esc(p.name)}${entryTime(entry)}</p><div class="form-grid"><label class="field"><span>买入／扣款日期</span><input class="input" type="date" name="date" value="${esc(entry.date)}" max="${today()}" required></label><label class="field"><span>本次已买入金额（元）</span><input class="input" name="amount" inputmode="decimal" value="${entry.amount}" required></label></div><p><strong>扣款来源：${esc(source)}</strong></p><p class="muted">不用填写份额、净值或手续费。这里只登记已买入事实，原有持仓金额保留，不重复加一笔资金。</p><p class="form-error" id="plan-error"></p></form>`,`<button class="btn secondary" data-action="close-modal">取消</button><button class="btn primary" type="submit" form="plan-confirm-form">仅登记已买入</button>`);
  }
  function handleAction(name,el){
    if(!name.startsWith('plan-')&&name!=='holding-period')return false;
    if(W().privacy){C.toast('请先显示金额，再管理计划和交易。');return true;}
    const id=el?.dataset.id;
    if(name==='plan-more'){pendingLimit+=100;C.shell();}
    if(name==='plan-new')planForm(undefined,el?.dataset.holdingId);
    if(name==='plan-edit')planForm(id);
    if(name==='plan-link')linkForm(id);
    if(name==='plan-filter'){filter=el.dataset.owner;C.shell();}
    if(name==='plan-generate'){if(!root.AutoDebit){if(generateDue())C.save();}else C.syncAuto?.();C.shell();C.toast('已核对到期计划，预记仍需按账单核实。');}
    if(name==='plan-toggle'){const p=W().state.recurringPlans.find(p=>p.id===id);if(p&&p.status!=='needsReview'){p.status=p.status==='active'?'paused':'active';p.autoRevision=stamp();if(C.save())C.syncAuto?.();C.shell();}else C.toast('请先核对计划并在编辑时设置为进行中。');}
    if(name==='plan-confirm')confirmForm(id);
    if(name==='plan-skip'){const e=W().state.recurringEntries.find(e=>e.id===id);if(e?.status==='pending'){e.status='skipped';e.updatedAt=stamp();C.save();C.shell();}}
    if(name==='plan-export')C.download('观澜-定投计划与记录.json',JSON.stringify({exportedAt:stamp(),plans:W().state.recurringPlans,autoDebits:W().state.autoDebits,entries:W().state.recurringEntries},null,2),'application/json');
    if(name==='holding-period')performance(id);
    return true;
  }
  function handleSubmit(form,data){
    if(!['plan-form','plan-link-form','plan-confirm-form'].includes(form.id))return false;
    const fail=message=>{q('#plan-error').textContent=message;return true;};
    if(form.id==='plan-form'){
      const old=W().state.recurringPlans.find(p=>p.id===form.dataset.id),p={...old,...data,id:old?.id||uid(),amount:Number(data.amount),weekday:Number(data.weekday),day:Number(data.day),dividendMode:data.reinvest==='on'?'reinvest':'cash'};
      p.autoRevision=stamp();p.needsReview=p.status==='needsReview';
      delete p.reinvest;if(!p.name?.trim()||!Number.isSafeInteger(Math.round(p.amount*100))||Math.abs(Math.round(p.amount*100)/100-p.amount)>1e-8||!Number.isFinite(p.amount)||!(p.amount>0)||!/^\d{4}-\d{2}-\d{2}$/.test(p.nextDate)||!/^\d{6}$/.test(p.code))return fail('请检查产品、金额、代码与计划日期。金额最多两位小数。');
      const check=R().validatePlan(timed(p));if(!check.valid)return fail(check.errors[0]);
      if(old&&(old.owner!==p.owner||old.platform!==p.platform||old.code!==p.code))delete p.holdingId;
      if(old&&(old.nextDate!==p.nextDate||old.nextTime!==p.nextTime||old.frequency!==p.frequency||old.weekday!==p.weekday||old.day!==p.day))p.revisions=[...(old.revisions||[]),{changedAt:stamp(),nextDate:old.nextDate,nextTime:old.nextTime,frequency:old.frequency,amount:old.amount}];
      W().state.recurringPlans=W().state.recurringPlans.filter(x=>x.id!==p.id).concat(p);linkExactPlans();generateDue();if(C.save()===false)return fail('本机未能保存，请先核对存储。');C.closeModal();C.syncAuto?.();C.shell();C.toast('已保存。请在「扣款设置」核对来源账户。');return true;
    }
    if(form.id==='plan-link-form'){
      const p=W().state.recurringPlans.find(p=>p.id===form.dataset.id),h=p&&eligible(p).find(h=>h.id===data.holdingId);if(!h)return fail('请选择同一成员、同一平台、同一产品代码的已有持仓。');
      p.holdingId=h.id;
      C.save();C.closeModal();C.syncAuto?.();C.shell();C.toast('已关联原有持仓，成本、份额和金额保留。');return true;
    }
    if(data.quantity===undefined&&data.price===undefined&&root.RecurringPayments){
      const result=root.RecurringPayments.recordPayment(W().state,form.dataset.id,{date:data.date,amount:Number(data.amount),paymentAccount:root.AutoDebit?.rows(W().state).find(r=>r.plan.id===W().state.recurringEntries.find(e=>e.id===form.dataset.id)?.planId)?.account?.label,source:'用户确认已买入'});
      if(result.error)return fail(result.error);
      W().state=result.state;C.save();C.closeModal();C.shell();C.toast('已记为买入，份额不用填写；原持仓金额保留。');return true;
    }
    const e=W().state.recurringEntries.find(e=>e.id===form.dataset.id),p=e&&W().state.recurringPlans.find(p=>p.id===e.planId),h=p&&W().state.holdings.find(h=>h.id===p.holdingId);
    if(!e||e.status!=='pending'||!h||h.owner!==p.owner||h.platform!==p.platform||normalizeCode(h.code)!==p.code)return fail('此记录已处理，或产品／所属人／平台关联尚未核对。');
    const event={id:e.id,date:data.date,type:'buy',status:'confirmed',amount:Number(data.amount),quantity:Number(data.quantity),price:Number(data.price),fee:Number(data.fee),feeIncluded:true,planId:p.id};
    if(!event.date||event.date>today()||!(event.quantity>0)||!(event.price>0)||!(event.amount>0)||!Number.isFinite(event.fee)||event.fee<0)return fail('请填写已发生的确认日期及有效金额、份额、净值和费用。');
    if(Math.abs(event.price*event.quantity+event.fee-event.amount)>Math.max(0.1,event.amount*0.002))return fail('总扣款与份额×确认价＋费用相差较大，请按确认单核对，暂不入账。');
    const result=R().applyConfirmedBuy(h,event);if(result.error)return fail(typeof result.error==='string'?result.error:result.error.message||'本次交易未通过核对。');
    const funding=data.fundingId?W().state.holdings.find(x=>x.id===data.fundingId&&x.category==='cash'&&x.owner===h.owner):null;
    if(data.fundingId&&(!funding||E().marketValue(funding)<event.amount))return fail('对应现金余额不足或不存在，未记入交易。');
    if(!result.duplicate){W().state.holdings=W().state.holdings.map(x=>x.id===h.id?result.holding:x);if(funding){const balance=E().marketValue(funding)-event.amount;funding.quantity=balance;funding.price=1;funding.unitCost=1;funding.investedCost=balance;funding.feeMode='included';if(funding.valuationMode==='amount'){funding.amount=balance;funding.totalCost=balance;}}}
    e.status='confirmed';e.actual=result.event;e.updatedAt=stamp();C.save();C.closeModal();C.shell();C.toast('已在原持仓上记入本次确认，未新增底仓。');return true;
  }
  function performance(id){
    const h=W().state.holdings.find(h=>h.id===id);if(!h)return;const r=R().holdingPerformance(h,{asOf:h.navDate||today()}),s=E().distributionSummary(h);
    const paidPlans=new Set((W().state.recurringPlans||[]).filter(p=>p.holdingId===h.id).map(p=>p.id));
    if((W().state.recurringEntries||[]).some(e=>e.status==='paid'&&paidPlans.has(e.planId))){r.annualized=null;r.reason='有已买入金额尚未匹配到账户估值，先保留现有持仓口径，暂不推算年化。';}
    if(h.transactions?.some(t=>t.status==='estimated')){r.annualized=null;r.reason='含未核实的定投预记，核实后再计算年化。';}
    const pending=h.costPending===true;
    const percentage=value=>W().privacy?'••••':W().pct(value);
    const basis=pending?null:E().costValue(h)+E().holdingFees(h).appliedFee;
    const rate=basis>0&&Number.isFinite(r.holdingReturn)?percentage(E().profit(h)/basis):'待补成本';
    const annualized=pending?'待补成本':Number.isFinite(r.annualized)?percentage(r.annualized):'资料不足，待核';
    const reason=pending?'当前仅记录市值，补充成本后才可核算持仓收益和收益率。':r.reason||'按已记录资料核算。';
    C.modal(`${esc(h.name)} · 持有与分红`, `${entryTime(h)}<div class="metric-grid"><div class="metric"><span>首次持有日</span><strong>${esc(r.firstDate||h.startDate||'待补充')}</strong></div><div class="metric"><span>已持有天数</span><strong>${r.days??'待补充'}</strong></div><div class="metric"><span>已记录分红</span><strong>${s.recordedCount} 次</strong></div></div><div class="detail-grid"><div class="detail-item"><span>当前持仓收益</span><strong>${pending?'待补成本':W().fmtSigned(E().profit(h))}</strong></div><div class="detail-item"><span>持有收益率（当前持仓口径）</span><strong>${rate}</strong></div><div class="detail-item"><span>现金红利</span><strong>${money(s.cashReceived)}</strong></div><div class="detail-item"><span>再投金额</span><strong>${money(s.reinvestedAmount)}</strong></div><div class="detail-item"><span>持有年化</span><strong>${annualized}</strong></div></div><div class="notice info">${esc(reason)} 定投追加与赎回需要完整日期和现金流，请按实际交易记录补全。</div>`,`<button class="btn secondary" data-action="edit-holding" data-id="${esc(id)}">补充持有资料</button><button class="btn primary" data-action="dividends" data-id="${esc(id)}">查看／添加分红记录</button>`,true);
  }
  root.RecurringUI={init,render,handleAction,handleSubmit,planForm,associated,generateDue,linkExactPlans,performance};
})(window);
