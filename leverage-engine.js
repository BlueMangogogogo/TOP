/* Position estimate for positive-price linear instruments. Percent inputs use percentage points. */
function estimateLeverage(p) {
  const reject=message=>({status:'invalid',message});
  const positive=(...v)=>v.every(x=>Number.isFinite(x)&&x>0);
  const nonnegative=(...v)=>v.every(x=>Number.isFinite(x)&&x>=0);
  const side=p.side==='long'?1:-1;
  if(!positive(p.equity,p.riskPct,p.entry,p.stop,p.step,p.minQty,p.rr1,p.rr2)||p.riskPct>100||
     !nonnegative(p.available,p.feeEntry,p.feeExit,p.slippage,p.carry,p.priceStep,p.minNotional))return reject('请核对价格、风险预算和交易规格。');
  if([p.rr1,p.rr2].some(r=>Math.abs(r*10-Math.round(r*10))>1e-7))return reject('目标盈亏比最多一位小数。');
  if(side*(p.entry-p.stop)<=0)return reject('多头止损应低于开仓价，空头止损应高于开仓价。');
  const aligned=x=>!p.priceStep||Math.abs(x/p.priceStep-Math.round(x/p.priceStep))<1e-7;
  if(!aligned(p.entry)||!aligned(p.stop))return reject('开仓或止损价不符合价格步长。');
  const m=p.type==='stocks'?1:p.multiplier;
  const unitMargin=p.type==='stocks'?p.entry*p.marginPct/100:p.type==='futures'?p.marginPerUnit:p.entry*m/p.leverage;
  if(!positive(m,unitMargin)||(p.type==='crypto'&&p.leverage<1))return reject('请核对杠杆、乘数与保证金。');
  if(p.type==='futures'&&![p.step,p.minQty].every(Number.isInteger))return reject('期货步长和最低数量须为整数张。');
  const stop=p.stop-side*p.slippage;
  if(stop<=0)return reject('滑点调整后的止损成交价须大于零。');
  const fee=(price,amount)=>p.feeMode==='rate'?m*price*amount/100:amount;
  const openFee=fee(p.entry,p.feeEntry),fees=openFee+fee(stop,p.feeExit);
  const unitRisk=m*Math.abs(stop-p.entry)+fees, unitFunds=unitMargin+fees, budget=p.equity*p.riskPct/100;
  const riskLimit=Math.max(0,(budget-p.carry)/unitRisk),fundsLimit=Math.max(0,(p.available-p.carry)/unitFunds);
  const lots=Math.floor(Math.min(riskLimit,fundsLimit)/p.step+1e-10);
  const [mantissa,exponent=0]=String(p.step).split('e');
  const digits=Math.max(0,(mantissa.split('.')[1]||'').length-Number(exponent));
  if(!Number.isSafeInteger(lots)||digits>12)return reject('数量超出可计算精度。');
  let units=lots,quantity=Number((units*p.step).toFixed(digits));
  while(units>0&&(quantity*unitRisk+p.carry>budget||quantity*unitFunds+p.carry>p.available)){
    quantity=Number((--units*p.step).toFixed(digits));
  }
  const notional=quantity*p.entry*m;
  if(!quantity||quantity<p.minQty||notional<p.minNotional)return {status:'no-trade',quantity:0,message:'风险或资金预算不足以满足最低数量及金额。'};
  const risk=quantity*unitRisk+p.carry;
  const goals=[p.rr1,p.rr2].map(rr=>{
    const price=p.entry+side*rr*Math.abs(p.entry-p.stop);
    if(price<=0)return {rr,reachable:false};
    const gross=quantity*m*side*(price-p.entry),net=gross-quantity*(openFee+fee(price,p.feeExit))-p.carry;
    return {rr,reachable:true,price,gross,net,netRR:net/risk,accountReturn:100*net/p.equity,aligned:aligned(price)};
  });
  let liquidation='维持保证金、券源及实际成交条件须按券商或平台规则核对。';
  if(p.type==='crypto'){
    if(!nonnegative(p.liquidation))return reject('强平参考价须非负。');
    if(p.marginMode==='cross')liquidation='全仓模式受其他仓位影响，本次无法核验强平边界。';
    else if(!p.liquidation)liquidation='未提供逐仓强平参考价。';
    else if(p.stopBasis!=='mark')liquidation='止损与强平的触发基准不同，无法直接比较。';
    else liquidation=side*(p.stop-p.liquidation)<=0?'按所填标记价，可能先触及强平。':'按所填标记价，止损在强平参考价之前。';
  }
  return {status:'ready',quantity,notional,risk,margin:quantity*unitMargin,tradeFees:quantity*fees,
    fundsReserved:quantity*unitMargin+quantity*fees+p.carry,riskPercent:100*risk/p.equity,exposure:notional/p.equity,
    effectiveStop:stop,limiting:riskLimit<=fundsLimit?'单笔风险预算':'可用资金约束',goals,liquidation};
}

