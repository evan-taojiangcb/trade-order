/**
 * OrderRow — 订单薄单行组件
 *
 * 每一行显示一个价位的信息：
 *   [深度条背景]  价格  数量  成交额
 *
 * memo 优化：
 *   React.memo 确保 props 不变时不重渲染。
 *   isSelected 变化时（hover 移动经过）只有该行和边界行重渲染。
 */

import { memo } from 'react'
import { formatPrice, formatQuantity, formatVolume } from '../../utils/format'

interface OrderRowProps {
  price: number
  quantity: number
  total: number        // 累计 BTC（用于深度条）
  volume: number       // 单行成交额 price × quantity（USDT）
  maxTotal: number
  side: 'ask' | 'bid'
  isSelected?: boolean // 是否在当前聚合范围内（hover 到该行或更靠外的行时高亮）
}

export const OrderRow = memo(function OrderRow({
  price,
  quantity,
  total,
  volume,
  maxTotal,
  side,
  isSelected,
}: OrderRowProps) {
  const depthPercent = maxTotal > 0 ? (total / maxTotal) * 100 : 0
  const isAsk = side === 'ask'

  return (
    <div className={`order-row${isSelected ? ' order-row-selected' : ''}`}>
      <div
        className="depth-bar"
        style={{
          width: `${depthPercent}%`,
          backgroundColor: isAsk ? 'var(--ask-bar)' : 'var(--bid-bar)',
        }}
      />
      <span
        className="order-price"
        style={{ color: isAsk ? 'var(--ask-color)' : 'var(--bid-color)' }}
      >
        {formatPrice(price)}
      </span>
      <span className="order-quantity">{formatQuantity(quantity)}</span>
      <span className="order-total">{formatVolume(volume)}</span>
    </div>
  )
})
