import test from "node:test";
import assert from "node:assert/strict";

import { DEMO_IMAGE_HEX } from "../src/core/demo-image";
import { DPI_MAX, DPI_PRESETS, decodeDpi, encodeDpi } from "../src/core/dpi";
import { codeToHid, codeToModBit, comboText, hidKeyName, MOD, platform } from "../src/core/keyboard";
import {
  BUTTONS,
  C,
  Config,
  encodeSteps,
  evWord,
  FitError,
  layout,
  macroCapacity,
  macroMaxLen,
  macroRegions,
  MODES,
  packMacros,
  parse,
  parseSteps,
  serialize,
  validate,
  W,
  wordEv,
} from "../src/core/x7";

const demoImage = (): number[] => DEMO_IMAGE_HEX.match(/..../g)!.map((h) => parseInt(h, 16));

test("DPI: factory words match ADNS3080 encoding bit-for-bit", () => {
  const factoryWords = [0xce2e, 0xcc4c, 0xce6e, 0xcf8f, 0xd0d0, 0xd2f2];
  const expectedDpi = [600, 800, 1200, 1600, 2400, 3200];

  assert.deepEqual(
    factoryWords.map((w) => decodeDpi(w).x),
    expectedDpi,
  );
  assert.deepEqual(
    expectedDpi.map((v) => encodeDpi(v)),
    factoryWords,
  );
});

test("DPI: all presets roundtrip and values clamp at DPI_MAX", () => {
  for (const v of DPI_PRESETS) {
    assert.equal(decodeDpi(encodeDpi(v)).x, v);
  }
  assert.equal(encodeDpi(9999), encodeDpi(DPI_MAX));
});

test("EEPROM: validate accepts demo image and rejects malformed images", () => {
  const img = demoImage();
  assert.equal(validate(img), null);

  assert.match(validate(img.slice(0, 100)) ?? "", /256/);

  const badVerify = [...img];
  badVerify[W.verify] = 0xffff;
  assert.match(validate(badVerify) ?? "", /A4A4/);

  const badPtr = [...img];
  badPtr[W.btnEvents] = 0x05;
  assert.match(validate(badPtr) ?? "", /вне памяти/);

  const badOverflow = [...img];
  badOverflow[W.btnEvents] = 0xf0;
  assert.match(validate(badOverflow) ?? "", /не помещается/);
});

test("EEPROM: parse and serialize roundtrip preserves demo image", () => {
  const img = demoImage();
  const cfg = parse(img);

  assert.equal(cfg.reportMs, 2);
  assert.deepEqual(cfg.dpi.values, [600, 800, 1200, 1600, 2400, 3200]);
  assert.equal(cfg.dpi.def, 2);
  assert.equal(cfg.modes.length, MODES);
  assert.equal(cfg.macros.length, 1);

  const out = serialize(cfg, img);
  assert.deepEqual(out, img);
});

test("EEPROM: changing polling rate modifies only word 0x07", () => {
  const img = demoImage();
  const cfg = parse(img);
  cfg.reportMs = 1;
  const out = serialize(cfg, img);

  const diffs = out.map((w, i) => (w !== img[i] ? i : -1)).filter((i) => i >= 0);
  assert.deepEqual(diffs, [W.reportMs]);
  assert.equal(out[W.reportMs], 1);
});

test("EEPROM: dpi.raw sentinel -1 forces re-encoding without shifting indices", () => {
  const img = demoImage();
  const cfg = parse(img);
  // Simulate adding a level and sorting it to index 0 with raw = -1
  cfg.dpi.values = [400, 600, 800];
  cfg.dpi.raw = [-1, cfg.dpi.raw[0], cfg.dpi.raw[1]];
  cfg.dpi.def = 0;

  const out = serialize(cfg, img);
  const reparsed = parse(out);
  assert.deepEqual(reparsed.dpi.values, [400, 600, 800]);
  assert.equal(reparsed.dpi.def, 0);
  assert.equal(out[layout(img).dpiTable + 1], encodeDpi(400));
  assert.equal(out[layout(img).dpiTable + 2], img[layout(img).dpiTable + 1]);
});

test("EEPROM: invertWheel toggles wheelY words per mode", () => {
  const img = demoImage();
  const cfg = parse(img);
  cfg.modes[1].invertWheel = true;

  const out = serialize(cfg, img);
  const reparsed = parse(out);
  assert.equal(reparsed.modes[0].invertWheel, false);
  assert.equal(reparsed.modes[1].invertWheel, true);
});

