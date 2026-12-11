process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const { Client } = require('pg'); const fs=require('fs');
const ENV='C:\\Users\\yanis\\Desktop\\SaaS\\PROJETS\\ANGLAIS CLUB\\ENGLISH-CLUB\\.env.local';
const MIG='C:\\Users\\yanis\\Desktop\\SaaS\\PROJETS\\ANGLAIS CLUB\\ENGLISH-CLUB\\supabase\\migrations\\0012_app_metadata_teacher_sync.sql';
const txt=fs.readFileSync(ENV,'utf8');
const g=(n)=>txt.match(new RegExp('^\\s*'+n+'\\s*=\\s*(.+?)\\s*$','m'))[1].trim().replace(/^["']|["']$/g,'');
const u=g('SUPABASE_DB_URL').replace(/[?&]sslmode=[^&#]*/g,(m)=>m.startsWith('?')?'?':'').replace(/\?&/g,'?').replace(/[?&]+$/,'');
const sql=fs.readFileSync(MIG,'utf8');
(async()=>{const c=new Client({connectionString:u,ssl:{rejectUnauthorized:false}});await c.connect();
await c.query('begin');
try{
 await c.query(sql);
 const t=await c.query("select tgname from pg_trigger where tgname='on_auth_user_app_metadata_role'");
 console.log('trigger présent:', t.rows.length===1);
 await c.query("insert into supabase_migrations.schema_migrations (version,name,statements) values ('0012','app_metadata_teacher_sync',$1)",[[sql]]);
 await c.query('commit'); console.log('COMMIT OK');
}catch(e){await c.query('rollback');console.error('ROLLBACK:',e.message);process.exit(1);}
const v=await c.query("select version from supabase_migrations.schema_migrations order by version");
console.log('versions:',v.rows.map(r=>r.version).join(','));
await c.end();})().catch(e=>{console.error(e.message);process.exit(1)});
