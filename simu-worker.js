
function simulate({p,b,steps,annual,goal,dd,runs,seed}){
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const k=Math.max(0,p-(1-p)/b),expect=p*b-(1-p);
  const growth=f=>p*Math.log(1+b*f)+(1-p)*Math.log(1-f);
  let required=null,risk=0,passed=false;
  if(expect>0&&k>0){
    const target=Math.log(1+goal/100)/annual;
    if(growth(k)>=target){
      let low=0,high=k;
      for(let i=0;i<20;i++){const mid=(low+high)/2;if(growth(mid)<target)low=mid;else high=mid;}
      required=high;
    }
    let low=0,high=k;
    risk=k; // Match the reference fallback and flag it separately in the display.
    for(let i=0;i<8;i++){
      const f=(low+high)/2,losses=new Float64Array(300);
      for(let r=0;r<300;r++){
        let wealth=1,peak=1;
        for(let t=0;t<steps;t++){
          wealth*=random()<p?1+b*f:1-f;peak=Math.max(peak,wealth);
          losses[r]=Math.max(losses[r],(peak-wealth)/peak);
        }
      }
      if(losses.sort()[240]>dd/100)high=f;
      else{low=f;risk=f;passed=true;}
    }
  }
  const outcomes=Uint8Array.from({length:runs*steps},()=>random()<p);
  const stats=[];
  for(const [basis,base,factors] of [['决策',risk,[.25,.5,1,1.5,2]],['凯利',k,[1/12,1/8,1/6,.25,.5,1,1.5,2.1]]]){
    for(const factor of factors){
      const f=base*factor,ends=new Float64Array(runs),losses=new Float64Array(runs);
      const columns=Array.from({length:steps+1},()=>new Float64Array(runs));
      let half=0,ruin=0,minSeen=100,maxSeen=100;
      for(let r=0;r<runs;r++){
        let wealth=100,peak=100; columns[0][r]=100;
        for(let t=0;t<steps;t++){
          if(wealth>.001)wealth=Math.max(.001,Math.min(1e80,wealth*(outcomes[r*steps+t]?1+b*f:1-f)));
          columns[t+1][r]=wealth;minSeen=Math.min(minSeen,wealth);maxSeen=Math.max(maxSeen,wealth);
          peak=Math.max(peak,wealth);losses[r]=Math.max(losses[r],(peak-wealth)/peak);
        }
        ends[r]=wealth;if(wealth<50)half++;if(wealth<10)ruin++;
      }
      const sample=Array.from({length:30},(_,i)=>columns.map(c=>c[i]));
      const minIndex=ends.indexOf(Math.min(...ends)),maxIndex=ends.indexOf(Math.max(...ends));
      const minPath=columns.map(c=>c[minIndex]);
      const maxPath=columns.map(c=>c[maxIndex]);
      const bands=columns.map(c=>{c.sort();return [.1,.5,.9].map(q=>c[Math.floor(runs*q)]);});
      ends.sort();losses.sort();
      self.postMessage({progress:Math.round((stats.length+1)*100/13)});
      stats.push({minSeen,maxSeen,ends,sample,bands,minPath,maxPath,basis,factor,f,low:ends[Math.floor(runs*.1)],median:ends[Math.floor(runs*.5)],high:ends[Math.floor(runs*.9)],dd:losses[Math.floor(runs*.8)],half:half/runs,ruin:ruin/runs});
    }
  }
  return {expect,k,required,risk,passed,stats};
}

self.onmessage=e=>self.postMessage({result:simulate(e.data)});
