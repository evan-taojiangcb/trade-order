/**
 * OrderBookHeader — 订单薄标题栏组件
 *
 * 显示内容：
 *   左侧：「订单薄 - BTCUSDT」
 *   右侧：连接状态指示灯 + 聚合精度下拉框
 *
 * 连接状态颜色：
 *   - 黄色（#f0b90b）：连接中/重连中
 *   - 绿色（#0ecb81）：已连接
 *   - 灰色（#848e9c）：已断开
 *   - 红色（#f6465d）：连接错误
 *
 * 聚合精度切换流程：
 *   用户选择 → handleTickChange → 同时更新 store 和通知 Worker
 *   为什么要同时更新两处？
 *   - store：让 UI 立即响应（下拉框的选中值）
 *   - Worker：让后台用新精度重新计算快照
 *
 * memo 优化：
 *   用 React.memo 包裹，只在 symbol/connectionState/tick 变化时重渲染。
 *   订单薄数据（snapshot）变化不会触发此组件更新。
 */

import { memo } from 'react'
import { useOrderBookStore } from '../../store/orderbook-store'
import { setAggregation } from '../../store/worker-bridge'
import { AGGREGATION_OPTIONS } from '../../utils/constants'
import type { AggregationTick } from '../../types/orderbook'

/** 连接状态 → 中文标签映射 */
const CONNECTION_LABELS: Record<string, string> = {
  connecting: '连接中...',
  connected: '已连接',
  reconnecting: '重连中...',
  disconnected: '已断开',
  error: '连接错误',
}

/** 连接状态 → 颜色映射（参考币安配色） */
const CONNECTION_COLORS: Record<string, string> = {
  connecting: '#f0b90b',   // 币安黄 — 进行中
  connected: '#0ecb81',    // 绿色 — 正常
  reconnecting: '#f0b90b', // 币安黄 — 进行中
  disconnected: '#848e9c', // 灰色 — 离线
  error: '#f6465d',        // 红色 — 错误
}

export const OrderBookHeader = memo(function OrderBookHeader() {
  // 分别订阅三个字段，各自独立触发渲染
  const symbol = useOrderBookStore((s) => s.symbol)
  const connectionState = useOrderBookStore((s) => s.connectionState)
  const tick = useOrderBookStore((s) => s.aggregationTick)

  /**
   * 聚合精度切换处理
   *
   * 下拉框的 value 是字符串，需要 parseFloat 转回数字。
   * 然后同时通知 store（UI） 和 Worker（计算）。
   */
  const handleTickChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newTick = parseFloat(e.target.value) as AggregationTick
    useOrderBookStore.getState().setAggregationTick(newTick)  // 更新 UI 状态
    setAggregation(newTick)  // 通知 Worker 重新计算
  }

  return (
    <div className="orderbook-header">
      <span className="symbol">订单薄 - {symbol}</span>
      <div className="header-controls">
        {/* 连接状态指示灯 — ● 圆点 + 中文标签 */}
        <span
          className="connection-status"
          style={{ color: CONNECTION_COLORS[connectionState] }}
        >
          ● {CONNECTION_LABELS[connectionState]}
        </span>
        {/* 聚合精度下拉框 */}
        <select
          className="aggregation-select"
          value={tick}
          onChange={handleTickChange}
        >
          {AGGREGATION_OPTIONS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
})
