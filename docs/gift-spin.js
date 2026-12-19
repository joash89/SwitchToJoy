const $=selector=>document.querySelector(selector);
const canvas=$('canvas'),context=canvas.getContext('2d');
const spin=$('#spin'),status=$('#giftStatus'),result=$('#result');
const code=(new URLSearchParams(location.search).get('code')||'').trim().toUpperCase();
let ready=false,busy=false,angle=0;
let wheelFrame=0,rotationSpeed=600;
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
function applyAngle(value){
  angle=value;
  canvas.style.transform='rotate('+value+'deg)';
}
function startContinuousSpin(){
  const start=performance.now();
  let previous=start,lastTick=Math.floor(angle/27);
  const tick=now=>{
    const elapsed=now-start;
    const delta=Math.min(50,now-previous)/1000;
    previous=now;
    // Smoothly slow to a steady speed while waiting for the recorded fixed gift.
    rotationSpeed=600+280*Math.max(0,1-elapsed/3200)**2;
    applyAngle(angle+rotationSpeed*delta);
    const currentTick=Math.floor(angle/27);
    if(currentTick!==lastTick){playNote(780);lastTick=currentTick}
    wheelFrame=requestAnimationFrame(tick);
  };
  wheelFrame=requestAnimationFrame(tick);
}
function stopContinuousSpin(){
  cancelAnimationFrame(wheelFrame);
  wheelFrame=0;
}
async function alignRecordedGift(gift,animate=false){
  let segment=wheelSegments.find(item=>item.name===gift.giftName);
  if(!segment&&gift.giftName){
    inventory=[{name:gift.giftName,stock:1}];
    drawWheel();
    segment=wheelSegments[0];
  }
  if(!segment){$('#resultPointer').hidden=true;return}
  const target=-90-segment.center*180/Math.PI;
  let distance=((target-angle)%360+360)%360;
  if(animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    // Keep the same angular velocity when the continuous rotation enters its final slowdown.
    if(distance<100)distance+=360;
    distance+=360; // One extra decelerating revolution adds about 1.2 seconds.
    const initial=angle;
    const duration=2*distance/rotationSpeed*1000;
    await new Promise(resolve=>{
      const started=performance.now();
      let lastTick=Math.floor(initial/27);
      const coast=now=>{
        const progress=Math.min((now-started)/duration,1);
        applyAngle(initial+distance*(2*progress-progress*progress));
        const currentTick=Math.floor(angle/27);
        if(currentTick!==lastTick){playNote(780);lastTick=currentTick}
        if(progress<1)requestAnimationFrame(coast);
        else resolve();
      };
      requestAnimationFrame(coast);
    });
  }else applyAngle(angle+distance);
  applyAngle((angle%360+360)%360);
  $('#resultPointer').hidden=false;
}
async function displayResult(gift,animate=false){
  ready=false;
  spin.disabled=true;
  const name=gift.giftName||'Gift already redeemed';
  await alignRecordedGift(gift,animate);
  status.textContent='Redeemed · gift recorded';
  $('#assignedGift').textContent=name;
  $('#assignedGift').classList.add('revealed');
  $('#answer').textContent=name;
  if(animate)await new Promise(resolve=>setTimeout(resolve,1000));
  if(!result.open)result.showModal();
  if(gift.redeemedAt)window.notifyGiftRevealed(gift.redeemedAt);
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
  $('#back').classList.add('isBusy');
  try{
    try{audio??=new (window.AudioContext||window.webkitAudioContext)();audio.resume().catch(()=>{})}catch{}
    const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(!reducedMotion){
      startContinuousSpin();
      await new Promise(resolve=>setTimeout(resolve,3600));
    }
    // The wheel keeps moving while the server records the fixed gift, then decelerates to it.
    status.textContent='Confirming your gift…';
    let gift;
    try{gift=await request('redeem')}
    finally{stopContinuousSpin()}
    await displayResult(gift,!reducedMotion);
    [659,784,1047].forEach((hz,i)=>playNote(hz,i*.15));
  }catch(error){
    status.textContent=error.message;
    // If the network response was lost, recover the committed result before allowing another action.
    await verifyGift();
  }finally{stopContinuousSpin();busy=false;$('#back').classList.remove('isBusy')}
};
$('#done').onclick=()=>{location.href='./gift-counter.html'};
$('#viewWheel').onclick=()=>{result.close();$('#showResult').hidden=false;};
$('#showResult').onclick=()=>{result.showModal();$('#showResult').hidden=true;};
drawWheel();
const inventoryReady=loadAvailableGifts();
verifyGift();
