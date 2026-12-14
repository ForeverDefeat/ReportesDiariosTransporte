(function(root){
  const fields={bus:'BUS',minibus:'MINIBUS',couster:'COUSTER',van:'COMBI/VAN',person:'VAN por persona',subBus:'Subsidio BUS',subMinibus:'Subsidio MINIBUS',subSmall:'Subsidio COUSTER/VAN'};
  function changes(previous,next){return Object.entries(fields).flatMap(([key,label])=>{const value=next[key];if(value!==null&&(typeof value!=='number'||!Number.isFinite(value)||value<0))throw Error('Importe inválido: '+label);return previous[key]===value?[]:[{key,label,before:previous[key]??null,after:value}];});}
  const columns=[['bus','Costo de ruta BUS'],['subBus','Subsidio BUS'],['minibus','Costo de ruta MINIBUS'],['subMinibus','Subsidio MINIBUS'],['couster','Costo de ruta COUSTER'],['subSmall','Subsidio COUSTER'],['van','Costo de ruta COMBI/VAN'],['subSmall','Subsidio COMBI/VAN'],['person','VAN por persona']];
  root.TransportTariffReview={fields,columns,changes};
  if(typeof module==='object')module.exports=root.TransportTariffReview;
})(globalThis);
