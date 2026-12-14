globalThis.createLocalProcessor=function(){const bridge={onmessage:null,onerror:null}; const self={postMessage(data){setTimeout(()=>bridge.onmessage?.({data}),0);}};
let context=null,session=null,currentSettings=null,currentCatalog=null;
self.onmessage=async function(event){
  const {id,action,payload}=event.data;
  const progress=message=>self.postMessage({id,progress:message});
  try{
    let result;
    if(action==='sedes'){
      const names=XLSX.read(payload.report,{type:'array',bookSheets:true}).SheetNames;
      const general=names.find(n=>TransportCore.norm(n)==='GENERAL');
      if(!general)throw Error('El reporte debe contener la hoja General.');
      const book=XLSX.read(payload.report,{type:'array',sheets:[general],cellFormula:false,cellHTML:false});
      const rows=TransportCore.parseDaily(XLSX.utils.sheet_to_json(book.Sheets[general],{header:1,defval:null}));
      result={sedes:[...new Set(rows.map(r=>r.sede).filter(Boolean))].sort()};
    }else if(action==='process'){
      currentSettings=payload.settings;currentCatalog=payload.catalog;
      context=TransportIO.load(XLSX,payload.report,payload.control,progress);context.controlBuffer=payload.control;
      session=TransportCore.prepare(context,currentSettings,currentCatalog);
      result={...session,historyCount:context.historyCount};
    }else if(action==='settings'){
      if(!context)throw Error('Carga los dos archivos primero.');
      const corrections=new Map((session?.records||[]).map(r=>[JSON.stringify([session.date,r.values[8],r.values[9],r.values[17],r.sourceRows]),r.manual]));
      currentSettings=payload.settings;currentCatalog=payload.catalog;session=TransportCore.prepare(context,currentSettings,currentCatalog);
      for(const record of session.records){
        const previous=corrections.get(JSON.stringify([session.date,record.values[8],record.values[9],record.values[17],record.sourceRows]));
        if(previous){Object.assign(record.manual,previous);TransportCore.recalculate(record,currentSettings,currentCatalog,context);}
      }
      result={...session,historyCount:context.historyCount};
    }else if(action==='update'){
      const record=session?.records.find(r=>r.id===payload.recordId);if(!record)throw Error('No se encuentra la fila seleccionada.');
      Object.assign(record.manual,payload.changes);result=TransportCore.recalculate(record,currentSettings,currentCatalog,context);
    }else if(action==='export'){
      if(!session?.records.length)throw Error('No hay registros para descargar.');
      progress('Preparando las 39 columnas y el formato del Excel…');
      const bytes=await TransportIO.exportXlsx(ExcelJS,session.records,session.date,context.controlBuffer);const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
      self.postMessage({id,result:{buffer,date:session.date}},[buffer]);return;
    }else throw Error('Acción no reconocida.');
    self.postMessage({id,result});
  }catch(error){self.postMessage({id,error:error.message||'No se pudo procesar el archivo.'});}
};

return Object.assign(bridge,{postMessage(data){setTimeout(()=>self.onmessage({data}),0);},terminate(){}});};
globalThis.TransportDevice={native:false};