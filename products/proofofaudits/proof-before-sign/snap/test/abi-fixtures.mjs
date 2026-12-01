// Test-only ABI calldata builders for the nested-approval cases (Safe execTransaction, multicall variants).
export const w=hex=>String(hex).replace(/^0x/,'').padStart(64,'0');
const n=v=>w(BigInt(v).toString(16));
const padded=hex=>hex+'0'.repeat((64-hex.length%64)%64);
// ABI tail of one `bytes` value: length word + right-padded data.
export const bytesTail=data=>{const hex=data.replace(/^0x/,'');return n(hex.length/2)+padded(hex);};
export const MAX256='f'.repeat(64),MAX160=((1n<<160n)-1n).toString(16);
export const approve=(spender,amount=MAX256)=>'0x095ea7b3'+w(spender)+w(amount);
export const transfer=(to,amount='3e8')=>'0xa9059cbb'+w(to)+w(amount);
// bytes[] tail: length, element offsets (relative to the first offset word), then each bytes tail.
export function bytesArrayTail(calls){
 const tails=calls.map(bytesTail);let offset=calls.length*32;const offsets=[];
 for(const t of tails){offsets.push(n(offset));offset+=t.length/2;}
 return n(calls.length)+offsets.join('')+tails.join('');
}
export const multicall=calls=>'0xac9650d8'+n(32)+bytesArrayTail(calls);
export const multicallDeadline=(calls,deadline=2000000000)=>'0x5ae401dc'+n(deadline)+n(64)+bytesArrayTail(calls);
export const multicallBlockhash=(calls,hash='ab'.repeat(32))=>'0x1f0464d1'+w(hash)+n(64)+bytesArrayTail(calls);
// execTransaction(to,value,data,operation,safeTxGas,baseGas,gasPrice,gasToken,refundReceiver,signatures)
export function safeExec(to,data,operation=0,signatures='0x'+'11'.repeat(65)){
 const dataTail=bytesTail(data),dataOffset=10*32,sigOffset=dataOffset+dataTail.length/2;
 return '0x6a761202'+w(to)+n(0)+n(dataOffset)+n(operation)+n(0)+n(0)+n(0)+w('0')+w('0')+n(sigOffset)+dataTail+bytesTail(signatures);
}
