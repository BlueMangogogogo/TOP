/* Pure point-in-time calculations. No requests, UI state, or score relaxation. */
(function(root){
'use strict';
const finite=x=>typeof x==='number'&&Number.isFinite(x),EPS=1e-12;
function pearson(x,y,start=0,end=Math.min(x.length,y.length),minimum=8){
 let n=0,sx=0,sy=0,sxx=0,syy=0,sxy=0;
 for(let i=start;i<end;i++){const a=x[i],b=y[i];if(!finite(a)||!finite(b))continue;n++;sx+=a;sy+=b;sxx+=a*a;syy+=b*b;sxy+=a*b;}
 const vx=n*sxx-sx*sx,vy=n*syy-sy*sy;if(n<minimum||vx<=EPS||vy<=EPS)return {r:null,n};
 return {r:Math.max(-1,Math.min(1,(n*sxy-sx*sy)/Math.sqrt(vx*vy))),n};
}
function optimal(x,y,{minWindow=20,maxWindow=120,step=5,minCoverage=.8,minimum=8}={}){
 const size=Math.min(x.length,y.length,maxWindow);if(size<minWindow)return null;
 const xx=x.slice(-size),yy=y.slice(-size),prefix=Array.from({length:6},()=>new Float64Array(size+1));
 for(let i=0;i<size;i++){for(let k=0;k<6;k++)prefix[k][i+1]=prefix[k][i];const a=xx[i],b=yy[i];if(!finite(a)||!finite(b))continue;const v=[1,a,b,a*a,b*b,a*b];for(let k=0;k<6;k++)prefix[k][i+1]+=v[k];}
 let best=null;
 for(let length=minWindow;length<=size;length+=step)for(let start=0;start+length<=size;start++){
  const end=start+length,n=prefix[0][end]-prefix[0][start];if(n<minimum||n+EPS<length*minCoverage)continue;
  const sx=prefix[1][end]-prefix[1][start],sy=prefix[2][end]-prefix[2][start],sxx=prefix[3][end]-prefix[3][start],syy=prefix[4][end]-prefix[4][start],sxy=prefix[5][end]-prefix[5][start];
  const vx=n*sxx-sx*sx,vy=n*syy-sy*sy;if(vx<=EPS||vy<=EPS)continue;const r=Math.max(-1,Math.min(1,(n*sxy-sx*sy)/Math.sqrt(vx*vy)));
  if(!best||r>best.r+EPS||Math.abs(r-best.r)<EPS&&(end>best.end||end===best.end&&length>best.length))best={r,n,start,end,length,coverage:n/length};
 }
 return best;
}
function score(best,tail){return finite(best)&&finite(tail)&&best>0&&tail>0?Math.sqrt(best*tail):null;}
function shapeDistance(x,y,benchmark){
 const n=60;if(x.length<n||y.length<n||benchmark.length<n)return null;
 x=x.slice(-n);y=y.slice(-n);benchmark=benchmark.slice(-n);
 if([...x,...y,...benchmark].some(v=>!finite(v)||v<=-100))return null;
 let a=1,b=1,m=1;const ax=[],by=[];
 for(let i=0;i<n;i++){a*=1+x[i]/100;b*=1+y[i]/100;m*=1+benchmark[i]/100;ax.push(a/m-1);by.push(b/m-1);}
 function normalize(v){const lo=Math.min(...v),range=Math.max(...v)-lo;return range>EPS?v.map(x=>(x-lo)/range):null;}
 const an=normalize(ax),bn=normalize(by);return an&&bn?Math.sqrt(an.reduce((s,a,i)=>s+(a-bn[i])**2,0)/n):null;
}
function nameAt(stock,date,asof){
 if(stock.history_names?.[date])return stock.history_names[date];
 const records=(stock.renames||[]).filter(r=>r.start_date&&r.start_date<=date&&(!r.end_date||r.end_date>=date)&&(!r.ann_date||r.ann_date<=date));
 if(records.length)return records.sort((a,b)=>a.start_date.localeCompare(b.start_date)).at(-1).name;
 return date===asof?stock.name:stock.code+'（历史名称待核）';
}
function active(stock,date){return !!stock&&(!stock.list_date||stock.list_date<=date)&&(!stock.delist_date||stock.delist_date>date);}
function membersAt(D,date){
 if(!D.replay_dates.includes(date))throw Error('该日没有完整历史成分快照，不用最新成员回填');
 const conceptMembers=D.concepts.map(c=>new Set(c.members[date]||[])),stockConcepts=Array.from({length:D.stocks.length},()=>[]);
 conceptMembers.forEach((set,c)=>set.forEach(s=>stockConcepts[s]?.push(c)));return {conceptMembers,stockConcepts};
}
function conceptName(c,date){const names=Object.keys(c.names||{}).filter(d=>d<=date).sort();return names.length?c.names[names.at(-1)]:c.code;}
function relative15(stock,end){
 if(end<14)return null;const r=stock.bars[5].slice(end-14,end+1);if(r.length!==15||r.some(v=>!finite(v)||v<=-100))return null;return (r.reduce((s,v)=>s*(1+v/100),1)-1)*100;
}
function getIdentity(D,index,date){
 const s=D.stocks[index],industry=(s.industries||[]).filter(r=>r.in_date&&r.in_date<=date&&(!r.out_date||r.out_date>=date)).sort((a,b)=>b.in_date.localeCompare(a.in_date));
 const unique=[...new Set(industry.map(r=>r.l1_name+' / '+r.l2_name))];
 const evidence=(D.business_evidence||[]).filter(r=>r.code===s.code&&r.ann_date&&r.ann_date<=date&&/^https?:\/\//.test(r.source_url||'')).sort((a,b)=>b.ann_date.localeCompare(a.ann_date));
 const end=D.dates.indexOf(date),history=s.bars[5],last5=history.slice(Math.max(0,end-4),end+1),five=last5.length===5&&last5.every(finite)?(last5.reduce((v,r)=>v*(1+r/100),1)-1)*100:null;
 const daily=(D.trading_features||[]).find(r=>r.code===s.code&&r.date===date)||{};
 return {limitExcluded:/ST/i.test(nameAt(s,date,D.asof)),emotion:(D.emotion||[]).find(r=>r.code===s.code&&r.date===date)||null,limitCovered:(D.trading_coverage||[]).some(r=>r.date===date&&r.api==='limit_list_d'&&r.complete),trading:{...daily,change:history[end]??null,return5:five},name:nameAt(s,date,D.asof),code:s.code,industry:unique.length===1?unique[0]:unique.length?'历史行业区间重叠，待核':'历史申万一/二级行业待补',business:evidence[0]||null};
}
function businessMatches(business,concept){if(!business)return [];const generic=new Set(['产品','其他','其他业务','服务','系统','软件','硬件','设备','制造','贸易','业务']);return (business.products||[]).filter(p=>p.name.length>=2&&!generic.has(p.name)&&concept.includes(p.name)).map(p=>p.name);}
function analyze(D,request,progress=()=>{}){
 const {code,date,scope='market',range=120,minWindow=20}=request;
 if(!['market','concept'].includes(scope)||!Number.isInteger(range)||range<60||range>120||!Number.isInteger(minWindow)||minWindow<8||minWindow>range)throw Error('分析参数不合法');
 const anchor=D.stocks.findIndex(s=>s.code===code),end=D.dates.indexOf(date),start=Math.max(0,end-range+1);
 if(anchor<0||end<0)throw Error('找不到该股票或基准日');if(!active(D.stocks[anchor],date))throw Error('该基准日股票尚未上市或已退市');
 const {conceptMembers,stockConcepts}=membersAt(D,date),x=D.stocks[anchor].bars[5].slice(start,end+1),own=new Set(stockConcepts[anchor]);
 const coverage=x.filter(finite).length/x.length;if(x.length<60||coverage<.8)throw Error('主分析股票窗口有效数据不足80%，不输出关联或相似榜');
 const correlations=[];
 for(let c=0;c<D.concepts.length;c++){const corr=pearson(x,D.concepts[c].returns.slice(start,end+1));if(finite(corr.r))correlations.push({c,r:corr.r,n:corr.n,member:own.has(c)});}
 const top=correlations.filter(r=>r.member).sort((a,b)=>b.r-a.r||D.concepts[a.c].code.localeCompare(D.concepts[b.c].code)).slice(0,3);
 const third=top.length===3?top[2].r:null,complement=third===null?[]:correlations.filter(r=>!r.member&&r.r>third+.02).sort((a,b)=>b.r-a.r);
 const leaderSet=new Set(),leaderGroups=[...top,...complement].map(r=>{
  const c=D.concepts[r.c],leaders=[...conceptMembers[r.c]].filter(i=>active(D.stocks[i],date)).map(i=>({index:i,ret:relative15(D.stocks[i],end)})).filter(s=>finite(s.ret)).sort((a,b)=>b.ret-a.ret||D.stocks[a.index].code.localeCompare(D.stocks[b.index].code)).slice(0,5).map(s=>{
   leaderSet.add(s.index);const stock=D.stocks[s.index],tag=(D.labels||[]).find(t=>t.code===stock.code&&t.concept===c.code&&['核','妖'].includes(t.label)&&t.known_at&&t.known_at.slice(0,10).replaceAll('-','')<=date&&/^https?:\/\//.test(t.source_url||'')&&t.reason);
   return {index:s.index,code:stock.code,name:nameAt(stock,date,D.asof),return15:s.ret,businessMatches:businessMatches(getIdentity(D,s.index,date).business,conceptName(c,date)),business:getIdentity(D,s.index,date).business,emotion:getIdentity(D,s.index,date).emotion,label:tag?{label:tag.label,reason:tag.reason,source_url:tag.source_url}:null};
  });return {index:r.c,code:c.code,name:conceptName(c,date),r:r.r,n:r.n,member:r.member,leaders};
 });
 const candidateSet=scope==='concept'?new Set([...own].flatMap(c=>[...conceptMembers[c]])):null,ranked=[];let scanned=0,eligible=0;
 for(let i=0;i<D.stocks.length;i++){
  if(i===anchor||candidateSet&&!candidateSet.has(i)||!active(D.stocks[i],date))continue;scanned++;
  const y=D.stocks[i].bars[5].slice(start,end+1),joint=x.reduce((n,a,j)=>n+(finite(a)&&finite(y[j])?1:0),0);
  if(joint+EPS<x.length*.8)continue;eligible++;
  const best=optimal(x,y,{minWindow,maxWindow:Math.min(range,x.length)});if(!best||best.r<.35)continue;
  const tail=pearson(x,y,Math.max(0,x.length-60),x.length,48);
  if(x.length<60||tail.n<48)continue;const value=score(best.r,tail.r);if(!finite(value)||value+EPS<.8)continue;
  const stock=D.stocks[i];ranked.push({index:i,code:stock.code,name:nameAt(stock,date,D.asof),score:value,best:best.r,tail:tail.r,bestStart:D.dates[start+best.start],bestEnd:D.dates[start+best.end-1],length:best.length,joint,coverage:joint/x.length,shape:shapeDistance(x,y,D.benchmark.slice(start,end+1))});
  if(scanned%250===0)progress({scanned,total:D.stocks.length});
 }
 ranked.sort((a,b)=>b.score-a.score||b.best-a.best||a.code.localeCompare(b.code));const similar=ranked.slice(0,50),similarSet=new Set(similar.map(s=>s.index));
 const keywordRows=[];const sources=new Set([...leaderSet,...similarSet]);sources.delete(anchor);
 for(let c=0;c<D.concepts.length;c++){
  let count=0,leaderCount=0,similarCount=0;for(const i of sources)if(conceptMembers[c].has(i)){count++;if(leaderSet.has(i))leaderCount++;if(similarSet.has(i))similarCount++;}
  if(count>=2)keywordRows.push({code:D.concepts[c].code,name:conceptName(D.concepts[c],date),count,leaderCount,similarCount,leaderCodes:[...sources].filter(i=>leaderSet.has(i)&&conceptMembers[c].has(i)).map(i=>D.stocks[i].code),similarCodes:[...sources].filter(i=>similarSet.has(i)&&conceptMembers[c].has(i)).map(i=>D.stocks[i].code)});
 }
 keywordRows.sort((a,b)=>b.count-a.count||b.leaderCount-a.leaderCount||a.code.localeCompare(b.code));
 return {code,date,start:D.dates[start],range:x.length,scope,coverage,identity:{...getIdentity(D,anchor,date),ownConcepts:[...own].map(i=>({code:D.concepts[i].code,name:conceptName(D.concepts[i],date)}))},keywordSamples:{leaders:[...leaderSet].filter(i=>i!==anchor).length,similar:[...similarSet].filter(i=>i!==anchor).length},concepts:leaderGroups,topCount:top.length,complementCount:complement.length,similar,qualified:ranked.length,scanned,eligible,keywords:keywordRows.slice(0,12),threshold:.8,minWindow,identityIndex:anchor};
}
function chart(D,code,date,range=120){
 const i=D.stocks.findIndex(s=>s.code===code),end=D.dates.indexOf(date);if(i<0||end<0)throw Error('无图表对象');const s=D.stocks[i],start=Math.max(0,end-range+1),rows=[];let level=100,broken=false;
 for(let t=start;t<=end;t++){
  const [o,h,l,c,p,r]=s.bars.map(a=>a[t]);
  if(![o,h,l,c,p,r].every(finite)||p<=0){broken=true;rows.push({date:D.dates[t],gap:true});continue;}
  // Never stitch across unknown missing returns; start a new explicitly marked segment.
  if(broken){level=100;broken=false;}
  const k=level/p;rows.push({date:D.dates[t],open:o*k,high:h*k,low:l*k,close:c*k,rawClose:c,return:r,segmentStart:rows.length===0||rows.at(-1).gap});level=c*k;
 }
 return {code,date,name:nameAt(s,date,D.asof),rows,rawClose:s.bars[3][end],source:'当日除权昨收链接的指数化K线；段首100，非人民币价格。缺日留断口，不跨缺口连线。'};
}
function compare(D,{anchor,code,date,range=120}){
 if(!D.replay_dates.includes(date)||!Number.isInteger(range)||range<60||range>120)throw Error('对比日期或窗口不可用');
 const ai=D.stocks.findIndex(s=>s.code===anchor),bi=D.stocks.findIndex(s=>s.code===code),end=D.dates.indexOf(date);
 if(ai<0||bi<0||end<0||!active(D.stocks[ai],date)||!active(D.stocks[bi],date))throw Error('该日对比股票未上市、已退市或不在数据集中');
 const start=Math.max(0,end-range+1),a=D.stocks[ai].bars[5].slice(start,end+1),b=D.stocks[bi].bars[5].slice(start,end+1),corr=pearson(a,b),coverage=corr.n/a.length;
 const shape=shapeDistance(a,b,D.benchmark.slice(start,end+1)),membership=membersAt(D,date),ac=new Set(membership.stockConcepts[ai]),bc=new Set(membership.stockConcepts[bi]),common=[...ac].filter(i=>bc.has(i)),union=new Set([...ac,...bc]);
 const identity=i=>({...getIdentity(D,i,date),ownConcepts:membership.stockConcepts[i].map(c=>({code:D.concepts[c].code,name:conceptName(D.concepts[c],date)}))});
 const A=identity(ai),B=identity(bi),ap=new Set((A.business?.products||[]).map(p=>p.name)),bp=new Set((B.business?.products||[]).map(p=>p.name)),pu=new Set([...ap,...bp]),pc=[...ap].filter(n=>bp.has(n));
 return {anchor,code,date,range,start:D.dates[start],end:date,chart:chart(D,code,date,range),a:A,b:B,correlation:coverage>=.8?corr.r:null,joint:corr.n,coverage,shape,shapeOverlap:finite(shape)?Math.max(0,1-shape)*100:null,conceptOverlap:union.size?common.length/union.size*100:null,commonConcepts:common.map(i=>conceptName(D.concepts[i],date)),conceptCounts:[ac.size,bc.size,union.size],sameIndustry:A.industry.includes('待')||B.industry.includes('待')?null:A.industry===B.industry,productOverlap:ap.size&&bp.size?pc.length/pu.size*100:null,commonProducts:pc,productCounts:[ap.size,bp.size,pu.size]};
}
const API={compare,pearson,optimal,score,shapeDistance,analyze,chart,membersAt,nameAt,active,getIdentity};if(typeof module!=='undefined'&&module.exports)module.exports=API;root.StockThemeCore=API;
})(typeof self!=='undefined'?self:globalThis);
