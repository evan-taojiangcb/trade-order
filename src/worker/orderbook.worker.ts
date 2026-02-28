/**
 * Worker 编排器 — 订单薄系统的"大脑"，在独立线程中运行
 *
 * 这个文件是 WebWorker 的入口，它协调所有子模块：
 *   1. 创建 WS 客户端 → 连接币安
 *   2. 获取 REST 快照 → 初始化引擎
 *   3. 执行同步协议 → 确保数据连续
 *   4. 16ms 合并定时器 → 控制快照发射频率
 *   5. 接收主线程命令 → 路由到对应处理函数
 *
 * 所有这些都运行在 Worker 线程，不会影响主线程的渲染性能。
 */

import type { BinanceDepthUpdate } from '../types/binance'
import type { AggregationTick } from '../types/orderbook'
import type {
  MainToWorkerMessage,
  WorkerToMainMessage,
} from '../types/worker-protocol'
import { BinanceWsClient } from './binance-ws'
import { fetchDepthSnapshot } from './binance-rest'
import { OrderBookEngine } from './orderbook-engine'

// ==================== 模块级状态 ====================
// Worker 是单例的，用模块级变量维护状态

/** 订单薄引擎实例 */
let engine: OrderBookEngine | null = null
/** WebSocket 客户端实例 */
let wsClient: BinanceWsClient | null = null
/** 当前聚合精度 */
let aggregationTick: AggregationTick = 0.01
/** 每侧最大显示档位数 */
let maxLevels = 50
/** 是否有待处理的更新（合并标志） */
let pendingUpdate = false
/** 16ms 合并定时器 */
let coalesceTimer: ReturnType<typeof setTimeout> | null = null
/** 更新计数器（用于定期上报统计信息） */
let updateCount = 0
/** 页面不可见时为 true，暂停向主线程发送快照 */
let paused = false

// ==================== 通信函数 ====================

/** 给主线程发消息的便捷函数 */
function post(msg: WorkerToMainMessage): void {
  self.postMessage(msg)
}

// ==================== 合并发射机制 ====================

/**
 * 调度一次快照发射
 *
 * 工作方式：
 *   第1次调用 → 标记 pending=true → 启动 16ms 定时器
 *   16ms 内再调用 → 发现 pending 已经是 true → 什么都不做（合并了！）
 *   16ms 后定时器触发 → emitSnapshot() → 重置状态
 *
 * 效果：无论 100ms 内来了多少次 WS 更新，最多只发射一次快照
 */
function scheduleUpdate(): void {
  if (paused) return           // 页面隐藏，不调度
  if (pendingUpdate) return    // 已经标记了，等定时器触发即可
  pendingUpdate = true
  if (coalesceTimer) return    // 定时器已经在跑
  coalesceTimer = setTimeout(emitSnapshot, 250)
}

/**
 * 生成快照并发送给主线程
 *
 * 由 16ms 定时器触发，每秒最多 60 次。
 * 调用引擎的 getSnapshot → postMessage 给主线程。
 */
function emitSnapshot(): void {
  coalesceTimer = null
  pendingUpdate = false
  if (!engine?.initialized) return

  // 计时：监控快照生成的性能
  const start = performance.now()
  const snapshot = engine.getSnapshot(aggregationTick, maxLevels)
  const processingTimeMs = performance.now() - start

  // 发送快照给主线程 → Zustand store → React 渲染
  post({ type: 'ORDERBOOK_UPDATE', payload: snapshot })

  // 每 60 次更新报告一次性能统计
  updateCount++
  if (updateCount % 60 === 0) {
    post({ type: 'STATS', payload: { updateCount, processingTimeMs } })
  }
}

// ==================== 核心同步流程 ====================

/**
 * 启动订单薄 — 整个系统的启动入口
 *
 * 执行币安官方文档要求的同步协议：
 *   1. 创建引擎 + 缓冲数组
 *   2. 连接 WS，收到的事件先存到缓冲区（不处理）
 *   3. 等待第一条 WS 消息到达（确保 WS 已经开始推数据）
 *   4. 发 REST 请求获取完整快照
 *   5. 用快照初始化引擎
 *   6. 处理缓冲区中的事件（丢弃太旧的，检查序列号连续性）
 *   7. 切换为实时模式
 *
 * 如果序列号不连续（有间隙），说明快照和 WS 之间有数据丢失 → 重新来过
 */
