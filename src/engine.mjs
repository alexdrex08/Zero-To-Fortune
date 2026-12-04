import {businessStats, businessLevel, MAX_BUSINESS_LEVEL} from './progression.mjs';
import {maybeEvent, applyEffects} from './events.mjs';
import { creditDue, payScheduled } from './credit.mjs';
import { maintenanceDue, maintenanceChoices, chooseMaintenance, accrueSavings, recordSavingsOpening, savingsProjectedInterest } from './finance.mjs';
export const CONFIG = Object.freeze({
  duration:180, intervalsPerDay:6, intervalSeconds:10, cashInitial:4000,
  salaryInitial:200, salaryUpgraded:260, trainingCost:3000, trainingIntervals:10,
  career:[{level:1,salary:200,cost:0,intervals:0},{level:2,salary:260,cost:3000,intervals:10},{level:3,salary:360,cost:5000,intervals:12},{level:4,salary:520,cost:8500,intervals:15},{level:5,salary:750,cost:14000,intervals:18}],
  dailyExpenses:{vivienda:800,alimentacion:250,transporte:150}, targetNetWorth:170000, savingsDailyRate:0.01, maintenanceChoiceEveryDays:3,
  businesses:{
    bebidas:{name:'Puesto de bebidas',opening:3500,gross:110,level2Gross:250,operating:25,productivityCost:1300,productivityAdd:45,efficiencyCost:600,efficiencySave:15},
    comidas:{name:'Puesto de comidas',opening:9500,gross:280,level2Gross:420,operating:75,productivityCost:2600,productivityAdd:90,efficiencyCost:1200,efficiencySave:35},
    tienda:{name:'Tienda pequeña',opening:25000,gross:550,level2Gross:830,operating:150,productivityCost:7000,productivityAdd:180,efficiencyCost:3000,efficiencySave:60},
  }
});
const sum = o=>Object.values(o).reduce((a,b)=>a+b,0);
export function newGame({eventsEnabled=false}={}){return {
  tick:0,config:CONFIG,cash:CONFIG.cashInitial,savings:0,paused:false,completed:false,failed:false,pendingDue:0,
  training:-1,trainingTarget:null,level:1,businesses:{},debts:[],quoteRounds:{},nextCreditId:1,pendingId:null,ledger:[],achievements:{trained:false,productive:false,efficient:false,day15:false},
  incomeLog:{},events:[],eventsEnabled,pendingEvent:null,effects:[],lastLesson:null, pendingMaintenance:null,maintenanceDecisions:{},maintenancePenalty:{},deferredRepairs:[],savingsOpening:0, savingsInterestEarned:0
};}
const ensure=(condition,message)=>{if(!condition)throw Error(message)};
function entry(s,type,amount,desc){s.cash+=amount;s.ledger.push({tick:s.tick,type,amount,desc});}
export function totalDue(s){const day=Math.max(1,Math.ceil(s.tick/CONFIG.intervalsPerDay));return sum(CONFIG.dailyExpenses)+maintenanceDue(s,day)+creditDue(s,day).reduce((a,p)=>a+p.amount,0)}
export function openBusiness(s,key){ensure(!s.completed&&!s.failed&&!s.pendingDue&&!s.pendingMaintenance&&!s.pendingEvent,'Partida no disponible');const b=CONFIG.businesses[key];ensure(b,'Negocio no existe');ensure(!s.businesses[key],'Ya tienes ese negocio');ensure(s.cash>=b.opening,'Saldo insuficiente');entry(s,'compra',-b.opening,b.name);s.businesses[key]={productivity:0,efficiency:0,invested:b.opening,profitableIntervals:0,netAccum:0};}
export function upgrade(s,key,type){
 ensure(!s.completed&&!s.failed&&!s.pendingDue&&!s.pendingEvent&&!s.pendingMaintenance,'Partida no disponible');
 const b=CONFIG.businesses[key],owned=s.businesses[key];ensure(b&&owned,'No posees ese negocio');
 ensure(type==='productivity'||type==='efficiency','Mejora no válida');
 ensure(owned[type]<MAX_BUSINESS_LEVEL-1,'Alcanzaste el máximo de mejoras');
 const prior=businessLevel(owned),stats=businessStats(b,owned);
 const price=type==='productivity'?stats.nextProductivity:stats.nextEfficiency;
 ensure(s.cash>=price,'Saldo insuficiente');
 entry(s,'mejora',-price,`${b.name}: ${type} nivel ${owned[type]+1}`);
 owned[type]++;owned.invested+=price;
 const after=businessLevel(owned);
 if(after>prior)s.ledger.push({tick:s.tick,type:'ascenso_negocio',amount:0,desc:`${b.name} ascendió al nivel ${after}`});
}
export function nextTraining(s){return CONFIG.career[s.level]??null;}
export function train(s){
 ensure(!s.completed&&!s.failed&&!s.pendingDue&&!s.pendingMaintenance&&!s.pendingEvent,'Partida no disponible');
 const target=nextTraining(s);ensure(target&&s.training<0,'Formación no disponible');
 ensure(s.cash>=target.cost,'Saldo insuficiente');
 entry(s,'formación',-target.cost,`Formación profesional · nivel ${target.level}`);
 s.training=0;s.trainingTarget=target.level;
}
export function transferSavings(s,amount,toSavings=true){ensure(!s.completed&&!s.failed&&!s.pendingMaintenance&&!s.pendingEvent&&(!s.pendingDue||!toSavings),'Partida no disponible');ensure(Number.isSafeInteger(amount)&&amount>0,'Importe inválido');if(toSavings){ensure(s.cash>=amount,'Saldo insuficiente');s.cash-=amount;s.savings+=amount;}else{ensure(s.savings>=amount,'Ahorro insuficiente');s.savings-=amount;s.cash+=amount;}s.ledger.push({tick:s.tick,type:'traspaso',amount:0,desc:toSavings?'Ahorrar':'Retirar'});}
export function businessNet(s,key){return businessStats(CONFIG.businesses[key],s.businesses[key]).net;}
export function businessDetails(s,key){return businessStats(CONFIG.businesses[key],s.businesses[key]);}
export function assetValue(s){return Object.entries(s.businesses).reduce((a,[key,v])=>{
 const b=CONFIG.businesses[key],investment=v.invested??b.opening+(v.productivity?b.productivityCost:0)+(v.efficiency?b.efficiencyCost:0);
 return a+Math.floor(investment*.6+0.5);
 },0)}
