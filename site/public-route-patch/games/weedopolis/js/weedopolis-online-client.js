// Browser transport: online state is owned by the server, not local storage.
export function createOnlineClient({base,fetchImpl=globalThis.fetch,storage,onSnapshot=()=>{},onStatus=()=>{},interval=1500}){
 const root=new URL(base,globalThis.location?.href||'http://localhost/');
 if(root.protocol!=='https:'&&!(root.protocol==='http:'&&['localhost','127.0.0.1'].includes(root.hostname)))throw Error('HTTPS multiplayer endpoint required');
 const endpoint=root.href.replace(/\/$/,'');const key='weedopolis:online:v1:'+endpoint;
 let credentials=null,room=null,timer=null,epoch=0,busy=false,failures=0;
 const codeOf=value=>{const code=String(value||'').trim().toUpperCase();if(!/^[A-Z0-9]{12}$/.test(code))throw Error('Enter a valid 12-character invitation code');return code;};
 const save=()=>{try{storage?.setItem(key,JSON.stringify(credentials));}catch{}};
 const clear=()=>{try{storage?.removeItem(key);}catch{}};
 async function request(path,body,auth=credentials){
  const response=await fetchImpl(endpoint+path,{method:body===undefined?'GET':'POST',cache:'no-store',credentials:'omit',headers:{'Content-Type':'application/json',...(auth?{'X-Weedopolis-Player':auth.id,'X-Weedopolis-Token':auth.token}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  const data=await response.json();if(!response.ok)throw Object.assign(Error(data.error||'Online request failed'),{status:response.status});return data;
 }
 function accept(next,session){if(session!==epoch)return;if(!next||!Number.isSafeInteger(next.version)||next.code!==credentials?.code)throw Error('Invalid server snapshot');if(!room||next.version>room.version){room=next;onSnapshot(room,credentials.id);}else if(next.version===room.version&&JSON.stringify(next.members?.map(m=>m.connection))!==JSON.stringify(room.members?.map(m=>m.connection))){room={...room,members:next.members};onSnapshot(room,credentials.id);}onStatus('Connected');}
 function stop(){epoch++;clearTimeout(timer);timer=null;busy=false;room=null;credentials=null;failures=0;}
 function poll(session){clearTimeout(timer);timer=setTimeout(async()=>{if(session!==epoch||!credentials)return;try{if(!busy){accept(await request('/rooms/'+credentials.code),session);failures=0;}}catch(e){if(session!==epoch)return;if([403,404,410].includes(e.status)){stop();clear();onStatus(e.message);onSnapshot(null,null);return;}failures++;onStatus('Reconnecting… '+e.message);}finally{if(session===epoch)poll(session);}},Math.min(15000,interval*2**Math.min(failures,4)));}
 async function enter(path,body){stop();const session=epoch;const result=await request(path,body,null);if(session!==epoch)return;credentials={code:codeOf(result.room.code),id:result.id,token:result.token};save();accept(result.room,session);poll(session);return room;}
 return {
  get room(){return room;},get id(){return credentials?.id;},get busy(){return busy;},
  create(name,maxPlayers=6){return enter('/rooms',{name,maxPlayers});},
  join(code,name){return enter('/rooms/'+codeOf(code)+'/join',{name});},
  async restore(inviteCode){let stored;try{stored=JSON.parse(storage?.getItem(key)||'null');}catch{}if(!stored?.id||!stored?.token||(inviteCode&&codeOf(inviteCode)!==stored.code))return null;stop();credentials={...stored,code:codeOf(stored.code)};const session=epoch;try{accept(await request('/rooms/'+credentials.code),session);if(session===epoch)poll(session);return room;}catch(e){if(session===epoch){stop();if([403,404,410].includes(e.status))clear();}throw e;}},
  async mutate(type,payload={}){if(!room||busy)throw Error('Wait for the current request');const session=epoch;busy=true;try{const result=await request('/rooms/'+credentials.code+'/'+type,{...payload,version:room.version});accept(result,session);return result;}catch(e){if(session===epoch&&e.status===409){try{accept(await request('/rooms/'+credentials.code),session);}catch{}}throw e;}finally{if(session===epoch)busy=false;}},
  suspend(){stop();onSnapshot(null,null);onStatus('Disconnected. Resume to return to your match.');},
  disconnect(){stop();clear();onSnapshot(null,null);onStatus('Offline');}
 };
}
