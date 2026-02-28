# Zustand 基本概念与常用方法

## 一、Zustand 是什么？

Zustand（德语"状态"）是一个极简的 React 状态管理库。  
核心理念：**一个 store 就是一个 hook**。

对比其他方案：

| 特性 | Zustand | Jotai | Context + useReducer | Redux |
|------|---------|-------|---------------------|-------|
| 样板代码 | 极少 | 极少 | 中等 | 大量 |
| Provider 包裹 | 不需要 | 不需要* | 需要 | 需要 |
| 选择器订阅 | ✅ 原生支持 | ✅ 原子即选择器 | ❌ 整个 context 重渲 | ✅ 需要 reselect |
| 组件外访问 | ✅ `.getState()` | ⚠️ 需要 Store 实例 | ❌ | ✅ `store.getState()` |
| 包体积 | ~1KB | ~3KB | 0（内置） | ~45KB |
| 状态模型 | 集中式（一个对象） | 原子化（分散的小块） | 集中式 | 集中式 |

---

## 二、创建 Store

```typescript
import { create } from 'zustand'

// 1. 定义 Store 的类型
interface BearState {
  count: number
  name: string
  increase: () => void
  reset: () => void
}

// 2. 用 create() 创建 store，返回一个 hook
const useBearStore = create<BearState>((set, get) => ({
  // 初始状态
  count: 0,
  name: 'Panda',

  // 操作方法
  increase: () => set((state) => ({ count: state.count + 1 })),
  reset: () => set({ count: 0 }),
}))
```

`create()` 接受一个初始化函数，参数是：
- **`set`**：更新状态（浅合并，类似 `setState`）
- **`get`**：读取当前状态（在方法内部读取其他字段时用）

---

## 三、在组件中使用

### 3.1 订阅单个字段（推荐）

```typescript
function Counter() {
  // selector 函数：只订阅 count 字段
  // count 不变时，此组件不会重新渲染
  const count = useBearStore((s) => s.count)
  return <div>{count}</div>
}
```

### 3.2 订阅多个字段

```typescript
function BearInfo() {
  // 方式一：分开订阅（推荐，各自独立）
  const count = useBearStore((s) => s.count)
  const name  = useBearStore((s) => s.name)

  // 方式二：一次订阅多个，需配合 useShallow 防止无效重渲
  import { useShallow } from 'zustand/react/shallow'
  const { count, name } = useBearStore(
    useShallow((s) => ({ count: s.count, name: s.name }))
  )
}
```

### 3.3 调用方法

```typescript
function Controls() {
  const increase = useBearStore((s) => s.increase)
  const reset    = useBearStore((s) => s.reset)

  return (
    <>
      <button onClick={increase}>+1</button>
      <button onClick={reset}>重置</button>
    </>
  )
}
```

---

## 四、`set` 的两种写法

```typescript
// 写法一：直接传对象（浅合并，只更新指定字段）
set({ count: 5 })

// 写法二：传函数（可以读取当前 state，适合基于旧值计算新值）
set((state) => ({ count: state.count + 1 }))

// 注意：Zustand 的 set 是【浅合并】，不会深合并嵌套对象
// 如果 state 里有嵌套对象，需要手动展开：
set((state) => ({
  user: { ...state.user, name: 'Alice' }
}))
```

---

## 五、在组件外部访问 Store

Zustand 不依赖 React 树，可以在任何地方访问：

```typescript
// 读取当前状态
const count = useBearStore.getState().count

// 直接修改状态（在 Worker 回调、setTimeout、事件监听中常用）
useBearStore.getState().increase()
useBearStore.getState().setSnapshot(newData)

// 订阅状态变化（非 React 环境中监听）
const unsub = useBearStore.subscribe(
  (state) => state.count,   // selector
  (count) => console.log('count changed:', count)  // listener
)
unsub() // 取消订阅
```

本项目中 `worker-bridge.ts` 就是通过这种方式在 Worker 消息回调里写入状态的：

```typescript
// src/store/worker-bridge.ts
worker.onmessage = (event) => {
  if (event.data.type === 'ORDERBOOK_UPDATE') {
    // 不在 React 组件内，用 getState() 直接调用
    useOrderBookStore.getState().setSnapshot(event.data.payload)
  }
}
```

---

## 六、本项目中的 Store 结构

