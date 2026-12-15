(function (root) {
  'use strict';
  const instant = value => typeof value==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value));
  const clock = at => new Date(new Date(at).getTime()+8*3600000).toISOString().slice(0,19).replace('T',' ');
  const adjusted = row => [row?.lastAdjustedAt,row?.modifiedAt,row?.updatedAt].find(instant);
  const cents = value => Math.round(value*100);
  const delta = (now, before) => (cents(now)-cents(before))/100;
  const amount = n => Number(Number(n).toLocaleString('en-US',{useGrouping:false,minimumFractionDigits:2,maximumFractionDigits:2}));
  function valid(history, groups) {
    if (history===undefined) return true;
    return Array.isArray(history) && history.every(record=>{
      if (!instant(record?.at) || !Number.isSafeInteger(cents(record.total)) || !Number.isFinite(record.total) ||
          (record.flowCount!==undefined && (!Number.isSafeInteger(record.flowCount)||record.flowCount<0)) ||
          (record.savingsGoal!==undefined && (!Number.isFinite(record.savingsGoal)||record.savingsGoal<0)) ||
          !Array.isArray(record.items) || record.items.length!==groups.length) return false;
      const rows = new Map(record.items.map(r=>[r?.key,r]));
      return groups.every(g=>typeof rows.get(g.id)?.name==='string' && Number.isFinite(rows.get(g.id).value) && Number.isSafeInteger(cents(rows.get(g.id).value)));
    });
  }
  function capture(summary,at,state) {
    const snap={at,total:amount(summary.assets),items:summary.categories.map(c=>({key:c.id,name:c.label,value:amount(c.value)}))};
    if(state){
      snap.flowCount=rowsOf(state,'flows').length;
      snap.savingsGoal=state.savingsGoals?.[clock(at).slice(0,4)]||0;
    }
    return snap;
  }
  const rowsOf=(s,k)=>Array.isArray(s[k])?s[k]:[];
  function through(state,snap) {
    const flows=rowsOf(state,'flows');
    return Number.isSafeInteger(snap.flowCount)?flows.slice(0,snap.flowCount):
      flows.filter(f=>Date.parse(f.at)<=Date.parse(snap.at));
  }
  function growth(state,nowISO=new Date().toISOString(),closing) {
    const today=clock(nowISO).slice(0,10),year=Number(today.slice(0,4)),start=year+'-01-01';
    const cutoff=Date.parse(nowISO),yearStart=Date.parse(start+'T00:00:00+08:00');
    const flows=rowsOf(state,'flows'),history=rowsOf(state,'wealthHistory');
    let basisAt,opening,carried=0;
    function observe(at,total) {
      const t=Date.parse(at);
      if(!Number.isFinite(total)||!Number.isFinite(t)||t>cutoff)return;
      const old=Date.parse(basisAt);
      if(!basisAt || (t<yearStart ? old>=yearStart||t>=old : old>=yearStart&&t<old)){
        basisAt=at;
        opening=cents(total);
      }
    }
    const base=state.flowBaseline;
    observe(base?.at,base?.assets);
    let inflow=0,outflow=0,income=0,adjustment=0,scope=0,transfer=0;
    const transfers=new Set();
    for(const f of flows){
      const t=Date.parse(f.at);
      if(t>cutoff)continue;
      const internal=f.type==='transfer'&&!f.income&&!f.expense;
      if(internal)transfers.add(f.id);
      const day=f.date||clock(f.at).slice(0,10);
      if(t<yearStart)observe(f.at,f.assetsAfter);
      else observe(f.at,f.assetsBefore);
      if(day<start){
        if(t>=yearStart)carried+=cents(f.delta||0);
        continue;
      }
      if(day>today)continue;
      inflow+=cents(f.income||0);
      outflow+=cents(f.expense||0);
      income+=cents(f.earnings||0);
      adjustment+=cents(f.adjustment||0);
      scope+=cents(f.scope||0);
      if(internal)transfer+=cents(f.amount);
      if(f.undoOf&&transfers.has(f.undoOf))transfer-=Math.abs(cents(f.amount));
    }
    for(const r of history)if(!base||Date.parse(r.at)>=Date.parse(base.at))observe(r.at,r.total);
    closing=amount(closing??root.Engine.familySummary(state).assets);
    const net=inflow-outflow,change=net+income;
    opening=(opening??cents(closing))+carried;
    const assetChange=cents(closing)-opening;
    const goal=state.savingsGoals?.[year]||0;
    return {year,goal,basisAt:basisAt||nowISO,opening:opening/100,closing,carried:carried/100,
      inflow:inflow/100,outflow:outflow/100,net:net/100,income:income/100,change:change/100,
      adjustment:adjustment/100,scope:scope/100,transfer:transfer/100,assetChange:assetChange/100,
      adjustedChange:(assetChange-adjustment-scope)/100,
      unattributed:(assetChange-change-adjustment-scope)/100};
  }
  const collections=['familyAssets','holdings','recurringPlans','recurringEntries','goals','researchNotes'];
  const singles=['goldPlan','incomeScenario'];
  function signature(value) {
    return JSON.stringify(value,(k,v)=>{
      if (['lastAdjustedAt','modifiedAt','updatedAt','createdAt'].includes(k)) return undefined;
      if (v && typeof v==='object' && !Array.isArray(v)) return Object.fromEntries(Object.keys(v).sort().map(x=>[x,v[x]]));
      return v;
    });
  }
  function tracker(){
    let baseline;
    function remember(s) {
      baseline={liabilities:s.liabilities};
      for(const k of collections) baseline[k]=new Map(rowsOf(s,k).filter(x=>x?.id).map(x=>[x.id,{data:signature(x),at:adjusted(x)}]));
      for(const k of singles) if(s[k]) baseline[k]={data:signature(s[k]),at:adjusted(s[k])};
    }
    function stamp(s,at) {
      if(!baseline) return;
      function mark(x,old){
        if(!old || old.data!==signature(x)) x.lastAdjustedAt=at;
        else if(old.at && !x.lastAdjustedAt) x.lastAdjustedAt=old.at;
      }
      for(const k of collections) for(const x of rowsOf(s,k)) if(x?.id) mark(x,baseline[k].get(x.id));
      for(const k of singles) if(s[k]) mark(s[k],baseline[k]);
      if(s.liabilities!==baseline.liabilities) s.liabilitiesAdjustedAt=at;
    }
    return {remember,stamp};
  }
  function entryTime(row) {
    const at=adjusted(row);
    if(!at) return '<small class="entry-time unknown">上次修改 · 暂无记录</small>';
    const label=clock(at), today=label.slice(0,10)===clock(Date.now()).slice(0,10);
    return `<small class="entry-time${today?' recent':''}" title="北京时间 ${label}">上次修改 <time datetime="${new Date(at).toISOString()}">${label}</time></small>`;
  }
  function create(W) {
    const {escape:esc,icon,money,fmtSigned:signed}=W;
    const all=()=>W.state.wealthHistory||[];
    const nameMap={liquid:'liquid',deposit:'deposits',wealth:'wealth',risk:'risk',forex:'fx',insurance:'insurance'};
    const rowValue=(record,key)=>record?.items.find(item=>item.key===key)?.value;
    const tone=d=>d>0?'gain':d<0?'loss':'flat';
    const rate=(d,base)=>base===0?'—':(d/base>0?'+':'')+(100*d/base).toFixed(2)+'%';
    function difference(now,before,percent=false) {
      if (W.privacy) return '••••••';
      if (before==null) return '—';
      const d=delta(now,before);
      return `<span class="movement ${tone(d)}">${percent?rate(d,before):signed(d)}</span>`;
    }
    function top() {
      const latest=all().at(-1);
      const changed=latest&&!W.privacy?W.familySummary.categories.filter(c=>amount(c.value)!==rowValue(latest,c.id)).length:0;
      return `<button class="record-status" data-page="history" title="查看资产记录，时间为北京时间">${changed?`<span class="has-changes">${changed} 类金额有变化</span>`:''}${icon('history')}${latest?'上次保存 '+clock(latest.at):'尚未保存资产记录'}</button>
        <button class="btn primary save-record" data-action="save-history" title="记录家庭总额和六类资产，同时下载 Excel" aria-label="保存记录并导出 Excel">${icon('save')}<span>保存记录<span class="long-label">并导出 Excel</span></span></button>`;
    }
    function exportButton(){
      return `<button class="btn secondary" data-action="export-history" ${!all().length?'disabled':''}>${icon('download')}重新下载 Excel</button>`;
    }
    let mode='allocation', layout='grid';
    const icons={
      deposit:'<path d="M3 10h26L16 3zM4 26h24v3H4z" fill="currentColor"/><path d="M7 12v11m6-11v11m6-11v11m6-11v11" stroke="currentColor" stroke-width="3"/><circle cx="16" cy="7.5" r="1.6" fill="white"/>',
      wealth:'<rect x="6" y="5" width="20" height="23" rx="4" fill="currentColor"/><path d="M11 19l4-5 3 2 4-6M11 23h10" stroke="white" stroke-width="2.3"/><path d="M19 10h3v3" stroke="white" stroke-width="2"/>',
      risk:'<rect x="4" y="19" width="5" height="9" rx="1.4" fill="currentColor"/><rect x="13" y="15" width="5" height="13" rx="1.4" fill="currentColor"/><rect x="22" y="10" width="5" height="18" rx="1.4" fill="currentColor"/><path d="m4 14 8-7 6 3 8-7m-5 0h5v4" stroke="currentColor" stroke-width="2.4"/>',
      forex:'<circle cx="16" cy="16" r="12" stroke="currentColor" stroke-width="2.4"/><path d="M4 16h24M6 10q10 4 20 0M6 22q10-4 20 0M16 4c-8 4-8 20 0 24 8-4 8-20 0-24Z" stroke="currentColor" stroke-width="1.8"/>',
      insurance:'<path d="M16 2 28 7v8q-1 9-12 15Q5 24 4 15V7z" fill="currentColor"/><path d="m10 15 4 4 8-8" stroke="white" stroke-width="2.6"/>',
      liquid:'<path d="m5 9 17-6q2 0 2 2v3M6 9h19a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3" fill="currentColor"/><path d="M28 14h-6a4 4 0 0 0 0 8h6" fill="white"/><circle cx="22.5" cy="18" r="1.6" fill="currentColor"/>'
    };
    function categoryArt(key){
      return `<svg aria-hidden="true" viewBox="0 0 32 32" width="25" height="25" stroke-linejoin="round" stroke-linecap="round" fill="none">${icons[key]||''}</svg>`;
    }
    function curve(history,index) {
      if(W.privacy) return `<div class="track-empty">${icon('eyeoff')}金额已隐藏</div>`;
      if(history.length<2) return `<div class="track-empty">${icon('history')}<strong>${history.length?'已保存第一笔记录':'还没有资产记录'}</strong><span>${history.length?'再次保存，就能看到两次之间的变化。':'用顶部的「保存记录」记下第一笔。'}</span></div>`;
      const start=Math.max(0,Math.min(index-5,history.length-12));
      const data=history.slice(start,start+12),totals=data.map(r=>r.total);
      const min=Math.min(...totals),max=Math.max(...totals);
      const point=(n,i)=>[100*i/(data.length-1),max===min?50:86-72*((n-min)/(max-min))];
      const pts=totals.map(point),path='M'+pts.map(p=>p.join(' ')).join(' L');
      const sameDate=clock(data[0].at).slice(0,10)===clock(data.at(-1).at).slice(0,10);
      const short=at=>sameDate?clock(at).slice(11):clock(at).slice(2,10).replaceAll('-','/');
      return `<div class="trend-plot">
        <div class="curve-numbers"><span>最低 ${money(min)}</span><span>最高 ${money(max)}</span></div>
        <div class="curve-frame"><svg class="asset-curve" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="tint" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#ffbd0b" stop-opacity=".4"/><stop offset="1" stop-color="#ffcd26" stop-opacity=".02"/></linearGradient></defs>
          <path d="M0 14H100M0 50H100M0 86H100" stroke="#e6e1d5" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>
          <path d="${path} V100H0Z" fill="url(#tint)"/><path d="${path}" fill="none" stroke="#e59c0b" stroke-linejoin="round" stroke-width="2.6" vector-effect="non-scaling-stroke"/>
        </svg>
        ${pts.map(([x,y],i)=>`<button type="button" class="curve-point" data-action="view-record" data-index="${i+start}" aria-label="查看第 ${i+1+start} 次记录，${clock(data[i].at)}，${money(totals[i])}" aria-current="${i+start===index}" style="left:${x}%;top:${y}%"><span class="point-tip ${x<30?'tip-start':x>70?'tip-end':''} ${y<35?'tip-under':''}">${clock(data[i].at)}<b>${money(totals[i])}</b></span></button>`).join('')}
        </div><div class="curve-numbers"><span>${short(data[0].at)}</span><span>第 ${start+1}–${start+data.length} 次</span><span>${short(data.at(-1).at)}</span></div></div>`;
    }
    function allocation(summary){
      if(W.privacy)return `<div class="track-empty">${icon('eyeoff')}金额已隐藏</div>`;
      const rows=summary.categories,positive=rows.filter(c=>c.value>0);
      if(!positive.length)return `<div class="track-empty">${icon('wallet')}<strong>还没有可统计的余额</strong><button class="btn secondary small" data-action="choose-asset">添加资产</button></div>`;
      const largest=positive.reduce((a,b)=>a.value>=b.value?a:b);
      let running=0;
      const ratio=c=>(c.weight*100).toFixed(1)+'%';
      const donut=positive.map(c=>{
        const size=c.weight*100, gap=positive.length===1?0:Math.min(.55,size*.12);
        const start=running+gap/2;
        running+=size;
        return `<circle class="ring-slice" data-slice="${c.id}" data-page="${nameMap[c.id]}" cx="100" cy="100" r="83" stroke="${c.color}" pathLength="100" stroke-dasharray="${size-gap} ${100-size+gap}" stroke-dashoffset="${-start}" />`;
      }).join('');
      return `<div class="allocation-compact"><div class="asset-ring">
        <svg viewBox="0 0 200 200" width="200" height="200" aria-hidden="true" fill="none" stroke-width="24"><circle cx="100" cy="100" r="83" stroke="#f8f5ef"/><g transform="rotate(-90 100 100)">${donut}</g></svg>
        <div class="ring-label"><small>${esc(largest.label)}</small><b>${ratio(largest)}</b></div>
        ${rows.map(c=>`<div class="ring-label hover-label" data-highlight="${c.id}"><small>${esc(c.label)}</small><b>${ratio(c)}</b><span>${money(c.value,{compact:true})}</span></div>`).join('')}
        </div><div class="ring-legend">${rows.map(c=>`<button type="button" data-slice="${c.id}" data-page="${nameMap[c.id]}" aria-label="${esc(c.label)} · ${money(c.value)} · 查看明细"><i style="background:${c.color}"></i>${esc(c.label)}<b>${ratio(c)}</b></button>`).join('')}</div></div>`;
    }
    function coinStack(){
      return `<svg class="growth-coins" viewBox="0 0 76 72" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="stackRim"><stop stop-color="#dc8200"/><stop offset=".35" stop-color="#ffc129"/><stop offset=".57" stop-color="#ffe774"/><stop offset="1" stop-color="#ed8e09"/></linearGradient>
          <linearGradient id="stackFace" x2=".55" y2="1"><stop stop-color="#fff7b4"/><stop offset=".55" stop-color="#ffce37"/><stop offset="1" stop-color="#efa00c"/></linearGradient>
        </defs>
        <ellipse cx="37" cy="61" rx="34" ry="6" fill="#c57c0d" opacity=".14"/>
        ${[52,44,36].map(y=>`<g transform="translate(24 ${y})">
          <path d="M-18 0V5a18 6 0 0 0 36 0V0" fill="url(#stackRim)" stroke="#d47e11"/>
          <ellipse rx="18" ry="6" fill="#ffcd38" stroke="#ef990e"/><ellipse rx="15" ry="4.5" stroke="#fff094"/>
        </g>`).join('')}
        <g transform="translate(47 39) rotate(13)">
          <circle cy="3" r="21" fill="url(#stackRim)" stroke="#d57600"/>
          <circle r="21" fill="url(#stackFace)" stroke="#e79f00"/><circle r="19.5" stroke="#fff5a8"/>
          <circle r="15.5" fill="#ffc323" stroke="#d88905" stroke-width="1.6"/>
          <path d="M-7-8 0 1 7-8M-6 0H6M-6 5H6M0 1V10" stroke="#bd6905" stroke-width="3" stroke-linecap="round"/>
          <path d="M-12 11a16 16 0 0 0 24 0" stroke="#fff397" stroke-width="2" stroke-linecap="round"/>
        </g>
        <path d="M18 5Q19 15 27 16Q19 17 18 26Q17 17 9 16Q17 15 18 5M61 3Q61 9 67 10Q61 11 61 17Q60 11 55 10Q60 9 61 3" fill="#ed9c00"/>
      </svg>`;
    }
    function annualPanel(now){
      const g=growth(W.state,now.at,now.total);
      function metric(name,value){
        const wide=!W.privacy&&Math.abs(value)>=100000;
        const compact=wide?`<span class="growth-compact">${value<0?'−':'+'}${money(Math.abs(value),{compact:true})}</span>`:'';
        return `<div><span>${name}</span><b class="${W.privacy?'':tone(value)}" title="${signed(value)}">${wide?`<span class="growth-full">${signed(value)}</span>${compact}`:signed(value)}</b></div>`;
      }
      const ratio=!W.privacy&&g.goal>0 ? Math.max(0,g.net/g.goal) : 0;
      const progress=ratio>=1?'目标达成':(Math.floor(Math.max(0,cents(g.net))*1000/cents(g.goal||1))/10)+'%';
      const gap=delta(g.goal,g.net);
      const line=(name,value)=>`<div><dt>${name}</dt><dd>${value}</dd></div>`;
      const details=W.privacy?'':`<details class="growth-detail">
        <summary>核对增长来源 ${icon('arrow')}</summary>
        <div class="growth-breakdown">
          <dl>${line('期初基准 · '+clock(g.basisAt).slice(0,10),money(g.opening))}
          ${line('新资金流入',money(g.inflow))}${line('取用',money(g.outflow))}
          ${line('内部转账 · 不计新增',money(g.transfer))}${line('已登记收益',signed(g.income))}</dl>
          <dl>${line('资产合计变动',signed(g.assetChange))}
          ${line('余额校准',signed(g.adjustment))}${line('范围调整',signed(g.scope))}
          ${line('未归因差额',signed(g.unattributed))}${line('扣除校准和范围调整后',signed(g.adjustedChange))}</dl>
          <p>按北京时间统计，新增净储蓄为新流入减去取用。已确认净增长只含净储蓄和已登记的利息等投资收益。未归因差额可能来自估值变化或未记流水。${g.carried?'期初已计入往年补记 '+signed(g.carried)+'。':''}</p>
          <button class="chart-link" data-page="flows">查看资金流水 ${icon('arrow')}</button>
        </div></details>`;
      return `<section class="growth-panel" aria-label="${g.year} 年增长与攒钱目标">
        <div class="growth-metrics">
          ${metric('本年新增净储蓄',g.net)}<i aria-hidden="true">＋</i>${metric('已登记收益',g.income)}<i aria-hidden="true">＝</i>${metric('已确认净增长',g.change)}
        </div>
        <div class="growth-audit">
          <span>扣除校准和范围调整后 <b>${signed(g.adjustedChange)}</b></span>
          ${!W.privacy&&g.unattributed?`<span class="growth-gap">未归因 ${signed(g.unattributed)}</span>`:''}${details}
        </div>
        <div class="growth-target">
          ${coinStack()}<div class="growth-target-body">
          <div><strong>${g.year} 年攒钱目标</strong><button data-action="savings-goal" type="button">${icon('pencil')}${W.privacy?'设置目标':g.goal?'调整目标':'设置目标'}</button></div>
          ${W.privacy?'<span>金额已隐藏</span>':g.goal?`<div class="growth-bar" role="progressbar" aria-label="净储蓄目标进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100,ratio*100).toFixed(2)}"><i style="width:${Math.min(100,ratio*100)}%"></i></div>
          <div class="growth-caption"><span>目标 ${money(g.goal)}${gap>0?' · 还差 '+money(gap):gap<0?' · 超出 '+money(-gap):''}</span><b>${progress}</b></div>`:'<span>设个目标，看看今年攒下了多少。</span>'}</div>
        </div>
      </section>`;
    }
    function hero(now,before,summary,index,aligned=false) {
      const history=all(),live=!!summary,d=before?delta(now.total,before.total):0;
      const compare=before?`${live?(aligned?'最近两次变化':'较上次保存'):'较上次'} <b>${signed(d)}</b>${!W.privacy&&before.total!==0?' · '+rate(d,before.total):''}`:
        live&&!aligned?`${summary.assetCount} 项资产 · 人民币汇总`:'首次记录，作为后续对比基准';
      return `<div class="record-grid">
        <section class="asset-hero">
          <div class="hero-art" aria-hidden="true"><!--treasure--></div>
          <div class="hero-main"><div class="hero-caption">家庭资产合计 <span>${live?'CNY':'第 '+(index+1)+' 次记录'}</span>
           <button class="hero-eye" data-action="privacy" aria-label="${W.privacy?'显示':'隐藏'}家庭金额">${icon(W.privacy?'eyeoff':'eye')}</button></div>
          <div class="hero-total">${money(now.total)}</div>
          <div class="hero-change">${compare}</div></div>
          ${live?`<div class="hero-split"><div>家庭净资产<strong>${money(summary.netAssets)}</strong></div>
            <div>家庭负债 <button class="liability-edit" data-action="edit-liability" title="调整负债" aria-label="编辑家庭负债">${icon('pencil')}</button><strong>${money(summary.liabilities)}</strong>${entryTime({lastAdjustedAt:W.state.liabilitiesAdjustedAt})}</div></div>`:
            `<div class="hero-split saved-date"><div>记录时间 · 北京时间<strong>${clock(now.at)}</strong></div></div>`}
        </section>
        ${live?annualPanel(now):''}
        <section class="track-panel">
          ${live?`<div class="track-heading"><div class="chart-options" role="group" aria-label="切换资产图表">
            <button data-action="switch-chart" data-view="allocation" aria-pressed="${mode==='allocation'}">资产分布</button>
            <button data-action="switch-chart" data-view="trend" aria-pressed="${mode==='trend'}">资产走势</button></div>
            <button class="chart-link" data-page="history">历史记录 ${icon('arrow')}</button></div>
            <div class="track-view" data-chart="allocation" ${mode==='allocation'?'':'hidden'}>${allocation(summary)}</div>
            <div class="track-view" data-chart="trend" ${mode==='trend'?'':'hidden'}>${curve(history,index)}</div>`:
            `<div class="track-heading"><h2>家庭资产走势</h2><span>共 ${history.length} 次</span></div>${curve(history,index)}`}
        </section></div>`;
    }
    function overview(summary){
      const history=all(),last=history.at(-1),now=capture(summary,new Date().toISOString());
      const aligned=last&&now.total===last.total&&now.items.every(c=>c.value===rowValue(last,c.key));
      const prev=aligned?history.at(-2):last;
      return `${hero(now,prev,summary,history.length-1,aligned)}
        <div class="section-title-row mix-heading"><h2>资产明细</h2><span class="mix-hint">${W.privacy?"已隐藏金额":prev?(aligned?'最近两次变化 · 对比 ':'较上次保存 · ')+clock(prev.at):'按类别查看'}</span>
        <div class="mix-tools"><button class="chart-link" data-action="export-family-csv" aria-label="导出家庭资产总表 CSV">${icon('download')}<span>导出总表</span></button>
        <div class="layout-options" role="group" aria-label="明细显示方式"><button data-action="switch-layout" data-view="grid" aria-pressed="${layout==='grid'}" aria-label="卡片视图" title="卡片视图">${icon('overview')}</button><button data-action="switch-layout" data-view="list" aria-pressed="${layout==='list'}" aria-label="列表视图" title="列表视图">${icon('list')}</button></div></div></div>
        <div class="mix-grid" data-layout="${layout}">${summary.categories.map(c=>{
          const pending=c.id==='insurance'&&c.items.some(a=>a.currentValueKnown===false);
          const newest=c.items.map(adjusted).filter(Boolean).sort((a,b)=>Date.parse(b)-Date.parse(a))[0];
          return `<article class="mix-card" style="--accent:${c.color}" data-key="${c.id}">
          <div class="mix-label"><span class="category-art">${categoryArt(c.id)}</span>
          <button class="mix-open" data-page="${nameMap[c.id]}">${esc(c.label)}${icon('arrow')}</button></div>
          <button class="mix-add" data-action="${c.id==='risk'?'add-holding':'add-family-asset'}" data-group="${c.id}" aria-label="新增${esc(c.label)}" title="新增${esc(c.label)}">${icon('plus')}</button>
          <div class="mix-value">${money(c.value)}</div>
          <div class="mix-body"><span>${pending?'现金价值待确认':c.count+' 项记录'}${W.privacy?'':' · '+(100*c.weight).toFixed(1)+'%'}</span>${prev?difference(rowValue(now,c.id),rowValue(prev,c.id)):''}</div>
          <div class="mix-meter"><i style="width:${W.privacy?0:Math.min(100,Math.max(0,c.weight*100))}%"></i></div>
          <div class="mix-when">${entryTime({lastAdjustedAt:newest})}</div>
          </article>`;
        }).join('')}</div>`;
    }
    function switchView(kind,value){
      if(kind==='chart'&&['allocation','trend'].includes(value))mode=value;
      else if(kind==='layout'&&['grid','list'].includes(value))layout=value;
      else return;
      document.querySelectorAll(`[data-action="switch-${kind}"]`).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===value)));
      if(kind==='chart')document.querySelectorAll('[data-chart]').forEach(el=>el.hidden=el.dataset.chart!==mode);
      else document.querySelector('.mix-grid').dataset.layout=layout;
    }
    function highlight(element,on) {
      const group=element?.closest?.('.allocation-compact');
      if(!group)return;
      if(on)group.dataset.active=element.dataset.slice;
      else delete group.dataset.active;
      group.querySelectorAll('[data-slice]').forEach(t=>t.classList.toggle('lit',on&&t.dataset.slice===element.dataset.slice));
      group.querySelectorAll('[data-highlight]').forEach(t=>t.classList.toggle('lit',on&&t.dataset.highlight===element.dataset.slice));
    }
    function highlights(current,previous){
      if(W.privacy||!previous)return '';
      const changes=current.items.map(x=>({...x,change:delta(x.value,rowValue(previous,x.key))})).sort((a,b)=>b.change-a.change);
      const first=changes[0],last=changes.at(-1);
      const phrase=(item,label)=>`<span>${label} <b>${esc(item.name)}</b> <span class="movement ${tone(item.change)}">${signed(item.change)}</span></span>`;
      const best=first.change>0?phrase(first,'增加最多'):'';
      const worst=last.change<0?phrase(last,'减少最多'):'';
      return `<div class="record-highlights">${best||worst?best+worst:'六类资产金额均无变化'}</div>`;
    }
    function page(index) {
      const history=all();
      if(!history.length) return `<section class="card record-first">${icon('history')}<h2>还没有资产记录</h2><p>核对好各账户后，点击右上角「保存记录并导出 Excel」。</p><p>第一笔用作基准，从第二笔起就能看到总额和各类资产的变化。</p><button class="btn secondary" data-page="overview">回到家庭总览</button></section>`;
      if(!Number.isInteger(index)||index<0||index>=history.length) index=history.length-1;
      const now=history[index],prev=history[index-1];
      function row(label,current,past,isTotal){
        return `<tr class="${isTotal?'sum-line':''}"><th scope="row">${esc(label)}</th><td data-label="本次">${money(current)}</td><td data-label="上次">${past==null?'—':money(past)}</td><td data-label="增减">${difference(current,past)}</td><td data-label="幅度">${difference(current,past,true)}</td></tr>`;
      }
      return `<div class="record-pick"><label for="record-index">查看记录</label><select id="record-index" class="select">
        ${history.map((r,i)=>`<option value="${i}" ${index===i?'selected':''}>第 ${i+1} 次 · ${clock(r.at)}${i===history.length-1?'（最新）':''}</option>`).reverse().join('')}</select>
        <div class="step-record"><button class="btn ghost small" aria-label="上一笔记录" title="上一笔" data-action="view-record" data-index="${index-1}" ${prev?'':'disabled'}>${icon('arrow')}</button><button class="btn ghost small" aria-label="下一笔记录" title="下一笔" data-action="view-record" data-index="${index+1}" ${index<history.length-1?'':'disabled'}>${icon('arrow')}</button></div><span>${prev?'上次 · '+clock(prev.at):'首次保存'}</span></div>
        ${hero(now,prev,null,index)}
        <section class="card record-table"><div class="card-head"><h2 class="card-title">分项变化</h2><span>单位 · 人民币元</span></div>${highlights(now,prev)}
        <div class="table-wrap"><table class="data-table"><thead><tr><th>资产类别</th><th>本次金额</th><th>上次金额</th><th>增减金额</th><th>变动幅度</th></tr></thead>
        <tbody>${now.items.map(x=>row(x.name,x.value,rowValue(prev,x.key))).join('')}${row('家庭资产合计',now.total,prev?.total,true)}</tbody></table></div>
        <p class="record-note">变动包含存取款、转账及估值变化，不能直接视为投资收益。首次记录不计算增减，上次金额为零时不计算幅度。总额先汇总再保留到分，分项相加可能有分位差。</p></section>
        <p class="record-note">历史保存在当前浏览器，随账本备份一起导出。重新下载包含全部记录、最新两次对比，以及截至上次保存的增长来源和资金流水，不增加记录。</p>`;
    }
    return {top,overview,page,exportButton,all,switchView,highlight};
  }
  root.WealthHistory={entryTime,clock,valid,capture,create,tracker,growth,through};
})(window);
