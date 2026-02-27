/**
 * useOrderBook — 订单薄生命周期管理 hook
 *
 * 这是连接 React 组件和 Worker 的"开关"。
 * 组件挂载时启动 Worker，卸载时停止 Worker。
 *
 * 工作原理：
 *   1. 从 store 中读取当前交易对（symbol）
 *   2. useEffect 中调用 startWorker(symbol) → Worker 开始连接币安
 *   3. 组件卸载时（或 symbol 变化时）调用 stopWorker() → 清理资源
 *   4. symbol 变化时，先停旧的再启新的（useEffect 的清理机制保证）
 *
 * 使用方式：
 *   在 OrderBook 主组件中调用一次即可：
 *   ```tsx
 *   function OrderBook() {
 *     useOrderBook()  // 启动 Worker，组件卸载时自动停止
 *     ...
 *   }
 *   ```
 */

import { useEffect } from 'react'
import { useOrderBookStore } from '../store/orderbook-store'
import { startWorker, stopWorker } from '../store/worker-bridge'
import { DEFAULT_DEPTH_LIMIT } from '../utils/constants'

export function useOrderBook(): void {
  // 用选择器订阅 symbol，symbol 变化时触发重渲染 → useEffect 重新执行
  const symbol = useOrderBookStore((s) => s.symbol)

  useEffect(() => {
    // 挂载/symbol 变化 → 启动 Worker
    startWorker(symbol, DEFAULT_DEPTH_LIMIT)

    // 清理函数：卸载/symbol 变化 → 停止旧 Worker
    return () => {
      stopWorker()
    }
  }, [symbol])  // 依赖 symbol：交易对变化时重新连接
}
