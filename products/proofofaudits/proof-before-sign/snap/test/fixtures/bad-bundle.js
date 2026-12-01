// Deliberately bad bundle for test/bundle-audit.test.mjs: module-scope timer, fetch inside an IIFE, Date and Math.random.
"use strict";
var started=Date.now();
var jitter=Math.random();
(function(){var t=setTimeout(function(){},1);fetch('https://example.invalid');})();
var ok=function(){return setInterval(function(){},1);};
module.exports={onRpcRequest:async function(){return crypto.getRandomValues(new Uint8Array(1));}};
