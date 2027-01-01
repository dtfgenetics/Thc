// Deterministic animation clock; gameplay owns simulation time.
export function createAnimationController(clips, initial, emit = () => {}) {
  const table = new Map();
  for (const [id, clip] of Object.entries(clips)) {
    if (!Array.isArray(clip.frames) || !clip.frames.length || clip.frames.some(f=>!Number.isFinite(f.durationMs)||f.durationMs<=0)) throw new TypeError('Invalid clip: '+id);
    table.set(id, structuredClone(clip));
  }
  let id, index=0, elapsed=0, finished=false;
  function play(next, restart=false) {
    if (!table.has(next)) throw new Error('Unknown clip: '+next);
    if (id===next && !restart) return;
    id=next;index=0;elapsed=0;finished=false;
    const event=table.get(id).frames[0].event;
    if(event) emit(event);
  }
  function snapshot(){return {id,index,elapsed,finished,frame:structuredClone(table.get(id).frames[index])};}
  function advance(ms) {
    if(!Number.isFinite(ms)||ms<0||ms>1000) throw new RangeError('Invalid animation step');
    if(finished)return snapshot();
    elapsed+=ms;
    let transitions=0;
    while(!finished && elapsed>=table.get(id).frames[index].durationMs){
      if(++transitions>10000)throw new Error('Animation transition budget exceeded');
      const clip=table.get(id);
      elapsed-=clip.frames[index].durationMs;
      if(index+1===clip.frames.length){
        if(!clip.loop){finished=true;elapsed=0;break;}
        index=0;
      }else index++;
      const event=clip.frames[index].event;
      if(event)emit(event);
    }
    return snapshot();
  }
  play(initial);
  return Object.freeze({play,advance,snapshot});
}
