import { describe, it, expect } from 'vitest'
import { formatPrice, formatQuantity, formatVolume } from '../format'

// ─── formatPrice ────────────────────────────────────────────────────────────

describe('formatPrice', () => {
  describe('>= 100 → 2 位小数', () => {
    it('整数价格', () => {
      expect(formatPrice(100000)).toBe('100000.00')
    })
    it('BTC 典型价格', () => {
      expect(formatPrice(98765.43)).toBe('98765.43')
    })
    it('精确到边界值 100', () => {
      expect(formatPrice(100)).toBe('100.00')
    })
    it('三位小数被截断', () => {
      expect(formatPrice(250.567)).toBe('250.57')
    })
  })

  describe('>= 1 且 < 100 → 4 位小数', () => {
    it('典型中等价位', () => {
      expect(formatPrice(1.2345)).toBe('1.2345')
    })
    it('精确到边界值 1', () => {
      expect(formatPrice(1)).toBe('1.0000')
    })
    it('5 位小数被截断', () => {
      expect(formatPrice(3.14159)).toBe('3.1416')
    })
    it('99.999 仍属于此区间', () => {
      expect(formatPrice(99.999)).toBe('99.9990')
    })
  })

  describe('< 1 → 6 位小数', () => {
    it('低价 meme 币', () => {
      expect(formatPrice(0.005432)).toBe('0.005432')
    })
    it('极小价格', () => {
      expect(formatPrice(0.000001)).toBe('0.000001')
    })
    it('7 位小数被截断', () => {
      expect(formatPrice(0.1234567)).toBe('0.123457')
    })
  })
})

// ─── formatQuantity ──────────────────────────────────────────────────────────

describe('formatQuantity', () => {
  describe('>= 1000 → 3 位小数', () => {
    it('大额整数', () => {
      expect(formatQuantity(1500)).toBe('1500.000')
    })
    it('精确到边界值 1000', () => {
      expect(formatQuantity(1000)).toBe('1000.000')
    })
    it('4 位小数被截断', () => {
      expect(formatQuantity(2000.1234)).toBe('2000.123')
    })
  })

  describe('>= 1 且 < 1000 → 5 位小数', () => {
    it('典型 BTC 数量', () => {
      expect(formatQuantity(1.23456)).toBe('1.23456')
    })
    it('精确到边界值 1', () => {
      expect(formatQuantity(1)).toBe('1.00000')
    })
    it('6 位小数被截断', () => {
      expect(formatQuantity(5.123456)).toBe('5.12346')
    })
    it('999.999 仍属于此区间', () => {
      expect(formatQuantity(999.999)).toBe('999.99900')
    })
  })

  describe('< 1 → 6 位小数', () => {
    it('小额订单', () => {
      expect(formatQuantity(0.05)).toBe('0.050000')
    })
    it('极小数量', () => {
      expect(formatQuantity(0.000001)).toBe('0.000001')
    })
    it('7 位小数被截断', () => {
      expect(formatQuantity(0.1234567)).toBe('0.123457')
    })
  })
})

// ─── formatVolume ─────────────────────────────────────────────────────────────

describe('formatVolume', () => {
  describe('>= 1,000,000 → M 缩写', () => {
    it('整数百万', () => {
      expect(formatVolume(1_000_000)).toBe('1.00M')
    })
    it('2.5M', () => {
      expect(formatVolume(2_500_000)).toBe('2.50M')
    })
    it('精度保留两位', () => {
      expect(formatVolume(1_234_567)).toBe('1.23M')
    })
  })

  describe('>= 1,000 且 < 1,000,000 → K 缩写', () => {
    it('整数千', () => {
      expect(formatVolume(1_000)).toBe('1.00K')
    })
    it('典型档位成交额', () => {
      expect(formatVolume(12_345)).toBe('12.35K')
    })
    it('999999 → K 缩写', () => {
      expect(formatVolume(999_999)).toBe('1000.00K')
    })
  })

  describe('< 1,000 → 2 位小数原值', () => {
    it('整百金额', () => {
      expect(formatVolume(500)).toBe('500.00')
    })
    it('带小数', () => {
      expect(formatVolume(131.05)).toBe('131.05')
    })
    it('小额订单', () => {
      expect(formatVolume(0.5)).toBe('0.50')
    })
  })
})
