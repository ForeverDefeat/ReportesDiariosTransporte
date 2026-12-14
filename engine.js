(function(root,factory){const api=factory();root.TransportCore=api;if(typeof module==='object'&&module.exports)module.exports=api;})(globalThis,function(){
  'use strict';
  const HEADERS=['FECHA','DIA.SEM','CAMPAÑA','MES Y AÑO','SEMANA','TIPO DE SERVICIO','DETALLE DE SERVICIO','LABOR','SEDE','PLACA','PROPIO/ CAPTADOR','CAPACIDAD REAL','CAPACIDAD PAGO','TIPO DE UNIDAD','TIPO DE UNIDAD PAGO','PROVEEDOR','CAPTADOR','RUTA','ZONA DE PROCEDENCIA','# DE PERSONAS','ASIENTOS LIBRES','COSTO RUTA','SUBSIDIO','Código','TARIFA','TIPO DE PAGO','COSTO PERSONA','% EFICIENCIA','MONTO FACTURADO','VARIACIÓN TARIFARIA','FACTURA','ESTADO','FACT.','FECHA OSR','N° OSR','FECHA DE CARGO','FECHA DE PAGO','OBSERVACIONES','COSTO OBJETIVO'];
  const ALLOWED=['CHALLAPAMPA','EL ARENAL','LAS CASUARINAS'];
  const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[–—]/g,'-').replace(/\s+/g,' ').trim();
  const text=v=>String(v??'').trim();
  const number=v=>{if(v===null||v===undefined||String(v).trim()==='')return null;const n=Number(typeof v==='string'?v.replace(',','.'):v);return Number.isFinite(n)?n:null;};
  const money=n=>Math.round((n+Number.EPSILON)*100)/100;
  const plate=v=>norm(v).replace(/[^A-Z0-9]/g,'');
  const headerKey=v=>norm(v).replace(/[^A-Z0-9]/g,'');
  const type=v=>{const s=norm(v).replace(/\s/g,'');if(['BUS','BUSES','OMNIBUS'].includes(s))return'BUS';if(['MINIBUS','MINIBUSES'].includes(s))return'MINIBUS';if(['COUSTER','CUSTER','COSTER','COASTER'].includes(s))return'COUSTER';if(['COMBI/VAN','COMBI','VAN','COMBIVAN'].includes(s))return'COMBI/VAN';return norm(v);};
  const baseRoute=v=>norm(v).replace(/\s*-\s*/g,' - ').replace(/\s+/g,' ').trim();
  const aliases={
    'ALAMO':'EL ALAMO','EL ALAMO':'EL ALAMO','AV 7':'AV. 7','AV.7':'AV. 7','AVENIDA 7':'AV. 7',
    'AV 7 - SANTO DOMINGO':'AV. 7 - SANTO DOMINGO','AV.7 - SANTO DOMINGO':'AV. 7 - SANTO DOMINGO','AV. 7- SANTO DOMINGO':'AV. 7 - SANTO DOMINGO',
    'CERCADO ICA':'CERCADO DE ICA','CERCADO DE ICA (OVALO DEL PICASSO O FISCALIA)':'CERCADO DE ICA','CERCADO DE ICA (OVALO DEL PICASSO O FISCAL)':'CERCADO DE ICA',
    'PARCONA - TINGUINA':'PARCONA - TINGUINA / TINGUINA - PARCONA','TINGUINA - PARCONA':'PARCONA - TINGUINA / TINGUINA - PARCONA'
  };
  const route=v=>{const s=baseRoute(v);return aliases[s]||s;};
  const missing=v=>v===null||v===undefined||text(v)===''||/^-+$/.test(text(v))||['N/A','#N/A','#VALUE!','#REF!'].includes(norm(v));
  function dateISO(v){
    if(v instanceof Date&&!Number.isNaN(v.getTime()))return v.toISOString().slice(0,10);
    if(typeof v==='number'&&v>0&&v<100000)return new Date(Date.UTC(1899,11,30)+Math.floor(v)*86400000).toISOString().slice(0,10);
    const s=text(v);let m=/^(\d{4})-(\d{2})-(\d{2})/.exec(s),y,mo,d;
    if(m){[,y,mo,d]=m;}else {m=/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/.exec(s);if(!m)return null;[,d,mo,y]=m;}
    const x=new Date(Date.UTC(+y,+mo-1,+d));return x.getUTCFullYear()===+y&&x.getUTCMonth()===+mo-1&&x.getUTCDate()===+d?x.toISOString().slice(0,10):null;
  }
  function weekLabel(iso){const d=new Date(iso+'T00:00:00Z'),jan=new Date(Date.UTC(d.getUTCFullYear(),0,1));return d.getUTCFullYear()+'-'+(Math.floor(((d-jan)/86400000+jan.getUTCDay())/7)+1);}
  function category(n){return n>=37?'BUS':n>=24?'MINIBUS':n>=20?'COUSTER':n>=12?'COMBI/VAN':'COMBI/VAN';}
  const priceField=t=>({'BUS':'bus','MINIBUS':'minibus','COUSTER':'couster','COMBI/VAN':'van'}[type(t)]);
  function catalogMap(catalog){return Object.fromEntries(catalog.routes.map(r=>[route(r.name),r]));}
  function indexHistory(rows,iso){
    const map={},providers={};
    for(const h of rows){const dt=dateISO(h[0]),p=plate(h[9]);if(!dt||dt>=iso||!p)continue;
      if(!missing(h[15]))(providers[p]??=new Set()).add(norm(h[15]));
      if(!map[p]||dt>map[p].date)map[p]={date:dt,rows:[h]};else if(dt===map[p].date)map[p].rows.push(h);
    }
    for(const p in map){const item=map[p],fingerprints=new Set(item.rows.map(h=>[10,13,15,16].map(i=>norm(h[i])).join('|')));item.conflict=fingerprints.size>1;item.row=item.rows.at(-1);item.changed=(providers[p]?.size||0)>1;delete item.rows;}
    return map;
  }
  function parseDaily(matrix){
    const h=matrix.findIndex(r=>r.some(v=>headerKey(v)==='FUNDO')&&r.some(v=>headerKey(v)==='PLACA')&&r.some(v=>headerKey(v)==='TIPOCAPTADOR'));
    if(h<0)throw Error('No se encuentran FUNDO, PLACA, TIPO / CAPTADOR, RUTA y #PERSONAS en GENERAL.');
    const headers=matrix[h].map(headerKey),required=['FUNDO','PLACA','TIPOCAPTADOR','RUTA','PERSONAS'],indices=required.map(k=>headers.indexOf(k));
    if(indices.some(i=>i<0))throw Error('Faltan columnas requeridas en la hoja GENERAL.');
    const records=[];
    for(let i=h+1;i<matrix.length;i++){const r=matrix[i];if(indices.every(c=>missing(r[c])))continue;
      records.push({sourceRow:i+1,sede:norm(r[indices[0]]),placa:norm(r[indices[1]]),captador:text(r[indices[2]]),ruta:norm(r[indices[3]]),personas:number(r[indices[4]])});}
    return records;
  }
  function prepare(data,settings,catalog){
    const iso=dateISO(settings.date);if(!iso)throw Error('Indica una fecha válida para el servicio.');
    const selected=settings.sedes===undefined?ALLOWED:[...new Set(settings.sedes.map(norm))];
    if(!selected.length)throw Error('Selecciona al menos un fundo o sede.');
    const history=indexHistory(data.history,iso),groups=new Map();let included=0,excluded=0;
    for(const r of data.daily){if(!selected.includes(norm(r.sede))){excluded++;continue;}included++;
      if(!plate(r.placa))throw Error('Falta la placa en GENERAL, fila '+r.sourceRow+'. Corrige el reporte antes de consolidar.');
      if(r.personas===null||r.personas<0||!Number.isInteger(r.personas))throw Error('Cantidad de personas inválida en GENERAL, fila '+r.sourceRow+'.');
      if(!text(r.ruta))throw Error('Falta la ruta en GENERAL, fila '+r.sourceRow+'.');
      const key=String(included);
      if(!groups.has(key))groups.set(key,{...r,personas:0,sourceRows:[],inputCaptors:[]});
      const g=groups.get(key);g.personas+=r.personas;g.sourceRows.push(r.sourceRow);g.inputCaptors.push(r.captador);
    }
    const records=[];
    for(const g of groups.values()){
      const h=history[plate(g.placa)],hist=h&&!h.conflict?h.row:null,v=Array(39).fill(null);
      v[0]=iso;v[8]=g.sede;v[9]=g.placa;v[17]=g.ruta;v[19]=g.personas;
      v[16]=g.captador; if(hist)for(const i of [10,11,12,13,15])v[i]=missing(hist[i])?null:hist[i];
      const record={id:'r'+records.length,values:v,manual:{},sourceRows:g.sourceRows,historicalCaptor:hist?hist[16]:null,historyDate:h?.date||null,historyConflict:!!h?.conflict,providerChanged:!!h?.changed,historyPayType:hist?type(hist[14]):null,historyCapacity:hist?number(hist[12]):null,baseIssues:[],flags:[]};
      if(hist&&norm(hist[16])!==norm(g.captador)){record.baseIssues.push('Verificar CAPTADOR: el histórico indica '+text(hist[16]));record.flags.push(16);}
      if(!h){record.baseIssues.push('Placa sin antecedente histórico anterior a la fecha del servicio');record.flags.push(10,11,13,15,16);}
      if(h?.conflict){record.baseIssues.push('Antecedentes contradictorios en la fecha histórica más reciente');record.flags.push(10,13,15,16);}
      if(h?.changed){record.baseIssues.push('La placa registra proveedores distintos en el histórico');record.flags.push(15);}
      records.push(recalculate(record,settings,catalog,data));
    }
    records.sort((a,b)=>selected.indexOf(norm(a.values[8]))-selected.indexOf(norm(b.values[8]))||a.sourceRows[0]-b.sourceRows[0]);
    return {records,stats:{source:data.daily.length,included,excluded,groups:records.length,people:records.reduce((n,r)=>n+r.values[19],0)},date:iso};
  }
  function recalculate(record,settings,catalog,context){
    const v=record.values.slice(),issues=record.baseIssues.slice(),flags=new Set(record.flags),manual=record.manual||{};
    const set=(i,value)=>v[i]=Object.hasOwn(manual,i)?manual[i]:value;
    for(const [i,value] of Object.entries(manual))v[+i]=value;
    const warn=(s,...indices)=>{issues.push(s);indices.forEach(i=>flags.add(i));};
    const d=new Date(v[0]+'T00:00:00Z'),months=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
    set(1,new Intl.DateTimeFormat('es-PE',{weekday:'long',timeZone:'UTC'}).format(d).toUpperCase());set(2,settings.campaign||null);set(3,months[d.getUTCMonth()]+'-'+d.getUTCFullYear());set(4,weekLabel(v[0]));set(5,settings.service||null);set(6,settings.detail||null);set(7,settings.labor||null);
    const n=number(v[19]),defaultType=type(v[13]),isEmpresa=norm(Object.hasOwn(manual,16)?manual[16]:record.historicalCaptor)==='EMPRESA',knownCaptor=!missing(Object.hasOwn(manual,16)?manual[16]:record.historicalCaptor);
    const paidType=isEmpresa?defaultType:category(n),perPerson=!isEmpresa&&n<12;
    set(14,knownCaptor?paidType:null);set(25,knownCaptor?(perPerson?'PERSONA':'FLETE'):null);
    if(!knownCaptor)warn('Completar CAPTADOR para determinar la regla de pago',16,14,21,22);
    const cat=catalogMap(catalog),r=cat[route(v[17])],field=priceField(paidType);
    const baseline=(context.baseline||{})[[norm(v[10]),defaultType,route(v[17])].join('|')];
    const supplements=settings.supplementControl?context.supplements||{}:{};
    const extra=supplements[[norm(v[10]),paidType,route(v[17])].join('|')];
    const fixed=number(r?.[field]),fallback=Array.isArray(extra)&&new Set(extra).size===1?number(extra[0]):null;
    let cost=null,sub=null;
    if(knownCaptor){
      if(perPerson){const rate=number(r?.person);if(rate!==null)cost=money(n*rate);else warn('Falta tarifa VAN por persona para la ruta',21);sub=0;}
      else {cost=fixed??fallback;if(cost===null)warn('Falta precio fijo de '+(paidType||'tipo de unidad')+' para la ruta',21);if(fixed===null&&fallback!==null)issues.push('Precio fijo completado con el tarifario del control');const sf=paidType==='BUS'?'subBus':paidType==='MINIBUS'?'subMinibus':'subSmall';sub=field?number(r?.[sf]):null;if(sub===null)warn('Falta subsidio para la categoría y ruta',22);}
    }
    set(21,cost);set(22,sub);
    const configured=number(settings.capacities?.[paidType]);
    const historical=record.historyPayType===paidType?record.historyCapacity:null;
    set(12,configured??historical);
    if(number(v[12])===null||number(v[12])<=0)warn('Capacidad de pago pendiente de definir',12,27);
    if(number(v[11])===null){const u=(context.units||{})[plate(v[9])];if(u&&type(u.type)===defaultType)set(11,u.capacity);}
    set(18,(context.zones||{})[route(v[17])]||null);
    if(!v[18])warn('Zona de procedencia pendiente',18);
    set(20,number(v[11])!==null?number(v[11])-n:null);
    if(number(v[20])<0&&v[20]!==null)issues.push('Revisar ocupación: el total diario supera la capacidad de un viaje');
    set(23,!missing(v[10])&&defaultType?text(v[10])+'-'+text(v[13])+'-'+text(v[17]):null);
    const base=Array.isArray(baseline)&&new Set(baseline).size===1?number(baseline[0]):null;
    set(24,base??number(r?.[priceField(defaultType)]));if(v[24]===null)warn('Tarifa de referencia pendiente',24,29);
    set(26,n>0&&number(v[21])!==null?number(v[21])/n:null);if(n===0)warn('Grupo sin personas: revisar el servicio',19,26);
    set(27,number(v[12])>0?n/number(v[12]):null);
    set(28,settings.amountMode==='sum'&&number(v[21])!==null&&number(v[22])!==null?money(number(v[21])+number(v[22])):null);
    if(v[28]===null)warn('Monto facturado pendiente de confirmar',28);
    set(29,number(v[24])!==null&&number(v[21])!==null?money(number(v[24])-number(v[21])):null);
    set(32,normalizeInvoice(v[30]));
    for(const i of [33,34,35,36])if(!Object.hasOwn(manual,i))v[i]=null;
    if(v[32]&&!missing(v[15])){
      const m=/([0-9]+)$/.exec(v[32]);const key=m?norm(v[15])+String(Number(m[1])):null;
      if(key)for(const [kind,targets] of [['osr',[33,34]],['cargo',[35]],['pagos',[36]]]){
        const found=context.admin?.[kind]?.[key]||[];const unique=[...new Map(found.map(x=>[JSON.stringify(x),x])).values()];
        if(unique.length===1){targets.forEach((i,j)=>set(i,unique[0][j]));}
        else if(unique.length>1)warn('Coincidencias múltiples para '+kind+' y factura',...targets);
      }
    }
    set(31,v[36]?'PAGADO':v[35]?'CONTABILIDAD':v[34]?'EN PROCESO':'PENDIENTE');
    set(38,number(settings.objective));
    const notes=text(manual[37]);v[37]=[...new Set(issues),notes].filter(Boolean).join(' · ');
    record.values=v;record.issues=[...new Set(issues)];record.computedFlags=[...flags].filter(i=>!Object.hasOwn(manual,i)||missing(manual[i]));record.review=record.issues.length>0;return record;
  }
  function normalizeInvoice(v){const s=norm(v);if(!s)return null;const m=/^(.+?)[-\s](\d+)$/.exec(s);return m?m[1]+'-'+m[2].padStart(4,'0'):s;}
  return {HEADERS,ALLOWED,norm,number,plate,type,route,dateISO,weekLabel,category,parseDaily,indexHistory,prepare,recalculate,normalizeInvoice};
});
