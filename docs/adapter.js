import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
const supabase=createClient(
  'https://dwzpwbyoaxaywffcqjxx.supabase.co',
  'sb_publishable_o6kbd71TaJcMn5CwdX3TbQ_DZC6qGMi'
);

const queueSignals=supabase.channel('switchtojoy-refresh');
let refreshQueue=()=>{};
queueSignals
  .on('broadcast',{event:'queue-changed'},()=>refreshQueue())
  .on('broadcast',{event:'gift-revealed'},({payload})=>window.dispatchEvent(new CustomEvent('gift-revealed',{detail:payload?.redeemedAt})))
  .on('broadcast',{event:'gift-changed'},()=>{
    if(!document.hidden){
      window.dispatchEvent(new Event('gift-changed'));
      refreshQueue();
    }
  }).subscribe();

window.notifyGiftRevealed=redeemedAt=>queueSignals.send({type:"broadcast",event:"gift-revealed",payload:{redeemedAt}}).catch(()=>{});

window.queueFetch=async function(path,options={}){
  const url=new URL(path,location.href);
  const body=options.body?JSON.parse(options.body):{};
  let action;
  if(url.pathname==='/api/queues')action='snapshot';
  else if(url.pathname==='/api/tickets')action='issue';
  else if(url.pathname==='/api/next')action='next';
  else if(url.pathname==='/api/move')action='move';
  else if(url.pathname==='/api/resolve')action='resolve';
  else if(url.pathname==='/api/reset')action='reset';
  else if(url.pathname==='/api/gift/check')action='gift_check';
  else if(url.pathname==='/api/gift/redeem')action='gift_redeem';
  else if(url.pathname==='/api/gift/summary')action='gift_summary';
  else if(/^\/api\/tickets\/G[1-4]-\d+\/cancel$/.test(url.pathname))action='cancel';
  else if(/^\/api\/tickets\/G[1-4]-\d+$/.test(url.pathname))action='ticket';
  else return new Response(JSON.stringify({error:'Unknown request'}),{status:404});
  if(action==='ticket'||action==='cancel'){
    body.number=url.pathname.split('/')[3];
    body.created=url.searchParams.get('created');
  }
  const {data,error}=action==='move'
    ?await supabase.rpc('switchtojoy_move_ticket',{p_number:body.number,p_booth:body.booth})
    :await supabase.rpc('switchtojoy_action',{p_action:action,p_payload:body});
  if(error){
    console.error('Queue database request failed',error.message);
    const detail=['reset','move'].includes(action)&&error.code?' ('+error.code+': '+error.message+')':'';
    return new Response(JSON.stringify({error:'Queue service unavailable. Please try again.'+detail}),{status:503});
  }
  if(data.status>=200&&data.status<300&&['issue','next','move','resolve','reset','cancel','gift_redeem'].includes(action)){
    refreshQueue();
    // Send a notification after the database confirms the change. Each device reads its own ticket.
    queueSignals.send({type:'broadcast',event:action==='gift_redeem'?'gift-changed':'queue-changed',payload:{}}).catch(()=>{});
  }
  return new Response(JSON.stringify(data.body),{status:data.status||200,headers:{'Content-Type':'application/json'}});
};

window.queueStream=function(){
  const stream={onmessage:null,onerror:null};
  let running=false,again=false;
  async function refresh(){
    if(running){again=true;return}
    running=true;
    try{
      const response=await window.queueFetch('/api/queues');
      if(!response.ok)throw Error('Queue unavailable');
      const data=await response.json();
      stream.onmessage?.({data:JSON.stringify(data)});
    }catch{stream.onerror?.()}
    finally{running=false;if(again){again=false;refresh()}}
  }
  refreshQueue=()=>{
    if(!document.hidden){
      window.dispatchEvent(new Event('queue-changed'));
      refresh();
    }
  };
  // Separate subscriptions allow the old and new database schemas to work independently.
  supabase.channel('switchtojoy-legacy-state')
    .on('postgres_changes',{event:'UPDATE',schema:'public',table:'switchtojoy_state'},refreshQueue)
    .subscribe(status=>{if(status==='SUBSCRIBED')refreshQueue()});
  supabase.channel('switchtojoy-ticket-state')
    .on('postgres_changes',{event:'*',schema:'public',table:'switchtojoy_tickets'},refreshQueue)
    .subscribe(status=>{if(status==='SUBSCRIBED')refreshQueue()});
  // Also refresh for timer expiry and after a browser resumes from sleep.
  setInterval(()=>{if(!document.hidden)refresh()},8000+Math.floor(Math.random()*2000));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshQueue()});
  setTimeout(refresh,0);
  return stream;
};
if(location.pathname.endsWith('/gift-spin.html')) await import('./gift-spin.js?v=11');
else if(location.pathname.endsWith('/gift-counter.html')) await import('./gift-counter.js?v=6');
else await import('./app.js?v=53');
