// Presentation event detection: immutable snapshots, no gameplay mutations.
export function captureCityState(state){
 if(!state)return null;
 return {identity:state.createdAt,phase:state.phase,players:state.players.map(p=>({id:p.id,name:p.name,money:p.money,position:p.position,bankrupt:!!p.bankrupt})),spaces:state.spaces.map(s=>({index:s.index,name:s.name,owner:s.owner,upgrades:s.upgrades||0,mortgaged:!!s.mortgaged}))};
}
export function deriveCityEvents(previous,next){
 if(!previous||!next||previous.identity!==next.identity)return [];
 const events=[];
 for(const p of next.players){const old=previous.players.find(q=>q.id===p.id);if(!old)continue;
  if(p.money!==old.money)events.push({kind:'balance',player:p.id,delta:p.money-old.money,position:p.position});
  if(p.bankrupt&&!old.bankrupt)events.push({kind:'bankruptcy',player:p.id,position:p.position});
 }
 for(const s of next.spaces){const old=previous.spaces.find(q=>q.index===s.index);if(!old)continue;
  if(s.owner!==old.owner)events.push({kind:s.owner==null?'released':old.owner==null?'purchase':'transfer',player:s.owner??old.owner,position:s.index,property:s.name});
  if(s.upgrades!==old.upgrades)events.push({kind:s.upgrades>old.upgrades?'construction':'demolition',player:s.owner??old.owner,position:s.index,property:s.name,level:s.upgrades});
  if(s.mortgaged!==old.mortgaged)events.push({kind:s.mortgaged?'mortgage':'redeem',player:s.owner??old.owner,position:s.index,property:s.name});
 }
 if(next.phase==='finished'&&previous.phase!=='finished'){const winner=next.players.find(p=>!p.bankrupt);if(winner)events.push({kind:'victory',player:winner.id,position:winner.position,win:true});}
 return events;
}
export function describeCityEvent(e,name,money){
 switch(e.kind){
 case 'balance':return name+' '+(e.delta>0?'+':'−')+money(Math.abs(e.delta));
 case 'purchase':return name+' acquired '+e.property;
 case 'transfer':return e.property+' transferred to '+name;
 case 'released':return e.property+' returned to the bank';
 case 'construction':return e.property+': '+(e.level===5?'Dispensary opened':e.level+' Grow Tent'+(e.level===1?'':'s'));
 case 'demolition':return e.property+': development reduced';
 case 'mortgage':return e.property+' mortgaged';
 case 'redeem':return e.property+' redeemed';
 case 'bankruptcy':return name+' is bankrupt';
 case 'victory':return name+' wins Weedopolis!';
 default:return '';
 }
}
