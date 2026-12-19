const $=selector=>document.querySelector(selector);
const canvas=$('canvas'),context=canvas.getContext('2d');
const spin=$('#spin'),status=$('#giftStatus'),result=$('#result');
const code=(new URLSearchParams(location.search).get('code')||'').trim().toUpperCase();
let ready=false,busy=false,angle=0;
let audio=null;
function drawWheel(){
  const c=context,tau=Math.PI*2,segments=8,step=tau/segments;
  c.setTransform(1,0,0,1,900,900);
  function dot(x,y,r,color){
    c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill();
  }
  dot(0,0,900,'#fff7df');dot(0,0,877,'#de314a');dot(0,0,806,'#ffcf65');
  for(let i=0;i<36;i++){
    const a=tau*i/36;
    dot(841*Math.cos(a),841*Math.sin(a),19,i%2?'#ffcf65':'#fffbea');
  }
  const colors=['#fff1cb','#97e0c2','#ffabb3','#197764'];
  for(let i=0;i<segments;i++){
    const center=i*step-Math.PI/2;
    c.save();c.rotate(center);
    c.beginPath();c.moveTo(0,0);c.arc(0,0,790,-step/2,step/2);c.closePath();
    c.fillStyle=colors[i%4];c.fill();c.strokeStyle='#fff8e8';c.lineWidth=7;c.stroke();
    c.translate(540,0);
    if(Math.cos(center)<0)c.rotate(Math.PI);
    c.fillStyle=i%4===3?'white':'#193f3b';
    c.textAlign='center';c.textBaseline='middle';
    c.font='900 88px system-ui';c.fillText('🎁',0,-30);
    c.font='800 45px system-ui';c.fillText('GIFT',0,72);
    c.restore();
  }
}
function playNote(frequency,delay=0){
  if(!audio)return;
  const time=audio.currentTime+delay;
  const oscillator=audio.createOscillator(),gain=audio.createGain();
  oscillator.frequency.value=frequency;
  gain.gain.setValueAtTime(0,time);
  gain.gain.linearRampToValueAtTime(.075,time+.01);
  gain.gain.exponentialRampToValueAtTime(.0001,time+.16);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(time);oscillator.stop(time+.17);
}
async function request(action){
  const response=await queueFetch('/api/gift/'+action,{
    method:'POST',body:JSON.stringify({code})
  });
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Unable to load gift voucher.');
  return data;
}
function displayResult(gift){
  ready=false;
  spin.disabled=true;
  const name=gift.giftName||'Gift already redeemed';
  status.textContent='Redeemed · gift recorded';
  $('#assignedGift').textContent=name;
  $('#assignedGift').hidden=false;
  $('#answer').textContent=name;
  $('#availableGifts').hidden=true;
  if(!result.open)result.showModal();
}
async function loadAvailableGifts(){
  try{
    const response=await queueFetch('/api/gift/summary');
    if(!response.ok)return;
    const data=await response.json();
    const names=[...new Set((data.inventory||[]).filter(item=>item.enabled&&item.stock>0).map(item=>item.name))];
    $('#giftNames').replaceChildren(...names.map(name=>{
      const li=document.createElement('li');li.textContent=name;return li;
    }));
    if(!result.open)$('#availableGifts').hidden=!names.length;
  }catch{}
}
async function verifyGift(){
  if(!/^GIFT-(?:[A-Z0-9]{5}|[A-F0-9]{12})$/.test(code)){
    status.textContent='Please verify a gift voucher at the counter first.';
    $('#back').textContent='Go to Gift Counter';
    return;
  }
  $('#voucherNumber').textContent=code;
  try{
    const gift=await request('check');
    if(gift.redeemedAt){displayResult(gift);return}
    if(!gift.fixedAllocation)throw Error('The latest fixed gift SQL is required.');
    if(!gift.stockAvailable)throw Error('No gifts currently in stock.');
    ready=true;
    spin.disabled=false;
    status.textContent='Tap SPIN to reveal your gift.';
  }catch(error){status.textContent=error.message}
}
spin.onclick=async()=>{
  if(!ready||busy)return;
  busy=true;
  spin.disabled=true;
  status.textContent='Spinning…';
  $('#back').hidden=true;
  try{
    try{audio??=new (window.AudioContext||window.webkitAudioContext)();audio.resume().catch(()=>{})}catch{}
    const end=angle+1800;
    const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:4200;
    const motion=canvas.animate([{transform:'rotate('+angle+'deg)'},{transform:'rotate('+end+'deg)'}],{
      duration,easing:'cubic-bezier(.16,.69,.14,1)'
    });
    let last=-1;
    function tick(){
      if(motion.playState!=='running')return;
      const step=Math.floor((motion.effect.getComputedTiming().progress||0)*40);
      if(step!==last){playNote(780);last=step}
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
    await motion.finished;
    angle=end%360;
    canvas.style.transform='rotate('+angle+'deg)';
    // Commit only once the animation has finished. The database allocates the next fixed gift.
    status.textContent='Confirming your gift…';
    const gift=await request('redeem');
    [659,784,1047].forEach((hz,i)=>playNote(hz,i*.15));
    displayResult(gift);
  }catch(error){
    status.textContent=error.message;
    // If the network response was lost, recover the committed result before allowing another action.
    await verifyGift();
  }finally{busy=false;$('#back').hidden=false}
};
$('#done').onclick=()=>{location.href='./gift-counter.html'};
drawWheel();
loadAvailableGifts();
verifyGift();
