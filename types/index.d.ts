export type Level = 'off' | 'lite' | 'full' | 'ultra'
export type Omitted = { id: string; text: string; at: number }
export type Bucket = { turns: number; input: number; output: number; cacheRead: number; cacheWrite: number; usd: number }
export type Stats = Record<Level, Bucket>
export type Rate = { rate: number; date: string; isLive: boolean }

declare module 'claude-code' {
  interface PluginState {
    'ponytail-ui': {
      level: Level
      isCollapsed: boolean
      omitted: Shaped<Omitted[]>
      version: string
      stats: Shaped<Stats>
      statsAll: Shaped<Stats>
      rate: Shaped<Rate>
    }
  }
}
