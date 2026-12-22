// A tap must belong to one primary pointer and must never follow a drag or pinch.
export function createAtlasTapTracker(){
 let start=null;
 const moved=e=>Math.hypot(e.clientX-start.x,e.clientY-start.y)>6;
 return {
  down(e){start=e.isPrimary&&e.button===0?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;},
  move(e){if(start&&e.pointerId===start.id&&moved(e))start=null;},
  cancel(){start=null;},
  up(e){const tap=!!start&&e.isPrimary&&e.pointerId===start.id&&!moved(e);start=null;return tap;}
 };
}