export function contractualDebt(s){return s.debts.reduce((a,d)=>a+d.remainingContractual,0)}
export function netWorth(s){const day=Math.max(1,Math.ceil(s.tick/CONFIG.intervalsPerDay));const creditPart=s.pendingDue?creditDue(s,day).reduce((a,p)=>a+p.amount,0):0;return s.cash+s.savings+assetValue(s)-contractualDebt(s)-Math.max(0,s.pendingDue-creditPart)}
export function sellBusiness(s,key){ensure(!s.completed&&!s.failed,'Partida no disponible');const owned=s.businesses[key];ensure(owned,'Negocio no poseído');const b=CONFIG.businesses[key],value=Math.floor((owned.invested??b.opening+(owned.productivity?b.productivityCost:0)+(owned.efficiency?b.efficiencyCost:0))*.6+0.5);delete s.businesses[key]; if(s.maintenancePenalty)delete s.maintenancePenalty[key]; if(s.maintenanceDecisions)delete s.maintenanceDecisions[key];entry(s,'venta',value,`Venta ${b.name}`);return value;}
export function settlePending(s){ensure(s.pendingDue>0,'No existe obligación vencida');ensure(s.cash>=s.pendingDue,'Falta liquidez');entry(s,'obligaciones',-s.pendingDue,'Obligaciones y cuotas');payScheduled(s,Math.max(1,Math.ceil(s.tick/CONFIG.intervalsPerDay)));accrueSavings(s);recordSavingsOpening(s);s.pendingDue=0;s.pendingId=null;if(s.tick===CONFIG.duration)s.completed=true;}
export function tick(s){ensure(!s.completed&&!s.failed&&!s.paused&&!s.pendingDue&&!s.pendingEvent&&!s.pendingMaintenance,'Reloj detenido');ensure(s.tick<CONFIG.duration,'Partida terminada');s.tick++;
 const salary=CONFIG.career[s.level-1].salary;
 entry(s,'salario',salary,'Salario laboral');
 for(const key of Object.keys(s.businesses)){
  const b=CONFIG.businesses[key],owned=s.businesses[key];const stats=businessStats(b,owned),gross=stats.gross,cost=stats.operating,net=stats.net;
  entry(s,'ingreso_bruto',gross,b.name);entry(s,'costo_operativo',-cost,b.name);
  const penalty=s.maintenancePenalty?.[key];if(penalty?.remaining>0){const lost=Math.floor(gross*penalty.rate+0.5);entry(s,'penalizacion_mantenimiento',-lost,`Rendimiento reducido · ${b.name}`);penalty.remaining--;if(!penalty.remaining)delete s.maintenancePenalty[key];}
  owned.profitableIntervals+=net>0?1:0;owned.netAccum+=net;
  if(owned.productivity>0)s.achievements.productive=true;
  if(owned.efficiency>0)s.achievements.efficient=true;
  if(owned.profitableIntervals>=6){s.achievements.sustained??=[];if(!s.achievements.sustained.includes(key))s.achievements.sustained.push(key)}
  if(owned.netAccum>=b.opening)s.achievements.recovered=true;
 }
 applyEffects(s);
 if(s.training>=0){s.training++;const target=CONFIG.career[s.trainingTarget-1];if(s.training>=target.intervals){s.training=-2;s.level=s.trainingTarget;s.trainingTarget=null;s.achievements.trained=true;s.ledger.push({tick:s.tick,type:'ascenso_laboral',amount:0,desc:`Ascenso profesional: nivel ${s.level}`});}}
 if(s.tick===90)s.achievements.day15=true;
 if(s.tick%CONFIG.intervalsPerDay===0){
  const day=s.tick/CONFIG.intervalsPerDay;
  // Se detiene el cierre antes de liquidar, para escoger alternativas de mantenimiento.
  if(day%CONFIG.maintenanceChoiceEveryDays===0&&day<30){
   const choices=maintenanceChoices(s,day);
   if(choices.length){s.pendingMaintenance={day,keys:choices,index:0};return s;}
  }
  closeDay(s);
 }
 if(s.tick===CONFIG.duration&&!s.pendingDue&&!s.pendingMaintenance)s.completed=true;
 if(!s.pendingDue&&!s.pendingMaintenance&&!s.completed)maybeEvent(s);
 return s;
}

