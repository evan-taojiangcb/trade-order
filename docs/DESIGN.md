# CEX 订单薄系统 — 设计文档

## 一、什么是订单薄（Order Book）？

订单薄是交易所的核心数据结构，记录了当前所有**未成交的买卖挂单**。

```
卖盘（Asks）— 卖家想以多少钱卖
─────────────────────────────
价格        数量       累计
98,500.00   0.500     5.200    ← 最贵的卖单（离成交价最远）
98,400.00   1.200     4.700
98,300.00   0.800     3.500
98,200.00   2.700     2.700    ← 最便宜的卖单（最佳卖价 = Best Ask）
═══════════ 中间价 98,150 ═══════════
98,100.00   3.100     3.100    ← 最高的买价（最佳买价 = Best Bid）
98,000.00   1.500     4.600
97,900.00   0.900     5.500
97,800.00   2.000     7.500    ← 最低的买单（离成交价最远）
─────────────────────────────
买盘（Bids）— 买家想以多少钱买
```

**关键概念：**

| 概念 | 解释 |
|------|------|
| **Asks（卖盘）** | 卖家的挂单，按价格**升序**排列。最低价 = 最佳卖价（Best Ask） |
| **Bids（买盘）** | 买家的挂单，按价格**降序**排列。最高价 = 最佳买价（Best Bid） |
| **Spread（价差）** | Best Ask - Best Bid，越小说明流动性越好 |
| **深度（Depth）** | 每个价位的挂单数量，用**深度条**可视化 |
| **累计量（Total）** | 从最佳价格开始，逐级累加的数量总和 |
| **聚合（Aggregation）** | 把相近价格合并到同一档位（如 0.01 → 0.1 → 1 → 10） |

---

## 二、系统整体架构

```
┌─────────────────────────────────────────────────────────────┐
│                      浏览器主线程                             │
│                                                             │
│  ┌──────────┐    ┌──────────────┐    ┌──────────────────┐  │
│  │ Zustand   │◄───│ Worker Bridge │◄───│ WebWorker 线程    │  │
│  │ Store     │    │ (消息桥接)    │    │                  │  │
│  └────┬─────┘    └──────────────┘    │  ┌────────────┐  │  │
│       │                              │  │ 币安 WS     │  │  │
│       ▼                              │  │ 客户端      │  │  │
│  ┌──────────┐                        │  └─────┬──────┘  │  │
│  │ React    │                        │        │         │  │
│  │ 组件树    │                        │        ▼         │  │
│  │          │                        │  ┌────────────┐  │  │
│  │ OrderBook│                        │  │ OrderBook  │  │  │
│  │ ├ Header │                        │  │ Engine     │  │  │
│  │ ├ Asks   │                        │  │ (核心引擎)  │  │  │
│  │ ├ Mid    │                        │  └─────┬──────┘  │  │
│  │ └ Bids   │                        │        │         │  │
│  └──────────┘                        │        ▼         │  │
│       │                              │  ┌────────────┐  │  │
│       ▼                              │  │ Aggregator │  │  │
│  ┌──────────┐                        │  │ (价格聚合)  │  │  │
│  │ Virtual  │                        │  └────────────┘  │  │
│  │ List     │                        │                  │  │
│  │(只渲染可见)│                        └──────────────────┘  │
│  └──────────┘                                              │
└─────────────────────────────────────────────────────────────┘
```

### 为什么需要 WebWorker？

浏览器的**主线程**负责：页面渲染、用户交互、动画。
如果在主线程做大量计算（排序 5000 个价格、聚合、累加），会**阻塞渲染**，导致卡顿。

**WebWorker** 是一个独立线程，可以做所有计算，不影响主线程渲染。
两个线程通过 `postMessage` 通信（发消息 → 收消息）。

---

## 三、数据流详解（从头到尾）

### 第 1 步：连接币安 WebSocket

