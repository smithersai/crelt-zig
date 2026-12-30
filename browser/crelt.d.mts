export type Child = string | Node | null | undefined | readonly Child[]
export type Attributes = Readonly<Record<string, unknown>>
type Tag<N extends string> = N extends keyof HTMLElementTagNameMap ? HTMLElementTagNameMap[N] : HTMLElement

export interface Crelt {
  <N extends string>(name: N, attrs: Attributes, ...children: Child[]): Tag<N>
  <N extends string>(name: N, ...children: Child[]): Tag<N>
  <T extends HTMLElement>(target: T, attrs: Attributes, ...children: Child[]): T
  <T extends HTMLElement>(target: T, ...children: Child[]): T
}

/** Load crelt.wasm once. Calls to the returned builder are synchronous. */
export function bind(bytes: BufferSource): Promise<Crelt>
