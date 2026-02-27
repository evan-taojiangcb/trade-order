/**
 * Zustand 状态仓库 — 订单薄的全局状态中心
 *
 * Zustand 是什么？
 *   一个极简的 React 状态管理库，核心理念是"一个 store 就是一个 hook"。
 *   不需要 Provider 包裹，任何组件都可以直接 `useOrderBookStore(selector)` 取数据。
 *
 * 为什么用 Zustand 而不是 Context/Redux？
 *   - **选择器订阅**：每个组件只订阅自己需要的字段，其他字段变化不会触发重渲染
 *     例如 `useOrderBookStore(s => s.connectionState)` 只在连接状态变化时渲染
 *   - **极低开销**：没有 Provider 嵌套，没有 dispatch/action 样板代码
 *   - **Worker 友好**：store.getState() 可以在回调中安全调用（不需要在 React 树内）
 *
 * 数据流向：
 *   Worker postMessage → worker-bridge.ts 接收 → 调用 store.setXxx() → React 组件自动更新
 */

import { create } from 'zustand'
import type {
  OrderBookSnapshot,
  ConnectionState,
  AggregationTick,
} from '../types/orderbook'

/**
 * Store 的完整类型定义
 *
 * 分两类：
 *   1. 状态数据（snapshot, connectionState 等）— 由系统自动更新
 *   2. 操作方法（setSnapshot, setAggregationTick 等）— 用于修改状态
 */
interface OrderBookState {
  // ---- 状态数据 ----

  /** 当前订单薄快照（由 Worker 每 16ms 发送一次） */
  snapshot: OrderBookSnapshot | null
  /** WebSocket 连接状态 */
  connectionState: ConnectionState
  /** 性能统计（更新计数 + 快照处理耗时） */
  stats: { updateCount: number; processingTimeMs: number } | null
  /** 当前交易对（如 'BTCUSDT'） */
  symbol: string
  /** 当前聚合精度（0.01 = 精确到分，1 = 精确到元） */
  aggregationTick: AggregationTick
  /** 每侧最大显示档位数 */
  maxLevels: number

  // ---- 操作方法 ----

  /** 更新订单薄快照 — 由 Worker 消息触发 */
  setSnapshot: (snapshot: OrderBookSnapshot) => void
  /** 更新连接状态 — 由 Worker 消息触发 */
  setConnectionState: (state: ConnectionState) => void
  /** 更新性能统计 — 由 Worker 消息触发 */
  setStats: (stats: { updateCount: number; processingTimeMs: number }) => void
  /** 切换聚合精度 — 由用户操作触发 */
  setAggregationTick: (tick: AggregationTick) => void
  /** 修改显示档位数 — 由用户操作触发 */
  setMaxLevels: (maxLevels: number) => void
  /** 切换交易对 — 由用户操作触发 */
  setSymbol: (symbol: string) => void
}

/**
 * 创建 Zustand store
 *
 * create<T>(initializer) 返回一个 React hook：useOrderBookStore
 *
 * 使用方式：
 *   // 在组件中订阅单个字段（推荐，最小化重渲染）
 *   const snapshot = useOrderBookStore(s => s.snapshot)
 *
 *   // 在组件外部直接读写（Worker bridge 中用到）
 *   useOrderBookStore.getState().setSnapshot(newSnapshot)
 */
export const useOrderBookStore = create<OrderBookState>((set) => ({
  // 初始状态
  snapshot: null,
  connectionState: 'disconnected',
  stats: null,
  symbol: 'BTCUSDT',
  aggregationTick: 0.01,
  maxLevels: 50,

  // 操作方法：每个方法调用 set() 来更新对应的状态切片
  // Zustand 的 set 是浅合并（类似 setState），只更新指定的字段
  setSnapshot: (snapshot) => set({ snapshot }),
  setConnectionState: (connectionState) => set({ connectionState }),
  setStats: (stats) => set({ stats }),
  setAggregationTick: (tick) => set({ aggregationTick: tick }),
  setMaxLevels: (maxLevels) => set({ maxLevels }),
  setSymbol: (symbol) => set({ symbol }),
}))
