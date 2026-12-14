(function(root,factory){const api=factory(root.TransportCore);root.TransportIO=api;if(typeof module==='object'&&module.exports)module.exports=api;})(globalThis,function(Core){
  'use strict';
  const key=v=>Core.norm(v).replace(/[^A-Z0-9]/g,'');
  function table(XLSX,book,name){const sheet=book.Sheets[name];return sheet?XLSX.utils.sheet_to_json(sheet,{header:1,raw:true,defval:null,blankrows:true}):[];}
  function load(XLSX,reportBuffer,controlBuffer,progress=()=>{}){
    progress('Leyendo la hoja GENERAL…');
    const names=XLSX.read(reportBuffer,{type:'array',bookSheets:true}).SheetNames; const general=names.find(n=>Core.norm(n)==='GENERAL'); if(!general)throw Error('Falta la hoja General.'); const report=XLSX.read(reportBuffer,{type:'array',cellFormula:false,cellHTML:false,cellStyles:false,sheets:[general]});
    if(!report.Sheets[general])throw Error('El reporte debe contener la hoja GENERAL.');
    const daily=Core.parseDaily(table(XLSX,report,general));
    progress('Leyendo el histórico del control…');
    const control=XLSX.read(controlBuffer,{type:'array',cellFormula:false,cellHTML:false,cellStyles:false,sheets:['DATA','Tablas 3','OSR','CARGO','PAGOS']});
    if(!control.Sheets.DATA)throw Error('El control debe contener la hoja DATA.');
    const data=table(XLSX,control,'DATA');
    const hi=data.findIndex(r=>r.some(v=>key(v)==='PLACA')&&r.some(v=>key(v)==='COSTORUTA')&&r.some(v=>key(v)==='CAPTADOR'));
    if(hi<0)throw Error('No se encuentran los encabezados esperados en DATA.');
    const heads=data[hi].map(key),mapping=Core.HEADERS.map(h=>heads.indexOf(key(h)));
    if([0,9,10,13,15,16].some(i=>mapping[i]<0))throw Error('Faltan FECHA, PLACA, PROPIO/CAPTADOR, TIPO DE UNIDAD, PROVEEDOR o CAPTADOR en DATA.');
    const history=data.slice(hi+1).map(r=>mapping.map(i=>i<0?null:r[i]));
    const zones={},units={},baseline={},supplements={};
    for(const r of table(XLSX,control,'Tablas 3').slice(2)){
      if(r[1]&&r[2]&&Core.number(r[3])!==null)units[Core.plate(r[1])]={type:r[2],capacity:Core.number(r[3])};
      if(r[5]&&r[6])zones[Core.route(r[5])]=String(r[6]).trim();
      const price=Core.number(r[12]);
      if(r[9]&&r[10]&&r[11]&&price!==null){const k=[Core.norm(r[9]),Core.type(r[10]),Core.route(r[11])].join('|');(baseline[k]??=[]).push(price);(supplements[k]??=[]).push(price);}
    }
    const admin={osr:{},cargo:{},pagos:{}};
    const add=(which,k,value)=>{if(k)(admin[which][Core.norm(k)]??=[]).push(value);};
    for(const r of table(XLSX,control,'OSR').slice(1))if(r[34])add('osr',r[34],[Core.dateISO(r[5]),r[6]===null?null:String(r[6])]);
    for(const r of table(XLSX,control,'CARGO').slice(5))if(r[12])add('cargo',r[12],[Core.dateISO(r[1])]);
    for(const r of table(XLSX,control,'PAGOS').slice(1))if(r[12])add('pagos',r[12],[Core.dateISO(r[0])]);
    progress('Consolidando sedes, placas y rutas…');
    return {daily,history,zones,units,baseline,supplements,admin,historyCount:history.filter(r=>Core.dateISO(r[0])&&Core.plate(r[9])).length};
  }
  async function exportXlsx(ExcelJS,records,date,controlBuffer){
    let template=null;
    if(controlBuffer){const source=new ExcelJS.Workbook();await source.xlsx.load(controlBuffer);const ws=source.getWorksheet("DATA");if(!ws)throw Error("No se encuentra DATA para copiar su formato.");let header;ws.eachRow((row)=>{if(!header&&row.values.some(v=>key(v)==="PLACA")&&row.values.some(v=>key(v)==="COSTORUTA"))header=row;});if(!header)throw Error("No se encuentra el encabezado del CC.");const columns=Core.HEADERS.map(h=>header.values.findIndex(v=>key(v)===key(h)));let sample;ws.eachRow(row=>{if(row.number>header.number&&Core.dateISO(row.getCell(columns[0]).value)&&row.getCell(columns[9]).value)sample=row;});if(!sample)throw Error("El CC no contiene filas de datos para copiar el formato.");const clone=v=>JSON.parse(JSON.stringify(v));template={height:sample.height??ws.properties.defaultRowHeight??15,headerHeight:header.height??ws.properties.defaultRowHeight??15,columns:columns.map(c=>({width:ws.getColumn(c).width,hidden:ws.getColumn(c).hidden,header:clone(header.getCell(c).style),style:clone(sample.getCell(c).style)}))};}

    const book=new ExcelJS.Workbook();book.creator='Control de Transporte';book.subject='Consolidado diario de transporte';
    const sh=book.addWorksheet('CONTROL DIARIO',{views:[{state:'frozen',ySplit:1,xSplit:2}],properties:{defaultRowHeight:21}});
    sh.columns=Core.HEADERS.map((h,i)=>({header:h,key:'c'+i,width:[0,33,35,36].includes(i)?15:[8,15,16,17,23,37].includes(i)?30:[5,6,7,13,14,18].includes(i)?24:18}));
    sh.getRow(1).height=44;sh.getRow(1).eachCell(c=>{c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF173E35'}};c.font={name:'Arial',size:11,bold:true,color:{argb:'FFFFFFFF'}};c.alignment={vertical:'middle',horizontal:'center',wrapText:true};});
    const dates=new Set([0,33,35,36]),amounts=new Set([21,22,24,26,28,29,38]),integer=new Set([11,12,19,20]);
    records.forEach((record,index)=>{
      const values=record.values.map((v,i)=>dates.has(i)&&v?new Date(Core.dateISO(v)+'T12:00:00Z'):v);
      const row=sh.addRow(values);row.height=25;
      row.eachCell({includeEmpty:true},(cell,col)=>{
        const i=col-1;cell.font={name:'Arial',size:11,color:{argb:'FF19342C'}};cell.alignment={vertical:'middle',horizontal:typeof cell.value==='number'?'right':'left'};
        if(index%2===1)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF2F7F4'}};
        if(dates.has(i))cell.numFmt='dd/mm/yyyy';if(amounts.has(i))cell.numFmt='"S/ "#,##0.00';if(integer.has(i))cell.numFmt='0';if(i===27)cell.numFmt='0.0%';
        if(template){cell.style=JSON.parse(JSON.stringify(template.columns[i].style));row.height=template.height;}
        if(record.computedFlags.includes(i)||(i===15&&record.providerChanged)){cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFE9A6'}};if(!template)cell.font={name:'Arial',size:11,color:{argb:'FF765000'}};}
        if(i===37&&!template){cell.alignment={vertical:'middle',wrapText:true};if(cell.value)row.height=46;}
      });
    });
    sh.autoFilter={from:'A1',to:{row:Math.max(1,sh.rowCount),column:39}};
    if(template){sh.getRow(1).height=template.headerHeight;template.columns.forEach((c,i)=>{const column=sh.getColumn(i+1);if(c.width!==undefined)column.width=c.width;column.hidden=!!c.hidden;sh.getRow(1).getCell(i+1).style=JSON.parse(JSON.stringify(c.header));});}else sh.getColumn(38).width=64;sh.pageSetup={orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0};
    const bytes=await book.xlsx.writeBuffer();return bytes;
  }
  return {load,exportXlsx};
});
