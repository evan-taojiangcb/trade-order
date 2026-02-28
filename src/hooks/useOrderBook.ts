/**
 * useOrderBook — 订单薄生命周期管理 hook
 *
 * 这是连接 React 组件和 Worker 的"开关"。
 * 组件挂载时启动 Worker，卸载时停止 Worker。
 *
 * 页面可见性处理：
 *   - 页面隐藏（最小化/切标签）→ 暂停快照发送，减少不可见渲染的 CPU 消耗
 *   - 页面重新激活 → 立即发射最新快照，用户看到的第一帧是实时数据
 */

import { useEffect } from 'react'
import { useOrderBookStore } from '../store/orderbook-store'
import { startWorker, stopWorker, pauseWorker, resumeWorker } from '../store/worker-bridge'
import { DEFAULT_DEPTH_LIMIT } from '../utils/constants'

export function useOrderBook(): void {
  const symbol = useOrderBookStore((s) => s.symbol)

  useEffect(() => {
    startWorker(symbol, DEFAULT_DEPTH_LIMIT)
    return () => stopWorker()
  }, [symbol])

  useEffect(() => {
    function handleVisibilityChange() {
      if (document.hidden) {
        pauseWorker()
      } else {
        resumeWorker()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [])
}
