import { describe, it, expect, beforeEach } from 'vitest'
import { OrderBookEngine } from '../orderbook-engine'
import type { BinanceDepthSnapshot, BinanceDepthUpdate } from '../../types/binance'

// ─── 测试辅助工厂函数 ────────────────────────────────────────────────────────

function makeSnapshot(
  lastUpdateId: number,
  asks: [string, string][],
  bids: [string, string][],
): BinanceDepthSnapshot {
  return { lastUpdateId, asks, bids }
}

function makeUpdate(
  U: number,
  u: number,
  asks: [string, string][] = [],
  bids: [string, string][] = [],
): BinanceDepthUpdate {
  return { e: 'depthUpdate', E: Date.now(), s: 'BTCUSDT', U, u, a: asks, b: bids }
}

// ─── initFromSnapshot ────────────────────────────────────────────────────────

describe('OrderBookEngine.initFromSnapshot', () => {
  let engine: OrderBookEngine

  beforeEach(() => {
    engine = new OrderBookEngine()
  })

  it('初始化后 initialized = true', () => {
    engine.initFromSnapshot(makeSnapshot(100, [], []))
    expect(engine.initialized).toBe(true)
  })

  it('记录 lastUpdateId', () => {
    engine.initFromSnapshot(makeSnapshot(999, [], []))
    expect(engine.lastUpdateId).toBe(999)
  })

  it('加载快照后快照数据可以在 getSnapshot 中读到', () => {
    const snapshot = makeSnapshot(100, [['43200.00', '1.5']], [['43190.00', '2.0']])
    engine.initFromSnapshot(snapshot)
    const result = engine.getSnapshot(0.01, 50)
    expect(result.asks[0].price).toBeCloseTo(43200, 2)
    expect(result.asks[0].quantity).toBeCloseTo(1.5, 5)
    expect(result.bids[0].price).toBeCloseTo(43190, 2)
    expect(result.bids[0].quantity).toBeCloseTo(2.0, 5)
  })

  it('数量为 "0" 的价位不加载', () => {
    const snapshot = makeSnapshot(
      100,
      [
        ['43200.00', '1.0'],
        ['43210.00', '0'],   // 应该被跳过
      ],
      [],
    )
    engine.initFromSnapshot(snapshot)
    const result = engine.getSnapshot(0.01, 50)
    expect(result.asks).toHaveLength(1)
    expect(result.asks[0].price).toBeCloseTo(43200, 2)
  })

  it('重新初始化时清除旧数据', () => {
    engine.initFromSnapshot(makeSnapshot(100, [['43200.00', '1.0']], []))
    engine.initFromSnapshot(makeSnapshot(200, [['44000.00', '2.0']], []))
    const result = engine.getSnapshot(1, 50)
    expect(result.asks).toHaveLength(1)
    expect(result.asks[0].price).toBe(44000)
  })
})

// ─── applyUpdate ─────────────────────────────────────────────────────────────

describe('OrderBookEngine.applyUpdate', () => {
  let engine: OrderBookEngine

  beforeEach(() => {
    engine = new OrderBookEngine()
    // lastUpdateId = 100
    engine.initFromSnapshot(makeSnapshot(100, [['43200.00', '1.0']], [['43190.00', '2.0']]))
  })

  describe('返回值语义', () => {
    it("结束序列号 <= lastUpdateId → 'stale'", () => {
      expect(engine.applyUpdate(makeUpdate(90, 100))).toBe('stale')
    })

    it("u = lastUpdateId 时也是 'stale'", () => {
      expect(engine.applyUpdate(makeUpdate(95, 100))).toBe('stale')
    })

    it("起始序列号 > lastUpdateId + 1 → 'gap'", () => {
      // lastUpdateId=100，U=102 表示跳过了 101
      expect(engine.applyUpdate(makeUpdate(102, 105))).toBe('gap')
    })

    it("连续更新 → 'ok'", () => {
      expect(engine.applyUpdate(makeUpdate(101, 105))).toBe('ok')
    })

    it("U = lastUpdateId（有重叠）→ 'ok'，只要 u > lastUpdateId", () => {
      expect(engine.applyUpdate(makeUpdate(100, 105))).toBe('ok')
    })
  })

  describe('更新数据写入', () => {
    it('新价位写入 ask', () => {
      engine.applyUpdate(makeUpdate(101, 102, [['43300.00', '0.5']], []))
      const result = engine.getSnapshot(0.01, 50)
      const p = result.asks.find((a) => Math.abs(a.price - 43300) < 0.01)
      expect(p).toBeDefined()
      expect(p!.quantity).toBeCloseTo(0.5, 5)
    })

    it('覆盖已有价位的数量', () => {
      engine.applyUpdate(makeUpdate(101, 102, [['43200.00', '9.9']], []))
      const result = engine.getSnapshot(0.01, 50)
      const p = result.asks.find((a) => Math.abs(a.price - 43200) < 0.01)
      expect(p!.quantity).toBeCloseTo(9.9, 5)
    })

    it('数量 "0" 删除该价位', () => {
      engine.applyUpdate(makeUpdate(101, 102, [['43200.00', '0']], []))
      const result = engine.getSnapshot(0.01, 50)
      const p = result.asks.find((a) => Math.abs(a.price - 43200) < 0.01)
      expect(p).toBeUndefined()
    })

    it('买盘更新同样生效', () => {
      engine.applyUpdate(makeUpdate(101, 102, [], [['43100.00', '5.0']]))
      const result = engine.getSnapshot(0.01, 50)
      const p = result.bids.find((b) => Math.abs(b.price - 43100) < 0.01)
      expect(p).toBeDefined()
      expect(p!.quantity).toBeCloseTo(5.0, 5)
    })

    it('更新后 lastUpdateId 推进到 u', () => {
      engine.applyUpdate(makeUpdate(101, 150))
      expect(engine.lastUpdateId).toBe(150)
    })
  })

  describe('连续多次更新', () => {
    it('三次连续更新均成功', () => {
      expect(engine.applyUpdate(makeUpdate(101, 110))).toBe('ok')
      expect(engine.applyUpdate(makeUpdate(111, 120))).toBe('ok')
      expect(engine.applyUpdate(makeUpdate(121, 130))).toBe('ok')
      expect(engine.lastUpdateId).toBe(130)
    })

    it('成功更新后的 stale 消息被正确丢弃', () => {
      engine.applyUpdate(makeUpdate(101, 200))
      expect(engine.applyUpdate(makeUpdate(101, 150))).toBe('stale')
    })
  })
})

