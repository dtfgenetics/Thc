// Public status only: never fetch pending datasets or interpret candidate releases as published.
export function bindObservationStatus(target, events=window) {
  if (!target) return () => {};
  const reset=()=>{target.textContent='Select an anatomical structure to check scientific observation availability.';};
  const selection=event=>{
    const id=event.detail?.id;
    if(typeof id!=='string'||!id||id==='whole'){reset();return;}
    target.textContent='No authorized anatomical observation release is connected to this inspector. This does not mean scientific research is absent.';
  };
  reset();
  events.addEventListener('plant-atlas:selection',selection);
  return ()=>events.removeEventListener('plant-atlas:selection',selection);
}
if(typeof document!=='undefined'&&typeof window!=='undefined')bindObservationStatus(document.querySelector('[data-observation-status]'));
