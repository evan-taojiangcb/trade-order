/**
 * 价格聚合器 — 把原始价格按精度分桶合并
 *
 * 举例：tick = 0.1 时
 *   原始: 98200.01(0.5), 98200.05(0.3), 98200.10(1.0)
 *   聚合: 98200.1(0.5+0.3+1.0 = 1.8)
 *
 * 核心技巧：整数缩放避免浮点漂移
 *   scale = Math.round(1 / 0.1) = 10
 *   98200.05 * 10 = 982000.5 → ceil = 982001 → 982001/10 = 98200.1
 *
 * 如果直接用浮点数除法，0.1 + 0.2 = 0.30000000000000004 会导致分桶错误
 */

import type { PriceLevel } from '../types/orderbook'

/**
 * 聚合卖盘价格
 *
 * 卖盘用 Math.ceil（向上取整）：
 *   98200.01 → ceil → 98200.1 档位
 *   这样确保卖价不会被低估
 *
 * @param rawMap   原始价格 Map（key=价格字符串, value=数量）
 * @param tick     聚合精度（如 0.1）
 * @param maxLevels 最大档位数（如 50）
 * @returns 聚合后的价格档位数组，价格升序，包含累计量
 */
export function aggregateAsks(
  rawMap: Map<string, number>,
  tick: number,
  maxLevels: number,
): PriceLevel[] {
  const buckets = new Map<number, number>() // 整数桶号 → 合并后的数量

  if (tick < 1) {
    // tick < 1（如 0.01、0.1）：用整数缩放避免浮点漂移
    // tick=0.1 → scale=10；price=98200.01 * 10=982000.1 → ceil=982001
    const scale = Math.round(1 / tick)
    for (const [priceStr, qty] of rawMap) {
      const price = parseFloat(priceStr)
      const bucketKey = Math.ceil(price * scale)
      buckets.set(bucketKey, (buckets.get(bucketKey) ?? 0) + qty)
    }
    const sorted = Array.from(buckets.entries())
      .sort((a, b) => a[0] - b[0])
      .slice(0, maxLevels)
    let cumulative = 0
    let cumulativeVolume = 0
    return sorted.map(([bucketKey, quantity]) => {
      const price = bucketKey / scale
      const volume = price * quantity
      cumulative += quantity
      cumulativeVolume += volume
      return { price, quantity, total: cumulative, volume, totalVolume: cumulativeVolume }
    })
  } else {
    // tick >= 1（如 1、10、50、100）：直接除以 tick 分桶，还原时乘回来
    // tick=10：price=43215 → ceil(43215/10)=4322 → 4322*10=43220
    for (const [priceStr, qty] of rawMap) {
      const price = parseFloat(priceStr)
      const bucketKey = Math.ceil(price / tick)
      buckets.set(bucketKey, (buckets.get(bucketKey) ?? 0) + qty)
    }
    const sorted = Array.from(buckets.entries())
      .sort((a, b) => a[0] - b[0])
      .slice(0, maxLevels)
    let cumulative = 0
    let cumulativeVolume = 0
    return sorted.map(([bucketKey, quantity]) => {
      const price = bucketKey * tick
      const volume = price * quantity
      cumulative += quantity
      cumulativeVolume += volume
      return { price, quantity, total: cumulative, volume, totalVolume: cumulativeVolume }
    })
  }
}

/**
 * 聚合买盘价格
 *
 * 买盘用 Math.floor（向下取整）：
 *   98100.99 → floor → 98100.9 档位
 *   这样确保买价不会被高估
 *
 * 其他逻辑和卖盘相同，区别只在排序方向（买盘降序）
 */
export function aggregateBids(
  rawMap: Map<string, number>,
  tick: number,
  maxLevels: number,
): PriceLevel[] {
  const buckets = new Map<number, number>()

  if (tick < 1) {
    // tick < 1（如 0.01、0.1）：用整数缩放避免浮点漂移
    // tick=0.1 → scale=10；price=98100.99 * 10=981009.9 → floor=981009
    const scale = Math.round(1 / tick)
    for (const [priceStr, qty] of rawMap) {
      const price = parseFloat(priceStr)
      const bucketKey = Math.floor(price * scale)
      buckets.set(bucketKey, (buckets.get(bucketKey) ?? 0) + qty)
    }
    const sorted = Array.from(buckets.entries())
      .sort((a, b) => b[0] - a[0])
      .slice(0, maxLevels)
    let cumulative = 0
    let cumulativeVolume = 0
    return sorted.map(([bucketKey, quantity]) => {
      const price = bucketKey / scale
      const volume = price * quantity
      cumulative += quantity
      cumulativeVolume += volume
      return { price, quantity, total: cumulative, volume, totalVolume: cumulativeVolume }
    })
  } else {
    // tick >= 1（如 1、10、50、100）：直接除以 tick 分桶，还原时乘回来
    // tick=10：price=43215 → floor(43215/10)=4321 → 4321*10=43210
    for (const [priceStr, qty] of rawMap) {
      const price = parseFloat(priceStr)
      const bucketKey = Math.floor(price / tick)
      buckets.set(bucketKey, (buckets.get(bucketKey) ?? 0) + qty)
    }
    const sorted = Array.from(buckets.entries())
      .sort((a, b) => b[0] - a[0])
      .slice(0, maxLevels)
    let cumulative = 0
    let cumulativeVolume = 0
    return sorted.map(([bucketKey, quantity]) => {
      const price = bucketKey * tick
      const volume = price * quantity
      cumulative += quantity
      cumulativeVolume += volume
      return { price, quantity, total: cumulative, volume, totalVolume: cumulativeVolume }
    })
  }
}
