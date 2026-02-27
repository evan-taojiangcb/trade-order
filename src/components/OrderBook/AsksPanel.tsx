/**
 * AsksPanel — 卖盘虚拟列表组件
 *
 * 显示所有卖出挂单（asks），使用 react-window v2 实现虚拟滚动。
 *
 * 核心难点 — 反转显示：
 *   订单薄中卖盘需要"倒着显示"：
 *   - 数据顺序：价格从低到高（最优卖价在第一个）
 *   - 视觉顺序：价格从高到低（最优卖价在底部，靠近中间价）
 *
 *   实现方式：反转索引
 *     react-window 给的 index: 0, 1, 2, 3, ... (从上到下)
 *     我们映射成 dataIndex: length-1, length-2, ... (从下到上)
 *     这样列表顶部显示最高卖价，底部显示最低卖价（最优价）
 *
 * react-window v2 API 说明：
 *   - List<ExtraProps>：泛型参数指定额外传给行组件的 props 类型
 *   - rowComponent：行渲染组件（不是 v1 的 children 函数）
 *   - rowProps：传给每行的额外数据（通过 useMemo 缓存避免重复创建）
 *   - listRef：通过 useListRef() 获取，用于命令式滚动控制
 *   - overscanCount：视口外预渲染行数，减少滚动时的空白
 *
 * 性能优化：
 *   - memo 包裹整个组件
 *   - useMemo 缓存 rowProps，只在 asks/maxTotal 变化时重建
 *   - useAutoScrollToMid 保持最优卖价始终可见
 */

import { useMemo, memo, type CSSProperties, type ReactElement } from 'react'
import { List, useListRef } from 'react-window'
import { useOrderBookStore } from '../../store/orderbook-store'
import { useAutoScrollToMid } from '../../hooks/useAutoScrollToMid'
import { OrderRow } from './OrderRow'
import { ROW_HEIGHT, OVERSCAN_COUNT } from '../../utils/constants'
import type { PriceLevel } from '../../types/orderbook'

/** 传给行组件的额外 props 类型 */
interface AskRowExtraProps {
  levels: PriceLevel[]  // 完整的卖盘数据数组
  maxTotal: number      // 最大累计值（用于计算深度条宽度）
}

/**
 * 卖盘行渲染组件
 *
 * react-window v2 的 rowComponent 接收：
 *   - index: 行索引（0 = 列表顶部）
 *   - style: 定位样式（由 react-window 计算的 top/height）
 *   - ariaAttributes: 无障碍属性
 *   - ...rowProps: 通过 List 的 rowProps 传入的自定义数据
 *
 * 反转索引逻辑：
 *   dataIndex = levels.length - 1 - index
 *   当 index=0（列表顶部），dataIndex 指向数组最后一个元素（最高卖价）
 *   当 index=最大值（列表底部），dataIndex=0（最低卖价 = 最优价）
 */
function AskRowComponent({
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
} & AskRowExtraProps): ReactElement | null {
  // 反转索引：列表顶部 → 数据末尾（高价），列表底部 → 数据开头（低价/最优价）
  const dataIndex = levels.length - 1 - index
  const level = levels[dataIndex]
  if (!level) return null

  return (
    <div style={style}>
      <OrderRow
        price={level.price}
        quantity={level.quantity}
        total={level.total}
        maxTotal={maxTotal}
        side="ask"
      />
    </div>
  )
}

export const AsksPanel = memo(function AsksPanel({
  height,
  width,
}: {
  height: number
  width: number
}) {
  // 从 store 取卖盘数据（选择器订阅，只在 asks 变化时重渲染）
  const asks = useOrderBookStore((s) => s.snapshot?.asks ?? [])
  const maxTotal = useOrderBookStore((s) => s.snapshot?.maxTotal ?? 1)

  // 获取列表命令式引用（用于 useAutoScrollToMid 自动滚动到底部）
  const listRef = useListRef(null!)

  // 每次数据更新后，自动滚动到底部（让最优卖价始终可见）
  useAutoScrollToMid(listRef, asks.length, 'asks')

  // 缓存行 props，避免每次渲染都创建新对象导致所有行重渲染
  const rowProps = useMemo(
    () => ({ levels: asks, maxTotal }),
    [asks, maxTotal],
  )

  return (
    <List<AskRowExtraProps>
      listRef={listRef}
      style={{ height, width }}
      rowCount={asks.length}
      rowHeight={ROW_HEIGHT}
      rowComponent={AskRowComponent}
      rowProps={rowProps}
      overscanCount={OVERSCAN_COUNT}
    />
  )
})
