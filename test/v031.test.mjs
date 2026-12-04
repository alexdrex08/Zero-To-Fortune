import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,newGame,openBusiness,upgrade,businessDetails,assetValue,netWorth,score,tick} from '../src/engine.mjs';
import {stepCost} from '../src/progression.mjs';
import {quoteCredits} from '../src/credit.mjs';

test('balance aprobado: precios x1.80, rendimiento marginal x1.25 y meta 170.000K',()=>{
 assert.equal(CONFIG.targetNetWorth,170000);
 assert.deepEqual([0,1,2,3].map(n=>stepCost(1300,n)),[1300,2340,4212,7582]);
 const s=newGame();s.cash=100000;openBusiness(s,'bebidas');
 for(let i=0;i<2;i++)upgrade(s,'bebidas','productivity');
 assert.equal(businessDetails(s,'bebidas').productivityBonus,101);
});
test('tercer negocio abre por 25.000K con 400K netos y contabilidad separada',()=>{
 const s=newGame();s.cash=25000;openBusiness(s,'tienda');
 assert.equal(s.cash,0);assert.equal(businessDetails(s,'tienda').net,400);
 tick(s);assert.equal(s.cash,600);
 assert.deepEqual(s.ledger.slice(-2).map(e=>e.amount),[550,-150]);
});
test('tienda asciende al nivel 2 con pareja de mejoras y conserva coste operativo positivo',()=>{
 const s=newGame();s.cash=300000;openBusiness(s,'tienda');
 upgrade(s,'tienda','productivity');assert.equal(businessDetails(s,'tienda').level,1);
 upgrade(s,'tienda','efficiency');const b=businessDetails(s,'tienda');
 assert.equal(b.level,2);assert.equal(b.grossBase,830);assert.equal(b.operating,90);assert.equal(b.net,920);
 for(let i=1;i<4;i++){upgrade(s,'tienda','productivity');upgrade(s,'tienda','efficiency')}
 assert.equal(businessDetails(s,'tienda').level,5);
 assert.ok(businessDetails(s,'tienda').operating>=30);
 assert.throws(()=>upgrade(s,'tienda','productivity'));
});
test('valor de reventa y patrimonio incluyen inversión en tienda',()=>{
 const s=newGame();s.cash=30000;openBusiness(s,'tienda');
 assert.equal(assetValue(s),15000);assert.equal(netWorth(s),20000);
 s.completed=true;s.cash=CONFIG.targetNetWorth-assetValue(s);
 assert.equal(score(s).financial,60);
});
test('ningún préstamo individual cubre por sí solo la apertura de la tienda',()=>{
 const s=newGame();const offers=quoteCredits(s,{amount:25000,term:10,rng:()=>0.1,purpose:'tienda'});
 assert.ok(offers.every(x=>!x.eligible));
});
