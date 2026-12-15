(function () {
  'use strict';
  const E = window.Engine, H = window.WealthHistory;
  const STORAGE = 'guanlan.public.ledger.v1';
  const UPGRADE_BACKUP = STORAGE+'.backup.before-v0.5';
  const PREVIOUS_BACKUP = STORAGE+'.backup.previous';
  const V06_BACKUP = STORAGE+'.backup.before-v0.6';
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, x => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
  const decimal = value => {
    if(typeof value==='number')return Number.isFinite(value)?value:NaN;
    const text=String(value??'').trim().replace(/[．。]/g,'.').replace(/[,，]/g,'');
    return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)?Number(text):NaN;
  };
  const uid = prefix => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2,9)}`;
  const todayLocal = () => {const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
  const securityCodeKey = value => {const m=String(value||'').toLowerCase().match(/^(?:(?:sh|sz|bj)[.:]?)?(\d{6})(?:[.:](?:sh|sz|bj))?$/);return m?m[1]:'';};
  const holdingFlowsOnDate=(h,date)=>[...(h.transactions||[]),...(h.cashFlows||[]),...(h.distributions||[])].some(e=>e.date===date&&!['pending','planned','skipped'].includes(e.status));
  function bankSelect(value,liquid=false) {
    const banks=E.banks;
    const wallets=liquid?['现金','电子钱包']:[];
    const walletOptions=liquid?`<optgroup label="日常资金">${wallets.map(b=>`<option value="${b}" ${value===b?'selected':''}>${b}</option>`).join('')}</optgroup>`:'';
    return `<label class="field"><span>${liquid?'资金来源':'银行／持有机构'}</span><select class="select" name="institution" id="institution-select" required><option value="">${liquid?'请选择资金来源':'请选择银行'}</option>${walletOptions}${value&&!banks.includes(value)&&!wallets.includes(value)?`<option value="${esc(value)}" selected>${esc(value)}（已保存）</option>`:''}<optgroup label="银行">${banks.map(b=>`<option value="${b}" ${value===b?'selected':''}>${b}</option>`).join('')}</optgroup><option value="__other">${liquid?'其他来源，手动填写':'其他机构，手动填写'}</option></select></label><label class="field institution-other" hidden><span>${liquid?'其他来源':'其他机构名称'}</span><input class="input" name="institutionOther" disabled maxlength="80"></label>`;
  }
  const paths = {
    overview:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    stocks:'<path d="M3 17l5-6 4 3 8-10M15 4h5v5M4 21h17"/>',
    etf:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 10h18M10 10v11"/>',
    funds:'<path d="M3 8l9-5 9 5-9 5-9-5zm0 5 9 5 9-5M3 18l9 5 9-5"/>',
    bonds:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h6M9 11h6M9 15h3"/>',
    fx:'<path d="M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4"/>',
    performance:'<path d="M4 3v18h17M8 16v-5M13 16V7M18 16V4"/>',
    goals:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    research:'<path d="M4 4h6a3 3 0 0 1 3 3v14a4 4 0 0 0-4-2H4V4zm16 0h-4a3 3 0 0 0-3 3v14a4 4 0 0 1 4-2h3V4z"/>',
    messages:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
    data:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
    settings:'<circle cx="12" cy="12" r="3"/><path d="m9 3-1 3-3 1-2 3 2 2-1 4 3 2 3-1 2 3 3-1 1-3 3-1 2-3-2-2 1-4-3-2-3 1-2-3z"/>',
    eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff:'<path d="m3 3 18 18M10 5a12 12 0 0 1 12 7 18 18 0 0 1-4 5M6 6a18 18 0 0 0-4 6s4 7 10 7a12 12 0 0 0 5-1M10 10a3 3 0 0 0 4 4"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5"/>',
    download:'<path d="M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5"/>',
    check:'<path d="m5 12 4 4L20 5"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    shield:'<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3z"/><path d="m8 12 3 3 5-6"/>',
    close:'<path d="m6 6 12 12M6 18 18 6"/>',
    menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
    info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
    wallet:'<path d="M20 7V4H5a3 3 0 0 0 0 6h16v10H5a3 3 0 0 1-3-3V7m19 5h-6v5h6"/>',
    more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'
  };
  const icon = n => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[n] || paths.info}</svg>`;
  const unpackDraft=t=>window.LedgerCodec?.unpack(t)??t;
  const packDraft=s=>window.LedgerCodec?.pack(s)??s;
  let restored,originalDraftText='',draftReadProblem=false;
  try { originalDraftText=localStorage.getItem(STORAGE)||'';const raw=originalDraftText?JSON.parse(unpackDraft(originalDraftText)):null;restored=raw?E.migrateState(raw):null; } catch (_) {draftReadProblem=!!originalDraftText;}
  let lastStoredDraft=originalDraftText,externalDraftChanged=false;
  const validDate = value => typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
  const validYield = r => r===undefined||r===null||(Number.isFinite(r)&&r>-100&&r<=100);
  const validProjectionFields = a => validYield(a.expectedAnnualRate) && (!a.owner||E.owners.some(o=>o.id===a.owner)) && (!a.accountName||typeof a.accountName==='string') && (!a.startDate||validDate(a.startDate)) && (!a.startDate||!a.maturityDate||a.startDate<=a.maturityDate) && (a.dayBasis===undefined||a.dayBasis===360||a.dayBasis===365) && (!a.termYears||([1,2,3,5].includes(a.termYears)&&((a.group==='deposit'&&!a.startDate&&!a.maturityDate)||(validDate(a.startDate)&&validDate(a.maturityDate)&&a.maturityDate===E.addTermYears(a.startDate,a.termYears)))));
  const ownerSelect = value => `<label class="field"><span>账户所属人</span><select class="select" name="owner"><option value="">未指定所属人</option>${E.owners.map(o=>`<option value="${esc(o.id)}" ${value===o.id?'selected':''}>${esc(o.label)}</option>`).join('')}</select></label>`;
  const validHolding = h => h && validProjectionFields(h) && (h.valuationMode===undefined||['amount','shares'].includes(h.valuationMode)) && (h.valuationMode!=='amount'||(Number.isFinite(h.amount)&&h.amount>=0&&((Number.isFinite(h.totalCost)&&h.totalCost>=0)||(h.costPending===true&&h.totalCost===null&&h.investedCost==null)))) && typeof h.id==='string' && typeof h.name==='string' && h.name.trim() && typeof h.code==='string' && h.code.trim() && E.categories.some(c=>c.id===h.category) && E.platforms.some(p=>p.id===h.platform) && (!h.currency||h.currency==='CNY') && ['quantity','unitCost','price'].every(k=>Number.isFinite(h[k])&&h[k]>=0) && h.price>0 && (h.previousPrice===undefined||h.previousPrice===null||(Number.isFinite(h.previousPrice)&&h.previousPrice>0)) && ['dividend','fees'].every(k=>h[k]===undefined||(Number.isFinite(h[k])&&h[k]>=0)) && validDate(h.navDate) && Number.isFinite(E.marketValue(h)) && Number.isFinite(E.costValue(h)) && (h.investedCost===undefined||h.investedCost===null||(Number.isFinite(h.investedCost)&&h.investedCost>=0)) && (h.distributions===undefined||E.validDistributionLedger(h.distributions)) && (h.feeMode===undefined||['included','estimate','actual','legacy'].includes(h.feeMode)) && ['feeRatePct','minCommission','extraFeeAmount','sellFeeRatePct','sellTaxRatePct'].every(k=>h[k]===undefined||h[k]===null||(Number.isFinite(h[k])&&h[k]>=0));
  const validGoal = g => g && typeof g.id==='string' && typeof g.name==='string' && ['target','current','monthly','years'].every(k=>Number.isFinite(g[k])&&g[k]>=0) && g.target>0 && g.years>0 && g.years<=100 && (g.annualRate===undefined||(Number.isFinite(g.annualRate)&&g.annualRate>-100&&g.annualRate<=100));
  const validFamilyAsset = a => a && (!a.excluded||a.group==='liquid') && (!a.inTransit||a.group==='liquid') && validProjectionFields(a) && typeof a.id==='string' && typeof a.name==='string' && a.name.trim() && typeof a.institution==='string' && a.institution.trim() && ['deposit','wealth','forex','insurance','liquid'].includes(a.group) && (a.group!=='liquid'||((!a.currency||a.currency==='CNY')&&!a.startDate&&!a.maturityDate&&!a.termYears&&!(a.expectedAnnualRate<0))) && Number.isFinite(a.amount) && a.amount>=0 && (a.group!=='forex'||(typeof a.currency==='string'&&/^[A-Z]{3}$/.test(a.currency)&&a.currency!=='CNY'&&Number.isFinite(a.foreignAmount)&&a.foreignAmount>=0&&Number.isFinite(a.fxRate)&&a.fxRate>0&&Number.isFinite(a.foreignAmount*a.fxRate))) && validDate(a.valuationDate) && ['principal','premiumPaid','coverage','annualRate'].every(k=>a[k]===undefined||a[k]===null||(Number.isFinite(a[k])&&a[k]>=0)) && ['maturityDate','nextPaymentDate'].every(k=>!a[k]||validDate(a[k])) && (a.holdingDays===undefined||a.holdingDays===null||(Number.isFinite(a.holdingDays)&&a.holdingDays>=0)) && (a.cashDistributions===undefined||a.cashDistributions===null||(Number.isFinite(a.cashDistributions)&&a.cashDistributions>=0));
  const validState = s => s && (!window.AutoDebit||window.AutoDebit.valid(s)) && (!window.Flows || window.Flows.valid(s)) && (!window.BankCheck || window.BankCheck.valid(s)) &&
    (!s.savingsGoals || typeof s.savingsGoals==='object' && Object.entries(s.savingsGoals).every(([year,v])=>/^\d{4}$/.test(year)&&Number.isFinite(v)&&v>0)) && H.valid(s.wealthHistory,E.householdGroups) && s.version===1 && (!s.baseCurrency||s.baseCurrency==='CNY') && Array.isArray(s.holdings) && Array.isArray(s.goals) && Array.isArray(s.notifications) && Array.isArray(s.completedTasks) && Number.isFinite(s.liabilities) && s.liabilities>=0 && s.holdings.every(validHolding) && new Set(s.holdings.map(E.importKey)).size===s.holdings.length && new Set(s.holdings.map(h=>h.id)).size===s.holdings.length && Number.isFinite(E.summary(s).assets) && s.goals.every(validGoal) && s.notifications.every(n=>n&&typeof n.id==='string'&&typeof n.title==='string'&&typeof n.body==='string') && Array.isArray(s.familyAssets) && s.familyAssets.every(validFamilyAsset) && new Set(s.familyAssets.map(a=>a.id)).size===s.familyAssets.length && Number.isFinite(E.familySummary(s).assets) && (!s.researchNotes||(Array.isArray(s.researchNotes)&&s.researchNotes.every(n=>n&&typeof n.title==='string'&&typeof n.body==='string')));
  let draftRecoveryRequired=draftReadProblem||!!(originalDraftText&&!validState(restored));
  const WB = window.WB = {
    state: validState(restored) ? restored : E.initialState(),
    platform:'all', page:'overview', category:'all', search:'', privacy:false,projectionAsOf:todayLocal(),
    escape:esc, icon, todayLocal,
    num:n => Number(n || 0).toLocaleString('zh-CN', { maximumFractionDigits:4 }),
    pct:n => `${(Number(n || 0)*100).toFixed(2)}%`,
    money(n, opts = {}) {
      if (WB.privacy) return '••••••';
      const value = Number(n || 0);
      if (opts.compact && Math.abs(value) >= 10000) return `¥${(value / 10000).toFixed(2)}万`;
      return `¥${value.toLocaleString('zh-CN', {minimumFractionDigits:2,maximumFractionDigits:2})}`;
    },
    fmtSigned(n) { return WB.privacy ? '••••••' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${WB.money(Math.abs(n))}`; },
    filterHoldings(category = 'all') { return WB.state.holdings.filter(h => (WB.platform === 'all' || h.platform === WB.platform) && (category === 'all' || (category === 'fund' ? ['qdii','bond','mutual'].includes(h.category) : h.category === category))); }
  };
  paths.bell=paths.messages;paths.target=paths.goals;paths.liquid='<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/>';
  paths.deposits=paths.wallet;paths.wealth=paths.etf;paths.risk=paths.stocks;paths.insurance=paths.shield;paths['annual-income']=paths.performance;paths.ownership=paths.wallet;
  Object.defineProperty(WB, 'summary', {get:() => E.summary(WB.state, WB.platform)});
  Object.defineProperty(WB, 'familySummary', {get:() => E.familySummary(WB.state)});
  if (!WB.state.researchNotes) WB.state.researchNotes = [];
  const historyView=H.create(WB),editTracker=H.tracker();
  WB.entryTime=H.entryTime;
  let trackingEdits=false,recordIndex=null;
  paths.flows='<path d="M3 7h17m-5-5 5 5-5 5M21 17H4m5 5-5-5 5-5"/>';
  paths.history='<path d="M3 11a9 9 0 1 1 2.5 7M3 5v6h6M12 7v5l3 2"/>';
  paths.save='<path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM7 3v6h9V3M7 21v-7h10v7"/>';
  Object.assign(paths,{
    arrow:'<path d="m9 5 7 7-7 7"/>',
    pencil:'<path d="m4 16 12-12 4 4-12 12-5 1zM13 7l4 4"/>',
    list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.2M3 12h.2M3 18h.2" stroke-width="2"/>',
    rail:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
    ownership:'<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1c0-6 14-6 14 0v1M16 5a3 3 0 0 1 0 6m2 3q4 1 4 6"/>',
    deposits:'<path d="M2 8l10-5 10 5v1H2zM5 12v6m5-6v6m4-6v6m5-6v6M2 21h20"/>',
    wealth:'<ellipse cx="9" cy="6" rx="7" ry="3"/><path d="M2 6v10c0 2 3 3 7 3M2 11c0 2 3 3 7 3M16 6v3"/><circle cx="16" cy="16" r="5.5"/><path d="m14 14 2 2 2-2m-2 2v3"/>',
    gold:'<path d="m9 5-2 6h10l-2-6zM4 14l-2 6h9l-2-6zm11 0-2 6h9l-2-6z"/>',
    recurring:'<path d="M19 7a8.5 8.5 0 1 0 1 9M20 3v5h-5M12 8v4l3 2"/>',
    risk:'<path d="M2 12h5l3-8 4 16 3-8h5"/>',
    calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18M8 15h2"/>',
    coin:'<circle cx="12" cy="12" r="10" fill="#ffcf33" stroke="#d49600" stroke-width="1"/><circle cx="12" cy="12" r="7.6" stroke="#ffef95" stroke-width="1"/><path d="m8.5 7.7 3.5 4.4 3.5-4.4M9 12h6m-6 2.6h6M12 12v5" stroke="#75400b" stroke-width="1.65"/>'
  });
  let narrowSidebar=false;
  const closedGroups=new Set();
  const navGroups = [
    {label:'家庭资产',items:[['overview','家庭总览'],['flows','资金流水'],['history','资产记录'],['ownership','成员与账户'],['liquid','流动资金'],['deposits','大额定期存款'],['wealth','银行理财'],['risk','风险性收益'],['fx','外汇'],['insurance','保险'],['gold','黄金']]},
    {label:'风险板块明细',items:[['stocks','股票'],['etf','ETF'],['funds','基金'],['bonds','债券基金'],['recurring','定投计划与记录']]},
    {label:'决策与规划',items:[['annual-income','年度收益测算'],['performance','盈亏分析'],['goals','目标测算'],['research','研究与核验'],['messages','消息中心']]},
    {label:'管理',items:[['data','数据中心'],['settings','设置与说明']]}
  ];
  const titles = {
    overview:['家庭资产总览',''],
    flows:['资金流水','一笔记账同步两边余额，按实际发生日期统计净储蓄。'],
    history:['资产记录','每次保存都记录全家六类资产，按保存顺序对比。'],
    ownership:['家庭成员与账户','按成员和持有机构核对资产明细。'],
    liquid:['流动资金','记录银行活期、现金、电子钱包等账户的可用余额。'],
    deposits:['大额定期存款','查看每笔存款和各账户的到期总利息、本息合计与剩余利息。'],
    wealth:['银行理财','用本金、当前金额和持有时间，查看实际持有收益与年化。'],
    risk:['风险性收益','股票、ETF、基金及投资账户现金；收益与资产市值分别展示。'],
    insurance:['保险','分别记录计入资产金额、已缴保费与保障额度。'],
    gold:['黄金观察与计划','当前空仓可先记录未来计划，预算不计入家庭资产；黄金ETF沿用原持仓。'],
    stocks:['股票持仓','A 股持仓、行业分布与持仓损益。'],
    etf:['ETF 持仓','按指数与账户管理场内基金。'],
    funds:['基金持仓','公募基金、QDII 与债券基金统一管理。'],
    bonds:['债券基金','按平台汇总，独立关注净值、费用与集中度。'],
    recurring:['定投计划与记录','按扣款账户查看排期、每周预留和到账情况。'],
    fx:['外汇资产','记录实际持有的外币，并按录入汇率折算人民币。'],
    performance:['投资盈亏分析','风险性收益板块的持仓损益；与家庭资产合计分别统计。'],
    goals:['目标测算','把未来目标，换算成今天可以安排的投入。'],
    'annual-income':['年度收益测算','逐项调整配置金额、收益假设与期限，实时比较资产端年度收益。'],
    research:['研究与基本面核验','把判断写下来，把依据和待核验项留清楚。'],
    messages:['消息中心','集中处理与资产相关的提醒和待办。'],
    data:['数据中心','先核对，再入账；让每条持仓都有记录。'],
    settings:['设置与说明','本地存储、备份与使用说明。']
  };
  let chartRange = '1M';
  let modalReturnFocus;
  let importPreview = null;
  let pendingRestore = null;
  let pendingPrivateAction = null;
  let toastTimer;
  let persistenceAvailable = true;
  let projectionOverrides = {};
  let projectionOptions = {asOf:todayLocal(),horizonDays:365,maturityPolicy:'stop'};
  let projectionBudget = null;
  function loadProjectionScenario() {
    const saved=WB.state.incomeScenario;
    projectionOverrides={};projectionBudget=null;
    projectionOptions={asOf:todayLocal(),horizonDays:365,maturityPolicy:'stop'};
    if(saved&&validDate(saved.asOf)&&['stop','rollover'].includes(saved.maturityPolicy)){
      projectionOptions.asOf=saved.asOf;projectionOptions.maturityPolicy=saved.maturityPolicy;
      if(Number.isFinite(saved.budget)&&saved.budget>=0)projectionBudget=saved.budget;
      const keys=new Set(E.projectionEntries(WB.state).map(e=>e.key));
      for(const [key,v] of Object.entries(saved.overrides||{})){
        if(keys.has(key)&&v&&typeof v==='object'&&(v.amount===undefined||(Number.isFinite(v.amount)&&v.amount>=0))&&validYield(v.annualRate)&&(!v.startDate||validDate(v.startDate))&&(!v.maturityDate||validDate(v.maturityDate)))projectionOverrides[key]={...v};
      }
    }
    WB.projectionAsOf=projectionOptions.asOf;
  }
  loadProjectionScenario();
  function save(reason='edit') {
    if(draftRecoveryRequired){toast('原草稿已保留，当前空白视图不覆盖旧数据。请先导出原始草稿核对。');return false;}
    try {
      const previous=localStorage.getItem(STORAGE)||'';
      if(previous!==lastStoredDraft){externalDraftChanged=true;toast('另一个页面已更新账本，请刷新本页后再保存。当前存储不会被覆盖。');return false;}
      if(previous&&!localStorage.getItem(V06_BACKUP))localStorage.setItem(V06_BACKUP,previous);
      if(previous&&!localStorage.getItem(UPGRADE_BACKUP))localStorage.setItem(UPGRADE_BACKUP,previous);
      if(previous)localStorage.setItem(PREVIOUS_BACKUP,previous);
      if(WB.state.balanceReviews?.length){
        const latest=WB.state.balanceReviews.at(-1);
        for(const v of E.wealthValuations(WB.state)){
          if(!v.current)latest.accounts.find(a=>a.institution===v.institution&&a.owner===v.owner&&a.statement).statement.retired=true;
        }
      }
      if(trackingEdits && reason==='edit')editTracker.stamp(WB.state,new Date().toISOString());
      const serialized=packDraft(JSON.stringify(WB.state));
      localStorage.setItem(STORAGE,serialized);
      lastStoredDraft=serialized;
      persistenceAvailable=true;
      if(trackingEdits)editTracker.remember(WB.state);
      
      return true;
    }
    catch (_) { persistenceAvailable=false; return false; }
  }
  function unlockRecoveryForReplacement() {
    if(!draftRecoveryRequired)return true;
    try{if(originalDraftText&&!localStorage.getItem(UPGRADE_BACKUP))localStorage.setItem(UPGRADE_BACKUP,originalDraftText);draftRecoveryRequired=false;return true;}
    catch(_){toast('浏览器无法保留原始备份，请先导出原始草稿后处理存储空间。');return false;}
  }
  function toast(message) {
    if(draftRecoveryRequired)message+='（原草稿保护中，当前修改未保存）';
    if(externalDraftChanged)message+='（另一页面已更新，当前修改未保存；请刷新）';
    if(!persistenceAvailable)message+='（浏览器未允许保存，修改仅在当前页面保留）';
    clearTimeout(toastTimer);
    $('#toast-root').innerHTML = `<div class="toast">${icon('check')}<span>${esc(message)}</span></div>`;
    toastTimer = setTimeout(() => $('#toast-root').innerHTML = '', 3600);
  }
  function navHTML() {
    const unread = WB.state.notifications.filter(n => !n.read).length;
    return navGroups.map((g,i) => `<section class="nav-section ${closedGroups.has(i)?'folded':''}"><button class="nav-label" data-action="fold-nav" data-index="${i}" aria-expanded="${!closedGroups.has(i)}" aria-controls="nav-section-${i}">${g.label}${icon('arrow')}</button><div class="nav-items" id="nav-section-${i}">${g.items.map(([id,label]) => `<button class="nav-item ${WB.page === id ? 'active' : ''}" data-page="${id}" title="${label}" aria-label="${label}" ${WB.page === id ? 'aria-current="page"' : ''}><span class="nav-icon">${icon(id)}</span><span>${label}</span>${id==='messages'&&unread?`<span class="nav-count">${unread}</span>`:''}</button>`).join('')}</div></section>`).join('');
  }
  function dateCaption(){
    const date=H.clock(Date.now()).slice(0,10);
    return `<span class="today-caption">${icon('calendar')}${Number(date.slice(5,7))}月${Number(date.slice(8,10))}日<span>星期${'日一二三四五六'[new Date(date).getUTCDay()]}</span></span>`;
  }
  const investmentPages = new Set(['risk','stocks','etf','funds','bonds','performance']);
  function shell() {
    const scrollY=$(".sidebar")?.scrollTop||0;
    const [title, sub] = titles[WB.page];
    const groupPage={liquid:'liquid',deposits:'deposit',wealth:'wealth',fx:'forex',insurance:'insurance'}[WB.page];
    const pageControls=WB.page==='recurring'?'<button class="btn primary" data-action="plan-new">＋ 新增计划</button>':WB.page==='flows'?'<button class="btn secondary" data-page="history">查看资产记录</button>':WB.page==='history'?historyView.exportButton():investmentPages.has(WB.page) ? `<label class="visually-hidden" for="platform-filter">筛选风险板块账户</label><select id="platform-filter" class="select"><option value="all">全部投资账户</option>${E.platforms.filter(p=>WB.state.holdings.some(h=>h.platform===p.id)).map(p=>`<option value="${esc(p.id)}" ${p.id===WB.platform?'selected':''}>${esc(p.label)}</option>`).join('')}</select><button class="btn primary" data-action="add-holding">新增持仓</button><button class="btn secondary" data-action="import">导入持仓</button>` : `<button class="btn primary" data-action="${groupPage?'add-family-asset':'choose-asset'}" ${groupPage?'data-group="'+groupPage+'"':''}>${icon('plus')}新增${groupPage?'记录':'资产'}</button>`;
    $('#app').innerHTML = `<div class="app-shell${narrowSidebar?' narrow':''}">
      <div class="mobile-overlay" data-action="close-menu"></div>
      <aside class="sidebar" aria-label="主导航"><button class="brand" data-page="overview" aria-label="回到家庭总览"><span class="brand-mark">${icon('coin')}</span><span class="brand-name">观澜<span class="brand-sub">公开版</span></span></button><nav>${navHTML()}</nav><div class="sidebar-footer"><div class="local-status">${icon('shield')}<span>公开版 · 本地存储</span></div></div></aside>
      <main class="main"><header class="topbar"><div class="breadcrumb"><button class="btn ghost mobile-menu" data-action="menu" aria-label="展开导航">${icon('menu')}</button><button class="btn ghost icon-button rail-switch" data-action="toggle-nav" aria-pressed="${narrowSidebar}" title="收起或展开侧边栏" aria-label="切换侧边栏">${icon('rail')}</button><span class="public-label">观澜公开版</span><span class="breadcrumb-divider">/</span><strong>${navGroups.flatMap(g=>g.items).find(([id])=>id===WB.page)?.[1]||title}</strong></div><div class="top-actions">${historyView.top()}<button class="btn ghost icon-button" data-action="privacy" title="${WB.privacy ? '显示金额' : '隐藏金额'}" aria-label="${WB.privacy ? '显示金额' : '隐藏金额'}">${icon(WB.privacy ? 'eyeoff' : 'eye')}</button><button class="btn ghost icon-button" data-page="messages" aria-label="查看消息">${icon('messages')}${WB.state.notifications.some(n => !n.read) ? '<span class="notification-dot"></span>' : ''}</button></div></header>
      <div class="page-container">${WB.page!=='overview'&&WB.state.familyAssets.some(a=>a.group==='insurance'&&a.currentValueKnown===false)?'<div class="notice warning">保险现金价值待确认，暂不计入合计。</div>':''}<div class="page-header" data-current="${WB.page}"><div><h1 class="page-title">${title}</h1>${WB.page==='overview'?dateCaption():''}${sub?`<p class="page-subtitle">${sub}</p>`:''}</div><div class="page-actions">${WB.page==='overview'?`<button class="btn secondary" data-action="flow-share">分享卡</button><button class="btn primary fl-jot" data-action="flow-transfer">${icon('flows')}记一笔</button>`:WB.page==='ownership'?'<button class="btn secondary" data-action="flow-bank">快速对账</button>':''}${pageControls}</div></div>
      ${WB.page!=='recurring'&&WB.state.recurringEntries?.some(e=>e.status==='estimated'||e.status==='pending'&&e.autoReason)?`<div class="notice info au-reminder"><div><strong>定投有待核对的记录</strong><p>已预记 ${WB.state.recurringEntries.filter(e=>e.status==='estimated').length} 笔，已计入账面。${WB.state.recurringEntries.filter(e=>e.status==='pending'&&e.autoReason).length} 笔异常暂未入账。</p></div><button class="btn secondary small" data-page="recurring">去核对</button></div>`:''}
      <div id="page-content">${draftRecoveryRequired?'<div class="notice warning"><div><strong>原草稿需要核对，当前显示临时空账本。</strong><p>原始数据保留在原存储位置，当前操作不会覆盖。</p><button class="btn secondary small" data-action="export-original-draft">导出原始草稿</button></div></div>':''}${pageHTML()}</div><footer class="page-footer"><span>观澜 · 家庭投资工作台</span><span>人民币汇总 · 数据保存在当前浏览器 · v1.0</span></footer></div></main></div>`;
    if(scrollY&&$(".sidebar"))$(".sidebar").scrollTop=scrollY;
    postRender();
  }
  function kpi(label, value, meta, extra = '') {
    return `<div class="kpi-card ${extra}"><div class="kpi-label">${label}</div><div class="kpi-value">${value}</div><div class="kpi-meta">${meta}</div></div>`;
  }
  function dashboard() {
    const f=E.familySummary(WB.state),r=E.summary(WB.state);
    const pages={liquid:'liquid',deposit:'deposits',wealth:'wealth',risk:'risk',forex:'fx',insurance:'insurance'};
    const descriptions={liquid:'银行活期、现金和支付账户余额',deposit:'本金、约定利率与到期日',wealth:'各家机构的理财产品与市值',risk:'股票、ETF、基金及账户现金',forex:'原币余额、录入汇率与人民币值',insurance:'资产金额、已缴保费与保障额度'};
    const counts={risk:WB.state.holdings.length};
    for(const c of E.householdGroups)if(c.id!=='risk')counts[c.id]=WB.state.familyAssets.filter(a=>a.group===c.id&&!a.excluded).length;
    const missing=f.categories.filter(c=>!counts[c.id]).map(c=>c.label);
    return `${historyView.overview(f)}
      ${ownershipCards()}${annualSummaryCard()}<details class="overview-extra"><summary>每日结论与管理入口 ${icon('arrow')}</summary>
      <div class="grid-2 equal"><section class="card"><div class="card-head"><div><h2 class="card-title">每日结论</h2><p class="card-subtitle">基于已录入资产的本地摘要</p></div><span class="badge purple">本地汇总</span></div><div class="card-body"><div class="brief-item"><span class="brief-tag">总览</span><div><strong>已录入资产 ${WB.money(f.assets)}</strong><p>定期存款、银行理财、风险板块、外汇、保险与流动资金分别统计。${missing.length?'部分分类暂无记录，需补充后再判断家庭全貌。':'资产按各笔录入金额与估值日期汇总。'}</p></div></div><div class="brief-item"><span class="brief-tag teal">投资</span><div><strong>风险板块占家庭资产 ${WB.privacy?"••••":WB.pct(f.assets?f.riskAssets/f.assets:0)}</strong><p>当日价格影响 ${WB.fmtSigned(r.dailyProfit)}，仅来自已有前日价格的份额持仓。${r.dailyUnknownCount?`另有 ${r.dailyUnknownCount} 项金额快照未计入当日变动。`:''}</p></div></div><div class="brief-item"><span class="brief-tag amber">核对</span><div><strong>关注到期、估值日期与保单信息</strong><p>定期存款到期、理财开放安排、外币汇率、保单现金价值与缴费日期分别留存。</p></div></div></div></section><section class="card"><div class="card-head"><div><h2 class="card-title">家庭资产管理入口</h2><p class="card-subtitle">每一类资产都可以新增与调整金额</p></div></div><div class="card-body"><div class="family-quick-actions">${f.categories.map(c=>`<button class="family-quick-row" data-page="${pages[c.id]}"><span><i class="dot" style="background:${c.color}"></i>${esc(c.label)}</span><span class="muted">${descriptions[c.id]}</span></button>`).join('')}</div><div class="notice info" style="margin-top:20px;margin-bottom:0">${icon('info')}<div>“风险性收益”沿用你的板块名称：总览统计其资产市值，盈亏在投资分析中单独展示。</div></div></div></section></div></details>`;
  }
  function riskPage() {
    const s=WB.summary,all=E.summary(WB.state);
    return `<div class="notice info">${icon('info')}<div><strong>这是家庭资产中的“风险性收益”板块。</strong><p>仅展示已录入的账户。选择平台可筛选投资明细。</p></div></div><div class="kpi-grid">${kpi(WB.platform==='all'?'风险板块资产':'当前账户资产',WB.money(s.assets),'按已录入持仓与现金汇总','featured')}${kpi('已投资产市值',WB.money(s.investmentValue),'不含投资账户现金')}${kpi(s.dailyUnknownCount?'最近价格涨跌（已知部分）':'最近价格涨跌（非累计）',`<span class="${s.dailyProfit>=0?'positive':'negative'}">${WB.fmtSigned(s.dailyProfit)}</span>`,'最近估值日价格变化，不代表持仓累计盈利')}${kpi(WB.filterHoldings().some(h=>h.costPending)?'累计持仓损益（已知部分）':'累计持仓损益',`<span class="${s.profit>=0?'positive':'negative'}">${WB.fmtSigned(s.profit)}</span>`,'快照口径 · 非家庭整体收益')}</div><div class="section-title-row"><h2>投资账户分布</h2><span class="muted">仅风险板块</span></div><div class="platform-grid">${all.platforms.map((p,i)=>{const a=E.summary(WB.state,p.id);return `<button class="platform-card ${WB.platform===p.id?'selected':''}" data-platform="${esc(p.id)}"><div class="platform-card-top"><span class="platform-logo platform-${i}">${esc(p.short)}</span><span>${esc(p.label)}</span><span class="badge neutral">${WB.state.holdings.filter(h=>h.platform===p.id).length} 项</span></div><div class="platform-value">${WB.money(p.value)}</div><div class="stat-row"><span>占风险板块 ${(p.weight*100).toFixed(1)}%</span><span class="${a.dailyProfit>=0?'positive':'negative'}">${a.dailyUnknownCount?(WB.state.holdings.some(h=>h.platform===p.id&&h.category!=='cash'&&h.valuationMode!=='amount')?'已知部分 '+WB.fmtSigned(a.dailyProfit):'当日待补数据'):'当日 '+WB.fmtSigned(a.dailyProfit)}</span></div></button>`;}).join('')}</div><div class="grid-2 overview-main-grid"><section class="card"><div class="card-head"><div><h2 class="card-title">投资明细</h2><p class="card-subtitle">按产品类型继续查看与编辑</p></div><button class="btn secondary small" data-action="add-holding">新增持仓</button></div><div class="card-body"><div class="chips">${[['stocks','股票'],['etf','ETF'],['funds','基金 / QDII'],['bonds','债券基金']].map(([p,l])=>`<button class="chip" data-page="${p}">${l}</button>`).join('')}</div></div>${holdingsMini(WB.filterHoldings())}</section><section class="card"><div class="card-head"><div><h2 class="card-title">风险板块内部配置</h2><p class="card-subtitle">股票、ETF、QDII、债基与账户现金</p></div></div><div class="risk-donut">${donut(s)}</div><div class="card-body allocation-list">${s.categories.map(c=>`<div class="allocation-row"><span><i class="dot" style="background:${c.color}"></i>${esc(c.label)}</span><strong>${WB.pct(c.weight)}</strong><span>${WB.money(c.value,{compact:true})}</span></div>`).join('')}</div></section></div>`;
  }
  function donut(s) {
    if(WB.privacy)return '<div class="donut"><div class="donut-center">金额已隐藏</div></div>';
    let acc=0;
    const segments=s.categories.filter(c=>c.value>0).map(c=>{const start=acc;acc+=c.weight*100;return `${c.color} ${start}% ${acc}%`;}).join(',');
    return `<div class="donut" role="img" aria-label="资产配置比例" style="background:conic-gradient(${segments||'#e8ebf3 0% 100%'})"><div class="donut-center"><span class="donut-label">资产合计</span><strong class="donut-value">${WB.money(s.assets,{compact:true})}</strong><span class="muted">CNY</span></div></div>`;
  }
  function holdingsMini(rows) {
    return `<div class="table-wrap"><table class="data-table"><thead><tr><th>产品名称</th><th>持有平台</th><th>资产类别</th><th class="num-cell">持仓市值</th><th class="num-cell">持仓累计盈亏</th><th class="num-cell">最近价格涨跌<br><small>非累计盈亏</small></th><th>价格日期</th><th></th></tr></thead><tbody>${rows.map(h=>`<tr><td><div class="asset-name">${esc(h.name)}</div><div class="asset-code">${esc(h.code)}</div>${WB.entryTime(h)}</td><td>${esc(h.platform)}</td><td><span class="badge neutral">${esc(E.categories.find(c=>c.id===h.category)?.label)}</span></td><td class="num-cell">${WB.money(E.marketValue(h))}</td><td class="num-cell ${E.profit(h)>=0?'positive':'negative'}"><strong>${h.costPending?'待补成本':WB.fmtSigned(E.profit(h))}</strong>${h.brokerSnapshot?'<div class="asset-code">按券商基准核对</div>':''}</td><td class="num-cell ${E.dailyProfit(h)>=0?'positive':'negative'}">${E.dailyPriceKnown(h)?WB.fmtSigned(E.dailyProfit(h)):'待补可比数据'}</td><td class="muted">${esc(h.navDate)}</td><td>${window.FlowUI?.shortcuts(h,esc)||''}<button class="btn ghost small" data-action="detail" data-id="${esc(h.id)}">详情</button><button class="btn ghost small" data-action="edit-holding" data-id="${esc(h.id)}">维护持仓</button></td></tr>`).join('')||'<tr><td colspan="8"><div class="empty-state">当前平台没有持仓</div></td></tr>'}</tbody></table></div>`;
  }
  function annualIncomePage() {
    if(WB.privacy)return `<div class="card"><div class="empty-state"><h3>金额已隐藏</h3><p>年度测算需要编辑逐项金额，显示金额后可继续。</p><button class="btn primary" data-action="show-projection">显示金额并进入测算</button></div></div>`;
    const baseline=E.projectionEntries(WB.state);
    const originals=new Map([...WB.state.familyAssets.map(a=>['family:'+a.id,a]),...WB.state.holdings.map(h=>['holding:'+h.id,h])]);
    const amountOf=e=>projectionOverrides[e.key]?.amount??e.amount;
    const rateOf=e=>Object.prototype.hasOwnProperty.call(projectionOverrides[e.key]||{},'annualRate')?projectionOverrides[e.key].annualRate:e.annualRate;
    return `<div class="notice info">${icon('info')}<div><strong>这里是调仓测算草稿，输入时即时重算，实际持仓保持独立。</strong><p>所有金额以人民币计；未填写收益假设的资产显示“待补充”，不按 0% 冒充已预测。当前实际配置可在各资产明细页修改。</p></div></div><section class="card"><div class="card-body"><div class="projection-controls"><label class="field"><span>测算起点</span><input class="input" id="projection-asof" type="date" value="${esc(projectionOptions.asOf)}"></label><label class="field"><span>年度窗口</span><input class="input" value="未来 365 天" readonly></label><label class="field"><span>到期后的假设</span><select class="select" id="projection-policy"><option value="stop" ${projectionOptions.maturityPolicy==='stop'?'selected':''}>到期后不续投</option><option value="rollover" ${projectionOptions.maturityPolicy==='rollover'?'selected':''}>到期后按同利率续投</option></select></label><label class="field"><span>可配置预算（元）</span><input class="input" id="projection-budget" type="number" min="0" max="100000000000" step="0.01" value="${projectionBudget??E.projectionEntries(WB.state).reduce((sum,e)=>sum+e.amount,0)}"></label></div><p class="card-subtitle" style="margin-top:14px">预算默认取资产明细合计，不含未分配到产品的理财估值差；不假设保险或定期存款可立即调出。到期续投是收益场景，实际资金可用性仍需按合同核对。</p></div></section><div id="projection-results" aria-live="polite"></div><section class="card"><div class="card-head"><div><h2 class="card-title">逐项配置与收益假设</h2><p class="card-subtitle">调整金额、年率和起止日期，单项与汇总结果即时变化</p></div><button class="btn ghost small" data-action="reset-projection">恢复当前持仓</button></div><div class="table-wrap projection-table-wrap"><table class="data-table projection-table"><thead><tr><th>计入</th><th>资产／账户</th><th>当前金额</th><th>方案金额（元）</th><th>年利率／收益假设（%）</th><th>起息／投入日</th><th>到期日（可空）</th><th>有效计息天数</th><th>年度窗口收益</th></tr></thead><tbody>${baseline.map((e,i)=>{
      const override=projectionOverrides[e.key]||{};
      const value=(field,fallback)=>Object.prototype.hasOwnProperty.call(override,field)?override[field]:fallback;
      return `<tr data-projection-row="${i}"><td><input type="checkbox" class="task-check" data-projection-field="enabled" data-key="${esc(e.key)}" data-index="${i}" ${value('enabled',e.enabled!==false)!==false?'checked':''} aria-label="计入${esc(e.name)}"></td><td class="name-cell"><div class="asset-name">${esc(e.name)}</div>${WB.entryTime(originals.get(e.key))}<div class="asset-code">${esc(e.owner||'未指定所属人')} · ${esc(e.institution)} · ${esc(e.accountName||'未命名账户')}</div><span class="badge neutral">${esc(E.householdGroups.find(g=>g.id===e.group)?.label)}</span></td><td>${WB.money(e.amount)}</td><td><input class="input projection-number" aria-label="${esc(e.name)}方案金额" type="number" min="0" max="100000000000" step="0.01" data-projection-field="amount" data-key="${esc(e.key)}" data-index="${i}" value="${esc(Number(amountOf(e).toFixed(2)))}"></td><td><input class="input projection-rate" aria-label="${esc(e.name)}年收益假设" type="number" min="-99.99" max="100" step="any" data-projection-field="annualRate" data-key="${esc(e.key)}" data-index="${i}" placeholder="待补充" value="${esc(rateOf(e)??'')}"></td><td><input class="input projection-date" aria-label="${esc(e.name)}起息日" type="date" data-projection-field="startDate" data-key="${esc(e.key)}" data-index="${i}" value="${esc(value('startDate',e.startDate||''))}"></td><td><input class="input projection-date" aria-label="${esc(e.name)}到期日" type="date" data-projection-field="maturityDate" data-key="${esc(e.key)}" data-index="${i}" value="${esc(value('maturityDate',e.maturityDate||''))}"></td><td id="projection-days-${i}">—</td><td id="projection-income-${i}">—</td></tr>`;
    }).join('')}</tbody></table></div><div class="card-bottom"><span class="muted">方案与实际资产分开保存，备份包含此方案。<span id="scenario-stamp">${WB.entryTime(WB.state.incomeScenario)}</span></span><div class="form-actions" style="margin:0"><button class="btn secondary" data-action="export-income">导出测算明细</button><button class="btn primary" id="save-projection" data-action="save-projection">保存测算方案</button></div></div></section><div class="notice info"><div><strong>计算口径</strong><p>固定年期存款按本金 × 年率 × 年数计算全期利息，再按测算窗口覆盖的天数分摊。改动日期后与原年限不符的存款、其他资产和续投天数，均按单利及所选 365 或 360 天基准计算。默认到期停止。未扣税费、负债利息及赎回成本，不自动模拟汇率变化。</p><p>银行理财的收益假设由你填写，业绩比较基准不作为承诺收益。</p></div></div>`;
  }
  function annualSummaryCard() {
    if(!validDate(projectionOptions.asOf))return `<section class="card"><div class="card-body"><h2 class="card-title">家庭年度收益测算</h2><p class="muted">测算日期待修正，当前不展示收益结果。</p><button class="btn secondary" data-page="annual-income">修正测算日期</button></div></section>`;
    const p=E.annualProjection(WB.state,projectionOptions,{});
    return `<section class="card annual-summary"><div class="card-head"><div><h2 class="card-title">家庭年度收益测算</h2><p class="card-subtitle">当前已录入配置 · ${esc(projectionOptions.asOf)} 起未来 365 天 · ${projectionOptions.maturityPolicy==='stop'?'到期不续投':'假设同利率续投'}</p></div><button class="btn primary small" data-page="annual-income">调整配置并测算</button></div><div class="card-body"><div class="metric-grid"><div class="metric"><span>${p.unknownAmount>0?'已知部分年度测算收益':'年度测算收益'}</span><strong>${p.knownAmount>0?WB.fmtSigned(p.totalProjectedIncome):'待补充假设'}</strong></div><div class="metric"><span>收益假设覆盖率</span><strong>${WB.privacy?"••••":WB.pct(p.coverageRatio)}</strong></div><div class="metric"><span>待补充假设的资产</span><strong>${WB.money(p.unknownAmount)}</strong></div></div><p class="card-subtitle">按逐项金额、年率与期限计算，不含负债利息和税费。未知收益假设单列，不冒充 0% 收益。</p></div></section>`;
  }
  function ownershipCards(members = E.ownerSummary(WB.state)) {
    const link=WB.page==='ownership'?'':'<button class="btn ghost small" data-page="ownership">查看机构汇总与明细</button>';
    return `<div class="section-title-row"><h2>按账户所属人汇总</h2>${link}</div><div class="ownership-grid">${members.map(o=>`<section class="owner-card"><div class="owner-card-head"><span class="owner-avatar">${o.id?esc(o.label.slice(-1)):'待'}</span><div><strong>${esc(o.label)}</strong><span class="muted">${o.assetCount} 项资产记录</span></div></div><div class="platform-value">${WB.money(o.assets)}</div><div class="owner-categories">${o.categories.map(c=>`<div><span>${esc(c.label)}</span><strong>${WB.money(c.value,{compact:true})}</strong></div>`).join('')}</div></section>`).join('')}</div>`;
  }

  let institutionFilter='all';
  function institutionTable(data) {
    const group=E.householdGroups.find(g=>g.id===institutionFilter);
    const members=data.owners.filter(o=>o.id!=='unassigned'||o.assetCount);
    if(!data.institutions.length)return `<div class="empty-state">暂未录入${esc(group?.label||'家庭资产')}记录</div>`;
    const amountCells=row=>members.map(o=>`<td class="num-cell" data-label="${esc(o.label)}">${row.amounts[o.id]===undefined?'<span class="no-balance" aria-label="无记录">—</span>':WB.money(row.amounts[o.id])}</td>`).join('')
      +`<td class="num-cell institution-total">${WB.money(row.assets)}</td>`;
    const rows=data.institutions.map((row,i)=>{
      const name=esc(row.institution);
      const label=group?name:`<button type="button" class="institution-toggle" data-action="toggle-institution" aria-expanded="false" aria-controls="institution-items-${i}">${name}</button>`;
      const header=`<tbody><tr class="institution-row"><th scope="row">${label}</th>${amountCells(row)}</tr></tbody>`;
      if(group)return header;
      const items=E.householdGroups.filter(c=>row.categories[c.id]).map(c=>`<tr><th scope="row"><i class="dot" style="background:${c.color}"></i>${esc(c.label)}</th>${amountCells(row.categories[c.id])}</tr>`);
      return header+`<tbody class="institution-items" id="institution-items-${i}" hidden>${items.join('')}</tbody>`;
    }).join('');
    return `<table class="data-table institution-matrix" aria-label="${esc(group?.label||'全部资产')}按机构和成员汇总">
      <thead><tr><th scope="col">持有机构</th>${members.map(o=>`<th class="num-cell" scope="col">${esc(o.label)}</th>`).join('')}<th class="num-cell" scope="col">机构合计</th></tr></thead>
      ${rows}
      <tfoot><tr><th scope="row">${group?esc(group.label)+'合计':'家庭合计'}</th>${members.map(o=>`<td class="num-cell" data-label="${esc(o.label)}">${WB.money(o.assets)}</td>`).join('')}<td class="num-cell institution-total">${WB.money(data.assets)}</td></tr></tfoot>
    </table>`;
  }

  function institutionCard(data) {
    const filtered=institutionFilter==='all'?data:E.ownershipSummary(WB.state,institutionFilter);
    return `<section class="card institution-card">
      <div class="card-head"><div><h2 class="card-title">各机构资产汇总</h2>
        <p class="card-subtitle">按持有机构合并各账户的当前资产，金额折合人民币。选择「全部资产」时，点击机构可查看分类明细。</p></div>
        <select id="institution-filter" class="select" aria-label="按资产类别筛选机构汇总"><option value="all">全部资产</option>${E.householdGroups.map(g=>`<option value="${g.id}" ${institutionFilter===g.id?'selected':''}>${esc(g.label)}</option>`).join('')}</select>
      </div>
      <div id="institution-results" class="table-wrap" aria-live="polite">${institutionTable(filtered)}</div>
    </section>`;
  }

  function ownershipPage() {
    const data=E.ownershipSummary(WB.state);
    const accounts=data.accounts.sort((a,b)=>a.owner.localeCompare(b.owner,'zh-CN')||a.institution.localeCompare(b.institution,'zh-CN'));
    return `${ownershipCards(data.owners)}${institutionCard(data)}
      <section class="card"><div class="card-head"><div><h2 class="card-title">各人账户资金明细</h2><p class="card-subtitle">全部账户按录入的机构名称列示，方便逐笔核对。</p></div><button class="btn secondary small" data-action="export-family-csv">导出含所属人的总表</button></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>账户所属人</th><th>机构</th><th>账户</th><th>资产类别</th><th>记录数</th><th class="num-cell">人民币资金</th></tr></thead><tbody>${accounts.map(g=>`<tr><td><span class="badge purple">${esc(g.owner)}</span></td><td>${esc(g.institution)}</td><td>${esc(g.accountName)}${WB.entryTime(g)}</td><td>${esc(E.householdGroups.find(c=>c.id===g.group)?.label)}</td><td>${g.count||'—'}</td><td class="num-cell">${WB.money(g.amount)}</td></tr>`).join('')||'<tr><td colspan="6"><div class="empty-state">暂无账户记录</div></td></tr>'}</tbody></table></div></section>
      <div class="notice info">旧记录保留为“未指定所属人”，可逐笔编辑归属。此页统计各人资产，家庭负债仍单列，不自动分摊给任何一人。</div>`;
  }
  function getProjection() {
    return E.annualProjection(WB.state,projectionOptions,projectionOverrides);
  }
  function projectionBudgetValue() {
    const n=projectionBudget??E.projectionEntries(WB.state).reduce((sum,e)=>sum+e.amount,0);
    return Number.isFinite(n)&&n>=0?n:null;
  }
  function projectionErrors() {
    if(!validDate(projectionOptions.asOf))return '请选择有效的测算起点。';
    if(projectionBudgetValue()===null)return '请填写有效的非负预算金额。';
    for(const [key,v] of Object.entries(projectionOverrides)){
      const entry=E.projectionEntries(WB.state).find(e=>e.key===key);if(!entry)continue;
      if((v.enabled??entry.enabled)===false)continue;
      if(v.amount!==undefined&&(!Number.isFinite(v.amount)||v.amount<0||v.amount>100000000000))return '方案金额需为有效的非负数字。';
      if(!validYield(v.annualRate))return '收益假设需大于 −100%，且不超过 100%；留空表示未知。';
      if((v.startDate&&!validDate(v.startDate))||(v.maturityDate&&!validDate(v.maturityDate)))return '请检查产品的起止日期。';
      const start=v.startDate??entry.startDate,end=v.maturityDate??entry.maturityDate;
      if(start&&end&&start>end)return '到期日不能早于起息／投入日。';
    }
    return '';
  }
  function updateProjectionResults() {
    const root=$('#projection-results');if(!root)return;
    const error=projectionErrors();
    if(error){root.innerHTML=`<div class="notice warning">${esc(error)}</div>`;$$('[id^="projection-income-"],[id^="projection-days-"]').forEach(e=>e.textContent='输入待核对');if($('#save-projection'))$('#save-projection').disabled=true;return;}
    const p=getProjection(),base=E.annualProjection(WB.state,projectionOptions,{});
    const budget=projectionBudgetValue(),remaining=budget-p.totalAllocatedAmount;
    const partial=p.unknownAmount>0.005;
    root.innerHTML=`<div class="kpi-grid">${kpi(partial?'年度收益测算 · 已知部分':'年度收益测算',p.knownAmount>0?WB.fmtSigned(p.totalProjectedIncome):'待补充假设','按未来 365 天及到期假设计算','featured')}${kpi('方案配置金额',WB.money(p.totalAllocatedAmount),`预算 ${WB.money(budget)}`)}${kpi('已设假设部分加权年率',p.knownAmount?WB.pct(p.weightedAnnualRate):'待补充',`假设覆盖 ${WB.pct(p.coverageRatio)}`)}${kpi('相对当前配置的变化',WB.fmtSigned(p.totalProjectedIncome-base.totalProjectedIncome),'仅比较已填写假设，覆盖可能不同')}</div><div class="notice ${remaining<-.01?'warning':'info'}"><div><strong>${remaining<-.01?'超出预算 '+WB.money(-remaining):'未配置金额 '+WB.money(Math.max(0,remaining))}</strong><p>${remaining<-.01?'请调低其他项目金额或明确增加预算，预算平衡前暂不保存方案。':'未配置资金暂不计收益。测算草稿不会改变家庭总资产。'}${partial?'另有 '+WB.money(p.unknownAmount)+' 已配置资产尚未填写收益假设，本次总额仅包含已知部分。':''}</p></div></div><section class="card"><div class="card-head"><div><h2 class="card-title">六类资产收益贡献</h2><p class="card-subtitle">所有投资持仓只计一次；未知假设保留为缺失</p></div></div><div class="table-wrap"><table class="data-table"><thead><tr><th>家庭类别</th><th>方案金额</th><th>年度窗口测算收益</th><th>未设假设金额</th></tr></thead><tbody>${p.groups.map(g=>`<tr><td>${esc(g.label)}</td><td>${WB.money(g.amount)}</td><td>${g.amount>0&&g.unknownAmount>=g.amount-.005?'待补充假设':WB.fmtSigned(g.projectedIncome)}</td><td>${g.unknownAmount>0?WB.money(g.unknownAmount):'—'}</td></tr>`).join('')}</tbody></table></div></section>`;
    if(p.warnings.length)root.innerHTML+=`<div class="projection-warnings">${p.warnings.map(w=>`<div>${esc(w)}</div>`).join('')}</div>`;
    p.entries.forEach((e,i)=>{
      const days=$(`#projection-days-${i}`),income=$(`#projection-income-${i}`);
      if(days)days.textContent=e.enabled===false?'未计入':`${e.activeDays} 天`;
      if(income)income.innerHTML=e.enabled===false?'未计入':e.known?`<span class="${e.projectedIncome>=0?'positive':'negative'}">${WB.fmtSigned(e.projectedIncome)}</span>`:'<span class="badge warning">待补充假设</span>';
      $(`[data-projection-row="${i}"]`)?.classList.toggle('projection-excluded',e.enabled===false);
    });
    if($('#save-projection'))$('#save-projection').disabled=remaining<-.01;
  }
  function projectionInput(el) {
    const field=el.dataset.projectionField,key=el.dataset.key;
    if(!field||!key)return;
    const value=field==='enabled'?el.checked:field==='amount'?(el.value===''?NaN:Number(el.value)):field==='annualRate'?(el.value===''?null:Number(el.value)):el.value;
    projectionOverrides[key]={...(projectionOverrides[key]||{}),[field]:value};
    updateProjectionResults();
  }
  function backupBar(){
    return `<section class="card fl-backup"><div><h3>完整账本备份</h3><p>加密文件包含账户、计划、资金流水、对账及资产记录。请在本机妥善保管文件和密码。</p></div><div class="fl-actions"><button class="btn primary" data-action="flow-backup">导出加密备份</button><button class="btn secondary" data-action="flow-restore">从加密备份恢复</button></div></section>`;
  }
  function familyDataPage() {
    const rows=WB.state.familyAssets;
    return `<div class="grid-3"><section class="card"><div class="card-body"><span class="feature-icon">${icon('plus')}</span><h2 class="card-title">家庭资产记录</h2><p class="card-subtitle">新增流动资金、存款、银行理财、外汇或保险，机构可自由填写。</p><div class="form-actions"><button class="btn primary" data-action="choose-asset">新增资产</button><button class="btn secondary" data-action="edit-liability">家庭负债</button></div></div></section><section class="card"><div class="card-body"><span class="feature-icon teal">${icon('upload')}</span><h2 class="card-title">投资持仓 CSV</h2><p class="card-subtitle">仅导入风险板块持仓。先预览、核对，再确认合并。</p><div class="form-actions"><button class="btn secondary" data-action="import">导入投资持仓</button><button class="btn ghost" data-action="template">下载投资模板</button></div></div></section><section class="card"><div class="card-body"><span class="feature-icon">${icon('download')}</span><h2 class="card-title">家庭完整备份</h2><p class="card-subtitle">JSON 包含六类资产、负债、目标与研究资料。</p><div class="form-actions"><button class="btn secondary" data-action="export-json">导出完整备份</button><button class="btn ghost" data-action="restore-json">恢复备份</button></div></div></section></div>
      <section class="card"><div class="card-head"><div><h2 class="card-title">家庭独立资产记录</h2><p class="card-subtitle">不受投资账户筛选影响；风险板块持仓在下方单列</p></div><button class="btn secondary small" data-action="export-family-csv">导出家庭总表</button></div><div class="table-wrap"><table class="data-table"><thead><tr><th>资产名称</th><th>家庭类别</th><th>持有机构</th><th class="num-cell">人民币金额</th><th>估值日期</th><th></th></tr></thead><tbody>${rows.map(a=>`<tr><td><strong>${esc(a.name)}</strong>${WB.entryTime(a)}</td><td>${esc(E.householdGroups.find(g=>g.id===a.group)?.label)}</td><td>${esc(a.institution)}</td><td class="num-cell">${WB.money(E.familyAssetValue(a))}</td><td>${esc(a.valuationDate)}</td><td><button class="btn ghost small" data-action="edit-family-asset" data-id="${esc(a.id)}">编辑</button></td></tr>`).join('')||'<tr><td colspan="6"><div class="empty-state">其他家庭资产尚未录入，可点击“新增资产”补充。</div></td></tr>'}</tbody></table></div></section>
      <section class="card"><div class="card-head"><div><h2 class="card-title">风险板块 · 投资持仓</h2><p class="card-subtitle">按录入的平台汇总持仓</p></div><div class="form-actions" style="margin-top:0"><button class="btn ghost small" data-action="export-csv">导出投资 CSV</button><button class="btn secondary small" data-action="add-holding">新增持仓</button></div></div>${holdingsMini(WB.state.holdings)}</section><div class="notice info">家庭总表 CSV 供核对使用；完整恢复请使用 JSON。投资 CSV 仅涵盖风险板块。</div>`;
  }
  function pageHTML() {
    switch(WB.page) {
      case 'overview':return dashboard();
      case 'flows':return window.FlowUI.page(flowCtx());
      case 'history':return historyView.page(recordIndex);
      case 'ownership':return ownershipPage();
      case 'risk':return riskPage();
      case 'liquid':return (window.FlowUI?.tools(flowCtx())||'')+Views.familyAssets('liquid')+(window.FlowUI?.extras(flowCtx())||'');
      case 'deposits':return Views.familyAssets('deposit');
      case 'wealth':return Views.familyAssets('wealth');
      case 'insurance':return Views.familyAssets('insurance');
      case 'gold':return window.GoldUI?.render()||'<div class="notice info">黄金栏目当前空仓。</div>';
      case 'stocks':return Views.holdings('stock',WB.search);
      case 'etf':return Views.holdings('etf',WB.search);
      case 'funds':return Views.holdings(WB.category==='all'?'fund':WB.category,WB.search);
      case 'bonds':return Views.holdings('bond',WB.search);
      case 'recurring':return (window.AutoUI?.panel(flowCtx())||'')+(window.RecurringUI?.render()||'<div class="notice warning">定投模块尚未就绪。</div>');
      case 'performance':return Views.performance();
      case 'goals':return Views.goals();
      case 'annual-income':return annualIncomePage();
      case 'research':return Views.research();
      case 'messages':return Views.messages();
      case 'fx':return Views.fx();
      case 'settings':return backupBar()+Views.settings();
      case 'data':return backupBar()+familyDataPage();
      default:return dashboard();
    }
  }
  function postRender() {
    if (WB.page === 'flows')window.FlowUI.bindPage(flowCtx());
    if (WB.page === 'goals') calculateGoal();
    if (WB.page === 'fx') calculateFX();
    if (WB.page === 'annual-income'&&!WB.privacy)updateProjectionResults();
  }
  function navigate(page,selectedIndex=null) {
    if(!titles[page])return;
    if($('#modal-root').children.length)closeModal();
    if(page==='recurring')syncAuto();
    if(page==='history')recordIndex=selectedIndex;
    closedGroups.delete(navGroups.findIndex(g=>g.items.some(([id])=>id===page)));
    WB.page=page;WB.search='';WB.category='all';
    institutionFilter='all';
    shell(); window.scrollTo({top:0,behavior:'instant'});
    document.title=`${titles[page][0]} · 观澜`;
  }
  function modal(title, content, footer = '', wide=false) {
    modalReturnFocus=document.activeElement;
    $('#modal-root').innerHTML=`<div class="modal-backdrop"><section class="modal ${wide?'wide':''}" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1"><div class="modal-head"><h2 id="modal-title">${title}</h2><button class="close-btn" data-action="close-modal" aria-label="关闭弹窗">${icon('close')}</button></div><div class="modal-body">${content}</div>${footer?`<div class="modal-footer">${footer}</div>`:''}</section></div>`;
    document.body.style.overflow='hidden';
    setTimeout(()=>$('.modal input:not([type=file]), .modal button, .modal')?.focus(),20);
  }
  function closeModal() {
    $('#modal-root').innerHTML='';document.body.style.overflow='';importPreview=null;pendingRestore=null;
    if(modalReturnFocus?.isConnected)modalReturnFocus.focus();
  }
  function detail(id) {
    const h=WB.state.holdings.find(x=>x.id===id);if(!h)return;
    const fields=[['账户所属人',h.owner||'未指定所属人'],['持有平台',h.platform],['资产类型',E.categories.find(c=>c.id===h.category)?.label],['产品代码',h.code],['有效持有份额',h.valuationMode==='amount'?'未录入份额':WB.privacy?'••••':WB.num(E.effectiveQuantity(h))],['单位成本',h.valuationMode==='amount'?'按总成本录入':WB.privacy?'••••':WB.num(h.unitCost)+' 元'],['估值方式',h.valuationMode==='amount'?'按金额快照':WB.num(h.price)+' 元 / 份'],['持仓市值',WB.money(E.marketValue(h))],['投入总成本',h.costPending?'待补成本':WB.money(E.costValue(h))],['累计持仓损益',h.costPending?'待补成本':WB.fmtSigned(E.profit(h))],['计入现金红利',WB.money(E.distributionSummary(h).cashReceived)],['另扣买入费用',WB.money(E.holdingFees(h).appliedFee)],['净值日期',h.navDate],['跟踪方向',h.indexLabel||'待核验']];
    const description='持仓信息由用户在本地录入。';
    modal(esc(h.name),`${WB.entryTime(h)}<div class="notice info">${icon('info')}${esc(description)}</div><div class="detail-grid">${fields.map(([k,v])=>`<div class="detail-item"><span class="detail-label">${k}</span><strong class="detail-value">${esc(v)}</strong></div>`).join('')}</div>`,`<button class="btn danger ghost" data-action="delete-holding" data-id="${esc(id)}">删除此持仓</button><span class="modal-spacer"></span><button class="btn secondary" data-action="close-modal">关闭</button><button class="btn primary" data-action="edit-holding" data-id="${esc(id)}">编辑持仓</button>`);
  }
  function dividendModal(id) {
    const h=WB.state.holdings.find(x=>x.id===id);if(!h)return;
    const s=E.distributionSummary(h),events=h.distributions||[];
    const numberField=(label,name)=>`<label class="field"><span>${label}</span><input class="input" type="text" inputmode="decimal" name="${name}" autocomplete="off"></label>`;
    modal(`${esc(h.name)} · 分红记录`,`${WB.entryTime(h)}<div class="notice info">现金红利计入收益；红利再投通过实际份额和现价计入市值。仅选择再投不会自动生成红利，也不会向券商发出交易。股票／ETF再投请按实际成交份额记录。</div><div class="metric-grid"><div class="metric"><span>计入收益的现金红利</span><strong>${WB.money(s.cashReceived)}</strong></div><div class="metric"><span>已记录再投金额</span><strong>${WB.money(s.reinvestedAmount)}</strong></div><div class="metric"><span>额外计入的再投份额</span><strong>${WB.num(s.extraShares)}</strong></div></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>实际到账日</th><th>方式</th><th>税费后金额</th><th>份额口径</th><th></th></tr></thead><tbody>${events.map((e,i)=>`<tr><td>${esc(e.date)}${WB.entryTime(e)}</td><td>${(e.mode||e.dividendMode)==='reinvest'?'红利再投':'现金红利'}</td><td>${WB.money(e.amount-(e.fee||0))}</td><td>${(e.mode||e.dividendMode)==='reinvest'?(e.includedInCurrentQuantity!==false?'已含在基础数量':`另计 ${WB.num(e.sharesAdded||(e.reinvestPrice>0?(e.amount-(e.fee||0))/e.reinvestPrice:0))} 份`):(e.includedInLegacyDividend?'已含原累计现金红利':'另计现金红利')}</td><td><button class="btn ghost danger small" data-action="delete-dividend" data-id="${esc(id)}" data-index="${i}">删除</button></td></tr>`).join('')||'<tr><td colspan="5">尚未逐笔记录分红。原累计现金红利保留。</td></tr>'}</tbody></table></div>
      ${s.pendingCount?`<div class="notice warning">${s.pendingCount} 项分红在当前估值日之后或缺少资料，暂未计入。</div>`:''}<form id="dividend-form" data-id="${esc(id)}" style="margin-top:20px"><h3>增加已发生的分红</h3><div class="form-grid"><label class="field"><span>实际到账／再投确认日期</span><input class="input" type="date" name="date" max="${todayLocal()}" required></label><label class="field"><span>本次分红方式</span><select class="select" name="mode" id="distribution-mode"><option value="reinvest" ${h.dividendMode==='reinvest'?'selected':''}>红利再投</option><option value="cash" ${h.dividendMode!=='reinvest'?'selected':''}>现金红利</option></select></label>${numberField('本次税费后实收／实际再投金额（元）','amount')}</div>
      <fieldset class="distribution-reinvest-fields"><div class="form-grid">${numberField('实际增加的份额（优先使用）','sharesAdded')}${numberField('再投确认净值（基金可选）','reinvestPrice')}</div><label class="check-row"><input type="checkbox" name="includedInCurrentQuantity" checked><span>本次新增份额已经包含在当前填写的基础持仓数量中</span></label><p class="muted">若取消勾选，将在基础数量之外另加本次份额；以后把这些份额合并进基础数量前，请删除此记录后按“已包含”重新记录，避免重复。金额快照方式请保持勾选并更新当前金额。</p></fieldset>
      <fieldset class="distribution-cash-fields"><label class="check-row"><input type="checkbox" name="includedInLegacyDividend"><span>这笔已经包含在原“累计现金分红”中，不重复增加</span></label></fieldset>
      <p class="muted">再投收益需要正确的自有资金成本。在编辑持仓的“更多资料”中可选填累计自有投入总成本；再投不是新增自有投入。成本价应采用未扣该笔红利的投入成本；券商成本若已抵扣红利，请用累计自有投入总成本核对。缺少完整记录时，不能还原真实历史总收益。</p><p class="form-error" id="dividend-error" role="alert"></p></form>`,`<button class="btn secondary" data-action="close-modal">关闭</button><button class="btn primary" type="submit" form="dividend-form">保存本次分红</button>`,true);
    updateDividendForm();
  }
  function updateDividendForm() {
    const form=$('#dividend-form');if(!form)return;
    const mode=$('[name="mode"]',form)?.value;
    for(const [selector,hidden] of [['.distribution-reinvest-fields',mode!=='reinvest'],['.distribution-cash-fields',mode!=='cash']]){const group=$(selector,form);if(group){group.hidden=hidden;group.disabled=hidden;}}
  }
  function holdingForm(id) {
    const cash=WB.state.holdings.find(h=>h.id===id&&h.category==='cash'&&h.reserveForRecurring);
    if(cash){
      modal('调整定投备用金',`<form id="reserve-balance-form" data-id="${esc(cash.id)}"><p>${esc(cash.owner)} · ${esc(cash.platform)}，只计入证券账户一次。</p><label class="field"><span>可用余额（元）</span><input name="balance" class="input" inputmode="decimal" value="${esc(E.marketValue(cash))}" required></label><div id="reserve-error" role="alert"></div><div class="form-actions"><button type="button" class="btn secondary" data-action="close-modal">取消</button><button class="btn primary">保存余额</button></div></form>`);
      return;
    }
    const existing=WB.state.holdings.find(x=>x.id===id),h=existing||{id:'',code:'',name:'',category:WB.page==='stocks'?'stock':WB.page==='etf'?'etf':WB.page==='bonds'?'bond':'mutual',platform:WB.platform==='all'?'':WB.platform,owner:'',navDate:todayLocal(),feeMode:'included',dividendMode:'reinvest'};
    const legacy=h.valuationMode==='amount',amountFund=['qdii','bond','mutual','cash'].includes(h.category),qty=existing&&!legacy?E.effectiveQuantity(h):'',cost=existing&&!h.costPending?E.costValue(h):'';
    const text=(label,name,value,required=false)=>`<label class="field"><span>${label}</span><input class="input" type="text" inputmode="decimal" name="${name}" value="${esc(value??'')}" autocomplete="off" ${required?'required':''}></label>`;
    const plans=window.RecurringUI?.associated(h)||[],feeMode=h.feeMode||'legacy';
    modal(existing?'维护已有持仓':'录入一笔持仓',`<form id="holding-form" data-id="${esc(h.id)}">${existing?WB.entryTime(existing):""}<input type="hidden" name="formVersion" value="unified-v06"><input type="hidden" name="valuationMode" value="shares"><input type="hidden" name="fundAmountEntry" value="${amountFund?'1':''}">
      <label class="field"><span>产品代码</span><input class="input" name="code" id="security-code" value="${esc(h.code)}" placeholder="输入产品代码或现金账户代号" required maxlength="24"></label>
      <div class="notice info">产品和估值由你填写。基金按金额记录，股票和 ETF 按数量与单价记录。选择平台时，已知券商可直接选择券商名称，同一项持仓只录一次。</div>
      <div class="form-grid"><label class="field"><span>产品名称</span><input class="input" name="name" value="${esc(h.name)}" required maxlength="160"></label><label class="field"><span>资产类别</span><select class="select" name="category">${E.categories.map(c=>`<option value="${c.id}" ${h.category===c.id?'selected':''}>${esc(c.label)}</option>`).join('')}</select></label>${ownerSelect(h.owner)}<label class="field"><span>持有平台</span><select class="select" name="platform" required>${E.platformOptions(h.platform)}</select></label>
      ${amountFund?`${text('当前持有金额（元）','currentAmount',existing?E.marketValue(h):'',true)}<input type="hidden" name="price" value="1">`:text('当前总份额／股数','quantity',qty,!legacy)}${text('投入总成本（元）','holdingCost',cost,true)}${amountFund?'':text('最新价格／单位净值（元）','price',legacy?h.referencePrice??'':h.price,!legacy)}<label class="field"><span>${amountFund?'持有金额对应日期':'价格／净值对应日期'}</span><input class="input" type="date" name="navDate" value="${esc(amountFund?h.navDate:legacy?h.referencePriceDate||h.navDate:h.navDate)}" required></label><label class="field"><span>首次买入日期（一次补充或从流水导入）</span><input class="input" type="date" name="startDate" value="${esc(h.startDate||'')}" max="${todayLocal()}"></label></div>
      ${amountFund?`<div class="notice info amount-note">基金只维护账户金额和总成本，份额不用填写。${h.referencePrice>0?` 最近参考净值 ${WB.num(h.referencePrice)}（${esc(h.referencePriceDate)}）` : ''}；净值仅供参考，不用它推算未知份额。</div>`:legacy?`<div class="notice warning">原记录金额 ${WB.money(h.amount)}、成本 ${WB.money(E.costValue(h))} 已保留。补充真实总份额和单位净值后即可统一；暂不补充时只维护资料及成本，不按旧金额反推份额。</div>`:''}
      <div class="form-grid"><label class="check-row"><input type="checkbox" name="reinvest" ${h.dividendMode==='reinvest'?'checked':''}><span>红利再投，实际分红确认后再记账</span></label><label class="check-row"><input type="checkbox" name="isRecurring" ${plans.length?'checked':''}><span>有定投计划${plans.length?`（已关联 ${plans.length} 项）`:'，保存后设置金额和频次'}</span></label></div>
      ${plans.length?`<p class="muted">已有定投计划保留。<button class="btn ghost small" type="button" data-page="recurring">到定投页维护金额、频次与确认记录</button></p>`:''}
      <details class="advanced-fields"><summary>费用口径与历史收益资料</summary><label class="field"><span>费用如何计入</span><select class="select" name="feeMode" id="fee-mode"><option value="included" ${feeMode==='included'?'selected':''}>总成本已含费用，不重复扣减</option><option value="actual" ${feeMode==='actual'?'selected':''}>另计实际已付费用</option><option value="estimate" ${feeMode==='estimate'?'selected':''}>按可调费率估算一次买入费用</option>${feeMode==='legacy'?'<option value="legacy" selected>保留原有费用记录</option>':''}</select></label><fieldset class="form-grid fee-estimate-fields" ${feeMode!=='estimate'?'hidden disabled':''}>${text('估算买入费率（%）','feeRatePct',h.feeRatePct??0.03)}${text('最低佣金（元）','minCommission',h.minCommission??(['stock','etf'].includes(h.category)?5:0))}${text('其他费用（元）','extraFeeAmount',h.extraFeeAmount??0)}</fieldset><fieldset class="form-grid fee-actual-fields" ${!['actual','legacy'].includes(feeMode)?'hidden disabled':''}>${text('成本之外已付费用（元）','fees',h.fees??0)}</fieldset><p class="muted">0.03%仅为演示参数，不代表个人费率；未来卖出费不预扣，净值已计提费用不重复扣除。</p><div class="form-grid">${text('原累计现金红利（元）','dividend',h.dividend??0)}${text('未来收益假设（%，选填）','expectedAnnualRate',h.expectedAnnualRate??'')}<label class="field"><span>跟踪方向／备注</span><input class="input" name="indexLabel" value="${esc(h.indexLabel||'')}"></label></div><label class="check-row"><input type="checkbox" name="singlePurchase" ${h.singlePurchase?'checked':''}><span>确认本笔为一次性投入，期间无追加或赎回（供单笔历史年化计算）</span></label><p class="muted">有定投时按完整现金流核算年化，缺旧流水会显示待补，不套用单笔公式。旧字段与分红明细保留。</p></details>${!existing?window.ProductFlows?.fundingFields(flowCtx())||'':''}<div class="notice info" id="holding-preview"  aria-live="polite"></div><p class="form-error" id="form-error"></p></form>`,`<button class="btn secondary" data-action="close-modal">取消</button><button class="btn primary" type="submit" form="holding-form">保存持仓</button>`,true);
    updateHoldingPreview();
  }

  function chooseAsset() {
    modal('选择家庭资产类别',`<div class="asset-choice-grid">${E.householdGroups.map(g=>`<button class="asset-choice" data-action="${g.id==='risk'?'add-holding':'add-family-asset'}" data-group="${g.id}"><i class="dot" style="background:${g.color}"></i><strong>${esc(g.label)}</strong><span>${g.id==='risk'?'录入股票、ETF、基金及投资账户现金':g.id==='liquid'?'银行活期、现金、电子钱包余额':'机构可自由填写，单独记录金额'}</span></button>`).join('')}</div>`);
  }
  function familyAssetForm(group,id) {
    if(id&&WB.state.familyAssets.find(a=>a.id===id)?.inTransit)return action('flow-settle',{dataset:{id}});
    const existing=WB.state.familyAssets.find(a=>a.id===id);
    const a=existing||{id:'',group:group||'deposit',name:group==='wealth'?'银行理财':'',institution:'',owner:'',amount:0,principal:0,currency:'USD',foreignAmount:0,fxRate:'',annualRate:'',premiumPaid:0,coverage:0,maturityDate:'',nextPaymentDate:'',valuationDate:todayLocal(),note:''};
    const f=(label,name,type,value,attrs='')=>`<label class="field"><span>${label}</span><input class="input" name="${name}" type="${type}" ${type==='text'?'inputmode="decimal"':''} value="${esc(value??'')}" ${attrs}></label>`;
    const fieldset=(g,body)=>`<fieldset class="family-specific form-grid" data-family-fields="${g}" ${a.group!==g?'hidden disabled':''}>${body}</fieldset>`;
    const dayBasis=`<label class="field"><span>预期利息计息年天数</span><select class="select" name="dayBasis"><option value="365" ${a.dayBasis!==360?'selected':''}>365 天／年</option><option value="360" ${a.dayBasis===360?'selected':''}>360 天／年</option></select></label>`;
    const periodMode=a.holdingPeriodMode||(a.holdingDays&&!a.startDate?'days':'date');
    const body=`<form id="family-asset-form" data-id="${esc(a.id)}" data-active-group="${esc(a.group)}">${existing?WB.entryTime(existing):""}<div class="form-grid"><label class="field"><span>家庭资产类别</span><select class="select" name="group" id="family-group">${E.householdGroups.filter(g=>g.id!=='risk').map(g=>`<option value="${g.id}" ${a.group===g.id?'selected':''}>${esc(g.label)}</option>`).join('')}</select></label>${ownerSelect(a.owner)}<label class="field"><span id="family-name-label">资产／产品名称</span><input class="input" name="name" value="${esc(a.name)}" required maxlength="100"></label><label class="field"><span>账户名称或尾号（选填）</span><input class="input" name="accountName" value="${esc(a.accountName||'')}" maxlength="60"></label></div>
      <fieldset class="form-grid bank-institution-fields" style="margin-top:18px">${bankSelect(a.institution,a.group==='liquid')}</fieldset><fieldset class="form-grid generic-institution-fields" hidden disabled><label class="field"><span>持有机构／保险公司</span><input class="input" name="institutionGeneric" value="${esc(a.institution)}" maxlength="100"></label></fieldset>
      ${fieldset('deposit',`<label class="field"><span>存款产品类型</span><select class="select" name="depositType" id="deposit-type"><option value="">${existing?'旧记录未指定':'请选择存款类型'}</option>${(E.depositTypes||[{id:'certificate',label:'大额存单'},{id:'term',label:'定期存款'}]).map(t=>`<option value="${t.id}" ${a.depositType===t.id?'selected':''}>${esc(t.label)}</option>`).join('')}</select></label>`+f('存款本金（元）','amount','text',a.amount,'required')+f('约定年利率（%，选填）','annualRate','text',a.annualRate)+f('存款日期（选填）','startDate','date',a.startDate||'')+`<label class="field"><span>存款年限（选填）</span><select class="select" name="termYears" id="deposit-term"><option value="">自定义／保留原到期日</option>${[1,2,3,5].map(y=>`<option value="${y}" ${Number(a.termYears)===y?'selected':''}>${y} 年期</option>`).join('')}</select></label><div class="notice info" id="deposit-maturity-preview" style="grid-column:1/-1;margin:0"></div><details class="advanced-fields" style="grid-column:1/-1"><summary>高级选项：自定义到期日与计息基准</summary><div class="form-grid" style="margin-top:14px">${f('到期日（可自动生成）','maturityDate','date',a.maturityDate||'')}${dayBasis}</div></details>`)}
      ${fieldset('wealth',f('买入本金／总成本（元）','principal','text',a.principal,'required')+f('当前持有金额（元）','amount','text',a.amount,'required')+`<label class="field"><span>持有时间填写方式</span><select class="select" name="holdingPeriodMode" id="wealth-period-mode"><option value="date" ${periodMode==='date'?'selected':''}>填写购买日期</option><option value="days" ${periodMode==='days'?'selected':''}>填写已持有天数</option></select></label><div class="wealth-date-fields">${f('购买日期','startDate','date',a.startDate||a.previousStartDate||'')}</div><div class="wealth-days-fields" hidden>${f('已持有天数','holdingDays','text',a.holdingDays||'')}</div><p class="card-subtitle" style="grid-column:1/-1">填写本金、当前金额和持有时间，即可计算持有收益与历史年化；无需填写银行演示收益率。若录入的是单位净值，请先换成对应总成本与当前总额。</p><label class="check-row" style="grid-column:1/-1"><input type="checkbox" name="hasCashFlows" ${a.hasCashFlows?'checked':''}><span>期间有追加投入、部分赎回或其他本金变动，需要按流水核算</span></label><details class="advanced-fields" style="grid-column:1/-1"><summary>更多选项：已收分配、到期日与未来情景假设</summary><div class="form-grid" style="margin-top:14px">${f('已收现金分配（元，选填）','cashDistributions','text',a.cashDistributions??0)}${f('产品到期日（选填）','maturityDate','date',a.maturityDate||'')}${f('未来年收益假设（可不填）','expectedAnnualRate','text',a.expectedAnnualRate??'')}${dayBasis}</div><p class="muted">历史持有年化只用于回看本次持有表现，不自动当作未来收益率。银行演示值不会参与实际持有年化。</p></details>`)}
      ${fieldset('forex',`<label class="field"><span>币种</span><select class="select" name="currency" id="family-currency">${['USD','HKD','EUR','GBP','JPY','AUD','CAD','CHF','SGD'].map(c=>`<option value="${c}" ${a.currency===c?'selected':''}>${c}</option>`).join('')}</select></label>`+f('原币余额','foreignAmount','text',a.foreignAmount)+f('人民币／原币汇率','fxRate','text',a.fxRate)+f('未来年收益假设（选填）','expectedAnnualRate','text',a.expectedAnnualRate??''))}
      ${fieldset('insurance',f('计入家庭资产金额（元）','amount','text',a.amount)+f('累计已缴保费（元）','premiumPaid','text',a.premiumPaid)+f('保障额度（元）','coverage','text',a.coverage)+f('下次缴费日','nextPaymentDate','date',a.nextPaymentDate||'')+f('未来年收益假设（选填）','expectedAnnualRate','text',a.expectedAnnualRate??''))}
      ${fieldset('liquid',f('当前余额（元）','amount','text',a.group==='liquid'&&existing?a.amount:'','required')+f('年利率假设（%，选填）','expectedAnnualRate','text',a.group==='liquid'?a.expectedAnnualRate??'':'')+`<p class="card-subtitle full">已计入风险性收益的投资账户现金请勿重复录入。年利率留空表示未知，明确无息时可填 0。</p>`)}
      <div class="form-grid" style="margin-top:18px">${f('当前金额对应日期（新记录默认今天）','valuationDate','date',a.valuationDate||todayLocal(),'required')}</div><details class="advanced-fields"><summary>资料备注</summary><div class="form-grid" style="margin-top:14px"><label class="field"><span>备注／资料来源</span><textarea class="input" name="note" rows="2" maxlength="2000">${esc(a.note||'')}</textarea></label></div></details>${!existing?window.ProductFlows?.fundingFields(flowCtx())||'':''}<div class="notice info" id="family-form-preview"  aria-live="polite" style="margin-top:18px"></div><p class="form-error" id="family-form-error" role="alert"></p></form>`;
    modal(existing?'编辑家庭资产':'新增家庭资产',body,`${existing?`<button class="btn danger ghost" data-action="delete-family-asset" data-id="${esc(a.id)}">删除记录</button><span class="modal-spacer"></span>`:''}<button class="btn secondary" data-action="close-modal">取消</button><button class="btn primary" type="submit" form="family-asset-form">保存资产</button>`,true);
    // Hidden groups get their own blank fields. An edit must never import a
    // different product's maturity, assumed rate, cost or insurance data.
    if(existing){
      for(const section of $$('.family-specific[hidden]',$('#family-asset-form'))){
        for(const field of $$('input,select',section)){
          if(field.type==='checkbox')field.checked=false;
          else if(field.tagName==='SELECT')field.selectedIndex=0;
          else field.value='';
        }
      }
    }
    updateFamilyPreview();
  }
  function updateFamilyPreview() {
    const form=$('#family-asset-form');if(!form)return;
    const group=$('[name="group"]',form).value;
    $$('.family-specific',form).forEach(field=>{field.hidden=field.dataset.familyFields!==group;field.disabled=field.hidden;});
    const funding=form.querySelector('.pf-funding');
    if(funding){
      funding.hidden=!['deposit','wealth','insurance'].includes(group);
      $$('input,select',funding).forEach(el=>el.disabled=funding.hidden);
    }
    const liquid=group==='liquid', isBank=liquid||group==='deposit'||group==='wealth';
    const name=$('[name="name"]',form);
    name.required=!liquid;
    $('#family-name-label').textContent=liquid?'资金名称（选填）':'资产／产品名称';
    if(form.dataset.activeGroup!==group){
      const saved=WB.state.familyAssets.find(item=>item.id===form.dataset.id);
      $('#family-form-error').textContent='';
      const fromLiquid=form.dataset.activeGroup==='liquid';
      if(fromLiquid!==liquid){
        const source=$('#institution-select',form).value;
        const original=saved?.group===group?saved.institution:'';
        const retained=source==='__other'?$('.institution-other input',form).value:source;
        $('.bank-institution-fields',form).innerHTML=bankSelect(original||((E.banks||[]).includes(retained)?retained:''),liquid);
      }
      if(name.value===saved?.name||name.value==='银行理财'||!name.value)name.value=saved?.group===group?saved.name:group==='wealth'?'银行理财':'';
      if(!isBank&&fromLiquid)$('[name="institutionGeneric"]',form).value=saved?.group===group?saved.institution:'';
      form.dataset.activeGroup=group;
    }
    for(const [selector,hidden] of [['.bank-institution-fields',!isBank],['.generic-institution-fields',isBank]]){const el=$(selector,form);if(el){el.hidden=hidden;el.disabled=hidden;}}
    const other=$('.institution-other',form),otherInput=other&&$('input',other),isOther=isBank&&$('#institution-select')?.value==='__other';
    if(other)other.hidden=!isOther;if(otherInput){otherInput.disabled=!isOther;otherInput.required=isOther;}
    if(group==='deposit')updateDepositTerm();
    const area=$(`[data-family-fields="${group}"]`,form);if(!area)return;
    const read=name=>$(`[name="${name}"]`,area)?.value;
    if(group==='wealth'){
      const mode=read('holdingPeriodMode')||'date';
      for(const [selector,hidden] of [['.wealth-date-fields',mode!=='date'],['.wealth-days-fields',mode!=='days']]){
        const el=$(selector,area);if(el){el.hidden=hidden;$$('input',el).forEach(input=>input.disabled=hidden);}
      }
      const record={principal:decimal(read('principal')),amount:decimal(read('amount')),holdingPeriodMode:mode,startDate:mode==='date'?read('startDate'):'',holdingDays:mode==='days'?decimal(read('holdingDays')):undefined,valuationDate:$('[name="valuationDate"]',form)?.value||todayLocal(),hasCashFlows:$('[name="hasCashFlows"]',area)?.checked||false,cashDistributions:read('cashDistributions')===''?0:decimal(read('cashDistributions')??0)};
      const r=E.historicalReturn(record);
      const rate=n=>Number.isFinite(n)?WB.pct(n):'待补充持有时间';
      $('#family-form-preview').innerHTML=`累计持有收益：<strong>${Number.isFinite(r.profit)?WB.fmtSigned(r.profit):r.reason.includes('流水')?'需流水核算':'待补充本金与当前金额'}</strong><br>持有收益率 ${Number.isFinite(r.holdingReturn)?WB.pct(r.holdingReturn):'—'} · 已持有 ${r.days||'—'} 天<br>简单持有年化 <strong>${rate(r.simpleAnnualized)}</strong> · 复合持有年化 ${rate(r.compoundAnnualized)}<br><span class="muted">${esc(r.reason||'根据本次历史持有金额估算，不代表未来收益。')}</span>`;
      return;
    }
    const value=group==='forex'?decimal(read('foreignAmount'))*decimal(read('fxRate')):decimal(read('amount'));
    if(!Number.isFinite(value)||value<0){$('#family-form-preview').textContent='填写有效金额后即可试算，支持小数。';return;}
    const rawRate=read(group==='deposit'?'annualRate':'expectedAnnualRate');
    const rate=rawRate===''||rawRate===undefined?null:decimal(rawRate);
    const asOf=group==='deposit'?todayLocal():WB.projectionAsOf;
    const p=E.projectIncome({group,amount:value,annualRate:rate,termYears:Number(read('termYears'))||undefined,startDate:read('startDate')||'',maturityDate:read('maturityDate')||'',dayBasis:Number(read('dayBasis')||365)},{asOf,horizonDays:365,maturityPolicy:'stop'});
    if((group==='deposit'||liquid)&&rate!==null&&(!Number.isFinite(rate)||rate<0||rate>100)){
      $('#family-form-preview').textContent='请填写 0 至 100 之间的年利率，或留空。';return;
    }
    if(group==='deposit'){
      const display=n=>Number.isFinite(n)?WB.money(n):'待补充';
      $('#family-form-preview').innerHTML=`<div class="maturity-preview"><span>到期总利息<strong>${display(p.fullTermIncome)}</strong></span><span>到期本息合计<strong>${display(p.maturityAmount)}</strong></span></div>
        <p>剩余利息 ${display(p.remainingTermIncome)} · 参考日 ${asOf}</p>
        <p>本金 ${WB.money(value)} 计入家庭资产。${p.fixedTerm?'按约定年率和存款年限估算全期利息。':`自定义期限按实际天数和 ${p.dayBasis} 天基准估算。`}${!Number.isFinite(p.fullTermIncome)?'请补充年利率及存款年限，或填写起息和到期日期。':''}</p>`;
      return;
    }
    if(liquid){
      $('#family-form-preview').innerHTML=`当前余额 <strong>${WB.money(value)}</strong> · ${p.known?`按余额不变估算，365 天利息 ${WB.money(p.projectedIncome)}`:'未设年利率，只计入余额'}。`;
      return;
    }
    const income=n=>Number.isFinite(n)?WB.fmtSigned(n):'待补充资料／假设';
    $('#family-form-preview').innerHTML=`计入家庭资产 <strong>${WB.money(value)}</strong><br>未来 365 天试算 ${income(p.projectedIncome)} · 剩余期限利息 ${income(p.remainingTermIncome)} · 同本金全期利息 ${income(p.fullTermIncome)}<br><span class="muted">存款按录入合同利率和期限估算；银行理财历史年化在其独立页面查看。</span>`;
  }
  function updateDepositTerm() {
    const form=$('#family-asset-form'),area=form&&$('[data-family-fields="deposit"]',form);if(!area)return;
    const start=$('[name="startDate"]',area),term=$('[name="termYears"]',area),end=$('[name="maturityDate"]',area),preview=$('#deposit-maturity-preview');
    if(!start||!term||!end||!preview)return;
    if(term.value){
      const result=E.addTermYears(start.value,Number(term.value));end.value=result;end.readOnly=true;
      preview.textContent=result?`自动到期日：${result}（${term.value} 年期）`:'请补充存款日期，即可自动生成到期日。';
    }else{end.readOnly=false;preview.textContent=end.value?`当前到期日：${end.value}；选择年期可改为自动计算。`:'选择存款日期与年限后自动计算；也可在高级选项填写自定义到期日。';}
  }
  function importModal() {
    modal('导入持仓快照',`<p class="muted">按模板填写并上传 CSV。系统按“产品代码＋平台＋资产类型”识别重复项，确认前不会改变持仓。</p><label class="upload-zone">${icon('upload')}<strong>选择 CSV 文件</strong><span>UTF-8 编码 · 最大 2 MB · Excel 可另存为 CSV</span><input id="csv-file" type="file" accept=".csv,text/csv" class="visually-hidden"></label><div class="form-actions"><button class="btn secondary small" data-action="template">${icon('download')}下载模板</button></div><div id="import-preview" aria-live="polite"></div>`,`<button class="btn secondary" data-action="close-modal">取消</button><button class="btn primary" data-action="confirm-import" disabled>确认导入</button>`,true);
  }
  function holdingCandidate(form,data) {
    const old=WB.state.holdings.find(h=>h.id===form.dataset.id);
    if(data.formVersion==='unified-v06'){
      const cost=decimal(data.holdingCost),quantity=decimal(data.quantity),keepLegacy=old?.valuationMode==='amount'&&String(data.quantity??'').trim()==='';
      data={...data,dividendMode:data.reinvest==='on'||data.reinvest===true?'reinvest':'cash',singlePurchase:data.singlePurchase==='on'||data.singlePurchase===true,investedCost:cost};
      if(data.fundAmountEntry==='1'){
        const amount=decimal(data.currentAmount),keepKnown=old&&old.valuationMode!=='amount'&&data.navDate===old.navDate&&Math.abs(amount-E.marketValue(old))<0.000001;
        if(keepKnown){data.valuationMode='shares';data.quantity=old.quantity;data.unitCost=old.unitCost;data.price=old.price;}
        else{if(old&&old.valuationMode!=='amount')data.priorShareSnapshots=[...(old.priorShareSnapshots||[]),{date:old.navDate,quantity:old.quantity,unitCost:old.unitCost,price:old.price}];data.valuationMode='amount';data.totalCost=cost;data.quantity=0;data.unitCost=0;data.price=1;}
      }
      else if(keepLegacy){data.valuationMode='amount';data.currentAmount=old.amount;data.totalCost=old.totalCost;data.price=old.price;data.quantity=old.quantity;data.unitCost=old.unitCost;data.navDate=old.navDate;}
      else{data.valuationMode='shares';data.quantity=quantity;data.unitCost=quantity>0?cost/quantity:0;data.absorbReinvestedShares=true;}
      delete data.holdingCost;delete data.reinvest;delete data.isRecurring;delete data.formVersion;delete data.fundAmountEntry;
    }
    if(old&&data.dividendMode&&data.dividendMode!==old.dividendMode)data.distributions=(Array.isArray(data.distributions)?data.distributions:old.distributions||[]).map(e=>!e.mode&&!e.dividendMode?{...e,mode:old.dividendMode||'cash'}:e);
    const row={...old,...data,id:old?.id||uid('local'),name:(data.name||'').trim(),code:(data.code||'').trim(),owner:data.owner??old?.owner??'',valuationMode:data.valuationMode||old?.valuationMode||'shares'};
    for(const key of ['fees','dividend','feeRatePct','minCommission','extraFeeAmount','sellFeeRatePct','sellTaxRatePct']){
      if(data[key]!==undefined)row[key]=data[key]===''?0:decimal(data[key]);
    }
    if(row.valuationMode==='amount'){
      row.amount=decimal(data.currentAmount);row.totalCost=decimal(data.totalCost);row.quantity=0;row.unitCost=0;row.price=1;
    }else{
      for(const key of ['quantity','unitCost','price'])row[key]=decimal(data[key]);
      delete row.amount;delete row.totalCost;
    }
    delete row.currentAmount;
    if(old?.costPending && Number.isFinite(row.totalCost))delete row.costPending;
    if(data.investedCost!==undefined)row.investedCost=data.investedCost===''?null:decimal(data.investedCost);
    if(data.absorbReinvestedShares==='on'||data.absorbReinvestedShares===true)row.distributions=(row.distributions||[]).map(e=>(e.mode||e.dividendMode)==='reinvest'&&e.includedInCurrentQuantity===false&&(!validDate(row.navDate)||e.date<=row.navDate)?{...e,includedInCurrentQuantity:true}:e);
    delete row.absorbReinvestedShares;
    if(data.expectedAnnualRate!==undefined)row.expectedAnnualRate=data.expectedAnnualRate===''?null:decimal(data.expectedAnnualRate);
    if(!Number.isFinite(row.previousPrice)||row.previousPrice<=0)row.previousPrice=null;
    if(!old||row.price!==old.price||row.navDate!==old.navDate)row.previousPriceKnown=false;
    return row;
  }
  function updateHoldingPreview() {
    const form=$('#holding-form');if(!form)return;
    const field=name=>$(`[name="${name}"]`,form);
    if(field('formVersion')?.value==='unified-v06'){
      const feeMode=field('feeMode')?.value||'included';
      for(const [selector,hidden] of [['.fee-estimate-fields',feeMode!=='estimate'],['.fee-actual-fields',!['actual','legacy'].includes(feeMode)]]){const group=$(selector,form);if(group){group.hidden=hidden;group.disabled=hidden;}}
      const data={formVersion:'unified-v06',feeMode};for(const name of ['name','code','owner','category','platform','fundAmountEntry','currentAmount','quantity','holdingCost','price','navDate','startDate','fees','dividend','feeRatePct','minCommission','extraFeeAmount','expectedAnnualRate']){const input=field(name);if(input)data[name]=input.value;}
      data.reinvest=field('reinvest')?.checked;data.singlePurchase=field('singlePurchase')?.checked;
      const row=holdingCandidate(form,data);
      if(!Number.isFinite(E.marketValue(row))||!Number.isFinite(E.costValue(row))||!Number.isFinite(row.price)||row.price<=0||!Number.isFinite(row.quantity)||row.quantity<0){$('#holding-preview').textContent='填写真实总份额、总成本和最新价格后即可试算，支持小数。';return;}
      $('#holding-preview').innerHTML=`当前市值 <strong>${WB.money(E.marketValue(row))}</strong> · 投入成本 ${WB.money(E.costValue(row))}<br>平均投入成本 ${row.valuationMode==='amount'?'待补份额':WB.num(row.quantity>0?E.costValue(row)/row.quantity:0)+' 元／份'} · 另计费用 ${WB.money(E.holdingFees(row).appliedFee)}<br>持仓收益 <strong>${WB.fmtSigned(E.profit(row))}</strong> · 分红记录 ${E.distributionSummary(row).recordedCount} 次<br><span class="muted">仅更新预览，不改写正在输入的小数；计划和新增投入不会被算成盈利。</span>`;
      return;
    }
    const mode=field('valuationMode')?.value||'shares',feeMode=field('feeMode')?.value||'legacy';
    const groups=[['.holding-shares-fields',mode==='amount'],['.holding-amount-fields',mode!=='amount'],['.fee-estimate-fields',feeMode!=='estimate'],['.fee-actual-fields',!['actual','legacy'].includes(feeMode)]];
    groups.forEach(([selector,hidden])=>{const group=$(selector,form);if(group){group.hidden=hidden;group.disabled=hidden;}});
    const old=WB.state.holdings.find(h=>h.id===form.dataset.id);
    const data={...(old||{}),valuationMode:mode,feeMode,dividendMode:field('dividendMode')?.value||old?.dividendMode||'cash'};
    for(const name of ['quantity','unitCost','price','currentAmount','totalCost','fees','dividend','feeRatePct','minCommission','extraFeeAmount','investedCost'])data[name]=field(name)?.value;
    data.absorbReinvestedShares=field('absorbReinvestedShares')?.checked;
    const row=holdingCandidate(form,data);
    const required=mode==='amount'?[row.amount,row.totalCost]:[row.quantity,row.unitCost,row.price];
    if(required.some(n=>!Number.isFinite(n)||n<0)||(mode!=='amount'&&row.price<=0)){$('#holding-preview').textContent='可输入任意有效小数；填写金额或价格与数量后即时试算。';return;}
    const fees=E.holdingFees(row),div=E.distributionSummary(row);
    $('#holding-preview').innerHTML=`持仓市值 <strong>${WB.money(E.marketValue(row))}</strong> · 投入成本 ${WB.money(E.costValue(row))}<br>适用买入费用 ${WB.money(fees.appliedFee)}（${esc(fees.label)}） · 持有盈亏 <strong class="${E.profit(row)>=0?'positive':'negative'}">${WB.fmtSigned(E.profit(row))}</strong>${div.extraShares?`<br>含另计再投 ${WB.num(div.extraShares)} 份；未重复作为现金红利。`:''}<br><span class="muted">只更新计算预览，不改写正在输入的成本价、现价或数量。</span>`;
  }
  function sampleCSV() {
    return E.CSV_SAMPLE;
  }
  function previewCSV(text) {
    const result=E.parseCSV(text);
    const incomingKeys=new Map();
    for(const row of result.rows){
      const key=E.importKey(row), signature=JSON.stringify(row);
      if(incomingKeys.has(key)&&incomingKeys.get(key)!==signature){result.errors.push({row:'—',message:'同一文件内同一产品存在不同持仓内容，请保留一条确认后的记录。'});break;}
      incomingKeys.set(key,signature);
    }
    const match=E.previewImport(WB.state.holdings,result.rows);
    importPreview={...result,...match};
    const errors=result.errors;
    $('#import-preview').innerHTML=`<div class="import-summary"><span class="badge ${errors.length?'warning':'positive'}">有效行 ${result.rows.length}</span><span class="badge neutral">新增 ${match.newRows.length}</span><span class="badge neutral">完全重复 ${match.duplicates.length}</span><span class="badge warning">待处理冲突 ${match.conflicts.length}</span></div>${errors.length?`<div class="notice warning"><div><strong>请修正以下错误后重新选择文件</strong><ul>${errors.slice(0,8).map(e=>`<li>第 ${e.row} 行：${esc(e.message)}</li>`).join('')}</ul></div></div>`:''}${match.conflicts.length?`<label class="field"><span>已有持仓与导入行数值不同，请选择处理方式</span><select class="select" id="conflict-strategy"><option value="skip">保留已有持仓，仅导入新增项</option><option value="replace">用导入快照替换冲突持仓</option></select></label>`:''}<div class="table-wrap import-preview"><table class="data-table"><thead><tr><th>产品名称</th><th>平台</th><th>份额</th><th>净值</th><th>持仓金额</th></tr></thead><tbody>${result.rows.slice(0,8).map(h=>`<tr><td>${esc(h.name)}</td><td>${esc(h.platform)}</td><td>${h.valuationMode==='amount'?'按金额':WB.num(h.quantity)}</td><td>${h.valuationMode==='amount'?'—':WB.money(h.price)}</td><td>${WB.money(E.marketValue(h))}</td></tr>`).join('')}</tbody></table></div>${result.rows.length>8?'<p class="muted">仅预览前 8 行，确认时处理全部有效行。</p>':''}<p class="muted">完全重复项自动跳过。含错误的文件整批暂不导入。</p>`;
    updateImportButton();
  }
  function updateImportButton() {
    const r=importPreview;if(!r)return;
    const replacing=$('#conflict-strategy')?.value==='replace';
    $('[data-action="confirm-import"]').disabled=!!r.errors.length||(!r.newRows.length&&!(replacing&&r.conflicts.length));
  }
  function confirmImport() {
    const r=importPreview;
    if(!r||r.errors.length)return;
    const replace=$('#conflict-strategy')?.value==='replace';
    let count=0;
    if(replace) {
      r.conflicts.map(c=>c.incoming).forEach(incoming=>{
        const old=WB.state.holdings.find(h=>E.importKey(h)===E.importKey(incoming));
        if(old) {
          const mode=incoming.valuationMode==='amount'?'amount':'shares';
          Object.assign(old,incoming,{id:old.id,valuationMode:mode});
          if(mode==='shares'){delete old.amount;delete old.totalCost;}
          count++;
        }
      });
    }
    r.newRows.forEach((h,i)=>{WB.state.holdings.push({...h,id:`local-${Date.now()}-${i}`});count++;});
    if(!count)return;
    save();closeModal();shell();toast(`已处理 ${count} 项持仓，重复记录已跳过。`);
  }
  function goalParams() {
    return {initial:Number($('#goal-initial')?.value),target:Number($('#goal-target')?.value),monthly:Number($('#goal-monthly')?.value),years:Number($('#goal-years')?.value),annualRate:Number($('#goal-rate')?.value)};
  }
  function calculateGoal() {
    const el=$('#goal-results');if(!el)return;
    const p=goalParams();
    if(Object.values(p).some(v=>!Number.isFinite(v))||p.initial<0||p.target<=0||p.monthly<0||p.years<=0||p.years>100||p.annualRate<=-100||p.annualRate>100) {el.innerHTML='<div class="notice warning">请填写有效的金额、期限（0–100 年）和收益假设（大于 −100%、不超过 100%）。</div>';return;}
    const fv=E.goalFV(p),required=E.requiredMonthly(p),gap=p.target-fv;
    el.innerHTML=`<div class="metric-grid"><div class="metric"><span>假设期末金额</span><strong>${WB.money(fv)}</strong></div><div class="metric"><span>${gap>0?'距离目标尚差':'超过目标金额'}</span><strong>${WB.money(Math.abs(gap))}</strong></div><div class="metric"><span>达到目标所需月投入</span><strong>${Number.isFinite(required)?WB.money(required):'请增加期限'}</strong></div></div><div class="table-wrap"><table class="data-table"><thead><tr><th>假设场景</th><th>年收益假设</th><th>假设期末金额</th><th>目标完成比例</th></tr></thead><tbody>${[-2,0,2].map((delta,i)=>{const rate=Math.max(-99,p.annualRate+delta);const value=E.goalFV({...p,annualRate:rate});return `<tr><td>${['较低收益假设','输入的基准假设','较高收益假设'][i]}</td><td>${rate.toFixed(1)}%</td><td>${WB.money(value)}</td><td>${(value/p.target*100).toFixed(1)}%</td></tr>`;}).join('')}</tbody></table></div><p class="muted">按月末投入、按月复利计算，暂未计税费及通胀；三个场景都是计算假设，不是收益预测。</p>`;
  }
  function calculateFX() {
    const target=$('#fx-result');if(!target)return;
    const amount=Number($('#fx-amount')?.value),rate=Number($('#fx-rate')?.value),shift=Number($('#fx-shift')?.value||0);
    if(!Number.isFinite(amount)||!Number.isFinite(rate)||amount<0||rate<=0) {target.textContent='请输入有效金额与正数汇率';if($('#fx-impact'))$('#fx-impact').textContent='—';return;}
    target.textContent=WB.money(amount*rate);
    if($('#fx-impact'))$('#fx-impact').innerHTML=`汇率变化 ${shift>0?'+':''}${shift.toFixed(1)}%：人民币价值变化 <strong class="${shift>=0?'positive':'negative'}">${WB.fmtSigned(amount*rate*shift/100)}</strong>`;
    if($('#fx-shift-label'))$('#fx-shift-label').textContent=`${shift>0?'+':''}${shift.toFixed(1)}%`;
  }
  function download(name,content,type='text/plain;charset=utf-8') {
    const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  function recordFamily(add) {
    if(WB.privacy){toast('请先显示金额，再保存或下载家庭资产记录。');return;}
    if($('#modal-root').children.length){toast('请先完成当前编辑。');return;}
    if(add&&syncAuto(false,true)===null)return;
    const old=WB.state.wealthHistory,history=historyView.all();
    let records=history;
    if(add){
      if(draftRecoveryRequired||externalDraftChanged){toast('未新增资产记录。请先核对本地账本。');return;}
      if(!validState(WB.state)){toast('账本未通过校验，未新增资产记录。');return;}
      const now=H.capture(WB.familySummary,new Date().toISOString(),WB.state),last=history.at(-1);
      if(last&&Math.abs(Date.parse(now.at)-Date.parse(last.at))<2000&&last.flowCount===now.flowCount&&last.savingsGoal===now.savingsGoal&&last.total===now.total&&JSON.stringify(last.items)===JSON.stringify(now.items)){
        toast('刚刚已保存相同金额。如需另一份文件，请用「重新下载 Excel」。');return;
      }
      if(!H.valid([now],E.householdGroups)){toast('本次金额或时间无法记录，请检查账本。');return;}
      records=[...history,now];
      WB.state.wealthHistory=records;
      if(!save('record')){
        if(old===undefined)delete WB.state.wealthHistory;
        else WB.state.wealthHistory=old;
        toast('未能保存资产记录，未导出文件。');return;
      }
    }
    if(!records.length){toast('请先保存第一笔资产记录。');return;}
    const stamp=H.clock(records.at(-1).at).replace(/[-:]/g,'').replace(' ','-');
    let success=false;
    try{
      download(`观澜-家庭资产-${stamp}-第${records.length}次.xlsx`,window.WealthXlsx.build(records,WB.state),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      success=true;
    } catch(_){}
    if(add){
      navigate('history');
      $('.hero-art')?.classList?.add('recorded');
    }
    const result=add?`第 ${records.length} 次家庭资产记录已保存。`:'';
    toast(result+(success?'已发起 Excel 下载。':'Excel 未生成，请在「资产记录」中重新下载。'));
  }
  function exportCSV() {
    const fields=['code','name','category','platform','quantity','unitCost','price','previousPrice','navDate','currency','indexLabel','dividend','fees','note','owner','valuationMode','amount','totalCost','feeMode','feeRatePct','minCommission','extraFeeAmount','sellFeeRatePct','sellTaxRatePct','dividendMode','distributions','distributionsReplaceLegacy','investedCost','brokerPnlAdjustment','brokerSnapshot','costPending','reserveForRecurring'];
    const labels=['产品代码','产品名称','资产类型','持有平台','持有份额','单位成本','最新净值','前日净值','净值日期','币种','跟踪指数','累计现金分红','累计费用','备注','账户所属人','录入方式','持仓金额','持仓成本','feeMode','feeRatePct','minCommission','extraFeeAmount','sellFeeRatePct','sellTaxRatePct','dividendMode','distributions','distributionsReplaceLegacy','investedCost','brokerPnlAdjustment','brokerSnapshot','costPending','reserveForRecurring'];
    const cell=v=>{let t=String(v??'');if(typeof v==='string'&&/^[=+\-@]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"';};
    const csv=[labels.map(cell).join(','),...WB.state.holdings.map(h=>fields.map(k=>cell(['distributions','brokerSnapshot'].includes(k)?(h[k]?JSON.stringify(h[k]):''):k==='previousPrice'&&h.previousPriceKnown===false?'':k==='category'?E.categories.find(c=>c.id===h.category)?.label:h.valuationMode==='amount'&&['quantity','unitCost','price','previousPrice'].includes(k)?'':(h[k]??(k==='currency'?'CNY':k==='dividend'||k==='fees'?0:'')))).join(','))].join('\r\n');
    download('观澜-投资持仓快照.csv','\uFEFF'+csv,'text/csv;charset=utf-8');toast('持仓 CSV 已导出。');
  }
  function exportFamilyCSV() {
    const asOf=todayLocal();
    const estimates=new Map(E.projectionEntries(WB.state).filter(e=>e.group==='deposit').map(e=>[e.id,E.projectIncome(e,{asOf,enabledOverride:true})]));
    const estimatedAmount=value=>Number.isFinite(value)?value.toFixed(2):'待补充';
    const headings=['家庭类别','资产名称','持有机构','币种','原币余额','人工汇率','人民币资产金额','估值日期','累计已缴保费','保障额度','备注','账户所属人','账户名称','约定年利率','年收益假设','起息投入日','到期日','存款年限','到期总利息','到期本息合计','剩余利息','剩余利息参考日','计息方式'];
    const rows=WB.state.familyAssets.filter(a=>!a.excluded).map(a=>{
      const p=estimates.get(a.id);
      const maturity=p?[estimatedAmount(p.fullTermIncome),estimatedAmount(p.maturityAmount),estimatedAmount(p.remainingTermIncome),asOf,p.fixedTerm?'按约定年数':`按实际天数 / ${p.dayBasis}`]:['','','','',''];
      return [E.householdGroups.find(g=>g.id===a.group)?.label,a.name,a.institution,a.currency||'CNY',a.group==='forex'?a.foreignAmount:'',a.group==='forex'?a.fxRate:'',E.familyAssetValue(a),a.valuationDate,a.group==='insurance'?a.premiumPaid:'',a.group==='insurance'?a.coverage:'',a.note||'',a.owner||'未指定所属人',a.accountName||'',a.annualRate??'',a.expectedAnnualRate??'',a.startDate||'',a.maturityDate||'',a.termYears||'',...maturity];
    });
    for(const v of E.wealthValuations(WB.state)){
      if(!v.amount)continue;
      const line=Array(headings.length).fill('');
      Object.assign(line,{0:'银行理财',1:'银行汇总与产品明细的估值差',2:v.institution,3:'CNY',6:v.amount,7:v.date,10:'仅计入当前资产，不计入产品收益',11:v.owner});
      rows.push(line);
    }
    for(const h of WB.state.holdings)rows.push(['风险性收益',h.name,h.platform,'CNY','','',E.marketValue(h),h.navDate,'','',`${h.code} · ${E.categories.find(c=>c.id===h.category)?.label}`,h.owner||'未指定所属人',h.accountName||'', '',h.expectedAnnualRate??'',h.startDate||'',h.maturityDate||'','','','','','','']);
    const cell=v=>{let t=String(v??'');if(typeof v==='string'&&/^[=+\-@]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"';};
    download('观澜-家庭资产总表.csv','\uFEFF'+[headings,...rows].map(r=>r.map(cell).join(',')).join('\r\n'),'text/csv;charset=utf-8');toast('家庭总表已导出，风险持仓只计入一次。');
  }
  // Freeze the revision at dialog open. A background price refresh or another
  // tab must not be silently overwritten by a previously previewed transaction.
  function flowCtx(replace=false) {
    const state=WB.state,revision=lastStoredDraft;
    function commit(next,message){
      if(state!==WB.state||lastStoredDraft!==revision||externalDraftChanged){toast('账本已更新，请重新打开本次操作。');return false;}
      if(!validState(next)){toast('未通过账本校验，原记录保持不变。');return false;}
      if(replace&&!unlockRecoveryForReplacement())return false;
      const prior=WB.state;
      WB.state=JSON.parse(JSON.stringify(next));
      if(!WB.state.flowBaseline&&window.Flows)WB.state.flowBaseline=Flows.baseline(WB.state);
      if(!WB.state.researchNotes)WB.state.researchNotes=[];
      if(!save(replace?'replace':'edit')){
        WB.state=prior;
        toast('未能写入，已保留原账本。请核对存储空间与页面版本。');
        return false;
      }
      if(replace){WB.platform='all';recordIndex=null;loadProjectionScenario();}
      closeModal();shell();toast(message);
      if(!replace)document.querySelector('#app .fl-jot, #app .fl-intro, #app .fl-toolbar')?.classList?.add('fl-done');
      return true;
    }
    return {state,esc,modal,closeModal,toast,download,validState,commit,money:WB.money,privacy:WB.privacy,addAccount:()=>familyAssetForm('liquid')};
  }
  function action(name, el) {
    if(name.startsWith('auto-')&&window.AutoUI?.handle(flowCtx(),name,el?.dataset?.id))return;
    if((name.startsWith('flow-')||name==='savings-goal')&&window.FlowUI?.handle(flowCtx(name==='flow-restore'),name,el?.dataset?.id))return;
    if(window.GoldUI?.handleAction(name,el))return;
    if(window.RecurringUI?.handleAction(name,el))return;
    const id=el?.dataset.id;
    if(WB.privacy&&['edit-holding','edit-liability','edit-goal','edit-family-asset','dividends'].includes(name)){
      pendingPrivateAction={name,id};
      modal('显示金额后编辑','<p>编辑表单将显示这项记录的原始金额。</p>','<button class="btn secondary" data-action="close-modal">取消</button><button class="btn primary" data-action="unlock-edit">显示金额并继续</button>');return;
    }
    switch(name) {
      case 'save-history':recordFamily(true);break;
      case 'switch-chart':historyView.switchView('chart',el.dataset.view);break;
      case 'switch-layout':historyView.switchView('layout',el.dataset.view);break;
      case 'view-record':{
        const selected=Number(el.dataset.index);
        if(!Number.isInteger(selected)||!historyView.all()[selected])return;
        if(WB.page!=='history')navigate('history',selected);
        else{
          recordIndex=selected;
          const focused=document.activeElement===el;
          $('#page-content').innerHTML=historyView.page(recordIndex);
          if(focused)$('#record-index').focus({preventScroll:true});
        }
        break;
      }
      case 'toggle-nav':{
        narrowSidebar=!narrowSidebar;
        $('.app-shell').classList.toggle('narrow',narrowSidebar);
        el.setAttribute('aria-pressed',String(narrowSidebar));
        break;
      }
      case 'fold-nav':{
        const index=Number(el.dataset.index);
        if(closedGroups.has(index))closedGroups.delete(index);else closedGroups.add(index);
        el.closest('.nav-section').classList.toggle('folded',closedGroups.has(index));
        el.setAttribute('aria-expanded',String(!closedGroups.has(index)));
        break;
      }
      case 'export-history':recordFamily(false);break;
      case 'export-original-draft':try{download('观澜-升级前原始草稿.json',unpackDraft(originalDraftText)||'{}','application/json');}catch(_){download('观澜-原始草稿.glz',originalDraftText,'application/octet-stream');}break;
      case 'toggle-institution':{
        const items=document.getElementById(el.getAttribute('aria-controls'));
        if(items){
          items.hidden=!items.hidden;
          el.setAttribute('aria-expanded',String(!items.hidden));
        }
        break;
      }
      case 'show-projection':WB.privacy=false;navigate('annual-income');break;
      case 'reset-projection':projectionOverrides={};projectionBudget=null;shell();toast('已按当前持仓恢复测算草稿，尚未更改已保存方案。');break;
      case 'save-projection':{
        const error=projectionErrors();if(error){toast(error);break;}
        const p=getProjection();if(p.totalAllocatedAmount>projectionBudgetValue()+.01){toast('方案超出预算，请调整配置金额或预算。');break;}
        const cleaned=Object.fromEntries(Object.entries(projectionOverrides).map(([key,v])=>[key,v.enabled===false?{enabled:false}:v]));
        WB.state.incomeScenario=JSON.parse(JSON.stringify({...projectionOptions,budget:projectionBudgetValue(),overrides:cleaned}));if(save()){const stamp=$('#scenario-stamp');if(stamp)stamp.innerHTML=WB.entryTime(WB.state.incomeScenario);toast('测算方案已保存，实际资产记录保持独立。');}else toast('未能保存测算方案。');break;
      }
      case 'export-income':{
        if(projectionErrors()){toast('请先修正测算输入。');break;}
        const p=getProjection(),head=['类别','产品','机构','账户','方案金额','收益假设百分比','起息日','到期日','计息年天数','有效计息天数','年度窗口收益','是否计入','测算起点','到期假设','账户所属人','存款计息方式'];
        const quote=v=>{let s=String(v??'');if(typeof v==='string'&&/^[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
        const rows=p.entries.map(e=>[E.householdGroups.find(g=>g.id===e.group)?.label,e.name,e.institution,e.accountName,e.amount,e.annualRate??'',e.startDate,e.maturityDate,e.dayBasis,e.activeDays,e.known?e.projectedIncome:'待补充',e.enabled?'是':'否',projectionOptions.asOf,projectionOptions.maturityPolicy==='stop'?'到期不续投':'假设同利率续投',e.owner||'未指定所属人',e.group==='deposit'?(e.fixedTerm?`${e.termYears}年期按全期利息分摊`:'按实际天数'):'']);
        download('观澜-年度收益测算.csv','\uFEFF'+[head,...rows].map(r=>r.map(quote).join(',')).join('\r\n'),'text/csv;charset=utf-8');toast('已导出当前方案的年度测算明细。');break;
      }
      case 'choose-asset':chooseAsset();break;
      case 'add-family-asset':familyAssetForm(el?.dataset.group);break;
      case 'edit-family-asset':familyAssetForm(undefined,id);break;
      case 'delete-family-asset':modal('删除家庭资产记录？','<p>将从当前草稿中移除此笔资产，并更新家庭资产合计。</p>',`<button class="btn secondary" data-action="close-modal">取消</button><button class="btn danger" data-action="confirm-delete-family" data-id="${esc(id)}">确认删除</button>`);break;
      case 'confirm-delete-family':WB.state.familyAssets=WB.state.familyAssets.filter(a=>a.id!==id);save();closeModal();shell();toast('资产记录已删除。');break;
      case 'export-family-csv':if(WB.privacy){toast('请先显示金额，再导出家庭资产总表。');return;}exportFamilyCSV();break;
      case 'unlock-edit':{const p=pendingPrivateAction;pendingPrivateAction=null;WB.privacy=false;closeModal();shell();if(p)action(p.name,{dataset:{id:p.id}});break;}
      case 'privacy':WB.privacy=!WB.privacy;shell();if($('#modal-root').children.length)closeModal();break;
      case 'menu':$('.sidebar').classList.add('open');$('.mobile-overlay').classList.add('open');break;
      case 'close-menu':$('.sidebar')?.classList.remove('open');$('.mobile-overlay')?.classList.remove('open');break;
      case 'import':importModal();break;
      case 'template':download('观澜-持仓导入模板.csv',sampleCSV(),'text/csv;charset=utf-8');break;
      case 'confirm-import':confirmImport();break;
      case 'close-modal':closeModal();break;
      case 'add-holding':holdingForm();break;
      case 'edit-holding':holdingForm(id);break;
      case 'detail':detail(id);break;
      case 'dividends':dividendModal(id);break;
      case 'delete-dividend':modal('删除这笔分红记录？','<p>将重算红利、有效份额和盈亏，基础持仓数量保持原值。</p>',`<button class="btn secondary" data-action="dividends" data-id="${esc(id)}">取消</button><button class="btn danger" data-action="confirm-delete-dividend" data-id="${esc(id)}" data-index="${Number(el.dataset.index)}">确认删除</button>`);break;
      case 'confirm-delete-dividend':{const h=WB.state.holdings.find(x=>x.id===id),index=Number(el.dataset.index);if(h&&Number.isInteger(index)&&index>=0&&index<(h.distributions||[]).length){h.distributions=h.distributions.filter((_,i)=>i!==index);save();shell();dividendModal(id);}break;}
      case 'export-upgrade-backup':case 'export-previous-backup':{try{const raw=localStorage.getItem(name==='export-upgrade-backup'?(localStorage.getItem(V06_BACKUP)?V06_BACKUP:UPGRADE_BACKUP):PREVIOUS_BACKUP);if(raw)download(name==='export-upgrade-backup'?'观澜-升级前原始草稿.json':'观澜-上次保存前草稿.json',unpackDraft(raw),'application/json');else toast('暂无这份备份，首次保存已有草稿时自动建立。');}catch(_){toast('浏览器不允许读取备份，请导出当前完整草稿。');}break;}
      case 'delete-holding':modal('删除此持仓？','<p>此操作会从当前浏览器的本地草稿中移除这项持仓。可先在数据中心导出备份。</p>',`<button class="btn secondary" data-action="close-modal">取消</button><button class="btn danger" data-action="confirm-delete-holding" data-id="${esc(id)}">确认删除</button>`);break;
      case 'confirm-delete-holding':WB.state.holdings=WB.state.holdings.filter(h=>h.id!==id);save();closeModal();shell();toast('持仓已删除。');break;
      case 'edit-liability':modal('家庭负债',`<form id="liability-form">${WB.entryTime({lastAdjustedAt:WB.state.liabilitiesAdjustedAt})}<label class="field"><span>家庭负债合计（人民币）</span><input class="input" name="liabilities" type="number" min="0" max="100000000000" step="0.01" value="${WB.state.liabilities}" required></label><p class="muted">用于家庭净资产计算，按六类家庭资产合计减去此项负债。</p></form>`,'<button class="btn secondary" data-action="close-modal">取消</button><button class="btn primary" form="liability-form" type="submit">保存</button>');break;
      case 'goal-calculate':calculateGoal();break;
      case 'edit-goal':{
        const g=WB.state.goals.find(g=>g.id===id);if(!g)return;
        const input=(label,name,value,min=0)=>`<label class="field"><span>${label}</span><input class="input" name="${name}" type="number" value="${Number(value)||0}" min="${min}" step="any" required></label>`;
        modal('编辑目标与资金分配',`<form id="goal-edit-form" data-id="${esc(id)}"><label class="field"><span>目标名称</span><input class="input" name="name" value="${esc(g.name)}" maxlength="40" required></label><div class="form-grid" style="margin-top:18px">${input('目标金额（元）','target',g.target,1)}${input('已指定资金（元）','current',g.current)}${input('计划月投入（元）','monthly',g.monthly)}${input('积累期限（年）','years',g.years,0.1)}</div><p class="muted">各目标指定资金合计不超过家庭总资产；分配只用于规划，不改变平台持仓。</p><p class="form-error" id="goal-edit-error" role="alert"></p></form>`,'<button class="btn secondary" data-action="close-modal">取消</button><button class="btn primary" type="submit" form="goal-edit-form">保存目标</button>');break;
      }
      case 'goal-save':{
        const p=goalParams();if(Object.values(p).some(v=>!Number.isFinite(v))||p.target<=0||p.monthly<0||p.years<=0||p.years>100||p.initial<0||p.annualRate<=-100||p.annualRate>100){toast('请先填写有效的目标参数。');return;}
        modal('保存目标',`<form id="goal-name-form"><label class="field"><span>目标名称</span><input class="input" name="name" maxlength="40" value="新的家庭目标" required></label><p class="muted">保存测算金额、投入与期限；已指定资金从零开始，可在目标中单独编辑分配。</p><input type="hidden" name="params" value="${esc(JSON.stringify(p))}"></form>`,'<button class="btn secondary" data-action="close-modal">取消</button><button class="btn primary" form="goal-name-form" type="submit">保存目标</button>');break;
      }
      case 'read-all':WB.state.notifications.forEach(n=>n.read=true);save();shell();toast('已将全部消息标记为已读。');break;
      case 'read-one':{const n=WB.state.notifications.find(n=>n.id===id);if(n){n.read=true;save();shell();}break;}
      case 'add-research':modal('新增研究记录','<form id="research-form"><label class="field"><span>研究主题</span><input class="input" name="title" maxlength="80" required placeholder="例如：核对 QDII 的实际跟踪指数"></label><label class="field"><span>依据、判断与待核验项</span><textarea class="input" name="body" rows="5" maxlength="3000" required placeholder="记录来源链接、资料日期、支持或反对证据……"></textarea></label></form>','<button class="btn secondary" data-action="close-modal">取消</button><button class="btn primary" form="research-form" type="submit">保存记录</button>');break;
      case 'export-csv':exportCSV();break;
      case 'export-json':download('观澜-本地草稿备份.json',JSON.stringify(WB.state,null,2),'application/json');toast('本地草稿备份已导出。');break;
      case 'restore-json':modal('恢复本地备份','<p class="muted">选择本工作台导出的 JSON 备份。还原会同时替换资产明细及历史记录。</p><label class="upload-zone"><strong>选择 JSON 备份</strong><input id="restore-file" type="file" accept=".json,application/json"></label><div id="restore-preview" aria-live="polite"></div>','<button class="btn secondary" data-action="close-modal">取消</button><button class="btn primary" data-action="confirm-restore" disabled>确认恢复并替换</button>');break;
      case 'confirm-restore':if(pendingRestore)flowCtx(true).commit(pendingRestore,'已恢复本地备份。');break;
      default:toast('此操作暂不可用。');
    }
  }
  for(const eventType of ['pointerover','pointerout','focusin','focusout']){
    document.addEventListener(eventType,event=>{
      const t=event.target.closest?.('[data-slice]');
      if(t&&!t.contains(event.relatedTarget))historyView.highlight(t,eventType==='pointerover'||eventType==='focusin');
    });
  }
  document.addEventListener('click',event=>{
    const el=event.target.closest('[data-page],[data-action],[data-range],[data-platform],[data-category],[data-research-tab]');
    if(el) {
      if(el.disabled)return;
      if(el.dataset.page)navigate(el.dataset.page);
      else if(el.dataset.action)action(el.dataset.action,el);
      else if(el.dataset.range){chartRange=el.dataset.range;shell();}
      else if(el.dataset.platform){WB.platform=WB.platform===el.dataset.platform?'all':el.dataset.platform;shell();}
      else if(el.dataset.category){WB.category=el.dataset.category;$('#page-content').innerHTML=Views.holdings(WB.category,WB.search);}
      else if(el.dataset.researchTab){$$('[data-research-tab]').forEach(b=>{b.classList.toggle('active',b===el);b.setAttribute('aria-selected',String(b===el));});$$('.research-pane').forEach(p=>p.hidden=p.dataset.pane!==el.dataset.researchTab);}
    }
    if(event.target.classList.contains('modal-backdrop'))closeModal();
  });
  document.addEventListener('change',event=>{
    const el=event.target;
    if(el.id==='record-index'&&WB.page==='history'){
      recordIndex=Number(el.value);
      $('#page-content').innerHTML=historyView.page(recordIndex);
      $('#record-index').focus();
    }
    if(el.id==='platform-filter'&&investmentPages.has(WB.page)){WB.platform=el.value;shell();}
    if(el.id==='institution-filter'&&WB.page==='ownership'){
      institutionFilter=el.value;
      $('#institution-results').innerHTML=institutionTable(E.ownershipSummary(WB.state,institutionFilter));
    }
    if(el.dataset.task){WB.state.completedTasks=WB.state.completedTasks.filter(id=>id!==el.dataset.task);if(el.checked)WB.state.completedTasks.push(el.dataset.task);save();shell();}
    if(el.id==='conflict-strategy')updateImportButton();
    if(el.id==='holding-mode')updateHoldingPreview();
    if(el.id==='fee-mode')updateHoldingPreview();
    if(el.id==='distribution-mode')updateDividendForm();
    if(el.name==='category'&&el.closest('#holding-form')){
      const f=el.closest('form'),fields=f.elements;
      const amount=['qdii','bond','mutual','cash'].includes(el.value);
      const isCash=el.value==='cash';
      const entry=fields.currentAmount||fields.quantity;
      if((fields.fundAmountEntry.value==='1')!==amount){
        if(f.querySelector('.amount-note'))f.querySelector('.amount-note').hidden=!amount;
        fields.fundAmountEntry.value=amount?'1':'0';
        entry.value='';entry.name=amount?'currentAmount':'quantity';
        entry.previousElementSibling.textContent=amount?'当前持有金额（元）':'当前总份额／股数';
        if(amount){fields.price.value='';fields.price.closest('label').hidden=true;fields.price.required=false;}
        else if(fields.price.type==='hidden'){
          fields.price.outerHTML='<label class="field"><span>最新单价</span><input class="input" name="price" inputmode="decimal" required></label>';
        }else{fields.price.closest('label').hidden=false;fields.price.required=true;}
      }
      if(isCash&&fields.holdingCost)fields.holdingCost.value=entry.value;
      updateHoldingPreview();
    }
    if(el.dataset.projectionField)projectionInput(el);
    if(el.id==='projection-policy'){projectionOptions.maturityPolicy=el.value;updateProjectionResults();}
    if(['family-group','deposit-term','institution-select','wealth-period-mode','deposit-type'].includes(el.id))updateFamilyPreview();
    if(el.id==='family-currency'){const input=$('[name="fxRate"]',$('#family-asset-form'));if(input)input.value='';updateFamilyPreview();}
    if(el.id==='fx-currency'){$('#fx-rate').value='';calculateFX();}
    if(el.id==='csv-file'&&el.files?.[0]){const f=el.files[0];if(f.size>2*1024*1024){toast('请选择不超过 2 MB 的 CSV 文件。');return;}f.text().then(text=>{if($('#import-preview'))previewCSV(text);}).catch(()=>toast('读取文件失败，请重新选择。'));}
    if(el.id==='restore-file'&&el.files?.[0]){
      const f=el.files[0];pendingRestore=null;$('[data-action="confirm-restore"]').disabled=true;
      if(f.size>4*1024*1024){$('#restore-preview').textContent='请选择不超过 4 MB 的备份。';return;}
      f.text().then(text=>{
        if(!$('#restore-preview'))return;
        try{
          const parsed=JSON.parse(text);
          if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)||parsed.version!==1||!Array.isArray(parsed.holdings))throw new Error('格式不匹配');
          const data=E.migrateState(parsed);
          if(!validState(data)||!data.goals.every(g=>g.id&&typeof g.name==='string'&&['target','current','monthly','years'].every(k=>Number.isFinite(g[k])&&g[k]>=0))||!data.notifications.every(n=>n.id&&typeof n.title==='string'&&typeof n.body==='string')||(data.researchNotes&&!Array.isArray(data.researchNotes)))throw new Error('格式不匹配');
          pendingRestore=data;
          $('#restore-preview').innerHTML=`<div class="notice info">家庭记录 ${data.familyAssets.length} 项 · 投资持仓 ${data.holdings.length} 项 · 目标 ${data.goals.length} 项 · 研究 ${(data.researchNotes||[]).length} 条<br>家庭资产 ${WB.money(E.familySummary(data).assets)}。此备份包含 ${(data.wealthHistory||[]).length} 次资产记录，将替换本机账本和现有的 ${historyView.all().length} 次记录。</div>`;
          $('[data-action="confirm-restore"]').disabled=false;
        }catch(_){$('#restore-preview').textContent='备份格式或数据无效，请选择本工作台导出的完整 JSON。';}
      }).catch(()=>toast('备份读取失败。'));
    }
  });
  document.addEventListener('input',event=>{
    const el=event.target;
    if(el.id==='holding-search'){
      WB.search=el.value;const pos=el.selectionStart;
      const cat=WB.page==='stocks'?'stock':WB.page==='etf'?'etf':WB.page==='bonds'?'bond':WB.category==='all'?'fund':WB.category;
      $('#page-content').innerHTML=Views.holdings(cat,WB.search);const next=$('#holding-search');next?.focus();next?.setSelectionRange(pos,pos);
    }
    if(el.name==='currentAmount'&&el.form?.id==='holding-form'&&el.form.elements.category.value==='cash')el.form.elements.holdingCost.value=el.value;
    if(el.closest?.('#holding-form'))updateHoldingPreview(el.name);
    if(el.closest?.('#family-asset-form'))updateFamilyPreview();
    if(el.dataset?.projectionField)projectionInput(el);
    if(el.id==='projection-asof'){projectionOptions.asOf=el.value;if(validDate(el.value))WB.projectionAsOf=el.value;updateProjectionResults();}
    if(el.id==='projection-budget'){projectionBudget=el.value===''?NaN:Number(el.value);updateProjectionResults();}
    if(el.id.startsWith('goal-'))calculateGoal();
    if(el.id.startsWith('fx-'))calculateFX();
  });
  document.addEventListener('submit',event=>{
    const form=event.target;event.preventDefault();const d=Object.fromEntries(new FormData(form));
    if(window.GoldUI?.handleSubmit(form,d))return;
    if(window.RecurringUI?.handleSubmit(form,d))return;
    if(form.id==='reserve-balance-form'){
      const amount=decimal(d.balance),h=WB.state.holdings.find(x=>x.id===form.dataset.id&&x.reserveForRecurring&&x.category==='cash');
      if(!h||!Number.isFinite(amount)||amount<0){$('#reserve-error').textContent='请填写有效的非负余额。';return;}
      if(window.Flows){
        try{flowCtx().commit(Flows.apply(WB.state,{type:'adjust',fromId:h.id,amount}),'备用金余额已校准。');}
        catch(e){$('#reserve-error').textContent=e.message;}
        return;
      }
      Object.assign(h,{amount,totalCost:amount,investedCost:amount,navDate:todayLocal()});
      save();closeModal();shell();toast('证券账户备用金已更新。');return;
    }
    if(form.id==='family-asset-form'){
      const old=WB.state.familyAssets.find(a=>a.id===form.dataset.id),group=d.group;
      // Preserve unrelated metadata and references across reclassification.
      // Remove prior product-specific inputs before applying the active fields.
      const record={...old,id:old?.id||uid('family'),group,name:(d.name||'').trim(),owner:d.owner??old?.owner??'',accountName:(d.accountName||'').trim(),valuationDate:d.valuationDate||old?.valuationDate||todayLocal(),note:d.note??old?.note??''};
      if(old&&old.group!==group){
        if(old.excluded){$('#family-form-error').textContent='请先在账户用途中恢复统计，再调整分类。';return;}
        delete record.purpose;delete record.excluded;
        if(old.termYears)record.previousDepositTerm=old.termYears;
        if(old.startDate)record.previousStartDate=old.startDate;
        for(const field of ['principal','depositType','termYears','startDate','maturityDate','annualRate','expectedAnnualRate','rateKnown','annualRateConfirmed','dayBasis','projectionEnabled','holdingPeriodMode','holdingDays','hasCashFlows','cashDistributions','premiumPaid','coverage','nextPaymentDate','foreignAmount','fxRate'])delete record[field];
      }
      record.institution=['deposit','wealth','liquid'].includes(group)?(d.institution==='__other'?(d.institutionOther||'').trim():(d.institution||'').trim()):(d.institutionGeneric||'').trim();
      if(group==='liquid'){
        record.name=record.name||record.accountName||record.institution+'余额';
        const accountKey=a=>(a.accountName||'').trim()||a.name.trim();
        const sameSource=a=>(a.owner||'')===record.owner&&(a.institution||a.platform).trim()===record.institution;
        const duplicate=WB.state.familyAssets.some(a=>a.id!==record.id&&a.group==='liquid'&&sameSource(a)&&accountKey(a)===accountKey(record));
        if(duplicate){$('#family-form-error').textContent='已登记该账户。请调整原账户余额，或填不同账户名称。';return;}
        const riskDuplicate=WB.state.holdings.some(h=>h.category==='cash'&&sameSource(h)&&[accountKey(h),h.accountName||h.platform+'投资账户'].includes(accountKey(record)));
        if(riskDuplicate){$('#family-form-error').textContent='该账户的现金已在风险性收益中登记，请核对账户名称。';return;}
      }
      for(const key of ['amount','principal','annualRate','expectedAnnualRate','premiumPaid','coverage','foreignAmount','fxRate','cashDistributions']){
        if(d[key]!==undefined)record[key]=d[key]===''?(key==='annualRate'||key==='expectedAnnualRate'?null:0):decimal(d[key]);
      }
      if(d.dayBasis!==undefined)record.dayBasis=Number(d.dayBasis||365);
      if(d.maturityDate!==undefined)record.maturityDate=d.maturityDate;
      if(d.nextPaymentDate!==undefined)record.nextPaymentDate=d.nextPaymentDate;
      if(group==='deposit'){
        record.principal=record.amount;record.currency='CNY';record.depositType=d.depositType??'';
        if(record.annualRate>100){$('#family-form-error').textContent='请填写 0 至 100 之间的约定年利率，或留空。';return;}
        record.termYears=d.termYears?Number(d.termYears):undefined;record.startDate=d.startDate??'';
        if(record.termYears)record.maturityDate=E.addTermYears(record.startDate,record.termYears);
      }else if(group==='wealth'){
        record.currency='CNY';record.holdingPeriodMode=d.holdingPeriodMode||old?.holdingPeriodMode||'date';
        record.hasCashFlows=d.hasCashFlows==='on'||d.hasCashFlows===true;
        if(record.holdingPeriodMode==='days'){
          if(record.startDate)record.previousStartDate=record.startDate;
          record.startDate='';record.holdingDays=decimal(d.holdingDays);
        }else record.startDate=d.startDate??old?.startDate??'';
      }else if(group==='forex'){
        record.currency=d.currency;record.amount=record.foreignAmount*record.fxRate;
        if(record.foreignAmount!==old?.foreignAmount||record.fxRate!==old?.fxRate||record.currency!==old?.currency)delete record.fxValuationBasis;
      }else record.currency='CNY';
      if(group==='liquid'&&(!Number.isFinite(record.amount)||record.amount<0||!validYield(record.expectedAnnualRate)||record.expectedAnnualRate<0)){
        $('#family-form-error').textContent='请填写非负余额。年利率可留空，填写时应在 0 至 100 之间。';return;
      }
      if(!validFamilyAsset(record)||(record.depositType&&!['certificate','term'].includes(record.depositType))||(record.holdingPeriodMode==='days'&&!(record.holdingDays>0))){$('#family-form-error').textContent='请检查银行、金额、产品类型与持有时间；支持小数。';return;}
      const candidate=WB.state.familyAssets.filter(a=>a.id!==record.id);candidate.push(record);
      if(!validState({...WB.state,familyAssets:candidate})){$('#family-form-error').textContent='资产记录未通过核对，原记录保持不变。';return;}
      if(old&&old.group!==group){
        const key='family:'+record.id;
        delete projectionOverrides[key];
        if(WB.state.incomeScenario?.overrides)delete WB.state.incomeScenario.overrides[key];
      }
      if(!old&&d.flowCashId&&window.ProductFlows?.fundNew(flowCtx(),record,d))return;
      if(window.Flows&&old?.group==='liquid'&&group==='liquid'&&old.amount!==record.amount){
        try {flowCtx().commit(Flows.record(WB.state,{...WB.state,familyAssets:candidate},{type:'adjust',fromId:old.id,amount:record.amount,note:'手动更新流动资金余额'}),'余额已校准，差额单独记录。');}
        catch(e){$('#family-form-error').textContent=e.message;}
        return;
      }
      WB.state.familyAssets=candidate;save();closeModal();shell();toast(group==='liquid'?'流动资金余额与家庭汇总已更新。':'资产已保存，家庭汇总已更新。');
    }
    if(form.id==='holding-form') {
      const row=holdingCandidate(form,d);delete row.flowCashId;delete row.flowDate;
      const invalidFee=['feeRatePct','minCommission','extraFeeAmount','sellFeeRatePct','sellTaxRatePct','fees','dividend'].some(k=>row[k]!==undefined&&row[k]!==null&&(!Number.isFinite(row[k])||row[k]<0));
      if(invalidFee||!validHolding(row)||!validYield(row.expectedAnnualRate)){$('#form-error').textContent='请检查代码、名称、成本价、现价、数量与费用，可使用小数。';return;}
      const dup=WB.state.holdings.some(h=>h.id!==row.id&&E.importKey(h)===E.importKey(row));
      if(dup){$('#form-error').textContent='该所属人在此平台已存在同一产品，请编辑原记录。';return;}
      const entries=WB.state.holdings.filter(h=>h.id!==row.id);entries.push(row);
      if(!validState({...WB.state,holdings:entries})){$('#form-error').textContent='数据未通过核对，原持仓保持不变。';return;}
      if(!form.dataset.id&&d.flowCashId&&window.ProductFlows?.fundNew(flowCtx(),row,d,()=>{
        window.RecurringUI?.linkExactPlans();
        if(d.isRecurring==='on'&&!(window.RecurringUI?.associated(row)||[]).length)window.RecurringUI?.planForm(undefined,row.id);
      }))return;
      WB.state.holdings=entries;window.RecurringUI?.linkExactPlans();save();closeModal();shell();toast('持仓已保存，费用与收益已重算。');
      if(d.formVersion==='unified-v06'&&d.isRecurring==='on'&&!(window.RecurringUI?.associated(row)||[]).length)window.RecurringUI?.planForm(undefined,row.id);
    }
    if(form.id==='dividend-form'){
      const h=WB.state.holdings.find(x=>x.id===form.dataset.id);if(!h)return;
      const event={id:uid('dividend'),date:d.date,mode:d.mode,amount:decimal(d.amount),includedInCurrentQuantity:d.includedInCurrentQuantity==='on',includedInLegacyDividend:d.includedInLegacyDividend==='on'};
      if(d.sharesAdded?.trim())event.sharesAdded=decimal(d.sharesAdded);
      if(d.reinvestPrice?.trim())event.reinvestPrice=decimal(d.reinvestPrice);
      const error=$('#dividend-error');
      if(!E.validDistributionLedger([event])||!(event.amount>0)||event.date>todayLocal()||event.date>h.navDate){error.textContent='请输入有效的实收金额与已发生日期，日期不得晚于当前持仓估值日；必要时先更新现价与估值日期。';return;}
      if(event.mode==='reinvest'&&!event.includedInCurrentQuantity&&(h.valuationMode==='amount'||!(event.sharesAdded>0)&&!(event.reinvestPrice>0))){error.textContent='另计再投需份额方式和实际新增份额／确认净值；金额快照请先更新当前金额。';return;}
      if(event.mode==='reinvest'&&!event.includedInCurrentQuantity&&['stock','etf'].includes(h.category)&&!(event.sharesAdded>0)){error.textContent='股票／ETF再投请填写实际成交增加的份额，不按现金金额虚拟推算成交。';return;}
      if((h.distributions||[]).some(e=>e.date===event.date&&e.mode===event.mode&&e.amount===event.amount&&(e.sharesAdded||0)===(event.sharesAdded||0))){error.textContent='已有同日同金额的分红，请先核对现有记录，避免重复。';return;}
      event.lastAdjustedAt=new Date().toISOString();
      h.distributions=[...(h.distributions||[]),event];save();shell();dividendModal(h.id);toast('分红已保存，份额与收益已重算。');
    }
    if(form.id==='liability-form'){const value=Number(d.liabilities);if(!Number.isFinite(value)||value<0)return;WB.state.liabilities=value;save();closeModal();shell();toast('家庭负债已更新。');}
    if(form.id==='research-form'){if(!d.title.trim()||!d.body.trim())return;WB.state.researchNotes.unshift({id:`note-${Date.now()}`,title:d.title.trim(),body:d.body.trim(),status:'待核验',date:'本地记录'});save();closeModal();shell();toast('研究记录已保存。');}
    if(form.id==='goal-name-form'){if(!d.name.trim())return;const p=JSON.parse(d.params);WB.state.goals.push({id:`goal-${Date.now()}`,name:d.name.trim(),target:p.target,current:0,initial:p.initial,monthly:p.monthly,years:p.years,annualRate:p.annualRate});save();closeModal();shell();toast('目标已保存。');}
    if(form.id==='goal-edit-form'){
      const g=WB.state.goals.find(g=>g.id===form.dataset.id);if(!g)return;
      const values=Object.fromEntries(['target','current','monthly','years'].map(k=>[k,Number(d[k])]));
      const allocated=WB.state.goals.filter(x=>x.id!==g.id).reduce((s,x)=>s+Number(x.current||0),0)+values.current;
      if(!d.name.trim()||Object.values(values).some(v=>!Number.isFinite(v)||v<0)||values.target<=0||values.years<=0||values.years>100){$('#goal-edit-error').textContent='请检查目标金额、资金与期限。';return;}
      if(allocated>E.familySummary(WB.state).assets){$('#goal-edit-error').textContent='各目标已指定资金合计超过家庭总资产，请调整。';return;}
      Object.assign(g,values,{name:d.name.trim()});save();closeModal();shell();toast('目标与资金分配已更新。');
    }
  });
  document.addEventListener('keydown',event=>{
    const dialog=$('.modal');
    if(event.key==='Escape'){if(dialog)closeModal();else action('close-menu');}
    if(dialog&&event.key==='Tab'){
      const list=$$('button:not([disabled]),input:not([type=hidden]),select,textarea,a[href],[tabindex="0"]',dialog).filter(el=>el.offsetParent!==null);
      const first=list[0],last=list[list.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
    }
  });
  if(typeof window.addEventListener==='function')window.addEventListener('storage',event=>{if(event.key===STORAGE&&event.newValue!==lastStoredDraft){externalDraftChanged=true;toast('账本已在另一页面更新。请刷新本页，避免用旧内容覆盖。');}});
  function syncAuto(render=false,complete=false) {
    if(!window.AutoDebit||draftRecoveryRequired||externalDraftChanged||$('#modal-root')?.children.length)return false;
    const prior=WB.state;
    let persisted=false;
    try {
      const asOf=new Date().toISOString(),result=window.AutoDebit.run(prior,asOf);
      while(complete&&result.remaining){
        const more=window.AutoDebit.run(result.state,asOf);
        result.state=more.state;result.remaining=more.remaining;
        result.count+=more.count;result.issues+=more.issues;
      }
      WB.state={...result.state,recurringEntries:[...(result.state.recurringEntries||[])]};
      const generated=window.RecurringUI?.generateDue();
      if(!result.changed&&!generated){WB.state=prior;return false;}
      if(!validState(WB.state)||!save('auto')){
        WB.state=prior;toast('定投自动记账未保存，原余额已保留。请核对本机存储与账本。');return null;
      }
      persisted=true;
      if(result.remaining&&typeof window.setTimeout==='function')window.setTimeout(()=>{
        if(!document.hidden&&!document.activeElement?.matches?.('input,select,textarea'))syncAuto(true);
      },250);
      if(render)shell();
      if(result.count||result.issues)toast('定投已预记 '+result.count+' 笔'+(result.issues?'，另有 '+result.issues+' 笔待核对':'')+'。请在定投页核实。');
      return true;
    }catch(err){
      if(!persisted)WB.state=prior;
      toast('定投同步暂未完成，请在定投页核对。');return null;
    }
  }
  window.RecurringUI?.init({WB,modal,closeModal,shell,save,toast,download,holdingForm,syncAuto});
  window.GoldUI?.init({WB,modal,closeModal,shell,save,toast,holdingForm});
  if(!draftRecoveryRequired&&window.Flows&&!WB.state.flowBaseline){
    WB.state.flowBaseline=Flows.baseline(WB.state);
  }
  editTracker.remember(WB.state);
  trackingEdits=true;
  syncAuto();
  shell();
  if(window.AutoDebit&&typeof window.setInterval==='function'){
    const checkDue=()=>{
      if(document.hidden||document.activeElement?.matches?.('input, select, textarea, [contenteditable="true"]'))return;
      syncAuto(true);
    };
    window.setInterval(checkDue,60000);
    window.addEventListener('focus',checkDue);
    window.addEventListener('pageshow',checkDue);
    document.addEventListener('visibilitychange',checkDue);
  }
})();
