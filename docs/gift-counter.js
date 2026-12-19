const form=document.querySelector('#giftForm');
const input=document.querySelector('#giftCode');
const verify=document.querySelector('#verifyGift');
const redeem=document.querySelector('#redeemGift');
const next=document.querySelector('#nextGift');
const result=document.querySelector('#giftResult');
const reveal=document.querySelector('#giftReveal');
document.querySelector('#closeReveal').onclick=()=>reveal.close();
function showGift(name){
  if(!name)return;
  document.querySelector('#giftRevealName').textContent=name;
  reveal.showModal();
}
let verified=null,verifiedFixed=false;
async function request(action,code){
  const response=await queueFetch('/api/gift/'+action,{
    method:'POST',body:JSON.stringify({code})
  });
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Please try again.');
  return data;
}
input.addEventListener('input',()=>{
  input.value=input.value.trim().toUpperCase().replace(/^GIFT-/,'');
  verified=null;
  verifiedFixed=false;
  redeem.hidden=true;
  next.hidden=true;
  result.textContent='';
});
form.onsubmit=async event=>{
  event.preventDefault();
  verified=null;
  verifiedFixed=false;
  redeem.hidden=true;
  next.hidden=true;
  verify.disabled=true;
  input.disabled=true;
  result.textContent='Checking voucher…';
  try{
    const code=voucherCode(input.value);
    if(!code)throw Error('Enter the 5-character voucher code (or scan its QR code).');
    const gift=await request('check',code);
    if(gift.redeemedAt){
      result.textContent='Already redeemed.'+(gift.giftName?' Gift: '+gift.giftName:'');
      next.hidden=false;
    }else{
      if(gift.fixedAllocation&&!gift.stockAvailable){
        result.textContent='Valid voucher. No fixed gifts are currently in stock.';
        return;
      }
      verified=gift.code;
      verifiedFixed=!!gift.fixedAllocation;
      result.textContent='Valid voucher — '+gift.ticket+' · Player '+gift.player+
        (gift.fixedAllocation?'':' · Install the latest SQL to record the gift name.');
      redeem.textContent=gift.fixedAllocation?'Open gift wheel':'Confirm gift handed out';
      redeem.hidden=false;
    }
  }catch(error){result.textContent=error.message}
  finally{verify.disabled=false;input.disabled=false}
};
redeem.onclick=async()=>{
  if(!verified)return;
  if(verifiedFixed){
    location.href='./gift-spin.html?code='+encodeURIComponent(verified);
    return;
  }
  redeem.disabled=true;
  verify.disabled=true;
  input.disabled=true;
  try{
    const gift=await request('redeem',verified);
    result.textContent='Redeemed successfully.'+(gift.giftName?' Gift: '+gift.giftName:' Gift voucher recorded.');
    showGift(gift.giftName);
    verified=null;
    redeem.hidden=true;
    next.hidden=false;
  }catch(error){
    result.textContent=error.message+' Verify again to confirm its current status.';
    verified=null;
    redeem.hidden=true;
  }finally{redeem.disabled=false;verify.disabled=false;input.disabled=false}
};
next.onclick=()=>{
  input.value='';
  verified=null;
  next.hidden=true;
  redeem.hidden=true;
  result.textContent='';
  input.focus();
};

const scanButton=document.querySelector('#scanGift');
const scanner=document.querySelector('#scanner');
const video=document.querySelector('#scanVideo');
const scanStatus=document.querySelector('#scanStatus');
const canvas=document.createElement('canvas');
const context=canvas.getContext('2d',{willReadFrequently:true});
let camera=null,frame=0,scanSession=0;
function voucherCode(value){
  let code=value.trim().toUpperCase();
  try{
    const url=new URL(value);
    if(url.origin!=='https://joash89.github.io'||url.pathname!=='/SwitchToJoy/gift-counter.html')return null;
    code=(url.searchParams.get('code')||'').toUpperCase();
  }catch{}
  if(!code.startsWith('GIFT-'))code='GIFT-'+code;
  return /^GIFT-(?:[A-Z0-9]{5}|[A-F0-9]{12})$/.test(code)?code:null;
}
function stopScanner(){
  scanSession++;
  cancelAnimationFrame(frame);
  camera?.getTracks().forEach(track=>track.stop());
  camera=null;
  video.srcObject=null;
  scanner.hidden=true;
  scanButton.disabled=false;
}
function acceptCode(code){
  input.value=code.replace(/^GIFT-/,'');
  input.dispatchEvent(new Event('input'));
  form.requestSubmit();
}
function scanFrame(){
  if(!camera)return;
  if(video.readyState>=2 && video.videoWidth){
    canvas.width=Math.min(800,video.videoWidth);
    canvas.height=Math.round(video.videoHeight*canvas.width/video.videoWidth);
    context.drawImage(video,0,0,canvas.width,canvas.height);
    const pixels=context.getImageData(0,0,canvas.width,canvas.height);
    const decoded=window.jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'dontInvert'});
    if(decoded){
      const code=voucherCode(decoded.data);
      if(code){
        stopScanner();
        acceptCode(code);
        return;
      }
      scanStatus.textContent='This is not a gift voucher QR code.';
    }
  }
  frame=requestAnimationFrame(scanFrame);
}
scanButton.onclick=async()=>{
  if(input.disabled)return;
  if(!navigator.mediaDevices?.getUserMedia||!window.jsQR){
    result.textContent='Camera scanning is unavailable. Use the iPad Camera app or enter the voucher code.';
    return;
  }
  scanButton.disabled=true;
  scanner.hidden=false;
  scanStatus.textContent='Allow camera access to scan a gift voucher.';
  const session=++scanSession;
  try{
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    if(session!==scanSession){stream.getTracks().forEach(track=>track.stop());return}
    camera=stream;
    video.srcObject=stream;
    await video.play();
    scanStatus.textContent='Point the camera at a gift QR code.';
    scanFrame();
  }catch(error){
    if(session!==scanSession)return;
    stopScanner();
    result.textContent='Could not open the camera. Allow camera access or use the iPad Camera app.';
  }
};
document.querySelector('#stopScan').onclick=stopScanner;
window.addEventListener('pagehide',stopScanner);
const incoming=voucherCode(new URLSearchParams(location.search).get('code')||'');
if(incoming){
  history.replaceState(null,'',location.pathname);
  acceptCode(incoming);
}
