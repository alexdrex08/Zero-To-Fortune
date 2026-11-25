import { quoteCredits, acceptCredit, cancelCredit } from './credit.mjs';
import { CONFIG, newGame, tick, train, openBusiness, upgrade, score, sellBusiness, transferSavings, settlePending, forfeit, businessNet } from './engine.mjs';
let game = newGame(); let lastOffers = []; let running = false; let last = performance.now(); let timerId = null;
const el = id => document.getElementById(id), fmt = n => Math.round(n).toLocaleString('es-CO') + 'K';
const msg = s => { el('announce').textContent = s };
function stop() { running = false; if (timerId !== null) clearInterval(timerId); timerId = null; }
function action(fn) { try { fn(); render() } catch (err) { msg(err.message); window.alert(err.message) } }
function update() { if (!running) return; if (game.paused || game.pendingDue || game.completed) { stop(); render(); return } try { tick(game) } catch (e) { stop(); msg(e.message) } render() }
function render() {
    const day = Math.min(30, Math.floor(game.tick / 6) + 1); el('cash').textContent = fmt(game.cash); el('savings').textContent = fmt(game.savings); el('day').textContent = `${day} / 30`; el('interval').textContent = `${game.tick} / 180`; const grade = score(game); el('worth').textContent = fmt(grade.worth); el('points').textContent = grade.total.toFixed(1) + '/100'; el('meter-fill').style.width = Math.max(0, Math.min(100, grade.total)) + '%'; el('score-info').textContent = `Financieros: ${grade.financial.toFixed(1)}/60 · Educativos: ${grade.educational}/40`; el('level').textContent = game.level; el('salary').textContent = fmt(game.level === 1 ? 200 : 260); el('training').textContent = game.training >= 0 ? `Capacitación en curso: ${game.training}/10 intervalos.` : game.level === 2 ? 'Ascenso completado.' : 'Sin capacitación activa.'; el('train').disabled = game.level === 2 || game.training >= 0 || game.completed || game.pendingDue > 0; el('warning').classList.toggle('hidden', !game.pendingDue); el('due').textContent = game.pendingDue ? `Obligación pendiente: ${fmt(game.pendingDue)} · Efectivo: ${fmt(game.cash)}` : ''; el('resolve').disabled = game.cash < game.pendingDue; el('pause').textContent = running ? '⏸ Pausar' : '▶ Iniciar reloj'; el('result').textContent = game.completed ? ({ 'ganaste': '🏆 Ganaste', 'ganaste_con_dificultades': '✓ Ganaste, pero no de la mejor manera', 'perdiste': '✕ Perdiste' })[grade.result] : '';
    el('businesses').replaceChildren(); for (const [key, b] of Object.entries(CONFIG.businesses)) { const owned = game.businesses[key]; const wrap = document.createElement('article'); wrap.className = 'business'; const h = document.createElement('h3'); h.textContent = b.name; const p = document.createElement('p'); p.textContent = owned ? `Ganancia neta por intervalo: ${fmt(businessNet(game, key))}. Productividad: ${owned.productivity ? 'sí' : 'no'}; eficiencia: ${owned.efficiency ? 'sí' : 'no'}.` : `Apertura: ${fmt(b.opening)} · Ganancia inicial: ${fmt(b.gross - b.operating)} / intervalo.`; wrap.append(h, p); const controls = document.createElement('div'); controls.className = 'controls'; const btn = (label, callback, disabled) => { let x = document.createElement('button'); x.textContent = label; x.disabled = disabled; x.addEventListener('click', () => action(callback)); controls.append(x) }; const blocked = game.completed || !!game.pendingDue; if (!owned) btn(`Abrir por ${fmt(b.opening)}`, () => openBusiness(game, key), blocked || game.cash < b.opening); else { btn(`Productividad ${fmt(b.productivityCost)}`, () => upgrade(game, key, 'productivity'), blocked || owned.productivity || game.cash < b.productivityCost); btn(`Eficiencia ${fmt(b.efficiencyCost)}`, () => upgrade(game, key, 'efficiency'), blocked || owned.efficiency || game.cash < b.efficiencyCost); btn('Vender (60 %)', () => sellBusiness(game, key), game.completed) } wrap.append(controls); el('businesses').append(wrap) }
    renderCredits(); const recent = game.ledger.slice(-8).reverse(); el('ledger').replaceChildren(); for (const event of recent) { const li = document.createElement('li'); li.textContent = `I${event.tick}: ${event.desc} (${event.amount >= 0 ? '+' : ''}${fmt(event.amount)})`; el('ledger').append(li) }
}
el('pause').onclick = () => { if (game.completed || game.pendingDue) return; if (running) { stop(); game.paused = true } else { game.paused = false; running = true; timerId = setInterval(update, 10000) } render() }; el('step').onclick = () => action(() => { if (running) stop(); game.paused = false; tick(game); game.paused = true }); el('reset').onclick = () => { stop(); game = newGame(); lastOffers = []; render() }; el('train').onclick = () => action(() => train(game)); el('save').onclick = () => action(() => transferSavings(game, Number(el('amount').value), true)); el('withdraw').onclick = () => action(() => transferSavings(game, Number(el('amount').value), false)); el('resolve').onclick = () => action(() => settlePending(game)); el('forfeit').onclick = () => action(() => forfeit(game)); render();

