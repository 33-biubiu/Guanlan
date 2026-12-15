'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');
const F = require('../src/flows.js');
const A = require('../src/auto-debit.js');

const day = 24 * 3600000;
const start = new Date(Date.now() - 4 * day).toISOString().slice(0, 10);
const at = offset => new Date(Date.parse(start + 'T18:00:00+08:00') + offset * day).toISOString();
const unit = 4.75;
const [member, other] = E.owners.map(o => o.id);
const assets = state => E.familySummary(state).assets;
const move = (fromId, toId) => ({type:'transfer', fromId, toId, amount:unit});
const balances = state => state.familyAssets.map(a => a.amount);
const values = state => [balances(state)[0], E.marketValue(state.holdings[0])];

function accounts() {
  const state = E.initialState();
  state.familyAssets = ['source','target'].map((id, i) => ({
    id, group:'liquid', owner:i ? other : member, name:id, institution:E.banks[i],
    amount:(i ? 1 : 7) * unit, currency:'CNY', valuationDate:start
  }));
  return state;
}

function scheduled() {
  const state = accounts();
  const identity = {owner:member, platform:E.platforms[1].id, code:'0'.repeat(6)};
  state.holdings = [{...identity, id:'fund', name:'虚拟基金', category:'mutual', currency:'CNY',
    valuationMode:'amount', amount:3*unit, totalCost:3*unit, price:1, quantity:0, unitCost:0, navDate:start}];
  state.recurringPlans = [{...identity, id:'plan', holdingId:'fund', amount:unit, startDate:start,
    status:'active', schedule:{type:'daily', time:'12:00', weekdaysOnly:false}}];
  return state;
}
const bind = (s, cashId='source') => A.configure(s, [{planId:'plan', cashId, enabled:true}], at(0));

test('新账本独立，资产、负债和业务记录为空', () => {
  const s = E.initialState();
  assert.equal(assets(s), 0);
  assert.equal(s.liabilities, 0);
  for (const key of ['holdings','familyAssets','goals','notifications','recurringPlans','recurringEntries','flows'])
    assert.deepEqual(s[key], []);
  s.goals.push({});
  assert.deepEqual(E.initialState().goals, []);
});

test('内部划转不改变总额，撤销可跨存档，后续变动受保护', () => {
  const s = accounts(), op = move('source','target');
  const moved = F.apply(s, op, at(0));
  assert.deepEqual(balances(moved), [6*unit, 2*unit]);
  assert.equal(assets(moved), assets(s));
  const id = moved.flows[0].id;
  const back = F.undo(JSON.parse(JSON.stringify(moved)), id, at(1));
  assert.deepEqual(back.familyAssets, s.familyAssets);
  assert.equal(back.flows.at(-1).undoOf, id);
  assert(F.valid(back));
  assert.throws(() => F.undo(back, id, at(2)));
  assert.throws(() => F.undo(F.apply(moved, op, at(1)), id, at(2)));
  assert.throws(() => F.apply(s, {...op, amount:8*unit}, at(0)));
  assert.deepEqual(balances(s), [7*unit, unit]);
});

test('日常卡切换仅变更范围，跨入储蓄计新增，反向计取用', () => {
  const excluded = F.apply(accounts(), {type:'purpose', fromId:'target', excluded:true}, at(0));
  assert.equal(excluded.flows[0].scope, -unit);
  assert.equal(excluded.flows[0].expense, 0);
  const incoming = F.apply(excluded, move('target','source'), at(1));
  assert.equal(incoming.flows.at(-1).income, unit);
  const outgoing = F.apply(incoming, move('source','target'), at(2));
  assert.equal(outgoing.flows.at(-1).expense, unit);
  assert.equal(assets(outgoing), assets(excluded));
  const paid = F.apply(outgoing, {type:'income', toId:'source', amount:unit}, at(3));
  assert.equal(assets(paid) - assets(outgoing), unit);
  assert.equal(paid.flows.at(-1).earnings, 0);
});

test('基金预记可批量核实，重复检查不会再次扣款', () => {
  const initial = bind(scheduled());
  const {state, count, issues} = A.run(initial, at(2));
  assert.equal(issues, 0);
  assert.equal(count, 2);
  assert.deepEqual(values(state), [5*unit, 5*unit]);
  assert.equal(assets(state), assets(initial));
  const ids = A.entries(state).map(e => e.id);
  assert.equal(ids.length, 2);
  assert.equal(A.run(state, at(2)).count, 0);
  const checked = A.resolve(state, ids, 'confirm', at(2));
  assert.deepEqual(values(checked), values(state));
  assert.deepEqual(A.entries(checked), []);
  assert.deepEqual(checked.recurringEntries.map(e => e.status), ['confirmed','confirmed']);
  assert.equal(A.run(checked, at(2)).count, 0);
});

test('标记未扣只冲回本次预记，不中止次日计划', () => {
  const initial = bind(scheduled());
  const {state} = A.run(initial, at(1));
  const id = A.entries(state)[0].id;
  const skipped = A.resolve(state, [id], 'skip', at(1));
  assert.deepEqual(values(skipped), values(initial));
  assert.equal(skipped.recurringEntries[0].status, 'skipped');
  assert.equal(A.run(skipped, at(1)).count, 0);
  const next = A.run(skipped, at(2));
  assert.equal(next.count, 1);
  assert.deepEqual(values(next.state), [6*unit, 4*unit]);
});

test('扣款账户与基金必须属于计划成员', () => {
  const s = scheduled();
  assert.throws(() => bind(s, 'target'));
  s.holdings[0].owner = other;
  assert.throws(() => bind(s));
  assert.equal(A.rows(s, at(0))[0].enabled, false);
  assert.equal(A.run(s, at(1)).count, 0);
});
