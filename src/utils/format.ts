/**
 * 数字格式化工具 — 控制价格和数量的显示精度
 *
 * 订单薄中的数字需要根据大小自动调整小数位数：
 *   - BTC 价格 ~100,000 → 显示 2 位小数（100000.12）
 *   - 山寨币价格 ~0.005 → 显示 6 位小数（0.005432）
 *   - 大额数量 1500 BTC → 3 位小数（1500.000）
 *   - 小额数量 0.05 BTC → 6 位小数（0.050000）
 *
 * 为什么不用固定小数位？
 *   不同价位的币种精度差异巨大。BTC 显示 6 位小数毫无意义（都是 0），
 *   而小币种只显示 2 位会丢失关键信息。自适应精度提供最佳可读性。
 */

/**
 * 格式化价格
 *
 * 规则：
 *   >= 100   → 2 位小数（如 100000.12，适合 BTC/ETH 等高价币）
 *   >= 1     → 4 位小数（如 1.2345，适合中等价位币种）
 *   < 1      → 6 位小数（如 0.005432，适合低价币种/meme 币）
 */
export function formatPrice(price: number): string {
  if (price >= 10000) return price.toFixed(2)
  if (price >= 100) return price.toFixed(2)
  if (price >= 1) return price.toFixed(4)
  return price.toFixed(6)
}

/**
 * 格式化数量
 *
 * 规则：
 *   >= 1000  → 3 位小数（如 1500.000，大额订单）
 *   >= 1     → 5 位小数（如 1.23456，常规订单）
 *   < 1      → 6 位小数（如 0.050000，小额订单）
 */
export function formatQuantity(qty: number): string {
  if (qty >= 1000) return qty.toFixed(3)
  if (qty >= 1) return qty.toFixed(5)
  return qty.toFixed(6)
}

/**
 * 格式化成交额（USDT 金额）
 *
 * 规则：
 *   >= 1M  → 缩写为 "1.23M"
 *   >= 1K  → 缩写为 "1.23K"
 *   其他   → 2 位小数（如 131.05）
 */
export function formatVolume(vol: number): string {
  if (vol >= 1_000_000) return (vol / 1_000_000).toFixed(2) + 'M'
  if (vol >= 1_000) return (vol / 1_000).toFixed(2) + 'K'
  return vol.toFixed(2)
}
