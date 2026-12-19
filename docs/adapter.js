import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
const supabase=createClient(
  'https://dwzpwbyoaxaywffcqjxx.supabase.co',
  'sb_publishable_o6kbd71TaJcMn5CwdX3TbQ_DZC6qGMi'
);

window.queueFetch=async function(path,options={}){
  const url=new URL(path,location.href);
  const body=options.body?JSON.parse(options.body):{};
  let action;
  if(url.pathname==='/api/queues')action='snapshot';
  else if(url.pathname==='/api/tickets')action='issue';
  else if(url.pathname==='/api/next')action='next';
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
  const {data,error}=await supabase.rpc('switchtojoy_action',{p_action:action,p_payload:body});
  if(error){
    console.error('Queue database request failed',error.message);
    return new Response(JSON.stringify({error:'Queue service unavailable. Please try again.'}),{status:503});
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
  supabase.channel('switchtojoy-state')
    .on('postgres_changes',{event:'UPDATE',schema:'public',table:'switchtojoy_state'},refresh)
    .on('postgres_changes',{event:'*',schema:'public',table:'switchtojoy_tickets'},refresh)
    .subscribe(status=>{if(status==='SUBSCRIBED')refresh();else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')stream.onerror?.()});
  // Also refresh for timer expiry and after a browser resumes from sleep.
  setInterval(()=>{if(!document.hidden)refresh()},12000+Math.floor(Math.random()*3000));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
  setTimeout(refresh,0);
  return stream;
};
if(location.pathname.endsWith('/gift-counter.html')) await import('./gift-counter.js?v=1');
else await import('./app.js?v=29');
