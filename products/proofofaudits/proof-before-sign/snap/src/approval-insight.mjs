// Local, offline decoding of token approval calldata. Never fetches; the result only names the spender
// and whether the approval is unlimited. Anything else (or malformed calldata) returns null.
// One nested level is decoded: Safe execTransaction and multicall(bytes[]) variants, at most 16 inner calls,
// with strict ABI offset/length bounds. The nested result adds via:'SAFE'|'MULTICALL'; a Safe DELEGATECALL
// adds delegatecall:<to> (and is returned even when the inner call is not an approval).
const MAX_UINT160=(1n<<160n)-1n,UNLIMITED_UINT256=1n<<255n,MAX_INNER_CALLS=16;
const word=(data,i)=>data.slice(10+i*64,10+(i+1)*64);
const addressWord=w=>/^0{24}[0-9a-f]{40}$/.test(w)?'0x'+w.slice(24):null;
const SELECTORS={
 '0x095ea7b3':{kind:'APPROVE',words:2},
 '0x39509351':{kind:'INCREASE_ALLOWANCE',words:2},
 '0xa22cb465':{kind:'SET_APPROVAL_FOR_ALL',words:2},
 '0x87517c45':{kind:'PERMIT2_APPROVE',words:4},
};
// execTransaction(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,bytes): 10 head words.
const SAFE_EXEC='0x6a761202';
// multicall(bytes[]) / multicall(uint256 deadline,bytes[]) / multicall(bytes32 previousBlockhash,bytes[]): index of the array offset word.
const MULTICALL={'0xac9650d8':0,'0x5ae401dc':1,'0x1f0464d1':1};
function topLevel(hex){
 const spec=SELECTORS[hex.slice(0,10)];
 if(!spec||hex.length<10+spec.words*64)return null;
 try{
  if(spec.kind==='PERMIT2_APPROVE'){
   // approve(address token,address spender,uint160 amount,uint48 expiration)
   const token=addressWord(word(hex,0)),spender=addressWord(word(hex,1)),amount=BigInt('0x'+word(hex,2));
   if(!token||!spender||amount>MAX_UINT160)return null;
   return {kind:spec.kind,spender,token,unlimited:amount===MAX_UINT160};
  }
  const spender=addressWord(word(hex,0)),value=BigInt('0x'+word(hex,1));
  if(!spender)return null;
  if(spec.kind==='SET_APPROVAL_FOR_ALL'){if(value>1n)return null;return value===1n?{kind:spec.kind,spender,unlimited:true}:null;}
  return {kind:spec.kind,spender,unlimited:value>=UNLIMITED_UINT256};
 }catch{return null;}
}
// ABI readers over the argument hex (selector removed). Offsets are byte offsets; every read is bounds-checked.
function uintAt(args,offset,max){
 if(!Number.isSafeInteger(offset)||offset<0||offset%32||(offset+32)*2>args.length)return null;
 const n=BigInt('0x'+args.slice(offset*2,(offset+32)*2));
 return n<=BigInt(max)?Number(n):null;
}
function bytesAt(args,offset){
 const length=uintAt(args,offset,args.length/2);if(length===null)return null;
 const start=(offset+32)*2,end=start+length*2;
 return end<=args.length?'0x'+args.slice(start,end):null;
}
function safeExec(args){
 if(args.length<10*64)return null;
 const to=addressWord(args.slice(0,64)),operation=uintAt(args,96,1),dataOffset=uintAt(args,64,args.length/2);
 if(!to||operation===null||dataOffset===null||dataOffset<10*32)return null;
 const data=bytesAt(args,dataOffset);if(data===null)return null;
 const inner=data.length>=10?topLevel(data):null;
 if(operation===1)return {...(inner??{kind:'SAFE_DELEGATECALL',spender:null,unlimited:false}),via:'SAFE',delegatecall:to};
 return inner?{...inner,via:'SAFE'}:null;
}
function multicall(args,arrayWord){
 const arrayOffset=uintAt(args,arrayWord*32,args.length/2);
 if(arrayOffset===null||arrayOffset<(arrayWord+1)*32)return null;
 const n=uintAt(args,arrayOffset,MAX_INNER_CALLS);if(n===null||n<1)return null;
 const base=arrayOffset+32,found=[];
 for(let i=0;i<n;i++){
  const rel=uintAt(args,base+i*32,args.length/2);if(rel===null||rel<n*32)return null;
  const data=bytesAt(args,base+rel);if(data===null)return null;
  const inner=data.length>=10?topLevel(data):null;if(inner)found.push(inner);
 }
 // The unlimited approval is the one worth naming when several inner calls approve.
 const pick=found.find(a=>a.unlimited)??found[0];
 return pick?{...pick,via:'MULTICALL'}:null;
}
export function approvalInsight(data){
 if(typeof data!=='string')return null;
 const hex=data.toLowerCase();
 if(!/^0x[0-9a-f]*$/.test(hex)||hex.length<10)return null;
 const selector=hex.slice(0,10);
 if(selector!==SAFE_EXEC&&!Object.hasOwn(MULTICALL,selector))return topLevel(hex);
 const args=hex.slice(10);
 if(args.length%64)return null;
 try{return selector===SAFE_EXEC?safeExec(args):multicall(args,MULTICALL[selector]);}catch{return null;}
}
