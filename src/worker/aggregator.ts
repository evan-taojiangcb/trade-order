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
  // 第 1 步：计算缩放因子（tick=0.1 → scale=10, tick=0.01 → scale=100）
  const scale = Math.round(1 / tick)

  // 第 2 步：遍历所有原始价格，分配到整数桶中
  const buckets = new Map<number, number>() // 整数桶号 → 合并后的数量
  for (const [priceStr, qty] of rawMap) {
    const price = parseFloat(priceStr)
    // 卖盘向上取整：98200.01 * 10 = 982000.1 → ceil = 982001
    const bucketKey = Math.ceil(price * scale)
    // 同桶的数量累加
    buckets.set(bucketKey, (buckets.get(bucketKey) ?? 0) + qty)
  }

  // 第 3 步：排序（卖盘升序 = 最佳卖价在前）→ 只取前 maxLevels 个
  const sorted = Array.from(buckets.entries())
    .sort((a, b) => a[0] - b[0]) // 升序
    .slice(0, maxLevels)

  // 第 4 步：计算累计量（从最佳价格往外累加）+ 还原真实价格
  let cumulative = 0
  let cumulativeVolume = 0
  return sorted.map(([bucketKey, quantity]) => {
    const price = bucketKey / scale // 整数桶号还原为浮点价格：982001 / 10 = 98200.1
    const volume = price * quantity
    cumulative += quantity
    cumulativeVolume += volume
    return {
      price,
      quantity,
      total: cumulative,        // 累计量，用于深度条计算
      volume,                   // 该档位的 USDT 成交额
      totalVolume: cumulativeVolume, // 累计 USDT 成交额，用于 tooltip
    }
  })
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
  const scale = Math.round(1 / tick)
  const buckets = new Map<number, number>()

  for (const [priceStr, qty] of rawMap) {
    const price = parseFloat(priceStr)
    // 买盘向下取整：98100.99 * 10 = 981009.9 → floor = 981009
    const bucketKey = Math.floor(price * scale)
    buckets.set(bucketKey, (buckets.get(bucketKey) ?? 0) + qty)
  }

  // 买盘降序排列（最高买价在前 = 最佳买价）
  const sorted = Array.from(buckets.entries())
    .sort((a, b) => b[0] - a[0]) // 降序
    .slice(0, maxLevels)

  let cumulative = 0
  let cumulativeVolume = 0
  return sorted.map(([bucketKey, quantity]) => {
    const price = bucketKey / scale
    const volume = price * quantity
    cumulative += quantity
    cumulativeVolume += volume
    return {
      price,
      quantity,
      total: cumulative,
      volume,
      totalVolume: cumulativeVolume,
    }
  })
}
