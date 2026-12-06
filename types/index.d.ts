export type Level = 'off' | 'lite' | 'full' | 'ultra'

declare module 'claude-code' {
  interface PluginState {
    'ponytail-ui': { level: Level }
  }
}
