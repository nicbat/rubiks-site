import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// The themes are separate identities: by day, a molded beige case with
// charcoal-bezeled displays (docs/light-mode-brief.md); by night, black
// plates framed in the neon brand gradient. These checks
// resolve tokens.css as each theme sees it and compare outcomes (colors and
// contrast), so a palette can change as long as each identity holds.
const css = await readFile(
  new URL("../src/tokens.css", import.meta.url),
  "utf8",
);

function declarations(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} block exists`);
  const body = css.slice(start, css.indexOf("\n}", start));
  const tokens = {};
  for (const [, name, value] of body
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .matchAll(/(--[\w-]+):\s*([^;]+);/g))
    tokens[name] = value.replace(/\s+/g, " ").trim();
  return tokens;
}

const light = declarations(":root");
const dark = { ...light, ...declarations(':root[data-theme="dark"]') };

function resolve(theme, value, seen = new Set()) {
  return value.replace(/var\((--[\w-]+)\)/g, (_, name) => {
    assert.ok(!seen.has(name), `${name} does not refer to itself`);
    assert.ok(name in theme, `${name} is defined`);
    return resolve(theme, theme[name], new Set([...seen, name]));
  });
}
const color = (theme, name) => {
  let value = resolve(theme, `var(${name})`).toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(value))
    value = `#${[...value.slice(1)].map((c) => c + c).join("")}`;
  assert.match(value, /^#[0-9a-f]{6}$/, `${name} is an opaque color`);
  return value;
};
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("every token the dark theme sets also has a light value", () => {
  const darkOnly = Object.keys(declarations(':root[data-theme="dark"]')).filter(
    (name) => !(name in light),
  );
  assert.deepEqual(darkOnly, []);
});

test("light is a molded beige case, not black and neon", () => {
  for (const name of ["--page", "--plate", "--tray", "--solved-face"])
    assert.ok(
      luminance(color(light, name)) > 0.4,
      `${name} is light by day (${color(light, name)})`,
    );
  // Faceplates are the same molding as every other panel.
  assert.equal(color(light, "--plate"), color(light, "--surface"));
  // Frames are a bevel lit from above, never an ink outline or neon.
  const top = color(light, "--device-edge-top");
  const bottom = color(light, "--device-edge-bottom");
  assert.ok(luminance(top) > luminance(color(light, "--surface")));
  assert.ok(luminance(bottom) < luminance(color(light, "--surface")));
  assert.ok(luminance(bottom) > 0.2, `bevel shade ${bottom} is not ink`);
  // Dark is reserved for display bezels: the start-light pods wear one.
  assert.equal(color(light, "--lamp-housing"), color(light, "--bezel"));
  assert.ok(luminance(color(light, "--bezel")) < 0.05);
  // Headings print in ink; blue is kept for links, focus and selection.
  assert.equal(color(light, "--title"), color(light, "--ink"));
  assert.notEqual(color(light, "--blue"), color(light, "--ink"));
  // Primary actions are taupe modifier keys, not a sticker color.
  assert.equal(
    resolve(light, "var(--signal-face)"),
    resolve(light, "var(--mod-key-face)"),
  );
  assert.ok(
    contrast(color(light, "--signal-ink"), color(light, "--mod-key")) >= 4.5,
  );
  // One indicator green, distinct from the unlit LED. The nav keys' own
  // LEDs light in the night theme's sticker colors, one per cube face.
  assert.notEqual(color(light, "--led-on"), color(light, "--bulb-off"));
  const leds = ["red", "orange", "yellow", "green", "blue", "white"].map(
    (face) => {
      const led = color(light, `--led-${face}`);
      assert.equal(led, color(dark, `--cube-${face}`), `${face} nav LED`);
      assert.notEqual(led, color(light, "--bulb-off"));
      return led;
    },
  );
  assert.equal(new Set(leds).size, 6);
  assert.notEqual(color(light, "--flame-top"), color(dark, "--brand-top"));
  // The cube's plastic between stickers stays black.
  assert.ok(luminance(color(light, "--housing")) < 0.01);
  // A pressed nav switch's label stays readable on its shaded face.
  assert.ok(
    contrast(color(light, "--key-ink"), color(light, "--switch-sunk-face")) >=
      4.5,
  );
});

test("dark keeps its black plates and neon brand frames", () => {
  for (const name of ["--plate", "--lamp-housing", "--tray", "--solved-face"])
    assert.ok(luminance(color(dark, name)) < 0.01, `${name} is black by night`);
  assert.equal(color(dark, "--brand-top"), "#ff2a6d");
  assert.equal(color(dark, "--brand-bottom"), "#9d3cff");
  assert.equal(color(dark, "--device-edge-top"), "#ff2a6d");
  assert.equal(color(dark, "--device-edge-bottom"), "#9d3cff");
  assert.equal(color(dark, "--flame-top"), "#ff2a6d");
});

