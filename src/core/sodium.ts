import sodiumModule from 'libsodium-wrappers-sumo';

export type Sodium = typeof sodiumModule;

let readyPromise: Promise<Sodium> | null = null;

/** Resolves once libsodium (WASM) is initialised. Safe to call many times. */
export function sodiumReady(): Promise<Sodium> {
  if (!readyPromise) {
    readyPromise = sodiumModule.ready.then(() => sodiumModule);
  }
  return readyPromise;
}

/** Synchronous accessor; only valid after `await sodiumReady()`. */
export function sodium(): Sodium {
  return sodiumModule;
}
