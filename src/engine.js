(function (root, factory) {
  'use strict';
  var engine = factory();
  if (typeof module === 'object' && module.exports) module.exports = engine;
  if (root) root.Engine = engine;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var categories = [
    { id: 'stock', label: 'A股', color: '#ffbd35' },
    { id: 'etf', label: 'ETF', color: '#d16b47' },
    { id: 'qdii', label: 'QDII基金', color: '#9081ba' },
    { id: 'bond', label: '债券基金', color: '#ec9854' },
    { id: 'mutual', label: '其他公募基金', color: '#77a4d4' },
    { id: 'cash', label: '现金', color: '#cbb495' }
  ];
  var householdGroups = [
    { id: 'deposit', label: '大额定期存款', color: '#ffc53d' },
    { id: 'wealth', label: '银行理财', color: '#ff945b' },
    { id: 'risk', label: '风险性收益', color: '#de736b' },
    { id: 'forex', label: '外汇', color: '#8b88cf' },
    { id: 'insurance', label: '保险', color: '#71a5d2' },
    { id: 'liquid', label: '流动资金', color: '#bd9360' }
  ];

  var banks = ['中国银行','中国农业银行','中国工商银行','中国建设银行','交通银行','汇丰银行'];
  var platformGroups = [
    ['交易与基金平台', ['同花顺','基金平台']],
    ['证券公司', ['东方财富证券','广发证券','国泰海通证券','华泰证券','招商证券','中国银河证券','中信建投证券','中信证券']],
    ['银行', banks],
    ['通用账户', ['证券账户','银行账户']]
  ];
  var platforms = platformGroups.flatMap(([group,names],i)=>names.map(id=>({
    id, label:id, group, short:id.replace(/^中国(?=.{4,})/,'').slice(0,2),
    color:['#936720','#636da1','#875589','#476d84'][i]
  })));
  // Labels and option values are from the fixed list above. Saved values are compared only.
  function platformOptions(value,placeholder='请选择持有平台'){
    return '<option value="">'+placeholder+'</option>'+platformGroups.map(([group,names])=>
      '<optgroup label="'+group+'">'+names.map(id=>'<option value="'+id+'"'+(id===value?' selected':'')+'>'+id+'</option>').join('')+'</optgroup>').join('');
  }
  var owners = [
    { id: '成员甲', label: '成员甲' },
    { id: '成员乙', label: '成员乙' }
  ];
  var depositTypes = [{ id: 'certificate', label: '大额存单' }, { id: 'term', label: '定期存款' }];

  function initialState() {
    return {
      version: 1, familySchemaVersion: 2, baseCurrency: 'CNY',
      liabilities: 0, familyAssets: [], holdings: [], goals: [],
      notifications: [], completedTasks: [], researchNotes: [],
      recurringPlans: [], recurringEntries: [], flows: [],
      wealthHistory: [], bankChecks: [], savingsGoals: {}
    };
  }

  function today() {
    return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  }

  function number(value, fallback) {
    var n = Number(value);
    return Number.isFinite(n) ? n : (fallback === undefined ? 0 : fallback);
  }
  function optionalNumber(value) {
    if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
    var n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function distributionSummary(h) {
    h = h || {};
    var ledger = Array.isArray(h.distributions) ? h.distributions : [];
    var legacy = h.distributionsReplaceLegacy === true ? 0 : Math.max(0, number(h.dividend));
    var result = {cashReceived: legacy, legacyCashReceived: legacy, ledgerCashReceived: 0,
      reinvestedAmount: 0, sharesAdded: 0, recordedCount: 0, pendingCount: 0, extraShares: 0, notes: []};
    var seen = new Set();
    ledger.forEach(function (event) {
      if (!event || typeof event !== 'object') { result.pendingCount++; return; }
      if (event.id !== undefined && event.id !== null && event.id !== '') {
        var key = String(event.id);
        if (seen.has(key)) { result.notes.push('重复分红记录已按记录编号跳过。'); return; }
        seen.add(key);
      }
      var amount = optionalNumber(event.amount), fee = event.fee === undefined || event.fee === null || event.fee === '' ? 0 : optionalNumber(event.fee);
      var mode = event.mode || event.dividendMode || h.dividendMode || 'cash';
      if (!validDate(event.date || '') || amount === null || amount < 0 || fee === null || fee < 0 || fee > amount || (mode !== 'cash' && mode !== 'reinvest')) {
        result.pendingCount++; result.notes.push('部分分红日期、金额或费用待核对，尚未计入收益。'); return;
      }
      if (validDate(h.navDate || '') && event.date > h.navDate) {
        result.pendingCount++; result.notes.push('分红发生在当前持仓估值日期之后，待更新估值日期后计入。'); return;
      }
      result.recordedCount++;
      var net = amount - fee;
      if (mode === 'cash') {
        if (event.includedInLegacyDividend !== true) {
          result.cashReceived += net; result.ledgerCashReceived += net;
        }
        return;
      }
      result.reinvestedAmount += net;
      var shares = optionalNumber(event.sharesAdded), reinvestPrice = optionalNumber(event.reinvestPrice);
      if (!(shares > 0) && reinvestPrice > 0 && net > 0) shares = net / reinvestPrice;
      if (shares > 0 && Number.isFinite(shares)) result.sharesAdded += shares;
      var alreadyIncluded = event.includedInCurrentQuantity !== false;
      if (alreadyIncluded) return;
      if (h.valuationMode === 'amount') {
        result.pendingCount++; result.notes.push('金额快照需先将再投资结果计入当前金额，未另加资产。'); return;
      }
      if (!(shares > 0) || !Number.isFinite(shares) || !(net > 0)) {
        result.pendingCount++; result.notes.push('再投份额或再投价格待补充，未自动增加持仓。'); return;
      }
      result.extraShares += shares;
    });
    return result;
  }
  function effectiveQuantity(h) {
    return h && h.valuationMode === 'amount' ? null : number(h && h.quantity) + distributionSummary(h).extraShares;
  }
  function marketValue(h) { return h.valuationMode === 'amount' ? number(h.amount) : effectiveQuantity(h) * number(h.price); }
  function costValue(h) {
    var invested = optionalNumber(h.investedCost);
    if (invested !== null && invested >= 0) return invested;
    return h.valuationMode === 'amount' ? number(h.totalCost) : number(h.quantity) * number(h.unitCost);
  }

  function holdingFees(h) {
    h = h || {};
    var mode = ['included', 'estimate', 'actual'].indexOf(h.feeMode) >= 0 ? h.feeMode : 'legacy';
    var rate = Math.max(0, number(h.feeRatePct)) / 100;
    var sellRate = h.sellFeeRatePct === undefined || h.sellFeeRatePct === null || h.sellFeeRatePct === '' ? rate : Math.max(0, number(h.sellFeeRatePct)) / 100;
    var minimum = Math.max(0, number(h.minCommission));
    var basis = Math.max(0, costValue(h)), value = Math.max(0, marketValue(h));
    var buyFee = mode === 'included' ? 0 : mode === 'estimate'
      ? (basis > 0 ? Math.max(basis * rate, minimum) : 0) + Math.max(0, number(h.extraFeeAmount))
      : Math.max(0, number(h.fees));
    var sellFee = (value > 0 ? Math.max(value * sellRate, minimum) : 0) + value * Math.max(0, number(h.sellTaxRatePct)) / 100;
    var labels = {included: '成本已含费用，不重复扣减', estimate: '按录入费率估算买入费用', actual: '按已录入实际费用', legacy: '沿用既有费用记录'};
    return {mode: mode, buyFee: buyFee, sellFee: sellFee, appliedFee: buyFee, roundTripFee: buyFee + sellFee, label: labels[mode]};
  }
  function validBrokerSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return false;
    var signed = ['reportedProfit', 'calculatedProfit', 'adjustment'];
    var nonnegative = ['quantity', 'price', 'marketValue', 'costValue', 'unitCost', 'investedCost', 'appliedFee', 'fees', 'cashReceived'];
    if (signed.concat(nonnegative).some(function (key) {
      if (snapshot[key] === undefined) return false;
      return !Number.isFinite(snapshot[key]) || (nonnegative.indexOf(key) >= 0 && snapshot[key] < 0);
    })) return false;
    if (['date', 'navDate'].some(function (key) { return snapshot[key] !== undefined && snapshot[key] !== '' && !validDate(snapshot[key]); })) return false;
    return true;
  }
  function brokerComparison(h) {
    h = h || {};
    var value = marketValue(h), cost = costValue(h), fees = holdingFees(h).appliedFee, cash = distributionSummary(h).cashReceived;
    var calculated = value - cost + cash - fees;
    var supplied = h.brokerPnlAdjustment !== undefined && h.brokerPnlAdjustment !== null && h.brokerPnlAdjustment !== '';
    var valid = !supplied || (typeof h.brokerPnlAdjustment === 'number' && Number.isFinite(h.brokerPnlAdjustment) && Number.isFinite(calculated + h.brokerPnlAdjustment));
    var adjustment = supplied && valid ? h.brokerPnlAdjustment : 0;
    var snapshot = h.brokerSnapshot, snapshotValid = validBrokerSnapshot(snapshot);
    var reported = snapshotValid && Number.isFinite(snapshot.reportedProfit) ? snapshot.reportedProfit : null;
    var result = {calculatedProfit: calculated, adjustment: adjustment, reportedSnapshotProfit: reported,
      matchedSnapshot: false, estimatedSinceSnapshot: false, profit: calculated + adjustment,
      adjustmentValid: valid, adjustmentStatus: !supplied ? 'absent' : valid ? 'applied' : 'invalid',
      snapshotValid: snapshotValid, reason: ''};
    if (!valid) result.reason = '券商口径核对差额无效，未计入持仓盈亏。';
    if (reported === null) {
      if (snapshot !== undefined && !snapshotValid) result.reason += '券商快照格式无效，未用作已核对结果。';
      else if (supplied && valid) result.reason = '已计入明确录入的券商口径核对差额，尚无可核对的券商快照。';
      return result;
    }
    var checks = {quantity: effectiveQuantity(h), price: optionalNumber(h.price), marketValue: value,
      costValue: cost, unitCost: optionalNumber(h.unitCost), investedCost: optionalNumber(h.investedCost),
      appliedFee: fees, fees: optionalNumber(h.fees), cashReceived: cash, calculatedProfit: calculated, adjustment: adjustment};
    var same = Object.keys(checks).every(function (key) {
      if (snapshot[key] === undefined) return true;
      var current = checks[key], tolerance = ['quantity', 'price', 'unitCost'].indexOf(key) >= 0 ? 1e-8 : 0.005000001;
      return current !== null && Number.isFinite(current) && Math.abs(current - snapshot[key]) <= tolerance;
    });
    var valueAnchored = snapshot.marketValue !== undefined || (snapshot.price !== undefined && snapshot.quantity !== undefined);
    var basisAnchored = snapshot.costValue !== undefined || snapshot.unitCost !== undefined || snapshot.investedCost !== undefined || snapshot.calculatedProfit !== undefined;
    if (snapshot.navDate && snapshot.navDate !== h.navDate) same = false;
    result.matchedSnapshot = valid && valueAnchored && basisAnchored && same && Math.abs(result.profit - reported) <= 0.005000001;
    result.estimatedSinceSnapshot = !result.matchedSnapshot;
    if (result.matchedSnapshot) result.reason = '当前估值、成本及核对差额与已记录券商快照一致。';
    else if (!valid) result.reason += '当前结果未能与券商快照对齐。';
    else if (!valueAnchored || !basisAnchored) result.reason = '券商快照缺少估值或成本基准，当前按已有记录估算，不能确认为已同步。';
    else result.reason = '估值、数量或成本口径已不同于券商快照；保留原核对差额推算，需以券商最新数据再次核对。';
    return result;
  }
  function profit(h) { return h.costPending ? 0 : brokerComparison(h).profit; }
  function dailyPriceKnown(h) {
    return h && h.valuationMode !== 'amount' && h.previousPriceKnown !== false && optionalNumber(h.previousPrice) > 0 && optionalNumber(h.price) > 0 && distributionSummary(h).extraShares === 0;
  }
  function dailyProfit(h) { return dailyPriceKnown(h) ? number(h.quantity) * (number(h.price) - number(h.previousPrice)) : 0; }

  function historicalReturn(record, options) {
    record = record || {}; options = options || {};
    var principal = optionalNumber(record.principal), current = optionalNumber(record.amount !== undefined ? record.amount : record.currentValue);
    var cash = record.cashDistributions === undefined || record.cashDistributions === null || record.cashDistributions === '' ? 0 : optionalNumber(record.cashDistributions);
    var result = {principal: principal, currentValue: current, days: null, profit: null, holdingReturn: null,
      simpleAnnualized: null, compoundAnnualized: null, available: false, reason: '', shortPeriod: false};
    if (!(principal > 0) || current === null || current < 0 || cash === null || cash < 0) {
      result.reason = '请补充有效的购买本金、当前金额及已收现金分配。'; return result;
    }
    if (record.hasCashFlows === true || record.externalCashFlow === true || record.hasExternalFlows === true) {
      result.reason = '持有期间存在追加或赎回，需根据日期与现金流水核算，不能仅用期初期末金额年化。'; return result;
    }
    result.profit = current + cash - principal;
    result.holdingReturn = result.profit / principal;
    if (!Number.isFinite(result.profit) || !Number.isFinite(result.holdingReturn)) {
      result.profit = null; result.holdingReturn = null; result.reason = '金额比值超出可计算范围。'; return result;
    }
    var asOf = options.asOf || record.valuationDate || today();
    var start = record.startDate || '';
    if (record.holdingPeriodMode === 'days' || !start) {
      var suppliedDays = optionalNumber(record.holdingDays);
      if (!(suppliedDays > 0)) { result.reason = '请补充购买日期或大于零的持有天数。'; return result; }
      result.days = suppliedDays;
    } else {
      if (!validDate(start) || !validDate(asOf)) { result.reason = '购买日期或估值日期无效。'; return result; }
      result.days = (Date.parse(asOf + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / 86400000;
      if (!(result.days > 0)) { result.reason = '估值日期需晚于购买日期，至少持有一天才可年化。'; return result; }
    }
    result.shortPeriod = result.days < 30;
    if (!Number.isFinite(result.holdingReturn)) { result.reason = '金额比值超出可计算范围。'; return result; }
    result.simpleAnnualized = result.holdingReturn * 365 / result.days;
    var endRatio = (current + cash) / principal;
    result.compoundAnnualized = endRatio === 0 ? -1 : Math.expm1(Math.log(endRatio) * 365 / result.days);
    if (!Number.isFinite(result.simpleAnnualized)) { result.simpleAnnualized = null; result.compoundAnnualized = null; result.reason = '年化计算超出数值范围。'; return result; }
    if (!Number.isFinite(result.compoundAnnualized)) result.compoundAnnualized = null;
    result.available = true;
    result.reason = result.shortPeriod ? '持有时间较短，年化数值可能被明显放大，仅供历史比较。' : '';
    if (cash > 0) result.note = '现金分配按期末合并估算；需要精确现金流年化时应使用逐笔日期。';
    return result;
  }

  function summary(state, platform) {
    platform = platform || 'all';
    var all = Array.isArray(state.holdings) ? state.holdings : [];
    var filtered = all.filter(function (h) { return platform === 'all' || h.platform === platform; });
    var assets = 0, cost = 0, totalProfit = 0, daily = 0, previous = 0, investmentValue = 0, dailyUnknownCount = 0;
    filtered.forEach(function (h) {
      var value = marketValue(h);
      assets += value;
      cost += costValue(h);
      totalProfit += profit(h);
      daily += dailyProfit(h);
      if (!dailyPriceKnown(h)) {
        if (h.category !== 'cash') dailyUnknownCount++;
      } else previous += number(h.quantity) * number(h.previousPrice, number(h.price));
      if (h.category !== 'cash') investmentValue += value;
    });
    var liabilities = platform === 'all' ? Math.max(0, number(state.liabilities)) : 0;
    return {
      assets: assets,
      liabilities: liabilities,
      netAssets: assets - liabilities,
      investmentValue: investmentValue,
      cost: cost,
      profit: totalProfit,
      dailyProfit: daily,
      dailyUnknownCount: dailyUnknownCount,
      dailyRate: previous > 0 ? daily / previous : 0,
      profitRate: cost > 0 ? totalProfit / cost : 0,
      categories: categories.map(function (category) {
        var value = filtered.filter(function (h) { return h.category === category.id; })
          .reduce(function (sum, h) { return sum + marketValue(h); }, 0);
        return Object.assign({}, category, { value: value, weight: assets > 0 ? value / assets : 0 });
      }),
      platforms: platforms.filter(p=>all.some(h=>h.platform===p.id)).map(function (account) {
        var value = filtered.filter(function (h) { return h.platform === account.id; })
          .reduce(function (sum, h) { return sum + marketValue(h); }, 0);
        return Object.assign({}, account, { value: value, weight: assets > 0 ? value / assets : 0 });
      })
    };
  }

  function familyAssetValue(record) {
    if (!record || typeof record !== 'object') return 0;
    var value = record.group === 'forex'
      ? number(record.foreignAmount) * number(record.fxRate)
      : number(record.amount);
    return Number.isFinite(value) ? Math.max(0, value) : 0;
  }

  function familySummary(state) {
    state = state || {};
    var holdings = Array.isArray(state.holdings) ? state.holdings : [];
    var familyAssets = Array.isArray(state.familyAssets) ? state.familyAssets : [];
    var countedRecords = familyAssets.filter(function (record) {
      return record && record.excluded !== true && householdGroups.some(function (group) {
        return group.id !== 'risk' && group.id === record.group;
      });
    });
    var investment = summary(state, 'all');
    var riskAssets = Number.isFinite(investment.assets) ? investment.assets : 0;
    var assets = riskAssets + countedRecords.reduce(function (sum, record) {
      return sum + familyAssetValue(record);
    }, 0);
    var liabilities = Math.max(0, number(state.liabilities));
    var dates = holdings.map(function (record) { return record.navDate; })
      .concat(countedRecords.map(function (record) { return record.valuationDate; }))
      .filter(function (value) { return typeof value === 'string' && validDate(value); });
    dates = Array.from(new Set(dates)).sort();
    return {
      assets: assets,
      liabilities: liabilities,
      netAssets: assets - liabilities,
      riskAssets: riskAssets,
      categories: householdGroups.map(function (group) {
        var items = group.id === 'risk' ? holdings.slice() : countedRecords.filter(function (record) { return record.group === group.id; });
        var value = group.id === 'risk' ? riskAssets : items.reduce(function (sum, record) { return sum + familyAssetValue(record); }, 0);
        return Object.assign({}, group, { value: value, weight: assets > 0 ? value / assets : 0, items: items, count: items.length });
      }),
      assetCount: holdings.length + countedRecords.length,
      valuationDate: dates.length === 1 ? dates[0] : dates.length ? '多日期' : '待录入',
      valuationDates: dates,
      oldestValuationDate: dates[0] || '',
      latestValuationDate: dates[dates.length - 1] || ''
    };
  }

  function recognizedOwner(value) {
    return owners.some(function (owner) { return owner.id === value; }) ? value : '';
  }

  function ownershipSummary(state, groupFilter) {
    state = state || {};
    var institutions = new Map(), accounts = new Map();
    function subtotal() { return { amounts: {}, assets: 0, count: 0 }; }
    function accumulate(row, id, value, count) {
      row.amounts[id] = (row.amounts[id] || 0) + value;
      row.assets += value;
      row.count += count;
    }
    var result = owners.map(function (owner) {
      return { id: owner.id, label: owner.label, assets: 0, assetCount: 0, categories: householdGroups.map(function (group) { return { id: group.id, label: group.label, color: group.color, value: 0, count: 0 }; }) };
    });
    result.push({ id: 'unassigned', label: '未指定所属人', assets: 0, assetCount: 0, categories: householdGroups.map(function (group) { return { id: group.id, label: group.label, color: group.color, value: 0, count: 0 }; }) });
    function add(record, groupId, value) {
      var id = recognizedOwner(record.owner) || 'unassigned';
      var person = result.find(function (owner) { return owner.id === id; });
      var group = person.categories.find(function (category) { return category.id === groupId; });
      if (!group || !Number.isFinite(value) || (groupFilter && groupFilter !== 'all' && groupFilter !== groupId)) return;
      var count = 1;
      person.assets += value; person.assetCount += count;
      group.value += value; group.count += count;

      var source = groupId === 'risk' ? record.platform : record.institution;
      var institution = String(source || '').trim() || '未填写机构';
      var label = institution;
      if (!institutions.has(label)) {
        institutions.set(label, Object.assign(subtotal(), { institution: label, categories: {} }));
      }
      var row = institutions.get(label);
      if (!row.categories[groupId]) row.categories[groupId] = subtotal();
      accumulate(row, id, value, count);
      accumulate(row.categories[groupId], id, value, count);

      var fallback = groupId === 'risk' ? institution : groupId === 'liquid' ? record.name : '';
      var accountName = record.accountName || fallback || '未命名账户';
      var key = JSON.stringify([id, institution, accountName, groupId]);
      if (!accounts.has(key)) {
        accounts.set(key, { owner: person.label, institution: institution, accountName: accountName, group: groupId, amount: 0, count: 0 });
      }
      var account = accounts.get(key);
      const adjustedAt = record.lastAdjustedAt || record.modifiedAt || record.updatedAt;
      if(typeof adjustedAt==='string' && Number.isFinite(Date.parse(adjustedAt)) &&
        (!account.lastAdjustedAt || Date.parse(adjustedAt)>Date.parse(account.lastAdjustedAt))) account.lastAdjustedAt=adjustedAt;
      account.amount += value;
      account.count += count;
    }
    (Array.isArray(state.familyAssets) ? state.familyAssets : []).forEach(function (record) {
      if (record && record.excluded !== true && record.group !== 'risk') add(record, record.group, familyAssetValue(record));
    });
    (Array.isArray(state.holdings) ? state.holdings : []).forEach(function (record) {
      if (record) add(record, 'risk', marketValue(record));
    });
    var total = result.reduce(function (sum, owner) { return sum + owner.assets; }, 0);
    result.forEach(function (owner) { owner.share = total > 0 ? owner.assets / total : 0; });
    return {
      owners: result, assets: total, accounts: Array.from(accounts.values()),
      institutions: Array.from(institutions.values()).sort(function (a, b) {
        return a.institution.localeCompare(b.institution, 'zh-CN');
      })
    };
  }

  function ownerSummary(state) {
    return ownershipSummary(state).owners;
  }

  function addTermYears(date, years) {
    if (typeof date !== 'string' || !validDate(date)) return '';
    if ((typeof years !== 'number' && typeof years !== 'string') || (typeof years === 'string' && !years.trim())) return '';
    var duration = Number(years);
    if (!Number.isInteger(duration) || duration <= 0) return '';
    var parts = date.split('-').map(Number);
    var year = parts[0] + duration, month = parts[1];
    if (!Number.isSafeInteger(year) || year > 9999) return '';
    var leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    var daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
    var day = Math.min(parts[2], daysInMonth);
    return String(year).padStart(4, '0') + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
  }

  function migrateState(state) {
    if (!state || typeof state !== 'object' || Array.isArray(state)) return initialState();
    return Object.assign({}, state);
  }

  function archiveDemoCash(state) {
    return { state: state, changed: false, removedCount: 0, removedAmount: 0 };
  }

  function applyBalanceReview(state) {
    return { state: state, changed: false, conflicts: [] };
  }

  function reviewedBalances() { return []; }
  function wealthValuations() { return []; }

  function owns(object, key) { return Object.prototype.hasOwnProperty.call(object || {}, key); }
  function projectionRate(value) {
    if (value === null || value === undefined || value === '' || (typeof value === 'string' && !value.trim())) return null;
    if (typeof value !== 'number' && typeof value !== 'string') return null;
    var rate = Number(value);
    return Number.isFinite(rate) && rate > -100 && rate <= 100 ? rate : null;
  }
  function projectionEntries(state) {
    state = state || {};
    var records = Array.isArray(state.familyAssets) ? state.familyAssets : [];
    var investments = Array.isArray(state.holdings) ? state.holdings : [];
    var entries = records.filter(function (record) {
      return record && record.excluded !== true && householdGroups.some(function (group) { return group.id !== 'risk' && group.id === record.group; });
    }).map(function (record) {
      var rate = null;
      if (record.group === 'deposit') rate = projectionRate(record.annualRate);
      else if (record.group === 'wealth') {
        if (owns(record, 'expectedAnnualRate')) rate = projectionRate(record.expectedAnnualRate);
        else {
          var legacy = projectionRate(record.annualRate);
          if (legacy !== 0 || record.rateKnown === true || record.annualRateConfirmed === true) rate = legacy;
        }
      } else rate = projectionRate(record.expectedAnnualRate);
      return {
        id: record.id, key: 'family:' + record.id, group: record.group,
        owner: recognizedOwner(record.owner),
        name: record.name || '', institution: record.institution || '未填写机构',
        accountName: typeof record.accountName === 'string' && record.accountName.trim() ? record.accountName.trim() : (record.group === 'liquid' && record.name) || '未命名账户',
        amount: familyAssetValue(record), annualRate: rate, rateKnown: rate !== null,
        startDate: record.startDate || '', maturityDate: record.maturityDate || '',
        dayBasis: Number(record.dayBasis) === 360 ? 360 : 365,
        termYears: record.group === 'deposit' ? record.termYears : undefined,
        enabled: record.projectionEnabled !== false,
        sourceType: 'family', rateSource: record.group === 'deposit' ? 'contract' : 'assumption'
      };
    });
    return entries.concat(investments.filter(Boolean).map(function (record) {
      var rate = projectionRate(record.expectedAnnualRate);
      return {
        id: record.id, key: 'holding:' + record.id, group: 'risk', category: record.category,
        owner: recognizedOwner(record.owner),
        name: record.name || '', institution: record.platform || '未填写机构',
        accountName: typeof record.accountName === 'string' && record.accountName.trim() ? record.accountName.trim() : (record.platform || '未填写机构'),
        amount: marketValue(record), annualRate: rate, rateKnown: rate !== null,
        startDate: record.startDate || '', maturityDate: record.maturityDate || '',
        dayBasis: Number(record.dayBasis) === 360 ? 360 : 365,
        enabled: record.projectionEnabled !== false, sourceType: 'holding', rateSource: 'assumption'
      };
    }));
  }

  function projectIncome(entry, options) {
    entry = entry || {}; options = options || {};
    var rawAmount = owns(options, 'amountOverride') ? options.amountOverride : entry.amount;
    var amount = (typeof rawAmount !== 'number' && typeof rawAmount !== 'string') || (typeof rawAmount === 'string' && !rawAmount.trim()) ? null : Number(rawAmount);
    var amountValid = Number.isFinite(amount) && amount >= 0;
    if (!amountValid) amount = null;
    var rate = projectionRate(owns(options, 'rateOverride') ? options.rateOverride : entry.annualRate);
    var enabled = owns(options, 'enabledOverride') ? options.enabledOverride !== false : entry.enabled !== false;
    var asOf = owns(options, 'asOf') ? options.asOf : today();
    var rawHorizon = owns(options, 'horizonDays') ? options.horizonDays : 365;
    var horizon = (typeof rawHorizon !== 'number' && typeof rawHorizon !== 'string') || (typeof rawHorizon === 'string' && !rawHorizon.trim()) ? NaN : Number(rawHorizon);
    var start = entry.startDate || '', maturity = entry.maturityDate || '';
    var basis = Number(entry.dayBasis) === 360 ? 360 : 365;
    var years = Number(entry.termYears);
    var fixedTerm = entry.group === 'deposit' && [1, 2, 3, 5].indexOf(years) >= 0 &&
      (!start || !maturity || maturity === addTermYears(start, years));
    var policy = options.maturityPolicy === 'rollover' ? 'rollover' : 'stop';
    var reason = !amountValid ? '测算金额必须是非负有效数字' : rate === null ? '尚未填写有效年收益假设' : '';
    var day = 86400000;
    var asOfTime = validDate(asOf) ? Date.parse(asOf + 'T00:00:00Z') : NaN;
    var startTime = start && validDate(start) ? Date.parse(start + 'T00:00:00Z') : null;
    var maturityTime = maturity && validDate(maturity) ? Date.parse(maturity + 'T00:00:00Z') : null;
    var dateReason = !Number.isFinite(asOfTime) ? '测算起始日期无效' :
      !Number.isFinite(horizon) || horizon < 0 || !Number.isInteger(horizon) || !Number.isFinite(asOfTime + horizon * day) ? '测算天数必须是非负整数' :
      start && startTime === null ? '起息日期无效' :
      maturity && maturityTime === null ? '到期日期无效' :
      startTime !== null && maturityTime !== null && maturityTime < startTime ? '到期日早于起息日' : '';
    if (dateReason) reason = dateReason;
    var remainingDays = null, fullTermDays = null, activeDays = 0;
    if (!dateReason) {
      var activeStart = Math.max(asOfTime, startTime === null ? asOfTime : startTime);
      var windowEnd = asOfTime + horizon * day;
      if (maturityTime !== null) remainingDays = Math.max(0, (maturityTime - activeStart) / day);
      if (startTime !== null && maturityTime !== null) fullTermDays = (maturityTime - startTime) / day;
      var alreadyMatured = maturityTime !== null && maturityTime <= asOfTime;
      var activeEnd = policy === 'stop' && maturityTime !== null ? Math.min(windowEnd, maturityTime) : windowEnd;
      activeDays = alreadyMatured ? 0 : Math.max(0, (activeEnd - activeStart) / day);
    }
    var known = !reason;
    var annualIncome = known ? amount * rate / 100 : null;
    var projected = known ? annualIncome * activeDays / basis : null;
    var remaining = known && remainingDays !== null ? annualIncome * remainingDays / basis : null;
    var fullTerm = known && fullTermDays !== null ? annualIncome * fullTermDays / basis : null;
    if (known && fixedTerm) {
      fullTerm = annualIncome * years;
      if (fullTermDays > 0) {
        var contractDays = Math.min(activeDays, remainingDays);
        var rolloverDays = activeDays - contractDays;
        remaining = fullTerm * (remainingDays / fullTermDays);
        projected = fullTerm * (contractDays / fullTermDays) + annualIncome * rolloverDays / basis;
      } else {
        remaining = null;
      }
    }
    var maturityAmount = fullTerm === null ? null : amount + fullTerm;
    if (known && [annualIncome, projected, remaining, fullTerm, maturityAmount].some(function (value) { return value !== null && !Number.isFinite(value); })) {
      known = false; reason = '金额或收益超出可计算范围';
      annualIncome = projected = remaining = fullTerm = maturityAmount = null;
    }
    return {
      amount: amount, annualRate: rate, rateKnown: rate !== null, known: known, enabled: enabled,
      activeDays: activeDays, remainingDays: remainingDays, fullTermDays: fullTermDays,
      projectedIncome: enabled ? projected : 0,
      oneYearIncome: enabled ? annualIncome : 0,
      remainingTermIncome: enabled ? remaining : 0,
      fullTermIncome: enabled ? fullTerm : 0,
      maturityAmount: enabled ? maturityAmount : 0,
      fixedTerm: fixedTerm,
      dayBasis: basis, unknownReason: reason, maturityPolicy: policy,
      asOf: asOf, horizonDays: Number.isFinite(horizon) ? horizon : null
    };
  }

  function annualProjection(state, options, overrides) {
    state = state || {}; options = options || {}; overrides = overrides || {};
    var entries = projectionEntries(state).map(function (entry) {
      var override = owns(overrides, entry.key) && overrides[entry.key] && typeof overrides[entry.key] === 'object' ? overrides[entry.key] : {};
      var effective = Object.assign({}, entry);
      ['startDate', 'maturityDate', 'dayBasis'].forEach(function (key) { if (owns(override, key)) effective[key] = override[key]; });
      var inputs = Object.assign({}, options);
      if (owns(override, 'amount')) inputs.amountOverride = override.amount;
      if (owns(override, 'annualRate')) inputs.rateOverride = override.annualRate;
      if (owns(override, 'enabled')) inputs.enabledOverride = override.enabled;
      return Object.assign(effective, projectIncome(effective, inputs));
    });
    var totalAllocated = 0, knownAmount = 0, unknownAmount = 0, income = 0, comparableIncome = 0;
    var warnings = [], unknownCount = 0;
    entries.forEach(function (entry) {
      if (!entry.enabled) return;
      var amount = entry.amount === null ? 0 : entry.amount;
      totalAllocated += amount;
      if (entry.known) {
        knownAmount += amount; income += entry.projectedIncome; comparableIncome += entry.oneYearIncome;
      } else { unknownAmount += amount; unknownCount++; }
    });
    if (unknownCount) warnings.push('有 ' + unknownCount + ' 项缺少有效收益假设或日期；收益合计仅包括已具备测算条件的项目。');
    if (entries.some(function (entry) { return entry.enabled && !entry.maturityDate && (entry.group === 'deposit' || entry.group === 'wealth'); })) warnings.push('部分存款或理财未填写到期日，暂按测算窗口持续持有。');
    if (entries.some(function (entry) { return entry.enabled && entry.known && entry.remainingDays === 0; })) warnings.push('已经到期的项目未自动续投，本窗口预计收益为零。');
    if (options.maturityPolicy === 'rollover') warnings.push('续投情景假设未来到期后以相同利率继续持有；不代表续投条件已落实。');
    var groups = householdGroups.map(function (group) {
      var items = entries.filter(function (entry) { return entry.group === group.id && entry.enabled; });
      return {
        id: group.id, label: group.label, color: group.color,
        amount: items.reduce(function (sum, entry) { return sum + (entry.amount === null ? 0 : entry.amount); }, 0),
        projectedIncome: items.reduce(function (sum, entry) { return sum + (entry.known ? entry.projectedIncome : 0); }, 0),
        unknownAmount: items.reduce(function (sum, entry) { return sum + (!entry.known && entry.amount !== null ? entry.amount : 0); }, 0)
      };
    });
    var accountMap = new Map();
    entries.forEach(function (entry) {
      var key = JSON.stringify([entry.group, entry.institution, entry.accountName, entry.owner]);
      if (!accountMap.has(key)) accountMap.set(key, { group: entry.group, institution: entry.institution, accountName: entry.accountName, owner: entry.owner, amount: 0, projectedIncome: 0, unknownAmount: 0, entries: [] });
      var account = accountMap.get(key);account.entries.push(entry);
      if (entry.enabled) {
        account.amount += entry.amount === null ? 0 : entry.amount;
        if (entry.known) account.projectedIncome += entry.projectedIncome;
        else account.unknownAmount += entry.amount === null ? 0 : entry.amount;
      }
    });
    if (![totalAllocated, knownAmount, unknownAmount, income, comparableIncome].every(Number.isFinite)) warnings.push('测算合计超出数值范围，请检查金额与利率。');
    var baseline = familySummary(state).assets;
    return {
      entries: entries, totalAssets: baseline, totalAllocatedAmount: totalAllocated,
      knownAmount: knownAmount, unknownAmount: unknownAmount,
      coverageRatio: totalAllocated > 0 ? knownAmount / totalAllocated : 0,
      totalProjectedIncome: income,
      weightedAnnualRate: knownAmount > 0 ? comparableIncome / knownAmount : null,
      annualizedComparableIncome: comparableIncome,
      projectedReturnRatio: totalAllocated > 0 ? income / totalAllocated : null,
      allocationDifference: totalAllocated - baseline, unknownCount: unknownCount,
      groups: groups, accountGroups: Array.from(accountMap.values()), warnings: warnings
    };
  }

  function goalInputs(options) {
    var initial = Math.max(0, number(options.initial));
    var monthly = Math.max(0, number(options.monthly));
    var months = Math.max(0, Math.round(number(options.years) * 12));
    var annualRate = number(options.annualRate);
    if (annualRate <= -100) return { initial: initial, monthly: monthly, months: months, monthlyRate: -1 };
    return { initial: initial, monthly: monthly, months: months, monthlyRate: Math.pow(1 + annualRate / 100, 1 / 12) - 1 };
  }
  function goalFV(options) {
    var inputs = goalInputs(options || {});
    if (inputs.months === 0) return inputs.initial;
    if (inputs.monthlyRate === -1) return inputs.monthly;
    if (Math.abs(inputs.monthlyRate) < 1e-12) return inputs.initial + (inputs.monthly === 0 ? 0 : inputs.monthly * inputs.months);
    var growth = Math.pow(1 + inputs.monthlyRate, inputs.months);
    var initialFuture = inputs.initial === 0 ? 0 : inputs.initial * growth;
    var contributionFuture = inputs.monthly === 0 ? 0 : inputs.monthly * ((growth - 1) / inputs.monthlyRate);
    return initialFuture + contributionFuture;
  }
  function requiredMonthly(options) {
    options = options || {};
    var inputs = goalInputs(options);
    var target = Math.max(0, number(options.target));
    if (inputs.months === 0) return inputs.initial >= target ? 0 : Infinity;
    if (inputs.monthlyRate === -1) return target;
    var growth = Math.pow(1 + inputs.monthlyRate, inputs.months);
    var gap = target - (inputs.initial === 0 ? 0 : inputs.initial * growth);
    if (gap <= 0) return 0;
    if (Math.abs(inputs.monthlyRate) < 1e-12) return gap / inputs.months;
    return gap / ((growth - 1) / inputs.monthlyRate);
  }

  function csvRecords(text) {
    text = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    var records = [], errors = [], row = [], field = '', quoted = false;
    var closedQuote = false, line = 1, rowStart = 1;
    function finishField() { row.push(field); field = ''; closedQuote = false; }
    function finishRow() {
      finishField();
      if (row.some(function (cell) { return cell.trim() !== ''; })) records.push({ cells: row, line: rowStart });
      row = [];
    }
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (quoted) {
        if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (ch === '"') { quoted = false; closedQuote = true; }
        else {
          field += ch;
          if (ch === '\n') line++;
          else if (ch === '\r' && text[i + 1] !== '\n') line++;
        }
        continue;
      }
      if (ch === '"') {
        if (field.length === 0 && !closedQuote) quoted = true;
        else errors.push({ row: line, message: '引号应位于字段开头；字段内引号请用两个引号转义。' });
      } else if (ch === ',') {
        finishField();
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        finishRow(); line++; rowStart = line;
      } else if (closedQuote) {
        if (!/\s/.test(ch)) errors.push({ row: line, message: '闭合引号后只能出现逗号或换行。' });
      } else field += ch;
    }
    if (quoted) errors.push({ row: rowStart, message: '存在未闭合的引号，请检查 CSV 文件。' });
    else if (field !== '' || row.length || closedQuote) finishRow();
    return { records: records, errors: errors };
  }

  var headerAliases = {
    code: 'code', '产品代码': 'code',
    name: 'name', '产品名称': 'name',
    category: 'category', '资产类型': 'category',
    platform: 'platform', '持有平台': 'platform',
    quantity: 'quantity', '持有份额': 'quantity',
    unitCost: 'unitCost', '单位成本': 'unitCost',
    price: 'price', '最新净值': 'price',
    previousPrice: 'previousPrice', '前日净值': 'previousPrice',
    navDate: 'navDate', '净值日期': 'navDate',
    currency: 'currency', '币种': 'currency',
    indexLabel: 'indexLabel', '跟踪指数': 'indexLabel',
    dividend: 'dividend', '累计现金分红': 'dividend',
    fees: 'fees', '累计费用': 'fees',
    note: 'note', '备注': 'note',
    feeMode: 'feeMode', '费用模式': 'feeMode', feeRatePct: 'feeRatePct', '手续费率百分比': 'feeRatePct',
    minCommission: 'minCommission', '单笔最低费用': 'minCommission', extraFeeAmount: 'extraFeeAmount', '额外费用': 'extraFeeAmount',
    sellFeeRatePct: 'sellFeeRatePct', '卖出手续费率百分比': 'sellFeeRatePct', sellTaxRatePct: 'sellTaxRatePct', '卖出税率百分比': 'sellTaxRatePct',
    dividendMode: 'dividendMode', '分红方式': 'dividendMode', distributions: 'distributions', '分红明细JSON': 'distributions',
    distributionsReplaceLegacy: 'distributionsReplaceLegacy', '分红明细替代旧累计': 'distributionsReplaceLegacy',
    investedCost: 'investedCost', '原始投入总成本': 'investedCost', '自有资金投入总成本': 'investedCost', '原始累计投入成本': 'investedCost',
    brokerPnlAdjustment: 'brokerPnlAdjustment', '券商口径核对差额': 'brokerPnlAdjustment', '券商盈亏核对差额': 'brokerPnlAdjustment',
    brokerSnapshot: 'brokerSnapshot', '券商快照JSON': 'brokerSnapshot',
    owner: 'owner', '账户所属人': 'owner', '所属人': 'owner',
    valuationMode: 'valuationMode', '录入方式': 'valuationMode',
    amount: 'amount', '持仓金额': 'amount', totalCost: 'totalCost', '持仓成本': 'totalCost',
    costPending:'costPending',reserveForRecurring:'reserveForRecurring'
  };
  var categoryAliases = {
    stock: 'stock', 'A股': 'stock', 'a股': 'stock', '股票': 'stock',
    etf: 'etf', ETF: 'etf',
    qdii: 'qdii', QDII: 'qdii', 'QDII基金': 'qdii', 'qdii基金': 'qdii',
    bond: 'bond', '债券基金': 'bond',
    mutual: 'mutual', '其他公募基金': 'mutual', '普通公募基金': 'mutual',
    cash: 'cash', '现金': 'cash'
  };
  var requiredHeaders = ['code', 'name', 'category', 'platform', 'quantity', 'unitCost', 'price', 'navDate'];
  function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    var date = new Date(value + 'T00:00:00Z');
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
  }
  function importKey(h) { return String(h.code).trim() + '\u001f' + String(h.platform).trim() + '\u001f' + String(h.category).trim() + '\u001f' + recognizedOwner(h.owner); }
  function hash(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }
  function validDistributionLedger(ledger) {
    return Array.isArray(ledger) && ledger.every(function (event) {
      if (!event || typeof event !== 'object' || Array.isArray(event) || !validDate(event.date || '') || !Number.isFinite(event.amount) || event.amount < 0) return false;
      var mode = event.mode || event.dividendMode;
      if (mode !== undefined && ['cash', 'reinvest'].indexOf(mode) < 0) return false;
      if (event.fee !== undefined && event.fee !== null && event.fee !== '' && (!Number.isFinite(event.fee) || event.fee < 0 || event.fee > event.amount)) return false;
      if (['reinvestPrice', 'sharesAdded'].some(function (key) {
        return event[key] !== undefined && event[key] !== null && event[key] !== '' && (!Number.isFinite(event[key]) || event[key] < 0);
      })) return false;
      if (['includedInCurrentQuantity', 'includedInLegacyDividend'].some(function (key) { return event[key] !== undefined && typeof event[key] !== 'boolean'; })) return false;
      return true;
    });
  }
  function parseCSV(text) {
    var parsed = csvRecords(text);
    if (parsed.errors.length) return { rows: [], errors: parsed.errors };
    var records = parsed.records;
    if (!records.length) return { rows: [], errors: [{ row: 1, message: '文件为空，请使用持仓导入模板。' }] };
    var errors = [], headers = records[0].cells.map(function (cell) {
      var key = cell.trim();
      return Object.prototype.hasOwnProperty.call(headerAliases, key) ? headerAliases[key] : key;
    });
    requiredHeaders.forEach(function (key) {
      if (headers.indexOf(key) < 0) errors.push({ row: records[0].line, message: '缺少必填列：' + key });
    });
    headers.forEach(function (key, i) {
      if (headers.indexOf(key) !== i) errors.push({ row: records[0].line, message: '列名重复：' + key });
    });
    if (errors.length) return { rows: [], errors: errors };
    var rows = [];
    records.slice(1).forEach(function (record) {
      var before = errors.length;
      if (record.cells.length !== headers.length) {
        errors.push({ row: record.line, message: '字段数量与表头不一致，包含逗号的字段请使用英文双引号包围。' });
        return;
      }
      var raw = {};
      headers.forEach(function (key, i) { var value = record.cells[i].trim(); if (["code", "name", "platform", "indexLabel", "note"].indexOf(key) >= 0 && /^'[=+\-@]/.test(value)) value = value.slice(1); raw[key] = value; });
      if (!raw.code) errors.push({ row: record.line, message: '产品代码不能为空。' });
      if (!raw.name) errors.push({ row: record.line, message: '产品名称不能为空。' });
      var category = Object.prototype.hasOwnProperty.call(categoryAliases, raw.category) ? categoryAliases[raw.category] : undefined;
      if (!category) errors.push({ row: record.line, message: '资产类型应为 A股、ETF、QDII、债券基金、其他公募基金或现金。' });
      if (!platforms.some(function (p) { return p.id === raw.platform; })) errors.push({ row: record.line, message: '持有平台应为' + platforms.map(function (p) { return p.label; }).join('、') + '。' });
      if (raw.currency && raw.currency !== 'CNY') errors.push({ row: record.line, message: '当前模板只接收人民币持仓，币种应为 CNY。' });
      if (raw.owner && !owners.some(function (owner) { return owner.id === raw.owner; })) errors.push({ row: record.line, message: '账户所属人应为' + owners.map(function (p) { return p.label; }).join('、') + '或留空。' });
      if (!validDate(raw.navDate || '')) errors.push({ row: record.line, message: '净值日期应为有效日期，格式 YYYY-MM-DD。' });
      var mode = !raw.valuationMode || raw.valuationMode === 'shares' || raw.valuationMode === '按份额' ? 'shares' : raw.valuationMode === 'amount' || raw.valuationMode === '按金额' ? 'amount' : '';
      if (!mode) errors.push({ row: record.line, message: '录入方式应为 shares（按份额）、amount（按金额）或留空。' });
      var values = mode === 'amount' ? {quantity: 0, unitCost: 0, price: 1, previousPrice: 1} : {};
      var numericFields = mode === 'amount' ? ['amount', 'totalCost', 'dividend', 'fees'] : ['quantity', 'unitCost', 'price', 'previousPrice', 'dividend', 'fees'];
      numericFields.forEach(function (key) {
        var optional = key === 'dividend' || key === 'fees' || key === 'previousPrice';
        var blank = raw[key] === undefined || raw[key] === '';
        if (key === 'totalCost' && blank && raw.costPending === 'true') { values.totalCost = null; values.costPending = true; return; }
        var value = optional && blank ? key === 'previousPrice' ? undefined : 0 : Number(raw[key]);
        var positive = key === 'price' || key === 'previousPrice';
        if (key === 'previousPrice' && blank) { values[key] = undefined; return; }
        if ((!optional && blank) || !Number.isFinite(value) || (positive ? value <= 0 : value < 0)) {
          errors.push({ row: record.line, message: key + (positive ? ' 必须是大于 0 的数字。' : ' 必须是大于或等于 0 的数字。') });
        }
        values[key] = value;
      });
      if (errors.length === before && (!Number.isFinite(values.quantity * values.price) || !Number.isFinite(values.quantity * values.unitCost) || (values.previousPrice !== undefined && !Number.isFinite(values.quantity * values.previousPrice)))) {
        errors.push({ row: record.line, message: '持仓金额超出可计算范围，请检查份额或净值。' });
      }
      if (errors.length !== before) return;
      var imported = Object.assign({
        name: raw.name, code: raw.code, category: category, platform: raw.platform, owner: raw.owner || '',
        navDate: raw.navDate, currency: 'CNY', indexLabel: raw.indexLabel || '', note: raw.note || ''
      }, values);
      if (mode === 'amount') imported.valuationMode = 'amount';
      if (category === 'cash' && raw.reserveForRecurring === 'true') imported.reserveForRecurring = true;
      if (raw.feeMode) {
        if (['included', 'estimate', 'actual', 'legacy'].indexOf(raw.feeMode) < 0) errors.push({row: record.line, message: '费用模式应为 included、estimate、actual 或 legacy。'});
        else imported.feeMode = raw.feeMode;
      }
      ['feeRatePct', 'minCommission', 'extraFeeAmount', 'sellFeeRatePct', 'sellTaxRatePct', 'investedCost'].forEach(function (key) {
        if (raw[key] === undefined || raw[key] === '') return;
        var n = Number(raw[key]);
        if (!Number.isFinite(n) || n < 0 || (/RatePct$/.test(key) && n > 100)) errors.push({row: record.line, message: key + ' 应为有效非负金额或不超过100的百分比。'});
        else imported[key] = n;
      });
      if (raw.brokerPnlAdjustment !== undefined && raw.brokerPnlAdjustment !== '') {
        var adjustment = Number(raw.brokerPnlAdjustment);
        if (!Number.isFinite(adjustment)) errors.push({row: record.line, message: '券商口径核对差额应为有效数字，可为正或负。'});
        else imported.brokerPnlAdjustment = adjustment;
      }
      if (raw.brokerSnapshot) {
        try {
          var snapshot = JSON.parse(raw.brokerSnapshot);
          if (!validBrokerSnapshot(snapshot)) throw new Error('invalid');
          imported.brokerSnapshot = snapshot;
        } catch (_) { errors.push({row: record.line, message: '券商快照JSON应为有效对象，已提供的金额、份额和日期应有效。'}); }
      }
      if (raw.dividendMode) {
        if (['cash', 'reinvest'].indexOf(raw.dividendMode) < 0) errors.push({row: record.line, message: '分红方式应为 cash 或 reinvest。'});
        else imported.dividendMode = raw.dividendMode;
      }
      if (raw.distributions) {
        try {
          var ledger = JSON.parse(raw.distributions);
          if (!validDistributionLedger(ledger)) throw new Error('invalid');
          imported.distributions = ledger;
        } catch (_) { errors.push({row: record.line, message: '分红明细JSON应为有效的分红记录数组。'}); }
      }
      if (raw.distributionsReplaceLegacy !== undefined && raw.distributionsReplaceLegacy !== '') {
        if (['true', 'false', '1', '0'].indexOf(raw.distributionsReplaceLegacy) < 0) errors.push({row: record.line, message: '分红明细替代旧累计应为 true 或 false。'});
        else imported.distributionsReplaceLegacy = raw.distributionsReplaceLegacy === 'true' || raw.distributionsReplaceLegacy === '1';
      }
      if (errors.length !== before) return;
      imported.id = 'import-' + hash(importKey(imported));
      rows.push(imported);
    });
    if (!rows.length && !errors.length) errors.push({ row: records[0].line + 1, message: '文件只有表头，请加入至少一条持仓。' });
    return { rows: rows, errors: errors };
  }

  function comparable(h) {
    var amountMode = h.valuationMode === 'amount';
    return JSON.stringify({
      code: String(h.code || '').trim(), name: String(h.name || '').trim(),
      category: String(h.category || '').trim(), platform: String(h.platform || '').trim(),
      owner: recognizedOwner(h.owner),
      valuationMode: amountMode ? 'amount' : 'shares',
      amount: amountMode ? number(h.amount) : null, totalCost: amountMode ? number(h.totalCost) : null,
      quantity: amountMode ? 0 : number(h.quantity), unitCost: amountMode ? 0 : number(h.unitCost), price: amountMode ? 1 : number(h.price),
      previousPrice: amountMode ? 1 : optionalNumber(h.previousPrice), navDate: String(h.navDate || ''),
      currency: h.currency || 'CNY', indexLabel: h.indexLabel || '',
      dividend: number(h.dividend), fees: number(h.fees), note: h.note || '',
      feeMode: h.feeMode || null, feeRatePct: optionalNumber(h.feeRatePct), minCommission: optionalNumber(h.minCommission),
      extraFeeAmount: optionalNumber(h.extraFeeAmount), sellFeeRatePct: optionalNumber(h.sellFeeRatePct), sellTaxRatePct: optionalNumber(h.sellTaxRatePct),
      investedCost: optionalNumber(h.investedCost),
      brokerPnlAdjustment: typeof h.brokerPnlAdjustment === 'number' && Number.isFinite(h.brokerPnlAdjustment) ? h.brokerPnlAdjustment : null,
      brokerSnapshot: validBrokerSnapshot(h.brokerSnapshot) ? h.brokerSnapshot : null,
      dividendMode: h.dividendMode || null, distributions: Array.isArray(h.distributions) ? h.distributions : null,
      distributionsReplaceLegacy: h.distributionsReplaceLegacy === true
    });
  }
  function previewImport(existing, incoming) {
    var indexed = new Map(), staged = new Map(), blocked = new Set();
    var duplicates = [], conflicts = [];
    (existing || []).forEach(function (h) { indexed.set(importKey(h), h); });
    (incoming || []).forEach(function (row) {
      var key = importKey(row);
      var match = indexed.get(key) || staged.get(key);
      if (blocked.has(key)) {
        conflicts.push({ key: key, existing: match ? Object.assign({}, match) : null, incoming: Object.assign({}, row), reason: '同一批次该产品存在冲突，请保留一条确认后的记录。' });
        return;
      }
      if (!match) { staged.set(key, Object.assign({}, row)); return; }
      if (comparable(match) === comparable(row)) { duplicates.push(Object.assign({}, row)); return; }
      conflicts.push({ key: key, existing: Object.assign({}, match), incoming: Object.assign({}, row), reason: indexed.has(key) ? '该平台已存在同一产品，但持仓内容不同；请核对后单独编辑。' : '同一批次同一产品出现不同持仓内容，请核对后重新导入。' });
      staged.delete(key);
      blocked.add(key);
    });
    return { newRows: Array.from(staged.values()), duplicates: duplicates, conflicts: conflicts };
  }

  var CSV_SAMPLE = '\uFEFF产品代码,产品名称,资产类型,持有平台,持有份额,单位成本,最新净值,前日净值,净值日期,币种,跟踪指数,累计现金分红,累计费用,备注,账户所属人\r\n';

  return {
    categories: categories, householdGroups: householdGroups, platforms: platforms, platformOptions: platformOptions, owners: owners, banks: banks, depositTypes: depositTypes, initialState: initialState,
    marketValue: marketValue, costValue: costValue, profit: profit, dailyProfit: dailyProfit, brokerComparison: brokerComparison, validBrokerSnapshot: validBrokerSnapshot,
    holdingFees: holdingFees, distributionSummary: distributionSummary, effectiveQuantity: effectiveQuantity, dailyPriceKnown: dailyPriceKnown, historicalReturn: historicalReturn, validDistributionLedger: validDistributionLedger,
    summary: summary, goalFV: goalFV, requiredMonthly: requiredMonthly,
    familyAssetValue: familyAssetValue, familySummary: familySummary, migrateState: migrateState, archiveDemoCash: archiveDemoCash,
    ownerSummary: ownerSummary, ownershipSummary: ownershipSummary, addTermYears: addTermYears,
    applyBalanceReview: applyBalanceReview, reviewedBalances: reviewedBalances, wealthValuations: wealthValuations,
    projectionEntries: projectionEntries, projectIncome: projectIncome, annualProjection: annualProjection,
    parseCSV: parseCSV, previewImport: previewImport, importKey: importKey, CSV_SAMPLE: CSV_SAMPLE
  };
});
