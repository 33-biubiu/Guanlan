(function (root) {
  'use strict';
  const groups = [
    ['deposit','定期存款'], ['wealth','银行理财'], ['risk','风险投资'],
    ['forex','外汇'], ['insurance','保险'], ['liquid','流动资金']
  ];
  const skins = {
    sun: {
      sky:['#ffdb6d','#ffefbb','#fff3d7'], sea:'#f5ae28', wave:'#ef9425', sun:'#fff7d3',
      head:'#332813', sub:'#695124', panel:'#fffefa', text:'#2d2a23', muted:'#796d5c',
      grid:'#eee8da', track:'#f8edd6', line:'#bf7505', area:'rgba(255,199,56,.35)',
      colors:['#ffbe28','#ec8650','#4981bd','#8d84c8','#60af9c','#bc895e']
    },
    blue: {
      sky:['#345773','#234560','#102c46'], sea:'#527c98', wave:'#153e61', sun:'#ffe2a7',
      head:'#fffaf1', sub:'#d2e7f3', panel:'#193952', text:'#f5f9ff', muted:'#b9cfdd',
      grid:'#31536a', track:'#2c506c', line:'#ffd268', area:'rgba(255,207,112,.22)',
      colors:['#ffd06c','#ff9e79','#79bafb','#b8a7f3','#71d1b4','#ebb895']
    }
  };
  const ratioText = tenths => (tenths/10).toFixed(1) + '%';
  function ratios(state) {
    const summary = root.Engine.familySummary(state);
    const growth = root.WealthHistory.growth(state, new Date().toISOString(), summary.assets);
    const values = groups.map(([key]) => summary.categories.find(c=>c.id===key)?.value || 0);
    const sum = values.reduce((a,b)=>a+b,0);
    let shares = [];
    if (Number.isFinite(sum) && sum>0 && values.every(v=>v>=0)) {
      const exact = values.map(v=>v/sum*1000);
      shares = exact.map(Math.floor);
      const remaining = 1000-shares.reduce((a,b)=>a+b,0);
      const ranked = exact.map((x,i)=>({i,f:x-shares[i]})).sort((a,b)=>b.f-a.f);
      for(let i=0;i<remaining;i++) shares[ranked[i].i]++;
    }
    const saved = (state.wealthHistory||[]).slice(-12).map(r=>r.total);
    const start = saved.findIndex(v=>v>0);
    let trend = start>=0 ? saved.slice(start).map(v=>Math.round(v/saved[start]*1000)/10) : [];
    if (trend.length<2 || trend.some(v=>!Number.isFinite(v)||v<0)) trend=[];
    const target = Math.round(growth.goal*100);
    const progress = target>0 ?
      Math.min(1000,Math.floor(Math.max(0,Math.round(growth.net*100))*1000/target)) : null;
    return {shares,trend,progress};
  }

  function draw(canvas, data, {skin,principal,showTrend,showGoal}) {
    const c = canvas.getContext('2d',{alpha:false});
    if (!c) throw new Error('Canvas unavailable');
    const t = skins[skin] || skins.sun, tau = Math.PI*2;
    const {shares,trend,progress} = data;
    const withTrend = showTrend && trend.length>1;
    const withGoal = showGoal && progress!==null;
    const hasAllocation = !!shares.length;
    const synthetic = principal===10000 || principal===100000 ? principal : 0;
    const displayBase = synthetic===10000?'1 万':'10 万';
    const label = (text,x,y,size,color=t.text,weight=500,align='left',maxWidth=930) => {
      c.fillStyle=color;
      c.font=weight+' '+size+'px "PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
      c.textAlign=align; c.textBaseline='middle';
      c.fillText(text,x,y,maxWidth);
    };
    const box = (x,y,w,h,r,color) => {
      if(w<=0)return;
      r=Math.min(r,w/2,h/2);
      c.fillStyle=color; c.beginPath();
      c.moveTo(x+r,y); c.arcTo(x+w,y,x+w,y+h,r); c.arcTo(x+w,y+h,x,y+h,r);
      c.arcTo(x,y+h,x,y,r); c.arcTo(x,y,x+w,y,r); c.closePath(); c.fill();
    };
    const dot = (x,y,r,color) => {
      c.fillStyle=color; c.beginPath(); c.arc(x,y,r,0,tau); c.fill();
    };
    const gradient = c.createLinearGradient(0,0,0,1440);
    t.sky.forEach((color,i)=>gradient.addColorStop(i/2,color));
    c.fillStyle=gradient; c.fillRect(0,0,1080,1440);
    dot(858,154,90,t.sun);
    c.fillStyle=t.sea; c.beginPath(); c.moveTo(400,310);
    c.bezierCurveTo(610,253,656,112,869,177);
    c.bezierCurveTo(938,199,1009,183,1080,125); c.lineTo(1080,360); c.closePath(); c.fill();
    c.fillStyle=t.wave; c.beginPath(); c.moveTo(560,320);
    c.bezierCurveTo(844,250,888,104,1080,215); c.lineTo(1080,385); c.closePath(); c.fill();
    for(const [x,y,r] of [[695,90,17],[994,95,12],[739,42,7]]) {
      c.beginPath(); c.moveTo(x,y-r);
      c.quadraticCurveTo(x,y,x+r,y); c.quadraticCurveTo(x,y,x,y+r);
      c.quadraticCurveTo(x,y,x-r,y); c.quadraticCurveTo(x,y,x,y-r);
      c.fillStyle=t.sun; c.fill();
    }
    label('我的资产配置',74,111,66,t.head,700);
    label(synthetic&&hasAllocation?'虚拟本金 '+displayBase+' 元 · 按占比折算':'比例视图 · 隐藏实际金额',78,193,31,t.sub);
    box(52,260,976,1128,48,t.panel);

    function ring(x,y,r,stroke) {
      let angle=-Math.PI/2;
      const gap=shares.filter(v=>v>0).length>1 ? .021 : 0;
      shares.forEach((v,i)=>{
        if (!v) return;
        const arc=v/1000*tau, split=Math.min(arc*.24,gap);
        c.beginPath(); c.arc(x,y,r,angle+split/2,angle+arc-split/2);
        c.lineWidth=stroke; c.strokeStyle=t.colors[i]; c.stroke();
        angle+=arc;
      });
      label(synthetic?displayBase:'100%',x,y-17,r*.34,t.text,700,'center');
      label(synthetic?'虚拟本金':'合计占比',x,y+r*.22,r*.18,t.muted,500,'center');
    }
    function legend(i,x,right,y) {
      const v=shares[i];
      dot(x+10,y,10,t.colors[i]);
      label(groups[i][1],x+35,y,28,t.text,500);
      label(ratioText(v),right-(synthetic?151:0),y,29,t.text,600,'right',111);
      if(synthetic) label((v*(synthetic/1000)).toLocaleString('en-US'),right,y,27,t.muted,500,'right',137);
    }
    function divider(y) {box(106,y,868,2,1,t.grid);}
    label('资产分布',106,336,38,t.text,600);
    label(synthetic&&hasAllocation?'占比  /  虚拟金额（元）':'按类别汇总',974,336,27,t.muted,400,'right');
    if (!hasAllocation) {
      label('暂无可展示的资产占比',540,withTrend?540:690,34,t.muted,500,'center');
    } else if (withTrend) {
      ring(275,withGoal?550:630,withGoal?135:146,withGoal?48:50);
      shares.forEach((_,i)=>legend(i,485,974,(withGoal?408:435)+i*(withGoal?57:76)));
    } else {
      ring(540,withGoal?555:628,withGoal?140:189,withGoal?48:60);
      shares.forEach((_,i)=>{
        const col=i%2;
        legend(i,101+col*454,519+col*454,(withGoal?808:960)+Math.floor(i/2)*(withGoal?94:128));
      });
    }

    if (withTrend) {
      const top=withGoal?759:910, bottom=withGoal?1031:1215;
      divider(top);
      label('资产走势',106,top+62,38,t.text,600);
      label('起点 100   →   最近 '+trend.at(-1).toLocaleString('zh-CN',{minimumFractionDigits:1,maximumFractionDigits:1}),
        974,top+62,28,t.muted,500,'right',575);
      const min=Math.min(...trend),max=Math.max(...trend),height=bottom-top-130;
      const points=trend.map((v,i)=>[119+i*842/(trend.length-1),bottom-height*(max===min ? 0.5 : (v-min)/(max-min))]);
      for(const y of [bottom,bottom-height/2,bottom-height])box(119,y,842,2,1,t.grid);
      function trace(){
        c.beginPath();
        points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
      }
      const shade=c.createLinearGradient(0,bottom-height,0,bottom+10);
      shade.addColorStop(0,t.area); shade.addColorStop(1,'rgba(255,216,147,0)');
      trace(); c.lineTo(961,bottom+10); c.lineTo(119,bottom+10); c.closePath(); c.fillStyle=shade; c.fill();
      trace(); c.lineWidth=7; c.strokeStyle=t.line; c.lineJoin='round'; c.stroke();
      points.forEach(([x,y],i)=>{
        const last=i===points.length-1;
        dot(x,y,last?13:8,t.line); dot(x,y,last?6:3,t.panel);
      });
      label('按保存顺序归一化，含存取、转账及估值变动，非收益率。',106,bottom+64,26,t.muted,400,'left',864);
    }

    if (withGoal) {
      divider(withTrend?1152:1080);
      const y=withTrend?1220:1180;
      label('本年净储蓄目标进度',106,y,37,t.text,600);
      label(ratioText(progress),974,y,49,t.line,700,'right');
      const barY=y+(withTrend?52:64), w=868*progress/1000;
      box(106,barY,868,26,13,t.track);
      box(106,barY,w,26,13,t.colors[0]);
      label('净储蓄按新流入减去取用计算，进度最高显示 100%。',106,barY+67,26,t.muted,400,'left',864);
    }

    const alt = ['资产分布'];
    if(hasAllocation) shares.forEach((v,i)=>alt.push(groups[i][1]+ratioText(v)));
    else alt.push('暂缺');
    if(synthetic&&hasAllocation)alt.push('虚拟本金'+displayBase+'元');
    if(withTrend)alt.push('资产走势从100至'+trend.at(-1)+'，含存取、转账及估值变动，非收益率');
    if(withGoal)alt.push('净储蓄目标进度'+ratioText(progress));
    canvas.setAttribute('aria-label',alt.join('，'));
    return hasAllocation||withTrend||withGoal;
  }

  function pngFallback(canvas) {
    const {width:w,height:h}=canvas;
    if(!w||!h||w*h>4000000)throw Error('Invalid dimensions');
    const pixels=canvas.getContext('2d').getImageData(0,0,w,h).data;
    const be=n=>Uint8Array.of(n>>>24,n>>>16,n>>>8,n);
    const table=Uint32Array.from({length:256},(_,v)=>{
      for(let i=0;i<8;i++)v=(v>>>1)^((v&1)?0xedb88320:0);
      return v;
    });
    function chunk(name,bytes) {
      const tag=new TextEncoder().encode(name);
      let crc=0xffffffff;
      for(const part of [tag,bytes])for(let i=0;i<part.length;i++)crc=(crc>>>8)^table[(crc^part[i])&255];
      return [be(bytes.length),tag,bytes,be(~crc)];
    }
    const stride=w*4+1,size=stride*h;
    const z=new Uint8Array(2+size+5*Math.ceil(size/65535)+4);
    z.set([120,1]);let pos=2,a=1,b=0,p=0;
    for(let offset=0;offset<size;){
      const n=Math.min(65535,size-offset);
      z.set([offset+n===size?1:0,n,n>>>8,~n,(~n)>>>8],pos);pos+=5;
      for(let j=0;j<n;j++,offset++){
        const v=offset%stride===0?0:pixels[p++];
        z[pos++]=v;a=(a+v)%65521;b=(b+a)%65521;
      }
    }
    z.set(be((b<<16)|a),pos);
    const ihdr=Uint8Array.of(...be(w),...be(h),8,6,0,0,0);
    return new Blob([Uint8Array.of(137,80,78,71,13,10,26,10),...chunk('IHDR',ihdr),...chunk('IDAT',z),...chunk('IEND',new Uint8Array())],{type:'image/png'});
  }

  function open({state,modal,toast,download}) {
    const data=ratios(state);
    const option=(id,label,available,tip)=>`<label class="share-check"><input type="checkbox" id="${id}" ${available?'checked':'disabled'}>
      <span>${label}<small>${available?tip:id==='share-trend'?'至少需要两次可对比的资产记录。':'尚未设置本年攒钱目标。'}</small></span></label>`;
    modal('隐私分享卡',`<div class="share-layout">
      <div class="share-preview"><canvas id="share-canvas" role="img" width="1080" height="1440"></canvas></div>
      <div class="share-options" id="share-options">
        <fieldset><legend>卡片配色</legend><div class="share-themes">
          <label><input type="radio" name="share-skin" value="sun" checked><span><i></i>暖阳</span></label>
          <label><input type="radio" name="share-skin" value="blue"><span><i></i>深海</span></label>
        </div></fieldset>
        <label class="field"><span>资产配置</span><select class="select" id="share-principal" ${data.shares.length?'':'disabled'}>
          <option value="0">只显示占比</option><option value="10000">按虚拟本金 1 万元折算</option><option value="100000">按虚拟本金 10 万元折算</option>
        </select></label>
        <small>${data.shares.length?'占比保留一位小数，虚拟金额由占比换算。':'当前资产暂时无法计算有效占比。'}</small>
        ${option('share-trend','资产走势',data.trend.length,'取最近 12 次以内的记录，从首个正值开始。')}
        ${option('share-goal','本年净储蓄目标进度',data.progress!==null,'仅显示完成比例，最高为 100%。')}
        <div class="share-reminder"><strong>分享前请核对预览</strong><p>图片不含真实金额、姓名、账户或产品名。熟人仍可能认出走势，或用已知金额和占比推算总额。</p></div>
      </div></div>`,
      `<span class="share-status" id="share-status" role="status">仅在本机生成 · 1080 × 1440</span>
       <button class="btn secondary" data-action="close-modal" type="button">关闭</button>
       <button class="btn primary" id="share-download" type="button">保存 PNG</button>`,true);
    const find=id=>document.getElementById(id);
    const canvas=find('share-canvas'), options=find('share-options'), button=find('share-download');
    const status=find('share-status');
    function refresh(){
      try {
        const available=draw(canvas,data,{
          skin:options.querySelector('input[name="share-skin"]:checked').value,
          principal:Number(find('share-principal').value),
          showTrend:find('share-trend').checked, showGoal:find('share-goal').checked
        });
        button.disabled=!available;
        status.textContent=available?'仅在本机生成 · 1080 × 1440':'暂无可分享的内容';
      } catch (_) {
        button.disabled=true;
        status.textContent='预览生成失败，请尝试更新浏览器。';
      }
    }
    options.addEventListener('change',refresh);
    button.addEventListener('click',()=>{
      if(button.disabled)return;
      button.disabled=true;
      options.inert=true;
      function done(blob) {
        options.inert=false;
        button.disabled=false;
        if (!canvas.isConnected) return;
        try {
          if (!blob || !blob.size) blob=pngFallback(canvas);
          download('资产配置分享卡.png',blob,'image/png');
          toast('已发起 PNG 下载，图片仅保存在本机。');
        } catch (_) {
          toast('图片保存失败，请重试或换用其他浏览器。');
        }
      }
      try { canvas.toBlob(done,'image/png'); } catch (_) { done(null); }
    });
    refresh();
  }
  root.ShareCard=Object.freeze({open});
})(window);