test("by night, recesses stand apart from the black that holds them", () => {
  // The function-key tray on the page, and Today's window on its plate.
  assert.ok(contrast(color(dark, "--well"), color(dark, "--page")) >= 1.1);
  assert.ok(
    contrast(color(dark, "--instrument-lcd"), color(dark, "--plate")) >= 1.1,
  );
  // Each is a hue, not a grey: violet for wells, green for the window.
  const channels = (hex) =>
    [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [wellR, wellG, wellB] = channels(color(dark, "--well"));
  assert.ok(wellB > wellR && wellR > wellG);
  const [lcdR, lcdG, lcdB] = channels(color(dark, "--instrument-lcd"));
  assert.ok(lcdG > lcdR && lcdG > lcdB);
  // Readouts stay readable on the window in both themes.
  for (const theme of [light, dark])
    assert.ok(
      contrast(color(theme, "--lcd-ink"), color(theme, "--instrument-lcd")) >=
        4.5,
    );
});

test("a diagram's unlit squares stay visible in a well", () => {
  for (const theme of [light, dark]) {
    const onPanel = contrast(
      color(theme, "--diagram-muted"),
      color(theme, "--surface"),
    );
    const inWell = contrast(
      color(theme, "--well-diagram-muted"),
      color(theme, "--well"),
    );
    // At least as clear as on a panel, and never the well's own tone.
    assert.ok(
      inWell >= onPanel,
      `${inWell} in the well, ${onPanel} on a panel`,
    );
    assert.ok(inWell >= 1.3);
  }
});

test("text on each theme's surfaces stays readable", () => {
  const pairs = [
    ["--ink", "--page"],
    ["--muted", "--page"],
    ["--muted", "--surface"],
    ["--ink", "--well"],
    ["--muted", "--well"],
    ["--title", "--page"],
    ["--title", "--surface"],
    ["--blue", "--surface"],
    ["--key-ink", "--key"],
    ["--plate-ink", "--plate"],
    ["--plate-muted", "--plate"],
    ["--plate-title", "--plate"],
    ["--plate-ink", "--plate-key"],
    ["--mod-ink", "--mod-key"],
    ["--lcd-ink", "--lcd-bg"],
    // The Dashboard's Today instrument.
    ["--instrument-label", "--bezel"],
    ["--instrument-ink", "--bezel"],
  ];
  for (const [name, theme] of [
    ["light", light],
    ["dark", dark],
  ])
    for (const [text, surface] of pairs) {
      const ratio = contrast(color(theme, text), color(theme, surface));
      assert.ok(
        ratio >= 4.5,
        `${name}: ${text} on ${surface} is ${ratio.toFixed(2)}:1`,
      );
    }
});

test("light corners are sanded down; dark corners keep their sharp cuts", () => {
  const number = (theme, name) => Number(resolve(theme, `var(${name})`));
  // By day: no cuts, and a rounding well under half of each cut, so frames
  // stay angular rather than bubbly.
  assert.equal(number(light, "--chamfer"), 0);
  const rounding = number(light, "--rounding");
  assert.ok(rounding > 0 && rounding < 0.5, `rounding ${rounding}`);
  assert.equal(resolve(light, "var(--frame-image)"), "none");
  // By night: full cuts, square corners and the original control radii.
  assert.equal(number(dark, "--chamfer"), 1);
  assert.equal(number(dark, "--rounding"), 0);
  assert.equal(resolve(dark, "var(--radius)"), "2px");
  assert.equal(resolve(dark, "var(--radius-lg)"), "2px");
});

test("light frames are a fine seam; dark keeps its 2px neon frames", () => {
  assert.equal(resolve(light, "var(--frame-width)"), "1px");
  assert.equal(resolve(dark, "var(--frame-width)"), "2px");
});

test("light headings use printed capitals; dark keeps the pixel face", () => {
  const value = (theme, name) => resolve(theme, `var(${name})`);
  assert.doesNotMatch(value(light, "--font-display"), /Silkscreen/);
  assert.match(value(light, "--font-display"), /^"Martian Mono Variable"/);
  assert.ok(Number(value(light, "--display-weight")) >= 600);
  assert.match(value(dark, "--font-display"), /^"Silkscreen"/);
  assert.equal(value(dark, "--display-weight"), "400");
  assert.equal(value(dark, "--display-stretch"), "100%");
});
