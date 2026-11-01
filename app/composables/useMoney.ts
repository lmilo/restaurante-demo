/**
 * Dinero COP en enteros → texto de BRAND.md. En plantillas prefiere <UiMoney :value>,
 * que además pone cifras tabulares (data-money) para que no "bailen" al cambiar.
 *
 *   const { money, compact } = useMoney()
 *   money(18000)     // "$ 18.000"
 *   compact(2400000) // "$ 2,4 M"
 */
export function useMoney() {
  return { money: formatMoney, compact: formatMoneyCompact, number: formatNumber }
}
