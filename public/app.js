const app=document.querySelector('#app');
const staff=location.pathname==='/staff';
let game=0,pax=1,queues=[],connected=false,receipt=null,busy=false;
const rm=n=>'RM '+n.toFixed(2);
function shell(){
  app.innerHTML=`<header><div class="brand"><span class="mark">Q</span>Game Queue</div><span id="live" class="live offline">连接中</span></header>`+(staff?`
  <h1>工作人员台</h1><p>管理各游戏叫号及扫码入口。</p>
  <div class="field">手机扫码网址</div><input id="base" type="url" value="${location.origin}" style="width:100%;padding:12px;border:1px solid #d8dce7;border-radius:10px">
  <p class="muted">使用手机可访问的服务器网址。局域网使用时请填写电脑的局域网地址。</p>
  <div id="staffgrid" class="staffgrid"></div><div id="error" class="error" role="alert"></div>
  <div class="foot"><a href="/">返回顾客页面</a></div>`:`
  <section class="hero"><div class="eyebrow">Live queue</div><h1>游戏排队</h1><p>实时查看叫号，选择游戏领取号码。</p></section>
  <section><h2>当前叫号</h2><div id="cards" class="cards"></div></section>
  <section class="panel"><h2>领取号码</h2><p>每人 RM 5.00</p>
  <div class="field">选择游戏</div><div class="games" id="games"></div>
  <div class="field">人数 · No. of pax</div><div class="stepper"><button id="minus" aria-label="减少人数">−</button><span id="pax"></span><button id="plus" aria-label="增加人数">+</button></div>
  <div class="total"><span>总金额</span><strong id="total"></strong></div>
  <button class="primary" id="take">领取 Ticket</button><div id="error" class="error" role="alert"></div><div id="receipt"></div></section>
  <div class="foot"><a href="/staff">工作人员台</a></div>`);
  if(staff){document.querySelector('#base').addEventListener('change',renderQueues)}
  else{
    document.querySelector('#minus').onclick=()=>{pax=Math.max(1,pax-1);renderForm()};
    document.querySelector('#plus').onclick=()=>{pax=Math.min(100,pax+1);renderForm()};
    document.querySelector('#take').onclick=take;
    renderForm();
  }
}
function renderForm(){
  document.querySelector('#games').innerHTML=[0,1,2].map(i=>`<button class="${game===i?'selected':''}" data-game="${i}" aria-pressed="${game===i}">Game ${i+1}</button>`).join('');
  document.querySelectorAll('[data-game]').forEach(b=>b.onclick=()=>{game=Number(b.dataset.game);renderForm()});
  document.querySelector('#pax').textContent=pax;
  document.querySelector('#total').textContent=rm(pax*5);
  document.querySelector('#minus').disabled=pax===1;
  document.querySelector('#plus').disabled=pax===100;
}
function renderQueues(){
  if(staff){
    const base=document.querySelector('#base').value.replace(/\/$/,'');
    document.querySelector('#staffgrid').innerHTML=queues.map((q,i)=>{
      const link=base+'/?game='+(i+1);
      return `<article class="staffrow"><div><div class="eyebrow">${q.name}</div><div class="number">${q.now||'—'}</div><p>等待中 ${q.waiting} 张票</p><button class="primary" data-next="${i}" ${!q.waiting&&!q.now?'disabled':''}>叫下一号</button></div><div><img class="qr" alt="${q.name} 扫码入口" src="/api/qr?text=${encodeURIComponent(link)}"><div class="muted">扫码取号</div></div></article>`;
    }).join('');
    document.querySelectorAll('[data-next]').forEach(b=>b.onclick=async()=>{
      b.disabled=true;
      try{await post('/api/next',{game:Number(b.dataset.next)});document.querySelector('#error').textContent=''}
      catch(e){document.querySelector('#error').textContent=e.message;b.disabled=false}
    });
  }else{
    document.querySelector('#cards').innerHTML=queues.map(q=>`<article class="queue"><div class="eyebrow">${q.name}</div><strong>${q.now||'—'}</strong><div class="muted">等待 ${q.waiting} 张票</div></article>`).join('');
  }
}
async function post(url,body){
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await r.json();if(!r.ok)throw Error(data.error||'操作失败');return data;
}
async function take(){
  if(busy)return;busy=true;
  const b=document.querySelector('#take');b.disabled=true;
  try{
    receipt=await post('/api/tickets',{game,pax});
    document.querySelector('#error').textContent='';
    document.querySelector('#receipt').innerHTML=`<div class="ticket"><div class="eyebrow">取号成功</div><div class="number">${receipt.number}</div><p>Game ${receipt.number[1]} · ${receipt.pax} 人 · ${rm(receipt.total)}</p><div class="muted">请保留此号码，留意当前叫号。</div></div>`;
  }catch(e){document.querySelector('#error').textContent=e.message}
  finally{busy=false;b.disabled=false}
}
const selected=Number(new URLSearchParams(location.search).get('game'));
if(selected>=1&&selected<=3&&Number.isInteger(selected))game=selected-1;
shell();
const stream=new EventSource('/events');
stream.onmessage=e=>{queues=JSON.parse(e.data);connected=true;const el=document.querySelector('#live');el.textContent='● 实时连接';el.className='live';renderQueues()};
stream.onerror=()=>{connected=false;const el=document.querySelector('#live');el.textContent='重新连接中';el.className='live offline'};
