(function (root) {
  'use strict';
  const W = () => root.WB;
  const E = () => root.Engine;
  const esc = value => W().escape(String(value ?? ''));
  const entryTime = record => W().entryTime?.(record) || '';
  const money = value => W().money(Number(value) || 0);
  const number = value => new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 4 }).format(Number(value) || 0);
  const percent = value => `${((Number(value) || 0) * 100).toFixed(2)}%`;
  const signClass = value => W().privacy ? '' : Number(value) >= 0 ? 'positive' : 'negative';
  const signed = value => W().privacy ? '••••••' : `${Number(value) > 0 ? '+' : Number(value) < 0 ? '−' : ''}${money(Math.abs(Number(value) || 0))}`;
  const holdings = (category = 'all') => W().filterHoldings(category);
  const platformLabel = id => E().platforms?.find(p => p.id === id)?.label || id || '未指定平台';
  const categoryLabel = id => (E().categories.find(c => c.id === id) || {}).label || id;
  const ownerLabel = item => item.owner || '未指定所属人';
  const effectiveQuantity = item => typeof E().effectiveQuantity === 'function' ? E().effectiveQuantity(item) : item.quantity;
  const unitBasis = item => Number(effectiveQuantity(item)) > 0 ? E().costValue(item) / Number(effectiveQuantity(item)) : item.unitCost;
  const hasDailyPrice = item => item.valuationMode !== 'amount' && item.previousPriceKnown !== false && item.previousPrice !== null && item.previousPrice !== undefined && item.previousPrice !== '' && Number.isFinite(Number(item.previousPrice)) && Number(item.previousPrice) > 0;
  const holdingCash = item => typeof E().distributionSummary === 'function' ? E().distributionSummary(item).cashReceived : item.dividend;
  const holdingAppliedFee = item => typeof E().holdingFees === 'function' ? E().holdingFees(item).appliedFee : item.fees;
  const feeLabel = item => ({included:'费用已含成本',estimate:'费用估算',actual:'实际费用',legacy:'原费用记录'}[item.feeMode || 'legacy'] || '费用待核对');
  const today = () => W().todayLocal?.() || new Date(Date.now() + 8 * 3600000).toISOString().slice(0,10);
  const historical = item => typeof E().historicalReturn === 'function'
    ? E().historicalReturn(item, {asOf:item.valuationDate || today()})
    : {available:false,reason:'持有收益计算准备中',profit:null,holdingReturn:null,days:null};
  const total = (items, fn) => items.reduce((value, item) => value + (Number(fn(item)) || 0), 0);
  const field = (label, id, value, suffix, extra = '') => `<label class="field"><span>${label}${suffix ? ` <span class="muted">${suffix}</span>` : ''}</span><input class="input" id="${id}" type="number" value="${esc(value)}" ${extra}></label>`;
  const kpi = (label, value, hint, cls = '') => `<article class="kpi-card"><div class="kpi-label">${label}</div><div class="kpi-value ${cls}">${value}</div><div class="kpi-meta">${hint}</div></article>`;
  const cards = (title, subtitle, body, action = '') => `<section class="card"><div class="card-head"><div><h2 class="card-title">${title}</h2>${subtitle ? `<p class="card-subtitle">${subtitle}</p>` : ''}</div>${action}</div><div class="card-body">${body}</div></section>`;

  function costSummary(rows) {
    const known = rows.filter(h => h.costPending !== true);
    const pending = rows.length - known.length;
    const gain = total(known, E().profit);
    const cost = total(known, E().costValue);
    const unavailable = pending && !known.length;
    return {
      known, pending, unavailable,
      gain: unavailable ? '待补成本' : signed(gain),
      cost: unavailable ? '待补成本' : money(cost),
      rate: unavailable ? '待补成本' : W().privacy ? '••••' : cost ? percent(gain / cost) : '—',
      cls: unavailable ? 'muted' : signClass(gain),
      note: pending && known.length ? '<div class="asset-code">仅已知部分</div>' : ''
    };
  }

  function holdingCost(h, fundMoneyView) {
    if (h.costPending === true) return '<span class="muted">待补成本</span>';
    if (fundMoneyView || h.valuationMode === 'amount') return money(E().costValue(h));
    return W().privacy ? '••••' : number(unitBasis(h));
  }

  function holdingProfitCell(h) {
    if (h.costPending === true) return '<td class="muted">待补成本</td>';
    const profit = E().profit(h);
    return `<td class="${signClass(profit)}">${signed(profit)}</td>`;
  }

  function renderHoldings(category = 'all', search = '') {
    const fundMoneyView=['fund','qdii','bond','mutual'].includes(category);
    const query = String(search).trim().toLowerCase();
    const rows = holdings(category).filter(h => !query || [h.name, h.code, platformLabel(h.platform), h.indexLabel, ownerLabel(h)].some(v => String(v || '').toLowerCase().includes(query)));
    const chipList = W().page === 'funds' ? [{id:'fund',label:'全部基金'}, ...E().categories.filter(c=>['qdii','bond','mutual'].includes(c.id))] : category === 'all' ? [{id:'all',label:'全部投资资产'},...E().categories] : E().categories.filter(c=>c.id===category);
    const chips = chipList.map(c => `<button type="button" class="chip ${c.id === category ? 'active' : ''}" data-category="${esc(c.id)}" aria-pressed="${c.id === category}">${esc(c.label)}</button>`).join('');
    const value = total(rows, E().marketValue);
    const result = costSummary(rows);
    const body = rows.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th scope="col">产品名称 / 代码</th><th scope="col">持有平台</th>${fundMoneyView?'':'<th scope="col">持有份额</th>'}<th scope="col">${fundMoneyView?'投入总成本':'折合单位成本'}</th><th scope="col">净值 / 价格</th><th scope="col">市值</th><th scope="col">累计持仓盈亏</th><th scope="col">净值日期</th><th scope="col"><span class="visually-hidden">操作</span></th></tr></thead><tbody>${rows.map(h => `<tr><td class="name-cell"><div class="asset-name">${esc(h.name)} <span class="badge neutral">${esc(ownerLabel(h))}</span></div>${entryTime(h)}<div class="asset-code">${esc(h.code)} · ${esc(categoryLabel(h.category))}</div>${h.costPending === true ? '' : `<span class="badge neutral">${esc(feeLabel(h))}</span>`}${h.dividendMode ? `<span class="badge purple">${h.dividendMode === 'reinvest' ? '红利再投' : '现金红利'}</span>` : ''}</td><td>${esc(platformLabel(h.platform))}</td>${fundMoneyView?'':`<td>${h.valuationMode==='amount'?'按账户金额':W().privacy ? '••••' : number(effectiveQuantity(h))}</td>`}<td>${holdingCost(h, fundMoneyView)}</td><td>${h.valuationMode==='amount'?'按金额记录':W().privacy?'••••':number(h.price)}</td><td>${money(E().marketValue(h))}</td>${holdingProfitCell(h)}<td>${esc(h.navDate || '待补充')}</td><td>${root.FlowUI?.shortcuts?.(h,esc)||''}<button type="button" class="btn ghost small" data-action="detail" data-id="${esc(h.id)}">查看</button><button type="button" class="btn ghost small" data-action="edit-holding" data-id="${esc(h.id)}">维护持仓</button><button type="button" class="btn ghost small" data-action="holding-period" data-id="${esc(h.id)}">持有与分红</button><button type="button" class="btn ghost small" data-action="plan-new" data-holding-id="${esc(h.id)}">定投</button><button type="button" class="btn ghost small" data-action="dividends" data-id="${esc(h.id)}">分红记录</button></td></tr>`).join('')}</tbody><tfoot><tr><td colspan="${fundMoneyView?4:5}">筛选合计 · ${rows.length} 项持仓${result.pending ? ` · ${result.pending} 项待补成本` : ''}</td><td>${money(value)}</td><td class="${result.cls}">${result.gain}${result.note}</td><td colspan="2"></td></tr></tfoot></table></div>` : `<div class="empty-state"><h3>没有符合条件的持仓</h3><p>可以切换平台、资产类别，或清空搜索词。</p></div>`;
    const note = category === 'bond' ? '债券基金专题与基金记录共用同一笔持仓，资产只统计一次。' : category === 'qdii' ? '人民币份额按手动录入的人民币净值计入总资产。' : '支持按资产类别与持有平台查看，同一笔持仓只统计一次。';
    return `<section class="card"><div class="card-head"><div><h2 class="card-title">持仓明细 <span class="badge neutral">${rows.length} 项</span></h2><p class="card-subtitle">${note}</p></div><button class="btn secondary small" type="button" data-action="add-holding">添加持仓</button></div><div class="card-body"><div class="filters"><div class="chips" aria-label="资产类别">${chips}</div><label><span class="visually-hidden">搜索产品、代码、平台或所属人</span><input class="search-input" type="search" id="holding-search" placeholder="搜索产品、代码、平台或所属人" value="${esc(search)}" autocomplete="off"></label></div>${body}<p class="card-subtitle" style="margin-top:18px">${result.pending ? '待补成本的持仓已计入市值，暂不计入盈亏。' : ''}持仓损益按录入的费用与分红核算。费用已含成本时不再扣减；已并入份额或资产的再投红利不重复当现金收入。折合单位成本为持仓成本除以总份额，原录入成本在编辑中保留。无需填写前日市值；缺少前日价格只影响当日变化。</p></div></section>`;
  }

  function depositBranches(rows, family) {
    const asOf = today();
    const entries = E().projectionEntries(W().state).filter(e => e.group === 'deposit');
    const estimates = new Map(entries.map(e => [e.id, E().projectIncome(e, {asOf, enabledOverride:true})]));
    const groups = new Map();
    for (const item of rows) {
      const institution = item.institution || '待补充机构', owner = ownerLabel(item);
      const accountName = item.accountName || '未命名账户', key = JSON.stringify([owner,institution,accountName]);
      if (!groups.has(key)) groups.set(key, {owner,institution,accountName,rows:[]});
      groups.get(key).rows.push(item);
    }
    const optional = value => Number.isFinite(value) ? money(value) : '<span class="muted">待补充</span>';
    const metrics = [['fullTermIncome','到期总利息'],['maturityAmount','到期本息合计'],['remainingTermIncome','剩余利息']];
    function summary(items, account = false) {
      const amount = total(items, E().familyAssetValue);
      const values = metrics.map(([key,label]) => {
        const amounts = items.map(item => estimates.get(item.id)?.[key]).filter(Number.isFinite);
        const known = amounts.length, missing = items.length - known;
        const partial = missing && known ? ' · 已知部分' : '';
        const value = known ? optional(total(amounts, n => n)) : items.length ? '待补充' : '—';
        const hint = missing ? `${known} 笔可测算 · ${missing} 笔待补充` : items.length ? `${known} 笔${key === 'remainingTermIncome' ? ' · 从参考日起' : ' · 按各自到期日'}` : '暂无记录';
        return account
          ? `<span><small>${label}${partial}</small><strong>${value}</strong>${missing ? `<small>${hint}</small>` : ''}</span>`
          : kpi(label+partial,value,hint);
      }).join('');
      if (account) return `<span><small>账户资产小计</small><strong>${money(amount)}</strong></span>${values}`;
      const share = W().privacy || !family.assets ? '' : ` · 占家庭资产 ${percent(amount/family.assets)}`;
      return kpi('当前本金合计',money(amount),`${groups.size} 个账户 · ${rows.length} 笔${share}`) + values;
    }
    function row(item) {
      const p = estimates.get(item.id);
      const rate = p.rateKnown ? `${number(p.annualRate)}%` : '待补充';
      const type = item.depositType === 'certificate' ? '大额存单' : item.depositType === 'term' ? '定期存款' : '存款类型待补充';
      const term = p.fixedTerm ? `${number(item.termYears)}年期` : Number.isFinite(p.fullTermDays) ? `${number(p.fullTermDays)} 天 / ${p.dayBasis}` : '期限待补充';
      const remaining = p.remainingDays === null ? '剩余期限待补充' : p.remainingDays === 0 ? '已到期' : `剩余 ${number(p.remainingDays)} 天`;
      return `<tr>
        <td class="asset-identity"><strong>${esc(item.name)}</strong>${entryTime(item)}<div class="asset-code">${type} · ${term}</div></td>
        <td data-label="当前本金">${money(E().familyAssetValue(item))}<div class="asset-code">年利率 ${rate}</div></td>
        <td data-label="到期总利息" class="maturity-value">${optional(p.fullTermIncome)}</td>
        <td data-label="到期本息合计" class="maturity-value">${optional(p.maturityAmount)}</td>
        <td data-label="剩余利息">${optional(p.remainingTermIncome)}<div class="asset-code">${remaining}</div></td>
        <td data-label="起息与到期">${esc(item.startDate || '起息日待补充')}<div class="asset-code">至 ${esc(item.maturityDate || '到期日待补充')}</div></td>
        <td data-label="估值日期">${esc(item.valuationDate || '待补充')}</td>
        <td>${root.FlowUI?.shortcuts?.(item,esc)||''}<button type="button" class="btn ghost small" data-action="edit-family-asset" data-id="${esc(item.id)}">调整金额与资料</button></td>
      </tr>`;
    }
    const branches = [...groups.values()].map(account => `<details class="account-branch deposit-branch" open>
      <summary class="account-branch-summary">
        <div class="account-branch-info"><strong>${esc(account.institution)} <span class="badge neutral">${esc(account.owner)}</span></strong><span>${esc(account.accountName)} · ${account.rows.length} 笔</span></div>
        <div class="account-branch-stats">${summary(account.rows,true)}</div>
      </summary>
      <div class="table-wrap account-branch-table"><table class="data-table balance-table"><thead><tr>
        <th scope="col">产品 / 期限</th><th scope="col">当前本金 / 年利率</th><th scope="col">到期总利息</th><th scope="col">到期本息合计</th><th scope="col">剩余利息</th><th scope="col">起息日 / 到期日</th><th scope="col">估值日期</th><th scope="col">操作</th>
      </tr></thead><tbody>${account.rows.map(row).join('')}</tbody></table></div>
    </details>`).join('');
    const actions = '<div class="form-actions account-header-actions"><button type="button" class="btn secondary small" data-page="annual-income">查看年度收益测算</button><button type="button" class="btn primary small" data-action="add-family-asset" data-group="deposit">新增大额定期存款</button></div>';
    const empty = '<div class="empty-state"><h3>尚未录入大额定期存款</h3><p>填写本金、约定年利率和存款年限，即可预估到期本息。</p></div>';
    const note = `<div class="notice info projection-note"><div><strong>家庭资产只计本金。到期本息合计已包含到期总利息。</strong>
      <p>固定期限按本金 × 约定年利率 × 年数估算。自定义期限按实际天数和所选 360 或 365 天基准计算。剩余利息从参考日 ${esc(asOf)} 与起息日中较晚的一天算至到期，按全期天数占比分摊。</p>
      <p>各笔按持有至到期、一次还本付息估算，实际金额以合同为准。资料不全时，每列只合计可测算的记录。</p></div></div>`;
    return `<div class="kpi-grid balance-kpis deposit-kpis">${summary(rows)}</div>${note}${cards('大额定期存款 · 账户分支','按所属人、银行和账户汇总，展开查看每笔存款',`<div class="account-branches">${branches || empty}</div>`,actions)}`;
  }

  function liquidAssets(rows, family) {
    rows=rows.filter(r=>!r.excluded);
    const amount = total(rows,E().familyAssetValue);
    const transit=total(rows.filter(r=>r.inTransit),E().familyAssetValue);
    rows=rows.filter(r=>!r.inTransit);
    const cash = (W().state.holdings || []).filter(item => item.category === 'cash');
    const accounts = new Set(rows.map(item => JSON.stringify([item.owner,item.institution,item.accountName || item.name])));
    const dates = rows.map(item => item.valuationDate).filter(Boolean).sort();
    const metrics = kpi('流动资金合计',money(amount),transit?'含待到账 '+money(transit)+' · 可用 '+money(amount-transit):'按计入储蓄的人民币余额汇总') +
      kpi('资金账户',`${accounts.size} 个`,`${rows.length} 笔记录 · 按所属人、来源及账户区分`) +
      kpi('家庭资产占比',W().privacy ? '••••' : family.assets ? percent(amount/family.assets) : '—','按全部家庭资产计算') +
      kpi('最早余额日期',esc(dates[0] || '—'),dates.length ? `最近更新至 ${esc(dates[dates.length-1])}` : '尚未录入余额');
    const riskInfo = cash.length ? `投资账户现金 ${money(total(cash,E().marketValue))}（${esc([...new Set(cash.map(item=>platformLabel(item.platform)))].join('、'))}）已计入风险性收益。` : '投资账户现金在风险性收益中单列。';
    const note = `<div class="notice info"><div><strong>可用余额与待到账款项分开显示</strong><p>${riskInfo}请勿重复录入同一笔钱。已登记的账户可直接调整余额。</p></div></div>`;
    const table = rows.length ? `<div class="table-wrap"><table class="data-table balance-table"><thead><tr><th scope="col">账户 / 所属人</th><th scope="col">资金来源</th><th scope="col">当前余额</th><th scope="col">余额日期</th><th scope="col">年利率假设</th><th scope="col">操作</th></tr></thead>
      <tbody>${rows.map(item=>`<tr>
        <td class="asset-identity"><strong>${esc(item.name)}</strong> <span class="badge neutral">${esc(ownerLabel(item))}</span>${entryTime(item)}<div class="asset-code">${esc(item.accountName || '未命名账户')}</div></td>
        <td data-label="资金来源">${esc(item.institution)}</td>
        <td data-label="当前余额"><strong>${money(E().familyAssetValue(item))}</strong></td>
        <td data-label="余额日期">${esc(item.valuationDate)}</td>
        <td data-label="年利率假设">${Number.isFinite(item.expectedAnnualRate) ? number(item.expectedAnnualRate)+'%' : '未填写'}</td>
        <td>${root.FlowUI?.shortcuts?.(item,esc)||''}<button class="btn ghost small" data-action="flow-purpose" data-id="${esc(item.id)}">${esc(item.purpose||'用途')}</button><button type="button" class="btn secondary small" data-action="edit-family-asset" data-id="${esc(item.id)}">调整余额</button></td>
      </tr>`).join('')}</tbody></table></div>` : '<div class="empty-state"><h3>尚未录入流动资金</h3><p>添加活期账户或现金余额，记录资金来源和余额日期。</p></div>';
    const actions = '<div class="form-actions account-header-actions"><button type="button" class="btn primary small" data-action="add-family-asset" data-group="liquid">新增流动资金</button></div>';
    return `<div class="kpi-grid balance-kpis">${metrics}</div>${note}${cards('流动资金明细','年利率只用于年度收益测算，留空表示尚未设定。',table,actions)}`;
  }

  function wealthAccountBranches(rows, config, family) {
    const resultById = new Map(rows.map(item => [item.id, historical(item)]));
    const groups = new Map();
    rows.forEach(item => {
      const owner = String(item.owner || '');
      const institution = String(item.institution || '待补充机构');
      const accountName = String(item.accountName || '未命名账户');
      const key = JSON.stringify([owner,institution,accountName]);
      if (!groups.has(key)) groups.set(key,{owner,institution,accountName,rows:[]});
      groups.get(key).rows.push(item);
    });
    const principalKnown = item => Number.isFinite(Number(item.principal)) && item.principal !== null && item.principal !== '' && Number(item.principal) > 0;
    const income = value => Number.isFinite(value) ? `<span class="${signClass(value)}">${signed(value)}</span>` : '<span class="muted">待补充</span>';
    const ratio = value => Number.isFinite(value) ? (W().privacy ? '••••' : `<span class="${signClass(value)}">${percent(value)}</span>`) : '<span class="muted">待补充</span>';
    const knownProfit = item => Number.isFinite(resultById.get(item.id)?.profit) && item.hasCashFlows !== true;
    const summarize = items => ({
      principal:total(items.filter(principalKnown), item=>item.principal),
      amount:total(items,E().familyAssetValue),
      profit:total(items.filter(knownProfit),item=>resultById.get(item.id).profit),
      profitCount:items.filter(knownProfit).length,
      principalCount:items.filter(principalKnown).length,
      annualCount:items.filter(item=>resultById.get(item.id)?.available).length
    });
    const renderRows = items => items.map(item => {
      const r = resultById.get(item.id);
      const needsFlow = item.hasCashFlows === true;
      const annual = value => needsFlow ? '<span class="badge warning">需流水核算</span>' : r.available ? ratio(value) : '<span class="muted">待补充</span>';
      const reason = r.reason || (!r.available ? '请补充本金和持有日期或天数。' : '');
      const dates = item.startDate ? `${esc(item.startDate)} 至 ${esc(item.valuationDate || today())}` : Number.isFinite(r.days) && r.days >= 0 ? '按录入持有天数核算' : '尚未记录持有时间';
      return `<tr><td class="name-cell"><div class="asset-name">${esc(item.name)} <span class="badge neutral">${esc(ownerLabel(item))}</span></div>${entryTime(item)}<div class="asset-code">${esc(item.accountName || '未命名账户')}</div>${reason ? `<div class="asset-code" style="white-space:normal;max-width:280px">${esc(reason)}</div>` : ''}</td><td>${principalKnown(item) ? money(item.principal) : '<span class="muted">待补充本金</span>'}</td><td>${money(E().familyAssetValue(item))}</td><td>${Number.isFinite(r.days) && r.days >= 0 ? `${number(r.days)} 天` : '<span class="muted">待补充时间</span>'}<div class="asset-code">${dates}</div>${r.shortPeriod ? '<span class="badge warning">短期年化易放大</span>' : ''}</td><td>${needsFlow ? '<span class="badge warning">需流水核算</span>' : income(r.profit)}</td><td>${needsFlow ? '<span class="muted">需流水核算</span>' : ratio(r.holdingReturn)}</td><td>${annual(r.simpleAnnualized)}</td><td>${annual(r.compoundAnnualized)}</td><td>${esc(item.valuationDate || '待补充')}</td><td>${root.FlowUI?.shortcuts?.(item,esc)||''}<button type="button" class="btn ghost small" data-action="edit-family-asset" data-id="${esc(item.id)}">修改本金／金额／时间</button></td></tr>`;
    }).join('');
    const branches = [...groups.values()].map(account => {
      const s = summarize(account.rows);
      return `<details class="account-branch" open><summary class="account-branch-summary"><div class="account-branch-info"><strong>${esc(account.institution)} <span class="badge neutral">${esc(account.owner || '未指定所属人')}</span></strong><span>${esc(account.accountName)}</span></div><div class="account-branch-stats"><span><small>产品记录</small><strong>${account.rows.length} 笔</strong></span><span><small>当前金额合计</small><strong>${money(s.amount)}</strong></span><span><small>${s.profitCount === account.rows.length ? '累计持有收益' : '可核算部分持有收益'}</small><strong>${s.profitCount ? income(s.profit) : '<span class="muted">待补充</span>'}</strong><small>${s.annualCount} 笔可查看持有年化${s.profitCount < account.rows.length ? ` · ${account.rows.length-s.profitCount} 笔需资料／流水` : ''}</small></span></div></summary><div class="table-wrap account-branch-table"><table class="data-table"><thead><tr><th scope="col">产品 / 所属人</th><th scope="col">投入本金</th><th scope="col">当前金额</th><th scope="col">持有时间</th><th scope="col">累计持有收益</th><th scope="col">持有收益率</th><th scope="col">简单年化</th><th scope="col">复合年化</th><th scope="col">核对日期</th><th scope="col">操作</th></tr></thead><tbody>${renderRows(account.rows)}</tbody></table></div></details>`;
    }).join('');
    const all = summarize(rows);
    const current = family.categories.find(c=>c.id==='wealth').value;
    const empty = '<div class="empty-state"><h3>录入第一笔银行理财</h3><p>填写投入本金、当前金额和持有日期或天数，即可查看持有收益与历史年化。</p></div>';
    const actions = '<div class="form-actions account-header-actions" style="margin-top:0"><button type="button" class="btn secondary small" data-page="annual-income">未来收益情景（可选）</button><button type="button" class="btn primary small" data-action="add-family-asset" data-group="wealth">新增银行理财</button></div>';
    const note = `<div class="notice info projection-note"><div><strong>根据已录入的持有结果计算历史年化收益率</strong><p>累计持有收益按本金、当前金额及已录现金分配核算；简单年化＝持有收益率 × 365 ÷ 持有天数，复合年化按等价复利换算。短期持有的年化容易放大，不代表未来收益，也不会自动变成未来测算假设。产品存在追加投入、部分赎回等现金流时，需要流水核算，暂不展示单笔精确年化。</p><p>不同产品的本金与持有时间不同，本页不直接平均它们的年化收益率；请在各账户下逐笔比较。当前资产占家庭合计 ${W().privacy ? '••••' : family.assets ? percent(current/family.assets) : '—'}。</p></div></div>`;
    return `<div class="kpi-grid">${kpi('已录入投入本金',money(all.principal),`${all.principalCount} / ${rows.length} 笔已录入有效本金`)}${kpi('银行理财当前金额',money(current),'全部账户的当前资产金额')}${kpi(all.profitCount === rows.length ? '累计持有收益' : '可核算部分持有收益',all.profitCount ? signed(all.profit) : '待补充',`${all.profitCount} / ${rows.length} 笔可核算${all.profitCount < rows.length ? ` · ${rows.length-all.profitCount} 笔待补充` : ''}`,all.profitCount ? signClass(all.profit) : '')}${kpi('历史持有年化','逐笔查看',`${all.annualCount} / ${rows.length} 笔资料完整，不平均年化率`)}</div>${note}${cards(`${esc(config.label)} · 实际持有收益`,'按所属人、银行和账户分组；本金、当前金额和持有时间分别维护',`<div class="account-branches">${branches || empty}</div>`,actions)}`;
  }

  function familyAssets(group) {
    const configs = E().householdGroups || [
      {id:'deposit',label:'大额定期存款'}, {id:'wealth',label:'银行理财'},
      {id:'risk',label:'风险性收益'}, {id:'forex',label:'外汇'}, {id:'insurance',label:'保险'}, {id:'liquid',label:'流动资金'}
    ];
    const config = configs.find(c => c.id === group);
    if (!config || group === 'risk') return '<div class="empty-state">请从风险性收益板块查看投资持仓。</div>';
    const rows = (W().state.familyAssets || []).filter(item => item.group === group);
    const valueOf = item => E().familyAssetValue(item);
    const value = total(rows, valueOf);
    const family = E().familySummary(W().state);
    if (group === 'wealth') return wealthAccountBranches(rows, config, family);
    if (group === 'deposit') return depositBranches(rows, family);
    if (group === 'liquid') return liquidAssets(rows, family);
    const hiddenNumber = value => W().privacy ? '••••' : number(value);
    const optionalMoney = value => value === undefined || value === null || value === '' ? '待补充' : money(value);
    const date = value => value ? esc(value) : '待补充';
    const dateCount = rows.filter(item => item.valuationDate).length;
    const explanations = {
      deposit:'记录大额定期存款的本金、合同利率、到期日与计入资产金额；银行可自由填写。',
      wealth:'银行理财单独统计，按手动录入的最新资产金额汇总，并保留本金、估值日期与开放安排。',
      forex:'实际持有的外币资产按原币金额与录入汇率折算为人民币；持有机构可自由填写。',
      insurance:'保险资产金额、累计保费与保障额度分别记录，家庭资产合计只取“计入资产金额”。'
    };
    const heads = {
      deposit:['存款名称','银行／持有机构','本金','年利率','计入资产金额','到期日','估值日期','操作'],
      wealth:['理财名称','持有机构','计入资产金额','记录本金','到期／开放日','估值日期','操作'],
      forex:['资产名称','持有机构','币种','原币金额','折算汇率','人民币资产金额','估值日期','操作'],
      insurance:['保单名称','保险机构','计入资产金额','累计保费','保障额度','下次缴费日','估值日期','操作']
    };
    const cells = item => {
      const identity = `<td><div class="asset-name">${esc(item.name)} <span class="badge neutral">${esc(ownerLabel(item))}</span></div>${entryTime(item)}${item.note && !W().privacy ? `<div class="asset-code">${esc(item.note)}</div>` : ''}</td><td>${esc(item.institution || '待补充')}</td>`;
      const edit = `<td>${root.FlowUI?.shortcuts?.(item,esc)||''}<button type="button" class="btn ghost small" data-action="edit-family-asset" data-id="${esc(item.id)}">调整金额与资料</button></td>`;
      if (group === 'deposit') return `${identity}<td>${optionalMoney(item.principal)}</td><td>${item.annualRate === undefined || item.annualRate === null || item.annualRate === '' ? '待补充' : esc(number(item.annualRate))+'%'}</td><td>${money(valueOf(item))}</td><td>${date(item.maturityDate)}</td><td>${date(item.valuationDate)}</td>${edit}`;
      if (group === 'wealth') return `${identity}<td>${money(valueOf(item))}</td><td>${optionalMoney(item.principal)}</td><td>${date(item.maturityDate)}</td><td>${date(item.valuationDate)}</td>${edit}`;
      if (group === 'forex') return `${identity}<td>${esc(item.currency || '待补充')}</td><td>${hiddenNumber(item.foreignAmount)}</td><td>${number(item.fxRate)} CNY / ${esc(item.currency || '原币')}</td><td>${money(valueOf(item))}</td><td>${date(item.valuationDate)}</td>${edit}`;
      return `${identity}<td>${money(valueOf(item))}</td><td>${optionalMoney(item.premiumPaid)}</td><td>${optionalMoney(item.coverage)}</td><td>${date(item.nextPaymentDate)}</td><td>${date(item.valuationDate)}</td>${edit}`;
    };
    const table = rows.length ? `<div class="table-wrap"><table class="data-table"><thead><tr>${heads[group].map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows.map(item=>`<tr>${cells(item)}</tr>`).join('')}</tbody></table></div>` : `<div class="empty-state"><h3>尚未录入${esc(config.label)}</h3><p>可以新增记录，填写金额、持有机构与估值日期。</p></div>`;
    const insuranceNote = group === 'insurance' ? '<div class="notice info">“计入资产金额”由你按保单资料确认并手动填写，可记录现金价值及其日期。累计保费、保障额度均单独展示，不与资产金额相加；未确认的金额请先保留待补充。</div>' : '';
    return `<div class="kpi-grid">${kpi(`${esc(config.label)} · 人民币金额`,money(value),'纳入家庭总览，仅统计一次')}${kpi('资产记录',`${rows.length} 项`,'本类资产可分布在任意银行或机构')}${kpi('家庭资产占比',W().privacy?'••••':family.assets?percent(value/family.assets):'—','按家庭全部六类资产计算')}${kpi('估值日期已记录',`${dateCount} / ${rows.length} 项`,'日期由每项资产单独维护')}</div>${insuranceNote}${cards(`${esc(config.label)}明细`,explanations[group],table,`<button type="button" class="btn primary small" data-action="add-family-asset" data-group="${esc(group)}">新增${esc(config.label)}</button>`)}`;
  }

  function performance() {
    const rows = holdings();
    const mv = total(rows, E().marketValue);
    const result = costSummary(rows);
    const dividends = total(rows, holdingCash);
    const fees = total(result.known, holdingAppliedFee);
    const scope = result.pending ? `${result.pending} 项待补成本，已计入市值和配置占比。盈亏、收益率及另扣费用仅统计成本已知的持仓。` : '';
    const metrics = [
      kpi(result.pending ? '已知部分持仓盈亏' : '累计持仓盈亏', result.gain, result.pending ? `${result.known.length} / ${rows.length} 项成本已知` : '按当前持仓成本及已记录收支计算', result.cls),
      kpi('当前持仓市值', money(mv), result.unavailable ? '待补成本' : `${result.pending ? '已知部分成本' : '对应持仓成本'} ${result.cost}`),
      kpi('已记录现金红利', money(dividends), '再投红利按份额或资产体现，不重复当现金'),
      kpi('另行扣减费用', result.unavailable ? '待补成本' : money(fees), result.pending ? '仅统计成本已知的持仓' : '按费用口径汇总，成本中已含的不再扣')
    ].join('');
    const cats = E().categories.map(c => ({ ...c, rows: rows.filter(h => h.category === c.id) })).filter(c => c.rows.length);
    const platforms = [...new Set(rows.map(h => h.platform))];
    const contributionRows = cats.map(c => {
      const v = total(c.rows, E().marketValue), subset = costSummary(c.rows);
      return `<tr><td><span class="dot" style="background:${esc(c.color)}"></span>${esc(c.label)}</td><td>${money(v)}</td><td>${W().privacy ? '••••' : mv ? percent(v / mv) : '0.00%'}</td><td class="${subset.cls}">${subset.gain}${subset.note}</td><td class="${subset.cls}">${subset.rate}${subset.note}</td></tr>`;
    }).join('');
    const platformRows = platforms.map(platform => {
      const items = rows.filter(h => h.platform === platform), subset = costSummary(items);
      return `<tr><td>${esc(platformLabel(platform))}</td><td>${items.length} 项</td><td>${subset.cost}${subset.note}</td><td>${money(total(items, E().marketValue))}</td><td class="${subset.cls}">${subset.gain}${subset.note}</td></tr>`;
    }).join('');
    const dailyValues = cats.map(c => {
      const priced = c.rows.filter(hasDailyPrice);
      return {label:c.label, value:priced.length ? total(priced, E().dailyProfit) : null};
    });
    const maxDaily = Math.max(1, ...dailyValues.map(c => Math.abs(c.value)));
    const daily = dailyValues.map(({label, value:v}) => {
      if (v === null || W().privacy) return `<div class="allocation-row"><span>${esc(label)}</span><span class="muted">${v === null ? '待补前日数据' : '••••••'}</span></div>`;
      return `<div class="allocation-row"><div class="stat-row"><span>${esc(label)}</span><strong class="${signClass(v)}">${signed(v)}</strong></div><div class="progress-track" style="margin-top:8px"><div class="progress-fill" style="width:${Math.max(Math.abs(v) / maxDaily * 100, 1)}%;background:${v >= 0 ? '#bc4238' : '#376ba7'}"></div></div></div>`;
    }).join('');
    return `<div class="notice info">风险性收益板块 · 投资持仓损益。以下仅分析投资账户内的股票、ETF、基金及账户现金，家庭总资产请在总览查看。${scope}</div><div class="kpi-grid">${metrics}</div><div class="notice info" style="margin-bottom:24px">本页按录入的持仓快照计算盈亏。无需填写前日价格；缺少前日价格只会使当日变化待补，不影响当前持仓损益。费用估算只是可调整假设，已计入成本的费用不会重复扣除。</div><div class="grid-2">${cards('资产类别贡献', '同一持仓仅纳入一个资产类别', `<div class="table-wrap"><table class="data-table"><thead><tr><th>资产类别</th><th>当前市值</th><th>配置占比</th><th>持仓盈亏</th><th>盈亏 / 成本</th></tr></thead><tbody>${contributionRows || '<tr><td colspan="5">暂无持仓</td></tr>'}</tbody></table></div>`)}${cards('已知部分当日价格影响', '仅统计有可比前日价格的项目；无需手动填写前日市值', `<div class="allocation-list">${daily || '<p class="muted">暂无持仓</p>'}</div><p class="card-subtitle" style="margin-top:20px">这是价格变动影响，不包含当日入金、转账及未记录的交易。</p>`)}</div>${cards('投资账户盈亏对照', '仅风险性收益板块，按当前所选投资账户汇总', `<div class="table-wrap"><table class="data-table"><thead><tr><th>持有平台</th><th>持仓数量</th><th>持仓成本</th><th>当前市值</th><th>持仓盈亏</th></tr></thead><tbody>${platformRows || '<tr><td colspan="5">暂无持仓</td></tr>'}</tbody></table></div>`)}`;
  }

  function goals() {
    const goals = W().state.goals || [];
    const assets = Number(E().familySummary(W().state).assets) || 0;
    const goalCards = goals.map(g => { const current = Math.max(0, Number(g.current) || 0), target = Number(g.target) || 0, progress = target ? Math.min(current / target, 1) : 0; return `<article class="goal-card"><div class="stat-row"><h3 class="card-title">${esc(g.name)}</h3><span class="badge purple">${esc(g.years)} 年</span></div>${entryTime(g)}<div style="margin:20px 0 8px"><span class="muted">目标金额</span><div class="kpi-value" style="font-size:1.65rem">${money(target)}</div></div><div class="progress-track" role="progressbar" aria-label="${esc(g.name)}进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${W().privacy?0:Math.round(progress * 100)}"><div class="progress-fill" style="width:${W().privacy?0:progress * 100}%"></div></div><div class="stat-row" style="margin-top:12px"><span class="muted">已指定资金 ${money(current)}</span><strong>${W().privacy ? '••••' : percent(progress)}</strong></div><p class="card-subtitle">计划月投入 ${money(g.monthly)} · 当前为本地规划</p><button class="btn ghost small" data-action="edit-goal" data-id="${esc(g.id)}">编辑目标与资金</button></article>`; }).join('');
    const form = `<div class="form-grid">
      ${field('初始投入', 'goal-initial', !W().privacy && assets>0 ? assets.toFixed(2) : '', '元', 'min="0" step="0.01"')}
      ${field('目标金额', 'goal-target', '', '元', 'min="0.01" step="0.01"')}
      ${field('每月投入', 'goal-monthly', '', '元', 'min="0" step="0.01"')}
      ${field('积累期限', 'goal-years', '', '年', 'min="1" max="60" step="1"')}
      ${field('年化收益假设', 'goal-rate', '', '%', 'min="-20" max="30" step="any"')}
    </div><div class="form-actions">
      <button class="btn primary" type="button" data-action="goal-calculate">测算</button>
      <button class="btn secondary" type="button" data-action="goal-save">保存为目标</button>
    </div><p class="card-subtitle" style="margin-top:16px">初始投入可按家庭资产合计试算，请根据可用资金调整。只有点击保存才会创建目标。</p>`;
    return `<div class="notice info" style="margin-bottom:24px">目标测算基于你设定的投入和收益假设，不代表确定收益。各目标的已指定资金分别记录，不会把全部资产重复分配。</div><div class="goal-grid" style="margin-bottom:24px">${goalCards || '<div class="empty-state"><h3>创建第一个家庭目标</h3><p>可以先通过下方计算器试算。</p></div>'}</div><div class="grid-2">${cards('目标测算器', '按月投入，比较不同假设下的资金积累', form)}${cards('情景结果', '查看未来金额、资金缺口与所需月投入', '<div id="goal-results" aria-live="polite"><p class="muted">填写左侧参数，查看测算结果。</p></div>')}</div>`;
  }

  function research() {
    const notes = Array.isArray(W().state.researchNotes) ? W().state.researchNotes : [];
    const action = '<button class="btn primary small" type="button" data-action="add-research">新增记录</button>';
    const list = notes.map(note => `<article class="research-card">
      <div class="stat-row"><h3 class="card-title">${esc(note.title)}</h3>
        <span class="badge neutral">${esc(note.status || '待核对')}</span></div>
      ${entryTime(note)}
      <p style="white-space:pre-wrap">${W().privacy?'内容已隐藏':esc(note.body)}</p>
      ${note.source && !W().privacy ? `<p class="card-subtitle">资料来源 · ${esc(note.source)}</p>` : ''}
    </article>`).join('');
    const empty = '<div class="empty-state"><h3>暂无笔记</h3><p>可记录自己的观察、依据与待核对事项。</p></div>';
    return cards('我的笔记', '仅保存在本地账本', list ? `<div class="research-grid">${list}</div>` : empty, action);
  }

  function messages() {
    const notes = W().state.notifications || [];
    const unread = notes.filter(n => !n.read).length;
    const labels = { data: '数据', risk: '风险', goal: '目标', research: '投研', dividend: '分红', info: '提示', reminder: '提醒' };
    const actions = `<button class="btn secondary small" type="button" data-action="read-all" ${unread ? '' : 'disabled'}>全部标为已读</button>`;
    const body = notes.length ? notes.map(n => `<article class="notification-row ${n.read ? 'read' : ''}"><div class="notification-icon" aria-hidden="true">${W().icon(n.type === 'risk' ? 'shield' : n.type === 'goal' ? 'target' : 'bell')}</div><div class="notification-body"><div class="stat-row"><h3 class="card-title">${esc(n.title)} ${n.read ? '' : '<span class="badge purple">未读</span>'}</h3><span class="muted">${esc(n.date)}</span></div><p>${esc(n.body)}</p><div class="stat-row"><span class="badge neutral">${esc(labels[n.type] || '提示')}</span>${n.read ? '<span class="muted">已读</span>' : `<button type="button" class="btn ghost small" data-action="read-one" data-id="${esc(n.id)}">标为已读</button>`}</div></div></article>`).join('') : '<div class="empty-state"><h3>暂无消息</h3><p>本地账本暂时没有提醒。</p></div>';
    return `<div class="notice info" style="margin-bottom:24px">这里只显示本地账本中的提醒。</div>${cards(`消息中心 <span class="badge purple">${unread} 条未读</span>`, '把需要处理的事项集中在这里', body, actions)}`;
  }

  function fx() {
    const form = `<div class="form-grid"><label class="field"><span>原币币种</span><select id="fx-currency" class="select"><option value="USD">美元 USD</option><option value="HKD">港币 HKD</option></select></label>${field('原币金额', 'fx-amount', '', '', 'min="0" step="any"')}${field('折算汇率', 'fx-rate', '', '人民币 / 原币', 'min="0" step="any"')}</div><div class="notice info" id="fx-result" aria-live="polite" style="margin-top:20px">输入原币金额与假设汇率，查看人民币折算金额。</div>`;
    const scenario = `<p>以左侧输入的实际外币资产金额为基础，观察汇率单独变化的影响。</p><label class="field range-field" for="fx-shift"><span>汇率变化假设 <strong id="fx-shift-label">0%</strong></span><input id="fx-shift" type="range" min="-10" max="10" value="0" step="0.5"><span class="stat-row muted"><span>−10%</span><span>0%</span><span>+10%</span></span></label><div class="notice info" id="fx-impact" aria-live="polite" style="margin-top:24px">调整滑块，查看折算金额与差额。</div>`;
    return `${familyAssets('forex')}<div class="notice info" style="margin-bottom:24px">下方试算根据手动输入的汇率折算，不修改已录入的外汇资产。</div><div class="grid-2">${cards('人民币折算', '汇率为人工假设，可自行修改', form)}${cards('汇率敏感性', '其他因素不变，仅观察汇率变化', scenario)}</div>`;
  }

  function settings() {
    const storage = `<div class="stat-row"><span>保存位置</span><strong>当前浏览器</strong></div>
      <div class="stat-row"><span>汇总币种</span><strong>人民币 CNY</strong></div>
      <p class="card-subtitle" style="margin-top:18px">清理浏览器数据可能导致记录丢失。建议定期备份并妥善保管导出的文件。</p>
      <div class="form-actions">
        <button type="button" class="btn primary" data-action="export-json">导出完整备份</button>
        <button type="button" class="btn secondary" data-action="restore-json">恢复备份</button>
        <button type="button" class="btn ghost" data-action="export-csv">导出持仓 CSV</button>
      </div>`;
    const rules = `<ul class="task-list">
      <li class="task-row">初次使用时账本为空。可手动录入资产、价格和日期。</li>
      <li class="task-row">投资持仓可按平台筛选，家庭总资产仍按全部账户汇总。</li>
      <li class="task-row">资金变动只写入本地账本，不发起真实交易。</li>
      <li class="task-row">手动保存资产记录后，可在资产记录页重新下载 Excel。</li>
    </ul>`;
    return `<div class="grid-2">${cards('本地数据与备份', '备份文件包含账本记录', storage)}${cards('账本说明', '数据由你录入和维护', rules)}</div>`;
  }

  root.Views = { familyAssets, holdings: renderHoldings, performance, goals, research, messages, fx, settings };
})(typeof window !== 'undefined' ? window : globalThis);
