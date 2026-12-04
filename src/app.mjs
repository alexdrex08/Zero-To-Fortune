import {quoteCredits,acceptCredit,cancelCredit} from './credit.mjs';
import {CONFIG,newGame,tick,train,openBusiness,upgrade,score,sellBusiness,transferSavings,settlePending,forfeit,businessDetails,contractualDebt,nextTraining,decideMaintenance,savingsProjectedInterest,totalDue} from './engine.mjs';
import {pendingEventDetails,resolveEvent} from './events.mjs';
let game=newGame({eventsEnabled:true}),lastOffers=[],running=false,timerId=null;
const el=id=>document.getElementById(id),fmt=n=>Math.round(n).toLocaleString('es-CO')+'K';
const announce=s=>{el('announce').textContent=s};
function stop(){running=false;if(timerId!==null)clearInterval(timerId);timerId=null;}
function action(fn){try{fn();render()}catch(err){announce(err.message);window.alert(err.message);render()}}
function update(){if(!running)return;if(game.paused||game.pendingDue||game.pendingEvent||game.pendingMaintenance||game.completed){stop();render();return}try{tick(game)}catch(e){stop();announce(e.message)}if(game.pendingEvent||game.pendingDue||game.pendingMaintenance||game.completed)stop();render()}
const addButton=(container,label,fn,disabled=false,variant='')=>{const b=document.createElement('button');b.textContent=label;b.disabled=disabled;if(variant)b.className=variant;b.addEventListener('click',()=>action(fn));container.append(b);return b};
function render(){
 const day=Math.min(30,Math.floor(game.tick/6)+1),grade=score(game),blocked=game.completed||!!game.pendingDue||!!game.pendingEvent||!!game.pendingMaintenance;
 el('cash').textContent=fmt(game.cash);el('savings').textContent=fmt(game.savings);el('day').textContent=`${day} / 30`;el('interval').textContent=`${game.tick} / 180`;el('time-fill').style.width=`${game.tick/180*100}%`;
 el('debt-total').textContent=fmt(contractualDebt(game));el('worth').textContent=fmt(grade.worth);el('points').textContent=grade.total.toFixed(1)+'/100';el('meter-fill').style.width=Math.min(100,Math.max(0,grade.total))+'%';el('score-info').textContent=`Financieros: ${grade.financial.toFixed(1)}/60 · Educativos: ${grade.educational}/40`;
 const target=game.training>=0?CONFIG.career[game.trainingTarget-1]:nextTraining(game);
 el('level').textContent=game.level;el('salary').textContent=fmt(CONFIG.career[game.level-1].salary);
 el('training').textContent=game.training>=0?`Formación hacia nivel ${game.trainingTarget}: ${game.training}/${target.intervals} intervalos.`:target?`Próximo nivel ${target.level}: salario ${fmt(target.salary)}/intervalo, ${target.intervals} intervalos.`:'Máximo nivel profesional alcanzado.';
 el('train').textContent=game.training>=0?'Formación en curso':target?`Estudiar · ${fmt(target.cost)}`:'Nivel profesional máximo';
 el('train').disabled=blocked||!nextTraining(game)||game.training>=0||game.cash<(nextTraining(game)?.cost??0);el('warning').classList.toggle('hidden',!game.pendingDue);el('due').textContent=game.pendingDue?`Obligaciones: ${fmt(game.pendingDue)} · Efectivo: ${fmt(game.cash)}`:'';
 el('resolve').disabled=game.cash<game.pendingDue;el('pause').disabled=blocked;el('step').disabled=blocked;el('pause').textContent=running?'⏸ Pausar':'▶ Iniciar reloj';
 el('save').disabled=blocked;el('withdraw').disabled=game.completed||!!game.pendingEvent||!!game.pendingMaintenance;
 el('result').textContent=game.completed?({'ganaste':'🏆 Ganaste','ganaste_con_dificultades':'✓ Ganaste, pero no de la mejor manera','perdiste':'✕ Perdiste'})[grade.result]:'';
 renderBusinesses(blocked);renderCredits(blocked);renderEvent();
 const recent=game.ledger.slice(-11).reverse();el('ledger').replaceChildren();for(const x of recent){const li=document.createElement('li');li.textContent=`I${x.tick}: ${x.desc} (${x.amount>=0?'+':''}${fmt(x.amount)})`;el('ledger').append(li)}
 if(game.lastLesson){el('lesson').replaceChildren();const h=document.createElement('strong');h.textContent=game.lastLesson.title;const p=document.createElement('p');p.textContent=game.lastLesson.body;el('lesson').append(h,p)}
}
function renderMaintenance(){
 const host=el('maintenance-overlay');const pending=game.pendingMaintenance;
 host.classList.toggle('hidden',!pending);if(!pending)return;
 const key=pending.keys[pending.index];const owned=game.businesses[key];
 const base=({bebidas:[0,50,125,250,400],comidas:[0,100,250,450,750],tienda:[0,200,450,850,1400]})[key][businessDetails(game,key).level-1];
 el('maintenance-title').textContent=`Decisión de mantenimiento · ${CONFIG.businesses[key].name}`;
 el('maintenance-detail').textContent=`Día ${pending.day} · ${pending.index+1}/${pending.keys.length} · Coste preventivo ${fmt(base)}. La elección afecta este cierre de día.`;
 const controls=el('maintenance-options');controls.replaceChildren();
 addButton(controls,`Preventivo · ${fmt(base)}`,()=>decideMaintenance(game,'preventive'));
 addButton(controls,`Económico · ${fmt(Math.floor(base*.5+.5))} + 15% menos ingresos durante 2 intervalos`,()=>decideMaintenance(game,'economic'),false,'secondary');
 addButton(controls,'Aplazar · 40% riesgo de avería (2,5× coste al día siguiente)',()=>decideMaintenance(game,'defer'),false,'outline');
}
function renderBusinesses(blocked){
 const host=el('businesses');host.replaceChildren();
 for(const [key,b] of Object.entries(CONFIG.businesses)){
 const owned=game.businesses[key],wrap=document.createElement('article');wrap.className='business';const h=document.createElement('h4');h.textContent=b.name;wrap.append(h);
 if(!owned){const p=document.createElement('p');p.textContent=`Apertura ${fmt(b.opening)} · Ganancia neta inicial ${fmt(b.gross-b.operating)}/intervalo.`;wrap.append(p);addButton(wrap,`Abrir · ${fmt(b.opening)}`,()=>openBusiness(game,key),blocked||game.cash<b.opening);host.append(wrap);continue;}
 const stats=businessDetails(game,key);const level=document.createElement('span');level.className='business-level';level.textContent=`Nivel ${stats.level} / 5`;wrap.append(level);
 const progress=document.createElement('div');progress.className='meter';const fill=document.createElement('div');fill.style.width=`${stats.level/5*100}%`;progress.append(fill);wrap.append(progress);
 const p=document.createElement('p');p.textContent=`Ingreso bruto ${fmt(stats.gross)} = base ${fmt(stats.grossBase)} + mejoras ${fmt(stats.productivityBonus)} · Coste ${fmt(stats.operating)} · Neto ${fmt(stats.net)}/intervalo.`;wrap.append(p);
 const maintenance=document.createElement('p');maintenance.className='hint';maintenance.textContent=`Mantenimiento diario nivel ${stats.level}: ${fmt(({bebidas:[0,50,125,250,400],comidas:[0,100,250,450,750],tienda:[0,200,450,850,1400]})[key][stats.level-1])}`;wrap.append(maintenance);
 const desc=document.createElement('p');desc.textContent=`Productividad ${stats.productivitySteps}/4 · Eficiencia ${stats.efficiencySteps}/4. Completa un par para subir de nivel.`;wrap.append(desc);
 const ctr=document.createElement('div');ctr.className='controls';
 addButton(ctr,stats.nextProductivity===null?'Productividad al máximo':`+ Productividad ${fmt(stats.nextProductivity)}`,()=>upgrade(game,key,'productivity'),blocked||stats.nextProductivity===null||game.cash<stats.nextProductivity);
 addButton(ctr,stats.nextEfficiency===null?'Eficiencia al máximo':`+ Eficiencia ${fmt(stats.nextEfficiency)}`,()=>upgrade(game,key,'efficiency'),blocked||stats.nextEfficiency===null||game.cash<stats.nextEfficiency,'secondary');
 addButton(ctr,`Vender 60% · ${fmt(Math.floor((owned.invested??b.opening)*.6+.5))}`,()=>sellBusiness(game,key),game.completed||!!game.pendingEvent,'outline');wrap.append(ctr);host.append(wrap);
 }
}
function renderEvent(){const ev=pendingEventDetails(game),overlay=el('event-overlay');overlay.classList.toggle('hidden',!ev);if(!ev)return;
 el('event-title').textContent=ev.title;el('event-description').textContent=ev.description;el('event-teaching').textContent=`💡 ${ev.lesson}`;
 const opts=el('event-options');opts.replaceChildren();for(let i=0;i<ev.options.length;i++){const o=ev.options[i],cost=-(o.cash||0)+(o.save||0);
 const details=`${o.label}${o.bonus?` · ${o.bonus>0?'+':''}${o.bonus}K/intervalo durante ${o.duration} intervalos`:''}`;
 addButton(opts,details,()=>{resolveEvent(game,i);announce(o.why);},game.cash<cost,i===0?'':'secondary');}
}
function renderCredits(blocked){
 const emergency=game.pendingDue>0;
 el('loan-amount').disabled=emergency;el('loan-quote').disabled=game.completed||!!game.pendingEvent||!!game.pendingMaintenance;
 el('loan-context').textContent=emergency?`Emergencia: faltan ${fmt(Math.max(0,game.pendingDue-game.cash))}. Montos fijos; el reloj está detenido.`:'Voluntario: elige capital y destino. Cambiar el monto no vuelve a sortear las tasas del día.';
 const offers=el('loan-offers');offers.replaceChildren();for(const o of lastOffers.filter(x=>x.context===(emergency?'emergency':'voluntary'))){
 const card=document.createElement('article');card.className='offer'+(o.eligible?'':' rejected');const h=document.createElement('h4');h.textContent=`${o.lender} · oferta ${o.id}`;card.append(h);
 for(const line of [`${fmt(o.principal)} · ${(o.rate/100).toLocaleString('es-CO')}% diario · ${o.term} días · ${o.prepay?'Con prepago':'Sin prepago'}`,`Intereses ${fmt(o.interest)} · Total ${fmt(o.total)} · Cuota 1 ${fmt(o.installments[0]?.amount||0)}`,o.eligible?'Elegible según la evaluación actual':`No elegible: ${o.reason}`]){const p=document.createElement('p');p.textContent=line;card.append(p)}
 if(o.eligible)addButton(card,'Revisar y contratar',()=>{const lines=o.installments.map((p,i)=>`Día ${Math.max(1,Math.ceil(game.tick/6))+i+1}: ${fmt(p.amount)}`).join('\n');const warning=game.debts.length===0?'Evalúa si necesitas crédito.':game.debts.length===1?'ATENCIÓN: segundo crédito; acumulas obligaciones.':'ATENCIÓN: tercer crédito; alcanzas tu límite.';
 if(window.confirm(`¿Contratar préstamo de ${o.lender}?\n${warning}\nCapital: ${fmt(o.principal)}\nIntereses: ${fmt(o.interest)}\nTotal: ${fmt(o.total)}\n${o.prepay?'Permite':'No permite'} prepago\n${lines}\n¿Confirmas?`)){acceptCredit(game,o);lastOffers=[];announce('Crédito contratado. Revisa las cuotas.')}});offers.append(card);}
 const active=el('active-debts');active.replaceChildren();if(!game.debts.length){const p=document.createElement('p');p.className='hint';p.textContent='No tienes créditos activos.';active.append(p)}
 for(const d of game.debts){const card=document.createElement('article');card.className='offer';const h=document.createElement('h4');h.textContent=`${d.lender} · ${d.id}`;const p=document.createElement('p');p.textContent=`Capital pendiente ${fmt(d.remainingCapital)} · Deuda contractual ${fmt(d.remainingContractual)} · ${d.prepay?'Prepago permitido':'Sin prepago'}`;card.append(h,p);
 if(d.prepay&&!game.pendingDue&&!game.completed&&!game.pendingEvent&&!game.pendingMaintenance)addButton(card,'Cancelar anticipadamente',()=>{if(window.confirm('¿Pagar capital pendiente e intereses devengados?')){cancelCredit(game,d.id);lastOffers=[]}},false,'secondary');active.append(card);}
}
el('pause').onclick=()=>{if(game.completed||game.pendingDue||game.pendingEvent||game.pendingMaintenance)return;if(running){stop();game.paused=true}else{game.paused=false;running=true;timerId=setInterval(update,10000)}render()};
el('step').onclick=()=>action(()=>{stop();game.paused=false;tick(game);game.paused=true});el('reset').onclick=()=>{stop();game=newGame({eventsEnabled:true});lastOffers=[];render()};
el('train').onclick=()=>action(()=>train(game));el('save').onclick=()=>action(()=>transferSavings(game,Number(el('amount').value),true));el('withdraw').onclick=()=>action(()=>transferSavings(game,Number(el('amount').value),false));el('resolve').onclick=()=>action(()=>settlePending(game));el('forfeit').onclick=()=>action(()=>forfeit(game));
el('loan-quote').onclick=()=>action(()=>{const emergency=game.pendingDue>0;if(!emergency){const amount=Number(el('loan-amount').value);if(!Number.isSafeInteger(amount)||amount<=0)throw Error('Capital entero inválido')}
 lastOffers=quoteCredits(game,{context:emergency?'emergency':'voluntary',amount:Number(el('loan-amount').value),term:Number(el('loan-term').value),purpose:el('loan-purpose').value});announce('Ofertas calculadas. Compara sus condiciones.');});
render();