```
useOrderBookStore
│
├── 状态（由系统自动更新）
│   ├── snapshot          当前订单薄快照（Worker 每 16ms 发送）
│   ├── connectionState   WebSocket 连接状态
│   ├── stats             性能统计
│   ├── symbol            当前交易对（如 'BTCUSDT'）
│   ├── aggregationTick   当前聚合精度（如 0.01）
│   └── maxLevels         每侧最大显示档位数
│
└── 操作方法
    ├── setSnapshot()         更新快照  → 由 Worker 消息触发
    ├── setConnectionState()  更新连接状态 → 由 Worker 消息触发
    ├── setStats()            更新性能统计 → 由 Worker 消息触发
    ├── setAggregationTick()  切换聚合精度 → 由用户操作触发
    ├── setMaxLevels()        修改显示档位数 → 由用户操作触发
    └── setSymbol()           切换交易对 → 由用户操作触发
```

各组件只订阅自己需要的切片：

```typescript
// AsksPanel：只订阅 asks，bids 变化不会触发它重渲染
const asks = useOrderBookStore((s) => s.snapshot?.asks)

// MidPrice：只订阅最优价
const bestAsk = useOrderBookStore((s) => s.snapshot?.bestAsk)
const bestBid = useOrderBookStore((s) => s.snapshot?.bestBid)

// OrderBookHeader：只订阅连接状态和聚合精度
const connectionState  = useOrderBookStore((s) => s.connectionState)
const aggregationTick  = useOrderBookStore((s) => s.aggregationTick)
```

---

## 七、多个 Store

Zustand **没有限制**，可以创建任意多个 store，每个 store 就是一个独立的 hook。

### 7.1 直接创建多个 store

```typescript
// store/user-store.ts
export const useUserStore = create<UserState>(...)

// store/theme-store.ts
export const useThemeStore = create<ThemeState>(...)

// store/orderbook-store.ts
export const useOrderBookStore = create<OrderBookState>(...)
```

组件里按需引入，互不干扰：

```typescript
function Header() {
  const user  = useUserStore((s) => s.name)
  const theme = useThemeStore((s) => s.mode)
  return <div className={theme}>{user}</div>
}
```

### 7.2 一个大 store 拆分成多个切片（Slice 模式）

如果相关数据很多，但又想放在同一个 store 里统一管理，可以用 **slice** 模式拆分：

```typescript
// store/slices/user-slice.ts
export interface UserSlice {
  name: string
  setName: (name: string) => void
}
export const createUserSlice = (set): UserSlice => ({
  name: 'Alice',
  setName: (name) => set({ name }),
})

// store/slices/theme-slice.ts
export interface ThemeSlice {
  mode: 'dark' | 'light'
  toggleMode: () => void
}
export const createThemeSlice = (set): ThemeSlice => ({
  mode: 'dark',
  toggleMode: () => set((s) => ({ mode: s.mode === 'dark' ? 'light' : 'dark' })),
})

// store/index.ts — 合并所有切片
import { create } from 'zustand'
export const useStore = create<UserSlice & ThemeSlice>((...args) => ({
  ...createUserSlice(...args),
  ...createThemeSlice(...args),
}))
```

### 7.3 两种方式的对比

| | 多个独立 Store | Slice 模式（单 Store 拆分） |
|---|---|---|
| 适用场景 | 领域完全独立（如订单薄、用户、主题） | 同一领域内的功能拆分 |
| 跨 store 读取 | 需要各自 `getState()` | 直接读取，同一个 `state` 对象 |
| 跨 store 修改 | 各自调用对方的 `set` | 同一个 `set`，一次修改可跨切片 |
| 代码组织 | 文件隔离更清晰 | 同一 store，类型合并稍复杂 |
| 推荐度 | ✅ 大多数项目首选 | ✅ 同域数据过多时使用 |

### 7.4 本项目的选择

本项目只有一个 `useOrderBookStore`，因为所有状态都属于**同一个业务领域**（订单薄展示），无需拆分。  
如果后续加入用户设置、多交易对等功能，推荐新建独立的 store：

```
store/
  orderbook-store.ts   ← 订单薄数据（现有）
  user-store.ts        ← 用户偏好设置（未来扩展）
  symbol-store.ts      ← 多交易对切换（未来扩展）
```

---

## 八、常见误区

### 误区 1：不用 selector，订阅整个 store

```typescript
// ❌ 任何字段变化都会触发重渲染
const state = useBearStore()

// ✅ 只订阅需要的字段
const count = useBearStore((s) => s.count)
```

### 误区 2：selector 返回新对象但内容相同

