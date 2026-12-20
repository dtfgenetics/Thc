import test from 'node:test';
import assert from 'node:assert/strict';
import {assertJournalTransition,assertAttemptTransition,isTerminalJournalState,JournalTransitionError} from '../src/journal-state-machine.mjs';
test('normal transaction lifecycle',()=>{
 const states=['PREPARED','PUBLISHING','VERIFYING','COMMIT_PENDING','COMMITTED','COMPLETED'];
 for(let i=1;i<states.length;i++) assert.doesNotThrow(()=>assertJournalTransition(states[i-1],states[i]));
});
test('recovery requires reconciliation before commit',()=>{
 for(const state of ['SUSPENDED','NEEDS_REVIEW']){
  assert.throws(()=>assertJournalTransition(state,'COMPLETED'),JournalTransitionError);
  assert.throws(()=>assertJournalTransition(state,'COMMIT_PENDING'),JournalTransitionError);
  assert.doesNotThrow(()=>assertJournalTransition(state,'RECONCILING'));
 }
 assert.doesNotThrow(()=>assertJournalTransition('RECONCILING','COMMIT_PENDING'));
});
test('terminal states cannot reopen',()=>{
 for(const state of ['COMPLETED','ABANDONED']){
  assert.equal(isTerminalJournalState(state),true);
  for(const next of ['PREPARED','PUBLISHING','RECONCILING',state]) assert.throws(()=>assertJournalTransition(state,next),JournalTransitionError);
 }
 for(const state of ['PREPARED','PUBLISHING','VERIFYING','SUSPENDED','RECONCILING','COMMIT_PENDING','COMMITTED','NEEDS_REVIEW','unknown']) assert.equal(isTerminalJournalState(state),false);
});
test('remote attempt cannot skip intent and transport confirmation on normal path',()=>{
 assert.doesNotThrow(()=>assertAttemptTransition('INTENT_RECORDED','TRANSPORT_CONFIRMED'));
 assert.doesNotThrow(()=>assertAttemptTransition('TRANSPORT_CONFIRMED','VERIFIED'));
 assert.throws(()=>assertAttemptTransition('INTENT_RECORDED','VERIFIED'),JournalTransitionError);
});
test('uncertain attempt cannot become a fresh attempt or definitive failure',()=>{
 for(const next of ['INTENT_RECORDED','DEFINITIVE_FAILURE','TRANSPORT_CONFIRMED']) assert.throws(()=>assertAttemptTransition('UNCERTAIN',next),JournalTransitionError);
 assert.doesNotThrow(()=>assertAttemptTransition('UNCERTAIN','NEEDS_REVIEW'));
 assert.doesNotThrow(()=>assertAttemptTransition('UNCERTAIN','VERIFIED'));
});
test('finished attempts cannot be overwritten and unknown states fail closed',()=>{
 for(const state of ['VERIFIED','DEFINITIVE_FAILURE','unknown','__proto__','constructor']){
  assert.throws(()=>assertAttemptTransition(state,'INTENT_RECORDED'),JournalTransitionError);
 }
 assert.throws(()=>assertJournalTransition('constructor','COMPLETED'),JournalTransitionError);
});
