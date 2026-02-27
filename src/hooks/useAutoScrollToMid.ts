/**
 * useAutoScrollToMid — 卖盘自动滚动到底部的 hook
 *
 * 订单薄的卖盘（asks）需要"倒着显示"：
 *   - 数据是升序排列（最低价在前）
 *   - 但视觉上最低价要在底部（靠近中间价）
 *
 * 实现方式：
 *   1. AsksPanel 的渲染用反转索引（index → length-1-index）
 *   2. 每次数据更新时，自动滚动到列表底部
 *   3. 这样最低卖价总是出现在视窗最下方，紧挨中间价
 *
 * react-window v2 API：
 *   - useListRef(initialValue) 获取列表的命令式引用
 *   - listRef.current.scrollToRow({ index, align }) 滚动到指定行
 *   - align: 'end' 表示把目标行对齐到视窗底部
 */

import { useEffect, useRef, type RefObject } from 'react'
import type { ListImperativeAPI } from 'react-window'

export function useAutoScrollToMid(
  listRef: RefObject<ListImperativeAPI | null>,
  itemCount: number,
  side: 'asks' | 'bids',
): void {
  /** 是否是首次渲染（用于区分初始滚动和后续更新） */
  const isFirstRender = useRef(true)

  useEffect(() => {
    if (!listRef.current || itemCount === 0) return

    if (side === 'asks') {
      if (isFirstRender.current) {
        isFirstRender.current = false
      }
      // 滚动到最后一行（视觉上是最低卖价，即最靠近中间价的位置）
      listRef.current.scrollToRow({ index: itemCount - 1, align: 'end' })
    }
  }, [listRef, itemCount, side])
}
