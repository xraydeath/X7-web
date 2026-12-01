import { log } from "./diag";
import { tr } from "./i18n";
import { VERIFY, W, hex4 } from "./x7";

/**
 * Транспорт A4Tech X7 (Sonix, 09da:9090) поверх WebUSB.
 * Все команды — стандартный GET_DESCRIPTOR на устройство: wValue = 0xB000|cmd, wIndex = аргумент.
 * Интерфейсы мыши захватывать не нужно (они HID, браузер их и не отдаст).
 */

export const A4TECH = 0x09da;
export const SUPPORTED_PIDS = new Set([0x9090]);
const ACK = 0xfb;

export class X7Error extends Error {}

export interface DeviceInfo { raw: number[][]; base: number; size: number }

export const usbSupported = typeof navigator !== "undefined" && "usb" in navigator;

export async function requestMouse(): Promise<USBDevice> {
  return navigator.usb.requestDevice({ filters: [...SUPPORTED_PIDS].map((p) => ({ vendorId: A4TECH, productId: p })) });
}

export async function knownMice(): Promise<USBDevice[]> {
  return (await navigator.usb.getDevices()).filter((d) => d.vendorId === A4TECH && SUPPORTED_PIDS.has(d.productId));
}

const h = (v: number) => v.toString(16).padStart(4, "0");

export class X7Device {
  info!: DeviceInfo;
  name = "A4Tech X7";
  private chain: Promise<unknown> = Promise.resolve();

  constructor(public readonly dev: USBDevice) {}

  get pid() { return this.dev.productId; }

  static async open(dev: USBDevice): Promise<X7Device> {
    if (!dev.opened) await dev.open();
    const x = new X7Device(dev);
    x.name = dev.productName && dev.productName !== "USB Device" ? dev.productName : "A4Tech X7";
    const raw = [await x.get(0xb600, 1, 8), await x.get(0xb600, 2, 8), await x.get(0xb600, 3, 8)];
    const baseHi = raw[2][3];
    // 0x18 — X-710BK (256 слов); 0x1a — мышь из логов Oscar (384 слова)
    const size = baseHi === 0x18 ? 0x100 : baseHi === 0x1a ? 0x180 : 0;
    if (!size) throw new X7Error(tr(`Незнакомая раскладка памяти (база 0x${baseHi.toString(16)}). Пришлите журнал из раздела «Мышь».`, `Unknown memory layout (base 0x${baseHi.toString(16)}). Please send the log from the Mouse tab.`));
    x.info = { raw, base: baseHi << 8, size };
    log(`X7: ${x.name} pid=${dev.productId.toString(16)} base=${h(x.info.base)} size=${size}`);
    return x;
  }

  /** Один управляющий запрос; все запросы идут строго по очереди. */
  private get(value: number, index: number, len: number, quiet = false): Promise<number[]> {
    const run = async () => {
      const r = await this.dev.controlTransferIn({ requestType: "standard", recipient: "device", request: 0x06, value, index }, len);
      if (r.status !== "ok" || !r.data) throw new X7Error(tr(`мышь не ответила на ${h(value)} ${h(index)} (${r.status})`, `mouse did not answer ${h(value)} ${h(index)} (${r.status})`));
      const b = Array.from(new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength));
      if (!quiet) log(`${h(value)} ${h(index)} → ${b.map((x) => x.toString(16).padStart(2, "0")).join(" ")}`);
      return b;
    };
    const next = this.chain.then(run, run);
    this.chain = next.catch(() => undefined);
    return next;
  }

  private async cmd(value: number, index: number) {
    const r = await this.get(value, index, 1);
    if (r[0] !== ACK) throw new X7Error(tr(`мышь отклонила команду ${h(value)} ${h(index)} (ответ ${r[0]?.toString(16)})`, `mouse rejected ${h(value)} ${h(index)} (answer ${r[0]?.toString(16)})`));
  }

  /** Текущий уровень DPI (с нуля): байт 5 ответа b600 0002. Проверено: меняется при каждом нажатии кнопки DPI. */
  async liveDpiLevel(): Promise<number> {
    return (await this.get(0xb600, 0x0002, 8, true))[5];
  }

  /** Включить уровень DPI (с нуля). b60e N — проверено на X-710BK: байт 5 b600 0002 сразу становится N. */
  async setDpiLevel(level: number) {
    await this.cmd(0xb60e, Math.max(0, level));
  }

  async readWord(addr: number): Promise<number> {
    const b = await this.get(0xb501, this.info.base + addr, 2);
    return b[0] | (b[1] << 8);
  }

  async readImage(onProgress?: (f: number) => void): Promise<number[]> {
    const out: number[] = [];
    for (let a = 0; a < this.info.size; a++) {
      out.push(await this.readWord(a));
      if (onProgress && a % 16 === 15) onProgress((a + 1) / this.info.size);
    }
    return out;
  }

  /**
   * Запись всего образа так же, как это делает Oscar Editor:
   * сеанс → стирание блоков по 128 слов → страницы по 32 слова с проверкой →
   * код проверки A4A4 последним → служебные команды → конец сеанса.
   * Если запись оборвётся до A4A4, мышь посчитает память пустой и вернётся к заводским настройкам.
   */
  async writeImage(img: number[], onProgress?: (f: number) => void, keepLevel = 1) {
    const { base, size } = this.info;
    if (img.length !== size) throw new X7Error(`образ ${img.length} слов, а память ${size}`);
    const data = [...img];
    data[W.verify] = 0xffff;
    const pages = size / 32;
    let done = 0;
    log(`--- запись ${size} слов`);
    await this.cmd(0xbf01, 0x0001);
    try {
      for (let block = 0; block < size; block += 0x80) {
        await this.cmd(0xb502, base + block);
        for (let page = block; page < Math.min(block + 0x80, size); page += 32) {
          for (let k = 0; k < 64; k++) {
            const w = data[page + (k >> 1)];
            const byte = k & 1 ? w >> 8 : w & 0xff;
            await this.cmd(0xb504, (byte << 8) | k);
          }
          await this.cmd(0xb500, (base + page) | 0x8000);
          for (let a = page; a < page + 32; a++) {
            const got = await this.readWord(a);
            if (got !== data[a]) throw new X7Error(tr(`проверка не прошла: слово ${a.toString(16)} = ${hex4(got)}, ждали ${hex4(data[a])}`, `verify failed: word ${a.toString(16)} = ${hex4(got)}, expected ${hex4(data[a])}`));
          }
          onProgress?.(++done / (pages + 1));
        }
      }
      // код проверки — одним словом, последним
      await this.cmd(0xb504, (VERIFY & 0xff) << 8 | 0x00);
      await this.cmd(0xb504, (VERIFY >> 8) << 8 | 0x01);
      await this.cmd(0xb500, base + W.verify);
      const v = await this.readWord(W.verify);
      if (v !== VERIFY) throw new X7Error(tr(`код проверки не записался (${hex4(v)})`, `verify code not written (${hex4(v)})`));
      // Oscar шлёт здесь b60e 1 — это «включить уровень DPI 2». Мы возвращаем уровень, который был до записи.
      await this.cmd(0xb60e, keepLevel);
      await this.cmd(0xb613, 0x0010);
      await this.cmd(0xb60f, 0x0002);
      onProgress?.(1);
    } finally {
      await this.cmd(0xbf01, 0x0002).catch(() => undefined);
    }
    log("--- запись завершена");
  }

  async close() {
    try { await this.dev.close(); } catch { /* уже закрыто */ }
  }
}
