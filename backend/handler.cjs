const crypto=require('node:crypto');
const {createClient}=require('@libsql/client');
const scopes=['catalogo','consultas','visitas','financiacion','tasaciones'];
const secret=()=>crypto.randomBytes(32).toString('hex');
const tokenHash=value=>crypto.createHash('sha256').update(value).digest('hex');
const clientAddress=req=>req.headers['x-vercel-forwarded-for'] || req.socket.remoteAddress;
let db,ready;
async function all(sql,args=[]){return (await db.execute({sql,args})).rows;}
async function one(sql,args=[]){return (await all(sql,args))[0];}
async function run(sql,args=[]){return {changes:(await db.execute({sql,args})).rowsAffected};}
async function initialize(){
 if(!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN)throw Error('Missing database');
 const credential = process.env.TURSO_AUTH_TOKEN.trim();
 if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(credential)) {
   console.error('Invalid Turso token format');
   throw Error('Invalid database configuration');
 }
 db=createClient({url:process.env.TURSO_DATABASE_URL.trim().replace(/^libsql:\/\//i, 'https://'),authToken:credential});
 const statements = [...require('./schema.json'),
   'CREATE TABLE IF NOT EXISTS owner_recovery(id INTEGER PRIMARY KEY CHECK(id=1), email TEXT NOT NULL)',
   'CREATE TABLE IF NOT EXISTS owner_codes(hash TEXT PRIMARY KEY NOT NULL)',
   'CREATE TABLE IF NOT EXISTS recovery_links(hash TEXT PRIMARY KEY, purpose TEXT NOT NULL, email TEXT NOT NULL, salt TEXT NOT NULL, expires INTEGER NOT NULL)'
 ];
 let transaction;
 let step = 'connect';
 try {
   await db.execute('SELECT 1');
   step = 'begin';
   transaction = await db.transaction('write');
   for (const [index, statement] of statements.entries()) {
     step = index;
     await transaction.execute(statement);
   }
   step = 'commit';
   await transaction.commit();
 } catch (error) {
   const description = String(error.message).toLowerCase();
   const reason = ['unauthorized', 'invalid jwt', 'expired', 'read-only', 'not found', 'syntax error', 'no such column', 'invalid url', 'blocked', 'unsupported'].find(term => description.includes(term));
   const code = String(error.code || '');
   console.error('Database initialization failed', { step, reason, code: /^[A-Z_]{2,45}$/.test(code) ? code : 'UNKNOWN', status: Number(error.cause?.status || error.status) || undefined });
   throw error;
 } finally {
   transaction?.close();
 }
}
async function faqList(){return (await all('SELECT id,question,answer FROM faq ORDER BY id',[]));}
async function publicContact(){
  return JSON.parse((await one('SELECT data FROM contact WHERE id=1',[]))?.data || '{}');
}
async function saveContact(input){
  const contact={};
  for(const key of ['phone','whatsapp','instagram','email','address']){
    check(typeof input[key]==='string' && input[key].length<=240,'Revisa el campo de contacto.');
    contact[key]=input[key].trim();
  }
  for(const key of ['phone','whatsapp']){
    if(!contact[key])continue;
    let digits=contact[key].replace(/[ ()-]/g,'');
    if(digits.startsWith('00'))digits='+'+digits.slice(2);
    if(/^\d{9}$/.test(digits))digits='+34'+digits;
    check(/^\+[1-9]\d{6,14}$/.test(digits),'Indica un teléfono con prefijo internacional, por ejemplo +34 seguido del número.');
    contact[key]=digits;
  }
  contact.instagram=contact.instagram.replace(/^https?:\/\/(?:www\.)?instagram\.com\//i,'').replace(/\/$/,'').replace(/^@/,'');
  check(!contact.instagram || /^[a-z0-9._]{1,30}$/i.test(contact.instagram),'Introduce el usuario de Instagram o el enlace a su perfil.');
  check(!contact.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email),'Revisa el correo electrónico.');
  await run('INSERT INTO contact VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data',[JSON.stringify(contact)]);
  return contact;
}
const lookup = name => one("SELECT * FROM accounts WHERE name=?",[name]);
const digest = (password,salt) => crypto.scryptSync(password,salt,64,{N:32768,r:8,p:3,maxmem:67108864});
function check(condition,message='Datos incorrectos',status=400){
  if(!condition) throw Object.assign(new Error(message),{status});
}
function clean(value,max=80){
  check(typeof value==='string' && value.trim() && value.length<=max);
  return value.trim();
}
function passwordData(password){
  check(typeof password==='string' && password.trim().length>=12 && password.length<=128,'Usa entre 12 y 128 caracteres.');
  const salt=secret();
  return [salt,digest(password,salt).toString('hex')];
}
function accountVersion(salt){
  return crypto.createHash('sha256').update(salt).digest('hex');
}
async function revoke(name){await run('DELETE FROM sessions WHERE name=?',[name]);}
async function throttle(key,max){
  const window=Math.floor(Date.now()/60000);
  const row=await one('INSERT INTO attempts(k,window,count) VALUES(?,?,1) ON CONFLICT(k) DO UPDATE SET count=CASE WHEN window=excluded.window THEN count+1 ELSE 1 END, window=excluded.window RETURNING count',[key,window]);
  check(row.count<=max,'Espera un minuto.',429);
}
function rightsOf(user){
  return user.name==='admin' ? [...scopes,'usuarios','contacto','faq'] : JSON.parse(user.rights);
}
async function catalog(){
  return (await all('SELECT * FROM cars ORDER BY id',[])).map(row=>({...JSON.parse(row.data),id:row.id}));
}
function mailReady(){
  return Boolean(process.env.RESEND_API_KEY && process.env.RECOVERY_FROM_EMAIL);
}
async function sendRecoveryLink(purpose,email,salt){
  check(mailReady(),'El envío de correo está pendiente de configuración.',503);
  const key=secret();
  const hash=tokenHash(key);
  await run('DELETE FROM recovery_links WHERE expires<=?',[Date.now()]);
  await run('INSERT INTO recovery_links VALUES(?,?,?,?,?)',[hash,purpose,email,salt,Date.now()+900000]);
  const action=purpose==='verify'?'Confirmar correo de recuperación':'Restablecer contraseña';
  const link='https://style-autos-ms.vercel.app/admin.html#'+purpose+'='+key;
  try {
    const response=await fetch('https://api.resend.com/emails',{
      method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({from:process.env.RECOVERY_FROM_EMAIL,to:[email],subject:action+' · Style Autos MS',
        text:action+' de admin en Style Autos MS. Abre este enlace en los próximos 15 minutos:\\n'+link+'\\nSi no lo solicitaste, puedes ignorarlo.'}),
      signal:AbortSignal.timeout(8000)
    });
    if(!response.ok)throw Error('delivery');
  }catch{
    await run('DELETE FROM recovery_links WHERE hash=?',[hash]);
    check(false,'El servicio de correo no ha podido enviar el enlace.',503);
  }
}
async function consumeRecovery(body){
  check(typeof body.key==='string' && /^[a-f0-9]{64}$/.test(body.key),'Enlace inválido.',400);
  const verify=body.purpose==='verify';
  check(verify || body.purpose==='reset');
  const hash=tokenHash(body.key);
  const tx=await db.transaction('write');
  try {
    const result=await tx.execute({sql:`SELECT l.* FROM recovery_links l JOIN accounts a ON a.name='admin' AND a.active=1 AND a.salt=l.salt
      WHERE l.hash=? AND l.purpose=? AND l.expires>? AND (l.purpose='verify' OR l.email=(SELECT email FROM owner_recovery WHERE id=1))`,
      args:[hash,body.purpose,Date.now()]});
    const link=result.rows[0];
    check(link,'El enlace ha caducado o ya se ha utilizado.',400);
    if(verify){
      await tx.execute({sql:'INSERT INTO owner_recovery VALUES(1,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email',args:[link.email]});
    }else{
      await tx.execute({sql:"UPDATE accounts SET salt=?,hash=? WHERE name='admin'",args:passwordData(body.password)});
      await tx.execute("DELETE FROM sessions WHERE name='admin'");
    }
    await tx.execute('DELETE FROM recovery_links');
    await tx.commit();
    return {};
  }finally{tx.close();}
}
async function api(route,body,req,res){
  const token = req.headers.cookie?.match(/(?:^|; *)style=([a-f0-9]{64})(?:;|$)/)?.[1];
  const cookie = value => res.setHeader('Set-Cookie','style='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+(value?28800:0)+'; Secure');
  if(route==='use-owner-code'){
    await throttle('redeem:'+clientAddress(req),6);
    check(typeof body.code==='string' && body.code.length<=64,'Código no válido.');
    const code=body.code.toLowerCase().replace(/[-\s]/g,'');
    check(/^[0-9a-f]{32}$/.test(code),'Código no válido.');
    const tx=await db.transaction('write');
    try{
      const used=await tx.execute({sql:'DELETE FROM owner_codes WHERE hash=? RETURNING hash',args:[tokenHash(code)]});
      check(used.rows.length===1,'Código no válido o ya utilizado.');
      const changed=await tx.execute({sql:"UPDATE accounts SET salt=?,hash=? WHERE name='admin' AND active=1 RETURNING name",args:passwordData(body.password)});
      check(changed.rows.length===1,'Cuenta no disponible.');
      await tx.execute("DELETE FROM sessions WHERE name='admin'");
      await tx.execute('DELETE FROM recovery_links');
      await tx.commit();
      return {};
    }finally{tx.close();}
  }
  if(route==='consume-recovery')return consumeRecovery(body);
  if(route==='request-recovery'){
    check(mailReady(),'La recuperación por correo aún no está configurada.',503);
    await throttle('recovery:'+clientAddress(req),3);
    await throttle('owner-recovery',1);
    const owner=await one("SELECT r.email,a.salt FROM owner_recovery r JOIN accounts a ON a.name='admin' AND a.active=1 WHERE r.id=1");
    if(owner)await sendRecoveryLink('reset',owner.email,owner.salt);
    return {};
  }
  if(route==='setup'){
    check(process.env.STYLE_SETUP_KEY?.length>=32 && body.key===process.env.STYLE_SETUP_KEY && !(await lookup('admin')),'Enlace de configuración inválido o caducado.',403);
    await run('INSERT INTO accounts VALUES(?,?,?,?,1)',['admin',...passwordData(body.password),'[]']);

    return {};
  }
  if(route==='login'){
    await throttle('login:'+clientAddress(req),12);
    const name=clean(body.name,32).toLowerCase();
    const user=await lookup(name);
    clean(body.password,128);
    const attempt=digest(body.password,user?.salt || 'unknown');
    check(user?.active && crypto.timingSafeEqual(attempt,Buffer.from(user.hash,'hex')),'Usuario o contraseña incorrectos.',401);
    const key=secret();
    if(token)await run('DELETE FROM sessions WHERE token=?',[tokenHash(token)]);
    const created = await run('INSERT INTO sessions(token,name,until) SELECT ?,name,? FROM accounts WHERE name=? AND salt=? AND active=1',[tokenHash(key),Date.now()+28800000,name,user.salt]);
    check(created.changes===1,'Vuelve a iniciar sesión.',401);
    cookie(key);
    return {name,rights:rightsOf(user)};
  }
  if(route==='logout'){if(token)await run('DELETE FROM sessions WHERE token=?',[tokenHash(token)]);cookie('');return {};}
  if(route==='request'){
    await throttle('request:'+clientAddress(req),30);
    check(scopes.slice(1).includes(body.area));
    const phone=clean(body.phone,25);
    check(/^\+?[\d ()-]{7,25}$/.test(phone) && phone.replace(/\D/g,'').length>=7,'Revisa el teléfono.');
    await run('INSERT INTO requests(area,customer,phone,details,status,created) VALUES(?,?,?,?,?,?)',[body.area,clean(body.customer),phone,clean(body.details,1200),'Pendiente',new Date().toISOString()]);
    return {};
  }
  const session=token && await one("SELECT name,until FROM sessions WHERE token=?",[tokenHash(token)]);
  const user=session && await lookup(session.name);
  check(user?.active && session.until>Date.now(),'Inicia sesión para continuar.',401);
  const rights=rightsOf(user);
  if(route==='me')return {name:user.name,rights};
  if(route==='recovery-settings' || route==='enroll-recovery'){
    check(user.name==='admin','Acceso denegado.',403);
    if(route==='recovery-settings')return {email:(await one('SELECT email FROM owner_recovery WHERE id=1'))?.email || '',enabled:mailReady()};
    await throttle('enroll:'+clientAddress(req),5);
    clean(body.currentPassword,128);
    check(crypto.timingSafeEqual(digest(body.currentPassword,user.salt),Buffer.from(user.hash,'hex')),'Contraseña actual incorrecta.',403);
    const email=clean(body.email,254).trim().toLowerCase();
    check(/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email),'Introduce un correo válido.');
    await sendRecoveryLink('verify',email,user.salt);
    return {};
  }
  if(route==='generate-owner-codes'){
    check(user.name==='admin','Acceso denegado.',403);
    await throttle('generate-codes:'+clientAddress(req),5);
    clean(body.currentPassword,128);
    check(crypto.timingSafeEqual(digest(body.currentPassword,user.salt),Buffer.from(user.hash,'hex')),'Contraseña actual incorrecta.',403);
    const codes=Array.from({length:8},()=>crypto.randomBytes(16).toString('hex'));
    const tx=await db.transaction('write');
    try{
      const owner=await tx.execute({sql:"SELECT 1 FROM accounts WHERE name='admin' AND salt=? AND active=1",args:[user.salt]});
      check(owner.rows.length===1,'Vuelve a iniciar sesión.',401);
      await tx.execute('DELETE FROM owner_codes');
      for(const code of codes)await tx.execute({sql:'INSERT INTO owner_codes VALUES(?)',args:[tokenHash(code)]});
      await tx.commit();
      return {codes:codes.map(code=>code.match(/.{4}/g).join('-'))};
    }finally{tx.close();}
  }
  if(route==='change-password'){
    check(user.name==='admin','Acceso denegado.',403);
    await throttle('password:'+clientAddress(req),10);
    clean(body.currentPassword,128);
    check(crypto.timingSafeEqual(digest(body.currentPassword,user.salt),Buffer.from(user.hash,'hex')),'La contraseña actual es incorrecta.',403);
    check(body.password!==body.currentPassword,'Elige una contraseña distinta.');
    const [salt,hash]=passwordData(body.password);
    const [updated]=await db.batch([
      {sql:'UPDATE accounts SET salt=?,hash=? WHERE name=? AND salt=?',args:[salt,hash,user.name,user.salt]},
      {sql:'DELETE FROM sessions WHERE name=? AND EXISTS (SELECT 1 FROM accounts WHERE name=? AND salt=?)',args:[user.name,user.name,salt]}
    ],'write');
    check(updated.rowsAffected===1,'La cuenta ha cambiado. Vuelve a iniciar sesión.',409);
    cookie('');
    return {};
  }
  check(rights.includes(body.area),'Acceso denegado.',403);
  if(body.area==='faq'){
    check(user.name==='admin','Solo el administrador puede editar las preguntas.',403);
    if(route==='list')return faqList();
    if(route==='remove'){
      check((await run('DELETE FROM faq WHERE id=?',[body.id])).changes,'Pregunta no disponible.',404);
      return {};
    }
    check(route==='save');
    const question=clean(body.question,180),answer=clean(body.answer,1500);
    if(body.id)check((await run('UPDATE faq SET question=?,answer=? WHERE id=?',[question,answer,body.id])).changes,'Pregunta no disponible.',404);
    else await run('INSERT INTO faq(question,answer) VALUES(?,?)',[question,answer]);
    return {};
  }
  if(body.area==='contacto'){
    check(user.name==='admin','Solo el administrador puede editar el contacto.',403);
    if(route==='list')return publicContact();
    check(route==='save');
    return saveContact(body);
  }
  if(body.area==='usuarios'){
    check(user.name==='admin','Acceso denegado.',403);
    if(route==='list')return (await all("SELECT name,rights,active,salt FROM accounts WHERE name!='admin' ORDER BY name",[])).map(({name,rights,active,salt})=>({name,rights:JSON.parse(rights),active,version:accountVersion(salt)}));
    const name=clean(body.name,32).toLowerCase();
    check(/^[a-z0-9._-]{3,32}$/.test(name) && name!=='admin','Nombre de usuario no válido.');
    if(route==='remove'){
      const target=await lookup(name);
      check(target && accountVersion(target.salt)===body.version,'La cuenta ha cambiado o ya se eliminó. Actualiza la lista.',409);
      const deletion=await run("DELETE FROM accounts WHERE name=? AND salt=? AND name!='admin'",[name,target.salt]);
      check(deletion.changes===1,'La cuenta ya no está disponible.',409);
      await revoke(name);
      return {};
    }
    check(Array.isArray(body.rights) && body.rights.every(r=>scopes.includes(r)) && (!body.active || body.rights.length),'Elige al menos un permiso.');
    const access=JSON.stringify([...new Set(body.rights)]);
    if(route==='create'){
      check(!(await lookup(name)),'Ese nombre ya existe.');
      await run('INSERT INTO accounts VALUES(?,?,?,?,1)',[name,...passwordData(body.password),access]);
    }else{
      check(route==='save' && await lookup(name));
      if(body.password) await run('UPDATE accounts SET salt=?,hash=?,rights=?,active=? WHERE name=?',[...passwordData(body.password),access,Number(!!body.active),name]);
      else await run('UPDATE accounts SET rights=?,active=? WHERE name=?',[access,Number(!!body.active),name]);
      await revoke(name);
    }
    return {};
  }
  if(body.area==='catalogo'){
    if(route==='list')return catalog();
    if(route==='remove'){
      check(user.name==='admin','Solo el administrador puede eliminar coches.',403);
      await run('DELETE FROM cars WHERE id=?',[body.id]);
      return {};
    }
    check(route==='save','Acción de catálogo inválida.');
    const {name,category,year,km,fuel,price,image}=body;
    check(['SUV','Berlina','Deportivo'].includes(category),'Selecciona una carrocería.');
    check(typeof name==='string' && name.trim() && name.length<=80,'Indica la marca y el modelo.');
    check(typeof fuel==='string' && fuel.trim() && fuel.length<=30,'Indica el combustible.');
    check(Number.isSafeInteger(year) && year>=1886 && year<=new Date().getFullYear()+1,'Revisa el año del vehículo.');
    check(Number.isSafeInteger(km) && km>=0,'Introduce los kilómetros sin decimales.');
    check(Number.isFinite(price) && price>0 && Number.isSafeInteger(Math.round(price*100)) && Math.round(price*100)/100===price,'El precio debe ser positivo y tener como máximo dos decimales.');
    check(typeof image==='string' && image.length<3000000 && (/^[\d]{13}-[a-f0-9]{12}$/.test(image) || /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(image)),'Selecciona una foto JPG, PNG o WebP de hasta 2 MB.');
    const data=JSON.stringify({name:clean(name),category,year,km,fuel:clean(fuel,30),price,image});
    if(body.id)check((await run('UPDATE cars SET data=? WHERE id=?',[data,body.id])).changes,'El coche ya no existe.');
    else await run('INSERT INTO cars(data) VALUES(?)',[data]);
    return {};
  }
  if(route==='remove'){
    check(user.name==='admin','Solo el administrador puede eliminar solicitudes.',403);
    check(Number.isSafeInteger(body.id) && body.id>0,'Solicitud no válida.');
    const deleted=await run('DELETE FROM requests WHERE id=? AND area=?',[body.id,body.area]);
    check(deleted.changes===1,'La solicitud ya no está disponible.',404);
    return {};
  }
  if(route==='list')return (await all('SELECT * FROM requests WHERE area=? ORDER BY id DESC',[body.area]));
  const statuses=body.area==='consultas' ? ['Pendiente','En curso','Respondida'] : ['Pendiente','En curso','Confirmada','Finalizada','Cancelada'];
  check(route==='save' && statuses.includes(body.status));
  check((await run('UPDATE requests SET status=? WHERE id=? AND area=?',[body.status,body.id,body.area])).changes,'Solicitud no disponible.',404);
  return {};
}

module.exports=async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 try{
  ready ||= initialize().catch(error=>{ready=null;throw error});
  await ready;
  const route=String(req.query.action||'');
  if(req.method==='GET'){
    const reads={faq:faqList,contact:publicContact,catalog};
    check(Object.hasOwn(reads,route),'Recurso no disponible',404);
    return res.status(200).json(await reads[route]());
  }
  check(req.method==='POST' && req.headers.origin==='https://'+req.headers.host && req.headers['content-type']==='application/json','Origen no válido.',403);
  const body=req.body;
  check(body && typeof body==='object' && !Array.isArray(body));
  return res.status(200).json(await api(route,body,req,res));
 }catch(error){return res.status(error.status||503).json({error:error.status?error.message:'Servicio temporalmente no disponible.'})}
};
