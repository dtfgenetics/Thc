import {scoreStep,normalizeVolume} from './city-audio-score.js';
/* Original synthesized gameplay cues. No external audio assets. */
(function(){
  'use strict';
  const Game=window.WeedopolisGame;
  const key='weedopolis.sound.enabled';
  const read=()=>{try{return window.localStorage?.getItem(key)==='true';}catch{return false;}};
  let enabled=read(), context=null, previous=null, effectsGain=null,musicGain=null,timer=null,step=0,nextNote=0;
  const prefsKey='weedopolis.audio.mix.v1';
  let saved={};try{saved=JSON.parse(localStorage.getItem(prefsKey)||'{}')||{};}catch{}
  let effects=normalizeVolume(saved.effects,.7),music=normalizeVolume(saved.music,.25);
  function persist(){try{localStorage.setItem(prefsKey,JSON.stringify({effects,music}));}catch{}}
  function mix(){if(effectsGain)effectsGain.gain.setTargetAtTime(effects,context.currentTime,.03);if(musicGain)musicGain.gain.setTargetAtTime(music,context.currentTime,.03);}
  function setup(){if(context)return;const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw Error('Audio unavailable');context=new Audio();effectsGain=context.createGain();musicGain=context.createGain();effectsGain.connect(context.destination);musicGain.connect(context.destination);mix();}
  function stopMusic(){clearInterval(timer);timer=null;}
  function startMusic(){if(timer||!enabled||context?.state!=='running'||document.hidden)return;nextNote=context.currentTime+.05;timer=setInterval(()=>{if(!enabled||document.hidden||context.state!=='running'){stopMusic();return;}if(nextNote<context.currentTime)nextNote=context.currentTime+.03;while(nextNote<context.currentTime+.18){const note=scoreStep(step++),offset=nextNote-context.currentTime;if(music>0){tone(note.melody,offset,note.duration,.018,musicGain,'triangle');if(note.bass)tone(note.bass,offset,.65,.025,musicGain,'sine');}nextNote+=.42;}},75);}
  async function unlock(){setup();await context.resume();if(enabled&&!document.hidden)startMusic();}
  function tone(freq,offset,duration,volume=.035,bus=effectsGain,wave='sine'){
    if(!enabled||context?.state!=='running'||document.hidden)return;
    const now=context.currentTime+offset;
    const osc=context.createOscillator(),gain=context.createGain();
    osc.type=wave;osc.frequency.setValueAtTime(freq,now);
    gain.gain.setValueAtTime(.0001,now);
    gain.gain.exponentialRampToValueAtTime(volume,now+.012);
    gain.gain.exponentialRampToValueAtTime(.0001,now+duration);
    osc.connect(gain);gain.connect(bus);osc.start(now);osc.stop(now+duration+.01);
    osc.onended=()=>{osc.disconnect();gain.disconnect();};
  }
  function cue(kind){
    if(kind==='roll'){tone(260,0,.09);tone(380,.075,.12);}
    if(kind==='purchase'){tone(523,0,.12);tone(659,.1,.15);}
    if(kind==='offer'){tone(440,0,.13);tone(587,.12,.17);}
    if(kind==='construction'){tone(330,0,.12);tone(440,.09,.12);tone(660,.18,.18);}
    if(kind==='rent'){tone(392,0,.10);tone(494,.09,.13);}
    if(kind==='mortgage'){tone(330,0,.14);tone(220,.12,.18);}
    if(kind==='bankruptcy'){tone(294,0,.18);tone(196,.16,.24);}
    if(kind==='finish'){tone(392,0,.2);tone(523,.17,.2);tone(659,.34,.28);}
  }
  function snapshot(state){
    return state?{id:state.createdAt,roll:state.rollSequence,phase:state.phase,offer:Boolean(state.humanTrade),owners:state.spaces.map(s=>s.owner),upgrades:state.spaces.map(s=>s.upgrades||0),mortgages:state.spaces.map(s=>!!s.mortgaged),balances:state.players.map(p=>p.money),bankrupt:state.players.map(p=>!!p.bankrupt)}:null;
  }
  function onChange(state){
    const next=snapshot(state), prior=previous;previous=next;
    if(!next||!prior||next.id!==prior.id)return;
    if(next.phase==='finished'&&prior.phase!=='finished')cue('finish');
    else if(next.offer&&!prior.offer)cue('offer');
    else if(next.roll!==prior.roll&&state.lastDiceTotal)cue('roll');
    else if(next.bankrupt.some((b,i)=>b&&!prior.bankrupt[i]))cue('bankruptcy');
    else if(next.upgrades.some((n,i)=>n>prior.upgrades[i]))cue('construction');
    else if(next.mortgages.some((m,i)=>m!==prior.mortgages[i]))cue('mortgage');
    else if(next.owners.some((owner,i)=>owner!==null&&owner!==prior.owners[i]))cue('purchase');
    else if(next.balances.some((n,i)=>n>prior.balances[i])&&next.balances.some((n,i)=>n<prior.balances[i]))cue('rent');
  }
  window.addEventListener('DOMContentLoaded',()=>{
    const button=document.getElementById('soundToggleBtn');
    if(!button||!Game)return;
    const sync=()=>{button.textContent=enabled?'Sound on':'Sound off';button.setAttribute('aria-pressed',String(enabled));};
    sync();
    button.addEventListener('click',async()=>{
      enabled=!enabled;sync();
      try{
        if(enabled){
          await unlock();
          if(enabled)tone(523,0,.12);
        }else {stopMusic();if(context?.state==='running')await context.suspend();}
      }catch{enabled=false;sync();}
      try{window.localStorage?.setItem(key,String(enabled));}catch{}
    });
    // Restore preference, but unlock audio only from an actual user gesture.
    document.addEventListener('pointerdown',()=>{if(enabled&&context?.state!=='running')unlock().catch(()=>{});});
    document.addEventListener('visibilitychange',()=>{if(document.hidden){stopMusic();if(context?.state==='running')context.suspend().catch(()=>{});}else if(enabled&&context)unlock().catch(()=>{});});
    for(const [id,initial,assign] of [['effectsVolume',effects,v=>effects=v],['musicVolume',music,v=>music=v]]){const input=document.getElementById(id);if(!input)continue;input.value=String(Math.round(initial*100));input.addEventListener('input',()=>{assign(normalizeVolume(Number(input.value)/100));mix();persist();});}
    const settings=document.getElementById('audioSettings'),open=document.getElementById('audioSettingsBtn'),close=document.getElementById('audioSettingsClose');open?.addEventListener('click',()=>settings.showModal());close?.addEventListener('click',()=>settings.close());
    previous=snapshot(Game.state);Game.onChange(onChange);
  });
})();