```typescript
// ❌ 每次渲染都返回新对象引用，引用比较失败，永远触发重渲染
const data = useBearStore((s) => ({ a: s.a, b: s.b }))

// ✅ 配合 useShallow 做浅比较
import { useShallow } from 'zustand/react/shallow'
const data = useBearStore(useShallow((s) => ({ a: s.a, b: s.b })))
```

### 误区 3：嵌套对象直接 set

```typescript
// ❌ 会把 user 整个替换，丢失其他字段
set({ user: { name: 'Alice' } })

// ✅ 手动展开保留其他字段
set((state) => ({ user: { ...state.user, name: 'Alice' } }))
```

---

## 九、Zustand vs Jotai

### 核心思想的区别

**Zustand** 是**集中式**：所有状态放在一个对象里，组件用 selector 取自己需要的切片。

**Jotai** 是**原子化（Atomic）**：状态被拆分为一个个独立的「原子（atom）」，每个 atom 是最小的状态单元，组件直接订阅 atom。

```typescript
// Zustand：一个集中的 store
const useStore = create((set) => ({
  count: 0,
  name: 'Alice',
  increase: () => set((s) => ({ count: s.count + 1 })),
}))
const count = useStore((s) => s.count)  // 用 selector 取

// Jotai：每个状态是独立的 atom
import { atom, useAtom } from 'jotai'
const countAtom = atom(0)
const nameAtom  = atom('Alice')
const [count, setCount] = useAtom(countAtom)  // 直接用 atom
```

---

### 详细对比

#### ✅ Zustand 的优势

**1. 组件外访问更方便**
```typescript
// Zustand：任何地方都能读写，不需要 React 上下文
useOrderBookStore.getState().setSnapshot(data)  // Worker 回调中直接调用

// Jotai：需要持有 store 实例才能在组件外操作（相对麻烦）
import { createStore } from 'jotai'
const store = createStore()
store.set(countAtom, 5)
```

本项目的 Worker 消息回调就是在 React 树之外运行的，Zustand 的 `getState()` 非常适合这种场景。

**2. 状态结构一目了然**
```typescript
// 所有状态和方法都定义在一处，IDE 里 Ctrl+点击直接跳转
interface OrderBookState {
  snapshot: ...
  connectionState: ...
  setSnapshot: ...
}
```

**3. 调试更直观**
整个 store 是一个普通对象，可以直接 `console.log(useStore.getState())` 打印所有状态。

---

#### ✅ Jotai 的优势

**1. 派生状态（derived atom）写起来更自然**
```typescript
const priceAtom  = atom(43200)
const quantityAtom = atom(0.5)

// 派生 atom：自动依赖追踪，priceAtom 或 quantityAtom 变化时自动重算
const volumeAtom = atom((get) => get(priceAtom) * get(quantityAtom))
const [volume] = useAtom(volumeAtom)  // 21600，自动更新

// Zustand 等价写法：需要手动在 selector 里计算
const volume = useStore((s) => s.price * s.quantity)
// 如果计算很复杂，需要配合 useMemo 或 reselect 缓存
```

**2. 天然的细粒度更新**
每个 atom 独立，只有订阅了该 atom 的组件才会重渲染，不需要写 selector。

```typescript
// Jotai：不用写 selector，自动最小化重渲染
const [count] = useAtom(countAtom)   // 只有 countAtom 变才渲染

// Zustand：需要主动写 selector 才能避免多余重渲染
const count = useStore((s) => s.count)  // 忘写 selector 就订阅了整个 store
```

**3. 动态创建状态更灵活**
```typescript
// Jotai 可以在运行时动态创建 atom（适合列表项各自维护状态）
function TodoItem({ id }) {
  const todoAtom = useMemo(() => atom(initialTodo), [id])
  const [todo, setTodo] = useAtom(todoAtom)
}

// Zustand 做这种事需要额外设计（如用 Map 存储）
```

---

### 选型建议

| 场景 | 推荐 |
|------|------|
| 需要在 Worker / 定时器 / 非 React 环境操作状态 | **Zustand** |
| 状态之间有复杂派生关系（A 依赖 B 和 C） | **Jotai** |
| 列表中每个元素需要独立的局部状态 | **Jotai** |
| 状态结构固定、团队需要集中管理 | **Zustand** |
| 需要时间旅行调试、严格的单向数据流 | **Redux** |

**本项目用 Zustand 的原因**：Worker 线程需要在 React 之外频繁写入状态，`getState().setXxx()` 是最简单直接的方式。如果换成 Jotai，就需要额外传递 store 实例进 Worker bridge，增加了复杂度。
