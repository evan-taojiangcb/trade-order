import { useMemo, memo, useRef, useState, useCallback, type CSSProperties, type ReactElement } from 'react'
import { List, useListRef } from 'react-window'
import { useOrderBookStore } from '../../store/orderbook-store'
import { useAutoScrollToMid } from '../../hooks/useAutoScrollToMid'
import { OrderRow } from './OrderRow'
import { ROW_HEIGHT, OVERSCAN_COUNT } from '../../utils/constants'
import { formatPrice, formatQuantity, formatVolume } from '../../utils/format'
import type { PriceLevel } from '../../types/orderbook'

interface AskRowExtraProps {
  levels: PriceLevel[]
  maxTotal: number
  onHover: (idx: number | null) => void
  hoveredDataIndex: number | null
}

function AskRowComponent({
  index,
  style,
  levels,
  maxTotal,
  onHover,
  hoveredDataIndex,
}: {
  index: number
  style: CSSProperties
  ariaAttributes: {
    'aria-posinset': number
    'aria-setsize': number
    role: 'listitem'
  }
} & AskRowExtraProps): ReactElement | null {
  // 卖盘反转：列表顶部 = 最高卖价（data 末尾），底部 = 最优卖价（data 开头）
  const dataIndex = levels.length - 1 - index
  const level = levels[dataIndex]
  if (!level) return null

  // 从最优价（dataIndex=0）到 hoveredDataIndex 之间的行都高亮
  const isSelected = hoveredDataIndex !== null && dataIndex <= hoveredDataIndex

  return (
    <div
      style={style}
      onMouseEnter={() => onHover(dataIndex)}
      onMouseLeave={() => onHover(null)}
    >
      <OrderRow
        price={level.price}
        quantity={level.quantity}
        total={level.total}
        volume={level.volume}
        maxTotal={maxTotal}
        side="ask"
        isSelected={isSelected}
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
  const asks = useOrderBookStore((s) => s.snapshot?.asks ?? [])
  const maxTotal = useOrderBookStore((s) => s.snapshot?.maxTotal ?? 1)

  const listRef = useListRef(null!)
  useAutoScrollToMid(listRef, asks.length, 'asks')

  // 存 index 而非 level 对象：tooltip 渲染时从最新 asks[] 取，保证实时
  const [hoveredDataIndex, setHoveredDataIndex] = useState<number | null>(null)
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 })
  const panelRef = useRef<HTMLDivElement>(null)

  const handleHover = useCallback((idx: number | null) => {
    setHoveredDataIndex(idx)
  }, [])

  function handleMouseMove(e: React.MouseEvent) {
    if (!panelRef.current) return
    const rect = panelRef.current.getBoundingClientRect()
    // tooltip 显示在 panel 右侧
    setTooltipPos({ x: rect.right + 8, y: e.clientY })
  }

  const rowProps = useMemo(
    () => ({ levels: asks, maxTotal, onHover: handleHover, hoveredDataIndex }),
    [asks, maxTotal, handleHover, hoveredDataIndex],
  )

  // 每次渲染都从最新 asks 取，实时更新
  const hoveredLevel = hoveredDataIndex !== null ? (asks[hoveredDataIndex] ?? null) : null
  const avgPrice =
    hoveredLevel && hoveredLevel.total > 0
      ? hoveredLevel.totalVolume / hoveredLevel.total
      : 0

  return (
    <div
      ref={panelRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setHoveredDataIndex(null)}
    >
      <List<AskRowExtraProps>
        listRef={listRef}
        style={{ height, width }}
        rowCount={asks.length}
        rowHeight={ROW_HEIGHT}
        rowComponent={AskRowComponent}
        rowProps={rowProps}
        overscanCount={OVERSCAN_COUNT}
      />
      {hoveredLevel && (
        <div
          className="order-tooltip"
          style={{ left: tooltipPos.x, top: tooltipPos.y - 40 }}
        >
          <div className="tooltip-row">
            <span>均价</span>
            <span>≈ {formatPrice(avgPrice)}</span>
          </div>
          <div className="tooltip-row">
            <span>合计 BTC</span>
            <span>{formatQuantity(hoveredLevel.total)}</span>
          </div>
          <div className="tooltip-row">
            <span>合计 USDT</span>
            <span>{formatVolume(hoveredLevel.totalVolume)}</span>
          </div>
        </div>
      )}
    </div>
  )
})
