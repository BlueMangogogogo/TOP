'use strict';
const $=id=>document.getElementById(id),pct=f=>(100*f).toFixed(2)+'%',money=v=>v>=1e7?v.toExponential(2):v.toFixed(1);
const goals=[...Array.from({length:21},(_,i)=>10+i),32,34,36,38,40,42,44,46,48,50,55,60,65,70,75,80,85,90,95,100,110,120,130,140,150,160,170,180,190,200,220,240,260,280,300];
const settings=[['win','胜率',20,75,1,45],['odds','盈亏比',.5,8,.1,2],['steps','观察交易笔数',50,500,10,100],['goal','目标年化收益',0,goals.length-1,1,30],['dd','可承受回撤',5,60,1,20],['annual','年均交易笔数',25,200,1,50]];
const colors=['#64ae9a','#78a2c8','#cba746','#ca89ac','#ac90c7','#bc7868','#93aa62','#62a4b0'];
const names={决策:['保守（1/4）','稳健（半额）','满额','激进（1.5×）','极限（2×）'],凯利:['1/12','1/8','1/6','1/4','1/2','满凯利','1.5×','2.1×']};
let result,done='',worker,seed,basis='决策',selected=-1,full=false,range=null,dragStart=null,transform;
const hidden={path:new Set(),dist:new Set()};
for(const [i,[id,label,min,max,step,value]] of settings.entries()){
  const field=document.createElement('label');field.className='range';
  field.innerHTML='<div class="row"><span>'+label+'</span><output id="'+id+'Out"></output></div><input aria-label="'+label+'" type="range" id="'+id+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'">';
  $(i<3?'primary':'secondary').append(field);$(id).oninput=change;
}
function params(){const val=id=>$(id).valueAsNumber;return {p:val('win')/100,b:val('odds'),steps:val('steps'),annual:val('annual'),goal:goals[val('goal')],dd:val('dd'),runs:2000};}
function pairs(list){return list.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('');}
function status(t){$('status').textContent=t;}
function change(){
  for(const [id] of settings){const v=$(id).valueAsNumber;$(id+'Out').textContent=id==='goal'?goals[v]+'%':['dd','win'].includes(id)?v+'%':id==='odds'?v.toFixed(1):v;}
  const {p,b}=params(),expect=p*b-(1-p),be=1/(1+b);
  $('expect').textContent=(expect>=0?'+':'')+expect.toFixed(3)+'R';
  $('math').innerHTML=pairs([['盈亏平衡胜率',(100*be).toFixed(1)+'%'],['高于盈亏平衡',((p-be)*100).toFixed(1)+'个百分点'],['凯利上限',pct(Math.max(0,p-(1-p)/b))]]);
  if(worker)stop();const stale=done!==JSON.stringify(params());
  status(stale?'待运行':'已完成');syncReady();if(stale&&result)$('handoff').textContent='参数已改变，图表保留上次结果。运行后可应用新参数。';
}
function syncReady(){const ready=result?.passed&&done===JSON.stringify(params())&&!worker;
  $('callback').disabled=$('startup').disabled=!ready;$('calc').href='simu-position.html';}
