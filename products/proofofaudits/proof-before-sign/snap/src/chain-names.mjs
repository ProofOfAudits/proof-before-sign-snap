// Display names for chains PoA does not check yet. Unknown ids render as "chainId N"; never a network request.
const NAMES={1:'Ethereum mainnet',10:'OP Mainnet',56:'BNB Smart Chain',100:'Gnosis',137:'Polygon',250:'Fantom',324:'zkSync Era',8453:'Base',42161:'Arbitrum One',43114:'Avalanche C-Chain',59144:'Linea',534352:'Scroll',11155111:'Sepolia',17000:'Holesky'};
const decimal=id=>typeof id==='string'&&/^[1-9][0-9]{0,15}$/.test(id)?id:Number.isSafeInteger(id)&&id>0?String(id):null;
// 'eip155:137' -> '137'; anything malformed -> null.
export function caipChainId(chainId){const m=typeof chainId==='string'?/^eip155:([1-9][0-9]{0,15})$/.exec(chainId):null;return m?m[1]:null;}
export function chainName(id){const n=decimal(id);if(n===null)return 'an unrecognized network';return Object.hasOwn(NAMES,n)?NAMES[n]:'chainId '+n;}
// 'Polygon (chainId 137)', or 'chainId 999999' when the name is not known.
export function chainLabel(id){const n=decimal(id);if(n===null)return 'an unrecognized network';return Object.hasOwn(NAMES,n)?NAMES[n]+' (chainId '+n+')':'chainId '+n;}
