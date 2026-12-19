const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {qrSvg}=require('./qr');
const games=['Mario Kart','Sports','Pico Park','Rabbids'];
function fresh(){return {queues:games.map(name=>({name,next:1,tickets:[]}))}}
const WAIT_MS=5*60*1000;
function createApp({dataFile=path.join(__dirname,'data.json'),now=Date.now,store=null,initialState=null}={}){
  let state=initialState||(dataFile&&fs.existsSync(dataFile)?JSON.parse(fs.readFileSync(dataFile,'utf8')):fresh());
  while(state.queues.length<games.length)state.queues.push({name:games[state.queues.length],next:1,tickets:[]});
  state.queues.forEach((q,i)=>{q.name=games[i]});
  state.queues.forEach(q=>q.tickets.forEach(t=>{if(t.status==='called'&&!t.calledAt)t.calledAt=new Date(now()).toISOString()}));
  const booths=[1,2,3];
  const occupied=()=>new Set(state.queues.flatMap(q=>q.tickets.filter(t=>t.status==='called'&&booths.includes(t.booth)).map(t=>t.booth)));
  for(const q of state.queues)for(const t of q.tickets){
    if(t.status==='called'&&!booths.includes(t.booth))t.booth=booths.find(b=>!occupied().has(b))||null;
  }
  const clients=new Set();
  async function save(){
    if(store){
      try{await store.write(state)}catch(error){state=await store.read();broadcast();throw error}
    }else if(dataFile){fs.writeFileSync(dataFile+'.tmp',JSON.stringify(state,null,2));fs.renameSync(dataFile+'.tmp',dataFile)}
  }
  let pending=Promise.resolve();
  function enqueue(action){
    const job=pending.then(action);
    pending=job.catch(()=>{});
    return job;
  }
  function ticketView(ticket){
    const q=state.queues.find(q=>q.tickets.includes(ticket));
    const index=q?.tickets.indexOf(ticket)??0;
    const ahead=ticket.status==='waiting'?q.tickets.filter((t,i)=>t.status==='called'||(t.status==='waiting'&&i<index)).length:0;
    return {...ticket,groupsAhead:ahead};
  }
  function snapshot(){return state.queues.map(q=>({name:q.name,now:q.tickets.find(t=>t.status==='called')?.number||null,called:q.tickets.filter(t=>t.status==='called').map(t=>({number:t.number,booth:t.booth||null})),waiting:q.tickets.filter(t=>t.status==='waiting').length,earnedCoupons:q.tickets.filter(t=>t.status==='completed').reduce((sum,t)=>sum+t.total,0),completedPax:q.tickets.filter(t=>t.status==='completed').reduce((sum,t)=>sum+t.pax,0),
    issued:q.tickets.length,completed:q.tickets.filter(t=>t.status==='completed').length,
    noShows:q.tickets.filter(t=>t.status==='no-show'||t.status==='expired').length,
    canceled:q.tickets.filter(t=>t.status==='canceled').length}))}
  function broadcast(){const msg='data: '+JSON.stringify(snapshot())+'\n\n';for(const c of clients)c.write(msg)}
  async function expire(){
    let changed=false;
    for(const q of state.queues)for(const t of q.tickets){
      if(t.status==='called' && now()-Date.parse(t.calledAt)>=WAIT_MS){t.status='expired';changed=true}
    }
    if(changed){await save();broadcast()}
  }
  function json(res,status,obj){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj))}
  async function handle(req,res){
    try{
      const url=new URL(req.url,'http://localhost');
      await expire();
      if(req.method==='GET'&&/^\/api\/tickets\/G[1-4]-\d+$/.test(url.pathname)){
        const number=url.pathname.split('/').pop();
        const ticket=state.queues.flatMap(q=>q.tickets).find(t=>t.number===number&&(!url.searchParams.has('created')||t.created===url.searchParams.get('created')));
        return json(res,ticket?200:404,ticket?ticketView(ticket):{error:'Ticket not found'});
      }
      if(req.method==='GET'&&url.pathname==='/events'){
        res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});
        res.write('data: '+JSON.stringify(snapshot())+'\n\n');clients.add(res);
        const timer=setInterval(()=>res.write(': heartbeat\n\n'),20000);
        req.on('close',()=>{clients.delete(res);clearInterval(timer)});return;
      }
      if(req.method==='POST'&&/^\/api\/tickets\/G[1-4]-\d+\/cancel$/.test(url.pathname)){
        const number=url.pathname.split('/')[3];
        const ticket=state.queues.flatMap(q=>q.tickets).find(t=>t.number===number&&(!url.searchParams.has('created')||t.created===url.searchParams.get('created')));
        if(!ticket)return json(res,404,{error:'Ticket not found'});
        if(ticket.status==='canceled')return json(res,200,ticket);
        if(!['waiting','called'].includes(ticket.status))return json(res,409,{error:'Ticket can no longer be canceled'});
        ticket.status='canceled';await save();broadcast();return json(res,200,ticket);
      }
      if(req.method==='GET'&&url.pathname==='/api/queues')return json(res,200,snapshot());
      if(req.method==='GET'&&url.pathname==='/api/qr'){
        const value=url.searchParams.get('text')||'';
        if(!/^https?:\/\//.test(value))return json(res,400,{error:'Invalid URL'});
        res.writeHead(200,{'Content-Type':'image/svg+xml'});return res.end(qrSvg(value));
      }
      if(req.method==='POST'&&['/api/tickets','/api/next','/api/reset','/api/resolve'].includes(url.pathname)){
        let body='';for await(const chunk of req){body+=chunk;if(body.length>2048)return json(res,413,{error:'Request too large'})}
        let input;try{input=JSON.parse(body)}catch{return json(res,400,{error:'Invalid request'})}
        if(url.pathname==='/api/reset'){
          if(input?.password!=='123456')return json(res,403,{error:'Incorrect reset password'});
          state=fresh();await save();broadcast();return json(res,200,{ok:true});
        }
        const q=state.queues[input.game];
        if(!Number.isInteger(input.game)||!q)return json(res,400,{error:'Choose a game'});
        if(url.pathname==='/api/resolve'){
          const current=q.tickets.find(t=>t.status==='called'&&t.number===input.number);
          if(!current)return json(res,409,{error:'This ticket is no longer called'});
          if(!['completed','no-show'].includes(input.outcome))return json(res,400,{error:'Choose an outcome'});
          current.status=input.outcome;await save();broadcast();return json(res,200,{ok:true});
        }
        if(url.pathname==='/api/tickets'){
          if(!Number.isInteger(input.pax)||input.pax<1||input.pax>4)return json(res,400,{error:'Pax must be 1–4'});
          const number='G'+(input.game+1)+'-'+String(q.next++).padStart(3,'0');
          const ticket={number,pax:input.pax,total:input.pax*5,status:'waiting',created:new Date(now()).toISOString()};
          q.tickets.push(ticket);await save();broadcast();return json(res,201,ticketView(ticket));
        }
        let booth=input.booth;
        if(booth===undefined){
          if(q.tickets.some(t=>t.status==='called'))return json(res,409,{error:'Choose a TV to call another ticket'});
          booth=booths.find(b=>!occupied().has(b));
          if(!booth)return json(res,409,{error:'All TVs are in use'});
        }
        if(!booths.includes(booth))return json(res,400,{error:'Choose TV 1, 2 or 3'});
        if(occupied().has(booth))return json(res,409,{error:'That TV is already in use'});
        const next=q.tickets.find(t=>t.status==='waiting');
        if(next){next.status='called';next.booth=booth;next.calledAt=new Date(now()).toISOString()}
        await save();broadcast();return json(res,200,{now:next?.number||null,booth:next?.booth||null});
      }
      if(req.method==='GET'&&['/images/mario-kart.png','/images/sports.png','/images/pico-park.png','/images/rabbids.png','/images/agape-logo.png'].includes(url.pathname)){
        res.writeHead(200,{'Content-Type':'image/png'});return res.end(fs.readFileSync(path.join(__dirname,'public',url.pathname)));
      }
      if(req.method==='GET'&&['/','/staff','/app.js','/style.css'].includes(url.pathname)){
        const file=url.pathname==='/app.js'?'app.js':url.pathname==='/style.css'?'style.css':'index.html';
        const type={html:'text/html',js:'text/javascript',css:'text/css'}[file.split('.').pop()];
        res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});return res.end(fs.readFileSync(path.join(__dirname,'public',file)));
      }
      json(res,404,{error:'Not found'});
    }catch(e){console.error(e);if(!res.headersSent)json(res,500,{error:'Unable to process request'});else res.end()}
  }
  const server=http.createServer((req,res)=>{enqueue(()=>handle(req,res)).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end()})});
  let expiryPending=false;
  const expiryTimer=setInterval(()=>{
    if(expiryPending)return;
    expiryPending=true;
    enqueue(expire).catch(error=>console.error('Queue expiry could not be saved:',error.message)).finally(()=>{expiryPending=false});
  },1000);expiryTimer.unref();
  server.on('close',()=>clearInterval(expiryTimer));
  return server;
}
if(require.main===module){
  (async()=>{
    const port=Number(process.env.PORT||3000);
    let store=null,initialState=null;
    if(process.env.DATABASE_URL){
      const {openStore}=require('./supabase-store');
      store=await openStore(process.env.DATABASE_URL,fresh());
      initialState=await store.read();
      console.log('Supabase database connected');
    }else if(process.env.RENDER){
      throw Error('Set DATABASE_URL in Render to connect the Supabase branch.');
    }else console.log('Using local data.json for development');
    createApp({store,initialState}).listen(port,'0.0.0.0',()=>console.log('SwitchToJoy running on http://localhost:'+port));
  })().catch(error=>{console.error('Startup failed:',error.message);process.exitCode=1});
}
module.exports={createApp};
