import { describe, it, expect } from 'vitest'
import { aggregateAsks, aggregateBids } from '../aggregator'

// 辅助：从 [价格, 数量][] 构建 rawMap
function makeMap(entries: [string, number][]): Map<string, number> {
  return new Map(entries)
}

// ─── aggregateAsks ───────────────────────────────────────────────────────────

describe('aggregateAsks', () => {
  // ── 空输入 ──────────────────────────────────────────────────────────────
  it('空 Map 返回空数组', () => {
    expect(aggregateAsks(new Map(), 0.01, 50)).toEqual([])
  })

  // ── tick < 1：整数缩放路径 ────────────────────────────────────────────────
  describe('tick = 0.01（每档精度 1 分钱）', () => {
    it('同一精度内的价格合并数量', () => {
      const map = makeMap([
        ['43200.01', 0.5],
        ['43200.005', 0.3], // ceil(43200.005 * 100) = ceil(4320000.5) = 4320001 → 43200.01
      ])
      const result = aggregateAsks(map, 0.01, 50)
      // 两个价格都落入桶 4320001 → price = 43200.01
      expect(result).toHaveLength(1)
      expect(result[0].price).toBeCloseTo(43200.01, 5)
      expect(result[0].quantity).toBeCloseTo(0.8, 5)
    })

    it('不同桶的价格分开为独立档位', () => {
      const map = makeMap([
        ['43200.00', 1.0],
        ['43200.01', 2.0],
      ])
      const result = aggregateAsks(map, 0.01, 50)
      expect(result).toHaveLength(2)
      expect(result[0].price).toBeCloseTo(43200.00, 5)
      expect(result[1].price).toBeCloseTo(43200.01, 5)
    })

    it('卖盘升序（最优卖价在前）', () => {
      const map = makeMap([
        ['43210.00', 0.5],
        ['43200.00', 0.3],
        ['43205.00', 0.2],
      ])
      const result = aggregateAsks(map, 0.01, 50)
      const prices = result.map((r) => r.price)
      expect(prices[0]).toBeLessThan(prices[1])
      expect(prices[1]).toBeLessThan(prices[2])
    })
  })

  describe('tick = 0.1（每档精度 1 角）', () => {
    it('多个精度内价格合并', () => {
      const map = makeMap([
        ['98200.01', 0.5],  // ceil(98200.01 * 10) = ceil(982000.1) = 982001 → 98200.1
        ['98200.05', 0.3],  // ceil(98200.05 * 10) = ceil(982000.5) = 982001 → 98200.1
        ['98200.10', 1.0],  // ceil(98200.10 * 10) = ceil(982001.0) = 982001 → 98200.1
      ])
      const result = aggregateAsks(map, 0.1, 50)
      expect(result).toHaveLength(1)
      expect(result[0].price).toBeCloseTo(98200.1, 4)
      expect(result[0].quantity).toBeCloseTo(1.8, 5)
    })
  })

  // ── tick >= 1：除法路径（修复前此路径完全损坏）──────────────────────────
  describe('tick = 1', () => {
    it('整数价格落入对应桶', () => {
      const map = makeMap([['43200.00', 1.0]])
      const result = aggregateAsks(map, 1, 50)
      expect(result).toHaveLength(1)
      expect(result[0].price).toBe(43200)
    })

    it('43200.5 → ceil → 桶 43201', () => {
      const map = makeMap([['43200.50', 0.5]])
      const result = aggregateAsks(map, 1, 50)
      expect(result[0].price).toBe(43201)
    })

    it('多个价格在同一 1-USDT 区间内合并', () => {
      const map = makeMap([
        ['43200.10', 0.4],
        ['43200.90', 0.6],
      ])
      const result = aggregateAsks(map, 1, 50)
      expect(result).toHaveLength(1)
      expect(result[0].price).toBe(43201)
      expect(result[0].quantity).toBeCloseTo(1.0, 5)
    })
  })

  describe('tick = 10', () => {
    it('43201~43210 合并为一个 10-USDT 档', () => {
      const map = makeMap([
        ['43201.00', 0.3],
        ['43205.00', 0.5],
        ['43210.00', 0.2],
      ])
      const result = aggregateAsks(map, 10, 50)
      expect(result).toHaveLength(1)
      expect(result[0].price).toBe(43210) // ceil(43210/10)*10 = 4321*10 = 43210
      expect(result[0].quantity).toBeCloseTo(1.0, 5)
    })

    it('43210.01 进入下一个 10-USDT 桶', () => {
      const map = makeMap([
        ['43200.00', 1.0],
        ['43210.01', 0.5],
      ])
      const result = aggregateAsks(map, 10, 50)
      expect(result).toHaveLength(2)
      expect(result[0].price).toBe(43200)
      expect(result[1].price).toBe(43220)
    })

    it('返回价格升序', () => {
      const map = makeMap([
        ['43300.00', 0.1],
        ['43100.00', 0.2],
        ['43200.00', 0.3],
      ])
      const result = aggregateAsks(map, 10, 50)
      for (let i = 1; i < result.length; i++) {
        expect(result[i].price).toBeGreaterThan(result[i - 1].price)
      }
    })
  })

  describe('tick = 50', () => {
    it('43200~43250 合并为一档', () => {
      const map = makeMap([
        ['43201.00', 1.0],
        ['43249.99', 0.5],
      ])
      const result = aggregateAsks(map, 50, 50)
      expect(result).toHaveLength(1)
      expect(result[0].price).toBe(43250)
      expect(result[0].quantity).toBeCloseTo(1.5, 5)
    })
  })

  describe('tick = 100', () => {
    it('43201~43300 合并为一档', () => {
      const map = makeMap([
        ['43250.00', 1.0],
        ['43100.00', 0.5],
      ])
      const result = aggregateAsks(map, 100, 50)
      expect(result).toHaveLength(2)
      expect(result[0].price).toBe(43100)
      expect(result[1].price).toBe(43300)
    })
  })

  // ── maxLevels 限制 ────────────────────────────────────────────────────────
  describe('maxLevels', () => {
    it('结果档位数不超过 maxLevels', () => {
      const entries: [string, number][] = Array.from({ length: 20 }, (_, i) => [
        `${43200 + i}.00`,
        1.0,
      ])
      const result = aggregateAsks(makeMap(entries), 1, 5)
      expect(result).toHaveLength(5)
    })

    it('maxLevels = 0 返回空数组', () => {
      const map = makeMap([['43200.00', 1.0]])
      expect(aggregateAsks(map, 0.01, 0)).toEqual([])
    })
  })

  // ── 累计量与成交额 ────────────────────────────────────────────────────────
  describe('累计字段', () => {
    it('total 是从最优价到当前档的数量累计', () => {
      const map = makeMap([
        ['100.00', 2.0],
        ['101.00', 3.0],
        ['102.00', 5.0],
      ])
      const result = aggregateAsks(map, 1, 50)
      expect(result[0].total).toBeCloseTo(2.0, 5)
      expect(result[1].total).toBeCloseTo(5.0, 5)
      expect(result[2].total).toBeCloseTo(10.0, 5)
    })

    it('volume = price × quantity', () => {
      const map = makeMap([['100.00', 2.0]])
      const result = aggregateAsks(map, 1, 50)
      expect(result[0].volume).toBeCloseTo(200.0, 5)
    })

    it('totalVolume 是累计 USDT 成交额', () => {
      const map = makeMap([
        ['100.00', 2.0],  // volume = 200
        ['101.00', 3.0],  // volume = 303
      ])
      const result = aggregateAsks(map, 1, 50)
      expect(result[0].totalVolume).toBeCloseTo(200, 5)
      expect(result[1].totalVolume).toBeCloseTo(503, 5)
    })
  })
})

