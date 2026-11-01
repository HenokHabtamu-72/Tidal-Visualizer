import { base64ToBytes } from './protocol';

/** The object JUCE injects into the page (see juce_WebBrowserComponent.cpp). */
interface JuceGlobal {
  backend: {
    addEventListener(eventId: string, fn: (payload: never) => void): unknown;
    emitEvent(eventId: string, payload: unknown): void;
  };
  initialisationData: Record<string, unknown[] | undefined>;
}

declare global {
  interface Window {
    __JUCE__?: JuceGlobal;
  }
}

/** How the UI talks to the plug-in: native functions for actions, binary resources for data. */
export interface Backend {
  readonly kind: 'juce' | 'mock';
  /** 1 = the plug-in window, 2 = the full-screen window. */
  readonly view: number;
  readonly selfTest: boolean;
  call<T = unknown>(name: string, ...args: unknown[]): Promise<T>;
  /** GET a resource from the plug-in (path relative to the page, e.g. "api/live/12"). */
  fetchBinary(path: string): Promise<ArrayBuffer>;
}

class JuceBackend implements Backend {
  readonly kind = 'juce' as const;
  readonly view: number;
  readonly selfTest: boolean;
  private nextId = 0;
  private pending = new Map<number, (value: unknown) => void>();
  /** null until the first request: whether fetch() reaches the resource provider. */
  private fetchWorks: boolean | null = null;
  private readonly juce: JuceGlobal;

  constructor(juce: JuceGlobal) {
    this.juce = juce;
    juce.backend.addEventListener('__juce__complete', ((payload: { promiseId: number; result: unknown }) => {
      const resolve = this.pending.get(payload.promiseId);
      if (!resolve) return;
      this.pending.delete(payload.promiseId);
      resolve(payload.result);
    }) as (payload: never) => void);
    const data = (juce.initialisationData.tidal?.[0] ?? {}) as { view?: number; selftest?: boolean };
    this.view = data.view ?? 1;
    this.selfTest = !!data.selftest;
  }

  call<T>(name: string, ...args: unknown[]): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve) => {
      this.pending.set(id, resolve as (value: unknown) => void);
      this.juce.backend.emitEvent('__juce__invoke', { name, params: args, resultId: id });
    });
  }

  async fetchBinary(path: string): Promise<ArrayBuffer> {
    if (this.fetchWorks !== false) {
      try {
        const res = await fetch(path, { cache: 'no-store' });
        if (!res.ok) throw new Error(`${res.status}`);
        const buffer = await res.arrayBuffer();
        this.fetchWorks = true;
        return buffer;
      } catch (err) {
        if (this.fetchWorks) throw err;
        // Some web views refuse fetch() on the plug-in's own scheme: use the native channel.
        this.fetchWorks = false;
      }
    }
    const result = await this.call<{ b64: string } | null>('tidal_resource', `/${path}`);
    if (!result) throw new Error(`Not found: ${path}`);
    return base64ToBytes(result.b64).buffer as ArrayBuffer;
  }

  /** Which channel binary data takes (for the self-test). */
  get dataChannel() {
    return this.fetchWorks === false ? 'native' : 'fetch';
  }
}

let backend: Backend | null = null;

/** The plug-in when running inside it; a simulated session in a normal browser. */
export async function getBackend(): Promise<Backend> {
  if (backend) return backend;
  if (window.__JUCE__?.backend) {
    backend = new JuceBackend(window.__JUCE__);
  } else {
    const { MockBackend } = await import('./mock');
    backend = new MockBackend();
  }
  return backend;
}

/** Synchronous access once getBackend() has resolved. */
export function backendNow(): Backend | null {
  return backend;
}

export function isPlugin(): boolean {
  return backend?.kind === 'juce';
}

export function dataChannel(): string {
  return backend instanceof JuceBackend ? backend.dataChannel : 'mock';
}
