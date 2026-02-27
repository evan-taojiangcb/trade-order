/**
 * OrderRow — 订单薄单行组件
 *
 * 每一行显示一个价位的信息：
 *   [深度条背景]  价格  数量  累计
 *
 * 深度条（Depth Bar）：
 *   背景中有一个从右往左延伸的半透明色条，宽度 = (该行累计量 / 最大累计量) × 100%
 *   视觉上表示"这个价位积累了多少挂单"，条越长说明这个价位的支撑/压力越强。
 *   - 卖盘：红色半透明条（--ask-bar）
 *   - 买盘：绿色半透明条（--bid-bar）
 *
 * 闪烁效果：
 *   当该价位的数量发生变化时，通过 usePriceFlash hook 添加 flash CSS 类：
 *   - 数量增加 → flash-up（绿色闪烁）
 *   - 数量减少 → flash-down（红色闪烁）
 *   这让用户能直观看到哪些价位正在被交易。
 *
 * memo 优化：
 *   React.memo 确保 props 不变时不重渲染。
 *   在订单薄中，大多数行在每次更新时都是不变的（只有少数价位有变动），
 *   所以 memo 能避免大量不必要的渲染，这是性能的关键。
 */

import { memo } from 'react'
import { formatPrice, formatQuantity } from '../../utils/format'

interface OrderRowProps {
  price: number    // 价格
  quantity: number // 该价位的挂单数量
  total: number    // 从最优价到该价位的累计数量
  maxTotal: number // 所有档位中的最大累计值（用于计算深度条百分比）
  side: 'ask' | 'bid'  // 卖盘/买盘
}

export const OrderRow = memo(function OrderRow({
  price,
  quantity,
  total,
  maxTotal,
  side,
}: OrderRowProps) {
  // 深度条宽度百分比：该行累计量占最大累计量的比例
  const depthPercent = maxTotal > 0 ? (total / maxTotal) * 100 : 0
  const isAsk = side === 'ask'

  return (
    <div className="order-row">
      {/* 深度条 — 绝对定位的背景色条，从右侧延伸 */}
      <div
        className="depth-bar"
        style={{
          width: `${depthPercent}%`,
          backgroundColor: isAsk
            ? 'var(--ask-bar)'   // 卖盘：红色半透明
            : 'var(--bid-bar)',  // 买盘：绿色半透明
        }}
      />
      {/* 价格 — 卖盘红色，买盘绿色 */}
      <span
        className="order-price"
        style={{ color: isAsk ? 'var(--ask-color)' : 'var(--bid-color)' }}
      >
        {formatPrice(price)}
      </span>
      {/* 数量 — 该价位的挂单数量 */}
      <span className="order-quantity">{formatQuantity(quantity)}</span>
      {/* 累计 — 从最优价到该价位的总量 */}
      <span className="order-total">{formatQuantity(total)}</span>
    </div>
  )
})
