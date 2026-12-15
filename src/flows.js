/* Offline RMB ledger. Money entered as yuan is checked and moved in whole fen.
 * The journal is append-only, except for the link to an undo entry. We keep
 * only affected rows, never a copy of the entire workbook or a running profit. */
(function(root, factory) {
  'use strict';
  const common = typeof module === 'object' && module.exports;
  const api = factory(common ? require('./engine.js') : root.Engine);
  if (common) module.exports = api;
  if (root) root.Flows = api;
})(typeof window !== 'undefined' ? window : globalThis, function(E) {
  'use strict';
  const names = {
    transfer:'内部转账', income:'新资金转入', expense:'支出取用', interest:'利息及其他收益',
    adjust:'余额校准', purpose:'账户用途与统计范围', transit:'转入待到账', settle:'确认到账',
    buy:'购买产品', sell:'卖出产品', redeem:'产品赎回', mature:'存款支取',
    premium:'缴纳保费', surrender:'退保', recurring:'定投确认', undo:'撤销'
  };
  const tables = ['familyAssets','holdings','recurringPlans','recurringEntries'];
  const columns = ['income','expense','earnings','adjustment','scope','delta'];
  const has = (obj,k) => Object.prototype.hasOwnProperty.call(obj,k);
  const label = type => has(names,type) ? names[type] : '其他变动';
  const text = x => typeof x === 'string' ? x.trim() : '';
  const clone = x => JSON.parse(JSON.stringify(x));
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  function atTime(iso) {
    if (iso === undefined) return new Date().toISOString();
    check(typeof iso === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(iso)
      && Number.isFinite(Date.parse(iso)) && validDay(iso.slice(0,10)), '请检查记账时间。');
    return new Date(iso).toISOString();
  }
  const day = iso => new Date(Date.parse(atTime(iso)) + 8*3600000).toISOString().slice(0,10);
  const validDay = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d;
  function dateOf(date,iso) {
    const current = day(iso);
    if (date === undefined || date === '') return current;
    check(validDay(date) && date <= current, '请选择有效的实际发生日期，不能晚于今天。');
    return date;
  }
  function rounded(n) {
    const r = Math.round(n*100);
    check(Number.isFinite(n) && Number.isSafeInteger(r), '金额超出可计算范围。');
    return r;
  }
  function signed(n) {
    const r = rounded(n);
    check((n===0 || r!==0) && Math.abs(n - r/100) <= Math.min(1e-7,Number.EPSILON * Math.max(1,Math.abs(n))), '金额最多填写两位小数。');
    return r;
  }
  function cents(value,allowZero=false) {
    if (typeof value === 'string') {
      check(/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(value.trim()), '请填写有效金额，最多两位小数。');
      value = Number(value);
    }
    const n = signed(value);
    check(n > 0 || (allowZero && n === 0), allowZero ? '金额不能小于零。' : '金额必须大于零。');
    return n;
  }
  function yuan(n) {
    check(Number.isSafeInteger(n) && Math.round(n/100*100) === n, '金额超出可计算范围。');
    return n/100 || 0;
  }
  function totals(state) {
    const s = E.familySummary(state);
    return {assets:yuan(rounded(s.assets)),liabilities:yuan(rounded(s.liabilities)),netAssets:yuan(rounded(s.netAssets))};
  }
  function baseline(state,iso) {
    const at = atTime(iso);
    return {at,date:day(at),...totals(state)};
  }
  function unique(rows,prefix,at) {
    const ids = new Set(rows.map(r=>r.id));
    const key = prefix+'-'+Date.parse(at).toString(36);
    let id = key, i = rows.length;
    while (ids.has(id)) id = key+'-'+(++i);
    return id;
  }
  const isCash = row => !!row && (row.group==='liquid' || row.category==='cash') &&
    !row.inTransit && (!row.currency || row.currency==='CNY');
  const balance = row => row.category==='cash' ? E.marketValue(row) : row.amount;
  function account(state,id,pending) {
    const rows = state.familyAssets.concat(state.holdings || []).filter(r=>r.id === id);
    const r = rows[0];
    check(text(id) && rows.length === 1 && (pending ? r.group==='liquid' && r.inTransit===true && (!r.currency || r.currency==='CNY') : isCash(r)), pending ? '待到账记录不存在或已到账。' : '请选择有效的人民币流动资金账户。');
    cents(balance(r),true);
    return r;
  }
  const cash = (state,id) => account(state,id,false);
  function updateCash(state,id,deltaYuan,iso,date) {
    const row = cash(state,id), at = atTime(iso);
    const change = signed(deltaYuan), value = cents(balance(row),true) + change;
    check(value >= 0, '账户可用余额不足，未记账。');
    const effective = dateOf(date,at);
    if (row.category==='cash') {
      // A cash movement changes its cost by the same amount. Do not turn a
      // redemption into a stock trade or create synthetic profit on transfer.
      const updated = {...row,navDate:effective,lastAdjustedAt:at};
      const cost = row.costPending ? null : Math.max(0,cents(E.costValue(row),true)+change);
      if (row.valuationMode==='amount') {
        updated.amount = yuan(value);
        if (cost!==null) updated.totalCost = yuan(cost);
      } else {
        check(row.price===1 && !E.distributionSummary(row).extraShares,
          '该持仓不是按面值记录的现金账户，请先核对计价方式。');
        updated.quantity = yuan(value);
        updated.unitCost = value ? cost/value : 1;
      }
      if (row.investedCost!=null && cost!==null) updated.investedCost = yuan(cost);
      return {...state,holdings:state.holdings.map(r=>r===row ? updated : r)};
    }
    const updated = {...row,amount:yuan(value),valuationDate:effective,lastAdjustedAt:at};
    return {...state,familyAssets:state.familyAssets.map(r=>r===row ? updated : r)};
  }
  function transitAsset(state,source,amount,toId,iso,note,date) {
    const at = atTime(iso);
    if (toId) cash(state,toId);
    check(source && text(source.id), '请指定待到账资金的来源。');
    const institution = source.platform || source.institution || '在途资金';
    const name = (source.name || source.accountName || institution)+' · 待到账';
    return {id:unique(state.familyAssets.concat(state.holdings || []),'transit-'+(state.flows?.length || 0),at),group:'liquid',name,accountName:name,
      owner:source.owner || '',institution,currency:'CNY',amount:yuan(cents(amount)),inTransit:true,
      fromId:source.id,toId:toId || '',excluded:source.excluded === true,valuationDate:dateOf(date,at),
      note:text(note),lastAdjustedAt:at};
  }

  // Compare JSON values without sorting and serializing a growing transaction
  // history twice. Shallow copies share most nested values. Undefined object
  // fields disappear on save; host edit timestamps are not business changes.
  const object = v => v!==null && typeof v==='object' && !Array.isArray(v);
  function same(a,b) {
    if (a===b) return true;
    if (Array.isArray(a)) return Array.isArray(b) && a.length===b.length && a.every((v,i)=>same(v,b[i]));
    if (!object(a) || !object(b)) return false;
    for (const key of Object.keys(a)) if (key!=='lastAdjustedAt' && !same(a[key],b[key])) return false;
    return Object.keys(b).every(k=>k==='lastAdjustedAt' || b[k]===undefined || has(a,k));
  }

  // A compact change keeps the values shown in the journal, a reverse patch,
  // and fingerprints of the complete affected row. Recompute from live data
  // on undo, including any older investment events or untouched policy terms.
  // These are change detectors, not credentials or authentication codes.
  const historyCache=new WeakMap();
  function fingerprint(value,prior) {
    let a=2166136261,b=5381;
    function mix(s) {
      for (let i=0;i<s.length;i++) {
        const c=s.charCodeAt(i);
        a=Math.imul(a^c,16777619);
        b=Math.imul(b,33)^c;
      }
    }
    function visit(v,previous) {
      if (Array.isArray(v)) {
        // For appended histories reuse the processed prefix only after a byte
        // comparison. Object identity alone would miss in-place corrections.
        // The weak cache never enters the saved ledger. A reload recomputes it.
        const raw=JSON.stringify(v),old=historyCache.get(v) || historyCache.get(previous);
        const reuse=old && (old.raw===raw || old.size>0 && old.size<v.length &&
          raw.startsWith(old.raw.slice(0,-1)+','));
        const outerA=a,outerB=b;
        a=reuse ? old.a : 2166136261;
        b=reuse ? old.b : 5381;
        for (let i=reuse ? old.size : 0;i<v.length;i++) {visit(v[i] ?? null);mix(',');}
        historyCache.set(v,{raw,size:v.length,a,b});
        const token='['+a+','+b+']';
        a=outerA;b=outerB;mix(token);
      } else if (object(v)) {
        mix('{');
        for (const k of Object.keys(v).sort()) if (k!=='lastAdjustedAt' && v[k]!==undefined) {
          mix(JSON.stringify(k));mix(':');visit(v[k],previous?.[k]);mix(',');
        }
        mix('}');
      } else mix(JSON.stringify(v));
    }
    visit(value,prior);
    return (a>>>0).toString(36)+'.'+(b>>>0).toString(36);
  }
  const fields=['id','name','owner','accountName','institution','platform','group','category','code',
    'amount','price','quantity','valuationMode','foreignAmount','fxRate','inTransit','excluded','purpose','status'];
  function display(row) {
    if (!row) return null;
    const view={};
    for (const k of fields) if (row[k]!==undefined) view[k]=row[k];
    // FlowUI calls Engine.marketValue. Preserve the historical market value
    // without repeating the dividend ledger used to derive effective shares.
    if (row.category && row.valuationMode!=='amount' && row.distributions?.length) {
      view.valuationMode='amount';
      view.amount=E.marketValue(row);
    }
    if (view.valuationMode==='amount') {delete view.quantity;delete view.price;}
    return view;
  }
  // Patch tuples are [field] to remove, [field,oldValue] to restore,
  // [field,oldLength,'trim'] to drop an appended suffix or
  // [field,subpatch,'fields'] to restore only changed nested properties.
  function patch(from,to) {
    const result=[];
    for (const k of new Set([...Object.keys(from),...Object.keys(to)])) {
      const old=from[k],now=to[k];
      if (old===now) continue;
      if (old===undefined) result.push([k]);
      else if (Array.isArray(old) && Array.isArray(now) && old.length<=now.length &&
          old.every((item,i)=>same(item,now[i]))) {
        if (old.length!==now.length) result.push([k,old.length,'trim']);
      } else if (object(old) && object(now)) {
        const sub=patch(old,now);
        if (sub.length) result.push([k,sub,'fields']);
      } else result.push([k,clone(old)]);
    }
    return result;
  }
  function restore(current,patches) {
    const row={...current};
    for (const [k,value,mode] of patches) {
      if (mode==='trim') {
        check(Array.isArray(row[k]) && row[k].length>=value,'关联交易明细不完整，无法撤销。');
        row[k]=row[k].slice(0,value);
      } else if (mode==='fields') row[k]=restore(row[k],value);
      else if (value===undefined) delete row[k];
      else row[k]=clone(value);
    }
    return row;
  }
  function changeFor(table,id,index,from,to) {
    // A deleted row must be retained once because no live copy remains.
    if (!to) return {table,id,index,before:clone(from),after:null};
    return {table,id,index,before:display(from),after:display(to),
      reverse:from ? patch(from,to) : [],original:from ? fingerprint(from) : '',guard:fingerprint(to,from)};
  }
  function index(rows) {
    const result = new Map();
    for (const [i,r] of rows.entries()) {
      check(text(r?.id) && !result.has(r.id), '关联记录编号缺失或重复，请先核对账本。');
      result.set(r.id,{row:r,index:i});
    }
    return result;
  }
  function diff(before,after) {
    const changes = [];
    for (const table of tables) {
      if (before[table] === after[table]) continue;
      const old = index(before[table] || []), now = index(after[table] || []);
      for (const id of new Set([...old.keys(),...now.keys()])) {
        const a = old.get(id), b = now.get(id);
        const from = a?.row || null, to = b?.row || null;
        if (same(from,to)) continue;
        changes.push(changeFor(table,id,a?.index ?? b.index,from,to));
      }
    }
    check(changes.length, '与当前记录一致，没有需要保存的变动。');
    return changes;
  }
  // A bank-wide valuation gap stops being current on a product change. Keep the
  // original statement for reversal and account for its expiry as reconciliation.
  function retireStatements(before,after) {
    const previous = E.wealthValuations(before).filter(v=>v.current);
    const current = E.wealthValuations(after);
    const retired = [];
    let adjustment = 0;
    const latest = after.balanceReviews?.at(-1);
    if (!previous.length || !latest) return {after,retired,adjustment};
    const accounts = latest.accounts.map(a=>{
      const same = v=>v.owner===a.owner && v.institution===a.institution;
      const old = previous.find(same);
      if (!a.statement || !old || current.some(v=>same(v) && v.current)) return a;
      retired.push({reviewId:latest.id,owner:a.owner,institution:a.institution,statement:clone(a.statement)});
      adjustment -= rounded(old.amount);
      return {...a,statement:{...a.statement,retired:true}};
    });
    if (retired.length) after = {...after,balanceReviews:[...after.balanceReviews.slice(0,-1),{...latest,accounts}]};
    return {after,retired,adjustment};
  }
  function excluded(row) {
    return row?.group==='liquid' && row.excluded===true ? cents(row.amount,true) : 0;
  }
  function attribution(op,changes,delta,reconciliation) {
    let income = 0, expense = 0, earnings = 0, adjustment = reconciliation, scope = 0;
    switch (op.type) {
      case 'income': income = delta; break;
      case 'expense': expense = -delta; break;
      case 'interest': earnings = delta; break;
      case 'adjust': adjustment = delta; break;
      case 'purpose': scope = delta; break;
      case 'transit': case 'transfer': case 'settle':
        // A change of purpose is a scope adjustment. Actual transfers through
        // the savings boundary are contributions and withdrawals respectively.
        income = Math.max(0,delta);expense = Math.max(0,-delta);break;
      default:
        income = cents(op.income ?? 0,true);
        expense = cents(op.expense ?? 0,true);
        adjustment += signed(op.adjustment ?? 0);
        if (op.scope==null) {
          const crossing=changes.reduce((total,c)=>total+excluded(c.before)-excluded(c.after),0);
          income+=Math.max(0,crossing);expense+=Math.max(0,-crossing);
        } else scope=signed(op.scope);
        earnings = op.earnings == null ? delta-income+expense-adjustment-scope : signed(op.earnings);
    }
    check(delta===income-expense+earnings+adjustment+scope,'本笔资金归因与家庭资产变化不一致，请核对金额。');
    return {income:yuan(income),expense:yuan(expense),earnings:yuan(earnings),adjustment:yuan(adjustment),scope:yuan(scope),delta:yuan(delta)};
  }
  function displayName(state,id) {
    if (!id) return '';
    const r = state.familyAssets.find(x=>x.id===id) || state.holdings?.find(x=>x.id===id);
    return r ? [...new Set([r.owner,r.institution || r.platform,r.accountName,r.name].filter(Boolean))].join(' · ') : '';
  }
  function record(before,next,op,iso) {
    const at = atTime(iso), date = dateOf(op.date,at);
    check(has(names,op.type) && op.type !== 'undo', '不支持该笔资金变动。');
    const flows = before.flows || [], changes = diff(before,next);
    const {after,retired,adjustment} = retireStatements(before,next);
    const opening = E.familySummary(before).assets, closing = E.familySummary(after).assets;
    const assetsBefore = yuan(rounded(opening)), assetsAfter = yuan(rounded(closing));
    // Round the movement once. An unrelated holding worth half a fen must not
    // turn a balanced transfer into a one-fen change in the reporting scope.
    const allocation = attribution(op,changes,rounded(closing-opening),adjustment);
    const fromId = op.fromId || '', toId = op.toId || '';
    const transitId = changes.find(c=>!c.before && c.after?.inTransit)?.id || '';
    const row = {id:unique(flows,'flow',at),type:op.type,date,at,fromId,toId,transitId,
      fromName:op.fromName || displayName(before,fromId),toName:op.toName || displayName(after,toId || transitId),
      amount:yuan(cents(op.amount,op.type==='adjust' || op.type==='purpose')),note:text(op.note),
      purpose:text(op.purpose),excluded:op.excluded===true,meta:clone(op.meta || {}),duplicateKey:text(op.duplicateKey),
      assetsBefore,assetsAfter,...allocation,changes,retired,undoneAt:'',undoOf:''};
    return {...after,flowBaseline:before.flowBaseline || baseline(before,at),flows:flows.concat(row)};
  }
  function duplicate(state,op,iso) {
    const date = dateOf(op.date,iso), amount = Number(op.amount), key = text(op.duplicateKey);
    return (state.flows || []).slice().reverse().find(r=>
      r.type===op.type && !r.undoneAt && !r.undoOf && r.date===date &&
      (key ? r.duplicateKey===key : r.fromId===(op.fromId || '') && r.toId===(op.toId || '')) &&
      (op.type==='purpose' ? r.purpose===text(op.purpose) && r.excluded===(op.excluded===true) :
        op.type==='settle' || r.amount===amount)) || null;
  }
  function apply(state,input,iso) {
    const at = atTime(iso), op = {...input}, date = dateOf(op.date,at);
    let next = state;
    const debit = () => { next = updateCash(next,op.fromId,-op.amount,at,date); };
    const credit = () => { next = updateCash(next,op.toId,op.amount,at,date); };
    if (op.type !== 'purpose' && op.type !== 'settle') op.amount = yuan(cents(op.amount,op.type==='adjust'));
    switch (op.type) {
      case 'transfer':
        check(op.fromId !== op.toId,'转入和转出账户不能相同。');
        debit(); credit(); break;
      case 'income': case 'interest': credit(); break;
      case 'expense': debit(); break;
      case 'adjust': {
        const old = cash(state,op.fromId);
        const change = cents(op.amount,true)-cents(balance(old),true);
        check(change, '校准金额与当前余额相同。');
        next = updateCash(state,old.id,yuan(change),at,date);
        break;
      }
      case 'purpose': {
        const old = cash(state,op.fromId);
        check(old.group==='liquid','证券现金账户不支持调整用途及统计范围。');
        check((op.excluded===undefined || typeof op.excluded==='boolean') &&
          (op.purpose===undefined || typeof op.purpose==='string'), '请核对用途和统计范围。');
        op.amount = old.amount;
        op.purpose = text(op.purpose ?? old.purpose);
        op.excluded = op.excluded ?? (old.excluded===true);
        check(op.purpose!==text(old.purpose) || op.excluded!==(old.excluded===true),'用途和统计范围未变化。');
        const row = {...old,purpose:op.purpose,excluded:op.excluded,lastAdjustedAt:at};
        next = {...state,familyAssets:state.familyAssets.map(r=>r===old ? row : r)};
        break;
      }
      case 'transit': {
        check(op.fromId !== op.toId,'转入和转出账户不能相同。');
        const row = transitAsset(state,cash(state,op.fromId),op.amount,op.toId,at,op.note,date);
        debit();
        next = {...next,familyAssets:next.familyAssets.concat(row)};
        break;
      }
      case 'settle': {
        const pending = account(state,op.fromId,true);
        check(!pending.valuationDate || date>=pending.valuationDate,'到账日期不能早于转出日期。');
        if (op.amount!=null && op.amount!=='') check(cents(op.amount)===cents(pending.amount),'到账金额应与该笔在途金额一致。');
        op.amount = pending.amount;
        op.toId = op.toId || pending.toId;
        credit();
        next.familyAssets = next.familyAssets.filter(r=>r.id!==pending.id);
        break;
      }
      default: throw new Error('请选择有效的资金操作。');
    }
    return record(state,next,op,at);
  }
  function validatePatch(rows,depth=0) {
    check(depth<100 && Array.isArray(rows),'撤销明细格式异常。');
    for (const p of rows) {
      check(Array.isArray(p) && typeof p[0]==='string' && !['__proto__','prototype','constructor'].includes(p[0]) &&
        (p.length===1 || p.length===2 || (p.length===3 && (p[2]==='fields' ||
          (p[2]==='trim' && Number.isSafeInteger(p[1]) && p[1]>=0)))), '撤销明细格式异常。');
      if (p[2]==='fields') validatePatch(p[1],depth+1);
    }
  }
  function validateChange(change) {
    const {table,id,before,after} = change;
    check(tables.includes(table) && text(id) && (before || after) &&
      [before,after].every(x=>x===null || x?.id === id), '关联记录格式异常，无法安全撤销。');
    if (has(change,'guard') || has(change,'reverse') || has(change,'original')) {
      const code=/^[a-z0-9]{1,7}\.[a-z0-9]{1,7}$/;
      check(after && code.test(change.guard) && (before ? code.test(change.original) : change.original===''),
        '关联记录校验信息异常。');
      validatePatch(change.reverse);
    }
  }
  function reversible(state,id) {
    const entries = state.flows || [];
    const pos = entries.findIndex(r=>r.id===id), row = entries[pos];
    check(row && !row.undoneAt && !row.undoOf && row.type!=='undo' && row.changes.length,'流水不存在或已撤销。');
    const later = entries.slice(pos+1).filter(r=>!r.undoneAt && !r.undoOf);
    for (const change of row.changes) {
      validateChange(change);
      const {table,id,after} = change;
      const found = (state[table] || []).filter(r=>r.id===id);
      check(!later.some(r=>r.changes.some(c=>c.table===table && c.id===id)) &&
        found.length<=1 && (change.guard ? !!found[0] && fingerprint(found[0])===change.guard :
          same(found[0] || null,after)),
        '关联账户或产品已有后续变动，无法直接撤销。请先核对后续流水。');
    }
    for (const old of row.retired || []) {
      const review = state.balanceReviews?.at(-1);
      const account = review?.accounts.find(a=>a.owner===old.owner && a.institution===old.institution);
      check(review?.id===old.reviewId && same(account?.statement,{...old.statement,retired:true}),
        '银行对账记录已有更新，无法安全撤销。');
    }
    return row;
  }
  function canUndo(state,id) {
    try { reversible(state,id); return true; } catch (_) { return false; }
  }
  function undo(state,id,iso) {
    const at = atTime(iso), row = reversible(state,id), next = {...state};
    // Put removed records back at their original positions. Keep unrelated edits.
    for (const table of tables) {
      const changes = row.changes.filter(c=>c.table===table);
      if (!changes.length) continue;
      const items = (state[table] || []).slice();
      for (const c of changes.filter(c=>c.after)) {
        const pos = items.findIndex(r=>r.id===c.id);
        if (!c.before) items.splice(pos,1);
        else if (c.guard) {
          const prior=restore(items[pos],c.reverse);
          check(fingerprint(prior)===c.original,'无法完整恢复关联记录，未撤销。');
          items[pos]=prior;
        } else items[pos] = clone(c.before);
      }
      for (const c of changes.filter(c=>!c.after).sort((a,b)=>a.index-b.index)) items.splice(c.index,0,clone(c.before));
      next[table] = items;
    }
    if (row.retired?.length) {
      const latest = state.balanceReviews.at(-1);
      const accounts = latest.accounts.map(a=>{
        const old = row.retired.find(s=>s.owner===a.owner && s.institution===a.institution);
        return old ? {...a,statement:clone(old.statement)} : a;
      });
      next.balanceReviews = [...state.balanceReviews.slice(0,-1),{...latest,accounts}];
    }
    const assetsBefore = totals(state).assets, assetsAfter = totals(next).assets;
    // A holding may have fractions of a fen. The opposite rounded total can
    // differ by a fen after price changes on otherwise unrelated holdings.
    check(Math.abs(rounded(assetsAfter)-rounded(assetsBefore)+rounded(row.delta))<=1,
      '撤销后的家庭资产变化与原流水不符，请核对关联资产及银行对账。');
    const reverse = {id:unique(state.flows,'flow',at),type:'undo',undoOf:id,undoneAt:'',date:day(at),at,
      fromId:row.toId,toId:row.fromId,fromName:row.toName,toName:row.fromName,amount:row.amount,
      note:'撤销'+label(row.type),meta:{type:row.type},assetsBefore,assetsAfter,
      changes:row.changes.map(c=>({table:c.table,id:c.id,index:c.index,before:c.after,after:c.before}))};
    for (const key of columns) reverse[key] = -row[key] || 0;
    next.flows = state.flows.map(r=>r===row ? {...r,undoneAt:at,undoneBy:reverse.id} : r).concat(reverse);
    return next;
  }
  function valid(state) {
    try {
      const rows = state.flows ?? [], base = state.flowBaseline;
      if (!Array.isArray(rows) || (rows.length && !base)) return false;
      if (base && (!base.at || !atTime(base.at) || !validDay(base.date) ||
          ![base.assets,base.liabilities,base.netAssets].every(Number.isFinite))) return false;
      const ids = new Map();
      for (const row of rows) {
        if (!text(row?.id) || ids.has(row.id)) return false;
        ids.set(row.id,row);
      }
      for (const row of rows) {
        if (!has(names,row.type) || !validDay(row.date) || !row.at || !atTime(row.at) ||
          !Array.isArray(row.changes) || !row.changes.length || !Number.isFinite(row.amount) || row.amount<0 ||
          ![row.assetsBefore,row.assetsAfter,...columns.map(key=>row[key])].every(Number.isFinite)) return false;
        row.changes.forEach(validateChange);
        if (signed(row.delta)!==signed(row.income)-signed(row.expense)+signed(row.earnings)+signed(row.adjustment)+signed(row.scope)) return false;
        if (row.type==='undo' && ids.get(row.undoOf)?.undoneBy!==row.id) return false;
        if (row.undoneAt && ids.get(row.undoneBy)?.undoOf!==row.id) return false;
      }
      return true;
    } catch (_) { return false; }
  }
  return {apply,record,undo,canUndo,duplicate,valid,baseline,day,label,cents,cash,isCash,balance,updateCash,transitAsset,
    changeFor,fingerprint,restore};
});
