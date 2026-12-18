const test=require('node:test');
const assert=require('node:assert/strict');
const {createApp}=require('./server');
const {qrMatrix,qrSvg}=require('./qr');
test('independent queues, totals, calling and live updates',async()=>{
  const server=createApp({dataFile:null});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  const post=async(p,data)=>{const r=await fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});return [r.status,await r.json()]};
  const controller=new AbortController();
  try{
    const stream=await fetch(base+'/events',{signal:controller.signal});
    const reader=stream.body.getReader();
    assert.match(new TextDecoder().decode((await reader.read()).value),/Mario Kart/);
    const [status,ticket]=await post('/api/tickets',{game:0,pax:3});
    assert.equal(status,201);assert.equal(ticket.number,'G1-001');assert.equal(ticket.total,15);
    assert.match(new TextDecoder().decode((await reader.read()).value),/"waiting":1/);
    assert.equal((await post('/api/tickets',{game:1,pax:2}))[1].number,'G2-001');
    assert.equal((await post('/api/tickets',{game:0,pax:1}))[1].number,'G1-002');
    assert.equal((await post('/api/next',{game:0}))[1].now,'G1-001');
    assert.equal((await post('/api/next',{game:0}))[0],409);
    assert.equal((await post('/api/resolve',{game:0,number:'G1-001',outcome:'completed'}))[0],200);
    assert.equal((await post('/api/next',{game:0}))[1].now,'G1-002');
    assert.equal((await post('/api/tickets',{game:3,pax:2}))[1].number,'G4-001');
    assert.equal((await post('/api/next',{game:3}))[1].now,'G4-001');
    assert.equal((await post('/api/tickets',{game:0,pax:0}))[0],400);
    assert.equal((await post('/api/tickets',{game:0,pax:5}))[0],400);
    const queues=await (await fetch(base+'/api/queues')).json();
    assert.equal(queues[1].waiting,1);assert.equal(queues[1].now,null);
    assert.equal(queues[0].completedPax,3);assert.equal(queues[0].earnedCoupons,15);
  }finally{controller.abort();server.closeAllConnections();await new Promise(r=>server.close(r))}
});
test('QR output has expected dimensions and limits',()=>{
  assert.equal(qrMatrix('http://localhost:3000/?game=1').length,33);
  assert.match(qrSvg('http://localhost:3000/'),/viewBox="0 0 41 41"/);
  assert.throws(()=>qrMatrix('x'.repeat(79)));
});
test('five-minute expiry begins only when called',async()=>{
  let clock=Date.now();
  const server=createApp({dataFile:null,now:()=>clock});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  try{
    const post=async(p,body)=>(await fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json();
    const ticket=await post('/api/tickets',{game:0,pax:1});
    clock+=300000;
    assert.equal((await (await fetch(base+'/api/tickets/'+ticket.number)).json()).status,'waiting');
    assert.equal((await post('/api/next',{game:0})).now,ticket.number);
    clock+=300000;
    assert.equal((await (await fetch(base+'/api/tickets/'+ticket.number)).json()).status,'expired');
    assert.equal((await post('/api/next',{game:0})).now,null);
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});
test('canceled tickets are skipped by staff calls',async()=>{
  const server=createApp({dataFile:null});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  const post=async(p,body)=>(await fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json();
  try{
    const first=await post('/api/tickets',{game:0,pax:1});
    const second=await post('/api/tickets',{game:0,pax:2});
    assert.equal((await post('/api/tickets/'+first.number+'/cancel',{})).status,'canceled');
    assert.equal((await post('/api/next',{game:0})).now,second.number);
    const queues=await (await fetch(base+'/api/queues')).json();
    assert.equal(queues[0].waiting,0);
    assert.equal(queues[0].earnedCoupons,0);
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});
test('reset requires the password and clears all queues',async()=>{
  const server=createApp({dataFile:null});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  const post=async(p,body)=>fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  try{
    await post('/api/tickets',{game:0,pax:2});
    assert.equal((await post('/api/reset',{password:'wrong'})).status,403);
    assert.equal((await (await fetch(base+'/api/queues')).json())[0].waiting,1);
    assert.equal((await post('/api/reset',{password:'123456'})).status,200);
    assert.equal((await (await fetch(base+'/api/queues')).json())[0].waiting,0);
    assert.equal((await (await post('/api/tickets',{game:0,pax:1})).json()).number,'G1-001');
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});
test('groups ahead and no-show outcomes',async()=>{
  const server=createApp({dataFile:null});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  const post=async(p,body)=>(await fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json();
  try{
    const first=await post('/api/tickets',{game:0,pax:2});
    const second=await post('/api/tickets',{game:0,pax:1});
    assert.equal(second.groupsAhead,1);
    await post('/api/next',{game:0});
    assert.equal((await (await fetch(base+'/api/tickets/'+second.number)).json()).groupsAhead,1);
    await post('/api/resolve',{game:0,number:first.number,outcome:'no-show'});
    assert.equal((await (await fetch(base+'/api/tickets/'+second.number)).json()).groupsAhead,0);
    const report=(await (await fetch(base+'/api/queues')).json())[0];
    assert.equal(report.noShows,1);assert.equal(report.earnedCoupons,0);
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});
