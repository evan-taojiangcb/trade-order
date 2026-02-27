/**
 * BidsPanel — 买盘虚拟列表组件
 *
 * 显示所有买入挂单（bids），使用 react-window v2 实现虚拟滚动。
 *
 * 与 AsksPanel 的区别：
 *   - 买盘不需要反转显示（数据本身就是从高到低排列，视觉上也是从高到低）
 *   - 不需要 useAutoScrollToMid（买盘顶部就是最优买价，天然在可视区域内）
 *   - 不需要 listRef（没有滚动控制需求）
 *
 * 买盘视觉顺序：
 *   index 0 → 最高买价（最优买价）← 在顶部，紧挨中间价
 *   index 1 → 次高买价
 *   ...
 *   index N → 最低买价
 *
 * react-window v2 API（同 AsksPanel）：
 *   - List<ExtraProps>：泛型传递额外 props
 *   - rowComponent + rowProps：行组件 + 行数据
 */

import { useMemo, memo, type CSSProperties, type ReactElement } from 'react'
import { List } from 'react-window'
import { useOrderBookStore } from '../../store/orderbook-store'
import { OrderRow } from './OrderRow'
import { ROW_HEIGHT, OVERSCAN_COUNT } from '../../utils/constants'
import type { PriceLevel } from '../../types/orderbook'

/** 传给行组件的额外 props 类型 */
interface BidRowExtraProps {
  levels: PriceLevel[]  // 完整的买盘数据数组
  maxTotal: number      // 最大累计值（用于计算深度条宽度）
}

/**
 * 买盘行渲染组件
 *
 * 与卖盘的区别：直接用 index 取数据，不需要反转
 *   index=0 → levels[0] → 最高买价（最优价，显示在顶部）
 */
function BidRowComponent({
  index,
  style,
  levels,
  maxTotal,
}: {
  index: number
  style: CSSProperties
  ariaAttributes: {
    'aria-posinset': number
    'aria-setsize': number
    role: 'listitem'
  }
} & BidRowExtraProps): ReactElement | null {
  const level = levels[index]  // 直接用 index，不需要反转
  if (!level) return null

  return (
    <div style={style}>
      <OrderRow
        price={level.price}
        quantity={level.quantity}
        total={level.total}
        maxTotal={maxTotal}
        side="bid"
      />
    </div>
  )
}

export const BidsPanel = memo(function BidsPanel({
  height,
  width,
}: {
  height: number
  width: number
}) {
  // 从 store 取买盘数据
  const bids = useOrderBookStore((s) => s.snapshot?.bids ?? [])
  const maxTotal = useOrderBookStore((s) => s.snapshot?.maxTotal ?? 1)

  // 缓存行 props
  const rowProps = useMemo(
    () => ({ levels: bids, maxTotal }),
    [bids, maxTotal],
  )

  return (
    <List<BidRowExtraProps>
      style={{ height, width }}
      rowCount={bids.length}
      rowHeight={ROW_HEIGHT}
      rowComponent={BidRowComponent}
      rowProps={rowProps}
      overscanCount={OVERSCAN_COUNT}
    />
  )
})
