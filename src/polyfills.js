import { Buffer } from 'buffer';

if (!globalThis.Buffer) {
  globalThis.Buffer = Buffer;
}

if (!window.Buffer) {
  window.Buffer = Buffer;
  }
