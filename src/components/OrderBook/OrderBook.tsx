/**
 * OrderBook 主容器组件 — 订单薄的顶层布局
 *
 * 组件层级结构：
 *   OrderBook（本文件）
 *   ├── OrderBookHeader — 标题栏（交易对 + 连接状态 + 聚合精度选择）
 *   ├── ColumnHeaders   — 列标题（价格 | 数量 | 累计）
 *   ├── AsksPanel       — 卖盘虚拟列表（红色，价格从高到低）
 *   ├── MidPrice        — 中间价显示栏（方向箭头 + 价差）
 *   └── BidsPanel       — 买盘虚拟列表（绿色，价格从高到低）
 *
 * 布局计算：
 *   总高度 - 头部 - 列标题 - 中间价 = 剩余空间
 *   剩余空间 ÷ 2 = 每个面板的高度（买卖各占一半）
 *
 * 状态管理：
 *   - connectionState：控制加载/错误状态的显示
 *   - hasData：判断是否已收到第一笔数据
 *   - useOrderBook()：启动 Worker（组件生命周期绑定）
 */

import { useOrderBookStore } from '../../store/orderbook-store'
import { useOrderBook } from '../../hooks/useOrderBook'
import { OrderBookHeader } from './OrderBookHeader'
import { AsksPanel } from './AsksPanel'
import { BidsPanel } from './BidsPanel'
import { MidPrice } from './MidPrice'
import './OrderBook.css'

/** 各区域的固定高度（像素），用于计算面板的可用空间 */
const HEADER_HEIGHT = 48
const COLUMN_HEADER_HEIGHT = 28
const MID_PRICE_HEIGHT = 36

interface OrderBookProps {
  /** 容器宽度，默认 400px */
  width?: number
  /** 容器高度，默认 800px */
  height?: number
}

export function OrderBook({ width = 400, height = 800 }: OrderBookProps) {
  // 选择器订阅：只在 connectionState 或 snapshot 变化时重渲染
  const connectionState = useOrderBookStore((s) => s.connectionState)
  const hasData = useOrderBookStore((s) => s.snapshot !== null)

  // 启动 Worker（组件挂载时连接币安，卸载时断开）
  useOrderBook()

  // 计算买卖盘各自的高度：(总高度 - 固定区域) ÷ 2
  const panelHeight =
    (height - HEADER_HEIGHT - COLUMN_HEADER_HEIGHT - MID_PRICE_HEIGHT) / 2

  return (
    <div className="orderbook" style={{ width, height }}>
      {/* 标题栏：交易对名称 + 连接状态 + 聚合精度下拉框 */}
      <OrderBookHeader />

      {/* 列标题：价格 | 数量 | 累计 */}
      <div className="column-headers">
        <span>价格</span>
        <span>数量</span>
        <span>成交额</span>
      </div>

      {/* 条件渲染：加载中 / 错误 / 正常数据 */}
      {!hasData && connectionState !== 'error' ? (
        // 还没收到数据且未出错 → 显示加载动画
        <div className="orderbook-loading">
          <div className="spinner" />
          <span>连接币安数据源...</span>
        </div>
      ) : connectionState === 'error' && !hasData ? (
        // 连接出错且没有数据 → 显示错误提示
        <div className="orderbook-loading">
          <span className="error-text">连接失败，请检查网络</span>
        </div>
      ) : (
        // 正常状态 → 显示卖盘 + 中间价 + 买盘
        <>
          <AsksPanel height={panelHeight} width={width} />
          <MidPrice />
          <BidsPanel height={panelHeight} width={width} />
        </>
      )}
    </div>
  )
}
