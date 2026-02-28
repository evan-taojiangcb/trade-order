/**
 * Worker 桥接器 — 主线程与 Worker 线程的通信桥梁
 *
 * 这个文件是"翻译官"，负责：
 *   1. 创建和管理 Worker 实例（单例模式）
 *   2. 把 Worker 发回的消息路由到 Zustand store
 *   3. 把主线程的操作指令转发给 Worker
 *   4. Worker 崩溃时自动重启
 *
 * 单例模式：
 *   全局只有一个 Worker 实例（用模块级变量 `worker` 保存）。
 *   调用 startWorker() 时如果已经有 Worker 在运行，直接返回不会重复创建。
 *
 * 为什么需要桥接器？
 *   Worker 和主线程通过 postMessage 通信，消息是无类型的。
 *   桥接器封装了类型安全的消息发送/接收，让其他代码不需要关心 Worker 通信细节。
 *
 * 数据流：
 *   主线程 → bridge.startWorker() → Worker 开始工作
 *   Worker → postMessage → bridge.onmessage → store.setXxx() → React 更新
 *   用户操作 → bridge.setAggregation() → postMessage → Worker 重新计算
 */

import type { AggregationTick } from '../types/orderbook'
import type {
  MainToWorkerMessage,
  WorkerToMainMessage,
} from '../types/worker-protocol'
import { useOrderBookStore } from './orderbook-store'

/** Worker 实例（单例），null 表示未启动 */
let worker: Worker | null = null

/**
 * 向 Worker 发送消息的便捷函数
 *
 * 内部使用，封装了 null 检查（Worker 未启动时安全跳过）。
 * 使用 TypeScript 联合类型 MainToWorkerMessage 确保消息格式正确。
 */
function postToWorker(msg: MainToWorkerMessage): void {
  worker?.postMessage(msg)
}

/**
 * 启动 Worker — 创建 Worker 实例并建立双向通信
 *
 * @param symbol     交易对，如 'BTCUSDT'
 * @param depthLimit REST 快照请求的档位数（默认 5000）
 *
 * 流程：
 *   1. 创建 Worker（Vite 自动处理 TS → JS 编译和打包）
 *   2. 注册 onmessage 回调 → 根据消息类型路由到 store
 *   3. 注册 onerror 回调 → Worker 崩溃时自动重启
 *   4. 发送 START 命令 → Worker 开始执行同步协议
 *
 * Vite Worker 语法：
 *   new URL('...', import.meta.url) 是 Vite 识别 Worker 文件的特殊语法。
 *   Vite 会在构建时把这个 TS 文件编译成独立的 JS bundle。
 */
export function startWorker(
  symbol: string,
  depthLimit: number = 5000,
): void {
  if (worker) return  // 已有 Worker 在运行，不重复创建

  // 创建 Worker — Vite 会自动编译 orderbook.worker.ts
  worker = new Worker(
    new URL('../worker/orderbook.worker.ts', import.meta.url),
    { type: 'module' },  // ES Module 格式（匹配 vite.config.ts 中的 worker.format）
  )

  /**
   * 接收 Worker 消息 → 路由到 store
   *
   * Worker 发来三种消息：
   *   ORDERBOOK_UPDATE → 更新订单薄快照（最频繁，每 16ms 一次）
   *   CONNECTION_STATE → 更新连接状态（连接/断开/重连时）
   *   STATS           → 更新性能统计（每 60 次更新报告一次）
   */
  worker.onmessage = (e: MessageEvent<WorkerToMainMessage>) => {
    const msg = e.data
    const store = useOrderBookStore.getState()  // 在回调中用 getState() 取最新 store
    switch (msg.type) {
      case 'ORDERBOOK_UPDATE':
        store.setSnapshot(msg.payload)
        break
      case 'CONNECTION_STATE':
        store.setConnectionState(msg.payload.state)
        break
      case 'STATS':
        store.setStats(msg.payload)
        break
    }
  }

  /**
   * Worker 崩溃处理
   *
   * Worker 线程出现未捕获的异常时触发。
   * 策略：停掉旧 Worker → 等 2 秒 → 重新启动（给系统喘息时间）
   */
  worker.onerror = (err) => {
    console.error('Worker 错误:', err)
    useOrderBookStore.getState().setConnectionState('error')
    // 停止 → 等待 → 重启
    stopWorker()
    setTimeout(() => startWorker(symbol, depthLimit), 2000)
  }

  // 向 Worker 发送启动命令
  postToWorker({ type: 'START', payload: { symbol, depthLimit } })
}

/**
 * 停止 Worker — 断开连接并释放资源
 *
 * 流程：
 *   1. 发送 STOP 命令（Worker 会断开 WS、清理定时器）
 *   2. terminate() 强制终止 Worker 线程
 *   3. 清空引用
 */
export function stopWorker(): void {
  if (!worker) return
  postToWorker({ type: 'STOP' })
  worker.terminate()  // 强制终止 Worker 线程（释放内存）
  worker = null
}

/** 页面隐藏时调用 — 停止 Worker 向主线程发送快照（节省 CPU） */
export function pauseWorker(): void {
  postToWorker({ type: 'PAUSE' })
}

/** 页面重新可见时调用 — Worker 立即发射一次最新快照 */
export function resumeWorker(): void {
  postToWorker({ type: 'RESUME' })
}

/**
 * 切换聚合精度 — 转发到 Worker 重新计算快照
 *
 * 用户在下拉框选择新精度时调用。
 * Worker 收到后会用新精度重新聚合价格并发射新快照。
 */
export function setAggregation(tick: AggregationTick): void {
  postToWorker({ type: 'SET_AGGREGATION', payload: { tick } })
}

/**
 * 修改显示档位数 — 转发到 Worker
 */
export function setMaxLevels(maxLevels: number): void {
  postToWorker({ type: 'SET_MAX_LEVELS', payload: { maxLevels } })
}
