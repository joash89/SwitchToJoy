const {Pool}=require('pg');

// Store the queue as one document so ticket numbers and TV assignments change together.
async function openStore(connectionString,initialState){
  const pool=new Pool({connectionString,max:2,connectionTimeoutMillis:15000,idleTimeoutMillis:30000});
  let revision;
  try{
    await pool.query('create schema if not exists switchtojoy_app');
    await pool.query(`create table if not exists switchtojoy_app.queue_state (
      id smallint primary key check (id = 1),
      revision bigint not null default 0,
      state jsonb not null
    )`);
    await pool.query(
      'insert into switchtojoy_app.queue_state (id, state) values (1, $1::jsonb) on conflict (id) do nothing',
      [JSON.stringify(initialState)]
    );
    async function read(){
      const result=await pool.query('select revision, state from switchtojoy_app.queue_state where id = 1');
      if(!result.rows.length)throw Error('Queue state is missing');
      revision=result.rows[0].revision;
      return result.rows[0].state;
    }
    async function write(state){
      const result=await pool.query(
        'update switchtojoy_app.queue_state set state = $1::jsonb, revision = revision + 1 where id = 1 and revision = $2 returning revision',
        [JSON.stringify(state),revision]
      );
      if(!result.rows.length)throw Error('Queue changed in another instance; please retry');
      revision=result.rows[0].revision;
    }
    await read();
    return {read,write,close:()=>pool.end()};
  }catch(error){await pool.end();throw error}
}
module.exports={openStore};
