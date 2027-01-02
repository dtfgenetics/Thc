// Final results and rematch configuration are derived from game state, never from client claims.
export function summarizeMatch(state){
 if(state?.phase!=='finished'||!Array.isArray(state.players)||!Array.isArray(state.spaces))return null;
 const players=state.players.map(p=>({id:p.id,name:p.name,computer:!!p.computer,bankrupt:!!p.bankrupt,cash:Number(p.money)||0,properties:state.spaces.filter(s=>s.owner===p.id).length,tents:state.spaces.filter(s=>s.owner===p.id&&s.upgrades>0&&s.upgrades<5).reduce((n,s)=>n+s.upgrades,0),dispensaries:state.spaces.filter(s=>s.owner===p.id&&s.upgrades===5).length}));
 const survivors=players.filter(p=>!p.bankrupt);
 return {winner:survivors.length===1?survivors[0]:null,rolls:state.rollSequence||0,players:players.sort((a,b)=>Number(a.bankrupt)-Number(b.bankrupt)||b.cash-a.cash||a.id-b.id)};
}
export function rematchOptions(state){
 if(!summarizeMatch(state))return null;
 return {names:state.players.map(p=>p.name),options:{difficulty:state.difficulty,computerSeats:state.players.flatMap((p,i)=>p.computer?[i]:[]),characterStyles:state.players.map((p,i)=>Number.isInteger(p.characterStyle)&&p.characterStyle>=0&&p.characterStyle<8?p.characterStyle:i)}};
}
