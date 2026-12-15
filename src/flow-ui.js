/* One local draft per dialog. A preview has no side effects. */
(function(root) {
  'use strict';
  const F=root.Flows,H=root.WealthHistory,E=root.Engine;
  const accounts=s=>s.familyAssets.concat(s.holdings).filter(F.isCash);
  const pending=s=>s.familyAssets.filter(r=>r.inTransit);
  const bank=a=>a.institution||a.platform, owner=a=>a.owner||'未指定';
  const name=a=>[...new Set([a.accountName,a.name].filter(Boolean))].join(' · ');
  const desc=a=>[...new Set([owner(a),bank(a),name(a)])].join(' · ');
  const uniq=items=>[...new Set(items)];
  const normal=v=>String(v??'').trim().replace(/[．。]/g,'.').replace(/，/g,',').replace(/^(\d{1,3}(?:,\d{3})+(?:\.\d+)?)$/,s=>s.replace(/,/g,''));
  const rowValue=a=>!a?0:a.category?E.marketValue(a):E.familyAssetValue(a);
  const typeList={transfer:'内部转账',income:'新资金',expense:'支出取用',interest:'利息 / 分红',adjust:'余额校准',transit:'转入在途'};
  const captions={purpose:'账户用途',settle:'确认到账',...typeList};
  const notes={transfer:'两边同时记账。储蓄账户互转不改变家庭总额。',income:'来自本账本以外的资金。家庭内转账请切换到「内部转账」。',expense:'资金离开储蓄账户，如日常支取。',interest:'只记实际到账且未入账的收益，已计入余额的请勿重复登记。',adjust:'填写核对后的余额。差额单列校准，不计收益或新增储蓄。',transit:'扣减转出方，暂记为待到账。收到后再确认一次即可。',settle:'核实收款后再确认。到账后，这笔在途金额会转入收款账户。',purpose:'日常消费卡可留在账本中，排除前的历史不变。变更当天的差额只记为统计范围调整。'};
  const options=(items,value,esc)=>items.map(([v,t])=>`<option value="${esc(v)}"${v===value?' selected':''}>${esc(t)}</option>`).join('');
  const action=(a,t,id='',cls='secondary small')=>`<button type="button" class="btn ${cls}" data-action="${a}" data-id="${id}">${t}</button>`;
  function shortcuts(row,esc) {
    const id=esc(row.id);
    if(row.inTransit)return action('flow-settle','确认到账',id);
    if(!F.isCash(row))return row.group==='forex'?'':action('flow-product',row.group==='deposit'?'存取本息':row.group==='insurance'?'保单交易':'买卖',id);
    return `<span class="fl-controls">${[['plus','＋','转入'],['minus','−','转出'],['transfer','⇄','内部转账']].map(([k,v,t])=>`<button type="button" data-action="flow-${k}" data-id="${id}" title="${t}" aria-label="${esc(desc(row))}${t}">${v}</button>`).join('')}</span>`;
  }
  function routes(s) {
    const grouped=new Map(),valid=new Set(accounts(s).map(r=>r.id));
    for(const f of (s.flows||[]).slice().reverse())if(f.type==='transfer'&&!f.undoneAt&&valid.has(f.fromId)&&valid.has(f.toId)){
      const k=JSON.stringify([f.fromId,f.toId]);
      if(!grouped.has(k))grouped.set(k,{f,count:0});
      grouped.get(k).count++;
    }
    return [...grouped.values()].sort((a,b)=>b.count-a.count).slice(0,4).map(x=>x.f);
  }
  function renderAccounts(ctx,rows) {
    const {esc,money}=ctx;
    return rows.map(a=>`<div class="fl-acct">
      <div class="fl-who" data-member="${a.owner==='成员乙'?'second':'first'}">${esc(owner(a))}</div>
      <div class="fl-main"><b>${esc(bank(a))}</b> · ${esc(name(a))}
      <small>${a.inTransit?'在途 · 暂不可用':esc(a.purpose||(a.category?'投资账户现金':'流动资金'))}${a.excluded?' · 未纳入储蓄':''}${root.WB.entryTime(a)}</small></div>
      <strong>${money(F.balance(a))}</strong><div class="fl-actions">${shortcuts(a,esc)}
      ${!a.inTransit&&a.group==='liquid'?action('flow-purpose','用途',esc(a.id),'ghost small'):''}
      ${!a.inTransit?action('flow-adjust','校准',esc(a.id),'ghost small'):''}</div></div>`).join('');
  }
  function extras(ctx) {
    const s=ctx.state;
    const outside=accounts(s).filter(a=>a.excluded||a.category==='cash');
    const p=pending(s);
    return [p.length?`<section class="card fl-box"><h3>待到账 · ${p.length} 笔</h3>${renderAccounts(ctx,p)}</section>`:'',
      outside.length?`<section class="card fl-box"><h3>其他资金账户</h3><p>证券现金计入风险板块，日常卡按用途设置统计。此处仅作快捷操作。</p>${renderAccounts(ctx,outside)}</section>`:''].join('');
  }
  function tools(ctx) {
    return `<div class="fl-toolbar">${action('flow-transfer','⇄　内部转账','','primary')}${action('flow-income','＋ 新资金','','secondary')}${action('flow-expense','− 支出')}${action('flow-interest','利息 / 分红')}${action('flow-product','产品交易')}${action('flow-transit','转入在途')}${action('flow-bank','快速对账')}</div>`;
  }
  function journal(ctx,f) {
    const {esc,money,privacy}=ctx;
    const route=[f.fromName,f.toName].filter(Boolean).map(esc).join(' → ');
    const badge=f.undoneAt?'已撤销':f.undoOf?'已冲回':'';
    const impact=f.type==='purpose'?f.scope:f.delta;
    const signed=n=>(!privacy&&n>0?'+':'')+money(n);
    const lines=f.changes.filter(c=>['familyAssets','holdings'].includes(c.table)).map(c=>`<div><span>${esc(desc(c.after||c.before))}</span><b>${money(rowValue(c.before))} → ${money(rowValue(c.after))}</b></div>`);
    return `<details class="fl-record"><summary><span class="fl-medal ${badge?'inactive':''}">${esc(f.undoOf?'↶':f.income?'＋':f.expense?'−':f.type==='transfer'?'⇄':f.type==='adjust'?'≡':'•')}</span>
      <span class="fl-main"><b>${esc(f.meta?.auto?(f.verifiedAt?'定投已核实':'定投预记'):F.label(f.type))}</b>${badge?` <em>${badge}</em>`:''}<small>${route}</small></span>
      <span class="fl-figure"><b>${money(f.amount)}</b><small>${f.date} · ${H.clock(f.at).slice(11,16)}</small></span></summary>
      <div class="fl-breakdown">${lines.join('')}
      ${[['新资金',f.income],['取用',f.expense],['收益影响',f.earnings],['校准',f.adjustment],['统计范围',f.scope],['总资产变动',impact]].filter(([k,n])=>n||k==='总资产变动').map(([k,n])=>`<div><span>${k}</span><b>${signed(n)}</b></div>`).join('')}
      <p>${privacy?'':esc(f.note)}　记于 ${H.clock(f.at)}${f.undoneAt?' · 已于 '+H.clock(f.undoneAt)+' 撤销':''}</p>
      ${!badge?(f.meta?.auto?(f.verifiedAt?'':action('auto-skip','本次未扣',esc(f.meta.entryId))):action('flow-undo','撤销本笔',esc(f.id))):''} ${!badge&&f.type==='transfer'?action('flow-repeat','再转一次',esc(f.id)):''}</div></details>`;
  }
  function page(ctx) {
    const {state:s,money,esc,privacy}=ctx, flows=s.flows||[], g=H.growth(s);
    const list=accounts(s), p=pending(s), quick=routes(s);
    const current=id=>list.find(a=>a.id===id);
    return `<div class="fl-page"><section class="fl-intro">
      <div class="fl-stat">${[['本年新资金',g.inflow],['本年取用',g.outflow],['本年净储蓄',g.net],['在途 · '+p.length+' 笔',p.filter(a=>!a.excluded).reduce((n,r)=>n+r.amount,0)]].map(([t,n])=>`<div><small>${t}</small><strong>${money(n)}</strong></div>`).join('')}</div>
      ${tools(ctx)}
      ${quick.length?`<div class="fl-routes"><span>常用路径</span>${quick.map(f=>action('flow-repeat',esc(desc(current(f.fromId)))+' → '+esc(desc(current(f.toId))),esc(f.id),'ghost small')).join('')}</div>`:''}
      </section>
      ${p.length?`<section class="card fl-box"><h3>待到账</h3>${renderAccounts(ctx,p)}</section>`:''}
      <div class="fl-columns"><section class="card fl-box"><div class="fl-head"><h3>我的资金账户</h3>${action('flow-add','＋ 添加账户')}</div>
      ${list.length?`<div class="fl-filters"><label><span class="visually-hidden">切换成员</span><select class="select" id="fl-member"><option value="">全部成员</option>${options(uniq(list.map(owner)).map(k=>[k,k]),'',esc)}</select></label><input class="input" type="search" id="fl-query" placeholder="搜索银行或账户" aria-label="搜索账户"></div><div id="fl-wallets">${renderAccounts(ctx,list)}</div>`:'<p>先添加人民币活期或现金账户，即可开始记账。</p>'}
      </section>
      <section class="card fl-box"><div class="fl-head"><h3>资金流水 · ${flows.length}</h3><button class="btn ghost small" data-page="history">资产记录 ↗</button></div>
      ${flows.length?`<div class="fl-filters"><select class="select" id="fl-kind" aria-label="流水类型"><option value="">全部类型</option>${options(uniq(flows.map(f=>f.type)).map(t=>[t,F.label(t)]),'',esc)}</select><input id="fl-search" class="input" placeholder="搜索账户、日期${privacy?'':'或备注'}" type="search" aria-label="搜索流水"></div><div id="fl-results">${flows.slice(-20).reverse().map(f=>journal(ctx,f)).join('')}</div><button class="btn ghost small" id="fl-more" ${flows.length<=20?'hidden':''}>查看更多流水 ↓</button>`:'<p class="fl-empty">记下第一笔资金变动后，这里就能查看两边的余额变化。</p>'}
      <p class="fl-foot">${s.flowBaseline?esc(s.flowBaseline.date)+' 起 · 期初 '+money(s.flowBaseline.assets):'首次记账时锁定期初余额'}。展开流水可核对或撤销。账本仅记录，不会执行真实转账。</p></section></div></div>`;
  }
  function bindPage(ctx) {
    const $=id=>root.document.querySelector('#fl-'+id);
    const bind=(id,fn)=>{const n=$(id);if(n)n.oninput=fn;};
    const wallets=()=>{
      const q=$('query').value.trim().toLowerCase(),m=$('member').value;
      $('wallets').innerHTML=renderAccounts(ctx,accounts(ctx.state).filter(a=>(!m||m===owner(a))&&desc(a).toLowerCase().includes(q)))||'<p>没有符合条件的账户</p>';
    };
    bind('query',wallets);bind('member',wallets);
    let limit=20;
    const results=()=>{
      const q=$('search').value.trim().toLowerCase(),t=$('kind').value;
      const rows=(ctx.state.flows||[]).filter(f=>(!t||t===f.type)&&[f.date,f.fromName,f.toName,ctx.privacy?'':f.note].join(' ').toLowerCase().includes(q)).reverse();
      $('results').innerHTML=rows.slice(0,limit).map(f=>journal(ctx,f)).join('')||'<p>没有符合条件的流水</p>';
      $('more').hidden=rows.length<=limit;
    };
    bind('kind',results);bind('search',results);
    if($('more'))$('more').onclick=()=>{limit+=20;results();};
  }

  function confirmUndo(ctx,id) {
    const {state:s,money,esc}=ctx;
    let next;
    try{next=F.undo(s,id);}catch(e){return ctx.toast(e.message);}
    const old=s.flows.find(f=>f.id===id);
    ctx.modal('撤销这笔变动？',`<div class="fl-breakdown"><strong>${esc(old.date)}　${F.label(old.type)} · ${money(old.amount)}</strong>
      ${old.changes.filter(c=>['familyAssets','holdings'].includes(c.table)).map(c=>`<div><span>${esc(desc(c.after||c.before))}</span><b>${money(rowValue(c.after))} → ${money(rowValue(c.before))}</b></div>`).join('')}
      <p>同步恢复关联记录，原流水保留并新增一笔冲回。已保存的历史快照不变。</p></div>`,`${action('close-modal','取消')}<button class="btn primary" id="fl-confirm-undo">确认撤销</button>`);
    root.document.querySelector('#fl-confirm-undo').onclick=()=>ctx.commit(next,'已同步撤销，原流水可查。');
  }
  function goal(ctx){
    const {year,goal,net}=H.growth(ctx.state);
    ctx.modal('年度攒钱目标',`<form id="fl-goal"><p>${year} 年已净存 ${ctx.money(net)}，只统计新增储蓄减取用。</p>
      <label class="field"><span>全年希望净存多少元？</span><input class="input" name="target" inputmode="decimal" value="${goal||''}" placeholder="留空可关闭目标进度"></label>
      <p class="form-error" role="alert"></p><div class="form-actions">${action('close-modal','取消')}<button class="btn primary">保存目标</button></div></form>`);
    const form=root.document.querySelector('#fl-goal');
    form.onsubmit=e=>{
      e.preventDefault();
      try {
        const v=normal(form.elements.target.value),goals={...ctx.state.savingsGoals};
        if(!v)delete goals[year];else goals[year]=F.cents(v)/100;
        ctx.commit({...ctx.state,savingsGoals:goals},'年度储蓄目标已更新。');
      }catch(e){form.querySelector('.form-error').textContent=e.message;}
    };
  }
  function editor(ctx,type,id='',repeat) {
    const {state:s,esc,money}=ctx, list=accounts(s), all=list.concat(pending(s));
    if(!list.length){
      ctx.modal('先添加资金账户','<p>添加一个人民币活期或现金账户。已有余额作为期初资料登记，新存入的钱再从「新资金」记账。</p>',action('flow-add','添加账户','','primary'));return;
    }
    const find=k=>all.find(a=>a.id===k);
    const focus=find(id), fixed=['settle','purpose'].includes(type);
    let mode=type;
    let data={amount:'',note:'',date:F.day(),purpose:focus?.purpose||'家庭储蓄',excluded:focus?.excluded===true};
    if(mode==='plus')mode='income';
    if(mode==='minus')mode='expense';
    let pick={};
    const accountPick=a=>a?{bank:bank(a),owner:owner(a),id:a.id}:{bank:'',owner:'',id:''};
    const setup=()=>{
      pick={fromId:accountPick(!['income','interest'].includes(mode)&&type!=='plus'?focus:null),
        toId:accountPick(mode==='settle'?find(focus.toId):['income','interest'].includes(mode)||mode==='transfer'&&type==='plus'?focus:null)};
    };
    setup();
    if(repeat)pick={fromId:accountPick(find(repeat.fromId)),toId:accountPick(find(repeat.toId))};
    const usesFrom=()=>!['income','interest'].includes(mode),usesTo=()=>['income','interest','transfer','transit','settle'].includes(mode);
    function selector(k,t){
      const p=pick[k];
      const banks=uniq(list.map(bank)), same=list.filter(a=>p.bank===bank(a)), people=uniq(same.map(owner));
      if(people.length===1)p.owner=people[0];
      const matches=same.filter(a=>owner(a)===p.owner);
      if(matches.length===1)p.id=matches[0].id;
      const a=find(p.id);
      return `<fieldset class="fl-picker" data-pick="${k}"><legend>${t}</legend>
        <select class="select" aria-label="${t}机构" data-key="bank" ${mode==='transit'&&k==='toId'?'':'required'}><option value="">请选择银行或平台</option>${options(banks.map(b=>[b,b]),p.bank,esc)}</select>
        ${people.length?`<div class="fl-people">${people.map(o=>`<button type="button" data-person="${esc(o)}" aria-pressed="${o===p.owner}">${esc(o)}</button>`).join('')}</div>`:''}
        ${matches.length?`<select class="select" aria-label="${t}账户" data-key="id" required><option value="">选择具体账户</option>${options(matches.map(x=>[x.id,name(x)+' · '+money(F.balance(x))]),p.id,esc)}</select>`:''}
        ${a?`<small>${a.excluded?'未计储蓄 · ':''}可用余额 <b>${money(F.balance(a))}</b></small>`:p.bank?'<small>请选择所属人和账户</small>':''}</fieldset>`;
    }
    ctx.modal(fixed?captions[mode]:'记一笔资金变动','<form id="fl-editor"></form>', '',true);
    const form=root.document.querySelector('#fl-editor');
    const $=q=>form.querySelector(q);
    let checking=false;
    function render(){
      checking=false;
      const two=usesFrom()&&usesTo();
      const title=type==='plus'?'从其他账户转入':type==='minus'?'转到其他账户':'内部转账';
      const buttons=type==='plus'?['income','transfer','interest']:type==='minus'?['expense','transfer','transit']:Object.keys(typeList);
      const purposes=uniq(['家庭储蓄','家庭投资','家庭备用金','日常消费','资金中转',data.purpose].filter(Boolean));
      form.innerHTML=`${fixed?'':`<div class="fl-types">${buttons.map(t=>`<button type="button" data-type="${t}" aria-pressed="${mode===t}">${t==='transfer'?title:captions[t]}</button>`).join('')}</div>`}
        <p class="fl-note">${notes[mode]}</p>
        ${mode==='purpose'?`<div class="fl-breakdown"><strong>${esc(desc(focus))}　${money(focus.amount)}</strong></div>
          <label class="field"><span>账户用途</span><select name="purpose" class="select">${options(purposes.map(k=>[k,k]),data.purpose,esc)}</select></label>
          <label class="fl-check"><input type="checkbox" name="included" ${data.excluded?'':'checked'}> 计入家庭储蓄总额</label>`:
          `<div class="fl-selectors ${two?'dual':''}">${usesFrom()?mode==='settle'?`<div class="fl-picker"><b>待到账</b><p>${esc(desc(focus))}</p><strong>${money(focus.amount)}</strong></div>`:selector('fromId',mode==='adjust'?'校准账户':'转出账户'):''}
          ${two?(mode==='transfer'?'<button class="fl-swap" type="button" data-swap aria-label="交换转入转出账户">⇄</button>':'<span class="fl-way">→</span>'):''}
          ${usesTo()?selector('toId',mode==='transit'?'预计收款账户（可选）':'转入账户'):''}</div>
          <div class="fl-inputs">${mode==='settle'?'':`<label class="field"><span>${mode==='adjust'?'核对后余额':'变动金额'}（元）</span><input name="amount" class="input" placeholder="0.00" inputmode="decimal" required value="${esc(data.amount)}" autocomplete="off"></label>`}
          <label class="field"><span>发生日期</span><input name="date" type="date" required value="${esc(data.date)}" max="${F.day()}" class="input"></label></div>`}
        <label class="field"><span>备注（可选）</span><input class="input" name="note" maxlength="160" value="${esc(data.note)}" placeholder="例如，补充定投备用金"></label>
        <div id="fl-preview" aria-live="polite"></div><div class="form-error" role="alert"></div>
        <div class="form-actions">${action('close-modal','取消')}<button class="btn primary" id="fl-save">确认记账</button></div>`;
      preview(false);
    }
    function read(){
      if(usesFrom()&&!pick.fromId.id||usesTo()&&!pick.toId.id&&(mode!=='transit'||pick.toId.bank))throw Error('请选好机构、所属人和具体账户。');
      return {type:mode,fromId:usesFrom()?pick.fromId.id:'',toId:usesTo()?pick.toId.id:'',date:data.date,
        amount:fixed?undefined:normal(data.amount),note:data.note,...(mode==='purpose'?{purpose:data.purpose,excluded:data.excluded}:{})};
    }
    function preview(submit){
      const el=$('#fl-preview'),error=$('.form-error'),save=$('#fl-save');
      error.textContent='';save.textContent='确认记账';
      const wasChecked=$('[name="confirmDuplicate"]')?.checked;
      try {
        const op=read(),now=new Date().toISOString(),next=F.apply(s,op,now),row=next.flows.at(-1),dup=F.duplicate(s,op,now);
        const signed=v=>(v>0?'+':'')+money(v);
        el.innerHTML=`<div class="fl-breakdown"><strong>记账后</strong>
        ${row.changes.map(c=>`<div><span>${esc(desc(c.after||c.before))}</span><b>${money(rowValue(c.before))} → ${money(rowValue(c.after))}</b></div>`).join('')}
        <div><span>家庭总资产</span><b>${money(row.assetsAfter)}（${row.delta?signed(row.delta):'不变'}）</b></div>
        <p>${row.income?'计入新资金 '+money(row.income):row.expense?'计入取用 '+money(row.expense):row.earnings?'计入已确认收益 '+money(row.earnings):row.adjustment?'计入余额校准 '+signed(row.adjustment):row.scope?'计入统计范围调整 '+signed(row.scope):'不影响新增储蓄'}</p></div>
        ${dup?`<label class="fl-check fl-warning"><input name="confirmDuplicate" type="checkbox" ${submit&&wasChecked?'checked':''}>${esc(dup.date)} 已有相同记录。我确认这是另一笔。</label>`:''}`;
        if(!submit)return;
        if(dup&&!wasChecked)throw Error('可能重复记账，请先核对上面的提示。');
        if(checking)return;
        checking=true;save.disabled=true;
        if(!ctx.commit(next,'已记账 · '+F.label(mode)+'，可在「资金流水」查看。')){checking=false;save.disabled=false;}
      }catch(e){
        if(!submit||!el.querySelector('.fl-warning'))el.innerHTML='';
        if(submit||data.amount&&pick.fromId.id&&(!usesTo()||pick.toId.id))error.textContent=e.message;
      }
    }
    form.onclick=e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.dataset.type){
        if(mode==='adjust'||b.dataset.type==='adjust')data.amount='';
        mode=b.dataset.type;setup();render();
      }else if(b.hasAttribute('data-swap')){
        [pick.fromId,pick.toId]=[pick.toId,pick.fromId];render();
      }else if(b.dataset.person){
        const a=pick[b.closest('[data-pick]').dataset.pick];a.owner=b.dataset.person;a.id='';render();
      }
    };
    form.onchange=e=>{
      const t=e.target;
      if(t.dataset.key){
        const k=t.closest('[data-pick]').dataset.pick;
        if(t.dataset.key==='bank')pick[k]={bank:t.value,owner:'',id:''};else pick[k].id=t.value;
        render();
      }else if(t.name==='purpose'){
        data.purpose=t.value;data.excluded=t.value==='日常消费';render();
      }else if(t.name==='included'){data.excluded=!t.checked;preview(false);}
    };
    form.oninput=e=>{
      const t=e.target;
      if(['amount','date','note'].includes(t.name)){data[t.name]=t.value;if(t.name!=='note')preview(false);}
    };
    form.onsubmit=e=>{e.preventDefault();preview(true);};
    render();
  }
  function handle(ctx,name,id) {
    if(!name?.startsWith('flow-')&&name!=='savings-goal')return false;
    if(name==='flow-share'){root.ShareCard.open(ctx);return true;}
    if(ctx.privacy){ctx.toast('请先点击顶部眼睛显示金额。');return true;}
    const row=ctx.state.flows?.find(f=>f.id===id);
    switch(name){
      case 'savings-goal':goal(ctx);break;
      case 'flow-add':ctx.addAccount();break;
      case 'flow-undo':confirmUndo(ctx,id);break;
      case 'flow-bank':root.BankCheck.open(ctx);break;
      case 'flow-backup':case 'flow-restore':root.SecureBackup.open(ctx,name==='flow-backup'?'export':'restore');break;
      case 'flow-product':root.ProductFlows.open(ctx,{id});break;
      case 'flow-recurring':{
        const entry=ctx.state.recurringEntries.find(e=>e.id===id);
        const binding=root.AutoDebit?.rows(ctx.state).find(x=>x.plan.id===entry?.planId);
        root.ProductFlows.open(ctx,{entryId:id,cashId:binding?.cashId||''});break;
      }
      case 'flow-repeat':if(row)editor(ctx,'transfer','',row);break;
      default:editor(ctx,name.slice(5),id);
    }
    return true;
  }
  root.FlowUI={page,bindPage,tools,shortcuts,extras,handle,normal};
})(window);
