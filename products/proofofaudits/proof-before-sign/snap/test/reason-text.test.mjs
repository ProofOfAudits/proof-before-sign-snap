import {test} from 'node:test';import assert from 'node:assert/strict';
import {reasonText,fetchFailureText,verifierCode} from '../src/reason-text.mjs';
test('known reason codes map to user text; unknown codes are not established',()=>{
 assert.equal(reasonText('no_released_review'),'PoA has no released review for this contract');
 assert.equal(reasonText('routing_unresolved'),'Proxy target could not be resolved');
 for(const code of ['toString','__proto__','anything',undefined])assert.equal(reasonText(code),'Not established');
});
test('fetch failure details name the timeout, the network or the HTTP status',()=>{
 assert.equal(fetchFailureText({ok:false,reason:'timeout'}),'timed out after 9 s');
 assert.equal(fetchFailureText({ok:false,reason:'timeout'},8),'timed out after 8 s');
 assert.equal(fetchFailureText({ok:false,reason:'network'}),'network error');
 assert.equal(fetchFailureText({ok:false,reason:'http_503',status:503}),'service returned 503');
 assert.equal(fetchFailureText({ok:false,reason:'http_429',status:429}),'too many checks right now (429)');
 assert.equal(fetchFailureText({}),'Not established');
});
test('verifier codes are fixed identifiers, never free text',()=>{
 assert.equal(verifierCode(Error('untrusted_or_invalid_signature')),'untrusted_or_invalid_signature');
 assert.equal(verifierCode(Error('Unexpected token < in JSON at position 0')),'invalid_proof');
 assert.equal(verifierCode(undefined),'invalid_proof');
});
