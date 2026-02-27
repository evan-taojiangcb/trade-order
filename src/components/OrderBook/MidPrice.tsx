/**
 * MidPrice — 中间价显示组件
 *
 * 位于卖盘和买盘之间，显示：
 *   左侧：中间价 + 方向箭头（↑ 上涨 / ↓ 下跌）
 *   右侧：价差（spread）金额和百分比
 *
 * 中间价计算：
 *   midPrice = (bestAsk + bestBid) / 2
 *   即最优卖价和最优买价的平均值，代表当前市场的"公允价格"。
 *
 * 方向判断：
 *   将当前中间价与上一次的中间价对比：
 *   - 上涨 → 绿色 + ↑（mid-price-up）
 *   - 下跌 → 红色 + ↓（mid-price-down）
 *   - 不变 → 白色，无箭头（mid-price-neutral）
 *
 * 价差（spread）：
 *   spread = bestAsk - bestBid
 *   买一和卖一之间的差距，越小说明市场流动性越好。
 *   spreadPercent = (spread / midPrice) * 100
 *
 * 技术细节：
 *   - useRef 保存上一次中间价（不触发额外渲染）
 *   - useEffect 在每次渲染后更新 ref（没有依赖数组 = 每次渲染都执行）
 *   - memo 包裹，只在 bestAsk/bestBid/spread/spreadPercent 变化时重渲染
 */

import { memo, useRef, useEffect } from 'react'
import { useOrderBookStore } from '../../store/orderbook-store'
import { formatPrice } from '../../utils/format'

export const MidPrice = memo(function MidPrice() {
  // 分别订阅四个字段
  const bestAsk = useOrderBookStore((s) => s.snapshot?.bestAsk ?? 0)
  const bestBid = useOrderBookStore((s) => s.snapshot?.bestBid ?? 0)
  const spread = useOrderBookStore((s) => s.snapshot?.spread ?? 0)
  const spreadPercent = useOrderBookStore((s) => s.snapshot?.spreadPercent ?? 0)

  // 计算中间价：(最优卖价 + 最优买价) / 2
  const midPrice = bestAsk > 0 && bestBid > 0 ? (bestAsk + bestBid) / 2 : 0

  // 保存上一次中间价用于判断方向
  const prevMidRef = useRef(midPrice)
  const direction =
    midPrice > prevMidRef.current
      ? 'up'       // 上涨
      : midPrice < prevMidRef.current
        ? 'down'   // 下跌
        : 'neutral' // 不变

  // 每次渲染后更新 ref（无依赖数组 = 每次渲染都执行）
  useEffect(() => {
    prevMidRef.current = midPrice
  })

  return (
    <div className="mid-price-bar">
      {/* 中间价 + 方向箭头 */}
      <span className={`mid-price-value mid-price-${direction}`}>
        {midPrice > 0 ? formatPrice(midPrice) : '--'}
        {direction === 'up' && ' ↑'}
        {direction === 'down' && ' ↓'}
      </span>
      {/* 价差信息 */}
      <span className="spread-info">
        价差: {spread > 0 ? formatPrice(spread) : '--'} (
        {spreadPercent > 0 ? spreadPercent.toFixed(3) : '0.000'}%)
      </span>
    </div>
  )
})