```
浏览器 WebWorker 线程
        │
        ▼
wss://stream.binance.com:9443/ws/btcusdt@depth@100ms
        │
        ▼
每 100ms 收到一条增量更新：
{
  "e": "depthUpdate",   // 事件类型
  "U": 123456780,       // 本次更新的起始序列号
  "u": 123456789,       // 本次更新的结束序列号
  "b": [                // bids 变化
    ["98100.00", "3.1"],  // 价格 98100，新数量 3.1
    ["98050.00", "0"]     // 价格 98050，数量变 0 = 删除这个价位
  ],
  "a": [                // asks 变化
    ["98200.00", "2.7"]
  ]
}
```

**注意：这只是增量（diff），不是全量数据！**

### 第 2 步：获取 REST 快照 + 同步

币安要求的同步流程（非常重要，顺序不能错）：

```
1. 先开 WebSocket，开始【缓冲】收到的事件（存到数组里，不处理）
2. 发 HTTP 请求获取一次性完整快照（GET /api/v3/depth?symbol=BTCUSDT&limit=5000）
3. 快照返回后：
   - 丢弃 u <= 快照.lastUpdateId 的缓冲事件（太旧了）
   - 第一个有效事件必须满足 U <= lastUpdateId+1（保证无缝衔接）
   - 如果不满足 → 快照和 WS 之间有间隙 → 重新来过
4. 把剩余的缓冲事件应用到引擎
5. 切换为【实时模式】，后续事件直接处理
```

**为什么这么复杂？** 因为 WS 开始的时间和 REST 请求返回的时间有差距，
可能导致 WS 事件和快照之间有"断档"。这个流程确保数据完整连续。

### 第 3 步：OrderBook Engine 维护数据

```
内部数据结构：
  askMap: Map<"98200.00", 2.7>    ← 价格字符串 → 数量
  bidMap: Map<"98100.00", 3.1>    ← 用字符串做 key 避免浮点精度问题

收到增量更新时：
  - qty > 0  → Map.set(price, qty)     写入/更新
  - qty == 0 → Map.delete(price)        删除（该价位没有挂单了）

为什么用 Map？
  - 更新 O(1)：直接 set/delete，不需要遍历数组
  - 排序只在生成快照时做（每秒最多 60 次）
  - 5000 个价格排序 < 1ms
```

### 第 4 步：16ms 合并 + 发射快照

```
WS 事件可能 100ms 来一次，但我们不需要每次都通知主线程。

合并策略：
  收到更新 → 标记 pendingUpdate = true → 启动 16ms 定时器
  16ms 后 → 生成快照 → postMessage 给主线程
  期间如果又来了更新 → 只标记 pending，不启动新定时器

这样：
  - 最多每秒发 60 次快照（= 60fps 渲染节奏）
  - 多个 WS 事件合并成一次快照
```

### 第 5 步：Zustand Store 接收快照

```typescript
// worker-bridge.ts — 主线程这边
worker.onmessage = (event) => {
  if (event.data.type === 'ORDERBOOK_UPDATE') {
    store.setSnapshot(event.data.payload)  // 写入 Zustand
  }
}

// Zustand 的好处：组件可以只订阅自己需要的数据切片
// AsksPanel 只订阅 snapshot.asks  → asks 没变就不重新渲染
// BidsPanel 只订阅 snapshot.bids  → bids 没变就不重新渲染
// MidPrice  只订阅 bestAsk/bestBid → 互不干扰
```

### 第 6 步：React 虚拟列表渲染

```
普通方式：10 万行 = 10 万个 DOM 元素 → 内存爆炸、渲染卡死
虚拟列表：只渲染【视口内可见的行】（约 30-50 个 DOM 元素）

react-window 工作原理：
  ┌─────────────────┐
  │  不可见（回收）    │ index 0-10
  ├─────────────────┤
  │  ██████████████  │ index 11  ← 视口顶部
  │  ██████████████  │ index 12
  │  ██████████████  │ index 13
  │  ██████████████  │ index 14  ← 视口底部
  ├─────────────────┤
  │  不可见（回收）    │ index 15-50
  └─────────────────┘

滚动时：移动一个 offset，用新的 index 重新渲染那几行
每行高度固定 24px → FixedSizeList → 性能最优
```

