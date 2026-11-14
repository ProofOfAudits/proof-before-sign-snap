// Offline, bounded inspection of declarations only. Never fetch, persist, or
// pass a signature payload to the transaction proof/coverage engine.
const address=value=>typeof value==='string'&&/^0x[0-9a-fA-F]{40}$/.test(value)?value.toLowerCase():null;
const uint=(value,bits=256)=>{
  if(typeof value==='number'&&(!Number.isSafeInteger(value)||value<0))return null;
  if(!['string','number'].includes(typeof value))return null;
  const text=String(value);
  if(text.length>80||! /^(?:0|[1-9][0-9]*|0x[0-9a-fA-F]+)$/.test(text))return null;
  try{const n=BigInt(text);return n<(1n<<BigInt(bits))?n.toString():null;}catch{return null;}
};
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const fields=(types,name,expected)=>Array.isArray(types?.[name])&&types[name].length===expected.length&&expected.every(([n,t],i)=>types[name][i]?.name===n&&types[name][i]?.type===t);
const permit=[['owner','address'],['spender','address'],['value','uint256'],['nonce','uint256'],['deadline','uint256']];
const details=[['token','address'],['amount','uint160'],['expiration','uint48'],['nonce','uint48']];
const permitSingle=[['details','PermitDetails'],['spender','address'],['sigDeadline','uint256']];
const permitBatch=[['details','PermitDetails[]'],['spender','address'],['sigDeadline','uint256']];
const unknown=()=>({state:'UNKNOWN',title:'Signature semantics not established',rows:[],warning:'POA cannot establish what authority this signature grants. Review the full wallet request before deciding whether to sign.'});
export function signatureInsight(signature){
  const result=unknown();
  try{
    if(!object(signature))return result;
    if(signature.signatureMethod==='personal_sign')return {...result,title:'Personal message signature',warning:'This message may authorize offchain actions. POA has not verified its meaning or the requesting application.'};
    if(!['eth_signTypedData_v3','eth_signTypedData_v4'].includes(signature.signatureMethod))return result;
    // MetaMask SDK provides an object; do not parse strings or accept legacy v1.
    const data=signature.data;
    if(!object(data)||!object(data.domain)||!object(data.message)||!object(data.types))return result;
    const contract=address(data.domain.verifyingContract),chain=uint(data.domain.chainId);
    if(!contract||!chain||chain==='0')return result;
    const message=data.message,rows=[{label:'Declared chain ID',value:chain},{label:'Declared verifying contract',value:contract}];
    if(data.primaryType==='Permit'&&fields(data.types,'Permit',permit)){
      const owner=address(message.owner),spender=address(message.spender),value=uint(message.value),nonce=uint(message.nonce),deadline=uint(message.deadline);
      if(!owner||owner!==address(signature.from)||!spender||value===null||nonce===null||deadline===null)return result;
      return {...result,title:'Declared ERC-2612 permit (unverified)',rows:[...rows,{label:'Declared owner',value:owner},{label:'Declared spender',value:spender},{label:'Raw allowance amount',value},{label:'Deadline (Unix seconds)',value:deadline}],warning:'If the contract implements this permit, the signature may let the spender use tokens later without another wallet confirmation. Token units, current allowance, nonce validity and contract semantics are unverified.'};
    }
    const single=data.primaryType==='PermitSingle'&&fields(data.types,'PermitSingle',permitSingle);
    const batch=data.primaryType==='PermitBatch'&&fields(data.types,'PermitBatch',permitBatch);
    if((single||batch)&&fields(data.types,'PermitDetails',details)){
      const spender=address(message.spender),deadline=uint(message.sigDeadline),items=single?[message.details]:message.details;
      if(!address(signature.from)||!spender||deadline===null||!Array.isArray(items)||items.length<1||items.length>8)return result;
      for(const item of items){
        if(!object(item))return result;
        const token=address(item.token),amount=uint(item.amount,160),expiration=uint(item.expiration,48),nonce=uint(item.nonce,48);
        if(!token||amount===null||expiration===null||nonce===null)return result;
        rows.push({label:'Declared token',value:token},{label:'Raw allowance amount',value:amount},{label:'Allowance expiration (Unix seconds)',value:expiration});
      }
      return {...result,title:'Declared Permit2 '+(single?'single':'batch')+' allowance (unverified)',rows:[...rows,{label:'Declared spender',value:spender},{label:'Signature deadline (Unix seconds)',value:deadline}],warning:'This signature may authorize later token spending. The verifying contract has not been authenticated as Permit2; token units, existing approvals, nonce validity and allowance effects are unverified.'};
    }
    return result;
  }catch{return result;}
}
// Contract addresses of an accepted permit declaration, for the unsigned contract-status lookup.
// Derived from signatureInsight() rows only: null for personal_sign, SIWE and any other typed data.
// The owner, amounts, nonces, deadlines and the signature itself are never part of the result.
export function parsePermit(signature){
  const insight=signatureInsight(signature);
  if(!insight.rows.length||!/^Declared (ERC-2612 permit|Permit2 (single|batch) allowance)/.test(insight.title))return null;
  const values=label=>insight.rows.filter(r=>r.label===label).map(r=>r.value);
  const chainId=values('Declared chain ID')[0],verifyingContract=values('Declared verifying contract')[0],spender=values('Declared spender')[0],tokens=values('Declared token');
  if(!chainId||!verifyingContract||!spender)return null;
  const kind=insight.title.startsWith('Declared ERC-2612')?'PERMIT':insight.title.includes('single')?'PERMIT2_SINGLE':'PERMIT2_BATCH';
  // Unlimited: an ERC-2612 value >= 2^255, or any Permit2 amount equal to the uint160 maximum.
  const amounts=values('Raw allowance amount').map(v=>BigInt(v));
  const unlimited=kind==='PERMIT'?amounts.some(v=>v>=(1n<<255n)):amounts.some(v=>v===(1n<<160n)-1n);
  // ERC-2612: the verifying contract is the token itself.
  return {kind,title:insight.title,warning:insight.warning,domain:{chainId},spender,verifyingContract,tokens:kind==='PERMIT'?[verifyingContract]:tokens,unlimited};
}
// General signature model for onSignature (0.10.0). Offline and bounded; never throws for any input and
// returns null only when the request cannot be read at all (the handler then shows "Not checked: internal error").
// lookup:true means the model names contracts for the unsigned status lookup: spender, verifyingContract and
// tokens only. The owner, amounts, nonces, deadlines, message text and the signature never leave this device.
// severity 'critical' only for kinds that can move assets (decision 3); SIWE, text and other typed data have none.
const CRITICAL='critical';
const RAW_WARNING='PoA cannot read this data. A raw signature can authorize a transaction or a token transfer on some contracts. Sign only if you expect this request from the site you are using.';
const SIWE_LINE=/^(\S{1,253}) wants you to sign in with your Ethereum account:$/;
const ASSET_FIELDS=['spender','operator','approved','delegatee','to'];
const ITEM_TYPES=['native ETH','ERC-20','ERC-721','ERC-1155','ERC-721 (criteria)','ERC-1155 (criteria)'];
const dai=[['holder','address'],['spender','address'],['nonce','uint256'],['expiry','uint256'],['allowed','bool']];
const tokenPermissions=[['token','address'],['amount','uint256']];
const PERMIT2_TRANSFER={PermitTransferFrom:{batch:false,witness:false},PermitBatchTransferFrom:{batch:true,witness:false},PermitWitnessTransferFrom:{batch:false,witness:true},PermitBatchWitnessTransferFrom:{batch:true,witness:true}};
const short=(v,n)=>{const s=String(v).replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n)+'…':s;};
const base=(kind,extra)=>({kind,severity:null,title:'',warning:'',rows:[],notes:[],alerts:[],chainId:null,lookup:false,spender:null,verifyingContract:null,tokens:[],unlimited:false,...extra});
function hexText(data){
  if(typeof data!=='string')return {ok:false};
  if(!/^0x(?:[0-9a-fA-F]{2})*$/.test(data))return {ok:true,text:data};
  if(data.length>1048576||typeof TextDecoder!=='function')return {ok:true,raw:true};
  const bytes=new Uint8Array((data.length-2)/2);for(let i=0;i<bytes.length;i++)bytes[i]=parseInt(data.slice(2+i*2,4+i*2),16);
  let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{return {ok:true,raw:true};}
  // Printable text only: control characters other than tab and newlines make it raw data.
  return /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)?{ok:true,raw:true}:{ok:true,text};
}
function personal(signature){
  const decoded=hexText(signature.data);if(!decoded.ok)return null;
  if(decoded.raw)return base('RAW',{severity:CRITICAL,title:'Raw data signature: cannot be read',warning:RAW_WARNING,notes:['Method: personal_sign']});
  const text=decoded.text,first=text.split('\n')[0].replace(/\r$/,''),siwe=SIWE_LINE.exec(first);
  if(siwe)return base('SIWE',{title:'Sign-in request (SIWE)',notes:['Domain stated in the message: '+short(siwe[1],120)+' (not verified by PoA)','Check that this domain matches the site you are using.'],warning:'PoA has not verified the requesting site or what it does with this sign-in.'});
  return base('TEXT',{title:'Personal message signature',notes:['Message: '+short(text,120)],warning:'This message may authorize offchain actions. POA has not verified its meaning or the requesting application.'});
}
const permitKinds={PERMIT:'PERMIT',PERMIT2_SINGLE:'PERMIT2_SINGLE',PERMIT2_BATCH:'PERMIT2_BATCH'};
function typed(signature){
  const data=signature.data;
  if(!object(data)||!object(data.domain)||!object(data.message)||!object(data.types))return null;
  const chain=uint(data.domain.chainId),chainId=chain&&chain!=='0'?chain:null,contract=address(data.domain.verifyingContract),message=data.message,primary=typeof data.primaryType==='string'?data.primaryType:'';
  const declared=[...(chainId?[{label:'Declared chain ID',value:chainId}]:[]),...(contract?[{label:'Declared verifying contract',value:contract}]:[])];
  // ERC-2612 and Permit2 allowances: the existing parser, unchanged.
  const parsed=parsePermit(signature);
  if(parsed)return base(permitKinds[parsed.kind],{severity:CRITICAL,title:parsed.title,warning:parsed.warning,rows:signatureInsight(signature).rows.filter(r=>r.label!=='Declared owner'),chainId:parsed.domain.chainId,lookup:true,spender:parsed.spender,verifyingContract:parsed.verifyingContract,tokens:parsed.tokens,unlimited:parsed.unlimited});
  // DAI-style permit(holder,spender,nonce,expiry,allowed): allowed=true is an unlimited allowance.
  if(primary==='Permit'&&fields(data.types,'Permit',dai)&&chainId&&contract){
    const holder=address(message.holder),spender=address(message.spender),nonce=uint(message.nonce),expiry=uint(message.expiry);
    if(holder&&holder===address(signature.from)&&spender&&nonce!==null&&expiry!==null&&typeof message.allowed==='boolean')
      return base('DAI_PERMIT',{severity:CRITICAL,title:'Declared DAI-style permit (unverified)',rows:[...declared,{label:'Declared spender',value:spender},{label:'Allowed',value:message.allowed?'true (unlimited allowance)':'false (revokes the allowance)'},{label:'Expiry (Unix seconds)',value:expiry}],
        warning:'If the contract implements this permit, the signature sets the spender allowance later without another wallet confirmation. Nonce validity and contract semantics are unverified.',chainId,lookup:true,spender,verifyingContract:contract,tokens:[contract],unlimited:message.allowed});
  }
  // Permit2 SignatureTransfer: one-time transfers of the permitted tokens to a spender-chosen recipient.
  const transfer=Object.hasOwn(PERMIT2_TRANSFER,primary)?PERMIT2_TRANSFER[primary]:null;
  if(transfer&&chainId&&contract&&fields(data.types,'TokenPermissions',tokenPermissions)){
    const head=[['permitted',transfer.batch?'TokenPermissions[]':'TokenPermissions'],['spender','address'],['nonce','uint256'],['deadline','uint256']],t=data.types[primary];
    const shape=transfer.witness?Array.isArray(t)&&t.length===5&&head.every(([n,ty],i)=>t[i]?.name===n&&t[i]?.type===ty)&&t[4]?.name==='witness'&&typeof t[4]?.type==='string':fields(data.types,primary,head);
    const spender=address(message.spender),nonce=uint(message.nonce),deadline=uint(message.deadline),items=transfer.batch?message.permitted:[message.permitted];
    if(shape&&spender&&nonce!==null&&deadline!==null&&address(signature.from)&&Array.isArray(items)&&items.length>=1&&items.length<=8&&items.every(object)){
      const tokens=[],rows=[...declared];let unlimited=false,valid=true;
      for(const item of items){const token=address(item.token),amount=uint(item.amount);if(!token||amount===null){valid=false;break;}tokens.push(token);if(BigInt(amount)>=(1n<<255n))unlimited=true;rows.push({label:'Declared token',value:token},{label:'Raw transfer amount',value:amount});}
      if(valid)return base('PERMIT2_TRANSFER',{severity:CRITICAL,title:'Declared Permit2 transfer signature (unverified)',rows:[...rows,{label:'Declared spender',value:spender},{label:'Signature deadline (Unix seconds)',value:deadline}],
        warning:'This signature may let the spender transfer the listed tokens out of your wallet once, without another confirmation, until the deadline. The verifying contract has not been authenticated as Permit2; token units and nonce validity are unverified.',chainId,lookup:true,spender,verifyingContract:contract,tokens:[...new Set(tokens)],unlimited});
    }
  }
  // Seaport OrderComponents: anyone can fill a signed order until endTime.
  const has=(name,field,type)=>Array.isArray(data.types[name])&&data.types[name].some(f=>f?.name===field&&f?.type===type);
  if(primary==='OrderComponents'&&contract&&has('OrderComponents','offerer','address')&&has('OrderComponents','offer','OfferItem[]')&&has('OrderComponents','endTime','uint256')&&['itemType:uint8','token:address','startAmount:uint256','endAmount:uint256'].every(s=>has('OfferItem',...s.split(':')))){
    const offerer=address(message.offerer),end=uint(message.endTime),offer=message.offer;
    if(offerer&&(!signature.from||offerer===address(signature.from))&&end!==null&&Array.isArray(offer)&&offer.length>=1&&offer.length<=8&&offer.every(object)){
      const notes=[],tokens=[];let valid=true;
      for(const item of offer){const type=uint(item.itemType,8),token=address(item.token),amount=uint(item.endAmount),id=item.identifierOrCriteria===undefined?'0':uint(item.identifierOrCriteria);
        if(type===null||Number(type)>5||!token||amount===null||id===null){valid=false;break;}
        if(Number(type)>0)tokens.push(token);
        notes.push('Offer: '+ITEM_TYPES[Number(type)]+(Number(type)>0?' '+token:'')+(Number(type)>=2?' · id '+short(id,24):'')+' · amount '+short(amount,40));}
      if(valid)return base('SEAPORT',{severity:CRITICAL,title:'Declared Seaport marketplace order (unverified)',rows:declared,notes:[...notes,'Order ends (Unix seconds): '+end],
        warning:'Anyone can fill this order until it ends, and filling it transfers the offered items out of your wallet. Prices, fees, recipients and the marketplace contract are unverified.',chainId,lookup:!!chainId,verifyingContract:contract,tokens:[...new Set(tokens)].slice(0,9)});
    }
  }
  // Any other typed data: no meaning is established. A top-level address field named like an asset grant is critical.
  const field=ASSET_FIELDS.find(k=>address(message[k]));
  return base('GENERIC',{severity:field?CRITICAL:null,title:'Typed-data signature: meaning not checked',rows:declared,notes:['Primary type '+(primary?short(primary,80):'not stated')],
    alerts:field?['This message names a spender or operator ('+field+' '+address(message[field])+'). It may let that address act on your assets.']:[],
    warning:'PoA has not checked what this message authorizes. Review the full wallet request before signing.',chainId,lookup:!!(chainId&&contract),verifyingContract:contract});
}
export function signatureModel(signature){
  try{
    if(!object(signature))return null;
    if(signature.signatureMethod==='personal_sign')return personal(signature);
    if(signature.signatureMethod==='eth_sign')return typeof signature.data==='string'?base('RAW',{severity:CRITICAL,title:'Raw data signature: cannot be read',warning:RAW_WARNING,notes:['Method: eth_sign']}):null;
    if(['eth_signTypedData_v3','eth_signTypedData_v4'].includes(signature.signatureMethod))return typed(signature);
    return null;
  }catch{return null;}
}