test("Events: evWord and wordEv roundtrip all event types", () => {
  const events = [
    { t: "btn", mask: 0x08 },
    { t: "key", usage: 0x04 },
    { t: "mod", mask: 0x0a },
    { t: "media", usage: 0x0e9 },
    { t: "media", usage: 0x192 },
    { t: "media", usage: 0x223 },
    { t: "system", usage: 0x82 },
  ] as const;

  for (const ev of events) {
    for (const down of [true, false]) {
      const w = evWord(ev, down);
      assert.deepEqual(wordEv(w), { ev, down });
    }
  }
});

test("Macros: capacity is 112 words on X-710BK and multi-region packing roundtrips", () => {
  const img = demoImage();
  const L = layout(img);
  assert.equal(macroCapacity(L), 112);
  assert.equal(macroMaxLen(L), 18);

  const cfg: Config = parse(img);
  // Create 3 macros that together exceed the 16-word tail (must spill into unused button slots)
  cfg.macros = [
    {
      id: "m1",
      name: "Long1",
      steps: [
        { t: "keyDown", mod: 0x08, key: 0x04 },
        { t: "delay", ms: 400 }, // splits into 255 + 145 (2 words)
        { t: "keyUp", mod: 0x08, key: 0x04 },
      ],
    },
    {
      id: "m2",
      name: "Long2",
      steps: Array.from({ length: 6 }, () => ({ t: "mouseDown" as const, button: 1 })).flatMap((d) => [
        d,
        { t: "mouseUp" as const, button: 1 },
      ]),
    },
    {
      id: "m3",
      name: "Long3",
      steps: [
        { t: "consDown", usage: 0x0e9 },
        { t: "consUp", usage: 0x0e9 },
        { t: "wheel", up: true },
      ],
    },
  ];
  cfg.modes[0].buttons[3] = { kind: "macro", id: "m1" };
  cfg.modes[0].buttons[4] = { kind: "macro", id: "m2" };
  cfg.modes[0].buttons[6] = { kind: "macro", id: "m3" };

  const out = serialize(cfg, img);
  const reparsed = parse(out);
  assert.equal(reparsed.macros.length, 3);
  const b3 = reparsed.modes[0].buttons[3];
  assert.equal(b3.kind, "macro");
  if (b3.kind === "macro") {
    const m = reparsed.macros.find((x) => x.id === b3.id)!;
    assert.deepEqual(m.steps, cfg.macros[0].steps);
  }
});

test("Macros: packMacros throws FitError when a macro exceeds max region length", () => {
  const L = layout(demoImage());
  const tooLong = {
    id: "big",
    name: "TooBig",
    steps: Array.from({ length: 20 }, () => ({ t: "wheel" as const, up: true })),
  };
  assert.throws(() => packMacros([tooLong], L), FitError);
  assert.ok(macroRegions(L).every((r) => r.end <= 0x100 && r.start >= 0x3a));
  assert.equal(BUTTONS, 7);
});

test("Macros: encodeSteps and parseSteps handle delays > 255ms and end marker", () => {
  const words = encodeSteps([{ t: "delay", ms: 600 }, { t: "wheel", up: false }]);
  assert.equal(words[words.length - 1], C.end);
  const steps = parseSteps(words, 0, words.length);
  assert.deepEqual(steps, [{ t: "delay", ms: 600 }, { t: "wheel", up: false }]);
});

test("Keyboard: codeToHid, codeToModBit, hidKeyName, comboText", () => {
  assert.equal(codeToHid("KeyA"), 0x04);
  assert.equal(codeToHid("Digit0"), 0x27);
  assert.equal(codeToHid("F13"), 0x68);
  assert.equal(codeToHid("Numpad0"), 0x62);
  assert.equal(hidKeyName(0x04), "a");
  assert.equal(codeToModBit("MetaLeft"), MOD.cmd);
  assert.equal(codeToModBit("ControlRight"), 0x10);

  const prev = platform.value;
  try {
    platform.value = "mac";
    assert.equal(comboText(MOD.cmd | MOD.shift, [0x04]), "⇧⌘A");
    platform.value = "win";
    assert.equal(comboText(MOD.ctrl | MOD.shift, [0x04]), "Ctrl+Shift+A");
  } finally {
    platform.value = prev;
  }
});
