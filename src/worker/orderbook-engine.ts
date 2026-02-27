/**
 * 订单薄引擎 — 核心数据结构，维护完整的买卖盘深度
 *
 * 数据结构选择：Map<价格字符串, 数量>
 *
 * 为什么用 Map 而不是排序数组？
 *   - 币安的增量更新是按价格 key 的，Map 查找/更新/删除都是 O(1)
 *   - 排序数组的插入/删除是 O(n)（需要移动元素），5000 个价格 × 100 次更新 = 很慢
 *   - 排序只在生成快照时做（每秒最多 60 次），5000 个价格排序 < 1ms
 *
 * 为什么用价格字符串做 key？
 *   - 币安返回的是字符串 "98200.00"
 *   - 如果 parseFloat 转数字做 key，浮点精度问题会导致 Map 里出现重复的 key
 *   - 例：0.1 + 0.2 !== 0.3，如果用数字做 key 可能无法正确匹配
 */

import type { BinanceDepthSnapshot, BinanceDepthUpdate } from '../types/binance'
import type { OrderBookSnapshot } from '../types/orderbook'
import { aggregateAsks, aggregateBids } from './aggregator'

export class OrderBookEngine {
  /** 卖盘数据：价格字符串 → 数量 */
  private askMap = new Map<string, number>()
  /** 买盘数据：价格字符串 → 数量 */
  private bidMap = new Map<string, number>()
  /** 上一次处理的更新序列号，用于检测数据间隙 */
  private _lastUpdateId = 0
  /** 是否已完成初始化（拿到快照并加载） */
  private _initialized = false
  /** 快照序列号计数器 */
  private _sequence = 0

  get lastUpdateId(): number {
    return this._lastUpdateId
  }

  get initialized(): boolean {
    return this._initialized
  }

  /**
   * 从 REST 快照初始化 — 加载完整的订单薄数据
   *
   * 清空旧数据，遍历快照中的所有价位，写入 Map。
   * 跳过数量为 0 的价位（理论上快照里不应有，但防御性编程）。
   */
  initFromSnapshot(snapshot: BinanceDepthSnapshot): void {
    this.askMap.clear()
    this.bidMap.clear()

    for (const [p, q] of snapshot.asks) {
      const qty = parseFloat(q)
      if (qty > 0) this.askMap.set(p, qty)
    }
    for (const [p, q] of snapshot.bids) {
      const qty = parseFloat(q)
      if (qty > 0) this.bidMap.set(p, qty)
    }

    this._lastUpdateId = snapshot.lastUpdateId
    this._initialized = true
  }

  /**
   * 应用增量更新 — 处理一条 WS 推送的变化
   *
   * 返回值：
   *   'ok'    — 更新成功
   *   'stale' — 这条更新太旧了（已经处理过），跳过
   *   'gap'   — 序列号有间隙，数据不连续，需要重新同步
   *
   * 更新逻辑：
   *   - qty > 0  → set（写入或覆盖该价位）
   *   - qty == 0 → delete（删除该价位，没有挂单了）
   */
  applyUpdate(update: BinanceDepthUpdate): 'ok' | 'stale' | 'gap' {
    // 如果这条更新的结束序列号 <= 我们已处理的序列号，说明是旧数据
    if (update.u <= this._lastUpdateId) return 'stale'
    // 如果这条更新的起始序列号 > 我们已处理的 + 1，说明中间有数据丢失
    if (update.U > this._lastUpdateId + 1) return 'gap'

    // 处理卖盘变化
    for (const [p, q] of update.a) {
      const qty = parseFloat(q)
      if (qty === 0) this.askMap.delete(p) // 数量为 0 = 删除这个价位
      else this.askMap.set(p, qty)         // 否则写入/更新数量
    }
    // 处理买盘变化
    for (const [p, q] of update.b) {
      const qty = parseFloat(q)
      if (qty === 0) this.bidMap.delete(p)
      else this.bidMap.set(p, qty)
    }

    // 记录已处理到的序列号
    this._lastUpdateId = update.u
    return 'ok'
  }

  /**
   * 生成快照 — 把当前 Map 数据聚合、排序、计算统计，打包成渲染就绪的数据
   *
   * 这是唯一触发排序的地方。每秒最多调用 60 次（16ms 合并定时器控制）。
   *
   * @param tick      聚合精度
   * @param maxLevels 每侧最大档位数
   */
  getSnapshot(tick: number, maxLevels: number): OrderBookSnapshot {
    // 聚合 + 排序 + 累计（全部在 aggregator.ts 中完成）
    const asks = aggregateAsks(this.askMap, tick, maxLevels)
    const bids = aggregateBids(this.bidMap, tick, maxLevels)

    // 提取统计信息
    const bestAsk = asks.length > 0 ? asks[0].price : 0
    const bestBid = bids.length > 0 ? bids[0].price : 0
    const spread = bestAsk > 0 && bestBid > 0 ? bestAsk - bestBid : 0
    const spreadPercent = bestAsk > 0 ? (spread / bestAsk) * 100 : 0

    // 最大累计量：用于深度条归一化（让最长的深度条 = 100%）
    const maxAskTotal = asks.length > 0 ? asks[asks.length - 1].total : 0
    const maxBidTotal = bids.length > 0 ? bids[bids.length - 1].total : 0
    const maxTotal = Math.max(maxAskTotal, maxBidTotal)

    this._sequence++

    return {
      asks,
      bids,
      bestAsk,
      bestBid,
      spread,
      spreadPercent,
      maxTotal,
      sequence: this._sequence,
      timestamp: Date.now(),
    }
  }
}
