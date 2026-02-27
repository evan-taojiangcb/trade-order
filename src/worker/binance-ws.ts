/**
 * 币安 WebSocket 客户端 — 在 Worker 线程中运行
 *
 * 职责：
 *   - 建立 WebSocket 连接到币安深度数据流
 *   - 解析 JSON 消息，过滤出 depthUpdate 事件
 *   - 断线时自动重连（指数退避：1s → 2s → 4s → 8s ... 最大 30s）
 *   - 通过回调函数把数据和连接状态传递给调用方
 *
 * 指数退避（Exponential Backoff）：
 *   每次重连失败，等待时间翻倍，避免服务器被大量重连请求压垮。
 *   例：第1次等1秒，第2次等2秒，第3次等4秒...
 */

import type { BinanceDepthUpdate } from '../types/binance'
import type { ConnectionState } from '../types/orderbook'

export class BinanceWsClient {
  /** 原生 WebSocket 实例 */
  private ws: WebSocket | null = null
  /** 已尝试的重连次数 */
  private reconnectAttempts = 0
  /** 最大重连次数，超过后放弃 */
  private maxReconnectAttempts = 10
  /** 重连基础延迟（毫秒），实际延迟 = base * 2^attempts */
  private baseReconnectDelay = 1000
  /** 重连定时器，断开时用于清理 */
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  /** 是否已主动停止（区分主动断开和异常断开） */
  private _stopped = false
  /** WebSocket URL */
  private _url: string
  /** 收到深度更新时的回调 */
  private _onMessage: (data: BinanceDepthUpdate) => void
  /** 连接状态变化时的回调 */
  private _onStateChange: (state: ConnectionState, error?: string) => void

  constructor(
    url: string,
    onMessage: (data: BinanceDepthUpdate) => void,
    onStateChange: (state: ConnectionState, error?: string) => void,
  ) {
    this._url = url
    this._onMessage = onMessage
    this._onStateChange = onStateChange
  }

  /** 建立 WebSocket 连接 */
  connect(): void {
    if (this._stopped) return
    this._onStateChange('connecting')

    this.ws = new WebSocket(this._url)

    // 连接成功
    this.ws.onopen = () => {
      this.reconnectAttempts = 0 // 重连计数器归零
      this._onStateChange('connected')
    }

    // 收到消息 — 这是数据的入口
    this.ws.onmessage = (event: MessageEvent) => {
      try {
        // JSON.parse 是 Worker 中最大的 CPU 开销，但通常 < 0.1ms
        const data = JSON.parse(event.data as string) as BinanceDepthUpdate
          console.log('[WS raw]', data.e)  // 临时加这行，看实际收到的 e 字段
        if (data.e === 'depthUpdate') {
          this._onMessage(data) // 传给引擎处理
        }
      } catch (err) {
    console.error('[WS parse error]', event.data, err)  // 临时加这行
  }
    }

    // 连接关闭 — 如果不是主动断开，尝试重连
    this.ws.onclose = () => {
      if (!this._stopped) {
        this.handleReconnect()
      }
    }

    // 连接出错
    this.ws.onerror = () => {
      this._onStateChange('error')
    }
  }

  /** 主动断开连接并清理所有资源 */
  disconnect(): void {
    this._stopped = true // 标记为主动停止，onclose 不会触发重连
    // 清理重连定时器
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    // 清理 WebSocket（先移除回调防止触发 onclose）
    if (this.ws) {
      this.ws.onclose = null
      this.ws.onerror = null
      this.ws.onmessage = null
      this.ws.close()
      this.ws = null
    }
    this._onStateChange('disconnected')
  }

  /** 指数退避重连 */
  private handleReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this._onStateChange('disconnected', '已达到最大重连次数')
      return
    }
    this._onStateChange('reconnecting')
    // 等待时间 = 基础延迟 × 2^重连次数，但不超过 30 秒
    const delay = Math.min(
      this.baseReconnectDelay * Math.pow(2, this.reconnectAttempts),
      30000,
    )
    this.reconnectAttempts++
    this.reconnectTimer = setTimeout(() => this.connect(), delay)
  }
}
