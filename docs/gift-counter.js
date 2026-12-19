const form=document.querySelector('#giftForm');
const input=document.querySelector('#giftCode');
const verify=document.querySelector('#verifyGift');
const redeem=document.querySelector('#redeemGift');
const next=document.querySelector('#nextGift');
const result=document.querySelector('#giftResult');
let verified=null;
async function request(action,code){
  const response=await queueFetch('/api/gift/'+action,{
    method:'POST',body:JSON.stringify({code})
  });
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Please try again.');
  return data;
}
input.addEventListener('input',()=>{
  verified=null;
  redeem.hidden=true;
  next.hidden=true;
  result.textContent='';
});
form.onsubmit=async event=>{
  event.preventDefault();
  verified=null;
  redeem.hidden=true;
  next.hidden=true;
  verify.disabled=true;
  input.disabled=true;
  result.textContent='Checking voucher…';
  try{
    const gift=await request('check',input.value.trim().toUpperCase());
    if(gift.redeemedAt){
      result.textContent='Already redeemed.';
      next.hidden=false;
    }else{
      verified=gift.code;
      result.textContent='Valid voucher — '+gift.ticket+' · Player '+gift.player;
      redeem.hidden=false;
    }
  }catch(error){result.textContent=error.message}
  finally{verify.disabled=false;input.disabled=false}
};
redeem.onclick=async()=>{
  if(!verified)return;
  redeem.disabled=true;
  verify.disabled=true;
  input.disabled=true;
  try{
    await request('redeem',verified);
    result.textContent='Redeemed successfully. Gift recorded.';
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
