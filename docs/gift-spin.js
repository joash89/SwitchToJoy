const $=selector=>document.querySelector(selector);
const canvas=$('canvas'),context=canvas.getContext('2d');
const spin=$('#spin'),status=$('#giftStatus'),result=$('#result');
const code=(new URLSearchParams(location.search).get('code')||'').trim().toUpperCase();
let ready=false,busy=false,angle=0;
let audio=null;
let inventory=[],wheelSegments=[];
const giftColors=['#ffe4a8','#9edbc9','#ffc1c8','#287f70','#b7c8f4','#f9d197','#b8e5b5','#d8b0e9'];
function drawWheel(){
  const c=context,tau=Math.PI*2;
  wheelSegments=[];
  const total=inventory.reduce((sum,item)=>sum+item.stock,0);
  // For normal event quantities, each physical gift gets one slice.
  // Very large inventories use proportional groups to keep the chart legible and responsive.
  const grouped=total>600;
  const parts=inventory.flatMap((item,index)=>grouped?
    [{name:item.name,count:item.stock,index}]:
    Array.from({length:item.stock},()=>({name:item.name,count:1,index})));
  // Shuffle only the visual stock blocks; quantities and gift allocation remain unchanged.
  for(let i=parts.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [parts[i],parts[j]]=[parts[j],parts[i]];
  }
  c.setTransform(1,0,0,1,900,900);
  function dot(x,y,r,color){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill()}
  dot(0,0,900,'#fff7df');dot(0,0,877,'#de314a');dot(0,0,806,'#ffcf65');
  for(let i=0;i<36;i++){
    const a=tau*i/36;
    dot(841*Math.cos(a),841*Math.sin(a),19,i%2?'#ffcf65':'#fffbea');
  }
  dot(0,0,790,'#fff1cb');
  if(!total){
    c.fillStyle='#14594f';c.font='800 68px system-ui';c.textAlign='center';
    c.fillText('Gift inventory',0,-320);
    return;
  }
  let start=-Math.PI/2;
  for(const part of parts){
    const size=tau*part.count/total,center=start+size/2;
    wheelSegments.push({name:part.name,center});
    c.save();c.rotate(center);
    c.beginPath();c.moveTo(0,0);c.arc(0,0,790,-size/2,size/2);c.closePath();
    c.fillStyle=giftColors[part.index%giftColors.length];c.fill();
    c.strokeStyle='#fff8e8';c.lineWidth=Math.max(1,Math.min(5,size*90));c.stroke();
    if(size>.012){
      c.translate(510,0);
      if(Math.cos(center)<0)c.rotate(Math.PI);
      c.fillStyle=part.index%giftColors.length===3?'white':'#193f3b';
      c.textAlign='center';c.textBaseline='middle';
      const fontSize=Math.max(9,Math.min(62,Math.floor(size*425)));
      c.font='800 '+fontSize+'px system-ui';
      c.fillText(grouped?part.name+' ×'+part.count:part.name,0,0,490);
    }
    c.restore();
    start+=size;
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
async function alignRecordedGift(gift,animate=false){
  let segment=wheelSegments.find(item=>item.name===gift.giftName);
  if(!segment&&gift.giftName){
    // An older or concurrently allocated gift may no longer be in the stock snapshot.
    inventory=[{name:gift.giftName,stock:1}];
    drawWheel();
    segment=wheelSegments[0];
  }
  if(!segment){$('#resultPointer').hidden=true;return}
  const target=-90-segment.center*180/Math.PI;
  const destination=angle+((target-angle)%360+360)%360;
  if(animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const motion=canvas.animate([
      {transform:'rotate('+angle+'deg)'},
      {transform:'rotate('+destination+'deg)'}
    ],{duration:650,easing:'cubic-bezier(.16,.69,.14,1)'});
    try{await motion.finished}catch{}
  }
  angle=destination%360;
  canvas.style.transform='rotate('+angle+'deg)';
  $('#resultPointer').hidden=false;
}
async function displayResult(gift,animate=false){
  ready=false;
  spin.disabled=true;
  const name=gift.giftName||'Gift already redeemed';
  $('#availableGifts').hidden=true;
  await alignRecordedGift(gift,animate);
  status.textContent='Redeemed · gift recorded';
  $('#assignedGift').textContent=name;
  $('#assignedGift').hidden=false;
  $('#answer').textContent=name;
  if(!result.open)result.showModal();
}
async function loadAvailableGifts(){
  try{
    const response=await queueFetch('/api/gift/summary');
    if(!response.ok)return;
    const data=await response.json();
    inventory=(data.inventory||[]).filter(item=>item.enabled&&Number.isSafeInteger(Number(item.stock))&&Number(item.stock)>0)
      .map(item=>({name:item.name,stock:Number(item.stock)}));
    $('#giftNames').replaceChildren(...inventory.map((item,index)=>{
      const li=document.createElement('li');
      li.textContent=item.name+' × '+item.stock;
      li.style.background=giftColors[index%giftColors.length];
      if(index%giftColors.length===3)li.style.color='white';
      return li;
    }));
    drawWheel();
    if(!result.open)$('#availableGifts').hidden=!inventory.length;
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
    if(gift.redeemedAt){await inventoryReady;await displayResult(gift);return}
    if(!gift.fixedAllocation)throw Error('The latest fixed gift SQL is required.');
    if(!gift.stockAvailable)throw Error('No gifts currently in stock.');
    await inventoryReady;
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
    // Keep moving while the database confirms the fixed allocation. The pointer's final position
    // is aligned only to the recorded gift.
    status.textContent='Confirming your gift…';
    let pendingMotion=null;
    if(duration){
      pendingMotion=canvas.animate([
        {transform:'rotate('+angle+'deg)'},
        {transform:'rotate('+(angle+360)+'deg)'}
      ],{duration:1200,iterations:Infinity,easing:'linear'});
    }
    let gift;
    try{gift=await request('redeem')}
    finally{
      if(pendingMotion){
        angle=(angle+360*(pendingMotion.effect.getComputedTiming().progress||0))%360;
        pendingMotion.cancel();
        canvas.style.transform='rotate('+angle+'deg)';
      }
    }
    await displayResult(gift,true);
    [659,784,1047].forEach((hz,i)=>playNote(hz,i*.15));
  }catch(error){
    status.textContent=error.message;
    // If the network response was lost, recover the committed result before allowing another action.
    await verifyGift();
  }finally{busy=false;$('#back').hidden=false}
};
$('#done').onclick=()=>{location.href='./gift-counter.html'};
drawWheel();
const inventoryReady=loadAvailableGifts();
verifyGift();
