function escapeHtml(text){return String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}

const exampleCars = [
 {name:'Mercedes-AMG GT', category:'Deportivo', image:'1688026238340-ef31356d320c', year:2020, km:34000, fuel:'Gasolina', price:82900},
 {name:'BMW Serie 3', category:'Berlina', image:'1555215695-3004980ad54e', year:2021, km:52000, fuel:'Diésel', price:31900},
 {name:'Audi Q7', category:'SUV', image:'1606664515524-ed2f786a0bd6', year:2021, km:58000, fuel:'Diésel', price:48900},
 {name:'Porsche 911 Carrera', category:'Deportivo', image:'1503376780353-7e6692767b70', year:2019, km:42000, fuel:'Gasolina', price:75900},
 {name:'Mercedes-Benz Clase C', category:'Berlina', image:'1618843479313-40f8afb4b4d8', year:2022, km:36000, fuel:'Gasolina', price:36900}
];

async function initialize(){
let vehicles=exampleCars;
let connected=false;
if(location.protocol!=='file:'){
  try{
    const response=await fetch('/api/catalog');
    if(response.ok){
      const inventory=await response.json();
      if(Array.isArray(inventory)){vehicles=inventory;connected=true;}
    }
  }catch{}
}
for(const field of document.querySelectorAll('[data-online]')){
  field.hidden=!connected;
  field.disabled=!connected;
}
async function sendRequest(form,area,details){
  const fields=form.elements;
  const response=await fetch('/api/request',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({area,details,customer:fields.customer.value,phone:fields.phone.value})});
  const data=await response.json();
  if(!response.ok)throw new Error(data.error);
}
const euros = new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR',minimumFractionDigits:0,maximumFractionDigits:2});
const numbers = new Intl.NumberFormat('es-ES');
const normalize = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
for (const logo of document.querySelectorAll('.brand-logo')) {
 const showLogo = () => {logo.hidden = false; logo.nextElementSibling.hidden = true; logo.alt = 'Style Autos MS';};
 logo.addEventListener('load',showLogo);
 if (logo.complete && logo.naturalWidth) showLogo();
}
for (const select of document.querySelectorAll('[data-stock]')) {
 for (const car of vehicles) select.add(new Option(car.name,car.name));
}
function showResult(form, message) {
 const result = form.querySelector('.service-result');
 result.textContent = message;
 result.hidden = false;
}
function clearResult(form) {
 form.addEventListener('input', () => {form.querySelector('.service-result').hidden = true;});
}
function todayLocal() {
 const date = new Date();
 return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}

