importScripts('stock-theme-core.js?v=6d61f1d537fe66269912e2e395c2fad2afd60c896a80a004d960b6f06521f982');
let DATA=null,busy=false;const cache=new Map();
self.onmessage=async({data:m})=>{
 if(m.type==='init'){
  try{
   const response=await fetch(m.url,{cache:'force-cache'});if(!response.ok)throw Error('行情资源HTTP '+response.status);
   const compressed=await response.arrayBuffer();const zipHash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',compressed))].map(x=>x.toString(16).padStart(2,'0')).join('');if(zipHash!==m.compressedHash)throw Error('压缩行情资源指纹不符');
   const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')),bytes=await new Response(stream).arrayBuffer();
   const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');if(hash!==m.hash)throw Error('行情资源指纹不符');DATA=JSON.parse(new TextDecoder().decode(bytes));
   self.postMessage({type:'ready',meta:{asof:DATA.asof,stocks:DATA.stocks.map(s=>({code:s.code,name:s.name})),concepts:DATA.concepts.length,dates:DATA.dates,replay_dates:DATA.replay_dates,collected_at:DATA.collected_at,methodology:DATA.methodology}});
  }catch(e){self.postMessage({type:'load_error',message:e.message});}return;
 }
 if(!DATA){self.postMessage({type:'error',id:m.id,message:'行情尚未载入'});return;}
 if(m.type==='compare'){
  try{self.postMessage({type:'compare',id:m.id,result:StockThemeCore.compare(DATA,m.request)});}catch(e){self.postMessage({type:'compare_error',id:m.id,message:e.message});}return;
 }
 if(m.type==='chart'){
  try{self.postMessage({type:'chart',id:m.id,result:StockThemeCore.chart(DATA,m.code,m.date,m.range)});}catch(e){self.postMessage({type:'chart_error',id:m.id,message:e.message});}return;
 }
 if(m.type!=='analyze')return;if(busy){self.postMessage({type:'error',id:m.id,message:'重算锁尚未释放'});return;}busy=true;
 try{
  const key=JSON.stringify([DATA.algorithm,m.request.code,m.request.date,m.request.scope,m.request.range,m.request.minWindow]);let result=cache.get(key),cached=!!result;const started=performance.now();
  if(!result){result=StockThemeCore.analyze(DATA,m.request,p=>self.postMessage({type:'progress',id:m.id,...p}));cache.set(key,result);if(cache.size>24)cache.delete(cache.keys().next().value);}
  self.postMessage({type:'result',id:m.id,key:m.key,result,cached,elapsed:performance.now()-started});
 }catch(e){self.postMessage({type:'error',id:m.id,message:e.message,key:m.key});}finally{busy=false;}
};
