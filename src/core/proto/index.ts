import './longfix';
import { SessionProtos, WebSocketProtos } from './compiled.js';

export { SessionProtos, WebSocketProtos };

/** protobufjs types 64-bit fields as number|Long; with longfix they are always numbers. */
export function num(v: unknown): number {
  if (typeof v === 'number') return v;
  if (v && typeof (v as { toNumber?: () => number }).toNumber === 'function') {
    return (v as { toNumber: () => number }).toNumber();
  }
  return Number(v ?? 0);
}
