/**
 * Worker 消息协议 — 定义主线程和 Worker 之间通信的消息格式
 *
 * 主线程和 Worker 运行在不同线程，只能通过 postMessage 通信。
 * 这个文件约定了双方发送的消息结构（类似 API 接口定义）。
 *
 * 数据流方向：
 *   主线程 → Worker：命令消息（开始、停止、修改设置）
 *   Worker → 主线程：数据消息（快照更新、连接状态、统计信息）
 */

import type { AggregationTick, ConnectionState, OrderBookSnapshot } from './orderbook'

/**
 * 主线程 → Worker 的消息类型
 *
 * START          : 启动订单薄，连接币安 WS 并开始处理数据
 * STOP           : 停止订单薄，断开 WS 并清理资源
 * SET_AGGREGATION: 修改聚合精度（用户切换了精度下拉框）
 * SET_MAX_LEVELS : 修改每侧显示的最大档位数
 */
export type MainToWorkerMessage =
  | { type: 'START'; payload: { symbol: string; depthLimit: number } }
  | { type: 'STOP' }
  | { type: 'PAUSE' }   // 页面隐藏：停止向主线程发送快照
  | { type: 'RESUME' }  // 页面可见：立即发射一次快照并恢复调度
  | { type: 'SET_AGGREGATION'; payload: { tick: AggregationTick } }
  | { type: 'SET_MAX_LEVELS'; payload: { maxLevels: number } }

/**
 * Worker → 主线程的消息类型
 *
 * ORDERBOOK_UPDATE : 新的订单薄快照数据（最多 60 次/秒）
 * CONNECTION_STATE : WebSocket 连接状态变化
 * STATS            : 性能统计信息（每 60 次更新报告一次）
 */
export type WorkerToMainMessage =
  | { type: 'ORDERBOOK_UPDATE'; payload: OrderBookSnapshot }
  | { type: 'CONNECTION_STATE'; payload: { state: ConnectionState; error?: string } }
  | { type: 'STATS'; payload: { updateCount: number; processingTimeMs: number } }