// ─── aggregateBids ───────────────────────────────────────────────────────────

describe('aggregateBids', () => {
  it('空 Map 返回空数组', () => {
    expect(aggregateBids(new Map(), 0.01, 50)).toEqual([])
  })

  it('买盘降序（最优买价在前）', () => {
    const map = makeMap([
      ['43100.00', 0.5],
      ['43200.00', 0.3],
      ['43150.00', 0.2],
    ])
    const result = aggregateBids(map, 0.01, 50)
    const prices = result.map((r) => r.price)
    expect(prices[0]).toBeGreaterThan(prices[1])
    expect(prices[1]).toBeGreaterThan(prices[2])
  })

  describe('tick < 1 → floor 向下取整', () => {
    it('98100.99 → floor → 桶 981009 → 98100.9', () => {
      const map = makeMap([['98100.99', 1.0]])
      const result = aggregateBids(map, 0.1, 50)
      expect(result[0].price).toBeCloseTo(98100.9, 4)
    })

    it('同一桶内的买价合并', () => {
      const map = makeMap([
        ['98100.91', 0.4],
        ['98100.99', 0.6],
      ])
      const result = aggregateBids(map, 0.1, 50)
      expect(result).toHaveLength(1)
      expect(result[0].quantity).toBeCloseTo(1.0, 5)
    })
  })

  describe('tick >= 1 → 除法路径', () => {
    it('tick = 10：43209 → floor(43209/10)=4320 → 43200', () => {
      const map = makeMap([['43209.00', 1.0]])
      const result = aggregateBids(map, 10, 50)
      expect(result[0].price).toBe(43200)
    })

    it('tick = 10：43210 → floor(43210/10)=4321 → 43210', () => {
      const map = makeMap([['43210.00', 1.0]])
      const result = aggregateBids(map, 10, 50)
      expect(result[0].price).toBe(43210)
    })

    it('tick = 100 时多档合并正确', () => {
      const map = makeMap([
        ['43250.00', 1.0],
        ['43199.99', 0.5],
      ])
      const result = aggregateBids(map, 100, 50)
      expect(result).toHaveLength(2)
      // 降序：最高买价在前
      expect(result[0].price).toBeGreaterThan(result[1].price)
      expect(result[0].price).toBe(43200)
      expect(result[1].price).toBe(43100)
    })

    it('tick = 1：整数价格直接落入自身桶', () => {
      const map = makeMap([['43200.00', 2.0]])
      const result = aggregateBids(map, 1, 50)
      expect(result[0].price).toBe(43200)
    })

    it('tick = 1：43200.7 → floor → 43200', () => {
      const map = makeMap([['43200.70', 1.0]])
      const result = aggregateBids(map, 1, 50)
      expect(result[0].price).toBe(43200)
    })
  })

  describe('买卖盘边界不重叠', () => {
    it('Ask ceil 确保不低于原价，Bid floor 确保不高于原价', () => {
      const price = '43200.50'
      const askResult = aggregateAsks(makeMap([[price, 1.0]]), 1, 50)
      const bidResult = aggregateBids(makeMap([[price, 1.0]]), 1, 50)
      // ask 向上取整，bid 向下取整
      expect(askResult[0].price).toBeGreaterThanOrEqual(43200.5)
      expect(bidResult[0].price).toBeLessThanOrEqual(43200.5)
    })
  })

  describe('累计字段', () => {
    it('total 从最优买价往外累加', () => {
      const map = makeMap([
        ['43200.00', 1.0], // 最优买价
        ['43190.00', 2.0],
        ['43180.00', 3.0],
      ])
      const result = aggregateBids(map, 1, 50)
      // 降序：43200, 43190, 43180
      expect(result[0].total).toBeCloseTo(1.0, 5)
      expect(result[1].total).toBeCloseTo(3.0, 5)
      expect(result[2].total).toBeCloseTo(6.0, 5)
    })
  })
})
