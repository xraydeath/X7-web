import type { X7Device } from "./usb";
import { DEMO_IMAGE_HEX, DEMO_INFO } from "./demo-image";

/** Демо-мышь: память X-710BK из дампа, все операции в памяти браузера. Открывается по ?demo. */
export function demoDevice(): X7Device {
  let level = 2;
  let mem = DEMO_IMAGE_HEX.match(/..../g)!.map((h) => parseInt(h, 16));
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const demo = {
    name: "X-710BK (демо)",
    pid: 0x9090,
    info: { raw: DEMO_INFO, base: 0x1800, size: 0x100 },
    dev: {} as USBDevice,
    async readWord(a: number) { return mem[a]; },
    async liveDpiLevel() { return level; },
    async setDpiLevel(l: number) { level = l; },
    async readImage(onProgress?: (f: number) => void) { for (let i = 1; i <= 4; i++) { await wait(60); onProgress?.(i / 4); } return [...mem]; },
    async writeImage(img: number[], onProgress?: (f: number) => void, keepLevel = 1) {
      level = keepLevel;
      for (let i = 1; i <= 10; i++) { await wait(80); onProgress?.(i / 10); }
      mem = [...img];
    },
    async close() {},
  };
  return demo as unknown as X7Device;
}
