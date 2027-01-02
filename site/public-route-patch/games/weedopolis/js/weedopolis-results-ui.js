import {characterNames} from './city-characters.js';
import {summarizeMatch,rematchOptions} from './match-results.js';
const Game=window.WeedopolisGame;
const choices=document.getElementById('characterChoices'),dialog=document.getElementById('matchResults'),content=document.getElementById('matchResultsContent'),rematch=document.getElementById('matchRematch');
for(let i=0;i<8;i++){const label=document.createElement('label');label.textContent='Player '+(i+1)+' character';const select=document.createElement('select');select.setAttribute('aria-label','Player '+(i+1)+' character');for(const [index,name] of characterNames.entries()){const o=document.createElement('option');o.value=String(index);o.textContent=name;select.append(o);}select.value=String(i);label.append(select);choices.append(label);}
const resultsButtons=[document.getElementById('matchResultsBtn'),document.getElementById('cityResults')];
const text=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;return e;};
function render(state){const result=summarizeMatch(state);for(const button of resultsButtons)button.hidden=!result;if(!result){if(dialog.open)dialog.close();return;}
 content.replaceChildren(text('h3',result.winner?result.winner.name+' wins Strain City!':'Match finished'),text('p',result.rolls+' total dice rolls'));
 const table=document.createElement('table'),head=document.createElement('thead'),row=document.createElement('tr');for(const title of ['Player','Cash (BB)','Properties','Tents','Dispensaries'])row.append(text('th',title));head.append(row);table.append(head);const body=document.createElement('tbody');
 for(const p of result.players){const r=document.createElement('tr');for(const value of [p.name+(p.bankrupt?' · Out':''),p.cash.toLocaleString(),p.properties,p.tents,p.dispensaries])r.append(text('td',String(value)));body.append(r);}table.append(body);content.append(table);
 rematch.hidden=false;rematch.textContent=Game.onlineActive?.()?'Vote / withdraw rematch':'Play rematch';document.getElementById('matchOnlineNotice').hidden=!Game.onlineActive?.();
}
for(const button of resultsButtons)button.addEventListener('click',()=>{render(Game.state);if(summarizeMatch(Game.state)&&!dialog.open)dialog.showModal();});
document.getElementById('matchResultsClose').onclick=()=>dialog.close();
rematch.onclick=()=>{if(Game.onlineActive?.()){Game.onlineRematch?.();dialog.close();return;}const config=rematchOptions(Game.state);if(!config)return;dialog.close();Game.newGame(config.names,config.options);};
Game.onChange(render);render(Game.state);
