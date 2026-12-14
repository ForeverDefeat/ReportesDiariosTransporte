'use strict';
const $=id=>document.getElementById(id),Core=TransportCore;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const svg=name=>'<svg aria-hidden="true"><use href="#i-'+name+'"/></svg>';
const currency=v=>v===null||v===undefined?'Pendiente':new Intl.NumberFormat('es-PE',{style:'currency',currency:'PEN'}).format(v);
const numeric=[11,12,19,20,21,22,24,26,27,28,29,38],dateFields=[0,33,35,36];
const readonly=new Set([0,1,3,4,8,9,14,17,20,21,22,23,24,25,26,27,29,31,32]);
const editGroups=[['Calendario y servicio',0,9],['Unidad, proveedor y ruta',9,19],['Personas y costos',19,30],['Facturación y seguimiento',30,39]];
const state={report:null,control:null,records:[],stats:null,busy:false,reviewOnly:false,editing:null,date:null,worker:null,requests:new Map(),sequence:0};
let catalog=structuredClone(TransportCatalog);
try{const saved=JSON.parse(localStorage.getItem('transport.catalog.v1')||'null');if(saved?.version===1&&Array.isArray(saved.routes)&&saved.routes.every(r=>typeof r.name==='string'))catalog=saved;}catch{}
function getSettings(){const capacities={};document.querySelectorAll('[data-capacity]').forEach(i=>capacities[i.dataset.capacity]=Core.number(i.value));return {sedes:[...document.querySelectorAll('[data-sede]:checked')].map(i=>i.value),date:$('serviceDate').value,campaign:$('campaign').value.trim(),service:$('service').value.trim(),detail:$('detail').value.trim(),labor:$('labor').value.trim(),amountMode:$('amountMode').value,objective:Core.number($('objective').value),supplementControl:$('supplementControl').checked,capacities};}
try{const saved=JSON.parse(localStorage.getItem('transport.settings.v1')||'null');if(saved){for(const id of ['campaign','service','detail','labor','amountMode','objective'])if(saved[id]!==undefined)$(id).value=saved[id]??'';for(const el of document.querySelectorAll('[data-capacity]'))el.value=saved.capacities?.[el.dataset.capacity]??'';$('supplementControl').checked=!!saved.supplementControl;}}catch{}
function saveSettings(){try{const s=getSettings();delete s.date;localStorage.setItem('transport.settings.v1',JSON.stringify(s));}catch{}$('campaignBadge').textContent='Campaña '+($('campaign').value||'por definir');}
saveSettings();