if (document.querySelector('#cars')) {
  const grid = document.querySelector('#cars');
  const form = document.querySelector('#enquiry-form');
  const dialog = document.querySelector('dialog');
  const count = document.querySelector('#count');
  const filters = [...document.querySelectorAll('[data-filter]')];
  const imageUrl = (id,width) => id.startsWith('data:') ? id : 'https://images.unsplash.com/photo-' + id + '?auto=format&w=' + width + '&q=82&fit=crop';
  const specs = car => [car.year, numbers.format(car.km) + ' km', car.fuel].join(' · ');
  const query = document.querySelector('#catalog-query');
  const budget = document.querySelector('#budget');
  const sort = document.querySelector('#sort');
  const empty = document.querySelector('#empty');
  const quickSearch = document.querySelector('#quick-search');
  const heroQuery = document.querySelector('#hero-query');
  const sorters = {
   price: (first, second) => first.price - second.price,
   recent: (first, second) => second.year - first.year,
   km: (first, second) => first.km - second.km
  };
  let selected;
  let category = 'Todos';
  function render() {
   const words = normalize(query.value).split(' ').filter(Boolean);
   const visible = vehicles.filter(car => {
    const searchable = normalize([car.name,car.year,car.category,car.fuel].join(' '));
    return (category === 'Todos' || car.category === category) &&
     (!budget.value || car.price <= Number(budget.value)) &&
     words.every(word => searchable.includes(word));
   });
   if (sorters[sort.value]) visible.sort(sorters[sort.value]);
   empty.hidden = visible.length > 0;
   count.textContent = visible.length + (visible.length === 1 ? ' coche' : ' coches');
   grid.innerHTML = visible.map((car, index) => `<article class="card" style="--order:${index}"><div class="photo"><img loading="lazy" src="${imageUrl(car.image,800)}" alt="Fotografía ilustrativa para la ficha de ${escapeHtml(car.name)}"><p class="media-fallback" hidden>Fotografía no disponible</p></div><div class="card-body"><span class="eyebrow">${car.category}</span><h3>${escapeHtml(car.name)}</h3><p class="specs">${escapeHtml(specs(car))}</p><div class="card-bottom"><span class="price">${euros.format(car.price)}</span><button type="button" class="btn quiet" data-car="${vehicles.indexOf(car)}" aria-label="Ver ficha de ${escapeHtml(car.name)}">Ver ficha</button></div></div></article>`).join('');
  }
  for (const car of vehicles) form.elements.vehicle.add(new Option(car.name,car.name));
  for (const button of filters) button.addEventListener('click', () => {
   for (const filter of filters) filter.setAttribute('aria-pressed',String(filter === button));
   category = button.dataset.filter;
   render();
  });
  function resetFilters() {
   category = 'Todos';
   for (const button of filters) button.setAttribute('aria-pressed',String(button.dataset.filter === category));
   query.value = '';
   budget.value = '';
   sort.value = '';
  }
  document.querySelector('.hero-all').addEventListener('click', () => {
    heroQuery.value = '';
    resetFilters();
    render();
  });
  form.addEventListener('input', () => { form.querySelector('.status').hidden = true; });
  query.addEventListener('input',render);
  budget.addEventListener('change',render);
  sort.addEventListener('change',render);
  document.querySelector('#reset').addEventListener('click', () => {
   resetFilters();
   render();
   query.focus();
  });
  quickSearch.addEventListener('submit', event => {
   event.preventDefault();
   resetFilters();
   query.value = heroQuery.value;
   render();
   window.location.hash = 'vehiculos';
   query.focus({preventScroll:true});
  });
  function showImageFallback(event) {
   const image = event.target;
   if (!image.matches('img')) return;
   const fallback = image.nextElementSibling;
   if (!fallback?.classList.contains('media-fallback')) return;
   image.hidden = true;
   fallback.hidden = false;
  }
  grid.addEventListener('error',showImageFallback,true);
  dialog.addEventListener('error',showImageFallback,true);
  grid.addEventListener('click', event => {
   const button = event.target.closest('[data-car]');
   if (!button) return;
   selected = vehicles[Number(button.dataset.car)];
   dialog.querySelector('h3').textContent = selected.name;
   const photo = dialog.querySelector('img');
   photo.hidden = false;
   photo.nextElementSibling.hidden = true;
   photo.src = imageUrl(selected.image,1000);
   dialog.querySelector('img').alt = 'Fotografía ilustrativa para la ficha de ' + selected.name;
   dialog.querySelector('.specs').textContent = specs(selected);
   dialog.querySelector('.price').textContent = euros.format(selected.price);
   dialog.querySelector('.detail-description').textContent = 'Vehículo de ejemplo · Precio y datos ilustrativos.';
   const vehicleQuery = '?coche=' + encodeURIComponent(selected.name);
   document.querySelector('#book').href = 'visita.html' + vehicleQuery;
   document.querySelector('#loan').href = 'financiacion.html' + vehicleQuery;
   dialog.showModal();
  });
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {if (event.target === dialog) {const bounds = dialog.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();}});
  document.querySelector('#ask').addEventListener('click', () => {
   form.elements.vehicle.value = selected.name;
   form.querySelector('.status').hidden = true;
   dialog.close();
   window.location.hash = 'contacto';
   form.elements.message.focus({preventScroll:true});
  });
  const sendButton=form.querySelector('button[type=submit]');
  sendButton.disabled=!connected;
  document.querySelector('#enquiry-hint').textContent=connected
    ? 'El equipo podrá responderte en el teléfono indicado.'
    : 'Para enviar consultas, abre la web desde el servidor del concesionario.';
  form.addEventListener('submit', async event => {
   event.preventDefault();
   const message = form.elements.message.value.trim();
   if (!message) {form.elements.message.focus();return;}
   const status = form.querySelector('.status');
   if(!connected || sendButton.disabled)return;
   sendButton.disabled=true;
   sendButton.textContent='Enviando…';
   try{
     await sendRequest(form,'consultas',(form.elements.vehicle.value || 'Consulta general')+'\n'+message);
     form.reset();
     status.textContent='Consulta recibida. El equipo ya puede verla.';
   }catch(error){
     status.textContent=error instanceof TypeError ? 'No se pudo conectar. Tus datos siguen aquí para que puedas reintentarlo.' : error.message;
   }finally{
     sendButton.disabled=false;
     sendButton.textContent='Enviar consulta';
   }
   status.hidden = false;
   status.focus();
  });
  render();
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
   const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
     if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
       entry.target.animate([{opacity:0, transform:'translateY(18px)'},{opacity:1,transform:'translateY(0)'}],
         {duration:560,easing:'cubic-bezier(.2,.75,.25,1)'});
     }
     observer.unobserve(entry.target);
    }
   },{threshold:.12});
   for (const element of document.querySelectorAll('.section-head,.contact .wrap > div,.enquiry-grid article,.catalog-controls')) {
    
    observer.observe(element);
   }
  }
}

