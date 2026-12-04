/** Finanzas diarias: costes de mantenimiento y depósito remunerado. */
import {businessLevel} from './progression.mjs';
export const MAINTENANCE=Object.freeze({
 bebidas:[0,50,125,250,400],comidas:[0,100,250,450,750],tienda:[0,200,450,850,1400]
});
const halfUp=n=>Math.floor(n+0.5);
export function maintenanceBase(key,owned){if(!owned)return 0;return (MAINTENANCE[key]||[])[businessLevel(owned)-1]??0;}
export function maintenanceChoices(s,day){return Object.keys(s.businesses).filter(key=>maintenanceBase(key,s.businesses[key])>0);}
export function chooseMaintenance(s,key,day,option,rng=Math.random){
 if(!['preventive','economic','defer'].includes(option))throw Error('Alternativa de mantenimiento inválida');
 if(!s.businesses[key])throw Error('Negocio inexistente');
 const value=maintenanceBase(key,s.businesses[key]);
 if(!value)throw Error('No hay mantenimiento para este nivel');
 s.maintenanceDecisions[key]={day,option};
 if(option==='economic')s.maintenancePenalty[key]={remaining:2,rate:.15};
 if(option==='defer'){
  const roll=rng();if(!Number.isFinite(roll)||roll<0||roll>=1)throw Error('Aleatoriedad inválida');
  const breakdown=roll<.4;
  if(breakdown)s.deferredRepairs.push({key,day:day+1,amount:halfUp(value*2.5)});
  s.ledger.push({tick:s.tick,type:'riesgo_mantenimiento',amount:0,desc:`${key}: aplazamiento ${breakdown?'con avería programada':'sin avería'}`});
 }
 return s;
}
export function maintenanceDue(s,day){
 let due=0;
 for(const [key,owned] of Object.entries(s.businesses)){
  const base=maintenanceBase(key,owned),decision=s.maintenanceDecisions?.[key];
  const kind=decision?.day===day?decision.option:'preventive';
  due+=kind==='economic'?halfUp(base*.5):kind==='defer'?0:base;
 }
 due+=(s.deferredRepairs||[]).filter(r=>r.day===day).reduce((a,r)=>a+r.amount,0);
 return due;
}
/** Ahorro compuesto sobre saldo al inicio del día: evita arbitraje por depósitos de último segundo. */
export function recordSavingsOpening(s){s.savingsOpening=s.savings;}
export function savingsProjectedInterest(s){return halfUp(Math.max(0,s.savingsOpening??0)*s.config.savingsDailyRate);}
export function accrueSavings(s){
 const interest=savingsProjectedInterest(s);
 if(interest){s.savings+=interest;s.savingsInterestEarned=(s.savingsInterestEarned||0)+interest;
  s.ledger.push({tick:s.tick,type:'rendimiento_ahorro',amount:interest,desc:'Interés del ahorro (abono en reserva)'});}
 const day=s.tick/6;
 s.deferredRepairs=(s.deferredRepairs||[]).filter(r=>r.day>day);
 s.maintenanceDecisions={};
 return interest;
}
