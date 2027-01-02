import {characterNames} from './city-characters.js';
import {createOnlineClient} from './weedopolis-online-client.js';
const Game=window.WeedopolisGame,panel=document.getElementById('onlineLobby'),status=document.getElementById('onlineStatus'),roster=document.getElementById('onlineRoster'),entry=document.getElementById('onlineEntry'),controls=document.getElementById('onlineControls'),codeInput=document.getElementById('onlineCode'),nameInput=document.getElementById('onlineName');
const original=Object.fromEntries(['save','load','clearSave','newGame','rollDice','buyCurrent','declineCurrent','nextTurn','payToLeaveJail','upgrade','mortgage','unmortgage','auctionCurrent','trade','respondHumanTrade'].map(k=>[k,Game[k]]));
const characterSelect=document.getElementById('onlineCharacter');
for(const [i,name] of characterNames.entries()){const o=document.createElement('option');o.value=String(i);o.textContent=name;characterSelect.append(o);}
let client=null,active=false,seat=-1,match=null,lastVersion=null,localState=null;
const message=text=>{status.textContent=text;document.querySelectorAll('[data-online-status]').forEach(el=>el.textContent=text);};
function redraw(){Game.listeners.forEach(fn=>fn(Game.state));}
function restoreLocal(){if(active){active=false;Game.state=localState;localState=null;match=null;lastVersion=null;seat=-1;redraw();}document.getElementById('startGameBtn').disabled=false;document.getElementById('loadGameBtn').disabled=false;document.getElementById('newGameTopBtn').disabled=false;}
function accept(room,id){
 if(!room){restoreLocal();entry.hidden=false;controls.hidden=true;roster.replaceChildren();return;}
 entry.hidden=true;controls.hidden=false;const me=room.members.find(m=>m.id===id);roster.replaceChildren(...room.members.map(m=>{const li=document.createElement('li');li.textContent=m.name+(m.id===room.host?' (Host)':'')+(m.id===id?' (You)':'')+(m.ready?' · Ready':' · Waiting')+' · '+({online:'Connected',away:'Away',disconnected:'Disconnected',unknown:'Connection unknown'}[m.connection]||'Connection unknown');return li;}));
 document.getElementById('onlineInvite').textContent=room.code;
 renderHistory(room,id);
 renderSettings(room,id);
 characterSelect.hidden=Boolean(room.match);characterSelect.value=String(me?.characterStyle??Math.max(0,room.members.findIndex(m=>m.id===id)));document.getElementById('onlineCharacterLabel').hidden=Boolean(room.match);
 const voteButton=document.getElementById('onlineRematchVote');voteButton.hidden=room.match?.game.phase!=='finished';voteButton.textContent=(room.rematchVotes??[]).includes(id)?'Withdraw rematch vote':'Vote for rematch';document.getElementById('onlineRematchStatus').textContent=room.match?.game.phase==='finished'?(room.rematchVotes??[]).length+' / '+room.members.length+' players ready for rematch':'';
 document.getElementById('onlineLeave').textContent=room.match?'Disconnect (resume later)':'Leave lobby';
 document.getElementById('onlineReady').hidden=Boolean(room.match);document.getElementById('onlineReady').textContent=me?.ready?'Not ready':'Ready';
 document.getElementById('onlineStart').hidden=Boolean(room.match)||room.host!==id;document.getElementById('onlineStart').disabled=room.members.length<2||!room.members.every(m=>m.ready);
 if(!active){localState=Game.state;active=true;Game.state=null;redraw();}
 document.getElementById('startGameBtn').disabled=true;document.getElementById('loadGameBtn').disabled=true;document.getElementById('newGameTopBtn').disabled=true;
 if(room.match&&room.match.version!==lastVersion){seat=room.match.seats.indexOf(id);match=room.match;lastVersion=match.version;const next=structuredClone(match.game);if(Game.state&&Game.state.rollSequence===next.rollSequence&&JSON.stringify(Game.state.lastMovement)===JSON.stringify(next.lastMovement))next.lastMovement=Game.state.lastMovement;Game.state=next;redraw();}
}
const perform=async fn=>{try{await fn();}catch(e){message(e.message);}};
function dispatch(action){if(!active||!match)return Promise.reject(Error('Online match not started'));if(client.busy)return Promise.reject(Error('Wait for server response'));return client.mutate('action',{action});}
Game.onlineActive=()=>active;
Game.onlineCanAct=()=>!active||Boolean(match&&seat===Game.state?.turn&&!match.offer&&!match.auction&&(!Game.state.players[seat]?.bankrupt||Game.state.phase==='end')&&Game.state.phase!=='finished');
Game.onlineSeat=()=>seat;
Game.onlineSubmit=action=>perform(()=>dispatch(action));
Game.onlineSpecial=function(container){
 if(!active||!match)return false;
 const add=(label,fn,disabled=false)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=disabled;b.onclick=fn;container.append(b);};
 const text=document.createElement('p');text.dataset.onlineStatus='';text.setAttribute('role','status');text.textContent=status.textContent;container.append(text);
 const s=Game.state;
 const deadline=client.room?.deadlineAt;if(deadline){const p=document.createElement('p');p.textContent='Action deadline: '+new Date(deadline).toLocaleTimeString();container.append(p);}
 if(match.offer){const o=match.offer,p=document.createElement('p');const asset=i=>i==null?'No property':s.spaces[i]?.name;p.textContent=s.players[o.fromPlayerId].name+' offers '+asset(o.offerSpaceIndex)+' + '+o.offerCash+' BB for '+asset(o.requestSpaceIndex)+' + '+o.requestCash+' BB from '+s.players[o.targetPlayerId].name;container.append(p);if(seat===o.fromPlayerId)add('Cancel online offer',()=>Game.onlineSubmit({type:'cancelTrade',offerId:o.id}));if(seat===o.targetPlayerId){add('Accept online offer',()=>Game.onlineSubmit({type:'respondTrade',offerId:o.id,accept:true}));add('Decline online offer',()=>Game.onlineSubmit({type:'respondTrade',offerId:o.id,accept:false}));}return true;}
 if(match.auction){const p=document.createElement('p');p.textContent='Sealed auction · '+match.auction.submitted.length+' bids submitted';container.append(p);if(!match.auction.submitted.includes(seat)&&!s.players[seat]?.bankrupt){const input=document.createElement('input');input.type='number';input.min='0';input.max=String(Math.max(0,s.players[seat].money));input.step='1';input.value='0';input.setAttribute('aria-label','Your online auction bid');container.append(input);add('Submit my bid',()=>{const amount=Number(input.value);if(!Number.isSafeInteger(amount)||amount<0||amount>s.players[seat].money){message('Enter a valid whole-number bid');return;}Game.onlineSubmit({type:'bid',amount});});}return true;}
 if(seat!==s.turn&&s.phase!=='finished'){const p=document.createElement('p');p.textContent='Waiting for '+s.players[s.turn].name;container.append(p);return true;}
 return false;
};
for(const [method,type] of Object.entries({rollDice:'roll',buyCurrent:'buy',declineCurrent:'decline',nextTurn:'end',payToLeaveJail:'release',upgrade:'upgrade',mortgage:'mortgage',unmortgage:'unmortgage'}))Game[method]=function(...args){if(!active)return original[method].apply(this,args);if(!Game.onlineCanAct())return message('Wait for your turn');Game.onlineSubmit({type,...(args.length?{index:args[0]}:{})});};
for(const method of ['save','clearSave','newGame','auctionCurrent','respondHumanTrade'])Game[method]=function(...args){if(!active)return original[method].apply(this,args);};
Game.load=function(...args){return active?false:original.load.apply(this,args);};
Game.trade=function(terms){if(!active)return original.trade.call(this,terms);if(!Game.onlineCanAct())return {ok:false,reason:'Wait for your turn'};Game.onlineSubmit({type:'offerTrade',...terms,offerSpaceIndex:terms.offerSpaceIndex===''||terms.offerSpaceIndex==null?null:Number(terms.offerSpaceIndex),requestSpaceIndex:terms.requestSpaceIndex===''||terms.requestSpaceIndex==null?null:Number(terms.requestSpaceIndex)});return {ok:true};};
// The deployment must explicitly configure the endpoint. Never guess a live service.
const endpoint=document.querySelector('meta[name="weedopolis-multiplayer-endpoint"]')?.content;
if(endpoint){try{client=createOnlineClient({base:endpoint,storage:(()=>{try{return window.localStorage;}catch{return null;}})(),onSnapshot:accept,onStatus:message});panel.hidden=false;const invite=new URLSearchParams(location.search).get('game');if(invite)codeInput.value=invite;perform(()=>client.restore(invite||undefined));}catch(e){message(e.message);}}
else{panel.hidden=true;entry.hidden=true;}
document.getElementById('onlineCreate').onclick=()=>perform(()=>client.create(nameInput.value,Number(document.getElementById('onlineCapacity').value)));
document.getElementById('onlineJoin').onclick=()=>perform(()=>client.join(codeInput.value,nameInput.value));
document.getElementById('onlineReady').onclick=()=>perform(()=>client.mutate('ready',{ready:!client.room.members.find(m=>m.id===client.id).ready}));
document.getElementById('onlineStart').onclick=()=>perform(()=>client.mutate('start'));
document.getElementById('onlineLeave').onclick=()=>perform(async()=>{if(client.room.match){client.suspend();return;}await client.mutate('leave');client.disconnect();});
document.getElementById('onlineResume').onclick=()=>perform(async()=>{if(!await client.restore())message('No saved online session');});
document.getElementById('onlineCopy').onclick=()=>perform(async()=>{const url=new URL(location.href);url.searchParams.set('game',client.room.code);await navigator.clipboard.writeText(url.href);message('Invitation copied');});