function invalidateSedes(){state.records=[];state.stats=null;$('results').hidden=true;$('emptyState').hidden=false;updateSedeCount();message('Selección de sedes actualizada. Genera el consolidado para aplicarla.');}
function updateSedeCount(){$('sedeCount').textContent=document.querySelectorAll('[data-sede]:checked').length+' sedes seleccionadas';}
function renderSedes(found=[]){const names=[...new Set(found.map(Core.norm).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'));$('sedeOptions').innerHTML=names.length?names.map(name=>'<label><input type="checkbox" data-sede value="'+esc(name)+'" '+(Core.ALLOWED.includes(name)?'checked':'')+'> '+esc(name)+'</label>').join(''):'<p>Carga el reporte diario para ver sus fundos o sedes.</p>';$('allSedes').disabled=!names.length;$('defaultSedes').disabled=!names.length;updateSedeCount();}
$('sedeOptions').addEventListener('change',invalidateSedes);
$('allSedes').addEventListener('click',()=>{document.querySelectorAll('[data-sede]').forEach(i=>i.checked=true);invalidateSedes();});
$('defaultSedes').addEventListener('click',()=>{document.querySelectorAll('[data-sede]').forEach(i=>i.checked=Core.ALLOWED.includes(i.value));invalidateSedes();});
renderSedes();

function message(text,kind=''){const el=$('message');el.hidden=!text;el.textContent=text;el.className='message '+kind;}
function busy(value){state.busy=value;$('processButton').disabled=value;$('exportButton').disabled=value;$('processButton').innerHTML=value?'Procesando…':svg('grid')+'Generar consolidado';}
function worker(){if(state.worker)return state.worker;const w=createLocalProcessor();state.worker=w;w.onmessage=event=>{const {id,progress,result,error}=event.data;if(progress){message(progress,'busy');return;}const request=state.requests.get(id);if(!request)return;state.requests.delete(id);error?request.reject(Error(error)):request.resolve(result);};w.onerror=event=>{for(const r of state.requests.values())r.reject(Error('No se pudo completar la lectura en este dispositivo. '+(event.message||'')));state.requests.clear();state.worker=null;w.terminate();};return w;}
function run(action,payload,transfer=[]){return new Promise((resolve,reject)=>{const id=++state.sequence;state.requests.set(id,{resolve,reject});try{worker().postMessage({id,action,payload},transfer);}catch(e){state.requests.delete(id);reject(e);}});}
function showView(name){for(const view of document.querySelectorAll('.view'))view.hidden=view.id!=='view-'+name;for(const button of document.querySelectorAll('[data-view]'))button.classList.toggle('active',button.dataset.view===name);if(name==='tarifas')renderRouteSelect();window.scrollTo({top:0,behavior:'smooth'});}
window.TransportHandleBack=()=>{if(state.busy){message('Espera a que termine el proceso actual.');return true;}if($('rowDialog').open){$('rowDialog').close();return true;}if($('view-consolidar').hidden){showView('consolidar');return true;}return state.records.length>0&&!confirm('¿Salir de la app? Guarda el Excel antes de salir para conservar el consolidado.');};
document.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>showView(button.dataset.view)));
document.querySelector('.brand').addEventListener('click',event=>{event.preventDefault();showView('consolidar');});
async function pickFile(which,file){if(!file)return;if(!/\.(xlsx|xlsm|xls)$/i.test(file.name)){message('Selecciona un archivo de Excel (.xlsx, .xlsm o .xls).','error');return;}if(file.size>50*1024*1024){message('El archivo supera 50 MB. Usa una copia del control con el histórico necesario.','error');return;}state[which]=file;$(which+'Name').textContent=file.name+' · '+(file.size/1024/1024<1?Math.ceil(file.size/1024)+' KB':(file.size/1024/1024).toFixed(1)+' MB');$(which+'Name').title=file.name;$(which+'Drop').classList.add('loaded');state.records=[];state.stats=null;$('results').hidden=true;$('emptyState').hidden=false;message('');if(which==='report'){renderSedes();busy(true);try{const buffer=await file.arrayBuffer();const result=await run('sedes',{report:buffer},[buffer]);if(state.report===file)renderSedes(result.sedes);}catch(e){message(e.message,'error');}finally{busy(false);}}}
for(const which of ['report','control']){$(which+'File').addEventListener('change',event=>pickFile(which,event.target.files[0]));const drop=$(which+'Drop');drop.addEventListener('dragover',event=>{event.preventDefault();drop.classList.add('drag');});drop.addEventListener('dragleave',()=>drop.classList.remove('drag'));drop.addEventListener('drop',event=>{event.preventDefault();drop.classList.remove('drag');pickFile(which,event.dataTransfer.files[0]);});}
$('todayButton').addEventListener('click',()=>{$('serviceDate').value=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'America/Lima'}).format(new Date());$('serviceDate').dispatchEvent(new Event('change'));});
$('serviceDate').addEventListener('change',()=>{if(state.records.length){state.records=[];$('results').hidden=true;$('emptyState').hidden=false;message('La fecha cambió. Genera nuevamente el consolidado para el día indicado.');}});
$('processButton').addEventListener('click',async()=>{
  if(state.busy)return;
  if(!catalog.routes.length){message('Importa primero tu tarifario CSV en Tarifas por ruta.','error');showView('tarifas');return;}
  if(!state.report||!state.control){message('Selecciona el reporte diario y el control de costos actualizado.','error');return;}
  if(!$('serviceDate').value){message('Indica la fecha del servicio.','error');$('serviceDate').focus();return;}
  const settings=getSettings();if(Object.values(settings.capacities).some(v=>v!==null&&(!Number.isInteger(v)||v<=0))){message('Las capacidades de pago deben ser números enteros mayores que cero.','error');$('settingsDetails').open=true;return;}
  busy(true);message('Preparando los archivos…','busy');saveSettings();
  try{const [report,control]=await Promise.all([state.report.arrayBuffer(),state.control.arrayBuffer()]);const result=await run('process',{report,control,settings,catalog},[report,control]);acceptResult(result);message('Consolidado generado. Revisa los campos por completar antes de descargar.');$('results').scrollIntoView({behavior:'smooth',block:'start'});}catch(e){message(e.message,'error');}finally{busy(false);}
});
function acceptResult(result){state.records=result.records;state.stats=result.stats;state.date=result.date;$('emptyState').hidden=true;$('results').hidden=false;$('stepLoad').className='done';$('stepReview').className='current';$('stepExport').className='';$('resultDate').textContent=new Intl.DateTimeFormat('es-PE',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(result.date+'T12:00:00Z')).toUpperCase();$('resultInfo').textContent=result.stats.included+' filas del reporte incluidas · '+result.stats.excluded+' de otras sedes excluidas · '+result.historyCount+' antecedentes disponibles';renderResults();}
function renderResults(){
  const rows=state.records,people=rows.reduce((s,r)=>s+Number(r.values[19]||0),0),pending=rows.filter(r=>r.review).length;
  const sum=i=>rows.reduce((s,r)=>s+(Core.number(r.values[i])??0),0),missing=i=>rows.filter(r=>Core.number(r.values[i])===null).length;
  const cards=[['Filas consolidadas',rows.length,people.toLocaleString('es-PE')+' personas'],['Costo de rutas',currency(sum(21)),missing(21)?missing(21)+' filas sin importe · parcial':'Importes con tarifa disponible'],['Subsidios',currency(sum(22)),missing(22)?missing(22)+' filas pendientes · parcial':'Según categoría de pago'],['Por completar',pending,pending?'Abre una fila para revisar sus campos':'Todas las filas tienen datos completos']];
  $('stats').innerHTML=cards.map((c,i)=>'<div class="stat"><span class="stat-label">'+esc(c[0])+'</span><strong>'+esc(c[1])+'</strong><small class="'+(i===3&&pending?'pending':'')+'">'+esc(c[2])+'</small></div>').join('');
  const query=Core.norm($('search').value),visible=rows.filter(r=>(!state.reviewOnly||r.review)&&(!query||Core.norm([r.values[8],r.values[9],r.values[15],r.values[16],r.values[17]].join(' ')).includes(query)));
  $('resultBody').innerHTML=visible.map(r=>{const v=r.values;return '<tr><td><strong>'+esc(v[9])+'</strong><small>'+esc(v[8])+'</small></td><td>'+esc(v[17])+'</td><td class="number">'+esc(v[19])+'</td><td><strong>'+esc(v[14]||'Pendiente')+'</strong><small>'+esc(v[25]||'Sin regla de pago')+'</small></td><td class="number '+(v[21]===null?'missing':'')+'">'+esc(currency(v[21]))+'</td><td class="number '+(v[22]===null?'missing':'')+'">'+esc(currency(v[22]))+'</td><td><span class="status '+(r.review?'review':'')+'">'+(r.review?'Por completar':'Completo')+'</span><small>'+r.issues.length+' avisos</small></td><td><button class="edit-row" data-row="'+r.id+'" aria-label="Revisar '+esc(v[9])+'">'+svg('edit')+'</button></td></tr>';}).join('')||'<tr><td colspan="8">No hay filas que coincidan con esta búsqueda.</td></tr>';
  $('tableCount').textContent=visible.length+' de '+rows.length+' filas';
}
$('search').addEventListener('input',renderResults);$('reviewFilter').addEventListener('click',()=>{state.reviewOnly=!state.reviewOnly;$('reviewFilter').setAttribute('aria-pressed',String(state.reviewOnly));renderResults();});
$('resultBody').addEventListener('click',event=>{const button=event.target.closest('[data-row]');if(button)openRow(button.dataset.row);});
function openRow(id){const record=state.records.find(r=>r.id===id);if(!record)return;state.editing=id;$('rowTitle').textContent=record.values[9]+' · '+record.values[8];$('rowIssues').innerHTML=record.issues.length?'<div class="issues-list"><strong>Datos para revisar</strong><ul>'+record.issues.map(i=>'<li>'+esc(i)+'</li>').join('')+'</ul></div>':'';
  $('rowFields').innerHTML=editGroups.map(([label,a,b],group)=>'<details '+(group===1?'open':'')+'><summary>'+esc(label)+'</summary><div class="form-grid">'+Core.HEADERS.slice(a,b).map((h,offset)=>{const i=a+offset,v=record.values[i],ro=readonly.has(i),kind=dateFields.includes(i)?'date':numeric.includes(i)?'number':'text';let value=v??'';if(kind==='number'&&value!==''&&typeof value==='number')value=i===27?Number(value.toFixed(4)):Number(value.toFixed(4));return '<label>'+esc(h)+'<input data-column="'+i+'" type="'+kind+'" value="'+esc(value)+'" '+(ro?'readonly aria-readonly="true"':'')+' '+(kind==='number'?'step="any"':'maxlength="400"')+(i===19?' min="0" step="1"':'')+'></label>';}).join('')+'</div></details>').join('');
  $('rowDialog').showModal();
}
for(const id of ['closeDialog','cancelDialog'])$(id).addEventListener('click',()=>$('rowDialog').close());
$('rowDialog').addEventListener('click',event=>{if(event.target===$('rowDialog'))$('rowDialog').close();});
$('rowForm').addEventListener('submit',async event=>{event.preventDefault();const record=state.records.find(r=>r.id===state.editing);if(!record)return;const changes={};for(const input of $('rowFields').querySelectorAll('input:not([readonly])')){const i=Number(input.dataset.column);let value=numeric.includes(i)?Core.number(input.value):input.value.trim()||null;if(i===19&&(value===null||value<0||!Number.isInteger(value))){input.reportValidity();message('El total de personas debe ser un entero mayor o igual que cero.','error');return;}const original=record.values[i];if(String(value??'')!==String(original??''))changes[i]=value;}
  try{busy(true);const updated=await run('update',{recordId:record.id,changes});state.records[state.records.findIndex(r=>r.id===updated.id)]=updated;renderResults();$('rowDialog').close();message('Cambios guardados en el consolidado.');}catch(e){message(e.message,'error');}finally{busy(false);}
});
$('exportButton').addEventListener('click',async()=>{
  if(state.busy)return;busy(true);message('Preparando el Excel…','busy');
  try{
    const result=await run('export',{}),filename='Control_transporte_'+result.date+'.xlsx';
    if(TransportDevice.native){
      const saved=await TransportDevice.saveExcel(result.buffer,filename);
      if(saved.cancelled){message('Guardado cancelado. El consolidado sigue disponible en la app.');return;}
    }else{
      const blob=new Blob([result.buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
      const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    }
    $('stepReview').className='done';$('stepExport').className='current';
    message(TransportDevice.native?'Excel guardado en la ubicación elegida. Los pendientes están resaltados.':'Excel preparado. Los valores pendientes están resaltados para revisión.');
  }catch(e){message(e.message,'error');}finally{busy(false);}
});
const priceFields=[['bus','BUS'],['minibus','MINIBUS'],['couster','COUSTER'],['van','COMBI/VAN']],personFields=[['person','VAN por persona']],subFields=[['subBus','BUS'],['subMinibus','MINIBUS'],['subSmall','COUSTER y VAN']];
function renderRouteSelect(selected){const old=selected||$('routeSelect').value;catalog.routes.sort((a,b)=>a.name.localeCompare(b.name,'es'));$('routeSelect').innerHTML=catalog.routes.map(r=>'<option value="'+esc(r.name)+'">'+esc(r.name)+'</option>').join('');if(catalog.routes.some(r=>r.name===old))$('routeSelect').value=old;renderTariff();}
function renderTariff(){const r=catalog.routes.find(r=>r.name===$('routeSelect').value);if(!r)return;for(const [id,fields] of [['fixedPrices',priceFields],['personPrice',personFields],['subsidyPrices',subFields]])$(id).innerHTML=fields.map(([key,label])=>'<label>'+esc(label)+' (S/)<input type="number" data-price="'+key+'" min="0" step="0.01" placeholder="Pendiente" value="'+esc(r[key]??'')+'"></label>').join('');$('tariffSaved').textContent='';}
$('routeSelect').addEventListener('change',renderTariff);
$('newRouteForm').addEventListener('submit',event=>{event.preventDefault();const name=Core.norm($('newRoute').value);if(!name)return;const match=catalog.routes.find(r=>Core.route(r.name)===Core.route(name));if(match){renderRouteSelect(match.name);return;}catalog.routes.push({name,bus:null,minibus:null,couster:null,van:null,person:null,subBus:null,subMinibus:null,subSmall:null});$('newRoute').value='';persistCatalog();renderRouteSelect(name);});
function persistCatalog(){localStorage.setItem('transport.catalog.v1',JSON.stringify(catalog));}
$('tariffForm').addEventListener('submit',async event=>{
  event.preventDefault();if(state.busy)return;
  const r=catalog.routes.find(r=>r.name===$('routeSelect').value),next={...r};
  for(const input of document.querySelectorAll('[data-price]'))next[input.dataset.price]=Core.number(input.value);
  let changes;try{changes=TransportTariffReview.changes(r,next);}catch(e){$('tariffSaved').textContent=e.message;return;}
  if(!changes.length){$('tariffSaved').textContent='No hay cambios de precios ni subsidios.';return;}
  const detail=changes.map(c=>c.label+': '+currency(c.before)+' → '+currency(c.after)).join('\n');
  if(!confirm('Verificar actualización de '+r.name+'\n\n'+detail+'\n\n¿Confirmas estos importes y su aplicación al consolidado abierto?'))return;
  Object.assign(r,next);catalog.reviewedAt=new Date().toISOString();persistCatalog();
  $('tariffSaved').textContent='Precios y subsidios confirmados. Guardados en este navegador.';
  if(state.records.length){try{busy(true);const result=await run('settings',{settings:getSettings(),catalog});acceptResult(result);$('tariffSaved').textContent='Tarifario confirmado y consolidado recalculado conservando tus correcciones.';}catch(e){$('tariffSaved').textContent='Tarifas guardadas; no se pudo recalcular: '+e.message;}finally{busy(false);}}
  renderTariffReview();
});
function renderTariffReview(){
 const columns=TransportTariffReview.columns;
 $('tariffReview').innerHTML='<h2>Verificación de precios y subsidios</h2><p>Importes vigentes en esta app. Vacío significa pendiente, no cero. Selecciona una ruta arriba para corregir sus importes.</p><div class="table-scroll" tabindex="0" role="region" aria-label="Precios y subsidios por ruta"><table class="guide-table"><thead><tr><th>Ruta</th>'+columns.map(([,label])=>'<th>'+esc(label)+'</th>').join('')+'</tr></thead><tbody>'+catalog.routes.map(r=>'<tr><td>'+esc(r.name)+'</td>'+columns.map(([key])=>'<td class="'+(r[key]===null?'missing':'')+'">'+esc(currency(r[key]))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div><p>COUSTER y COMBI/VAN comparten el mismo subsidio del tarifario.</p><p>Última actualización confirmada: '+esc(catalog.reviewedAt?new Date(catalog.reviewedAt).toLocaleString('es-PE'):'sin registrar')+'</p>';
 $('tariffReview').hidden=false;
}
$('verifyTariffs').addEventListener('click',renderTariffReview);

$('resetCatalog').addEventListener('click',()=>{if(!confirm('¿Borrar el tarifario guardado en este navegador? Tendrás que importar tu CSV de nuevo.'))return;catalog=structuredClone(TransportCatalog);persistCatalog();renderRouteSelect();state.records=[];$('results').hidden=true;$('emptyState').hidden=false;});
document.querySelectorAll('.settings input,.settings select').forEach(input=>input.addEventListener('change',()=>{saveSettings();if(state.records.length)message('Parámetros actualizados. Pulsa Generar consolidado para aplicarlos de nuevo.');}));


$('tariffCsv').addEventListener('change',async event=>{const file=event.target.files[0];if(!file||state.busy)return;try{const next=TransportCsv.parse(await file.text());if(!confirm('Importar '+next.routes.length+' rutas y reemplazar el tarifario local? El consolidado abierto se descartará para generarlo con los nuevos importes.'))return;localStorage.setItem('transport.catalog.v1',JSON.stringify(next));catalog=next;state.records=[];state.stats=null;$('results').hidden=true;$('emptyState').hidden=false;renderRouteSelect();renderTariffReview();$('csvStatus').textContent='Tarifario importado y guardado: '+next.routes.length+' rutas. Se recuperará al abrir la app en este navegador.';}catch(e){$('csvStatus').textContent='No se importó el archivo: '+e.message;}finally{event.target.value='';}});
$('csvTemplate').addEventListener('click',()=>{const blob=new Blob(['\uFEFF'+TransportCsv.headers.join(';')+'\r\n'],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='plantilla_tarifario.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
