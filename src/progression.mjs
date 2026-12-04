/** Progresión de balance v0.3.1: cinco niveles totales (1..5), cuatro parejas de mejoras. */
export const MAX_BUSINESS_LEVEL = 5;
const money = n => Math.floor(n + 0.5);
export function stepCost(base, count) { return money(base * 1.8 ** count); }
export function businessLevel(owned) { return 1 + Math.min(MAX_BUSINESS_LEVEL - 1, Math.min(Number(owned.productivity) || 0, Number(owned.efficiency) || 0)); }
export function businessStats(config, owned) {
  const level = businessLevel(owned), p = Number(owned.productivity) || 0, e = Number(owned.efficiency) || 0;
  // Primer ascenso explícito: bebidas 110 -> 250, comidas 280 -> 420.
  // A partir del nivel 3, la renta estructural aumenta 15% por nivel.
  const grossBase = level === 1 ? config.gross : money((config.level2Gross ?? money(config.gross * 1.5)) * 1.15 ** (level - 2));
  let productivityBonus = 0;
  for (let i = 0; i < p; i++) productivityBonus += money(config.productivityAdd * 1.25 ** i);
  // El ahorro de costes crece 20% por mejora, con un suelo del 20% del coste original.
  const efficiencySaving = e ? Math.min(money(config.operating * .8), money(config.efficiencySave * 1.2 ** (e - 1))) : 0;
  const operating = Math.max(config.operating - money(config.operating * .8), config.operating - efficiencySaving);
  return {
    level, grossBase, productivityBonus, gross: grossBase + productivityBonus, operating, efficiencySaving, net: grossBase + productivityBonus - operating,
    nextProductivity: p < MAX_BUSINESS_LEVEL - 1 ? stepCost(config.productivityCost, p) : null,
    nextEfficiency: e < MAX_BUSINESS_LEVEL - 1 ? stepCost(config.efficiencyCost, e) : null,
    productivitySteps: p, efficiencySteps: e
  };
}
