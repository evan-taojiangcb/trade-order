import { useMemo, memo, useRef, useState, useCallback, type CSSProperties, type ReactElement } from 'react'
import { List } from 'react-window'
import { useOrderBookStore } from '../../store/orderbook-store'
import { OrderRow } from './OrderRow'
import { ROW_HEIGHT, OVERSCAN_COUNT } from '../../utils/constants'
import { formatPrice, formatQuantity, formatVolume } from '../../utils/format'
import type { PriceLevel } from '../../types/orderbook'

interface BidRowExtraProps {
  levels: PriceLevel[]
  maxTotal: number
  onHover: (idx: number | null) => void
  hoveredDataIndex: number | null
}

function BidRowComponent({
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
} & BidRowExtraProps): ReactElement | null {
  const level = levels[index]
  if (!level) return null

  // 买盘不反转：index=0 = 最优买价，从 0 到 hoveredDataIndex 范围高亮
  const isSelected = hoveredDataIndex !== null && index <= hoveredDataIndex

  return (
    <div
      style={style}
      onMouseEnter={() => onHover(index)}
      onMouseLeave={() => onHover(null)}
    >
      <OrderRow
        price={level.price}
        quantity={level.quantity}
        total={level.total}
        volume={level.volume}
        maxTotal={maxTotal}
        side="bid"
        isSelected={isSelected}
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
  const bids = useOrderBookStore((s) => s.snapshot?.bids ?? [])
  const maxTotal = useOrderBookStore((s) => s.snapshot?.maxTotal ?? 1)

  const [hoveredDataIndex, setHoveredDataIndex] = useState<number | null>(null)
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 })
  const panelRef = useRef<HTMLDivElement>(null)

  const handleHover = useCallback((idx: number | null) => {
    setHoveredDataIndex(idx)
  }, [])

  function handleMouseMove(e: React.MouseEvent) {
    if (!panelRef.current) return
    const rect = panelRef.current.getBoundingClientRect()
    setTooltipPos({ x: rect.right + 8, y: e.clientY })
  }

  const rowProps = useMemo(
    () => ({ levels: bids, maxTotal, onHover: handleHover, hoveredDataIndex }),
    [bids, maxTotal, handleHover, hoveredDataIndex],
  )

  const hoveredLevel = hoveredDataIndex !== null ? (bids[hoveredDataIndex] ?? null) : null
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
      <List<BidRowExtraProps>
        style={{ height, width }}
        rowCount={bids.length}
        rowHeight={ROW_HEIGHT}
        rowComponent={BidRowComponent}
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
