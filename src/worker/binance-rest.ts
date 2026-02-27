/**
 * 币安 REST API — 获取深度快照
 *
 * 在 Worker 线程中用 fetch 调用币安公共 API，获取一次性的完整订单薄数据。
 * 这个快照用于初始化本地引擎，之后用 WebSocket 增量更新保持同步。
 *
 * 接口：GET https://api.binance.com/api/v3/depth?symbol=BTCUSDT&limit=5000
 * 返回：{ lastUpdateId, bids: [[price, qty]], asks: [[price, qty]] }
 *
 * 币安公共 API 支持 CORS，浏览器可以直接调用，无需后端代理。
 * 内置重试机制：失败后等 1 秒重试，最多 3 次。
 */

import type { BinanceDepthSnapshot } from '../types/binance'

/**
 * 获取深度快照
 *
 * @param symbol   交易对（如 'BTCUSDT'）
 * @param limit    返回的档位数量（最大 5000）
 * @param retries  失败重试次数
 */
export async function fetchDepthSnapshot(
  symbol: string,
  limit: number = 5000,
  retries: number = 3,
): Promise<BinanceDepthSnapshot> {
  const url = `https://api.binance.com/api/v3/depth?symbol=${symbol.toUpperCase()}&limit=${limit}`

  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const response = await fetch(url)
      if (!response.ok) {
        throw new Error(`快照获取失败: ${response.status} ${response.statusText}`)
      }
      return (await response.json()) as BinanceDepthSnapshot
    } catch (err) {
      // 最后一次重试也失败了，抛出错误
      if (attempt === retries - 1) throw err
      // 否则等 1 秒后重试
      await new Promise((r) => setTimeout(r, 1000))
    }
  }

  throw new Error('快照获取失败: 重试次数已耗尽')
}