characterSelect.onchange=()=>perform(()=>client.mutate('character',{style:Number(characterSelect.value)}));
Game.onlineRematch=()=>perform(()=>client.mutate('rematch',{vote:!(client.room.rematchVotes??[]).includes(client.id)}));
document.getElementById('onlineRematchVote').onclick=Game.onlineRematch;

function renderHistory(room,id){
 const target=document.getElementById('onlineHistory');if(!target)return;
 const stats=room.statistics?.[id],history=room.history??[];
 target.replaceChildren();
 const add=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;target.append(e);};
 add('p',stats?stats.played+' completed matches · '+stats.wins+' wins · '+stats.bankruptcies+' bankruptcies':'No completed matches in this room.');
 if(stats){add('p','Best cash: '+stats.bestCash+' BB · Best portfolio: '+stats.bestProperties+' properties');add('p','Achievements: '+(stats.achievements.join(' · ')||'None yet'));}
 for(const record of [...history].reverse()){const winner=record.players.find(p=>p.id===record.winner);add('p','Round '+record.round+' · '+(winner?winner.name+' won':'No winner')+' · '+record.rolls+' rolls');}
}

const settingFields=[['onlineTurnSeconds','turnSeconds'],['onlineAuctionSeconds','auctionSeconds'],['onlineTradeSeconds','tradeSeconds']];
let settingsVersion=null;
function renderSettings(room,id){
 const editable=!room.match&&room.host===id;
 const form=document.getElementById('onlineSettingsForm');form.hidden=!editable;
 const q=room.settings??{turnSeconds:120,auctionSeconds:60,tradeSeconds:60};
 document.getElementById('onlineSettingsSummary').textContent='Turn: '+q.turnSeconds+'s · Auction: '+q.auctionSeconds+'s · Trade: '+q.tradeSeconds+'s';
 const fingerprint=JSON.stringify([room.code,q]);
 if(settingsVersion!==fingerprint){for(const [field,key] of settingFields)document.getElementById(field).value=String(q[key]);settingsVersion=fingerprint;}
}
document.getElementById('onlineSettingsForm').addEventListener('submit',event=>{event.preventDefault();perform(()=>client.mutate('settings',{settings:Object.fromEntries(settingFields.map(([field,key])=>[key,Number(document.getElementById(field).value)]))}));});
