/**
 * usePriceFlash — 价格变化闪烁效果 hook
 *
 * 当某个价位的挂单数量发生变化时，给该行添加一个短暂的颜色闪烁：
 *   - 数量增加 → 绿色闪烁（flash-up）
 *   - 数量减少 → 红色闪烁（flash-down）
 *   - 300ms 后恢复正常
 *
 * 工作原理：
 *   1. useRef 保存上一次的数量值
 *   2. useEffect 检测到数量变化时：
 *      - 对比新旧值 → 设置 flash CSS 类名
 *      - setTimeout 300ms → 清除类名
 *   3. 返回当前的 CSS 类名给组件使用
 *
 * 使用方式：
 *   ```tsx
 *   const flash = usePriceFlash(quantity)
 *   <div className={`order-row ${flash}`}>
 *   // flash 为 'flash-up' | 'flash-down' | ''
 *   ```
 *
 * CSS 配合（在 OrderBook.css 中定义）：
 *   .flash-up   { animation: flashGreen 300ms }  — 绿色闪一下
 *   .flash-down { animation: flashRed 300ms }    — 红色闪一下
 */

import { useEffect, useRef, useState } from 'react'

export function usePriceFlash(currentQty: number): string {
  /** 保存上一次的数量值（ref 不触发重渲染） */
  const prevQtyRef = useRef(currentQty)
  /** 当前闪烁的 CSS 类名 */
  const [flash, setFlash] = useState<'flash-up' | 'flash-down' | ''>('')

  useEffect(() => {
    if (currentQty !== prevQtyRef.current) {
      // 数量变化了 → 判断方向并设置闪烁
      setFlash(currentQty > prevQtyRef.current ? 'flash-up' : 'flash-down')
      // 300ms 后清除闪烁效果
      const timer = setTimeout(() => setFlash(''), 300)
      prevQtyRef.current = currentQty  // 更新记录
      return () => clearTimeout(timer) // 清理：防止组件卸载后 setState
    }
  }, [currentQty])

  return flash
}
