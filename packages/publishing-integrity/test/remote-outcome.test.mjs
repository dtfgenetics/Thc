import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyPutResult, classifyPutException, isVerified } from '../src/remote-outcome.mjs';

test('ambiguous responses never authorize retry', () => {
  for (const value of [null, undefined, {}, {ok:false}, {ok:false, uncertain:true, retryable:true}, {ok:false, uncertain:false, retryable:true}]) {
    assert.equal(classifyPutResult(value), 'uncertain');
  }
  assert.equal(classifyPutException(new Error('connection reset after send')), 'uncertain');
});
test('only explicit definitive failures can authorize retry', () => {
  assert.equal(classifyPutResult({ok:false, uncertain:false, retryable:true, error:new Error('not sent')}), 'definitive-retryable');
  assert.equal(classifyPutResult({ok:false, uncertain:false, error:new Error('rejected')}), 'definitive-failure');
  assert.equal(classifyPutResult({ok:true}), 'transport-confirmed');
});
test('verification requires exact hash and size including empty content', () => {
  const hash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  assert.equal(isVerified({ok:true, actualHash:hash, actualSize:0}, hash, 0), true);
  for (const value of [{ok:true}, {ok:true, actualHash:hash, actualSize:1}, {ok:true, actualHash:'a'.repeat(64), actualSize:0}, {ok:false, actualHash:hash, actualSize:0}]) {
    assert.equal(isVerified(value, hash, 0), false);
  }
});