/** Liquida obligaciones una sola vez, también después de un diálogo de mantenimiento. */
export function closeDay(s){
 const day=s.tick/CONFIG.intervalsPerDay;
 ensure(Number.isInteger(day)&&day>0&&!s.pendingMaintenance&&!s.pendingDue,'Cierre no disponible');
 const due=totalDue(s);if(s.cash>=due){entry(s,'obligaciones',-due,'Gastos personales, mantenimiento y cuotas');payScheduled(s,day);accrueSavings(s);recordSavingsOpening(s);}
 else {s.pendingDue=due;s.pendingId=`due-${s.tick}`;}
 if(s.tick===CONFIG.duration&&!s.pendingDue)s.completed=true;
}
export function decideMaintenance(s,option,{rng=Math.random}={}){
 ensure(!!s.pendingMaintenance,'No hay mantenimiento por resolver');
 const {day,keys,index}=s.pendingMaintenance;
 const key=keys[index];chooseMaintenance(s,key,day,option,rng);
 if(index+1<keys.length)s.pendingMaintenance.index++;
 else {s.pendingMaintenance=null;closeDay(s);if(!s.pendingDue&&!s.completed)maybeEvent(s);}
 return s;
}
export { savingsProjectedInterest };

export function fastForward(s,n){for(let i=0;i<n;i++)tick(s);return s;}
export function classify(total,failed=false){return failed?'perdiste':total>=80?'ganaste':total>=50?'ganaste_con_dificultades':'perdiste';}
export function score(s){
 const worth=netWorth(s),financial=Math.min(60,Math.max(0,60*worth/CONFIG.targetNetWorth));
 const entries=Object.entries(s.businesses);const sustained=s.achievements.sustained??[];
 const profitable=sustained.length>0||entries.some(([k,v])=>v.profitableIntervals>=6);
 const second=sustained.length>=2||entries.filter(([k,v])=>v.profitableIntervals>=6).length>=2;
 const recovered=s.achievements.recovered||entries.some(([k,v])=>v.netAccum>=CONFIG.businesses[k].opening);
 const training=s.achievements.trained?8:0;
 const businesses=(profitable?5:0)+(profitable&&(second||recovered)?5:0);
 const upgrades=(s.achievements.productive?4:0)+(s.achievements.efficient?4:0);
 const planning=(s.achievements.day15?4:0)+(s.completed&&s.cash>=0?4:0);
 const duties=(s.completed&&!s.pendingDue?3:0)+(s.completed&&!s.failed?3:0);
 const educational=training+businesses+upgrades+planning+duties;
 const total=Math.min(100,financial+educational);
 return {worth,financial,educational,total,details:{training,businesses,upgrades,planning,duties},result:classify(total,s.failed)};
}
export function forfeit(s){ensure(s.pendingDue>0,'Sin deuda vencida');s.failed=true;s.completed=true;return s;}
