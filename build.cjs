'use strict';
// The standalone page includes the root LICENSE and only the listed assets.
const {readFileSync, writeFileSync} = require('node:fs');
const {join} = require('node:path');
const {createHash} = require('node:crypto');
const css = ['styles','secondary-theme','theme','growth','product-flows','share-card','bank-check','flow-ui','auto-ui'];
const js = ['engine','views','recurring-engine','recurring-payments','recurring-reserve','recurring-ui','gold-ui',
  'wealth-history','wealth-xlsx','flows','product-flows','secure-backup','bank-check','share-card','flow-ui',
  'ledger-codec','auto-debit','auto-ui','app'];
const source = name => readFileSync(join(__dirname, 'src', name), 'utf8').replace(/\r\n?/g, '\n');
const inputs = [...css.map(n=>n+'.css'), ...js.map(n=>n+'.js'), 'treasure.svg'];
function build() {
  const license = readFileSync(join(__dirname, 'LICENSE'), 'utf8').replace(/\r\n?/g, '\n').trim();
  if (!license || license.includes('--')) throw Error('Invalid license text for HTML comment');
  const style = css.map(name=>source(name+'.css')).join('\n');
  const art = source('treasure.svg').trim();
  const scripts = js.map(name=>source(name+'.js').replace('<!--treasure-->', ()=>art));
  if (scripts.some(s=>/<\/script/i.test(s)) || /<\/style/i.test(style)) throw Error('Unexpected closing tag');
  const hashes = scripts.map(s=>"'sha256-"+createHash('sha256').update(s).digest('base64')+"'");
  const csp = "default-src 'none'; connect-src 'none'; script-src "+hashes.join(' ')+"; style-src 'unsafe-inline'; img-src data: blob:; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";
  return [
    '<!doctype html>','<html lang="zh-CN">','<head>','<meta charset="utf-8">',
    '<!--\n'+license+'\n-->',
    '<meta http-equiv="Content-Security-Policy" content="'+csp+'">',
    '<meta name="referrer" content="no-referrer">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="color-scheme" content="light">',
    '<title>观澜 · 家庭资产工作台（公开版）</title>',
    '<style>'+style+'</style>','</head>','<body>','<div id="app"></div>',
    '<div id="modal-root"></div>','<div id="toast-root" aria-live="polite"></div>',
    ...scripts.map(s=>'<script>'+s+'</script>'),'</body>','</html>',''
  ].join('\n');
}
if (require.main === module) writeFileSync(join(__dirname,'index.html'),build());
module.exports = {build, inputs};
