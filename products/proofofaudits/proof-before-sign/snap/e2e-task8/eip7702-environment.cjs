// Test-only jest environment for e2e-task8/eip7702.e2e.js. snaps-jest builds its onTransaction helper in the test
// environment (Node's own module cache, outside the test sandbox), and its TransactionOptionsStruct rejects `type` and
// `authorizationList`. This environment widens that struct so a type-4 transaction reaches the Snap. The Snap execution
// environment itself accepts any JSON transaction record. Nothing here is bundled into the Snap.
const structs=require('@metamask/snaps-simulation');
const {assign,object,optional,array,any}=require('@metamask/superstruct');
const {TestEnvironment}=require('@metamask/snaps-jest');
const cjs=require(require.resolve('@metamask/snaps-simulation').replace(/index\.cjs$/,'structs.cjs'));
cjs.TransactionOptionsStruct=assign(structs.TransactionOptionsStruct,object({type:optional(any()),authorizationList:optional(array(any()))}));
module.exports=TestEnvironment;
