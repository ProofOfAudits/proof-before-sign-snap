import {test} from 'node:test';import assert from 'node:assert/strict';
import {approvalInsight} from '../src/approval-insight.mjs';
const spender='0x'+'ab'.repeat(20),token='0x'+'cd'.repeat(20);
const w=hex=>hex.replace(/^0x/,'').padStart(64,'0');
const MAX256='f'.repeat(64),MAX160=((1n<<160n)-1n).toString(16);
test('approve: max is unlimited, a finite amount is not',()=>{
 assert.deepEqual(approvalInsight('0x095ea7b3'+w(spender)+MAX256),{kind:'APPROVE',spender,unlimited:true});
 assert.deepEqual(approvalInsight('0x095ea7b3'+w(spender)+w('8'+'0'.repeat(63))),{kind:'APPROVE',spender,unlimited:true},'>= 2^255 counts as unlimited');
 assert.deepEqual(approvalInsight('0x095ea7b3'+w(spender)+w('3e8')),{kind:'APPROVE',spender,unlimited:false});
 assert.deepEqual(approvalInsight('0x095EA7B3'+w(spender).toUpperCase()+MAX256),{kind:'APPROVE',spender,unlimited:true},'case-insensitive');
});
test('increaseAllowance and setApprovalForAll',()=>{
 assert.deepEqual(approvalInsight('0x39509351'+w(spender)+MAX256),{kind:'INCREASE_ALLOWANCE',spender,unlimited:true});
 assert.deepEqual(approvalInsight('0xa22cb465'+w(spender)+w('1')),{kind:'SET_APPROVAL_FOR_ALL',spender,unlimited:true});
 assert.equal(approvalInsight('0xa22cb465'+w(spender)+w('0')),null,'revoking approval for all is not an approval');
 assert.equal(approvalInsight('0xa22cb465'+w(spender)+w('2')),null,'non-boolean is malformed');
});
test('Permit2 approve: max uint160 is unlimited',()=>{
 assert.deepEqual(approvalInsight('0x87517c45'+w(token)+w(spender)+w(MAX160)+w('ffffffffffff')),{kind:'PERMIT2_APPROVE',spender,token,unlimited:true});
 assert.deepEqual(approvalInsight('0x87517c45'+w(token)+w(spender)+w('64')+w('1')),{kind:'PERMIT2_APPROVE',spender,token,unlimited:false});
 assert.equal(approvalInsight('0x87517c45'+w(token)+w(spender)+w('1'+'0'.repeat(40))+w('1')),null,'amount above uint160 is malformed');
});
test('malformed or unrelated calldata is null',()=>{
 for(const data of [undefined,null,42,'','0x','0x095ea7b3','0x095ea7b3'+w(spender),'0x095ea7b3'+'ff'.repeat(12)+spender.slice(2)+MAX256,'0xa9059cbb'+w(spender)+MAX256,'0x095ea7b3zz'+MAX256+MAX256])
  assert.equal(approvalInsight(data),null,String(data));
});
// 0.10.0: one nested level (Safe execTransaction, multicall variants), at most 16 inner calls, strict ABI bounds.
import {approve,transfer,multicall,multicallDeadline,multicallBlockhash,safeExec,bytesArrayTail} from './abi-fixtures.mjs';
const target='0x'+'ee'.repeat(20);
test('nested-multicall: an approve inside multicall(bytes[]), multicall(uint256,bytes[]) and multicall(bytes32,bytes[]) is found',()=>{
 for(const build of [multicall,multicallDeadline,multicallBlockhash]){
  assert.deepEqual(approvalInsight(build([transfer(target),approve(spender)])),{kind:'APPROVE',spender,unlimited:true,via:'MULTICALL'},build.name);
 }
 assert.deepEqual(approvalInsight(multicall([approve(target,'1'),approve(spender)])),{kind:'APPROVE',spender,unlimited:true,via:'MULTICALL'},'the unlimited inner approval is named');
 assert.deepEqual(approvalInsight(multicall([approve(spender,'64')])),{kind:'APPROVE',spender,unlimited:false,via:'MULTICALL'});
 assert.equal(approvalInsight(multicall([transfer(target)])),null,'no inner approval');
 assert.equal(approvalInsight(multicall([multicall([approve(spender)])])),null,'only one nested level is decoded');
});
test('nested-multicall bounds: more than 16 inner calls, bad offsets, truncated data and odd lengths are null',()=>{
 assert.equal(approvalInsight(multicall(Array(17).fill(approve(spender)))),null,'17 inner calls');
 assert.ok(approvalInsight(multicall(Array(16).fill(approve(spender)))),'16 inner calls are decoded');
 const good=multicall([approve(spender)]);
 assert.equal(approvalInsight(good.slice(0,-64)),null,'truncated tail');
 assert.equal(approvalInsight(good+'00'),null,'not a whole number of words');
 assert.equal(approvalInsight('0xac9650d8'+'0'.repeat(62)+'21'+good.slice(74)),null,'unaligned array offset');
 assert.equal(approvalInsight('0xac9650d8'+'f'.repeat(64)+good.slice(74)),null,'array offset out of range');
 assert.equal(approvalInsight('0xac9650d8'+'0'.repeat(62)+'20'+'0'.repeat(64)),null,'empty array');
 assert.equal(approvalInsight('0xac9650d8'+'0'.repeat(62)+'20'+bytesArrayTail([approve(spender)]).replace(/^.{64}(.{64})/,(m,a)=>m.slice(0,64)+'f'.repeat(64))),null,'element offset out of range');
 assert.equal(approvalInsight('0xac9650d8'),null,'no arguments');
});
test('safe-exec: an approve inside Safe execTransaction (CALL) is found with via SAFE',()=>{
 assert.deepEqual(approvalInsight(safeExec(target,approve(spender))),{kind:'APPROVE',spender,unlimited:true,via:'SAFE'});
 assert.equal(approvalInsight(safeExec(target,transfer(spender))),null,'a Safe CALL without an approval');
 assert.equal(approvalInsight(safeExec(target,'0x')),null,'a Safe ETH transfer');
});
test('safe-delegatecall: operation 1 always carries the DELEGATECALL target, with or without an inner approval',()=>{
 assert.deepEqual(approvalInsight(safeExec(target,'0x8d80ff0a'+'00'.repeat(64),1)),{kind:'SAFE_DELEGATECALL',spender:null,unlimited:false,via:'SAFE',delegatecall:target});
 assert.deepEqual(approvalInsight(safeExec(target,approve(spender),1)),{kind:'APPROVE',spender,unlimited:true,via:'SAFE',delegatecall:target});
});
test('safe-exec bounds: operation above 1, a bad target word or a data offset into the head is null',()=>{
 const good=safeExec(target,approve(spender));
 const word=(hex,i,value)=>hex.slice(0,10+i*64)+value+hex.slice(10+(i+1)*64);
 assert.equal(approvalInsight(word(good,3,'0'.repeat(63)+'2')),null,'operation 2');
 assert.equal(approvalInsight(word(good,0,'f'.repeat(64))),null,'dirty address word');
 assert.equal(approvalInsight(word(good,2,'0'.repeat(62)+'40')),null,'data offset inside the head');
 assert.equal(approvalInsight(good.slice(0,10+9*64)),null,'truncated head');
});
