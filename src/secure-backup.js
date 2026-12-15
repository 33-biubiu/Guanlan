/* Offline encrypted backups, version 1. The binary header, salt and nonce
 * are authenticated together. The timestamp and entire ledger are encrypted.
 * No password, key, preview, or backup is retained in browser storage here. */
(function(root,factory){
  'use strict';
  const common=typeof module==='object'&&module.exports;
  const api=factory(root,common?require('node:crypto').webcrypto:root.crypto,common?require('./engine.js'):root.Engine);
  if(common)module.exports=api;
  else root.SecureBackup=Object.freeze({open:api.open});
})(typeof window!=='undefined'?window:globalThis,function(root,crypto,E){
  'use strict';
  const ITERATIONS=600000,SALT=16,IV=12,TAG=16,LIMIT=16*1024*1024;
  // A fixed header prevents untrusted files from setting arbitrary KDF costs.
  const HEADER=`GUANLAN/BACKUP/1/PBKDF2-SHA256/${ITERATIONS}/AES-256-GCM/128\n`;
  const OFFSET=HEADER.length+SALT+IV;
  class BackupError extends Error {}
  const requireThat=(ok,message)=>{if(!ok)throw new BackupError(message);};
  const available=()=>!!(crypto?.subtle&&crypto.getRandomValues&&root.TextEncoder&&root.TextDecoder);
  const unsupported='当前浏览器无法使用本地加密，请使用支持 Web Crypto 的浏览器打开工作台。';
  const invalid='账本未通过完整性检查，请核对备份来源和工作台版本。';
  const unreadable='密码不正确，或加密文件已损坏。当前账本未更改。';
  const badFile='请选择观澜导出的 .glbak 加密备份。';
  const encode=text=>new root.TextEncoder().encode(text);

  function validSize(length){
    requireThat(Number.isSafeInteger(length)&&length<=LIMIT,'加密备份不能超过 16 MB。');
    requireThat(length>OFFSET+TAG,badFile);
  }
  function checkState(state,validator){
    let ok=false;
    try{
      ok=!!state&&typeof state==='object'&&state.version===1&&Array.isArray(state.holdings)&&Array.isArray(state.familyAssets)&&
         ['goals','notifications','completedTasks'].every(k=>Array.isArray(state[k]))&&
         ['researchNotes','recurringEntries','recurringPlans','wealthHistory','flows','balanceReviews'].every(k=>state[k]==null||Array.isArray(state[k]))&&
         ['recurringEntries','recurringPlans'].every(k=>!state[k]||state[k].every(row=>row&&typeof row.id==='string'&&row.id.length))&&
         (!root.Flows?.valid||root.Flows.valid(state))&&validator(state);
    }catch(_){}
    requireThat(ok,invalid);
  }
  function checkPassword(password){
    requireThat(typeof password==='string'&&password.trim().length,'请填写备份密码。');
    requireThat(!/[\r\n]/.test(password)&&!(/[\uD800-\uDFFF]/u.test(password)),'密码中有无法识别的字符，请重新输入。');
  }
  async function derive(password,header,usage){
    const bytes=encode(password);
    let material;
    try{
      material=await crypto.subtle.importKey('raw',bytes,'PBKDF2',false,['deriveKey']);
    }finally{bytes.fill(0);}
    return crypto.subtle.deriveKey({
      name:'PBKDF2',hash:'SHA-256',iterations:ITERATIONS,salt:header.subarray(HEADER.length,HEADER.length+SALT)
    },material,{name:'AES-GCM',length:256},false,[usage]);
  }
  const params=header=>({name:'AES-GCM',iv:header.subarray(HEADER.length+SALT),additionalData:header,tagLength:TAG*8});
  async function seal(state,password,validator){
    requireThat(available(),unsupported);
    checkPassword(password);
    checkState(state,validator);
    const header=new Uint8Array(OFFSET);
    header.set(encode(HEADER));
    crypto.getRandomValues(header.subarray(HEADER.length));
    const plain=encode(JSON.stringify({savedAt:new Date().toISOString(),state},(k,v)=>{
      requireThat(k!=='__proto__'&&!(typeof v==='number'&&!Number.isFinite(v)),invalid);
      return v;
    }));
    try{
      validSize(OFFSET+plain.length+TAG);
      const key=await derive(password,header,'encrypt');
      const encrypted=await crypto.subtle.encrypt(params(header),key,plain);
      const file=new Uint8Array(OFFSET+encrypted.byteLength);
      file.set(header);file.set(new Uint8Array(encrypted),OFFSET);
      return file;
    }finally{plain.fill(0);}
  }
  async function unseal(input,password,validator){
    requireThat(available(),unsupported);
    checkPassword(password);
    validSize(input?.byteLength);
    const file=new Uint8Array(input),header=file.subarray(0,OFFSET);
    requireThat(encode(HEADER).every((v,i)=>v===header[i]),badFile);
    let plain,data;
    try{
      const key=await derive(password,header,'decrypt');
      plain=new Uint8Array(await crypto.subtle.decrypt(params(header),key,file.subarray(OFFSET)));
    }catch(_){throw new BackupError(unreadable);}
    try{
      data=JSON.parse(new root.TextDecoder('utf-8',{fatal:true}).decode(plain),(k,v)=>{
        requireThat(k!=='__proto__'&&!(typeof v==='number'&&!Number.isFinite(v)),invalid);
        return v;
      });
      requireThat(typeof data?.savedAt==='string'&&new Date(data.savedAt).toISOString()===data.savedAt,invalid);
      checkState(data.state,validator);
      return data;
    }catch(_){throw new BackupError(invalid);}
    finally{plain.fill(0);}
  }

  function preview(ctx,backup){
    const rows=s=>{
      const summary=E.familySummary(s);
      const yuan=n=>'¥'+n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
      return [yuan(summary.assets),yuan(summary.netAssets),s.familyAssets.length,s.holdings.length,
        s.recurringPlans?.length||0,s.flows?.length||0,s.wealthHistory?.length||0];
    };
    const existing=rows(ctx.state),candidate=rows(backup.state);
    const saved=new Date(backup.savedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
    const names=['家庭资产','净资产','家庭资产明细','投资持仓','定投计划','资金流水','资产记录'];
    return `<p><strong>本地校验通过</strong>　<span class="muted">备份时间 ${ctx.esc(saved)}（北京时间）</span></p>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>核对项目</th><th class="num-cell">当前账本</th><th class="num-cell">备份账本</th></tr></thead><tbody>${names.map((name,i)=>`<tr><td>${name}</td><td class="num-cell">${ctx.esc(existing[i])}</td><td class="num-cell"><strong>${ctx.esc(candidate[i])}</strong></td></tr>`).join('')}</tbody></table></div>
      <div class="notice warning"><div><strong>恢复会替换整个本机账本</strong><p>当前资产、资金流水、历史记录、定投计划和其他资料将全部替换。若要保留当前版本，请先取消并导出一份加密备份。</p></div></div>
      <label class="check-row"><input id="secure-backup-ack" type="checkbox"><span>我已核对备份，确认用它替换当前账本。</span></label>`;
  }
  function open(ctx,mode){
    const restore=mode==='restore';
    if(!restore&&mode!=='export')return ctx.toast('请选择导出或恢复备份。');
    const hidden=()=>ctx.privacy||root.WB?.privacy;
    if(hidden())return ctx.toast('请先显示金额，再操作加密备份。');
    if(!available())return ctx.toast(unsupported);
    const label=restore?'解密并预览':'加密并下载';
    const field=(id,title)=>`<label class="field"><span>${title}</span><input type="password" id="secure-backup-${id}" class="input" required autocomplete="off" spellcheck="false" autocapitalize="off" autocorrect="off"></label>`;
    ctx.modal(restore?'从加密备份恢复':'导出加密备份',
      `<form id="secure-backup-form" autocomplete="off">
        <div id="secure-backup-fields">
          ${restore?'<label class="upload-zone"><strong>选择本机 .glbak 加密备份</strong><input type="file" id="secure-backup-file" accept=".glbak" required></label><p class="muted">文件仅在当前浏览器中解密。预览阶段不会改动账本。</p>':
          '<div class="notice info"><div><strong>完整账本 · 本地加密</strong><p>备份包含当前资产、往来流水、历史记录和计划。加密仅适用于本次下载的文件，本机账本和其他导出文件仍保持原状。</p></div></div>'}
          <div class="${restore?'':'form-grid'}">${field('password',restore?'导出时设置的密码':'设置备份密码') }${restore?'':field('repeat','再次输入密码')}</div>
          ${restore?'':'<p class="muted">建议使用至少 12 个字符的独立长密码。工作台不保存密码，遗忘后无法恢复这份文件。请将密码与备份分开保管。</p>'}
        </div>
        <div id="secure-backup-preview" tabindex="-1" hidden></div>
        <p class="form-error" id="secure-backup-error" role="alert"></p>
      </form>`,
      `<button class="btn secondary" type="button" data-action="close-modal">取消</button>
      ${restore?'<button class="btn secondary" type="button" id="secure-backup-back" hidden>重新选择</button>':''}
      <button class="btn primary" type="submit" id="secure-backup-submit" form="secure-backup-form">${label}</button>`,restore);
    const byId=name=>root.document.getElementById('secure-backup-'+name);
    const form=byId('form'),fields=byId('fields'),panel=byId('preview'),error=byId('error');
    const password=byId('password'),repeat=byId('repeat'),file=byId('file'),button=byId('submit'),back=byId('back');
    let pending=null,snapshot='',busy=false;
    const current=()=>byId('form')===form&&!hidden();
    const stateUnchanged=()=>JSON.stringify(ctx.state)===snapshot&&(!root.WB||root.WB.state===ctx.state);
    const changed='当前账本有更新，请重新打开弹窗核对。';
    function clearPasswords(){
      password.value='';
      if(repeat)repeat.value='';
    }
    function setBusy(active){
      busy=active;
      for(const control of [password,repeat,file,back,button])if(control)control.disabled=active;
      form.setAttribute('aria-busy',String(active));
      button.textContent=active?(restore?'正在解密…':'正在加密…'):label;
    }
    function reset(){
      pending=null;snapshot='';clearPasswords();
      fields.hidden=false;panel.hidden=true;panel.innerHTML='';error.textContent='';
      back.hidden=true;button.className='btn primary';button.type='submit';button.onclick=null;
      password.required=true;file.required=true;setBusy(false);
    }
    if(restore){
      back.onclick=()=>{reset();file.value='';file.focus();};
      file.onchange=()=>{if(!busy)reset();};
    }
    form.onsubmit=async event=>{
      event.preventDefault();event.stopPropagation();
      if(busy||pending||!current())return;
      error.textContent='';
      try{
        const pass=password.value;
        checkPassword(pass);
        if(!restore)requireThat(pass===repeat.value,'两次密码不一致，请重新输入。');
        const selected=restore?file.files?.[0]:null;
        if(restore){
          requireThat(!!selected,badFile);
          validSize(selected.size);
        }
        clearPasswords();setBusy(true);
        snapshot=JSON.stringify(ctx.state);
        if(!restore){
          const bytes=await seal(ctx.state,pass,ctx.validState);
          if(!current())return;
          requireThat(stateUnchanged(),changed);
          const stamp=new Date(Date.now()+8*3600000).toISOString().slice(0,19).replace('T','-').replace(/:/g,'');
          ctx.download(`观澜-加密备份-${stamp}.glbak`,bytes,'application/octet-stream');
          ctx.closeModal();ctx.toast('已发起加密备份下载，请妥善保管文件和密码。');
          return;
        }
        const bytes=await selected.arrayBuffer();
        if(!current())return;
        const backup=await unseal(bytes,pass,ctx.validState);
        if(!current())return;
        requireThat(file.files?.[0]===selected&&stateUnchanged(),changed);
        panel.innerHTML=preview(ctx,backup);
        setBusy(false);
        pending=backup.state;fields.hidden=true;panel.hidden=false;back.hidden=false;
        password.required=false;file.required=false;
        button.textContent='确认替换账本';button.className='btn danger';button.type='button';button.disabled=true;
        const ack=byId('ack');
        ack.onchange=()=>{button.disabled=busy||!ack.checked;};
        button.onclick=()=>{
          if(!pending||busy||!ack.checked||!current())return;
          try{
            requireThat(stateUnchanged(),changed);
            checkState(pending,ctx.validState);
            busy=true;button.disabled=true;back.disabled=true;
            const saved=ctx.commit(pending,'已从加密备份恢复整个账本。');
            requireThat(saved!==false,'恢复未完成，请核对本机存储状态。');
            pending=null;
          }catch(e){
            busy=false;button.disabled=false;back.disabled=false;
            error.textContent=e instanceof BackupError?e.message:'未能写入本机账本，请核对存储状态。';
          }
        };
        panel.focus();
      }catch(e){
        if(!current())return;
        setBusy(false);clearPasswords();password.focus();
        error.textContent=e instanceof BackupError?e.message:restore?'读取备份失败，请检查文件后重试。':'未能生成加密备份，请重试。';
      }
    };
  }
  return {open,seal,unseal};
});
