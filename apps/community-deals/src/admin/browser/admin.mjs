// Private browser workspace. No localStorage, sessionStorage, cookies or token URLs.
const endpoint='/api/community-deals/admin/v1/command';
const $=id=>document.getElementById(id);
let token=null,rows=[],generation=0,busy=false;
const templates={
 merchant:{id:'',enabled:true,hosts:[],evidenceHosts:[]},
 source:{schemaVersion:1,id:'',merchantId:'',enabled:false,redistributionAllowed:false,kind:'merchant'},
 ingest:{schemaVersion:1,id:'',merchantId:'',sourceId:'',title:'',terms:'',kind:'public',code:null,destination:'',startsAt:'',endsAt:null,category:''},
 feed:{schemaVersion:1,sourceId:'',rows:[]},
 evidence:{schemaVersion:1,id:'',revision:'',sourceId:'',verifiedAt:'',url:''},
 review:{candidateId:'',revision:'',evidenceId:'',decision:'rejected',affiliate:false,scopeConfirmed:false},
 authorize:{revision:'',merchantId:'',active:false,validUntil:''},
 partner:{schemaVersion:1,id:'',name:'',domain:'',contactEmail:null,status:'prospect',nextFollowUpAt:null},
 'partner-event':{schemaVersion:1,id:'',partnerId:'',occurredAt:'',channel:'email',outcome:'note',externalRef:null,note:''},
 'partner-import-preview':{schemaVersion:1,batchId:'',partners:[],events:[]},
 'partner-import-commit':{batch:{schemaVersion:1,batchId:'',partners:[],events:[]},digest:''},
 'email-intake-preview':{schemaVersion:1,provider:'gmail',mailboxAlias:'',messageId:'',partner:{id:'',name:'',domain:'',contactEmail:null},occurredAt:'',outcome:'reply',note:''},
 'email-intake-commit':{email:{},digest:''},
 'email-candidate':{schemaVersion:1,sourceId:'',eventId:'',offerSlot:'1',offer:{title:'',terms:'',kind:'exclusive',code:'',destination:'',startsAt:'',endsAt:null,category:''}},
 partners:null,revalidation:null,audit:null
};
function setTemplate(command,value=templates[command]){
  $('command').value=command;$('payload').value=JSON.stringify(value,null,2);$('payload').disabled=['audit','partners','revalidation'].includes(command);
}
function clear(){
  generation++;token=null;rows=[];busy=false;$('token').value='';$('workspace').hidden=true;$('disconnect').disabled=true;
  $('queue').replaceChildren();$('count').textContent='';$('result').textContent='';$('result-status').textContent='';$('payload').value='';$('search').value='';$('status').textContent='Disconnected.';
  $('refresh').disabled=false;$('submit-command').disabled=false;
}
async function execute(command,input=null){
  if(!token)throw Error('Disconnected');
  const current=generation;
  const response=await fetch(endpoint,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({command,input})});
  if(current!==generation)throw Error('Session changed');
  if(response.status===401){clear();throw Error('Session invalid or expired. Reconnect.');}
  if(!response.ok)throw Error(({403:'Permission denied.',400:'Invalid operation data.',413:'Request too large.',429:'Rate limit reached.'})[response.status]??'Operation failed.');
  const data=await response.json();if(current!==generation)throw Error('Session changed');return data.result;
}
const node=(tag,value)=>{const e=document.createElement(tag);e.textContent=String(value??'');return e;};
function render(){
  const query=$('search').value.toLowerCase().trim(),visible=rows.filter(r=>[r.candidate?.title,r.candidate?.merchantId,r.candidate?.id].some(x=>String(x??'').toLowerCase().includes(query)));
  $('count').textContent=visible.length+' of '+rows.length+' candidates';
  const cards=visible.map(r=>{
    const c=r.candidate??{},article=document.createElement('article');
    article.append(node('h3',c.title),node('p','Merchant: '+c.merchantId+' | Source: '+c.sourceId),node('p','Status: '+(r.review?.decision??'pending')+' | Category: '+(c.category??'unclassified')),node('p','Revision: '+r.revision),node('p',c.terms));
    const actions=document.createElement('div');actions.className='actions';
    for(const [label,command,value] of [
      ['Prepare evidence','evidence',{...templates.evidence,revision:r.revision,sourceId:c.sourceId}],
      ['Prepare review','review',{...templates.review,candidateId:c.id,revision:r.revision,evidenceId:r.review?.evidenceId??''}],
      ...(c.kind==='exclusive'?[['Prepare authorization','authorize',{...templates.authorize,revision:r.revision,merchantId:c.merchantId}]]:[])
    ]){
      const button=node('button',label);button.type='button';button.addEventListener('click',()=>{setTemplate(command,value);$('payload').focus();});actions.append(button);
    }
    article.append(actions);return article;
  });
  $('queue').replaceChildren(...cards);
}
async function refresh(){
  const current=generation;
  try{const result=await execute('queue');if(current!==generation)return;rows=Array.isArray(result)?result:[];render();}
  catch(e){if(current===generation)$('status').textContent=e.message;}
}
$('session-form').addEventListener('submit',async e=>{
  e.preventDefault();clearConnect($('token').value.trim());await refresh();
});
function clearConnect(value){
  clear();token=value;$('workspace').hidden=false;$('disconnect').disabled=false;$('status').textContent='Session token loaded; server validates every operation.';setTemplate('merchant');
}
$('disconnect').addEventListener('click',clear);
$('search').addEventListener('input',render);
$('refresh').addEventListener('click',refresh);
$('command').addEventListener('change',()=>setTemplate($('command').value));
$('command-form').addEventListener('submit',async e=>{
  e.preventDefault();if(busy||!token)return;
  const command=$('command').value;let input;try{input=command==='audit'?null:JSON.parse($('payload').value);}catch{$('result-status').textContent='Enter valid JSON.';return;}
  if(['partner-import-commit','email-intake-commit'].includes(command)&&!confirm('Commit only the previously reviewed private import?'))return;
  if(command==='review'&&input?.decision==='approved'&&!confirm('Confirm independently verified evidence and eligible equipment scope before approval.'))return;
  if(command==='authorize'&&input?.active===true&&!confirm('Confirm verified merchant permission for this exact offer.'))return;
  busy=true;$('submit-command').disabled=true;const current=generation;
  $('result-status').textContent='Submitting operation…';$('result').textContent='';
  try{const result=await execute(command,input);if(current!==generation)return;$('result-status').textContent='Operation completed.';$('result').textContent=JSON.stringify(result,null,2);if(command==='partner-import-preview'){setTemplate('partner-import-commit',{batch:input,digest:result.digest});$('result-status').textContent='Preview complete. Review the receipt and input before committing.';}else if(command==='email-intake-preview'){setTemplate('email-intake-commit',{email:input,digest:result.digest});$('result-status').textContent='Preview complete. Confirm the reviewed email summary before committing.';}else if(!['audit','partners','revalidation'].includes(command))await refresh();}
  catch(e){if(current===generation)$('result-status').textContent=e.message;}
  finally{if(current===generation){busy=false;$('submit-command').disabled=false;}}
});
window.addEventListener('pagehide',clear);
