import {collectCultivationRecord,CultivationStorageError,loadCultivationData} from './thc-cultivation-data-store-v1.mjs';
import {
  manualMeasurementToCultivationRecord,
  telemetryPacketToCultivationRecord,
  toolResultToCultivationRecord
} from './thc-cultivation-data-bridge-v1.mjs';

function resolvedContext(thc=globalThis.window?.THC){
  const context=thc?.context?.get?.()||{};
  const growlens=thc?.growlens?.resolve?.()||{};
  return {
    plantId:growlens.plantId||null,
    cycleId:growlens.cycleId||null,
    spaceId:growlens.spaceId||null,
    zone:String(context.zone||'').trim()||null,
    stage:String(context.stage||'').trim()||null,
    cultivar:String(context.cultivar||'').trim()||null
  };
}

function valuesWithContext(values,context){
  return {
    ...(values&&typeof values==='object'?values:{}),
    ...(context.cultivar?{cultivar:context.cultivar}:{})
  };
}

// Some tools have their own independently saved journal. A shared-history
// failure must not interrupt the remainder of their save/render handler or
// imply the shared record was saved. Keep the warning separate from route
// status messages that may be updated after this call.
function collectForTool(record,options){
  try{
    const records=collectCultivationRecord(record,options);
    return {record,count:records.length,saved:true};
  }catch(error){
    if(!(error instanceof CultivationStorageError))throw error;
    const doc=options.document??globalThis.document;
    const parent=doc?.querySelector?.('main')??doc?.body;
    if(!parent)throw error;
    let warning=doc.getElementById('thc-cultivation-history-warning');
    if(!warning){
      warning=doc.createElement('p');
      warning.id='thc-cultivation-history-warning';
      warning.setAttribute('role','alert');
      warning.className='panel';
      parent.prepend(warning);
    }
    warning.textContent='Shared history was not saved. '+error.message+' Do not clear browser storage. Export any available tool records before attempting recovery.';
    return {record,count:null,saved:false,error};
  }
}

export function collectManualCultivationMeasurement(input={},options={}){
  const context=resolvedContext(options.thc);
  const record=manualMeasurementToCultivationRecord({
    ...input,
    plantId:input.plantId??context.plantId,
    cycleId:input.cycleId??context.cycleId,
    spaceId:input.spaceId??context.spaceId,
    zone:input.zone??context.zone,
    stage:input.stage??context.stage,
    values:valuesWithContext(input.values,context)
  });
  return collectForTool(record,options);
}

export function collectCultivationToolResult(input={},options={}){
  const context=resolvedContext(options.thc);
  const record=toolResultToCultivationRecord({
    ...input,
    plantId:input.plantId??context.plantId,
    cycleId:input.cycleId??context.cycleId,
    spaceId:input.spaceId??context.spaceId,
    zone:input.zone??context.zone,
    stage:input.stage??context.stage,
    values:valuesWithContext(input.values,context)
  });
  return collectForTool(record,options);
}

export function collectTelemetryCultivationPacket(packet,contextInput={},options={}){
  const context=resolvedContext(options.thc);
  const record=telemetryPacketToCultivationRecord(packet,{
    ...contextInput,
    plantId:contextInput.plantId??context.plantId,
    cycleId:contextInput.cycleId??context.cycleId,
    spaceId:contextInput.spaceId??context.spaceId,
    zone:contextInput.zone??context.zone??packet?.zone??null,
    stage:contextInput.stage??context.stage,
    values:valuesWithContext(contextInput.values,context)
  });
  return collectForTool(record,options);
}

export function cultivationDataCount(options={}){
  return loadCultivationData(options).length;
}