if (document.querySelector('#visit-form')) {
  const visit = document.querySelector('#visit-form');
  visit.elements.date.min = todayLocal();
  clearResult(visit);
  visit.addEventListener('submit',async event => {
   event.preventDefault();
   const {date,time,vehicle} = visit.elements;
   const requested = new Date(date.value + 'T' + time.value);
   if (!Number.isFinite(requested.getTime()) || requested <= new Date()) {
    showResult(visit,'Elige una fecha y hora futuras.');
    return;
   }
   const appointment = new Intl.DateTimeFormat('es-ES',{dateStyle:'full',timeStyle:'short'}).format(requested);
   if(connected){
     const submit=visit.querySelector('button[type=submit]');
     submit.disabled=true;
     try{
       await sendRequest(visit,'visitas',vehicle.value+' · '+appointment);
       visit.reset();
       showResult(visit,'Solicitud recibida. El equipo debe confirmar la cita.');
     }catch(error){showResult(visit,error.message)}
     finally{submit.disabled=false}
     return;
   }
   showResult(visit,['Vehículo: '+vehicle.value,'Fecha preferida: '+appointment,'Solicitud preparada en pantalla. Disponibilidad pendiente de confirmar.'].join('\n'));
  });
}

if (document.querySelector('#finance-form')) {
  const financing = document.querySelector('#finance-form');
  const {price,deposit,months,rate} = financing.elements;
  const preciseEuros = new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'});
  function calculateLoan(capital, term, annualRate) {
   const monthlyRate = annualRate / 1200;
   const payment = monthlyRate === 0 ? capital / term : capital * monthlyRate / -Math.expm1(-term * Math.log1p(monthlyRate));
   return {payment, total:payment * term, interest:Math.max(0,payment * term - capital)};
  }
  clearResult(financing);
  price.addEventListener('input',() => {financing.elements.vehicle.value = '';});
  financing.elements.vehicle.addEventListener('change',() => {
   const car = vehicles.find(item => item.name === financing.elements.vehicle.value);
   if (car) price.value = String(car.price);
  });
  financing.addEventListener('submit',event => {
   event.preventDefault();
   const capital = price.valueAsNumber - deposit.valueAsNumber;
   if (capital <= 0) {
    showResult(financing,'La entrada debe ser inferior al precio del coche.');
    return;
   }
   const loan=calculateLoan(capital,months.valueAsNumber,rate.valueAsNumber);
   showResult(financing,[
    'Cuota mensual: '+preciseEuros.format(loan.payment),
    'Capital financiado: '+preciseEuros.format(capital),
    'Intereses: '+preciseEuros.format(loan.interest),
    'Total de las cuotas: '+preciseEuros.format(loan.total),
    'Coste total con entrada: '+preciseEuros.format(loan.total+deposit.valueAsNumber),
    'Simulación con tus datos. La entidad debe confirmar las condiciones.'
   ].join('\n'));
  });
}
const models = {
  "Abarth":["500","595"], "Alfa Romeo":["Giulia","Stelvio"], "Audi":["A1","A3","A4","A5","Q3","Q5","Q7"],
  "BMW":["Serie 1","Serie 3","Serie 5","X1","X3","X5"], "BYD":["Atto 3","Dolphin","Seal"],
  "Cadillac":["Escalade","CTS"],"Chevrolet":["Aveo","Camaro","Cruze","Spark"],"Chrysler":["300C","Voyager"],
  "Citroën":["C1","C3","C3 Aircross","C4","C4 Picasso","C5","C5 Aircross","Berlingo"],"Cupra":["Ateca","Born","Formentor","León","Terramar"],
  "Dacia":["Duster","Logan","Sandero"],"DS":["DS 3","DS 7"],"Fiat":["500","Panda","Tipo"],"Ford":["Fiesta","Focus","Kuga","Puma"],
  "Honda":["Civic","CR-V"],"Hyundai":["i20","i30","Kona","Tucson"],"Jeep":["Compass","Renegade"],"Kia":["Ceed","Niro","Sportage"],
  "Land Rover":["Defender","Range Rover"],"Lexus":["NX","UX"],"Mazda":["3","CX-5"],"Mercedes-Benz":["Clase A","Clase C","Clase E","GLC"],
  "MG":["ZS","HS"],"MINI":["Cooper","Countryman"],"Mitsubishi":["ASX","Outlander"],"Nissan":["Juke","Qashqai"],
  "Opel":["Astra","Corsa","Mokka"],"Peugeot":["208","308","2008","3008"],"Porsche":["911","Cayenne","Macan"],
  "Renault":["Captur","Clio","Mégane"],"SEAT":["Arona","Ateca","Ibiza","León"],"Škoda":["Fabia","Octavia"],
  "Suzuki":["Swift","Vitara"],"Tesla":["Model 3","Model Y"],"Toyota":["Aygo","C-HR","Corolla","Yaris"],
  "Volkswagen":["Golf","Passat","Polo","Tiguan"],"Volvo":["XC40","XC60"]
};
function suggestions(input, choices) {
  const box = document.createElement('div');
  box.className = 'options';
  box.id = input.name + '-choices';
  box.setAttribute('role','listbox');
  box.hidden = true;
  input.parentElement.classList.add('suggest');
  input.after(box);
  input.setAttribute('role','combobox');
  input.setAttribute('aria-autocomplete','list');
  input.setAttribute('aria-controls',box.id);
  let active = -1;
  function close() {
    box.hidden = true;
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }
  function choose(value) {
    input.value = value;
    input.dispatchEvent(new Event('input',{bubbles:true}));
    close();
  }
  function update() {
    close();
    box.replaceChildren();
    for (const value of choices().filter(item => normalize(item).startsWith(normalize(input.value)))) {
      const option = document.createElement('div');
      option.id = box.id + '-' + box.children.length;
      option.textContent = value;
      option.setAttribute('role','option');
      option.addEventListener('mousedown',event=>event.preventDefault());
      option.addEventListener('click',event=>{event.preventDefault();choose(value);});
      box.append(option);
    }
    box.hidden = !box.children.length;
    input.setAttribute('aria-expanded',String(!box.hidden));
  }
  input.addEventListener('focus',update);
  input.addEventListener('input',update);
  input.addEventListener('blur',close);
  input.addEventListener('keydown',event=>{
    if(event.key==='Escape') return close();
    if(event.key==='Enter' && active>=0) {
      event.preventDefault();
      choose(box.children[active].textContent);
      return;
    }
    if(!['ArrowUp','ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    if(box.hidden) update();
    const count=box.children.length;
    if(!count) return;
    active=event.key==='ArrowDown' ? (active+1)%count : active<=0 ? count-1 : active-1;
    [...box.children].forEach((option,index)=>option.setAttribute('aria-selected',String(index===active)));
    input.setAttribute('aria-activedescendant',box.children[active].id);
    box.children[active].scrollIntoView({block:'nearest'});
  });
  close();
}
function nearestAds(ads, km) {
  return [...ads].sort((a,b)=>Math.abs(a[0]-km)-Math.abs(b[0]-km)).slice(0,3);
}
const valuation=document.querySelector('#valuation-form');
if(valuation) {
  const {make,model,year,km}=valuation.elements;
  const makes=Object.keys(models);
  const brand=()=>makes.find(value=>normalize(value)===normalize(make.value));
  const key=()=>normalize(make.value)+'/'+normalize(model.value).replaceAll(' ','_')+'/';
  year.max=new Date().getFullYear();
  clearResult(valuation);
  suggestions(make,()=>makes);
  suggestions(model,()=>models[brand()] || []);
  make.addEventListener('input',()=>{model.value='';});

  const coverage = document.querySelector('#coverage');
  const result = valuation.querySelector('.service-result');
  const repairs = valuation.elements.repairs;
  const currentAds = () => market[key()+year.value];
  function refresh() {
    const years = Object.keys(market).filter(id=>id.startsWith(key())).map(id=>id.split('/')[2]);
    const complete = make.value.trim() && model.value.trim() && year.value.length===4 && year.validity.valid;
    result.hidden = true;
    if(complete && !currentAds()) {
      coverage.textContent = 'Sin referencias para este vehículo.' + (years.length ? ' Años disponibles: '+years.join(', ')+'.' : '');
    } else if(years.length) {
      coverage.textContent = 'Años con precios disponibles: '+years.join(', ')+'.';
    } else {
      coverage.textContent = 'Elige marca y modelo para comprobar los años disponibles.';
    }
  }
  for(const input of [make,model,year,km]) input.addEventListener('input',refresh);
  document.querySelector('#example').addEventListener('click',()=>{
    make.value='Citroën';
    model.value='C3';
    year.value=2021;
    km.value=80000;
    repairs.value=0;
    refresh();
    valuation.requestSubmit();
  });
  refresh();
  valuation.addEventListener('submit',event=>{
    event.preventDefault();
    if (!normalize(make.value) || !normalize(model.value)) {
      showResult(valuation,'Completa la marca y el modelo.');
      return;
    }
    const ads=currentAds();
    if(!ads) {
      showResult(valuation,'Todavía no hay suficientes datos para valorar este modelo y año.');
      return;
    }
    const rows=nearestAds(ads,km.valueAsNumber);
    const prices=rows.map(row=>row[1]).sort((a,b)=>a-b);
    const costs=repairs.valueAsNumber;
    result.replaceChildren();
    result.hidden=false;
    function add(tag,text){
      const element=document.createElement(tag);
      element.textContent=text;
      result.append(element);
      return element;
    }
    add('p',make.value+' '+model.value+' · '+year.value+' · '+numbers.format(km.valueAsNumber)+' km');
    if(costs<prices[1]){
      add('strong',euros.format(prices[1]-costs)+' orientativos');
    } else {
      add('strong','Las reparaciones igualan o superan la mediana');
    }
    add('p','Rango anunciado: '+euros.format(prices[0])+' – '+euros.format(prices[2]));
    add('p','Mediana: '+euros.format(prices[1])+' · Reparaciones descontadas: '+euros.format(costs));
    add('p','Los tres anuncios más próximos por kilometraje entre '+ads.length+' referencias de Coches.net consultadas el 10/12/2026.' );
    const list=add('ul','');
    for(const [distance,price] of rows){
      const row=document.createElement('li');
      row.textContent=numbers.format(distance)+' km · '+euros.format(price);
      list.append(row);
    }
    if(Math.abs(rows[0][0]-km.valueAsNumber)>30000) add('p','El kilometraje más cercano difiere en más de 30.000 km. Referencia poco representativa.');
    add('p','Estimación a partir de precios anunciados. El motor, el acabado y el estado pueden cambiar el valor final. La oferta de compra requiere revisión.');
    const link=add('a','Consultar la fuente en Coches.net');
    link.href='https://www.coches.net/'+key()+'segunda-mano/'+year.value+'/';
    link.target='_blank';
    link.rel='noopener';
    result.scrollIntoView({block:'nearest'});
  });
}

const menuButton = document.querySelector('.menu-toggle');
const navigation = document.querySelector('#navigation');
function toggleNavigation(open) {
  menuButton.setAttribute('aria-expanded',String(open));
  menuButton.textContent = open ? 'Cerrar' : 'Menú';
  navigation.classList.toggle('open',open);
}
menuButton.addEventListener('click',()=>toggleNavigation(!navigation.classList.contains('open')));
navigation.addEventListener('click',()=>toggleNavigation(false));
document.addEventListener('keydown',event=>{
  if(event.key==='Escape' && navigation.classList.contains('open')){
    toggleNavigation(false);
    menuButton.focus();
  }
});
document.addEventListener('click',event=>{
  if(!event.target.closest('.top')) toggleNavigation(false);
});
document.addEventListener('focusin',event=>{
  if(!event.target.closest('.top')) toggleNavigation(false);
});
const requestedCar = new URLSearchParams(location.search).get('coche');
const stock = document.querySelector('[data-stock]');
if (stock && vehicles.some(car => car.name === requestedCar)) {
  stock.value = requestedCar;
  stock.dispatchEvent(new Event('change'));
}

if(connected){
  for(const source of document.querySelectorAll('#valuation-form,#finance-form')){
    const follow=document.querySelector('#follow');
    const result=source.querySelector('.service-result');
    const update=()=>{follow.hidden=result.hidden;follow.querySelector('output').textContent=''};
    new MutationObserver(update).observe(result,{attributes:true,attributeFilter:['hidden'],childList:true});
    follow.onsubmit=async event=>{
      event.preventDefault();
      if(result.hidden)return;
      const submit=follow.querySelector('button');
      submit.disabled=true;
      const isLoan=source.id==='finance-form';
      const fields=source.elements;
      const details=isLoan ? [fields.vehicle.value,fields.price.value+' €',fields.deposit.value+' € de entrada',fields.months.value+' meses',fields.rate.value+' % TIN',result.innerText].join(' · ') : [fields.make.value,fields.model.value,fields.year.value,fields.km.value+' km',result.innerText].join(' · ');
      try{
        await sendRequest(follow,isLoan?'financiacion':'tasaciones',details.slice(0,1200));
        follow.reset();
        follow.querySelector('output').textContent='Solicitud recibida.';
      }catch(error){follow.querySelector('output').textContent=error.message}
      finally{submit.disabled=false}
    };
  }
}
}
initialize();

async function displayContact(){
  const container=document.querySelector('#contact-links');
  if(!container || location.protocol==='file:')return;
  try{
    const response=await fetch('/api/contact');
    if(!response.ok)return;
    const c=await response.json();
    const channels=[
      ['Llamar',c.phone,'tel:'+c.phone],
      ['WhatsApp',c.whatsapp,'https://wa.me/'+c.whatsapp?.slice(1)],
      ['Instagram',c.instagram && '@'+c.instagram,'https://www.instagram.com/'+encodeURIComponent(c.instagram)+'/'],
      ['Correo',c.email,'mailto:'+c.email],
      ['Cómo llegar',c.address,'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(c.address)]
    ];
    for(const [label,value,href] of channels){
      if(!value)continue;
      const link=document.createElement('a');
      link.href=href;
      const title=document.createElement('strong');
      title.textContent=label;
      const detail=document.createElement('span');
      detail.textContent=value;
      link.append(title,detail);
      container.append(link);
    }
    container.hidden=!container.childElementCount;
  }catch{}
}
displayContact();

async function loadQuestions(){
  const list=document.querySelector('#faq-list');
  if(!list || location.protocol==='file:')return;
  try{
    const response=await fetch('/api/faq');
    if(!response.ok)return;
    const questions=await response.json();
    if(!Array.isArray(questions))return;
    const entries=questions.map(({question,answer})=>{
      const details=document.createElement('details');
      const summary=document.createElement('summary');
      const paragraph=document.createElement('p');
      summary.textContent=question;
      paragraph.textContent=answer;
      details.append(summary,paragraph);
      return details;
    });
    list.replaceChildren(...entries);
    document.querySelector('#preguntas').hidden=!entries.length;
    document.querySelector('#faq-link').hidden=!entries.length;
  }catch{}
}
loadQuestions();
