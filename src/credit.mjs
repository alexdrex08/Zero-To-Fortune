/** Motor de ofertas y amortización de Zero to Fortune (sin datos personales). */
export const LENDERS = Object.freeze({
  Horizonte: { min: 500, max: 5000, coverage: 1.25, rates: [100, 125, 150], projection: false },
  Impulso: { min: 500, max: 6000, coverage: 1.10, rates: [125, 175, 225], projection: true },
  Respaldo: { min: 500, max: 7000, coverage: 1.00, rates: [150, 225, 300], projection: true }
});
const halfUp = (n, d = 1) => Math.floor(n / d + 0.5);
const check = (valid, message) => { if (!valid) throw Error(message); };
const mix = (rng, array) => array[Math.floor(rng() * array.length)];
const roundMoney = n => halfUp(n);
export function installmentPlan(principal, rateBasisPoints, days) {
  check(Number.isSafeInteger(principal) && principal > 0, 'Capital inválido');
  check([5, 10].includes(days), 'Plazo inválido');
  // basis points de interés diario: 100 -> 1.00 %.
  const interest = roundMoney(principal * rateBasisPoints * days / 10000);
  const capitalPayments = Array(days).fill(Math.floor(principal / days));
  capitalPayments[days - 1] += principal - capitalPayments.reduce((a, b) => a + b, 0);
  const interestPayments = Array(days).fill(Math.floor(interest / days));
  interestPayments[days - 1] += interest - interestPayments.reduce((a, b) => a + b, 0);
  const payments = capitalPayments.map((capital, i) => ({ capital, interest: interestPayments[i], amount: capital + interestPayments[i] }));
  return { interest, total: principal + interest, payments };
}
function randRate(lender, rng) { const tier = rng() < .25 ? 0 : rng() < 2 / 3 ? 1 : 2; return LENDERS[lender].rates[tier]; }
// En una ronda: 50 % 1+1+1, 50 % 2+1; las posiciones son aleatorias.
export function lenderSlots(rng = Math.random) {
  const names = Object.keys(LENDERS);
  if (rng() < .5) return names;
  const repeated = mix(rng, names), other = mix(rng, names.filter(n => n !== repeated));
  const slots = [repeated, repeated, other];
  for (let i = 2; i > 0; i--) { const j = Math.floor(rng() * (i + 1));[slots[i], slots[j]] = [slots[j], slots[i]]; }
  return slots;
}
const dayOf = s => Math.min(30, Math.max(1, Math.ceil(s.tick / 6)));
const dailyIncome = s => ((s.level === 2 ? 260 : 200) + Object.entries(s.businesses).reduce((x, [key, v]) => {
  const b = s.config.businesses[key]; return x + b.gross + (v.productivity ? b.productivityAdd : 0) - b.operating + (v.efficiency ? b.efficiencySave : 0);
}, 0)) * 6;
function dailyExistingPayments(s, day) { return s.debts.reduce((a, d) => a + (d.schedule.find(p => !p.paid && p.day === day)?.amount || 0), 0); }
function availableExcess(s, includeInvestment, principal, day) {
  let gain = 0;
  if (includeInvestment && includeInvestment !== 'none' && !s.businesses[includeInvestment]) {
    const b = s.config.businesses[includeInvestment];
    if (b && s.cash + principal - (s.pendingDue || 0) >= b.opening) gain = 6 * (b.gross - b.operating);
  }
  return dailyIncome(s) + gain - Object.values(s.config.dailyExpenses).reduce((a, b) => a + b, 0) - dailyExistingPayments(s, day);
}
function reason(s, slot, principal, term, purpose) {
  const policy = LENDERS[slot.lender];
  if (s.debts.length >= 3) return 'Máximo de tres créditos activos';
  if (!Number.isSafeInteger(principal) || principal < policy.min || principal > policy.max) return `Monto fuera de ${policy.min}K–${policy.max}K`;
  const schedule = installmentPlan(principal, slot.rate, term);
  for (let i = 0; i < term; i++) {
    const day = dayOf(s) + 1 + i;
    const headroom = availableExcess(s, policy.projection ? purpose : 'none', principal, day);
    const required = schedule.payments[i].amount * policy.coverage;
    if (headroom + 1e-9 < required) return `Cobertura insuficiente el día ${day}: ${Math.floor(headroom)}K frente a ${Math.ceil(required)}K requeridos`;
  }
  return null;
}
function generateSlots(rng) { return lenderSlots(rng).map((lender, i) => ({ id: `o${i + 1}`, lender, rate: randRate(lender, rng), prepay: rng() < .5 })); }
/** La misma ronda se conserva por contexto y día: ni cambiar el monto ni reabrir la pantalla relanza tasas. */
export function quoteCredits(s, { context = 'voluntary', amount = 500, term = 5, purpose = 'none', rng = Math.random } = {}) {
  check(['voluntary', 'emergency'].includes(context), 'Contexto inválido');
  check([5, 10].includes(term), 'Plazo inválido');
  if (context === 'emergency') check(s.pendingDue > 0, 'No hay impago');
  if (context === 'voluntary') check(!s.pendingDue, 'Resuelve el impago antes de cotizar voluntariamente');
  check(!s.completed && !s.failed, 'Partida terminada');
  s.quoteRounds ??= {};
  const day = dayOf(s), key = context === 'emergency' ? `emergency:${day}:${s.pendingId || s.tick}` : `voluntary:${day}`;
  if (!s.quoteRounds[key]) {
    const slots = generateSlots(rng);
    const deficit = Math.max(0, s.pendingDue - s.cash);
    // R19-J aprueba proporciones, pero NO redondeo a centena: entero más próximo como convención técnica provisional.
    const margins = [0, .25, .50];
    s.quoteRounds[key] = { day, context, slots, deficit, amounts: margins.map(p => roundMoney(deficit * (1 + p))) };
  }
  const round = s.quoteRounds[key];
  return round.slots.map((slot, index) => {
    const principal = context === 'emergency' ? round.amounts[index] : amount;
    const rejection = round.consumed?.includes(slot.id) ? 'Oferta ya contratada' : reason(s, slot, principal, term, purpose);
    const plan = Number.isSafeInteger(principal) && principal > 0 ? installmentPlan(principal, slot.rate, term) : null;
    return { ...slot, principal, term, purpose, context, roundKey: key, eligible: !rejection, reason: rejection, interest: plan?.interest ?? 0, total: plan?.total ?? 0, installments: plan?.payments ?? [] };
  });
}
export function acceptCredit(s, offer) {
  check(!s.completed && !s.failed, 'Partida terminada');
  check(s.debts.length < 3, 'Máximo de préstamos activos');
  const round = s.quoteRounds?.[offer.roundKey];
  check(round, 'Oferta inexistente o vencida');
  if (round.context === 'voluntary') check(round.day === dayOf(s) && !s.pendingDue, 'La oferta venció');
  else check(s.pendingDue > 0, 'El impago fue resuelto');
  const slot = round.slots.find(x => x.id === offer.id);
  check(slot && slot.lender === offer.lender && slot.rate === offer.rate && slot.prepay === offer.prepay, 'Oferta alterada');
  const principal = round.context === 'emergency' ? round.amounts[Number(slot.id.slice(1)) - 1] : offer.principal;
  check(!round.consumed?.includes(slot.id), 'Oferta ya contratada');
  const why = reason(s, slot, principal, offer.term, offer.purpose);
  check(!why, why || 'Oferta no elegible');
  const plan = installmentPlan(principal, slot.rate, offer.term);
  const id = `credit-${s.nextCreditId ?? 1}`; s.nextCreditId = (s.nextCreditId ?? 1) + 1;
  const firstDay = dayOf(s) + 1;
  const debt = {
    id, lender: slot.lender, principal, rate: slot.rate, prepay: slot.prepay, term: offer.term,
    interest: plan.interest, remainingContractual: plan.total, remainingCapital: principal,
    schedule: plan.payments.map((p, i) => ({ ...p, day: firstDay + i, paid: false }))
  };
  s.debts.push(debt);
  s.cash += principal; s.ledger.push({ tick: s.tick, type: 'desembolso', amount: principal, desc: `Crédito ${id} · ${slot.lender}` });
  // Se conserva el sorteo para todas las posiciones y se marca el contrato usado.
  round.consumed ??= []; round.consumed.push(slot.id);
  return debt;
}
export function cancelCredit(s, id) {
  check(!s.pendingDue && !s.completed && !s.failed, 'Cancelación no disponible');
  const d = s.debts.find(x => x.id === id); check(d, 'Crédito no encontrado'); check(d.prepay, 'El contrato no permite pago anticipado');
  const accrued = d.schedule.filter(p => !p.paid && p.day <= dayOf(s)).reduce((a, p) => a + p.interest, 0);
  const payment = d.remainingCapital + accrued;
  check(s.cash >= payment, 'Saldo insuficiente para cancelar el crédito');
  s.cash -= payment; s.ledger.push({ tick: s.tick, type: 'prepago', amount: -payment, desc: `Cancelación anticipada ${id}` });
  s.debts = s.debts.filter(x => x.id !== id); return payment;
}
export function creditDue(s, day) { return s.debts.flatMap(d => (d.schedule || []).filter(p => !p.paid && p.day === day).map(p => ({ ...p, debtId: d.id }))); }
export function payScheduled(s, day) {
  const installments = creditDue(s, day);
  for (const p of installments) {
    const debt = s.debts.find(d => d.id === p.debtId), item = debt.schedule.find(x => x.day === p.day);
    item.paid = true; debt.remainingCapital -= item.capital; debt.remainingContractual -= item.amount;
  }
  s.debts = s.debts.filter(d => d.remainingContractual > 0);
  return installments;
}
