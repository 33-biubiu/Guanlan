/* Point-in-time comparisons only. A bank check is never a posting and never
 * becomes a replacement valuation in Engine.wealthValuations. */
(function(root,factory){
  'use strict';
  const common=typeof module==='object' && module.exports;
  const api=factory(root,common ? require('./engine.js') : root.Engine);
  if(common)module.exports=api;
  if(root)root.BankCheck=api;
})(typeof window!=='undefined'?window:globalThis,function(root,E){
  'use strict';
  const groups=['liquid','deposit','wealth','risk','forex','insurance'];
  const labels=Object.fromEntries(E.householdGroups.map(g=>[g.id,g.label]));
  const ownerLabel=id=>E.owners.find(o=>o.id===id)?.label || '未指定所属人';
  const keyOf=r=>JSON.stringify([r.institution,r.owner]);
  const check=(ok,message)=>{if(!ok)throw new Error(message);};
  const cents=n=>{
    const v=Math.round(n*100);
    check(Number.isFinite(n)&&Number.isSafeInteger(v),'金额超出可核对范围。');
    return v;
  };
  const money=n=>cents(n)/100;
  const difference=(actual,book)=>actual==null?null:(cents(actual)-cents(book))/100;
  function parse(value) {
    if(value==null)return null;
    if(typeof value==='string'){
      let raw=value.trim();
      if(!raw)return null;
      raw=raw.replace(/^[¥￥]\s*/,'').replaceAll('，',',').replaceAll('．','.');
      check(/^(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?|\.\d{1,2})$/.test(raw),
        '请填写非负金额，最多保留两位小数。');
      value=Number(raw.replaceAll(',',''));
    }
    check(Number.isFinite(value)&&value>=0&&money(value)===value,'请填写非负金额，最多保留两位小数。');
    return value;
  }
  // Reuse the exact alias table used by the member overview, including for
  // excluded accounts. Resolve each spelling just once per comparison.
  function summary(state) {
    const banks=new Map(),aliases=new Map();
    function bankName(raw) {
      if(!aliases.has(raw)){
        const view=E.ownershipSummary({familyAssets:[{institution:raw,group:'liquid',amount:0}]});
        aliases.set(raw,view.institutions[0].institution);
      }
      return aliases.get(raw);
    }
    function add(record,group,amount,name) {
      if(!groups.includes(group))return;
      const institution=bankName(group==='risk'?record.platform:record.institution);
      const owner=E.owners.some(o=>o.id===record.owner)?record.owner:'unassigned';
      const key=keyOf({institution,owner});
      if(!banks.has(key))banks.set(key,{institution,owner,pending:0,daily:0,amount:0,included:0,
        awaiting:[],categories:groups.map(id=>({id,amount:0,items:[]}))});
      const bank=banks.get(key);
      const daily=group!=='risk' && record.excluded===true;
      const item={name:name || [...new Set([record.accountName,record.name].filter(Boolean))].join(' · ') || '未命名账户',
        amount:money(amount),daily};
      if(group==='liquid' && record.inTransit===true){
        bank.pending+=amount;
        bank.awaiting.push(item);
        return;
      }
      if(daily)bank.daily+=amount;
      else bank.included+=amount;
      bank.amount+=amount;
      const category=bank.categories.find(c=>c.id===group);
      category.amount+=amount;
      category.items.push(item);
    }
    for(const a of state.familyAssets || [])if(a.group!=='risk')add(a,a.group,E.familyAssetValue(a));
    for(const h of state.holdings || [])add(h,'risk',E.marketValue(h));
    for(const v of E.wealthValuations(state))if(v.current && v.amount)add(v,'wealth',v.amount,'理财合计与产品明细的估值差');
    for(const bank of banks.values()){
      for(const k of ['amount','pending','daily','included'])bank[k]=money(bank[k]);
      for(const group of bank.categories)group.amount=money(group.amount);
    }
    return Array.from(banks.values()).sort((a,b)=>a.institution.localeCompare(b.institution,'zh-CN') ||
      ownerLabel(a.owner).localeCompare(ownerLabel(b.owner),'zh-CN'));
  }
  function comparison(amount,raw) {
    const reported=parse(raw);
    return {amount,reported,difference:difference(reported,amount)};
  }
  function record(state,entries,iso=new Date().toISOString()) {
    const current=new Map(summary(state).map(r=>[keyOf(r),r]));
    const rows=[],seen=new Set();
    for(const entry of entries){
      const key=keyOf(entry),row=current.get(key);
      check(row && !seen.has(key),'机构或成员已变化，请重新打开对账。');
      seen.add(key);
      check(Object.keys(entry.categories || {}).every(k=>groups.includes(k)),'资产分类无效。');
      const categories=row.categories.map(g=>({id:g.id,...comparison(g.amount,entry.categories?.[g.id])}))
        .filter(c=>c.reported!==null);
      const total=comparison(row.amount,entry.reported);
      if(total.reported===null && !categories.length)continue;
      rows.push({institution:row.institution,owner:row.owner,daily:row.daily,pending:row.pending,...total,categories});
    }
    check(rows.length,'请至少输入一项实际总额或分类金额。');
    check(Number.isFinite(Date.parse(iso)),'请检查保存时间。');
    const history=state.bankChecks || [],at=new Date(iso).toISOString();
    const id='check-'+Date.parse(at).toString(36)+'-'+history.length;
    return {...state,bankChecks:history.concat({id,at,rows})};
  }
  function valid(state) {
    if(state.bankChecks===undefined)return true;
    const amount=n=>Number.isFinite(n)&&n>=0&&money(n)===n;
    const pair=r=>amount(r.amount)&&(r.reported===null || amount(r.reported))&&r.difference===difference(r.reported,r.amount);
    try {
      return Array.isArray(state.bankChecks) && state.bankChecks.every(batch=>
        typeof batch.id==='string' && typeof batch.at==='string' && Number.isFinite(Date.parse(batch.at)) &&
        Array.isArray(batch.rows) && batch.rows.length>0 && batch.rows.every(r=>
          typeof r.institution==='string' && typeof r.owner==='string' && amount(r.daily) && amount(r.pending) && pair(r) &&
          Array.isArray(r.categories) && (r.reported!==null || r.categories.length>0) &&
          r.categories.every(g=>groups.includes(g.id) && g.reported!==null && pair(g))));
    } catch(_){return false;}
  }

  const clock=at=>new Date(Date.parse(at)+8*3600000).toISOString().slice(0,19).replace('T',' ');
  function gap(diff,money){
    if(diff===null)return '—';
    return diff===0?'已对平':(diff>0?'账面少 ':'账面多 ')+money(Math.abs(diff));
  }
  function previous(batch,ctx) {
    const {esc,money}=ctx;
    const render=(name,r)=>`<div class="bc-old-line"><strong>${esc(name)}</strong>
      <span>账面 ${money(r.amount)}</span><span>实际 ${r.reported===null?'未填':money(r.reported)}</span>
      <b>${gap(r.difference,money)}</b></div>`;
    return batch.rows.map(r=>`<section>${render(r.institution+' · '+ownerLabel(r.owner),r)}
      ${r.daily||r.pending?`<small>当时含日常 ${money(r.daily)}，另有待到账 ${money(r.pending)}</small>`:''}
      ${r.categories.map(c=>render(labels[c.id],c)).join('')}</section>`).join('');
  }
  function render(ctx,rows) {
    const {esc,money}=ctx,history=ctx.state.bankChecks || [],last=history.at(-1);
    const recent=last?`<details class="bc-recent"><summary>上次对账 · ${clock(last.at)} · ${last.rows.length} 项</summary>
      <div class="bc-archive"><label>历史记录 <select class="select" id="bc-history">
        ${history.map((b,i)=>`<option value="${i}">${clock(b.at)}</option>`).reverse().join('')}
      </select></label><small>以下金额均为当时的记录</small></div>
      <div id="bc-old">${previous(last,ctx)}</div></details>`:'';
    function items(list) {
      return list.map(r=>`<div class="bc-item"><span>${esc(r.name)}${r.daily?'<em>不计储蓄</em>':''}</span><span>${money(r.amount)}</span></div>`).join('');
    }
    function input(i,k,label) {
      return `<input class="input" type="text" inputmode="decimal" aria-label="${esc(label)}实际金额" maxlength="24"
        autocomplete="off" data-bc-input="${k}" data-row="${i}" placeholder="${k==='total'?'填实际总额':'选填'}">
        <output data-bc-gap="${k}" aria-live="polite">—</output>`;
    }
    function bank(r,i) {
      const name=r.institution+' · '+ownerLabel(r.owner);
      return `<section class="bc-bank" data-bc-row="${i}">
        <div class="bc-line">
          <button type="button" class="bc-toggle" aria-expanded="false" aria-controls="bc-detail-${i}">
            <strong>${esc(r.institution)}</strong><span>${esc(ownerLabel(r.owner))} · 查看明细</span>
          </button>
          <div class="bc-book"><strong>${money(r.amount)}</strong>${r.daily?`<small>含日常 ${money(r.daily)}</small>`:''}</div>
          ${input(i,'total',name)}
        </div>
        ${r.awaiting.length?`<div class="bc-pending">另有待到账 ${money(r.pending)} <span data-bc-pending></span></div>`:''}
        <p data-bc-message hidden></p>
        <div class="bc-detail" id="bc-detail-${i}" hidden>
          <p class="bc-note">已到账并计入储蓄 ${money(r.included)} ＋ 日常账户 ${money(r.daily)} ＝ 对账金额 ${money(r.amount)}</p>
          ${r.categories.slice().sort((a,b)=>Number(!!b.items.length)-Number(!!a.items.length)).map(c=>`<div class="bc-group">
            <div class="bc-line"><span>${esc(labels[c.id])}</span><span class="bc-book">${money(c.amount)}</span>${input(i,c.id,name+' · '+labels[c.id])}</div>
            ${items(c.items)}</div>`).join('')}
          ${r.awaiting.length?`<div class="bc-group"><strong>待到账 · 未并入对账金额</strong>${items(r.awaiting)}</div>`:''}
        </div>
      </section>`;
    }
    return `<form id="bank-check-form" autocomplete="off" novalidate>
      <p class="bc-note">按机构和成员核对人民币金额。账面含日常卡，待到账款单列。日常卡不计入家庭储蓄。</p>
      <p class="bc-note">差额按实际金额减账面金额计算。保存只留对账记录，余额不变。</p>
      ${recent}
      ${rows.length?`<div class="bc-tools">
        <input type="search" class="input" id="bc-search" placeholder="查找机构" aria-label="查找机构">
        <select class="select" id="bc-owner" aria-label="筛选成员"><option value="">所有成员</option>
          ${[...new Set(rows.map(r=>r.owner))].map(o=>`<option value="${esc(o)}">${esc(ownerLabel(o))}</option>`).join('')}</select>
        </div>
        <div class="bc-line bc-head"><span>机构与成员</span><span>当前账面</span><span>本次实际金额</span><span>差额</span></div>
        ${rows.map(bank).join('')}<p id="bc-none" hidden>没有符合条件的机构。</p>`:'<p>还没有可核对的账户。</p>'}
      </form>`;
  }
  function open(ctx) {
    if(ctx.privacy || root.WB?.privacy)return ctx.toast('请先显示金额，再进行对账。');
    const state=ctx.state,rows=summary(state),original=JSON.stringify(state);
    const footer=`<span id="bc-status" role="status"></span><button type="button" class="btn secondary" data-action="close-modal">取消</button>
      <button type="submit" id="bc-save" class="btn primary" form="bank-check-form" disabled>保存本次对账</button>`;
    ctx.modal('银行快速对账',render(ctx,rows),footer,true);
    const doc=root.document,form=doc.getElementById('bank-check-form');
    const save=doc.getElementById('bc-save'),status=doc.getElementById('bc-status');
    const history=doc.getElementById('bc-history');
    if(history)history.onchange=()=>{doc.getElementById('bc-old').innerHTML=previous(state.bankChecks[history.value],ctx);};
    if(!rows.length)return;
    const blocks=[...form.querySelectorAll('[data-bc-row]')];
    const search=doc.getElementById('bc-search'),owner=doc.getElementById('bc-owner');
    function filter(){
      const term=search.value.trim().toLowerCase();
      blocks.forEach((node,i)=>{
        node.hidden=!!(owner.value && rows[i].owner!==owner.value) || !rows[i].institution.toLowerCase().includes(term);
      });
      doc.getElementById('bc-none').hidden=blocks.some(node=>!node.hidden);
    }
    search.oninput=filter;
    owner.onchange=filter;
    for(const block of blocks){
      const button=block.querySelector('.bc-toggle'),detail=block.querySelector('.bc-detail');
      button.onclick=()=>{
        detail.hidden=!detail.hidden;
        button.setAttribute('aria-expanded',String(!detail.hidden));
        button.querySelector('span').textContent=ownerLabel(rows[block.dataset.bcRow].owner)+(detail.hidden?' · 查看明细':' · 收起明细');
      };
    }
    function read(){
      const entries=[];
      let invalid=0,differ=0,hidden=0;
      blocks.forEach((node,i)=>{
        const row=rows[i],categories={},errors=[];
        let mismatches=0;
        function readAmount(key,book){
          const el=node.querySelector('[data-bc-input="'+key+'"]');
          const output=node.querySelector('[data-bc-gap="'+key+'"]');
          let value=null;
          try{
            value=parse(el.value);
            const diff=difference(value,book);
            output.textContent=gap(diff,ctx.money);
            output.className=diff===null?'':diff===0?'bc-even':'bc-diff';
            if(diff && key!=='total')mismatches++;
            el.removeAttribute('aria-invalid');
          }catch(_){
            errors.push(key);
            output.textContent='请检查金额';
            output.className='bc-diff';
            el.setAttribute('aria-invalid','true');
          }
          return value;
        }
        const reported=readAmount('total',row.amount);
        for(const c of row.categories){
          const v=readAmount(c.id,c.amount);
          if(v!==null)categories[c.id]=v;
        }
        const info=node.querySelector('[data-bc-message]');
        const warnings=[];
        if(errors.length)warnings.push('金额须为非负数，最多两位小数');
        if(mismatches)warnings.push(mismatches+' 项分类有差额');
        const values=Object.values(categories);
        let conflict=false;
        if(reported!==null && values.length){
          const rest=cents(reported)-values.reduce((sum,n)=>sum+cents(n),0);
          conflict=rest<0 || (values.length===groups.length && rest!==0);
          if(conflict)warnings.push('分类合计与实际总额不符');
          else if(rest)warnings.push('尚未拆分 '+ctx.money(rest/100));
        }
        info.hidden=!warnings.length;
        info.textContent=warnings.join(' · ');
        const pending=node.querySelector('[data-bc-pending]');
        if(pending)pending.textContent=reported===null?'':'若机构已计入在途款，'+gap(difference(reported,row.amount+row.pending),ctx.money);
        if(errors.length)invalid++;
        if(reported!==null || values.length){
          entries.push({owner:row.owner,institution:row.institution,reported,categories});
          if(node.hidden)hidden++;
          if(mismatches || difference(reported,row.amount) || conflict)differ++;
        }
      });
      status.textContent=invalid?invalid+' 项金额格式有误':entries.length?
        '已填 '+entries.length+' 项'+(hidden?'（含筛选外 '+hidden+' 项）':'')+' · '+differ+' 项待核':'';
      save.disabled=!!invalid || !entries.length;
      return entries;
    }
    form.addEventListener('input',event=>{if(event.target.matches('[data-bc-input],#bc-search'))read();});
    owner.addEventListener('change',read);
    form.onsubmit=event=>{
      event.preventDefault();
      event.stopPropagation();
      if(save.disabled)return;
      const entries=read();
      if(save.disabled)return;
      save.disabled=true;
      try{
        check(!ctx.privacy && !root.WB?.privacy,'请先显示金额。');
        check(original===JSON.stringify(ctx.state) && (!root.WB || root.WB.state===ctx.state),'账本已变化，请重新打开对账。');
        const next=record(state,entries);
        if(ctx.commit(next,'已保存本次对账，账户余额未变。')===false)save.disabled=false;
      }catch(error){
        save.disabled=false;
        ctx.toast(error.message);
      }
    };
  }
  return {summary,record,valid,open};
});
