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
 * @param rawMap    原始价格 Map（key=价格字符串, value=数量）
 * @param tick      聚合精度（如 0.1）
 * @param maxLevels 最大档位数（如 50）
 * @returns 聚合后的价格档位数组，价格升序，包含累计量
 */
export function aggregateAsks(
  rawMap: Map<string, number>,
  tick: number,
  maxLevels: number,
): PriceLevel[] {
  // ── 第 1 步：分桶 ────────────────────────────────────────────────────────
  // buckets：整数桶号 → 该桶内所有原始档位的数量之和
  // 用整数做 key 是为了让 Map 能精确匹配桶号，避免浮点数当 key 时的匹配失败
  const buckets = new Map<number, number>()

  if (tick < 1) {
    // ── tick < 1 路径（0.01 / 0.1）──────────────────────────────────────
    // 问题：不能直接用 price / tick 做桶号，因为浮点除法会产生精度误差
    //   例：98200.01 / 0.1 = 982000.0999...（不是整数）→ 分桶结果不稳定
    //
    // 解法：先把 tick 变成整数 scale，再用乘法代替除法
    //   tick=0.1  → scale = Math.round(1/0.1) = 10
    //   tick=0.01 → scale = Math.round(1/0.01) = 100
    const scale = Math.round(1 / tick)

    for (const [priceStr, qty] of rawMap) {
      const price = parseFloat(priceStr)

      // 卖盘向上取整：保证卖价不被低估
      //   price=98200.01, scale=10 → 98200.01*10 = 982000.1 → ceil = 982001
      //   price=98200.10, scale=10 → 98200.10*10 = 982001.0 → ceil = 982001
      //   → 两个价格落进同一个桶 982001
      const bucketKey = Math.ceil(price * scale)

      // 同一个桶内的数量累加（Map 不存在时默认 0）
      buckets.set(bucketKey, (buckets.get(bucketKey) ?? 0) + qty)
    }

    // ── 第 2 步：排序 + 截取 ──────────────────────────────────────────────
    // 卖盘升序（最优/最低卖价排在第一位），只保留前 maxLevels 档
    const sorted = Array.from(buckets.entries())
      .sort((a, b) => a[0] - b[0])
      .slice(0, maxLevels)

    // ── 第 3 步：还原真实价格 + 计算累计量 ────────────────────────────────
    let cumulative = 0       // 从最优价往外的数量累计（用于深度条归一化）
    let cumulativeVolume = 0 // 从最优价往外的 USDT 成交额累计（用于 tooltip）

    return sorted.map(([bucketKey, quantity]) => {
      // 整数桶号还原为真实价格：982001 / 10 = 98200.1
      const price = bucketKey / scale
      const volume = price * quantity   // 该档位的 USDT 成交额 = 价格 × 数量
      cumulative += quantity
      cumulativeVolume += volume
      return { price, quantity, total: cumulative, volume, totalVolume: cumulativeVolume }
    })

  } else {
    // ── tick >= 1 路径（1 / 10 / 50 / 100）──────────────────────────────
    // 问题：tick >= 2 时，Math.round(1/tick) = 0，导致 scale=0，
    //   price * 0 = 0，所有价格都进同一个桶，最终 0/0 = NaN。
    //
    // 解法：改为直接用 price / tick 做桶号。
    //   tick 是整数，price 是有限小数，除法结果精度足够，不需要缩放绕过。
    //   且还原时直接 bucketKey * tick，也不会产生精度问题。

    for (const [priceStr, qty] of rawMap) {
      const price = parseFloat(priceStr)

      // 卖盘向上取整：
      //   price=43201, tick=10 → ceil(43201/10) = ceil(4320.1) = 4321
      //   price=43210, tick=10 → ceil(43210/10) = ceil(4321.0) = 4321
      //   price=43210.01, tick=10 → ceil(43210.01/10) = ceil(4321.001) = 4322
      //   → 43201~43210 合并为桶 4321；43210.01 进入桶 4322
      const bucketKey = Math.ceil(price / tick)

      buckets.set(bucketKey, (buckets.get(bucketKey) ?? 0) + qty)
    }

    const sorted = Array.from(buckets.entries())
      .sort((a, b) => a[0] - b[0])
      .slice(0, maxLevels)

    let cumulative = 0
    let cumulativeVolume = 0

    return sorted.map(([bucketKey, quantity]) => {
      // 桶号还原为真实价格：4321 * 10 = 43210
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
 * 与卖盘的区别有两处：
 *   1. 取整方向：Math.floor（向下），确保买价不被高估
 *   2. 排序方向：降序（最高买价/最优买价排在第一位）
 *
 * 其余逻辑（分桶、还原、累计）与卖盘完全一致，参见 aggregateAsks 注释。
 */
export function aggregateBids(
  rawMap: Map<string, number>,
  tick: number,
  maxLevels: number,
): PriceLevel[] {
  const buckets = new Map<number, number>()

  if (tick < 1) {
    const scale = Math.round(1 / tick)

    for (const [priceStr, qty] of rawMap) {
      const price = parseFloat(priceStr)

      // 买盘向下取整：保证买价不被高估
      //   price=98100.99, scale=10 → 98100.99*10 = 981009.9 → floor = 981009
      //   price=98100.90, scale=10 → 98100.90*10 = 981009.0 → floor = 981009
      //   → 98100.90~98100.99 合并为桶 981009，还原为 98100.9
      const bucketKey = Math.floor(price * scale)

      buckets.set(bucketKey, (buckets.get(bucketKey) ?? 0) + qty)
    }

    // 买盘降序（最高买价排第一）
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
    for (const [priceStr, qty] of rawMap) {
      const price = parseFloat(priceStr)

      // 买盘向下取整：
      //   price=43209, tick=10 → floor(43209/10) = floor(4320.9) = 4320 → 43200
      //   price=43210, tick=10 → floor(43210/10) = floor(4321.0) = 4321 → 43210
      //   → 43200~43209 合并为桶 4320；43210 进入桶 4321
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