function stop(){worker?.terminate();worker=null;$('cancel').disabled=true;status('已取消');syncReady();}
function run(reshuffle=false){
  if(worker)stop();if(reshuffle||seed===undefined)seed=crypto.getRandomValues(new Uint32Array(1))[0];
  const par=params();worker=new Worker('simu-worker.js');$('progress').value=0;$('cancel').disabled=false;status('计算中');syncReady();
  worker.onerror=()=>{stop();status('计算失败，请重试');};
  worker.onmessage=({data})=>{if('progress' in data){$('progress').value=data.progress;return;}
    result=data.result;done=JSON.stringify(par);worker.terminate();worker=null;$('cancel').disabled=true;
    $('progress').value=100;status('已完成');$('status').title='样本种子 '+seed;
    $('risk').textContent=pct(result.risk);$('limits').innerHTML=pairs([['半额测试',pct(result.risk/2)],['主要风险约束',result.k===0?'期望非正':result.passed?'最大回撤':'未通过回撤测试'],['收益目标',result.required===null?'当前策略不可达':result.passed&&result.required<=result.risk?'风险上限内可达':'需突破风险边界']]);
    $('handoff').textContent=result.passed?'选择买点类型，将风险参数应用到仓位计算器':'当前参数没有通过验证的正风险档位';syncReady();selectBasis(basis);
  };worker.postMessage({...par,seed});
}
function transfer(point){try{localStorage.setItem('wb-simu-risk-'+point,JSON.stringify({full:result.risk*100,half:result.risk*50,at:Date.now()}));}catch{}
  const url='simu-position.html?risk='+(result.risk*100)+'&point='+point;$('calc').href=url;$('handoff').textContent='已选'+(point==='B1'?'回调':'启动')+'买点 · 半额 '+pct(result.risk/2)+'，满额 '+pct(result.risk)+'。打开仓位计算器可查看满额示例。';}