---

## 四、价格聚合（Aggregation）怎么工作？

用户可以切换聚合精度：0.01 / 0.1 / 1 / 10 / 50 / 100

```
原始数据（tick = 0.01，每分钱一档）：
  98200.01  → 0.5 BTC
  98200.02  → 0.3 BTC
  98200.05  → 0.2 BTC
  98200.10  → 1.0 BTC

聚合到 tick = 0.1（每一毛一档）：
  最终：98200.1 → 0.5 + 0.3 + 0.2 + 1.0 = 2.0 BTC

聚合到 tick = 1（每一块一档）：
  98200     → 全部合并 = 2.0 BTC
```

算法分两个分支（分支依据：tick 是否 < 1）：

**分支一：tick < 1（如 0.01、0.1）— 整数缩放避免浮点漂移**
```
scale = Math.round(1 / tick)            // tick=0.1 → scale=10

Asks（卖盘）用 ceil：
  bucketKey = Math.ceil(price * scale)  // 98200.01 * 10=982000.1 → ceil=982001
  price = bucketKey / scale             // 982001 / 10 = 98200.1

Bids（买盘）用 floor：
  bucketKey = Math.floor(price * scale) // 98100.99 * 10=981009.9 → floor=981009
  price = bucketKey / scale             // 981009 / 10 = 98100.9
```

**分支二：tick >= 1（如 1、10、50、100）— 直接除以 tick 分桶**
```
Asks（卖盘）用 ceil：
  bucketKey = Math.ceil(price / tick)   // price=43215, tick=10 → ceil(4321.5)=4322
  price = bucketKey * tick              // 4322 * 10 = 43220

Bids（买盘）用 floor：
  bucketKey = Math.floor(price / tick)  // price=43215, tick=10 → floor(4321.5)=4321
  price = bucketKey * tick              // 4321 * 10 = 43210
```

**为什么 Asks 用 ceil、Bids 用 floor？**
- Asks（卖盘）向上取整：卖价档位不会被低估，保护卖方
- Bids（买盘）向下取整：买价档位不会被高估，保护买方

同一 bucket 的数量加在一起，最后按 Asks 升序、Bids 降序排列，取前 N 档。

---

## 五、深度条（Depth Bar）怎么算？

```
每一行的深度条宽度 = (该行累计量 / 所有行中最大累计量) × 100%

例：
价格        数量    累计     深度条
98200.00    2.7     2.7     ████░░░░░░░░░░░  36%
98300.00    0.8     3.5     █████░░░░░░░░░░  47%
98400.00    1.2     4.7     ██████░░░░░░░░░  63%
98500.00    0.5     5.2     ███████░░░░░░░░  69%

maxTotal = 7.5（买盘最大累计量）
所以 5.2 / 7.5 = 69%

深度条用 CSS 实现：一个绝对定位的 div，宽度用百分比
  - 卖盘：红色半透明背景
  - 买盘：绿色半透明背景
```

---

## 六、文件结构 & 每个文件的职责