// ─── getSnapshot ─────────────────────────────────────────────────────────────

describe('OrderBookEngine.getSnapshot', () => {
  let engine: OrderBookEngine

  beforeEach(() => {
    engine = new OrderBookEngine()
  })

  it('空订单薄时 bestAsk/bestBid/spread 均为 0', () => {
    engine.initFromSnapshot(makeSnapshot(1, [], []))
    const snap = engine.getSnapshot(0.01, 50)
    expect(snap.bestAsk).toBe(0)
    expect(snap.bestBid).toBe(0)
    expect(snap.spread).toBe(0)
    expect(snap.spreadPercent).toBe(0)
  })

  it('bestAsk 是最低卖价', () => {
    engine.initFromSnapshot(
      makeSnapshot(1, [['43200.00', '1'], ['43210.00', '1']], []),
    )
    const snap = engine.getSnapshot(0.01, 50)
    expect(snap.bestAsk).toBeCloseTo(43200, 2)
  })

  it('bestBid 是最高买价', () => {
    engine.initFromSnapshot(
      makeSnapshot(1, [], [['43190.00', '1'], ['43180.00', '1']]),
    )
    const snap = engine.getSnapshot(0.01, 50)
    expect(snap.bestBid).toBeCloseTo(43190, 2)
  })

  it('spread = bestAsk − bestBid', () => {
    engine.initFromSnapshot(
      makeSnapshot(1, [['43200.00', '1']], [['43190.00', '1']]),
    )
    const snap = engine.getSnapshot(0.01, 50)
    expect(snap.spread).toBeCloseTo(10, 2)
  })

  it('spreadPercent = spread / bestAsk * 100', () => {
    engine.initFromSnapshot(
      makeSnapshot(1, [['43200.00', '1']], [['43190.00', '1']]),
    )
    const snap = engine.getSnapshot(0.01, 50)
    expect(snap.spreadPercent).toBeCloseTo((10 / 43200) * 100, 5)
  })

  it('maxTotal = max(最大ask累计量, 最大bid累计量)', () => {
    engine.initFromSnapshot(
      makeSnapshot(
        1,
        [['43200.00', '2'], ['43210.00', '3']],
        [['43190.00', '4'], ['43180.00', '1']],
      ),
    )
    const snap = engine.getSnapshot(0.01, 50)
    // askTotal=5, bidTotal=5 → maxTotal=5
    expect(snap.maxTotal).toBe(5)
  })

  it('sequence 每次调用递增', () => {
    engine.initFromSnapshot(makeSnapshot(1, [['43200.00', '1']], []))
    const s1 = engine.getSnapshot(0.01, 50)
    const s2 = engine.getSnapshot(0.01, 50)
    expect(s2.sequence).toBe(s1.sequence + 1)
  })

  it('maxLevels 限制 asks 和 bids 的档位数', () => {
    const asks: [string, string][] = Array.from({ length: 20 }, (_, i) => [
      `${43200 + i}.00`,
      '1',
    ])
    engine.initFromSnapshot(makeSnapshot(1, asks, []))
    const snap = engine.getSnapshot(0.01, 5)
    expect(snap.asks.length).toBeLessThanOrEqual(5)
  })

  it('timestamp 是近期的时间戳', () => {
    engine.initFromSnapshot(makeSnapshot(1, [], []))
    const before = Date.now()
    const snap = engine.getSnapshot(0.01, 50)
    const after = Date.now()
    expect(snap.timestamp).toBeGreaterThanOrEqual(before)
    expect(snap.timestamp).toBeLessThanOrEqual(after)
  })
})
