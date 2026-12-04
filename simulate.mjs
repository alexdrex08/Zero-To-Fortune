import fs from 'node:fs';
import {newGame,CONFIG,tick,openBusiness,upgrade,businessDetails,train,nextTraining,transferSavings,decideMaintenance,sellBusiness,settlePending,netWorth,score} from './src/engine.mjs';
import {businessStats} from './src/progression.mjs';
import {quoteCredits,acceptCredit} from './src/credit.mjs';
import {pendingEventDetails,resolveEvent} from './src/events.mjs';
const rng=seed=>()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
const rows=[];
function options(s){let arr=[];for(const [key,b] of Object.entries(CONFIG.businesses)){
 const own=s.businesses[key];if(!own){arr.push({key,kind:'open',price:b.opening,gain:b.gross-b.operating});continue;}
 const st=businessDetails(s,key);for(const kind of ['productivity','efficiency']){
  if(own[kind]>=4)continue;const price=kind==='productivity'?st.nextProductivity:st.nextEfficiency;
  const plus={...own,[kind]:own[kind]+1};let gain=businessStats(b,plus).net-st.net;
  const other=kind==='productivity'?'efficiency':'productivity';
  if(own[other]<=own[kind]&&own[other]<4){const full={...plus,[other]:plus[other]+1};const price2=other==='productivity'?st.nextProductivity:st.nextEfficiency;
  gain=Math.max(gain,(businessStats(b,full).net-st.net)*price/(price+price2));}
  arr.push({key,kind,price,gain});
 }}return arr;}
function simulate(rate,fraction,maint,career,seed,loan){
 const s=newGame({eventsEnabled:true}),random=rng(seed);s.config={...CONFIG,savingsDailyRate:rate};
 let maxedDay=null,storeOpenDay=null,goalDay=null,events=0,loanTaken=false;
 if(loan){let offers=quoteCredits(s,{context:'voluntary',amount:7000,term:10,purpose:'comidas',rng:()=>.2});let chosen=offers.find(x=>x.lender==='Respaldo'&&x.eligible);
 if(chosen){acceptCredit(s,chosen);openBusiness(s,'comidas');loanTaken=true;}}
 for(let i=0;i<180;i++){
  const reserve=career==='roi'?1300:career==='balanced'?2000:3500;
  if(career==='career'||(career==='balanced'&&s.level<4)){
   const nt=nextTraining(s);if(nt&&s.training<0&&s.cash>=nt.cost+reserve+1500)train(s);
  }
  for(let j=0;j<(career==='roi'?3:career==='balanced'?2:1);j++){
   const eligible=options(s).filter(x=>x.price<=s.cash-reserve).sort((a,b)=>b.gain/b.price-a.gain/a.price);
   if(!eligible.length)break;const x=eligible[0];if(x.kind==='open'){openBusiness(s,x.key);if(x.key==='tienda')storeOpenDay=Math.ceil(s.tick/6)}else upgrade(s,x.key,x.kind);
  }
  if(career==='roi'&&s.level<3&&s.training<0){const nt=nextTraining(s);if(nt&&s.cash>nt.cost+reserve+10000)train(s)}
  // Fixed fraction of unencumbered cash to reserves, deposits aren't invested until next-day opening.
  const desired=Math.floor(Math.max(0,s.cash-4000)*fraction);
  const addition=Math.max(0,desired-s.savings);if(addition>=500&&s.cash>=addition+reserve)transferSavings(s,addition,true);
  try{tick(s)}catch(e){return {rate,fraction,maint,career,seed,loan,failed:true,error:e.message,day:s.tick/6};}
  while(s.pendingMaintenance){const choice=maint==='mixed'?(random()<.24?'defer':random()<.52?'economic':'preventive'):maint;
   decideMaintenance(s,choice,{rng:random});}
  if(s.pendingDue){const shortage=Math.max(0,s.pendingDue-s.cash);
   if(shortage>0&&s.savings>0)transferSavings(s,Math.min(shortage,s.savings),false);
   if(s.cash<s.pendingDue){for(const key of Object.keys(s.businesses)){sellBusiness(s,key);if(s.cash>=s.pendingDue)break;}}
   if(s.cash<s.pendingDue)return {rate,fraction,maint,career,seed,loan,failed:true,day:s.tick/6};settlePending(s);
  }
  if(s.pendingEvent){const ev=pendingEventDetails(s);const possible=ev.options.map((o,j)=>({...o,j,utility:(o.cash||0)+(o.bonus||0)*(o.duration||0)})).filter(o=>s.cash+(o.cash||0)>=0);
   possible.sort((a,b)=>b.utility-a.utility);resolveEvent(s,possible[0]?.j??0);events++;}
  if(!goalDay&&netWorth(s)>=170000)goalDay=Math.ceil(s.tick/6);
  if(!maxedDay&&Object.keys(s.businesses).length===3&&Object.keys(CONFIG.businesses).every(k=>businessDetails(s,k).level===5))maxedDay=Math.ceil(s.tick/6);
 }
 const result=score(s);return {rate,fraction,maint,career,seed,loan,loanTaken,failed:false,day:30,worth:result.worth,points:result.total,passed:result.total>=80,interest:s.savingsInterestEarned,storeOpenDay,maxedDay,goalDay,level:s.level,events};
}
for(const rate of [0,.005,.01,.015,.025])for(const fraction of [0,.15,.3,.5])for(const maint of ['preventive','mixed'])for(const career of ['roi','balanced','career'])for(let seed=1;seed<=8;seed++)for(const loan of [false,true])rows.push(simulate(rate,fraction,maint,career,seed,loan));
const fields=[...new Set(rows.flatMap(x=>Object.keys(x)))];fs.writeFileSync('simulation_v04.csv',fields.join(',')+'\n'+rows.map(r=>fields.map(k=>r[k]??'').join(',')).join('\n'));console.log('Simuladas',rows.length);
