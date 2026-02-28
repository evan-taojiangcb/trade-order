/**
 * 订单薄核心类型定义
 *
 * 这个文件定义了整个系统中最基础的数据结构，
 * 被 Worker 层、Store 层、组件层共同使用。
 */

/**
 * 价格档位 — 订单薄中的一行
 *
 * 例如：{ price: 98200, quantity: 2.7, total: 5.2 }
 * 表示价格 98200 有 2.7 BTC 的挂单，从最佳价格累计到这里共 5.2 BTC
 */
export interface PriceLevel {
  /** 价格（已聚合后的价格） */
  price: number
  /** 该价位的挂单数量 */
  quantity: number
  /** 累计数量：从最佳价格到当前价格的数量总和，用于计算深度条宽度 */
  total: number
  /** 该价位的成交额：price × quantity（单行的 USDT 价值） */
  volume: number
  /** 累计成交额：从最佳价格到当前价格的 USDT 总价值 */
  totalVolume: number
}

/**
 * 订单薄快照 — Worker 计算完成后发给主线程的完整渲染数据
 *
 * 包含卖盘、买盘数组 + 统计信息，主线程拿到就能直接渲染，无需二次计算。
 */
export interface OrderBookSnapshot {
  /** 卖盘数组，价格升序排列（asks[0] = 最佳卖价 = 最低价） */
  asks: PriceLevel[]
  /** 买盘数组，价格降序排列（bids[0] = 最佳买价 = 最高价） */
  bids: PriceLevel[]
  /** 最佳卖价（最低卖价） */
  bestAsk: number
  /** 最佳买价（最高买价） */
  bestBid: number
  /** 价差 = bestAsk - bestBid */
  spread: number
  /** 价差百分比 = spread / bestAsk * 100 */
  spreadPercent: number
  /** 所有档位中最大的累计量，用于深度条归一化（宽度 = total / maxTotal） */
  maxTotal: number
  /** 快照序列号，每次递增，用于排序 */
  sequence: number
  /** 快照生成的时间戳（ms） */
  timestamp: number
}

/**
 * 聚合精度 — 用户可选的价格分档粒度
 *
 * 0.01 = 每分一档（最精细）
 * 100  = 每百元一档（最粗略）
 */
export type AggregationTick = 0.01 | 0.1 | 1 | 10 | 50 | 100

/**
 * WebSocket 连接状态
 *
 * connecting   → 正在建立连接
 * connected    → 已连接，正常接收数据
 * reconnecting → 断线后正在尝试重连
 * disconnected → 已断开（主动断开或重连失败）
 * error        → 连接出错
 */
export type ConnectionState =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'error'
