/**
 * 全局常量 — 集中管理可配置的系统参数
 *
 * 所有"魔法数字"都在这里定义，方便统一调整。
 * 其他文件通过 import 引用这些常量，避免到处写硬编码值。
 */

import type { AggregationTick } from '../types/orderbook'

/** 默认交易对 — 系统启动时显示的币种 */
export const DEFAULT_SYMBOL = 'BTCUSDT'

/**
 * REST 快照请求的档位数
 *
 * 币安 API 最大支持 5000 档。取越多数据，本地引擎越完整，
 * 但也会增加网络传输量和引擎的初始化时间。
 * 5000 是推荐值，确保大多数价格变动都在本地覆盖范围内。
 */
export const DEFAULT_DEPTH_LIMIT = 5000

/** 每侧默认显示的档位数（可通过 SET_MAX_LEVELS 调整） */
export const DEFAULT_MAX_LEVELS = 50

/**
 * 聚合精度选项
 *
 * 用户可以在这些精度之间切换：
 *   0.01  → 精确到分（默认，最精细）
 *   0.1   → 精确到角
 *   1     → 精确到元
 *   10    → 10 元一档
 *   50    → 50 元一档
 *   100   → 100 元一档（最粗，适合查看大趋势）
 */
export const AGGREGATION_OPTIONS: AggregationTick[] = [0.01, 0.1, 1, 10, 50, 100]

/**
 * 虚拟列表每行高度（像素）
 *
 * react-window 要求所有行高相同（FixedSizeList 模式）。
 * 24px 是订单薄的标准行高：紧凑但可读。
 */
export const ROW_HEIGHT = 24

/**
 * 虚拟列表预渲染行数
 *
 * react-window 在可视区域之外额外渲染的行数。
 * 10 行意味着上下各多渲染 10 行，滚动时减少空白闪烁。
 * 值越大滚动越流畅，但内存占用越多。10 是个好平衡点。
 */
export const OVERSCAN_COUNT = 10
