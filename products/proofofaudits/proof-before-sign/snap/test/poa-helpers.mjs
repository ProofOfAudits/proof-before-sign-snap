// Shared Task 8 test helpers: normalize -> MOCK preview -> gate -> display, all through the bundled modules.
import {loadPoa} from './poa-load.mjs';
import {buildPreview,baseTx} from './poa-mock-fixtures.mjs';
export async function scenario(spec={},{tx=baseTx(),chainId='eip155:1',now=Date.now(),local=false}={}){
 const poa=await loadPoa();
 const n=poa.normalizeSnapTx(tx,chainId,{local,snapVersion:'0.10.0'});
 if(!n.ok)throw Error('normalize failed: '+n.code);
 const body=buildPreview(n.expected,spec,now);
 const gate=poa.verifyPreview(body,{expected:n.expected,now,maxFrames:5000});
 const display=poa.toDisplay(gate,{chainCaip2:chainId,chainName:n.chain.name,authorizationListPresent:n.expected.tx.authorizationList!==undefined});
 return {poa,n,body,gate,display};
}
export const noFirmInSummary=(poa,d)=>!/Firm-attested/.test(JSON.stringify(poa.summaryScreen(d,false)));
