import {qrSvg} from './qr.js';
const app=document.querySelector('#app');
const staff=location.pathname.endsWith('/staff.html');
if(staff)document.body.classList.add('staff-page');
const gameNames=['Mario Kart','Sports','Pico Park','Rabbids'];
const gameImages=['mario-kart.png','sports.png','pico-park.png','rabbids.png'];
let game=0,pax=1,queues=[],connected=false,receipt=null,busy=false,couponRate=5,rulesAccepted=false,ruleLang='en';
const boothChoices=[1,2,3],selectedBooths={},selectedTVGames={};
const rm=n=>n+' coupons';
function shell(){
  app.innerHTML=`<header><div class="brand"><img class="brand-logo" src="./images/agape-logo.png?v=22" alt="Agape">Christmas Carnival</div><span id="live" class="live offline">Connecting</span></header>`+(staff?`
  <h1>Staff dashboard</h1><p>Manage live game queues.</p>
  <section class="panel"><h2>Completed totals</h2><div id="stafftotals" class="totalsgrid"></div><p class="muted">Based on completed tickets. The coupon rate for new tickets can be changed in Gift & coupon settings.</p></section>
  <section class="panel"><h2>Gift vouchers</h2><div id="giftTotals" class="totalsgrid"></div><div id="giftInventory"></div><p><a href="./gift-counter.html">Open gift counter</a> · <a href="./gift-inventory-manager.html?v=2">Gift &amp; coupon settings</a></p></section><div class="staffLayout"><aside class="panel staffTVPanel"><h2>TV stations</h2><div id="boothStatus" class="boothStatus"></div></aside><div id="staffgrid" class="staffgrid"></div></div><div id="error" class="error" role="alert"></div>
  <section class="panel"><h2>Activity report</h2><p class="muted">All recorded tickets since the last reset. Coupons count completed tickets only.</p><div id="report" class="reportwrap"></div><button id="exportReport">Download CSV</button></section>
  <section class="panel"><h2>Queue reset</h2><p>Clear all game tickets and completed totals, and invalidate all gift vouchers. Remaining gift stock is kept. This cannot be undone.</p><button id="resetOpen" class="cancel">Reset all queues</button></section>
  <dialog id="resetDialog"><form id="resetForm"><h2>Confirm reset</h2><p>Enter the reset password to permanently clear queues and totals, and invalidate all gift vouchers.</p><label for="resetPassword">Password</label><input id="resetPassword" type="password" required autocomplete="off"><p id="resetError" class="error" role="alert"></p><div class="dialogActions"><button type="button" id="resetClose">Cancel</button><button class="primary" type="submit">Confirm reset</button></div></form></dialog>
  <div class="foot"><a href="./">Customer page</a></div>`:`
  <section class="hero"><div class="eyebrow">Live queue</div><h1>Switch To Joy</h1><p>Join the queue now to secure your spot!</p></section>
  <section><h2>Now calling</h2><div id="cards" class="cards"></div></section>
  <section class="panel" id="savedGifts" hidden><h2>My gift vouchers</h2><div id="savedGiftList"></div><button class="clearRedeemed" id="clearSavedRedeemed" type="button" hidden>Clear redeemed vouchers</button></section><section class="panel playerRulesPanel" id="playerRulesPanel"><div class="rulesHeading"><div><h2>Player rules</h2><p>Read these before joining the queue.</p></div><div class="ruleLanguages" role="group" aria-label="Rules language"><button type="button" data-rule-lang="en" aria-pressed="true">English</button><button type="button" data-rule-lang="zh" aria-pressed="false">中文</button></div></div><ol id="playerRulesList" class="playerRules"></ol><label class="rulesAgreement"><input id="rulesAgree" type="checkbox"><span id="rulesAgreementText">I have read and agree to the rules above.</span></label></section><section class="panel" id="ticketForm"><h2>Get a ticket</h2><p id="couponRateLabel">5 coupons per person</p>
  <div class="field">Choose a game</div><div class="games" id="games"></div>
  <div class="field">Number of players (max 4)</div><div class="stepper"><button id="minus" aria-label="Decrease players">−</button><span id="pax"></span><button id="plus" aria-label="Increase players">+</button></div>
  <p class="warning">⚠ Once your number is called, you have 5 minutes to proceed to the game.</p>
  <div class="total"><span>Total coupons</span><strong id="total"></strong></div>
  <button class="primary" id="take" disabled>Get ticket</button><div id="error" class="error" role="alert"></div></section><div id="receipt" hidden></div>
  `);
  if(staff){
    document.querySelector('#exportReport').onclick=exportReport;
    const dialog=document.querySelector('#resetDialog'),form=document.querySelector('#resetForm');
    document.querySelector('#resetOpen').onclick=()=>{form.reset();document.querySelector('#resetError').textContent='';dialog.showModal()};
    document.querySelector('#resetClose').onclick=()=>dialog.close();
    form.onsubmit=async e=>{
      e.preventDefault();
      const submit=form.querySelector('[type="submit"]');submit.disabled=true;
      try{await post('/api/reset',{password:document.querySelector('#resetPassword').value});dialog.close();form.reset()}
      catch(err){document.querySelector('#resetError').textContent=err.message}
      finally{submit.disabled=false}
    };
  }
  if(!staff){
    renderPlayerRules();
    document.querySelectorAll('[data-rule-lang]').forEach(button=>button.onclick=()=>{ruleLang=button.dataset.ruleLang;renderPlayerRules()});
    document.querySelector('#rulesAgree').onchange=event=>{rulesAccepted=event.target.checked;document.querySelector('#take').disabled=!rulesAccepted||busy};
    document.querySelector('#minus').onclick=()=>{pax=Math.max(1,pax-1);renderForm()};
    document.querySelector('#plus').onclick=()=>{pax=Math.min(4,pax+1);renderForm()};
    document.querySelector('#take').onclick=take;
    document.querySelector('#clearSavedRedeemed').onclick=clearRedeemedVouchers;
    renderForm();
    renderSavedGifts();
    refreshSavedGiftStatus();
  }
}
const playerRules={
  en:[
    ['Coupons','The cost is {rate} coupons per player. The total depends on the number of players in your group.'],
    ['Watch your phone','Keep your phone nearby while you wait. Your ticket status will update when a staff member calls your number.'],
    ['Proceed within 5 minutes','When your number is called, go to your assigned TV within 5 minutes. Late arrivals may be skipped.'],
    ['Wait for staff','Start playing only when your number is called. Please follow the game master\'s instructions.'],
    ['Game duration','Each session lasts about 5 minutes. Please stop playing when a staff member asks so the next group can play.'],
    ['Care for equipment','Please handle the console and controllers with care. Tell a staff member right away if anything is not working.'],
    ['Gift vouchers','After your game, each player receives one gift voucher. Each voucher can be redeemed once at the gift counter.'],
    ['Prize wheel','Verify your voucher at the counter before spinning. The pointer shows your result. “No Gift” means you do not receive a prize.'],
    ['Prize availability','Your chances of receiving each prize depend on the remaining stock. Prizes are limited and available while stocks last.']
  ],
  zh:[
    ['Coupons 费用','每位玩家参加需要 {rate} 张 coupons。总数按组内人数计算。'],
    ['留意手机','排队时请留意手机；号码被叫到后，手机上的状态会更新。'],
    ['5 分钟内到场','号码被叫到后，请在 5 分钟内前往指定 TV；迟到可能会被跳过。'],
    ['等候工作人员叫号','请等工作人员叫号后再开始游戏，并遵从 Game Master 的指示。'],
    ['游戏时间','每局约 5 分钟。请在工作人员提醒时结束，让下一组玩家接着玩。'],
    ['爱惜设备','请小心使用游戏主机和控制器；设备有问题请马上告诉工作人员。'],
    ['礼品券','游戏完成后，每位玩家可获得一张礼品券。每张券只能在礼品柜台兑换一次。'],
    ['礼品轮盘','请先到柜台验证礼品券，再由玩家转动轮盘。轮盘停止时箭头指向的内容就是结果；“No Gift”代表本次没有礼物。'],
    ['礼品数量','抽到各项礼品的机会会随剩余库存变化。礼品数量有限，送完即止。']
  ]
};
function renderPlayerRules(){
  const list=document.querySelector('#playerRulesList');
  if(!list)return;
  document.querySelectorAll('[data-rule-lang]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.ruleLang===ruleLang)));
  const agreement=document.querySelector('#rulesAgreementText');
  agreement.textContent=ruleLang==='zh'?'我已阅读并同意以上规则。':'I have read and agree to the rules above.';
  list.replaceChildren(...playerRules[ruleLang].map(([title,copy],index)=>{
    const item=document.createElement('li'),heading=document.createElement('strong'),body=document.createElement('span');
    heading.textContent=title;body.textContent=copy.replace('{rate}',String(couponRate));item.append(heading,body);return item;
  }));
}
function renderForm(){
  document.querySelector('#games').innerHTML=[0,1,2,3].map(i=>`<button class="${game===i?'selected':''}" data-game="${i}" aria-pressed="${game===i}"><img src="./images/${gameImages[i]}?v=22" alt=""><span>${gameNames[i]}</span></button>`).join('');
  document.querySelectorAll('[data-game]').forEach(b=>b.onclick=()=>{game=Number(b.dataset.game);renderForm()});
  document.querySelector('#pax').textContent=pax;
  document.querySelector('#couponRateLabel').textContent=rm(couponRate)+' per person';
  document.querySelector('#total').textContent=rm(pax*couponRate);
  document.querySelector('#minus').disabled=pax===1;
  document.querySelector('#plus').disabled=pax===4;
  document.querySelector('#take').disabled=!rulesAccepted||busy;
}
async function refreshGiftTotals(){
  try {
    const r=await queueFetch('/api/gift/summary');
    if(!r.ok)return;
    const d=await r.json();
    document.querySelector('#giftTotals').innerHTML=[
      ['Issued',d.issued],['Redeemed',d.redeemed],['Available',d.available]
    ].map(([label,value])=>`<div class="queue"><div class="muted">${label}</div><strong>${Number(value)}</strong></div>`).join('');
    const inventory=document.querySelector('#giftInventory');
    if(Array.isArray(d.inventory)){
      const heading=document.createElement('h3');heading.textContent='Prize inventory';
      const rows=d.inventory.map(item=>{
        const row=document.createElement('p');
        row.textContent=item.name+' · '+item.stock+' remaining'+(item.enabled?'':' · Disabled');
        return row;
      });
      inventory.replaceChildren(heading,...rows);
    }
  }catch{}
}
function savedGifts(){
  try{return JSON.parse(localStorage.getItem('switchToJoyGifts')||'{}')}catch{return {}}
}
function clearedGiftCodes(){
  try{return JSON.parse(localStorage.getItem('switchToJoyClearedGifts')||'{}')}catch{return {}}
}
function visibleGifts(gifts){
  const cleared=clearedGiftCodes();
  return gifts.filter(gift=>!gift.redeemedAt||cleared[gift.code]!==gift.redeemedAt);
}
function clearRedeemedVouchers(){
  if(!confirm('Clear all redeemed gift vouchers from this device? Unused vouchers and redemption records will be kept.'))return;
  const history=savedGifts();
  const cleared=clearedGiftCodes();
  const all=[...Object.values(history).flat(),...(receipt?.gifts||[])];
  for(const gift of all){
    if(gift.redeemedAt)cleared[gift.code]=gift.redeemedAt;
  }
  localStorage.setItem('switchToJoyClearedGifts',JSON.stringify(cleared));
  for(const key of Object.keys(history)){
    history[key]=visibleGifts(history[key]);
    if(!history[key].length)delete history[key];
  }
  localStorage.setItem('switchToJoyGifts',JSON.stringify(history));
  const dialog=document.querySelector('#giftQRDialog');
  if(dialog?.open&&cleared[dialog.dataset.giftCode])dialog.close();
  renderSavedGifts();
  updateCountdown();
}
function rememberGifts(ticket){
  if(ticket.status!=='completed'||!ticket.gifts?.length)return;
  const history=savedGifts();
  const key=ticket.number+'|'+ticket.created;
  const gifts=visibleGifts(ticket.gifts);
  if(gifts.length)history[key]=gifts;
  else delete history[key];
  localStorage.setItem('switchToJoyGifts',JSON.stringify(history));
  renderSavedGifts();
}
function showGiftQR(gift,source){
  let dialog=document.querySelector('#giftQRDialog');
  if(!dialog){
    dialog=document.createElement('dialog');
    dialog.id='giftQRDialog';
    dialog.className='giftQRDialog';
    dialog.setAttribute('aria-labelledby','giftQRTitle');
    dialog.innerHTML='<h2 id="giftQRTitle">Gift voucher</h2><img class="giftQRLarge" alt=""><strong class="giftQRCode"></strong><p>Show this QR code at the gift counter.</p><button type="button" class="primary">Close</button>';
    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.addEventListener('click',event=>{
      if(event.target===dialog && (event.clientX<dialog.getBoundingClientRect().left ||
        event.clientX>dialog.getBoundingClientRect().right || event.clientY<dialog.getBoundingClientRect().top ||
        event.clientY>dialog.getBoundingClientRect().bottom))dialog.close();
    });
    document.body.append(dialog);
  }
  dialog.querySelector('h2').textContent='Gift voucher';
  dialog.querySelector('p').textContent='Show this QR code at the gift counter.';
  dialog.querySelector('img').hidden=false;
  dialog.querySelector('img').src=source;
  dialog.querySelector('img').alt='QR code for '+gift.code;
  dialog.querySelector('.giftQRCode').textContent=gift.code;
  dialog.dataset.giftCode=gift.code;
  if(!dialog.open)dialog.showModal();
}
const revealedGiftTimes=new Set();
function giftResultReady(gift){
  return !gift.redeemedAt||revealedGiftTimes.has(gift.redeemedAt)||Date.now()-Date.parse(gift.redeemedAt)>=5500;
}
function giftList(element,gifts){
  const dialog=document.querySelector('#giftQRDialog');
  if(dialog?.open&&gifts.some(gift=>gift.code===dialog.dataset.giftCode&&gift.redeemedAt)){
    dialog.querySelector('img').hidden=true;
    dialog.querySelector('h2').textContent='Redeemed';
    dialog.querySelector('p').textContent='This gift voucher has been redeemed.';
  }
  const signature=JSON.stringify(gifts.map(gift=>[gift,giftResultReady(gift)]));
  if(element.dataset.gifts===signature)return;
  element.dataset.gifts=signature;
  element.replaceChildren();
  for(const gift of gifts){
    const row=document.createElement('div');
    row.className='giftRow';
    const code=document.createElement('strong');
    code.textContent=gift.code;
    const label=document.createElement('span');
    label.textContent=gift.redeemedAt?(giftResultReady(gift)?('Redeemed'+(gift.giftName?' · '+gift.giftName:'')):'Revealing your gift…'):'Show at gift counter';
    if(!gift.redeemedAt && /^GIFT-(?:[A-Z0-9]{5}|[A-F0-9]{12})$/.test(gift.code)){
      const qr=document.createElement('img');
      qr.className='giftQR';
      qr.alt='Scan gift voucher '+gift.code;
      const url='https://joash89.github.io/SwitchToJoy/gift-counter.html?code='+gift.code;
      qr.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(qrSvg(url));
      const enlarge=document.createElement('button');
      enlarge.type='button';
      enlarge.className='giftQRButton';
      enlarge.setAttribute('aria-label','Enlarge QR code for '+gift.code);
      const hint=document.createElement('span');
      hint.textContent='Tap to enlarge';
      enlarge.append(qr,hint);
      enlarge.onclick=()=>showGiftQR(gift,qr.src);
      row.append(enlarge);
    }
    row.append(code,label);
    element.append(row);
  }
}
let giftRefreshing=false,giftRefreshAgain=false;
async function refreshSavedGiftStatus(){
  if(staff||document.hidden)return;
  if(giftRefreshing){giftRefreshAgain=true;return}
  giftRefreshing=true;
  try{
    const homeVisible=!document.querySelector('#savedGifts').hidden;
    const currentGifts=receipt?.status==='completed'?receipt.gifts||[]:[];
    const history=homeVisible?Object.values(savedGifts()).flat():[];
    const pending=new Map([...history,...currentGifts].filter(gift=>!gift.redeemedAt).map(gift=>[gift.code,gift]));
    // Only ask for unredeemed vouchers on a visible page.
    for(const gift of pending.values()){
      try{
        const response=await queueFetch('/api/gift/check',{method:'POST',body:JSON.stringify({code:gift.code})});
        if(response.status===404){
          const current=savedGifts();
          for(const key of Object.keys(current)){
            current[key]=current[key].filter(item=>item.code!==gift.code);
            if(!current[key].length)delete current[key];
          }
          localStorage.setItem('switchToJoyGifts',JSON.stringify(current));
          if(receipt?.gifts)receipt.gifts=receipt.gifts.filter(item=>item.code!==gift.code);
          renderSavedGifts();
          continue;
        }
        if(!response.ok)continue;
        const latest=await response.json();
        if(!latest.redeemedAt)continue;
        const current=savedGifts();
        for(const list of Object.values(current)){
          const match=list.find(item=>item.code===gift.code);
          if(match){match.redeemedAt=latest.redeemedAt;match.giftName=latest.giftName||match.giftName;}
        }
        localStorage.setItem('switchToJoyGifts',JSON.stringify(current));
        const match=receipt?.gifts?.find(item=>item.code===gift.code);
        if(match){
          match.redeemedAt=latest.redeemedAt;
          match.giftName=latest.giftName||match.giftName;
          localStorage.setItem('switchToJoyTicket',JSON.stringify(receipt));
        }
        updateCountdown();
        renderSavedGifts();
      }catch{}
    }
  }finally{
    giftRefreshing=false;
    if(giftRefreshAgain){
      giftRefreshAgain=false;
      refreshSavedGiftStatus();
    }
  }
}
function renderSavedGifts(){
  const panel=document.querySelector('#savedGifts');
  if(!panel)return;
  const gifts=visibleGifts(Object.values(savedGifts()).flat());
  document.querySelector('#clearSavedRedeemed').hidden=!gifts.some(gift=>gift.redeemedAt&&giftResultReady(gift));
  panel.hidden=!gifts.length||!!receipt&&!document.querySelector('#receipt').hidden;
  giftList(document.querySelector('#savedGiftList'),gifts);
}
function updateStaffCountdown(){
  if(!staff)return;
  document.querySelectorAll('.arrivalCountdown').forEach(timer=>{
    const calledAt=Date.parse(timer.dataset.calledAt);
    if(!Number.isFinite(calledAt)){timer.textContent='';return}
    const seconds=Math.max(0,Math.ceil((calledAt+300000-Date.now())/1000));
    const time=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
    timer.classList.toggle('urgent',seconds<=60);
    timer.textContent='Time remaining '+time;
  });
}
function renderQueues(){
  if(staff){
    refreshGiftTotals();
    const coupons=queues.reduce((sum,q)=>sum+q.earnedCoupons,0);
    const paxTotal=queues.reduce((sum,q)=>sum+q.completedPax,0);
    document.querySelector('#stafftotals').innerHTML=`<div class="queue"><div class="muted">Total coupons earned</div><strong>${coupons}</strong></div><div class="queue"><div class="muted">Total pax</div><strong>${paxTotal}</strong></div>`;
    const activeTickets=queues.flatMap((q,game)=>(q.called||[]).map(t=>({...t,game,gameName:q.name})));
    const used=new Set(activeTickets.map(t=>Number(t.booth)).filter(Boolean));
    const free=boothChoices.filter(b=>!used.has(b));
    document.querySelector('#boothStatus').innerHTML=boothChoices.map(b=>{
      const current=activeTickets.find(t=>Number(t.booth)===b);
      if(current)return `<div class="boothStation"><span class="boothChip busy">TV ${b} · ${current.status==='in-game'?'In Game':'In use'}</span><strong>${current.number}</strong><span class="muted">${current.gameName}</span></div>`;
      const waitingGames=queues.map((q,game)=>({q,game})).filter(x=>x.q.waiting>0);
      const selected=waitingGames.some(x=>x.game===selectedTVGames[b])?selectedTVGames[b]:waitingGames[0]?.game;
      return `<div class="boothStation"><span class="boothChip free">TV ${b} · Available</span><select data-tv-game="${b}" ${!waitingGames.length?'disabled':''}>${waitingGames.length?waitingGames.map(x=>`<option value="${x.game}" ${x.game===selected?'selected':''}>${x.q.name} · ${x.q.waiting} waiting</option>`).join(''):'<option>No waiting games</option>'}</select><button class="primary" data-call-tv="${b}" ${!waitingGames.length?'disabled':''}>Call next to TV ${b}</button></div>`;
    }).join('');
    document.querySelectorAll('[data-tv-game]').forEach(select=>select.onchange=()=>{selectedTVGames[select.dataset.tvGame]=Number(select.value)});
    document.querySelectorAll('[data-call-tv]').forEach(button=>button.onclick=async()=>{
      const booth=Number(button.dataset.callTv),select=document.querySelector(`[data-tv-game="${booth}"]`);
      if(!select)return;
      button.disabled=true;
      try{await post('/api/next',{game:Number(select.value),booth});document.querySelector('#error').textContent=''}
      catch(e){document.querySelector('#error').textContent=e.message;button.disabled=false}
    });
    document.querySelector('#staffgrid').innerHTML=queues.map((q,i)=>{
      const called=(q.called||[]).map(t=>{
        const playing=t.status==='in-game';
        const actionAttrs=`data-game-index="${i}" data-number="${t.number}"`;
        return `<div class="calledBooth"><div class="calledNumberRow"><div class="number">${t.number}</div>${playing?'':`<button class="speakCall" type="button" data-speak-call="${t.number}" data-speak-booth="${t.booth||''}" aria-label="Play call for ${t.number}">🔊 Play call</button>`}</div><p class="boothLabel">${t.booth?'TV '+t.booth:'TV unassigned'}</p><div class="arrivalInfo"><span class="gameStatus ${playing?'playing':'called'}">${playing?'In Game':'Waiting for arrival'}</span>${playing?'':`<span class="arrivalCountdown" data-called-at="${t.calledAt||''}"></span>`}</div><div class="dialogActions gameActions">${playing?'':`<button class="startGame" data-resolve="in-game" ${actionAttrs}>Start Game</button>`}<button class="primary" data-resolve="completed" ${actionAttrs}>Complete</button>${playing?'':`<button class="cancel" data-resolve="no-show" ${actionAttrs}>No show</button>`}</div></div>`;
      }).join('');
      const selected=free.includes(selectedBooths[i])?selectedBooths[i]:free[0];
      return `<article class="staffrow ${q.waiting>0?'has-waiting':'no-waiting'}"><div class="staffgame"><img class="gameicon" src="./images/${gameImages[i]}?v=22" alt=""><div><div class="eyebrow">${q.name}</div><div class="availability">${q.waiting>0?'● Ready to call':'No tickets waiting'}</div></div></div><div class="staffdetails">${called}<p>Waiting ${q.waiting} tickets</p><p class="muted">Completed: ${q.completedPax} pax · ${q.earnedCoupons} coupons</p><label class="boothSelect">Assign TV<select data-booth="${i}" ${!free.length?'disabled':''}>${free.length?free.map(b=>`<option value="${b}" ${b===selected?'selected':''}>TV ${b}</option>`).join(''):'<option>All TVs in use</option>'}</select></label><button class="primary" data-next="${i}" ${!q.waiting||!free.length?'disabled':''}>Call next</button></div></article>`;
    }).join('');
    updateStaffCountdown();
    document.querySelectorAll('[data-booth]').forEach(select=>select.onchange=()=>{selectedBooths[select.dataset.booth]=Number(select.value)});
    document.querySelectorAll('[data-speak-call]').forEach(button=>button.onclick=()=>{
      if(!('speechSynthesis' in window)||!('SpeechSynthesisUtterance' in window)){
        document.querySelector('#error').textContent='Voice calling is not supported by this browser.';
        return;
      }
      const number=button.dataset.speakCall;
      const spokenNumber=number.replace(/^G([1-4])-([0-9]+)$/,(_,gameNumber,digits)=>`G ${gameNumber}, ${digits.split('').join(' ')}`);
      const destination=button.dataset.speakBooth?`Please proceed to TV ${button.dataset.speakBooth}.`:'Please proceed to the game area.';
      const announcement=new SpeechSynthesisUtterance(`Now calling ${spokenNumber}. ${destination}`);
      announcement.lang='en-GB';
      announcement.rate=0.9;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(announcement);
      document.querySelector('#error').textContent='';
    });
    document.querySelector('#report').innerHTML='<table><thead><tr><th>Game</th><th>Issued</th><th>Completed</th><th>Pax</th><th>Coupons</th><th>No show</th><th>Canceled</th></tr></thead><tbody>'+queues.map(q=>`<tr><td>${q.name}</td><td>${q.issued}</td><td>${q.completed}</td><td>${q.completedPax}</td><td>${q.earnedCoupons}</td><td>${q.noShows}</td><td>${q.canceled}</td></tr>`).join('')+'</tbody></table>';
    document.querySelectorAll('[data-resolve]').forEach(b=>b.onclick=async()=>{
      b.disabled=true;
      try{await post('/api/resolve',{game:Number(b.dataset.gameIndex),number:b.dataset.number,outcome:b.dataset.resolve});document.querySelector('#error').textContent=''}
      catch(e){document.querySelector('#error').textContent=e.message;b.disabled=false}
    });
    document.querySelectorAll('[data-next]').forEach(b=>b.onclick=async()=>{
      b.disabled=true;
      try{await post('/api/next',{game:Number(b.dataset.next),booth:Number(document.querySelectorAll('[data-booth]')[Number(b.dataset.next)].value)});document.querySelector('#error').textContent=''}
      catch(e){document.querySelector('#error').textContent=e.message;b.disabled=false}
    });
  }else{
    document.querySelector('#cards').innerHTML=queues.map((q,i)=>`<article class="queue"><div class="queueheading"><img src="./images/${gameImages[i]}?v=22" alt=""><div class="eyebrow">${q.name}</div></div><div class="calledList">${q.called?.length?q.called.map(t=>`<div><strong>${t.number}</strong><span class="boothLabel">${t.booth?'TV '+t.booth:'TV unassigned'}</span>${t.status==='in-game'?'<span class="gameStatus playing">In Game</span>':''}</div>`).join(''):'<strong>—</strong>'}</div><div class="muted">Waiting ${q.waiting} tickets</div></article>`).join('');
  }
}
function exportReport(){
  const rows=[['Game','Issued','Completed','Pax','Coupons','No show','Canceled'],...queues.map(q=>[q.name,q.issued,q.completed,q.completedPax,q.earnedCoupons,q.noShows,q.canceled])];
  const csv=rows.map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));
  const a=document.createElement('a');a.href=url;a.download='christmas-carnival-report.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function post(url,body){
  const r=await queueFetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await r.json();if(!r.ok)throw Error(data.error||'Unable to complete request');return data;
}
async function take(){
  if(busy||!rulesAccepted)return;busy=true;
  const b=document.querySelector('#take');b.disabled=true;
  try{
    receipt=await post('/api/tickets',{game,pax});
    localStorage.setItem('switchToJoyTicket',JSON.stringify(receipt));
    showReceipt();refreshTicket();
  }catch(e){document.querySelector('#error').textContent=e.message}
  finally{busy=false;b.disabled=false}
}
function showReceipt(){
  if(!receipt||staff)return;
  const panel=document.querySelector('#receipt');
  document.querySelector('#ticketForm').hidden=true;
  document.querySelector('.hero').hidden=true;
  document.querySelector('header').after(panel);
  panel.hidden=false;
  document.querySelector('#savedGifts').hidden=true;
  panel.innerHTML=`<section class="ticket issued"><div class="eyebrow">Ticket issued</div><div class="ticketNumberRow"><img class="ticketGameIcon" src="./images/${gameImages[Number(receipt.number[1])-1]}?v=22" alt=""><div class="number">${receipt.number}</div></div><p>${gameNames[Number(receipt.number[1])-1]} · ${receipt.pax} players · ${rm(receipt.total)}</p><div id="ticketBooth" class="boothLabel" hidden></div><div id="groupsAhead" class="ahead"></div><div id="ticketStatus" class="muted" aria-live="polite"></div><div id="countdown" class="countdown"></div><button id="viewRules" class="rulesLink" type="button">Read player rules</button><section id="ticketGifts" hidden><h2>Your gift vouchers</h2><p>One fixed gift per player. Show each code at the gift counter.</p><div id="ticketGiftList"></div><button class="clearRedeemed" id="clearTicketRedeemed" type="button" hidden>Clear redeemed vouchers</button></section><button id="cancelTicket" class="cancel">Cancel ticket</button><div id="cancelError" class="error" role="alert"></div><button id="newTicket" class="primary" hidden>Get a new ticket</button><div class="foot"><a id="homeLink" href="./?home=1">Back to home</a></div></section>`;
  document.querySelector('#viewRules').onclick=()=>{
    const rules=document.querySelector('#playerRulesPanel');
    rules.scrollIntoView({behavior:'smooth',block:'center'});
    rules.classList.add('rulesHighlight');
    setTimeout(()=>rules.classList.remove('rulesHighlight'),1600);
  };
  document.querySelector('#clearTicketRedeemed').onclick=clearRedeemedVouchers;
  document.querySelector('#homeLink').onclick=()=>{
    if(!['waiting','called','in-game'].includes(receipt.status))localStorage.removeItem('switchToJoyTicket');
  };
  document.querySelector('#cancelTicket').onclick=async()=>{
    if(!confirm('Cancel this ticket? You will lose your place in the queue.'))return;
    const button=document.querySelector('#cancelTicket');button.disabled=true;
    try{
      const response=await queueFetch('/api/tickets/'+receipt.number+'/cancel?created='+encodeURIComponent(receipt.created),{method:'POST'});
      const ticket=await response.json();
      if(!response.ok)throw Error(ticket.error||'Unable to cancel ticket');
      receipt=ticket;localStorage.setItem('switchToJoyTicket',JSON.stringify(ticket));updateCountdown();
    }catch(e){document.querySelector('#cancelError').textContent=e.message;button.disabled=false;refreshTicket()}
  };
  document.querySelector('#newTicket').onclick=()=>{
    receipt=null;localStorage.removeItem('switchToJoyTicket');panel.hidden=true;panel.innerHTML='';
    document.querySelector('#ticketForm').hidden=false;document.querySelector('.hero').hidden=false;
    document.querySelector('#cards').parentElement.hidden=false;
    renderSavedGifts();
    refreshSavedGiftStatus();
  };
  updateCountdown();
}
function showHomeResume(){
  if(!receipt)return;
  document.querySelector('#ticketForm').hidden=true;
  const banner=document.createElement('section');
  banner.id='resumeBanner';banner.className='panel';
  banner.innerHTML=`<h2>Your saved ticket</h2><p>Ticket ${receipt.number}</p><button class="primary" id="resumeTicket">Resume my ticket</button>`;
  document.querySelector('.hero').after(banner);
  document.querySelector('#resumeTicket').onclick=()=>{
    banner.remove();history.replaceState(null,'','./');showReceipt();refreshTicket();
  };
}
function updateCountdown(){
  if(!receipt||staff)return;
  const status=document.querySelector('#ticketStatus'), timer=document.querySelector('#countdown');
  if(!status||!timer)return;
  const card=document.querySelector('.issued');
  card.dataset.state=receipt.status;
  const booth=document.querySelector('#ticketBooth');
  booth.hidden=!['called','in-game'].includes(receipt.status)||!receipt.booth;
  booth.textContent=booth.hidden?'':(receipt.status==='in-game'?'Playing at TV ':'Proceed to TV ')+receipt.booth;
  const ahead=document.querySelector('#groupsAhead');
  ahead.textContent=receipt.status==='waiting'&&Number.isInteger(receipt.groupsAhead)?`Groups ahead: ${receipt.groupsAhead}`:'';
  ahead.hidden=!ahead.textContent;
  document.querySelector('#cancelTicket').hidden=!['waiting','called'].includes(receipt.status);
  if(receipt.status==='missing'){
    document.querySelector('#newTicket').hidden=false;status.textContent='This ticket could not be found. Return home to get a new ticket.';timer.textContent='';return;
  }
  if(receipt.status==='canceled'){
    document.querySelector('#newTicket').hidden=false;status.textContent='Ticket canceled. You have left the queue.';timer.textContent='';return;
  }
  if(receipt.status==='waiting'){status.textContent='Waiting for your number to be called. Your 5-minute timer will start when you are called.';timer.textContent='';return}
  if(receipt.status==='expired'){document.querySelector('#newTicket').hidden=false;status.textContent='Ticket expired. Please get a new ticket.';timer.textContent='00:00';return}
  if(receipt.status==='no-show'){document.querySelector('#newTicket').hidden=false;status.textContent='Ticket marked as no show.';timer.textContent='';return}
  if(receipt.status==='in-game'){
    status.textContent='In Game — enjoy your game!';
    timer.textContent='';
    return;
  }
  if(receipt.status==='completed'){
    document.querySelector('#newTicket').hidden=false;
    status.textContent='Ticket completed.';
    timer.textContent='';
    const gifts=visibleGifts(receipt.gifts||[]);
    document.querySelector('#ticketGifts').hidden=!gifts.length;
    document.querySelector('#clearTicketRedeemed').hidden=!gifts.some(gift=>gift.redeemedAt&&giftResultReady(gift));
    giftList(document.querySelector('#ticketGiftList'),gifts);
    return;
  }
  const seconds=Math.max(0,Math.ceil((Date.parse(receipt.calledAt)+300000-Date.now())/1000));
  status.textContent='Your number is called. Please proceed to the game. Time remaining:';
  timer.textContent=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');

}
let ticketRefreshing=false,ticketRefreshAgain=false;
async function refreshTicket(){
  if(!receipt)return;
  if(ticketRefreshing){ticketRefreshAgain=true;return}
  ticketRefreshing=true;
  const number=receipt.number,created=receipt.created;
  const sameTicket=()=>receipt?.number===number&&receipt.created===created;
  try{
    const response=await queueFetch('/api/tickets/'+number+'?created='+encodeURIComponent(created));
    if(response.status===404){
      if(sameTicket()){receipt.status='missing';localStorage.removeItem('switchToJoyTicket');
        if(document.querySelector('#resumeBanner')){
          document.querySelector('#resumeBanner').remove();document.querySelector('#ticketForm').hidden=false;receipt=null;
        }else updateCountdown()}
      return;
    }
    if(!response.ok)return;
    const ticket=await response.json();
    if(sameTicket()){
      for(const gift of ticket.gifts||[]){
        const previous=receipt.gifts?.find(item=>item.code===gift.code);
        if(previous?.redeemedAt&&!gift.redeemedAt){gift.redeemedAt=previous.redeemedAt;gift.giftName=previous.giftName;}
      }
      receipt=ticket;localStorage.setItem('switchToJoyTicket',JSON.stringify(ticket)); rememberGifts(ticket); updateCountdown();
    }
  }catch{}
  finally{
    ticketRefreshing=false;
    if(ticketRefreshAgain){
      ticketRefreshAgain=false;
      refreshTicket();
    }
  }
}
setInterval(()=>{updateCountdown();updateStaffCountdown();if(!staff&&!document.hidden)renderSavedGifts()},1000);
window.addEventListener('gift-revealed',event=>{
  if(event.detail)revealedGiftTimes.add(event.detail);
  if(!staff){updateCountdown();renderSavedGifts()}
});
window.addEventListener('queue-changed',refreshTicket);
window.addEventListener('gift-changed',refreshSavedGiftStatus);
window.addEventListener('storage',event=>{
  if(!staff&&event.key==='switchToJoyClearedGifts'){
    renderSavedGifts();
    updateCountdown();
  }
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshSavedGiftStatus()});
setInterval(()=>{
  if(!staff&&!document.hidden)refreshSavedGiftStatus();
},5000+Math.floor(Math.random()*1000));
// A focused ticket refresh is the backup when the realtime notification is delayed.
setInterval(()=>{
  if(!document.hidden&&receipt&&['waiting','called','in-game'].includes(receipt.status))refreshTicket();
},3000+Math.floor(Math.random()*1000));
const selected=Number(new URLSearchParams(location.search).get('game'));
if(selected>=1&&selected<=4&&Number.isInteger(selected))game=selected-1;
shell();
if(!staff){
  try{
    const old=sessionStorage.getItem('switchToJoyTicket');
    if(old&&!localStorage.getItem('switchToJoyTicket'))localStorage.setItem('switchToJoyTicket',old);
    sessionStorage.removeItem('switchToJoyTicket');
    const saved=JSON.parse(localStorage.getItem('switchToJoyTicket'));
    if(saved?.number&&saved?.created){
      receipt=saved;
      if(new URLSearchParams(location.search).has('home'))showHomeResume();else showReceipt();
      refreshTicket();
    }}catch{}
}
function removeResetVouchers(snapshot){
  if(staff)return;
  const reset=Date.parse(snapshot[0]?.resetAt);
  if(!Number.isFinite(reset))return;
  const history=savedGifts();
  let changed=false;
  for(const key of Object.keys(history)){
    const created=Date.parse(key.slice(key.indexOf('|')+1));
    if(Number.isFinite(created)&&created<=reset){delete history[key];changed=true}
  }
  if(changed){
    localStorage.setItem('switchToJoyGifts',JSON.stringify(history));
    const dialog=document.querySelector('#giftQRDialog');
    if(dialog?.open)dialog.close();
    renderSavedGifts();
  }
  if(receipt&&Date.parse(receipt.created)<=reset){
    receipt.status='missing';
    receipt.gifts=[];
    localStorage.removeItem('switchToJoyTicket');
    const banner=document.querySelector('#resumeBanner');
    if(banner){
      banner.remove();document.querySelector('#ticketForm').hidden=false;receipt=null;renderSavedGifts();
    }else{
      const section=document.querySelector('#ticketGifts');
      if(section)section.hidden=true;
      updateCountdown();
    }
  }
}
const stream=queueStream();
stream.onmessage=e=>{queues=JSON.parse(e.data);const updatedRate=Number(queues[0]?.couponsPerPlayer);if(Number.isInteger(updatedRate)&&updatedRate!==couponRate){couponRate=updatedRate;if(!staff){renderForm();renderPlayerRules()}}removeResetVouchers(queues);connected=true;const el=document.querySelector('#live');el.textContent='● Live';el.className='live';renderQueues();refreshTicket()};
stream.onerror=()=>{connected=false;const el=document.querySelector('#live');el.textContent='Reconnecting';el.className='live offline'};