```
src/
├── types/                        ← 【TypeScript 类型定义层】
│   ├── orderbook.ts              PriceLevel, OrderBookSnapshot 等核心类型
│   ├── binance.ts                币安 API 响应的数据格式
│   └── worker-protocol.ts        主线程 ↔ Worker 的消息格式定义
│
├── worker/                       ← 【WebWorker 计算层】运行在独立线程
│   ├── orderbook.worker.ts       Worker 入口：编排一切（连接→同步→计算→发射）
│   ├── orderbook-engine.ts       核心引擎：Map 存储 + 增量更新 + 生成快照
│   ├── aggregator.ts             价格聚合算法（整数缩放分桶）
│   ├── binance-ws.ts             WebSocket 客户端（连接、断线重连）
│   └── binance-rest.ts           REST API 获取深度快照
│
├── store/                        ← 【状态管理层】
│   ├── orderbook-store.ts        Zustand 全局状态（快照、连接状态、用户设置）
│   └── worker-bridge.ts          Worker 单例管理 + postMessage 消息桥接
│
├── components/OrderBook/         ← 【UI 渲染层】
│   ├── OrderBook.tsx             主容器：组合所有子组件
│   ├── OrderBook.css             所有样式（暗色主题、深度条、闪烁动画）
│   ├── OrderBookHeader.tsx       顶栏：交易对名称 + 连接状态 + 聚合精度选择
│   ├── AsksPanel.tsx             卖盘面板：react-window 虚拟列表（反向显示）
│   ├── BidsPanel.tsx             买盘面板：react-window 虚拟列表
│   ├── MidPrice.tsx              中间价显示条（价差、涨跌箭头）
│   └── OrderRow.tsx              单行组件（价格 + 数量 + 累计 + 深度条 + 闪烁）
│
├── hooks/                        ← 【自定义 Hooks】
│   ├── useOrderBook.ts           启动/停止 Worker（组件挂载/卸载时）
│   ├── useAutoScrollToMid.ts     自动滚动到最佳价格位置
│   └── usePriceFlash.ts          数量变化时的闪烁效果
│
├── utils/                        ← 【工具函数】
│   ├── format.ts                 数字格式化（价格、数量）
│   └── constants.ts              常量（默认交易对、行高、聚合选项）
│
├── App.tsx                       应用入口，渲染 <OrderBook />
├── main.tsx                      React DOM 挂载点
└── index.css                     全局样式变量（暗色主题颜色）
```

---

## 七、性能优化汇总

| 优化手段 | 解决什么问题 | 在哪里实现 |
|---------|------------|-----------|
| WebWorker | 计算不阻塞渲染 | worker/ 目录 |
| 16ms 合并 | 减少通信和渲染次数 | orderbook.worker.ts |
| Map 存储 | O(1) 更新，不需要遍历 | orderbook-engine.ts |
| 排序只在发射时 | 避免每次更新都排序 | orderbook-engine.ts |
| 虚拟列表 | 10万行只渲染 30-50 个 DOM | AsksPanel/BidsPanel |
| React.memo | 数据没变的行不重新渲染 | OrderRow.tsx |
| Zustand 选择器 | 只订阅需要的数据切片 | 各组件 |
| CSS 动画 | 闪烁效果走 GPU，不占 JS | OrderBook.css |
| 整数缩放 | 聚合时避免浮点漂移 | aggregator.ts |

---

## 八、关键概念速查

| 术语 | 英文 | 解释 |
|------|------|------|
| 订单薄 | Order Book | 所有未成交买卖单的列表 |
| 卖盘 | Asks | 卖家挂单，价格升序 |
| 买盘 | Bids | 买家挂单，价格降序 |
| 最佳卖价 | Best Ask | 最低的卖价（离成交最近） |
| 最佳买价 | Best Bid | 最高的买价（离成交最近） |
| 价差 | Spread | Best Ask - Best Bid |
| 深度 | Depth | 每个价位的挂单量 |
| 增量更新 | Diff Update | 只告诉你变化了的部分 |
| 快照 | Snapshot | 完整的当前状态 |
| 聚合 | Aggregation | 把相近价格合并到同一档位 |
| 虚拟列表 | Virtual List | 只渲染可见行，回收不可见行 |
| 状态管理 | State Management | 全局数据存储 + 组件订阅 |
| 消息协议 | Message Protocol | 两个线程之间约定的消息格式 |
