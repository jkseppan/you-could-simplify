export type Note = string

declare module 'claude-code' {
  interface PluginState {
    'you-could-simplify': { note: Note | null; told: Note[] }
  }
}
