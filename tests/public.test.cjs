const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {createHash} = require('node:crypto');
const E = require('../src/engine.js');
const {build, inputs} = require('../build.cjs');
const html = readFileSync(join(__dirname,'../index.html'),'utf8').replace(/\r\n?/g,'\n');

test('新账本没有持仓、流水或成员数据',()=>{
  const state = E.initialState();
  assert.equal(E.familySummary(state).assets,0);
  assert.equal(state.liabilities,0);
  for (const v of Object.values(state)) if (Array.isArray(v)) assert.deepEqual(v,[]);
  assert.deepEqual(Object.keys(state.savingsGoals),[]);
  assert.deepEqual(E.owners.map(o=>o.id),['成员甲','成员乙']);
});

test('机构列表分组，不默认选定券商',()=>{
  assert.deepEqual(E.banks,['中国银行','中国农业银行','中国工商银行','中国建设银行','交通银行','汇丰银行']);
  assert.equal(E.platforms.filter(p=>p.group==='证券公司').length,8);
  assert.equal(E.platforms.find(p=>p.id==='同花顺').group,'交易与基金平台');
  assert.doesNotMatch(E.platformOptions(''),/ selected/);
  assert.match(E.platformOptions('同花顺'),/value="同花顺" selected/);
});

test('公开页面可复现，只包含指定输入并禁止网络连接',()=>{
  assert.equal(build(),html);
  assert.match(html,/connect-src 'none'/);
  assert.match(html,/guanlan\.public\.ledger\.v1/);
  assert.doesNotMatch(html,/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|<script[^>]*\bsrc\s*=|<iframe\b|\/Users\/|file:\/\/|127\.0\.0\.1/i);
  for (const file of inputs) assert.match(file,/^[a-z-]+\.(js|css|svg)$/);
  const matches=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
  assert.equal(matches.length, inputs.filter(f=>f.endsWith('.js')).length);
  for (const script of matches) {
    const hash=createHash('sha256').update(script).digest('base64');
    assert.ok(html.includes("'sha256-"+hash+"'"));
  }
});