$('callback').onclick=()=>transfer('B1');$('startup').onclick=()=>transfer('B2');
function rows(){return result?.stats.filter(r=>r.basis===basis)||[];}
function selectBasis(value){basis=value;selected=-1;resetView();}
function resetView(){range=null;hidden.path.clear();hidden.dist.clear();render();}
function choose(i){selected=selected===i?-1:i;resetView();}
function render(){
  for(const [id,key] of [['decision','决策'],['theory','凯利']])$(id).setAttribute('aria-pressed',basis===key);
  $('basisText').textContent=result?(basis==='决策'?'以满额风险 '+pct(result.risk):'以满凯利 '+pct(result.k))+' 为基准':'';
  $('clear').hidden=selected===-1;
  $('cards').replaceChildren(...rows().map((s,i)=>{const b=document.createElement('button');b.className='card';b.setAttribute('aria-pressed',selected===i);b.style.setProperty('--c',colors[i]);
    b.innerHTML='<div class="row"><b><span class="dot">●</span> '+names[basis][i]+'</b><strong>'+pct(s.f)+'</strong></div><dl>'+pairs([['最终资金中位数',money(s.median)],['80分位回撤',pct(s.dd)],['腰斩概率',pct(s.half)],['接近归零概率',pct(s.ruin)]])+'</dl>';b.onclick=()=>choose(i);return b;}));
  const s=rows()[selected];$('detail').textContent=s?'最低样本 '+money(s.ends[0])+'　中位数 '+money(s.median)+'　最高样本 '+money(s.ends.at(-1)):'选择风险档查看样本详情。';
  for(const id of ['path','dist']){const pool=rows().map((s,i)=>[names[basis][i],i]).filter(([,i])=>selected<0||selected===i);
    if(id==='path'&&selected>=0){pool.splice(0,pool.length,...['最高样本','P90','中位数','P10','最低样本'].map(name=>[name,name]));}
    $(id+'Legend').replaceChildren(...pool.map(([name,i])=>{const b=document.createElement('button');b.textContent='● '+name;b.style.color=colors[typeof i==='number'?i:selected];b.style.opacity=hidden[id].has(i)?.4:1;b.setAttribute('aria-pressed',!hidden[id].has(i));b.onclick=()=>{if(hidden[id].has(i))hidden[id].delete(i);else hidden[id].add(i);render();};return b;}));
  }draw();
}
function density(row){
  if(row.density)return row.density;
  const logs=Array.from(row.ends,Math.log10),mean=logs.reduce((a,b)=>a+b)/logs.length;
  const sd=Math.sqrt(logs.reduce((s,n)=>s+(n-mean)**2,0)/logs.length);
  const bandwidth=Math.max(sd,1e-9)*logs.length**-.2;
  const lo=logs[0]-2*bandwidth,hi=logs.at(-1)+2*bandwidth;
  row.density=Array.from({length:180},(_,i)=>{const n=lo+(hi-lo)*i/179;return [10**n,logs.reduce((sum,v)=>sum+Math.exp(-.5*((v-n)/bandwidth)**2),0)/(logs.length*bandwidth*Math.sqrt(2*Math.PI))];});
  return row.density;
}
function draw(){
  if(!result)return;
  const items=rows().map((s,i)=>({s,i})).filter(({i})=>selected<0||i===selected);
  let min=Math.min(...items.map(({s})=>s.minSeen)),max=Math.max(...items.map(({s})=>s.maxSeen));
  if(min>=max){min=.001;max=Math.max(100,max);}
  const low=Math.log10(full?min:Math.max(.001,min/3)),high=Math.log10(full?max:Math.min(1e80,max*3));
  for(const id of ['path','dist']){
    const cv=$(id),w=cv.clientWidth,h=cv.clientHeight,dpr=devicePixelRatio||1,ctx=cv.getContext('2d');cv.width=w*dpr;cv.height=h*dpr;ctx.scale(dpr,dpr);
    const left=62,right=w-16,top=20,bottom=h-26,active=items.filter(({i})=>!hidden[id].has(i));
    const y=n=>bottom-(Math.log10(Math.max(.001,n))-low)/(high-low)*(bottom-top),unmap=py=>10**(low+(bottom-py)/(bottom-top)*(high-low));
    const muted=getComputedStyle(document.documentElement).getPropertyValue('--muted');
    ctx.font='11px system-ui';ctx.fillStyle=muted;ctx.textAlign='right';
    for(let i=0;i<=5;i++){const py=top+i*(bottom-top)/5;ctx.fillText(money(unmap(py)),left-5,py+3);ctx.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue('--line');ctx.setLineDash([2,3]);ctx.beginPath();ctx.moveTo(left,py);ctx.lineTo(right,py);ctx.stroke();}
    ctx.fillText(id==='path'?'交易笔数':'概率密度',right,h-5);
    if(id==='path'){ctx.textAlign='center';for(let t=0;t<5;t++)ctx.fillText(Math.round((items[0].s.bands.length-1)*t/5),left+(right-left)*t/5,h-5);}ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
    function line(points,color,alpha,width,dash=[]){ctx.beginPath();ctx.strokeStyle=color;ctx.globalAlpha=alpha;ctx.lineWidth=width;ctx.setLineDash(dash);points.forEach(([x,v],i)=>i?ctx.lineTo(x,y(v)):ctx.moveTo(x,y(v)));ctx.stroke();ctx.globalAlpha=1;}
    if(id==='path'){
      for(const {s,i} of active){const xy=arr=>arr.map((n,j)=>[left+j/(arr.length-1)*(right-left),n]);
        if(selected>=0){for(const a of s.sample)line(xy(a),colors[i],.13,.8);for(const [name,seq] of [['最高样本',s.maxPath],['P90',s.bands.map(v=>v[2])],['P10',s.bands.map(v=>v[0])],['最低样本',s.minPath]]){
          if(!hidden.path.has(name))line(xy(seq),name==='最低样本'?'#c86969':name==='最高样本'?muted:colors[i],.9,1.3,[3,3]);
        }}
        if(selected<0||!hidden.path.has('中位数'))line(xy(s.bands.map(v=>v[1])),colors[i],1,2);
      }
    }else{
      transform=unmap;
      const peak=Math.max(1e-8,...active.map(({s})=>Math.max(...density(s).map(p=>p[1]))));
      for(const {s,i} of active)line(density(s).map(([n,d])=>[left+(d/peak)*(right-left),n]),colors[i],1,2);
      if(range){ctx.fillStyle='#659ac539';ctx.fillRect(left,y(range[1]),right-left,y(range[0])-y(range[1]));}
    }
    line([[left,100],[right,100]],muted,.65,1,[2,4]);
    if(id==='dist'&&selected>=0&&active.length){
      const {s}=active[0];for(const [name,value] of [['P10',s.low],['P50',s.median],['P90',s.high]]){
        line([[left,value],[right,value]],muted,.7,1,[2,4]);
        ctx.fillStyle=muted;ctx.textAlign='left';ctx.fillText(name,left+3,y(value)-3);
      }
    }
    ctx.restore();
    const tip=cv.nextElementSibling;cv.onpointermove=e=>{
      const rect=cv.getBoundingClientRect(),px=e.clientX-rect.left,py=Math.max(top,Math.min(bottom,e.clientY-rect.top));
      if(id==='dist'&&dragStart!==null){range=[dragStart,unmap(py)].sort((a,b)=>a-b);draw();return;}
      const j=Math.round(Math.max(0,Math.min(1,(px-left)/(right-left)))*(items[0].s.bands.length-1));
      tip.textContent=id==='path'?['第 '+j+' 笔',...active.map(({s,i})=>names[basis][i]+' '+money(s.bands[j][1]))].join('\n'):'最终资金 '+money(unmap(py))+' · 拖动选择区间';
      tip.hidden=false;tip.style.left=Math.max(0,Math.min(w-tip.offsetWidth,px+8))+'px';tip.style.top=Math.max(0,Math.min(h-tip.offsetHeight,py+6))+'px';};cv.onpointerleave=()=>tip.hidden=true;
  }
  const visible=items;let count=0,total=0;
  if(range)for(const {s} of visible){for(const v of s.ends)if(v>=range[0]&&v<=range[1])count++;total+=s.ends.length;}
  $('range').textContent=range&&total?'资金区间 '+money(range[0])+' 至 '+money(range[1])+' · 样本落入概率 '+pct(count/total):'沿分布图上下拖动可查看区间概率。';
}
$('dist').onpointerdown=e=>{if(!transform)return;const cv=e.currentTarget;dragStart=transform(Math.max(20,Math.min(cv.clientHeight-26,e.clientY-cv.getBoundingClientRect().top)));cv.setPointerCapture(e.pointerId);};
$('dist').onpointerup=$('dist').onpointercancel=()=>{dragStart=null;};
$('decision').onclick=()=>selectBasis('决策');$('theory').onclick=()=>selectBasis('凯利');$('clear').onclick=()=>{selected=-1;resetView();};
$('reset').onclick=()=>{range=null;draw();};$('scale').onclick=()=>{full=!full;$('scale').textContent='尺度：'+(full?'全量':'聚焦');draw();};
$('run').onclick=()=>run();$('shuffle').onclick=()=>run(true);$('cancel').onclick=stop;
function drawer(open){document.body.classList.toggle('open',open);$('shade').hidden=!open;$('open').setAttribute('aria-expanded',open);}
$('open').onclick=()=>drawer(true);$('shade').onclick=$('close').onclick=()=>drawer(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape')drawer(false);});window.addEventListener('resize',draw);
document.documentElement.classList.toggle('dark',localStorage.getItem('wb-research-theme')!=='light');
$('theme').onclick=()=>{const theme=document.documentElement.classList.toggle('dark')?'dark':'light';localStorage.setItem('wb-research-theme',theme);localStorage.setItem('radar-theme',theme);draw();};
$('share').onclick=()=>{if(!result)return;const c=document.createElement('canvas'),ctx=c.getContext('2d');c.width=1200;c.height=920;ctx.fillStyle=getComputedStyle(document.body).backgroundColor;ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle=getComputedStyle(document.body).color;ctx.font='24px sans-serif';const par=JSON.parse(done);ctx.fillText('概率模拟 · 胜率 '+pct(par.p)+' · 盈亏比 '+par.b+' · '+par.steps+' 笔',25,40);ctx.font='18px sans-serif';ctx.fillText('满额风险 '+pct(result.risk)+'　'+basis+'　'+(selected<0?'全部档位':names[basis][selected]),25,78);for(const [i,id] of ['path','dist'].entries()){ctx.fillText(id==='path'?'资金曲线':'最终资金分布',25,123+396*i);ctx.drawImage($(id),20,140+396*i,1160,350);}const a=document.createElement('a');a.download='概率模拟.png';a.href=c.toDataURL();a.click();};
for(const id of ['path','dist'])$(id).ondblclick=()=>{dragStart=null;range=null;$('scale').click();};
change();run(true);