async function startOrderBook(
  symbol: string,
  depthLimit: number,
): Promise<void> {
  // 第 1 步：清理上一次的残留连接，再创建引擎和缓冲区
  stopOrderBook()
  engine = new OrderBookEngine()
  const buffer: BinanceDepthUpdate[] = []
  let buffering = true // 缓冲模式标志

  // 第 2 步：连接 WebSocket
  const wsUrl = `wss://stream.binance.com:9443/ws/${symbol.toLowerCase()}@depth@100ms`

  wsClient = new BinanceWsClient(
    wsUrl,
    (update) => {
      if (buffering) {
        buffer.push(update)  // 缓冲模式：存起来，稍后处理
      } else {
        handleLiveUpdate(update, symbol, depthLimit) // 实时模式：立即处理
      }
    },
    (state, error) => {
      post({ type: 'CONNECTION_STATE', payload: { state, error } })
    },
  )

  wsClient.connect()

  // 第 3 步：等待第一条 WS 消息到达（最多等 15 秒）
  // 这确保 WS 已连接并开始推数据，才去拿快照
  try {
    await waitForBuffer(buffer, 15000)
  } catch (err) {
    // 超时：清理连接，上报错误，不留孤立的 WS
    stopOrderBook()
    post({
      type: 'CONNECTION_STATE',
      payload: {
        state: 'error',
        error: `等待 WS 数据超时，请检查网络`,
      },
    })
    return
  }

  // 第 4 步：获取 REST 快照
  let snapshot
  try {
    snapshot = await fetchDepthSnapshot(symbol, depthLimit)
  } catch (err) {
    post({
      type: 'CONNECTION_STATE',
      payload: {
        state: 'error',
        error: `快照获取失败: ${err instanceof Error ? err.message : String(err)}`,
      },
    })
    return
  }

  // 第 5 步：用快照初始化引擎
  engine.initFromSnapshot(snapshot)

  // 第 6 步：处理缓冲区中的 WS 事件
  let foundFirst = false
  for (const update of buffer) {
    // 丢弃太旧的事件（结束序列号 <= 快照的序列号）
    if (update.u <= snapshot.lastUpdateId) continue

    // 检查第一个有效事件的连续性
    if (!foundFirst) {
      // 起始序列号必须 <= 快照序列号+1，确保无缝衔接
      if (update.U > snapshot.lastUpdateId + 1) {
        // 有间隙！快照太旧或 WS 丢了事件 → 整个重来
        wsClient.disconnect()
        wsClient = null
        return startOrderBook(symbol, depthLimit)
      }
      foundFirst = true
    }
    engine.applyUpdate(update)
  }

  // 第 7 步：切换为实时模式
  buffering = false
  buffer.length = 0 // 释放缓冲区内存

  // 发射初始快照（第一次渲染数据）
  emitSnapshot()
}

/**
 * 处理实时更新 — WS 切换到实时模式后，每条消息都经过这里
 *
 * 如果引擎返回 'gap'（序列号间隙），说明中间丢了数据 → 完整重同步
 */
function handleLiveUpdate(
  update: BinanceDepthUpdate,
  symbol: string,
  depthLimit: number,
): void {
  if (!engine) return
  const result = engine.applyUpdate(update)
  if (result === 'gap') {
    // 数据断了！停掉一切，从头再来
    stopOrderBook()
    startOrderBook(symbol, depthLimit)
    return
  }
  if (result === 'ok') {
    scheduleUpdate() // 标记有新数据，等 16ms 定时器发射快照
  }
  // result === 'stale' 时什么都不做（旧数据，跳过）
}

/** 停止订单薄 — 断开 WS、清除定时器、释放引擎 */
function stopOrderBook(): void {
  wsClient?.disconnect()
  wsClient = null
  if (coalesceTimer) {
    clearTimeout(coalesceTimer)
    coalesceTimer = null
  }
  pendingUpdate = false
  engine = null
  updateCount = 0
}

/**
 * 等待缓冲区中出现至少一条消息
 *
 * 轮询检查缓冲区，每 50ms 检查一次。
 * 超时后 reject（WS 可能连接失败了）。
 */
function waitForBuffer(
  buffer: BinanceDepthUpdate[],
  timeoutMs: number,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (buffer.length > 0) {
      resolve()
      return
    }
    const interval = setInterval(() => {
      if (buffer.length > 0) {
        clearInterval(interval)
        clearTimeout(timeout)
        resolve()
      }
    }, 50)
    const timeout = setTimeout(() => {
      clearInterval(interval)
      reject(new Error('等待 WS 消息超时'))
    }, timeoutMs)
  })
}

// ==================== 消息路由（接收主线程命令） ====================

/**
 * 监听主线程发来的消息，根据 type 路由到对应处理函数。
 *
 * 这是 Worker 的"前门"，所有来自主线程的指令都从这里进入。
 */
self.onmessage = (e: MessageEvent<MainToWorkerMessage>) => {
  const msg = e.data
  switch (msg.type) {
    case 'START':
      // 启动订单薄（连接币安 → 同步 → 实时更新）
      startOrderBook(msg.payload.symbol, msg.payload.depthLimit)
      break
    case 'STOP':
      // 停止订单薄（断开连接 → 清理资源）
      stopOrderBook()
      break
    case 'PAUSE':
      // 页面隐藏：取消待发的定时器，暂停后续调度
      paused = true
      if (coalesceTimer) {
        clearTimeout(coalesceTimer)
        coalesceTimer = null
      }
      pendingUpdate = false
      break
    case 'RESUME':
      // 页面重新可见：立即发射一次最新快照，然后恢复正常调度
      paused = false
      emitSnapshot()
      break
    case 'SET_AGGREGATION':
      // 用户切换了聚合精度 → 立即触发一次快照重新计算
      aggregationTick = msg.payload.tick
      scheduleUpdate()
      break
    case 'SET_MAX_LEVELS':
      // 修改显示档位数 → 立即触发一次快照重新计算
      maxLevels = msg.payload.maxLevels
      scheduleUpdate()
      break
  }
}
