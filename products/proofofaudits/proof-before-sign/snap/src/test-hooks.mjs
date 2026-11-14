// Local lifecycle e2e only: compiled in when POA_SNAP_TEST_HOOKS=1 (scripts/build.mjs refuses it for release
// builds, and check-manifest.mjs / bundle-audit.mjs fail if this method name appears in a bundle).
export const TEST_HOOK_METHOD='poa_testHooks_endowments';
export const onRpcRequest=async({request})=>{
 if(request?.method!==TEST_HOOK_METHOD)throw Error('method_not_found');
 return {abortController:typeof AbortController==='function',setTimeout:typeof setTimeout==='function',fetch:typeof fetch==='function'};
};
