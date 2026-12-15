(function(root) {
  'use strict';
  const api=()=>root.AutoDebit;
  const ownerLabel=id=>root.Engine.owners.find(x=>x.id===id)?.label||id||'未指定';
  const platformLabel=id=>root.Engine.platforms.find(x=>x.id===id)?.label||id||'未指定';
  const $=selector=>root.document.querySelector(selector);
  const cancel='<button type="button" class="btn secondary" data-action="close-modal">取消</button>';
  const alertBox='<div class="form-error" id="auto-error" role="alert"></div>';
  const action=(key,text,id='',kind='secondary small')=>
    `<button type="button" class="btn ${kind}" data-action="auto-${key}" data-id="${id}">${text}</button>`;
  const weekday=['日','一','二','三','四','五','六','日'];
  function schedule(plan) {
    const raw=plan.schedule||{};
    const frequency=typeof raw==='string'?raw:raw.type||raw.frequency||plan.frequency;
    const time=raw.time||raw.nextTime||plan.nextTime||plan.time||'15:00';
    let day='按计划';
    if(frequency==='weekly')day='每周'+(weekday[raw.weekday??plan.weekday]||'待核');
    if(frequency==='monthly')day='每月'+(raw.day||plan.day||plan.dayOfMonth||plan.monthDay||'待核')+'日';
    if(frequency==='daily')day=(raw.weekdaysOnly??plan.weekdaysOnly)===false?'每天':'周一至周五';
    return day+' '+time;
  }
  function ticket(ctx,e,review=false) {
    const {esc,money,privacy}=ctx;
    const day=new Date(e.date+'T00:00:00Z').getUTCDay();
    return `<span class="au-ticket">
      <span>${esc(e.date)}${weekday[day]?' · 周'+weekday[day]:''}<small>预记日期</small></span>
      <span><strong>${esc(e.name||'定投产品')}</strong><small>${esc(ownerLabel(e.owner))} · ${privacy?'扣款账户已隐藏':esc(e.source||'扣款账户待核')}</small></span>
      <strong>${privacy?'••••••':money(e.amount)}</strong>
      ${review?'':action('skip','本次未扣',esc(e.id),'ghost small')}
    </span>`;
  }
  function upcoming(ctx,rows,iso) {
    if(!rows.length)return '';
    const {esc,money,privacy}=ctx;
    const amount=n=>privacy?'••••••':money(n);
    const local=Date.parse(iso)+8*3600000;
    const days=new Map(Array.from({length:7},(_,i)=>[new Date(local+i*86400000).toISOString().slice(0,10),[]]));
    const to=Array.from(days.keys()).at(-1);
    const accounted=new Set((ctx.state.recurringEntries||[])
      .filter(e=>e.executionConfirmed||e.autoReason||['estimated','paid','confirmed','skipped'].includes(e.status))
      .map(e=>JSON.stringify([e.planId,e.date])));
    let count=0;
    for(const r of rows) {
      const {plan}=r;
      const occurrences=root.RecurringEngine.occurrences(root.AutoDebit.timed(plan),{after:iso,to});
      const completed=new Set([...(plan.completedOccurrenceIds||[]),...(plan.confirmedOccurrenceIds||[])]);
      for(const e of occurrences.entries){
        if(!days.has(e.date)||completed.has(e.id)||accounted.has(JSON.stringify([plan.id,e.date])))continue;
        const source=r.account?.label;
        days.get(e.date).push({time:e.time,amount:e.amount,owner:plan.owner,name:plan.name||plan.code,
          source:source?(privacy?'扣款账户已隐藏':source):'待匹配',enabled:r.enabled});
        count++;
      }
    }
    function line(item){
      return `<li><time>${esc(item.time)}</time>
        <span>${esc(item.name||'定投产品')}<small>${esc(ownerLabel(item.owner))} · ${esc(item.source)} · ${item.enabled?'自动':'手动'}</small></span>
        <b>${amount(item.amount)}</b></li>`;
    }
    function dayRow([date,items],i){
      const day=weekday[new Date(date+'T00:00:00Z').getUTCDay()];
      const sum=items.reduce((n,item)=>n+Math.round(item.amount*100),0)/100;
      const header=`<time datetime="${date}">${date.slice(5).replace('-','/')}　周${day}${i===0?' <em>今天</em>':''}</time>
        <span>${items.length?items.length+' 笔':'无计划'}</span><b>${amount(sum)}</b>`;
      if(!items.length)return `<div class="au-day-line au-free">${header}</div>`;
      items.sort((a,b)=>a.time.localeCompare(b.time));
      return `<details class="au-day" name="au-week-days"><summary class="au-day-line">${header}</summary>
        <ul>${items.map(line).join('')}</ul></details>`;
    }
    return `<details class="au-week">
      <summary><strong>未来 7 天扣款</strong><span>${count} 笔计划</span></summary>
      <p>按北京时间列出今天剩余时段和接下来六天的计划，含手动记账项目。展开日期查看扣款账户。</p>
      ${Array.from(days,dayRow).join('')}
    </details>`;
  }
  function panel(ctx) {
    const iso=new Date().toISOString();
    const rows=api().rows(ctx.state,iso),entries=api().entries(ctx.state);
    const issues=(ctx.state.recurringEntries||[]).filter(e=>e.status==='pending'&&e.autoReason).length;
    const enabled=rows.filter(r=>r.enabled).length,waiting=rows.filter(r=>r.reason).length;
    const recent=entries.slice(0,3).map(e=>ticket(ctx,e)).join('');
    return `<section class="card au-panel" aria-label="定投自动记账">
      <div class="au-top">
        <span class="au-clock" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13a11.4 11.4 0 0 1 20-4l2 3m-1-7 1 7-7-1M27 19a11.4 11.4 0 0 1-20 4l-2-3m1 7-1-7 7 1M16 9v7l4 2"/></svg></span>
        <div class="au-overview"><h2>定投自动记账</h2>
          <div class="au-totals"><span>已开启 <b>${enabled}</b> 项</span><span>待匹配 <b>${waiting}</b> 项</span><span>未核实 <b>${entries.length}</b> 笔</span>
            ${issues?`<a class="au-jump" href="#au-attention">异常 <b>${issues}</b> 笔 ›</a>`:''}</div>
        </div>
        ${action('settings','扣款设置','','primary')}
      </div>
      <p class="au-hint">仅使用明确指定的账户或同一成员、同一平台唯一的定投储备账户。从启用后的下一笔开始，按北京时间预记。来源账户减，基金持仓加。页面关闭期间的到期项在下次打开时检查。未连接银行或券商，节假日、限购或扣款失败请点「本次未扣」。</p>
      ${waiting?`<p class="au-hint">未匹配的计划暂不扣款。可在「扣款设置」整组绑定，未录入扣款账户时请先 <button type="button" class="btn ghost small" data-action="flow-add">添加流动资金账户</button>。</p>`:''}
      ${upcoming(ctx,rows,iso)}
      ${entries.length?`<div class="au-recent">
        <div class="au-heading"><h3>近期自动预记 <em>未核实</em></h3>${action('review','批量核实到账')}</div>
        ${recent}
        ${entries.length>3?`<details class="au-more"><summary>其余 ${entries.length-3} 笔未核实预记</summary>${entries.slice(3).map(e=>ticket(ctx,e)).join('')}</details>`:''}
      </div>`:''}
    </section>`;
  }
  function bindCommit(ctx,button,build) {
    button.onclick=()=>{
      if(button.disabled)return;
      const error=$('#auto-error');
      error.textContent='';
      button.disabled=true;
      try {
        const [next,message]=build();
        if(ctx.commit(next,message)===false)button.disabled=false;
      } catch(e) {
        error.textContent=e.message||'操作未完成，请核对计划和扣款账户。';
        button.disabled=false;
      }
    };
  }
  function review(ctx,id) {
    const skip=id!==undefined;
    const entries=api().entries(ctx.state).filter(e=>!skip||e.id===id);
    if(!entries.length || (skip&&entries.length!==1))return ctx.toast('预记状态已变化，请重新核对。');
    const intro=skip?'这笔自动预记已计入账面。确认未扣后，会撤回本次账面变动，今后的定投计划不受影响。':
      '勾选已经实际到账的记录。核实只更新标记，不会再次扣减余额或增加持仓。';
    const list=skip?ticket(ctx,entries[0],true):
      `<label class="au-all"><input type="checkbox" id="auto-all" checked>全选未核实记录</label>
       ${entries.map((e,i)=>`<label class="au-select-ticket"><input type="checkbox" id="auto-check-${i}" checked>${ticket(ctx,e,true)}</label>`).join('')}`;
    ctx.modal(skip?'标为本次未扣？':'核实定投到账',`<div class="au-review"><p class="au-intro">${intro}</p>${list}</div>`,
      `${alertBox}<span id="auto-sum" class="au-foot" aria-live="polite"></span>${cancel}<button id="auto-apply" class="btn primary" type="button">${skip?'确认本次未扣':'确认已到账'}</button>`,true);
    const button=$('#auto-apply'),all=$('#auto-all');
    const checks=skip?[]:entries.map((_,i)=>$('#auto-check-'+i));
    function selected(){return skip?entries:entries.filter((_,i)=>checks[i].checked);}
    function update(){
      const list=selected(),sum=list.reduce((n,r)=>n+Math.round(r.amount*100),0)/100;
      all.checked=list.length===entries.length;
      all.indeterminate=!!list.length&&!all.checked;
      $('#auto-sum').textContent='已选 '+list.length+' 笔 · '+ctx.money(sum);
      button.disabled=!list.length;
    }
    if(!skip) {
      all.onchange=()=>{checks.forEach(check=>{check.checked=all.checked;});update();};
      checks.forEach(check=>{check.onchange=update;});
      update();
    }
    bindCommit(ctx,button,()=>{
      const ids=selected().map(e=>e.id);
      return [api().resolve(ctx.state,ids,skip?'skip':'confirm'),skip?'已撤回本次未扣的预记。':`已核实 ${ids.length} 笔到账，账面金额不变。`];
    });
  }

  function settings(ctx) {
    const {esc,money,state}=ctx;
    const rows=api().rows(state).map((r,i)=>({
      ...r,i,cashId:r.cashId||'',enabled:!!r.enabled,
      editable:!r.blocked&&r.candidates.length>0,
      before:{cashId:r.cashId||'',enabled:!!r.enabled}
    }));
    if(!rows.length)return ctx.modal('扣款设置','<p>暂无进行中的计划。请先在定投计划中新增或恢复计划。</p>',cancel);
    const groups=new Map();
    for(const r of rows){
      const key=JSON.stringify([r.plan.owner,r.cashId||r.plan.platform,r.source]);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(r);
    }
    const changed=r=>r.editable&&(r.cashId!==r.before.cashId||r.enabled!==r.before.enabled);
    const common=(items,key)=>items.length&&items.every(r=>r[key]===items[0][key])?items[0][key]:null;
    const labelAccount=a=>a.label+' · '+money(a.balance);
    const accounts=(options,id,placeholder)=>`<option value="" disabled ${!id?'selected':''}>${placeholder}</option>`+
      options.map(a=>`<option value="${esc(a.id)}" ${a.id===id?'selected':''}>${esc(labelAccount(a))}</option>`).join('');
    function rule(r){
      const {i,plan:p}=r,disabled=r.editable?'':'disabled';
      const name=esc(p.name||p.code||'未命名产品');
      return `<div class="au-rule" id="auto-rule-${i}">
        <div class="au-product"><strong>${name}</strong><small>${esc(platformLabel(p.platform))} · ${esc(p.code||'代码待核')}</small></div>
        <div class="au-when"><strong>${esc(schedule(p))}</strong><small>每笔 ${money(p.amount)}</small>
        <small>下次 ${esc(r.next||'待核对')}</small></div>
        <label class="au-account"><span>扣款账户</span>
          <select class="select" id="auto-account-${i}" aria-label="${name}扣款账户" ${disabled}>${accounts(r.candidates,r.cashId,r.candidates.length?'选择账户':'暂无可用账户')}</select></label>
        <label class="au-switch"><input type="checkbox" role="switch" id="auto-mode-${i}" aria-label="${name}自动记账" ${r.enabled?'checked':''} ${disabled}>
          <i aria-hidden="true"></i><span id="auto-state-${i}">${r.enabled?'自动':'手动'}</span></label>
        <small class="au-problem" id="auto-problem-${i}">${esc(r.reason||'')}</small>
      </div>`;
    }
    const sections=Array.from(groups.values(),(items,k)=>{
      const editable=items.filter(r=>r.editable);
      const choices=(editable[0]?.candidates||[]).filter(a=>editable.every(r=>r.candidates.some(c=>c.id===a.id)));
      const locked=items.length-editable.length;
      const owner=ownerLabel(items[0].plan.owner),source=(items[0].cashId?'':platformLabel(items[0].plan.platform)+' · ')+(items[0].source||'待核对');
      const title=esc(owner+' · '+source);
      const account=common(editable,'cashId'),mode=common(editable,'enabled');
      const html=`<section class="au-group">
        <div class="au-group-head"><h3>${title}</h3><span>${items.length} 项${locked?' · '+locked+' 项需先核对':''}</span></div>
        ${editable.length?`<div class="au-batch">
          <label><span>整组扣款账户</span><select class="select" id="auto-source-${k}" aria-label="${title}整组扣款账户">
            ${accounts(choices,account,account===null?'多个账户 · 选择后整组替换':'请选择扣款账户')}
          </select></label>
          <label><span>整组记账方式</span><select class="select" id="auto-batch-${k}" aria-label="${title}整组记账方式">
            <option value="" disabled ${mode===null?'selected':''}>分别设置</option>
            <option value="auto" ${mode===true?'selected':''}>自动记账</option>
            <option value="manual" ${mode===false?'selected':''}>手动记账</option>
          </select></label>
        </div>`:''}
        <details id="auto-details-${k}" ${groups.size===1||(!editable.length&&groups.size<4)?'open':''}>
          <summary>逐项查看与调整 <span id="auto-count-${k}"></span></summary>
          ${items.map(rule).join('')}
        </details>
      </section>`;
      return {k,items,editable,html};
    });
    ctx.modal('扣款设置',`<div class="au-settings">
      <p class="au-intro">按所属人和扣款来源分组。未指定账户的计划按平台分组。选好账户后，将记账方式设为自动，也可展开逐项调整。灰色项目不参与批量修改。</p>
      <p class="au-timing">北京时间，未填时刻按 15:00。设置从下一笔开始生效，不补记过往扣款。这里只改本机账本。</p>
      ${sections.map(g=>g.html).join('')}</div>`,
      `${alertBox}<span class="au-foot" id="auto-changes" aria-live="polite"></span>${cancel}<button type="button" class="btn primary" id="auto-save" disabled>保存设置</button>`,true);

    const save=$('#auto-save'),error=$('#auto-error');
    function refresh(group){
      const {items,editable,k}=group;
      const count=items.filter(r=>r.enabled).length;
      $('#auto-count-'+k).textContent='自动 '+count+' / '+items.length;
      if(editable.length) {
        const source=$('#auto-source-'+k),mode=$('#auto-batch-'+k);
        const id=common(editable,'cashId'),enabled=common(editable,'enabled');
        source.value=id||'';
        source.options[0].textContent=id===null?'多个账户 · 选择后整组替换':'请选择扣款账户';
        mode.value=enabled===null?'':enabled?'auto':'manual';
      }
      for(const r of editable) {
        $('#auto-account-'+r.i).value=r.cashId;
        $('#auto-mode-'+r.i).checked=r.enabled;
        $('#auto-state-'+r.i).textContent=r.enabled?'自动':'手动';
        $('#auto-problem-'+r.i).textContent=r.cashId!==r.before.cashId?'':r.reason||'';
        $('#auto-rule-'+r.i).classList.toggle('au-dirty',changed(r));
      }
      const n=rows.filter(changed).length;
      $('#auto-changes').textContent=n?'将更新 '+n+' 项计划':'尚未修改';
      save.disabled=!n;
    }
    for(const group of sections){
      const {k,editable}=group;
      function edit(targets,key,value) {
        error.textContent='';
        if(key==='enabled'&&value&&targets.some(r=>!r.cashId)){
          error.textContent='请先选择扣款账户，再开启自动记账。';
          $('#auto-details-'+k).open=true;
          $('#auto-account-'+targets.find(r=>!r.cashId).i).focus();
        }else for(const r of targets)r[key]=value;
        refresh(group);
      }
      if(editable.length){
        $('#auto-source-'+k).onchange=e=>edit(editable,'cashId',e.target.value);
        $('#auto-batch-'+k).onchange=e=>edit(editable,'enabled',e.target.value==='auto');
      }
      for(const r of editable) {
        $('#auto-account-'+r.i).onchange=e=>edit([r],'cashId',e.target.value);
        $('#auto-mode-'+r.i).onchange=e=>edit([r],'enabled',e.target.checked);
      }
      refresh(group);
    }
    bindCommit(ctx,save,()=>{
      const changes=rows.filter(changed).map(r=>({planId:r.plan.id,cashId:r.cashId,enabled:r.enabled}));
      return [api().configure(state,changes),`已更新 ${changes.length} 项扣款设置，从下一笔开始生效。`];
    });
  }
  function handle(ctx,name,id) {
    if(!['auto-settings','auto-review','auto-skip'].includes(name))return false;
    if(ctx.privacy){ctx.toast('请先点击顶部眼睛显示金额。');return true;}
    try{
      if(name==='auto-settings')settings(ctx);
      else if(name==='auto-review')review(ctx);
      else if(id)review(ctx,id);
    }catch(e){ctx.toast(e.message||'请先核对定投和扣款账户。');}
    return true;
  }
  root.AutoUI=Object.freeze({panel,handle});
})(window);
