import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateOffer} from '../src/domain/verification.mjs';
const merchant={id:'demo',enabled:true,hosts:['merchant.example'],evidenceHosts:['merchant.example']};
const now='2026-12-15T12:00:00.000Z';
const offer={id:'demo-01',merchantId:'demo',title:'Synthetic offer',terms:'Example terms only',kind:'public',review:'approved',withdrawn:false,destination:'https://merchant.example/offer',evidenceUrl:'https://merchant.example/terms',evidenceType:'merchant',verifiedAt:'2026-12-15T10:00:00.000Z',startsAt:'2026-12-15T00:00:00.000Z',endsAt:'2026-12-16T00:00:00.000Z',affiliate:false,privateNotes:'not public'};
const check=(patch={},m=merchant)=>evaluateOffer({...offer,...patch},m,now);
test('approved current offer projects public fields only',()=>{const r=check();assert.equal(r.publish,true);assert.equal('privateNotes' in r.publicOffer,false);});
for(const [name,patch,reason] of [
['expired boundary',{endsAt:now},'expired'],['future start',{startsAt:'2026-12-15T13:00:00.000Z'},'not-started'],['stale boundary',{verifiedAt:'2026-12-14T12:00:00.000Z'},'stale-evidence'],['future verification',{verifiedAt:'2026-12-15T13:00:00.000Z'},'invalid-dates'],['withdrawn',{withdrawn:true},'not-approved-or-withdrawn'],['pending',{review:'pending'},'not-approved-or-withdrawn'],['untrusted source',{evidenceType:'third-party'},'untrusted-evidence'],['lookalike host',{destination:'https://merchant.example.bad.example/'},'unapproved-url'],['invalid protocol',{destination:'http://merchant.example/'},'unapproved-url'],['exclusive no authorization',{kind:'exclusive',code:'DEMO'},'exclusive-not-authorized'],['exclusive no code',{kind:'exclusive',partnerAuthorized:true},'exclusive-not-authorized'],['invalid calendar date',{startsAt:'2026-11-31T00:00:00.000Z'},'invalid-dates'],['missing disclosure state',{affiliate:undefined},'invalid-disclosure-or-code']])test(name,()=>assert.deepEqual(check(patch),{publish:false,reason}));
test('unknown end date allowed only while fresh',()=>assert.equal(check({endsAt:null}).publish,true));
test('disabled merchant cannot publish',()=>assert.equal(check({}, {...merchant,enabled:false}).publish,false));
test('affiliate link has disclosure',()=>assert.ok(check({affiliate:true}).publicOffer.disclosure));
test('exclusive authorized with code',()=>assert.equal(check({kind:'exclusive',partnerAuthorized:true,code:'DEMO'}).publish,true));