function renderCredits() {
    const emergency = game.pendingDue > 0;
    el('loan-amount').disabled = emergency;
    el('loan-quote').disabled = game.completed;
    el('loan-context').textContent = emergency
        ? `Emergencia: faltan ${fmt(Math.max(0, game.pendingDue - game.cash))}. Montos fijos y reloj detenido.`
        : 'Voluntario: puedes elegir capital y destino. Cambiarlos no vuelve a sortear tasas.';
    const offers = el('loan-offers'); offers.replaceChildren();
    for (const o of lastOffers.filter(x => x.context === (emergency ? 'emergency' : 'voluntary'))) {
        const card = document.createElement('article'); card.className = 'offer' + (o.eligible ? '' : ' rejected');
        const heading = document.createElement('h4'); heading.textContent = `${o.lender} · oferta ${o.id}`; card.append(heading);
        const detail = document.createElement('p'); detail.textContent = `${fmt(o.principal)} · ${(o.rate / 100).toLocaleString('es-CO')} % diario · ${o.term} días · ${o.prepay ? 'Permite prepago' : 'No permite prepago'}`; card.append(detail);
        const amounts = document.createElement('p'); amounts.textContent = `Intereses ${fmt(o.interest)} · Total ${fmt(o.total)} · Primera cuota ${fmt(o.installments[0]?.amount || 0)}`; card.append(amounts);
        const status = document.createElement('p'); status.className = o.eligible ? 'status-ok' : 'status-no'; status.textContent = o.eligible ? 'Elegible según el modelo actual' : `Rechazada: ${o.reason}`; card.append(status);
        if (o.eligible) {
            const button = document.createElement('button'); button.textContent = 'Revisar y contratar'; button.onclick = () => action(() => {
                const schedule = o.installments.map((p, i) => `Día ${Math.max(1, Math.ceil(game.tick / 6)) + i + 1}: ${fmt(p.amount)}`).join('\n');
                const count = game.debts.length;
                const warning = count === 0 ? 'Evalúa si necesitas realmente este primer crédito.' : count === 1 ? 'ATENCIÓN: segundo crédito. El endeudamiento adicional puede comprometer tus obligaciones.' : 'ATENCIÓN: tercer crédito. Estás alcanzando el límite de deuda activa y aumenta el riesgo de perder la partida.';
                const confirmed = window.confirm(`¿Contratar crédito de ${o.lender}?\n${warning}\nCapital ${fmt(o.principal)}\nIntereses ${fmt(o.interest)}\nTotal a devolver ${fmt(o.total)}\n${o.prepay ? 'Permite' : 'No permite'} pago anticipado\n${schedule}\n\nUn crédito adicional puede comprometer tu presupuesto. ¿Confirmas?`);
                if (confirmed) { acceptCredit(game, o); lastOffers = []; msg('Crédito contratado. Revisa tus préstamos activos.'); }
            }); card.append(button)
        } offers.append(card);
    }
    const active = el('active-debts'); active.replaceChildren();
    if (!game.debts.length) { const p = document.createElement('p'); p.className = 'hint'; p.textContent = 'No tienes créditos activos.'; active.append(p) }
    for (const d of game.debts) {
        const card = document.createElement('article'); card.className = 'offer'; const title = document.createElement('h4'); title.textContent = `${d.lender} · ${d.id}`; card.append(title);
        const desc = document.createElement('p'); desc.textContent = `Capital pendiente ${fmt(d.remainingCapital)} · Cuotas pendientes ${fmt(d.remainingContractual)} · ${d.prepay ? 'Prepago permitido' : 'Sin prepago'}`; card.append(desc);
        if (d.prepay && !game.pendingDue && !game.completed) { const btn = document.createElement('button'); btn.className = 'secondary'; btn.textContent = 'Cancelar anticipadamente'; btn.onclick = () => action(() => { if (window.confirm('¿Cancelar y pagar capital pendiente más intereses ya devengados no pagados?')) { cancelCredit(game, d.id); lastOffers = [] } }); card.append(btn) } active.append(card);
    }
}
el('loan-quote').onclick = () => action(() => {
    const emergency = game.pendingDue > 0;
    if (!emergency) { const amount = Number(el('loan-amount').value); if (!Number.isSafeInteger(amount) || amount <= 0) throw Error('Introduce un capital entero válido'); }
    lastOffers = quoteCredits(game, { context: emergency ? 'emergency' : 'voluntary', amount: Number(el('loan-amount').value), term: Number(el('loan-term').value), purpose: el('loan-purpose').value });
    msg('Ofertas calculadas. Revisa costos y rechazos antes de contratar.');
});
