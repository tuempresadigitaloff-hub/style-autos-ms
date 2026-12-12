const $ = selector => document.querySelector(selector);
const labels = {consultas:'Consultas',usuarios:'Usuarios',catalogo:'Catálogo',visitas:'Visitas',financiacion:'Financiación',tasaciones:'Tasaciones',contacto:'Contacto',faq:'Preguntas frecuentes',password:'Cambiar contraseña',recovery:'Correo de recuperación',codes:'Códigos de recuperación'};
const recoveryLink=/^#(verify|reset)=([a-f0-9]{64})$/.exec(location.hash);
const setup = recoveryLink ? '' : location.hash.slice(1);
if(recoveryLink)history.replaceState(null,'',location.pathname+location.search);
let me,area;
function message(text){
  $('#notice').textContent=text;
  if(text) $('#notice').scrollIntoView({block:'center'});
}
function loginScreen(){
  me=null;
  $('#panel').hidden=true;
  $('#exit').hidden=true;
  $('#login').hidden=false;
  $('#records').replaceChildren();
  $('#editor').replaceChildren();
  $('#tabs').replaceChildren();
  $('#identity').textContent='';
}
async function api(action, data={}){
  const response=await fetch('/api/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result=await response.json();
  if(!response.ok){
    if(response.status===401)loginScreen();
    throw new Error(result.error);
  }
  return result;
}
async function run(task){
  message('');
  try{await task()}catch(error){message(error.message)}
}
function add(parent,tag,text){
  const node=document.createElement(tag);
  node.textContent=text;
  parent.append(node);
  return node;
}
function button(parent,label,action){
  const b=add(parent,'button',label);
  b.type='button';
  b.className='btn quiet';
  b.onclick=()=>run(action);
  return b;
}
function editForm(heading,markup,submit){
  const editor=$('#editor');
  editor.replaceChildren();
  const form=add(editor,'form','');
  add(form,'h3',heading);
  form.insertAdjacentHTML('beforeend',markup);
  const controls=add(form,'div','');
  controls.className='controls';
  const save=add(controls,'button','Guardar');
  save.className='btn';
  button(controls,'Cancelar',()=>load(area));
  form.onsubmit=event=>{
    event.preventDefault();
    run(async()=>{
      save.disabled=true;
      try{
        await submit(form);
        if(me)await load(area);
      }finally{save.disabled=false}
    });
  };
  form.scrollIntoView({block:'start'});
}
function editUser(user){
  const rights=Object.keys(labels).filter(key=>!['usuarios','contacto','faq','password','recovery','codes'].includes(key));
  editForm(user?'Editar permisos':'Nuevo trabajador',
    '<label>Usuario<input name="name" pattern="[a-zA-Z0-9._\\-]{3,32}" required autocomplete="off"></label>'+
    '<label>'+ (user?'Nueva contraseña (dejar en blanco para conservarla)':'Contraseña') +
    '<input type="password" name="password" minlength="12" maxlength="128" autocomplete="new-password" '+(user?'':'required')+'></label>'+
    '<p>Mínimo 12 caracteres. Elige solo las tareas que necesita.</p><fieldset><legend>Permisos</legend>'+
    rights.map(key=>'<label class="check"><input type="checkbox" name="rights" value="'+key+'">'+labels[key]+'</label>').join('')+
    '</fieldset><p>Catálogo permite añadir y editar coches. Cada área de solicitudes permite ver los datos de contacto y cambiar su estado.</p>'+
    (user?'<label class="check"><input type="checkbox" name="active">Cuenta activa</label>':''),
    async form=>{
      const data=new FormData(form);
      await api(user?'save':'create',{area,name:data.get('name'),password:data.get('password'),rights:data.getAll('rights'),active:!user||data.has('active')});
    });
  if(user){
    const form=$('#editor form');
    form.elements.name.value=user.name;
    form.elements.name.readOnly=true;
    form.elements.active.checked=!!user.active;
    for(const field of form.querySelectorAll('[name=rights]'))field.checked=user.rights.includes(field.value);
  }
}
function parseCarNumber(value,field){
  const price=field==='price';
  const suffix=price ? /(?:€|eur)$/i : /km$/i;
  const text=value.trim().replace(suffix,'').trim();
  const valid=price
    ? /^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?: \d{3})+)(?:,\d{1,2})?$/
    : /^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?: \d{3})+)$/;
  if(price && /^\d+\.\d{1,2}$/.test(text))return Number(text);
  if(!valid.test(text))throw new Error(price?'Revisa el precio. Ejemplo: 19.500,50 €':'Revisa el kilometraje. Ejemplo: 85.000 km');
  return Number(text.replace(/[. ]/g,'').replace(',','.'));
}
function editCar(car){
  editForm(car?'Editar vehículo':'Nuevo vehículo',
    '<label>Marca y modelo<input name="name" required maxlength="80"></label>'+
    '<label>Carrocería<select name="category"><option>Berlina</option><option>SUV</option><option>Deportivo</option></select></label>'+
    '<label>Año<input type="number" min="1886" max="2027" name="year" required></label>'+
    '<label>Kilómetros<input type="text" inputmode="numeric" name="km" placeholder="Ej. 85.000" required></label>'+
    '<label>Combustible<input name="fuel" required maxlength="30"></label>'+
    '<label>Precio (€)<input type="text" inputmode="decimal" name="price" placeholder="Ej. 19.500,50" required></label>'+
    '<label>Foto (JPG, PNG o WebP de hasta 2 MB)<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" '+(car?'':'required')+'></label>',
    async form=>{
      const fields=Object.fromEntries(new FormData(form));
      fields.km=parseCarNumber(fields.km,'km');
      fields.price=parseCarNumber(fields.price,'price');
      fields.year=Number(fields.year);
      const file=fields.photo;
      delete fields.photo;
      let image=car?.image;
      if(file.size){
        if(file.size>2097152)throw new Error('La imagen supera 2 MB.');
        image=await new Promise((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result);
          reader.onerror=()=>reject(new Error('No se puede leer la foto.'));
          reader.readAsDataURL(file);
        });
      }

      await api('save',{area:'catalogo',id:car?.id,...fields,image});
    });
  if(car) for(const key of ['name','category','km','fuel','price','year'])$('#editor form').elements[key].value=car[key];
}
function editQuestion(item){
  editForm(item?'Editar pregunta':'Nueva pregunta','<label>Pregunta<input name="question" maxlength="180" required></label><label>Respuesta<textarea name="answer" maxlength="1500" required></textarea></label>',
    async form=>{await api('save',{area:'faq',id:item?.id,...Object.fromEntries(new FormData(form))});});
  if(item){
    const form=$('#editor form');
    form.elements.question.value=item.question;
    form.elements.answer.value=item.answer;
  }
}
function renderRecord(item){
  const card=add($('#records'),'article','');
  if(area==='faq'){
    add(card,'h3',item.question);
    add(card,'p',item.answer);
    button(card,'Editar pregunta',()=>editQuestion(item));
    button(card,'Eliminar pregunta',async()=>{
      if(!confirm('¿Eliminar esta pregunta? '+item.question))return;
      await api('remove',{area:'faq',id:item.id});
      if(area==='faq')await load('faq');
    });
    return;
  }
  if(area==='usuarios'){
    add(card,'h3',item.name);
    add(card,'p',item.active?'Activa':'Desactivada');
    add(card,'p',item.rights.map(key=>labels[key]).join(' · '));
    const actions=add(card,'div','');
    actions.className='controls';
    button(actions,'Editar permisos',()=>editUser(item));
    const remove=button(actions,'Eliminar usuario',async()=>{
      if(!confirm('¿Eliminar definitivamente la cuenta «'+item.name+'»? Se cerrarán sus sesiones y no podrás deshacer esta acción.'))return;
      remove.disabled=true;
      try{
        await api('remove',{area:'usuarios',name:item.name,version:item.version});
        if(area==='usuarios' && me){
          await load('usuarios');
          message('Cuenta eliminada: '+item.name);
        }
      }finally{
        remove.disabled=false;
      }
    });
    remove.classList.add('delete-user');
    remove.setAttribute('aria-label','Eliminar usuario '+item.name);
  }else if(area==='catalogo'){
    const photo=add(card,'img','');
    photo.alt=item.name;
    photo.src=item.image.startsWith('data:')?item.image:'https://images.unsplash.com/photo-'+item.image+'?w=500';
    add(card,'h3',item.name);
    add(card,'p',item.year+' · '+item.km+' km · '+item.price+' €');
    button(card,'Editar',()=>editCar(item));
    if(me.name==='admin')button(card,'Eliminar',async()=>{
      if(confirm('¿Eliminar '+item.name+' del catálogo?')){
        await api('remove',{area,id:item.id});
        await load(area);
      }
    });
  }else{
    add(card,'h3',item.customer);
    add(card,'p',new Date(item.created).toLocaleString('es-ES'));
    add(card,'p',item.phone);
    add(card,'p',item.details);
    const select=add(add(card,'label','Estado'),'select','');
    for(const status of (area==='consultas'?['Pendiente','En curso','Respondida']:['Pendiente','En curso','Confirmada','Finalizada','Cancelada']))select.add(new Option(status,status,false,status===item.status));
    button(card,'Guardar estado',async()=>{
      await api('save',{area,id:item.id,status:select.value});
      await load(area);
    });
    if(me.name==='admin'){
      const remove=button(card,'Eliminar solicitud',async()=>{
        const description=labels[item.area]+' · '+item.customer+' · Nº '+item.id;
        if(!confirm('¿Eliminar definitivamente esta solicitud?\n'+description))return;
        remove.disabled=true;
        try{
          await api('remove',{area:item.area,id:item.id});
          if(me && area===item.area){
            await load(item.area);
            message('Solicitud eliminada.');
          }
        }finally{
          remove.disabled=false;
        }
      });
      remove.classList.add('delete-user');
      remove.setAttribute('aria-label','Eliminar solicitud de '+item.customer+', número '+item.id);
    }
  }
}
let revision=0;
async function load(key){
  const version=++revision;
  area=key;
  $('#records').replaceChildren();
  $('#editor').replaceChildren();
  $('#title').textContent=labels[key];
  $('#section-picker').value=key;
  for(const b of $('#tabs').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.key===key));
  $('#title').focus({preventScroll:true});
  if(key==='codes'){
    const form=add($('#editor'),'form','');
    form.innerHTML='<p>Genera 8 códigos y guárdalos en privado. Al generar un nuevo grupo se invalidan los anteriores.</p><label>Contraseña actual<input type="password" name="currentPassword" required maxlength="128" autocomplete="current-password"></label><button class="btn">Generar códigos</button>';
    form.onsubmit=event=>{
      event.preventDefault();
      run(async()=>{
        const submit=form.querySelector('button');
        submit.disabled=true;
        try{
          const data=await api('generate-owner-codes',{currentPassword:form.elements.currentPassword.value});
          if(!form.isConnected)return;
          form.reset();
          form.replaceChildren();
          const label=add(form,'label','Copia estos códigos ahora. Cada uno sirve una vez.');
          const box=add(label,'textarea','');
          box.readOnly=true;
          box.rows=data.codes.length;
          box.value=data.codes.join('\n');
          box.focus();
          box.select();
        }finally{submit.disabled=false}
      });
    };
    return;
  }
  if(key==='recovery'){
    const settings=await api('recovery-settings');
    if(version!==revision||!me)return;
    const records=$('#records');
    add(records,'p',settings.email?'Correo verificado: '+settings.email:'Sin correo verificado.');
    if(!settings.enabled){
      add(records,'p','Para activar el envío, configura el remitente y la clave de Resend en Vercel.');
      return;
    }
    editForm('Verificar correo del propietario',
      '<label>Correo de recuperación<input type="email" name="email" autocomplete="email" maxlength="254" required></label>'+
      '<label>Contraseña actual<input type="password" name="currentPassword" autocomplete="current-password" maxlength="128" required></label>',
      async form=>{
        await api('enroll-recovery',Object.fromEntries(new FormData(form)));
        message('Abre el mensaje en tu correo y confirma la dirección. El enlace caduca en 15 minutos.');
      });
    return;
  }
  if(key==='password'){
    editForm('Contraseña del administrador',
      '<label>Contraseña actual<input type="password" name="currentPassword" autocomplete="current-password" maxlength="128" required></label>'+
      '<label>Nueva contraseña (mínimo 12 caracteres)<input type="password" name="password" autocomplete="new-password" minlength="12" maxlength="128" required></label>'+
      '<label>Repite la nueva contraseña<input type="password" name="confirm" autocomplete="new-password" minlength="12" maxlength="128" required></label>'+
      '<p>Al guardar se cerrarán las sesiones de admin en todos los dispositivos.</p>',
      async form=>{
        const {currentPassword,password,confirm}=Object.fromEntries(new FormData(form));
        if(password!==confirm)throw new Error('Las contraseñas nuevas deben coincidir.');
        await api('change-password',{currentPassword,password});
        login.reset();
        loginScreen();
        message('Contraseña cambiada. Inicia sesión con la nueva contraseña.');
      });
    return;
  }
  const items=await api('list',{area:key});
  if(version!==revision||!me)return;
  if(key==='contacto'){
    const fields=[
      ['phone','Teléfono','tel'],['whatsapp','WhatsApp','tel'],
      ['instagram','Usuario de Instagram','text'],['email','Correo electrónico','email'],
      ['address','Dirección del concesionario','text']
    ];
    editForm('Datos públicos','<p>Rellena los canales que quieres mostrar. Los números españoles de nueve cifras se guardan con +34.</p>'+
      fields.map(([name,label,type])=>'<label>'+label+'<input maxlength="240" type="'+type+'" name="'+name+'"></label>').join(''),
      async form=>{await api('save',{area:'contacto',...Object.fromEntries(new FormData(form))});message('Contacto guardado.');});
    const form=$('#editor form');
    for(const [name] of fields)form.elements[name].value=items[name] || '';
    return;
  }
  if(key==='faq')button($('#editor'),'Añadir pregunta',()=>editQuestion());
  if(key==='usuarios')button($('#editor'),'Añadir trabajador',()=>editUser());
  if(key==='catalogo')button($('#editor'),'Añadir coche',()=>editCar());
  if(!items.length)add($('#records'),'p',key==='consultas'?'Aquí aparecerán los mensajes enviados desde Contacto.':'Sin registros.');
  items.forEach(renderRecord);
}
async function start(account){
  me=account;
  $('#login').hidden=true;
  $('#panel').hidden=false;
  $('#exit').hidden=false;
  $('#identity').textContent='Sesión de '+me.name;
  $('#tabs').replaceChildren();
  const picker=$('#section-picker');
  picker.replaceChildren();
  picker.onchange=()=>run(()=>load(picker.value));
  const groups=[
    ['Solicitudes',['consultas','visitas','financiacion','tasaciones']],
    ['Concesionario',['catalogo','contacto','faq']],
    ['Equipo',['usuarios','password','recovery','codes']]
  ];
  for(const [caption,keys] of groups){
    const visible=keys.filter(key=>['password','recovery','codes'].includes(key) ? me.name==='admin' : me.rights.includes(key));
    if(!visible.length)continue;
    const group=add($('#tabs'),'div','');
    group.className='nav-group';
    add(group,'span',caption);
    const options=add(picker,'optgroup','');
    options.label=caption;
    for(const key of visible){
      button(group,labels[key],()=>load(key)).dataset.key=key;
      options.append(new Option(labels[key],key));
    }
  }
  await load(picker.value);
}
const login=$('#login');
$('#show').onchange=event=>login.elements.password.type=event.target.checked?'text':'password';
$('#exit').onclick=()=>run(async()=>{await api('logout');location.replace('admin.html')});
login.onsubmit=event=>{
  event.preventDefault();
  run(async()=>{
    const data=Object.fromEntries(new FormData(login));
    if(setup){
      await api('setup',{key:setup,password:data.password});
      location.replace('admin.html');
      return;
    }
    const account=await api('login',data);
    login.reset();
    login.elements.password.type='password';
    await start(account);
  });
};
const codeMode=new URLSearchParams(location.search).get('recuperar')==='codigo';
if(recoveryLink || codeMode){
  const [,purpose,key]=recoveryLink || [];
  const verify=purpose==='verify';
  login.hidden=false;
  login.replaceChildren();
  add(login,'h1',verify?'Verifica tu correo':'Restablece tu contraseña');
  if(codeMode)login.insertAdjacentHTML('beforeend','<label>Código de recuperación<input name="code" autocomplete="off" maxlength="64" required></label>');
  if(!verify){
    login.insertAdjacentHTML('beforeend','<label>Nueva contraseña (mínimo 12 caracteres)<input type="password" name="password" minlength="12" maxlength="128" autocomplete="new-password" required></label>'+
      '<label>Repite la contraseña<input type="password" name="confirm" autocomplete="new-password" required></label>');
  }
  const submit=add(login,'button',verify?'Confirmar correo':'Guardar contraseña');
  submit.className='btn';
  login.onsubmit=event=>{
    event.preventDefault();
    run(async()=>{
      const values=new FormData(login);
      if(!verify && values.get('password')!==values.get('confirm'))throw Error('Las contraseñas deben coincidir.');
      submit.disabled=true;
      try{
        if(codeMode)await api('use-owner-code',{code:values.get('code'),password:values.get('password')});
        else await api('consume-recovery',{purpose,key,password:values.get('password')});
        login.replaceChildren();
        message(verify?'Correo de recuperación verificado.':'Contraseña guardada. Ya puedes iniciar sesión.');
        add(login,'a','Ir al acceso del equipo').href='admin.html';
      }finally{submit.disabled=false}
    });
  };
}else if(setup){
  login.hidden=false;
  login.elements.name.readOnly=true;
  login.elements.password.minLength=12;
  login.elements.password.autocomplete='new-password';
  $('#login h1').textContent='Crea tu contraseña';
  $('#login button').textContent='Configurar administrador';
  message('Usa al menos 12 caracteres.');
}else{
  add(login,'a','Recuperar con un código').href='admin.html?recuperar=codigo';
  const forgot=button(login,'Recuperar por correo',async()=>{
    forgot.disabled=true;
    try{
      await api('request-recovery');
      message('Si el dueño ha verificado su correo, recibirá un enlace válido durante 15 minutos.');
    }finally{forgot.disabled=false}
  });
  api('me').then(start).catch(loginScreen);
}
setInterval(()=>{if(me)api('me').catch(loginScreen)},30000);
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
