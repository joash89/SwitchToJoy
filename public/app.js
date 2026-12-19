const app=document.querySelector('#app');
const staff=location.pathname==='/staff';
if(staff)document.body.classList.add('staff-page');
const gameNames=['Mario Kart','Sports','Pico Park','Rabbids'];
const gameImages=['mario-kart.png','sports.png','pico-park.png','rabbids.png'];
let game=0,pax=1,queues=[],connected=false,receipt=null,busy=false;
let alertAudio=null,alertsEnabled=false;
const boothChoices=[1,2,3],selectedBooths={};
const rm=n=>n+' coupons';
function shell(){
  app.innerHTML=`<header><div class="brand"><img class="brand-logo" src="/images/agape-logo.png?v=22" alt="Agape">Christmas Carnival</div><span id="live" class="live offline">Connecting</span></header>`+(staff?`
  <h1>Staff dashboard</h1><p>Manage live game queues.</p>
  <section class="panel"><h2>Completed totals</h2><div id="stafftotals" class="totalsgrid"></div><p class="muted">Based on completed tickets. Coupons are calculated at 5 per player.</p></section>
  <section class="panel"><h2>Booths</h2><div id="boothStatus" class="boothStatus"></div></section><div id="staffgrid" class="staffgrid"></div><div id="error" class="error" role="alert"></div>
  <section class="panel"><h2>Activity report</h2><p class="muted">All recorded tickets since the last reset. Coupons count completed tickets only.</p><div id="report" class="reportwrap"></div><button id="exportReport">Download CSV</button></section>
  <section class="panel"><h2>Queue reset</h2><p>Clear all tickets and completed totals for every game. This cannot be undone.</p><button id="resetOpen" class="cancel">Reset all queues</button></section>
  <dialog id="resetDialog"><form id="resetForm"><h2>Confirm reset</h2><p>Enter the reset password to permanently clear all queues and totals.</p><label for="resetPassword">Password</label><input id="resetPassword" type="password" required autocomplete="off"><p id="resetError" class="error" role="alert"></p><div class="dialogActions"><button type="button" id="resetClose">Cancel</button><button class="primary" type="submit">Confirm reset</button></div></form></dialog>
  <div class="foot"><a href="/">Customer page</a></div>`:`
  <section class="hero"><div class="eyebrow">Live queue</div><h1>Switch To Joy</h1><p>Join the queue now to secure your spot!</p></section>
  <section><h2>Now calling</h2><div id="cards" class="cards"></div></section>
  <section class="panel" id="ticketForm"><h2>Get a ticket</h2><p>5 coupons per person</p>
  <div class="field">Choose a game</div><div class="games" id="games"></div>
  <div class="field">Number of players (max 4)</div><div class="stepper"><button id="minus" aria-label="Decrease players">−</button><span id="pax"></span><button id="plus" aria-label="Increase players">+</button></div>
  <p class="warning">⚠ Once your number is called, you have 5 minutes to proceed to the game.</p>
  <div class="total"><span>Total coupons</span><strong id="total"></strong></div>
  <button class="primary" id="take">Get ticket</button><div id="error" class="error" role="alert"></div></section><div id="receipt" hidden></div>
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
    document.querySelector('#minus').onclick=()=>{pax=Math.max(1,pax-1);renderForm()};
    document.querySelector('#plus').onclick=()=>{pax=Math.min(4,pax+1);renderForm()};
    document.querySelector('#take').onclick=take;
    renderForm();
  }
}
function renderForm(){
  document.querySelector('#games').innerHTML=[0,1,2,3].map(i=>`<button class="${game===i?'selected':''}" data-game="${i}" aria-pressed="${game===i}"><img src="/images/${gameImages[i]}?v=22" alt=""><span>${gameNames[i]}</span></button>`).join('');
  document.querySelectorAll('[data-game]').forEach(b=>b.onclick=()=>{game=Number(b.dataset.game);renderForm()});
  document.querySelector('#pax').textContent=pax;
  document.querySelector('#total').textContent=rm(pax*5);
  document.querySelector('#minus').disabled=pax===1;
  document.querySelector('#plus').disabled=pax===4;
}
function renderQueues(){
  if(staff){
    const coupons=queues.reduce((sum,q)=>sum+q.earnedCoupons,0);
    const paxTotal=queues.reduce((sum,q)=>sum+q.completedPax,0);
    document.querySelector('#stafftotals').innerHTML=`<div class="queue"><div class="muted">Total coupons earned</div><strong>${coupons}</strong></div><div class="queue"><div class="muted">Total pax</div><strong>${paxTotal}</strong></div>`;
    const used=new Set(queues.flatMap(q=>(q.called||[]).map(t=>t.booth).filter(Boolean)));
    const free=boothChoices.filter(b=>!used.has(b));
    document.querySelector('#boothStatus').innerHTML=boothChoices.map(b=>`<span class="boothChip ${used.has(b)?'busy':'free'}">Booth ${b} · ${used.has(b)?'In use':'Available'}</span>`).join('');
    document.querySelector('#staffgrid').innerHTML=queues.map((q,i)=>{
      const called=(q.called||[]).map(t=>`<div class="calledBooth"><div class="number">${t.number}</div><p class="boothLabel">${t.booth?'Booth '+t.booth:'Booth unassigned'}</p><div class="dialogActions"><button class="primary" data-resolve="completed" data-game-index="${i}" data-number="${t.number}">Complete</button><button class="cancel" data-resolve="no-show" data-game-index="${i}" data-number="${t.number}">No show</button></div></div>`).join('');
      const selected=free.includes(selectedBooths[i])?selectedBooths[i]:free[0];
      return `<article class="staffrow ${q.waiting>0?'has-waiting':'no-waiting'}"><div class="staffgame"><img class="gameicon" src="/images/${gameImages[i]}?v=22" alt=""><div><div class="eyebrow">${q.name}</div><div class="availability">${q.waiting>0?'● Ready to call':'No tickets waiting'}</div></div></div><div class="staffdetails">${called}<p>Waiting ${q.waiting} tickets</p><p class="muted">Completed: ${q.completedPax} pax · ${q.earnedCoupons} coupons</p><label class="boothSelect">Assign booth<select data-booth="${i}" ${!free.length?'disabled':''}>${free.length?free.map(b=>`<option value="${b}" ${b===selected?'selected':''}>Booth ${b}</option>`).join(''):'<option>All booths in use</option>'}</select></label><button class="primary" data-next="${i}" ${!q.waiting||!free.length?'disabled':''}>Call next</button></div></article>`;
    }).join('');
    document.querySelectorAll('[data-booth]').forEach(select=>select.onchange=()=>{selectedBooths[select.dataset.booth]=Number(select.value)});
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
    document.querySelector('#cards').innerHTML=queues.map((q,i)=>`<article class="queue"><div class="queueheading"><img src="/images/${gameImages[i]}?v=22" alt=""><div class="eyebrow">${q.name}</div></div><div class="calledList">${q.called?.length?q.called.map(t=>`<div><strong>${t.number}</strong><span class="boothLabel">${t.booth?'Booth '+t.booth:'Booth unassigned'}</span></div>`).join(''):'<strong>—</strong>'}</div><div class="muted">Waiting ${q.waiting} tickets</div></article>`).join('');
  }
}
function exportReport(){
  const rows=[['Game','Issued','Completed','Pax','Coupons','No show','Canceled'],...queues.map(q=>[q.name,q.issued,q.completed,q.completedPax,q.earnedCoupons,q.noShows,q.canceled])];
  const csv=rows.map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));
  const a=document.createElement('a');a.href=url;a.download='christmas-carnival-report.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function enableAlerts(){
  try{
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(Audio){alertAudio=alertAudio||new Audio();await alertAudio.resume()}
    alertsEnabled=!!alertAudio||typeof navigator.vibrate==='function';
    document.querySelector('#alertButton').textContent=alertsEnabled?'Alerts enabled':'Alerts unavailable on this device';
  }catch{document.querySelector('#alertButton').textContent='Alerts unavailable on this device'}
}
function playAlert(){
  if(!alertsEnabled)return;
  try{
    navigator.vibrate?.([200,100,200]);
    if(alertAudio){
      const osc=alertAudio.createOscillator(),gain=alertAudio.createGain(),t=alertAudio.currentTime;
      osc.frequency.value=740;gain.gain.setValueAtTime(0.12,t);gain.gain.exponentialRampToValueAtTime(0.001,t+0.45);
      osc.connect(gain);gain.connect(alertAudio.destination);osc.start(t);osc.stop(t+0.45);
    }
  }catch{}
}
async function post(url,body){
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await r.json();if(!r.ok)throw Error(data.error||'Unable to complete request');return data;
}
async function take(){
  if(busy)return;busy=true;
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
  panel.innerHTML=`<section class="ticket issued"><div class="eyebrow">Ticket issued</div><div class="number">${receipt.number}</div><p>${gameNames[Number(receipt.number[1])-1]} · ${receipt.pax} players · ${rm(receipt.total)}</p><div id="ticketBooth" class="boothLabel" hidden></div><div id="groupsAhead" class="ahead"></div><div id="ticketStatus" class="muted" aria-live="polite"></div><div id="countdown" class="countdown"></div><button id="alertButton" class="cancel">Enable call alerts</button><button id="cancelTicket" class="cancel">Cancel ticket</button><div id="cancelError" class="error" role="alert"></div><button id="newTicket" class="primary" hidden>Get a new ticket</button><div class="foot"><a id="homeLink" href="/?home=1">Back to home</a></div></section>`;
  document.querySelector('#alertButton').onclick=enableAlerts;
  document.querySelector('#homeLink').onclick=()=>{
    if(!['waiting','called'].includes(receipt.status))localStorage.removeItem('switchToJoyTicket');
  };
  document.querySelector('#cancelTicket').onclick=async()=>{
    if(!confirm('Cancel this ticket? You will lose your place in the queue.'))return;
    const button=document.querySelector('#cancelTicket');button.disabled=true;
    try{
      const response=await fetch('/api/tickets/'+receipt.number+'/cancel?created='+encodeURIComponent(receipt.created),{method:'POST'});
      const ticket=await response.json();
      if(!response.ok)throw Error(ticket.error||'Unable to cancel ticket');
      receipt=ticket;localStorage.setItem('switchToJoyTicket',JSON.stringify(ticket));updateCountdown();
    }catch(e){document.querySelector('#cancelError').textContent=e.message;button.disabled=false;refreshTicket()}
  };
  document.querySelector('#newTicket').onclick=()=>{
    receipt=null;localStorage.removeItem('switchToJoyTicket');panel.hidden=true;panel.innerHTML='';
    document.querySelector('#ticketForm').hidden=false;document.querySelector('.hero').hidden=false;
    document.querySelector('#cards').parentElement.hidden=false;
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
    banner.remove();history.replaceState(null,'','/');showReceipt();refreshTicket();
  };
}
function updateCountdown(){
  if(!receipt||staff)return;
  const status=document.querySelector('#ticketStatus'), timer=document.querySelector('#countdown');
  if(!status||!timer)return;
  const card=document.querySelector('.issued');
  card.dataset.state=receipt.status;
  const booth=document.querySelector('#ticketBooth');
  booth.hidden=receipt.status!=='called'||!receipt.booth;
  booth.textContent=booth.hidden?'':'Proceed to Booth '+receipt.booth;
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
  if(receipt.status==='completed'){document.querySelector('#newTicket').hidden=false;status.textContent='Ticket completed.';timer.textContent='';return}
  const seconds=Math.max(0,Math.ceil((Date.parse(receipt.calledAt)+300000-Date.now())/1000));
  status.textContent='Your number is called. Please proceed to the game. Time remaining:';
  timer.textContent=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
  if(seconds===0)refreshTicket();
}
async function refreshTicket(){
  if(!receipt)return;
  const number=receipt.number;
  try{
    const response=await fetch('/api/tickets/'+number+'?created='+encodeURIComponent(receipt.created));
    if(response.status===404){
      if(receipt?.number===number){receipt.status='missing';localStorage.removeItem('switchToJoyTicket');
        if(document.querySelector('#resumeBanner')){
          document.querySelector('#resumeBanner').remove();document.querySelector('#ticketForm').hidden=false;receipt=null;
        }else updateCountdown()}
      return;
    }
    if(!response.ok)return;
    const ticket=await response.json();
    if(receipt?.number===number){if(receipt.status==='waiting'&&ticket.status==='called')playAlert();receipt=ticket;localStorage.setItem('switchToJoyTicket',JSON.stringify(ticket)); updateCountdown()}
  }catch{}
}
setInterval(updateCountdown,1000);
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
const stream=new EventSource('/events');
stream.onmessage=e=>{queues=JSON.parse(e.data);connected=true;const el=document.querySelector('#live');el.textContent='● Live';el.className='live';renderQueues();refreshTicket()};
stream.onerror=()=>{connected=false;const el=document.querySelector('#live');el.textContent='Reconnecting';el.className='live offline'};
