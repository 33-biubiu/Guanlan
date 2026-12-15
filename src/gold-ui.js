(function(root,factory){
  'use strict';
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.GoldUI=api;
})(typeof window!=='undefined'?window:typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  let C;
  const owners=['','成员甲','成员乙'];
  const instruments={physical:'实物黄金',bank:'银行积存金',etf:'黄金相关ETF'};
  const W=()=>C.WB;
  const esc=value=>W().escape(String(value??''));
  const platformLabel=id=>root.Engine?.platforms?.find(p=>p.id===id)?.label||id||'未指定平台';
  const entryTime=record=>W().entryTime?.(record)||'';
  const hidden=()=>W().privacy===true;
  const money=value=>hidden()?'••••••':W().money(value);
  const number=value=>hidden()?'••••':W().num(value);
  function validDate(value){
    return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
  }
  function init(context){C=context;}
  function goldHoldings(){
    const items=Array.isArray(W().state.holdings)?W().state.holdings:[];
    return items.filter(h=>h&&h.category==='etf'&&(/黄金|\bgold\b/i.test(String(h.name||'')+' '+String(h.indexLabel||''))||h.goldExposure===true||h.underlyingAsset==='gold'));
  }
  function amount(h){const n=root.Engine?.marketValue(h);return Number.isFinite(n)?n:0;}
  function render(){
    if(!C)return '<div class="notice warning">黄金栏目尚未初始化。</div>';
    const plan=W().state.goldPlan||{},rows=goldHoldings(),total=rows.reduce((sum,h)=>sum+amount(h),0);
    const budget=typeof plan.budget==='number'&&Number.isFinite(plan.budget)&&plan.budget>=0?plan.budget:null;
    const chosen=Object.prototype.hasOwnProperty.call(instruments,plan.instrument)?instruments[plan.instrument]:'尚未选择';
    const kpi=(label,value,hint)=>`<section class="kpi-card"><span class="kpi-label">${label}</span><strong class="kpi-value">${value}</strong><p>${hint}</p></section>`;
    const table=rows.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>已有产品／代码</th><th>所属人／平台</th><th>持有份额</th><th>当前市值</th><th>价格日期</th><th></th></tr></thead><tbody>${rows.map(h=>`<tr><td class="name-cell"><strong>${esc(h.name)}</strong>${entryTime(h)}<div class="asset-code">${esc(h.code)}</div></td><td>${esc(h.owner||'未指定所属人')}<div class="asset-code">${esc(platformLabel(h.platform))}</div></td><td>${h.valuationMode==='amount'?'份额待补':number(root.Engine?.effectiveQuantity?root.Engine.effectiveQuantity(h):h.quantity)}</td><td>${money(amount(h))}</td><td>${esc(h.navDate||'待补充')}</td><td><button class="btn ghost small" data-action="edit-holding" data-id="${esc(h.id)}">维护原有持仓</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty-state"><h3>暂无黄金相关 ETF</h3><p>可在此记录预算，或录入已持有的黄金相关 ETF。</p></div>';
    return `<div class="kpi-grid">${kpi('已记录黄金相关ETF',`${rows.length} 项`,rows.length?'引用原有持仓':'未录入相关 ETF')}${kpi('黄金ETF参考市值',money(total),'已包含在风险性收益中，不重复计值')}${kpi('计划预算',budget===null?'尚未设置':money(budget),'计划资金不加入家庭资产')}${kpi('计划品种',esc(chosen),'可先比较实物、积存金或ETF')}</div>
      <div class="notice info"><div><strong>黄金计划与已录入的持仓分开记录。</strong><p>本页列出投资账户中已录入的黄金相关 ETF，计划预算不计入家庭资产。</p></div></div>
      <section class="card"><div class="card-head"><div><h2 class="card-title">黄金计划</h2>${W().state.goldPlan?entryTime(plan):''}<p class="card-subtitle">记录计划日期和预算</p></div><button class="btn secondary small" data-action="gold-edit-plan">编辑计划</button></div><div class="card-body"><div class="detail-grid"><div class="detail-item"><span>账户所属人</span><strong>${esc(owners.includes(plan.owner)&&plan.owner?plan.owner:'尚未指定')}</strong></div><div class="detail-item"><span>计划品种</span><strong>${esc(chosen)}</strong></div><div class="detail-item"><span>计划预算（人民币）</span><strong>${budget===null?'尚未设置':money(budget)}</strong></div><div class="detail-item"><span>拟开始日期</span><strong>${validDate(plan.startDate)?esc(plan.startDate):'尚未设置'}</strong></div></div>${plan.note?`<p class="muted">${hidden()?'计划备注已隐藏':esc(plan.note)}</p>`:''}<p class="card-subtitle">实物黄金与积存金仅支持记录计划。</p></div></section>
      <section class="card"><div class="card-head"><div><h2 class="card-title">已有黄金相关ETF</h2><p class="card-subtitle">按产品名称、跟踪方向或明确的黄金标识关联，不复制仓位</p></div><button class="btn primary small" data-action="gold-actual-etf">记录实际黄金ETF</button></div>${table}</section>`;
  }
  function planForm(){
    const p=W().state.goldPlan||{};
    const budget=typeof p.budget==='number'&&Number.isFinite(p.budget)&&p.budget>=0?p.budget:'';
    C.modal('编辑黄金计划',`<form id="gold-plan-form"><div class="form-grid"><label class="field"><span>账户所属人</span><select class="select" name="owner">${owners.map(owner=>`<option value="${esc(owner)}" ${owner===(p.owner||'')?'selected':''}>${owner||'尚未指定'}</option>`).join('')}</select></label><label class="field"><span>计划品种</span><select class="select" name="instrument"><option value="">请选择</option>${Object.entries(instruments).map(([value,label])=>`<option value="${value}" ${p.instrument===value?'selected':''}>${label}</option>`).join('')}</select></label><label class="field"><span>计划预算（人民币，选填）</span><input class="input" name="budget" type="text" inputmode="decimal" value="${esc(budget)}" autocomplete="off"></label><label class="field"><span>拟开始日期（选填）</span><input class="input" name="startDate" type="date" value="${validDate(p.startDate)?esc(p.startDate):''}"></label></div><label class="field"><span>计划备注（选填）</span><textarea class="input" name="note" rows="3" maxlength="2000">${esc(p.note||'')}</textarea></label><p class="muted">保存计划只记录你的安排，不增加实际持仓或家庭资产。</p><p class="form-error" id="gold-plan-error" role="alert"></p></form>`,`<button class="btn secondary" data-action="close-modal">取消</button><button class="btn primary" type="submit" form="gold-plan-form">保存计划</button>`,true);
  }
  function handleAction(name){
    if(!['gold-edit-plan','gold-actual-etf'].includes(name))return false;
    if(hidden()){C.toast('请先显示金额，再维护黄金计划或实际持仓。');return true;}
    if(name==='gold-edit-plan')planForm();
    if(name==='gold-actual-etf'){W().page='etf';C.shell();C.holdingForm();}
    return true;
  }
  function handleSubmit(form,data){
    if(form?.id!=='gold-plan-form')return false;
    if(hidden()){C.toast('请先显示金额，再保存黄金计划。');return true;}
    const owner=String(data.owner??''),instrument=String(data.instrument??''),date=String(data.startDate??'').trim(),note=String(data.note??'').trim();
    const raw=String(data.budget??'').trim().replace(/[，,]/g,'').replace(/[．。]/g,'.');
    const budget=raw===''?null:/^[+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)?Number(raw):NaN;
    const fail=message=>{const target=root.document?.querySelector('#gold-plan-error');if(target)target.textContent=message;else C.toast(message);return true;};
    if(!owners.includes(owner)||!Object.prototype.hasOwnProperty.call(instruments,instrument))return fail('请选择有效的所属人和计划品种。');
    if(budget!==null&&(!Number.isFinite(budget)||budget<0))return fail('计划预算应为有效的非负金额，支持小数，也可以留空。');
    if(date&&!validDate(date))return fail('请填写有效日期，或将日期留空。');
    if(note.length>2000)return fail('计划备注请控制在2000字以内。');
    W().state.goldPlan={...(W().state.goldPlan||{}),owner,instrument,budget,startDate:date,note};
    if(C.save()===false)return true;
    C.closeModal();C.shell();C.toast('已保存黄金计划，持仓与家庭资产金额不变。');return true;
  }
  return {init,render,handleAction,handleSubmit};
});
