/**
 * 币安 API 数据类型定义
 *
 * 币安交易所提供两种数据接口：
 * 1. REST API  — 一次性获取当前完整深度（快照）
 * 2. WebSocket — 持续推送增量变化（diff）
 *
 * 两者配合使用：先拿快照建立完整数据，再用 WS 增量更新保持同步。
 */

/**
 * REST 深度快照 — 来自 GET /api/v3/depth
 *
 * 返回当前完整的买卖盘数据，用于初始化本地订单薄。
 * 每个价位是 [价格字符串, 数量字符串] 的元组。
 *
 * 例：{ lastUpdateId: 123456, bids: [["98100.00", "3.1"]], asks: [["98200.00", "2.7"]] }
 */
export interface BinanceDepthSnapshot {
  /** 快照对应的最后一个更新序列号，用于和 WS 事件对齐 */
  lastUpdateId: number
  /** 买盘数组 [价格, 数量][]，价格降序 */
  bids: [string, string][]
  /** 卖盘数组 [价格, 数量][]，价格升序 */
  asks: [string, string][]
}

/**
 * WebSocket 深度增量更新 — 来自 wss://stream.binance.com
 *
 * 每 100ms 推送一次，只包含【有变化的价位】。
 * 数量为 "0" 表示该价位已经没有挂单了，需要删除。
 *
 * 序列号 U 和 u 用于保证数据的连续性：
 * - U = 本次更新包含的第一个变更的序列号
 * - u = 本次更新包含的最后一个变更的序列号
 * - 上一次的 u + 1 应该 = 这一次的 U（连续无间隙）
 */
export interface BinanceDepthUpdate {
  /** 事件类型，固定为 'depthUpdate' */
  e: 'depthUpdate'
  /** 事件时间（毫秒时间戳） */
  E: number
  /** 交易对，如 'BTCUSDT' */
  s: string
  /** 本次更新的起始序列号 */
  U: number
  /** 本次更新的结束序列号 */
  u: number
  /** 买盘变化 [价格, 数量][]，数量="0" 表示删除 */
  b: [string, string][]
  /** 卖盘变化 [价格, 数量][]，数量="0" 表示删除 */
  a: [string, string][]
}
