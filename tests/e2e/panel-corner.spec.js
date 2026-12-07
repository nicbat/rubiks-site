import { test, expect } from "./fixtures.js";

// By night, framed rectangles are dog-eared at the top right and bottom left.
// Each angled edge must match the straight frame, and hover lighting must
// treat it like any other edge. By day the cuts are sanded down into small,
// even rounded corners.

// The 45° frame cuts belong to the dark theme only.

async function courseCard(page, { theme = "dark", hover = true } = {}) {
  await page.setViewportSize({ width: 1024, height: 760 });
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  await page.goto("/courses");
  const card = page.locator(".course-card").first();
  await card.scrollIntoViewIfNeeded();
  const box = await card.boundingBox();
  if (hover)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  else await page.mouse.move(1, 1);
  const frame = await card.evaluate((el) => ({
    width: parseFloat(getComputedStyle(el).borderBottomWidth),
    color: getComputedStyle(el).borderBottomColor,
    cut: parseFloat(getComputedStyle(el).getPropertyValue("--cut")),
  }));
  const corners = {
    topRight: { x: box.x + box.width, y: box.y, dx: -1, dy: 1 },
    bottomLeft: { x: box.x, y: box.y + box.height, dx: 1, dy: -1 },
  };
  return { box, frame, corners };
}

// Reads RGB pixels from a CSS-pixel screenshot of the region around a
// corner, decoding the PNG in the page.
async function pixels(page, corner, coordinates) {
  const clip = { x: corner.x - 40, y: corner.y - 40, width: 80, height: 80 };
  const png = await page.screenshot({ clip, scale: "css" });
  return page.evaluate(
    async ({ data, clip, coordinates }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0);
      return coordinates.map(([x, y]) =>
        Array.from(
          context
            .getImageData(Math.floor(x - clip.x), Math.floor(y - clip.y), 1, 1)
            .data.slice(0, 3),
        ),
      );
    },
    { data: png.toString("base64"), clip, coordinates },
  );
}

const brightness = (rgb) => Math.max(...rgb);
// A point `along` px in from the corner along both of its edges.
const near = ({ x, y, dx, dy }, along) => [x + dx * along, y + dy * along];

test("hovered panel glow follows both dog-eared corners", async ({ page }) => {
  const { corners } = await courseCard(page);
  for (const [name, corner] of Object.entries(corners)) {
    // Points beyond the 45° cut: past its midpoint, just outside the edge
    // near the corner, and the square corner itself.
    const outside = await pixels(page, corner, [
      near(corner, 3),
      [corner.x + corner.dx * 4, corner.y - corner.dy * 2],
      [corner.x - corner.dx, corner.y - corner.dy],
    ]);
    // The dark page is black with faint grid lines; any edge, ring or glow
    // pixel is far brighter.
    for (const [index, rgb] of outside.entries())
      expect(
        brightness(rgb),
        `${name} point ${index} shows page only`,
      ).toBeLessThan(48);
  }
});

test("light panels are raised molding that stays still under the pointer", async ({
  page,
}) => {
  const read = (card) =>
    card.evaluate((el) => {
      const css = getComputedStyle(el);
      const light = (color) =>
        color
          .match(/\d+/g)
          .slice(0, 3)
          .reduce((sum, value) => sum + Number(value), 0);
      return {
        top: light(css.borderTopColor),
        left: light(css.borderLeftColor),
        bottom: light(css.borderBottomColor),
        right: light(css.borderRightColor),
        face: light(css.backgroundColor),
        shadow: css.boxShadow,
      };
    });
  await courseCard(page, { theme: "light", hover: false });
  const card = page.locator(".course-card").first();
  const rest = await read(card);
  // Lit along the top and left, shaded along the bottom and right: a bevel
  // around the face, not an outline darker than it on every side.
  expect(rest.top).toBeGreaterThan(rest.face);
  expect(rest.left).toBeGreaterThan(rest.face);
  expect(rest.bottom).toBeLessThan(rest.face);
  expect(rest.right).toBeLessThan(rest.face);
  expect(rest.shadow, "a soft, blurred shadow").toMatch(
    /\) 0px \d+px [1-9]\d*px/,
  );
  if (!(await page.evaluate(() => matchMedia("(hover: hover)").matches)))
    return;
  const box = await card.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  expect(await read(card), "panels are not controls; no hover glow").toEqual(
    rest,
  );
});

test("each angled edge is as thick as the straight frame", async ({ page }) => {
  // Dark mode at rest: a gray frame between a near-black panel and the black
  // page, with no glow to blur the measurement.
  const { box, frame, corners } = await courseCard(page, {
    theme: "dark",
    hover: false,
  });
  const span = Array.from({ length: 16 }, (_, i) => i);
  const bottom = box.y + box.height;
  // A vertical scan across the bottom frame, well away from both corners.
  const across = span.map((i) => [box.x + box.width / 2, bottom - 12 + i]);
  // The frame's brightness, and the brighter of the panel and page beside it
  // (a 3×3 patch's darkest pixel skips grid lines).
  const high = Math.max(...frame.color.match(/\d+/g).slice(0, 3).map(Number));
  const patch = (x, y) =>
    [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => [x + dx, y + dy]));
  const darkest = async (x, y) =>
    Math.min(
      ...(await pixels(page, { x, y }, patch(x, y))).map((rgb) =>
        Math.max(...rgb),
      ),
    );
  const low = Math.max(
    await darkest(box.x + box.width / 2, bottom - 20),
    await darkest(box.x + box.width / 2, bottom + 20),
  );
  expect(high - low, "frame stands out from panel and page").toBeGreaterThan(
    20,
  );
  // Coverage sums how much of the frame each scan crosses: 0 for the panel
  // or page, 1 for a full frame pixel, partial for antialiased edge pixels.
  const coverage = (row) =>
    row.reduce((sum, rgb) => {
      const level = Math.max(...rgb);
      return sum + Math.min(1, Math.max(0, (level - low) / (high - low)));
    }, 0);
  const straightWidth = coverage(
    await pixels(page, { x: across[0][0], y: bottom }, across),
  );
  expect(straightWidth).toBeGreaterThan(frame.width - 0.75);
  for (const [name, corner] of Object.entries(corners)) {
    // A horizontal scan across the angled edge, halfway along the cut.
    const y = corner.y + (corner.dy * frame.cut) / 2;
    const x = corner.x + (corner.dx * frame.cut) / 2;
    const diagonal = span.map((i) => [x - 8 + i, y]);
    // A horizontal scan crosses a 45° line √2 times its perpendicular width.
    const angledWidth =
      coverage(await pixels(page, corner, diagonal)) / Math.SQRT2;
    expect(angledWidth, `${name} edge matches the frame`).toBeGreaterThan(
      straightWidth - 0.6,
    );
    expect(angledWidth).toBeLessThan(straightWidth + 0.6);
  }
});

test("hover lighting is the same outside straight and angled edges", async ({
  page,
}) => {
  const { box, frame, corners } = await courseCard(page);
  const step = 4 / Math.SQRT2;
  // The darkest pixel in a 3×3 patch ignores 1px grid lines; only a halo
  // lifts the whole patch.
  const patch = ([x, y]) =>
    [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => [x + dx, y + dy]));
  const floor = async (corner, point) =>
    Math.min(...(await pixels(page, corner, patch(point))).map(brightness));
  // 4px out from the right frame, away from the corner.
  const right = { x: box.x + box.width, y: box.y + 30 };
  const besideStraight = await floor(right, [right.x + 4, right.y]);
  for (const [name, corner] of Object.entries(corners)) {
    // 4px out from the middle of the angled edge along its normal.
    const [x, y] = near(corner, frame.cut / 2);
    const beyondAngle = await floor(corner, [
      x - corner.dx * step,
      y - corner.dy * step,
    ]);
    expect(
      Math.abs(besideStraight - beyondAngle),
      `${name} halo matches the straight edge`,
    ).toBeLessThan(12);
  }
});

test("the header, its controls, nav keys, buttons and panels share their corners", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 760 });
  await page.goto("/courses");
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  const targets = {
    header: page.locator(".header"),
    "header controls": page.locator(".header-actions"),
    "settings key": page.getByRole("button", { name: "Settings" }),
    "current nav key": navigation.getByRole("button", { name: "Courses" }),
    "course card": page.locator(".course-card").first(),
    "card button": page.locator(".course-card .secondary").first(),
  };
  for (const theme of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    for (const [name, target] of Object.entries(targets)) {
      await target.scrollIntoViewIfNeeded();
      // Clipped and rounded-off areas do not receive hits. A point 0.45 cuts
      // in from each corner along the diagonal lies inside a 45° cut but
      // outside a small rounded corner, so hits there show which corners are
      // cut.
      const { hits, radii, cut } = await target.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        const cut = parseFloat(style.getPropertyValue("--cut"));
        const d = cut * 0.45;
        const inside = (x, y) => el.contains(document.elementFromPoint(x, y));
        return {
          cut,
          hits: {
            topLeft: inside(r.left + d, r.top + d),
            topRight: inside(r.right - d, r.top + d),
            bottomLeft: inside(r.left + d, r.bottom - d),
            bottomRight: inside(r.right - d, r.bottom - d),
          },
          radii: [
            style.borderTopLeftRadius,
            style.borderTopRightRadius,
            style.borderBottomLeftRadius,
            style.borderBottomRightRadius,
          ].map(parseFloat),
        };
      });
      if (theme === "dark") {
        expect(hits, `${theme} ${name} is dog-eared`).toEqual({
          topLeft: true,
          topRight: false,
          bottomLeft: false,
          bottomRight: true,
        });
        expect(radii, `${theme} ${name} corners are square`).toEqual([
          0, 0, 0, 0,
        ]);
      } else {
        expect(hits, `${theme} ${name} has no cut corners`).toEqual({
          topLeft: true,
          topRight: true,
          bottomLeft: true,
          bottomRight: true,
        });
        // Sanded down, not bubbly: all four corners alike, and small beside
        // the cut they replace.
        expect(new Set(radii).size, `${theme} ${name} corners match`).toBe(1);
        expect(
          radii[0],
          `${theme} ${name} corners are rounded`,
        ).toBeGreaterThan(1);
        expect(radii[0]).toBeLessThan(cut / 2);
      }
    }
  }
});

test("dark nav keys have no bottom band and frame and glow in their own color", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 760 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/courses");
  await page.mouse.move(1, 1);
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  for (const key of await navigation.getByRole("button").all()) {
    const { frame, chip } = await key.evaluate((el) => ({
      frame: getComputedStyle(el).borderBottomColor,
      // The current key fills its face with the color and inks its chip.
      chip: el.hasAttribute("aria-current")
        ? getComputedStyle(el).backgroundColor
        : getComputedStyle(el, "::before").backgroundColor,
    }));
    expect(frame, await key.textContent()).toBe(chip);
  }

  // Just inside the bottom frame, the face runs right down to the border.
  const noBottomBand = async (key, state) => {
    const box = await key.boundingBox();
    const x = box.x + box.width / 2;
    const bottom = box.y + box.height;
    const face = await pixels(page, { x, y: bottom }, [
      [x, bottom - 9],
      [x, bottom - 6],
      [x, bottom - 4],
      [x, bottom - 3],
    ]);
    // Hover glow may brighten the edge; a band would darken it.
    for (const rgb of face.slice(1))
      expect(
        Math.max(...face[0]) - Math.max(...rgb),
        `no dark band above the bottom frame ${state}`,
      ).toBeLessThan(10);
  };
  await noBottomBand(
    navigation.getByRole("button", { name: "Dashboard" }),
    "at rest",
  );

  // Touch devices have no hover state.
  if (!(await page.evaluate(() => matchMedia("(hover: hover)").matches)))
    return;
  // Timer is last, so nothing else lights the page beside it.
  const timer = navigation.getByRole("button", { name: "Timer" });
  const box = await timer.boundingBox();
  const right = box.x + box.width;
  const cut = await timer.evaluate((el) =>
    parseFloat(getComputedStyle(el).getPropertyValue("--cut")),
  );
  const corner = { x: right, y: box.y };
  const step = 4 / Math.SQRT2;
  const points = [
    // 6px in from the right frame, at mid-height.
    [right - 6, box.y + box.height / 2],
    // 4px out from the right frame, and 4px out from the angled edge.
    [right + 4, box.y + box.height / 2],
    [right - cut / 2 + step, box.y + cut / 2 - step],
  ];
  const before = await pixels(page, corner, points);
  await timer.hover();
  await expect
    .poll(
      async () => {
        const [inside] = await pixels(page, corner, points);
        return inside[0] - before[0][0];
      },
      { message: "Timer glows red inside its frame" },
    )
    .toBeGreaterThan(20);
  const [inside, besideStraight, beyondAngle] = await pixels(
    page,
    corner,
    points,
  );
  const rise = inside.map((v, i) => v - before[0][i]);
  expect(rise.indexOf(Math.max(...rise)), "Timer glow is red").toBe(0);
  // Outside, the straight and angled edges light the page alike.
  expect(
    Math.abs(Math.max(...besideStraight) - Math.max(...beyondAngle)),
    "halo matches on straight and angled edges",
  ).toBeLessThan(12);
  await noBottomBand(timer, "on hover");
});

test("dark filled keys keep their light inside the cut corners", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 760 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  // Outside, the page beside a straight edge and beyond an angled edge
  // match; a box-shadow halo would light only the first.
  const evenOutside = async (key, state) => {
    const box = await key.boundingBox();
    const right = box.x + box.width;
    const cut = await key.evaluate((el) =>
      parseFloat(getComputedStyle(el).getPropertyValue("--cut")),
    );
    const step = 4 / Math.SQRT2;
    const [besideStraight, beyondAngle] = await pixels(
      page,
      { x: right, y: box.y },
      [
        [right + 4, box.y + box.height / 2],
        [right - cut / 2 + step, box.y + cut / 2 - step],
      ],
    );
    expect(
      Math.abs(Math.max(...besideStraight) - Math.max(...beyondAngle)),
      `${await key.textContent()} glow is even ${state}`,
    ).toBeLessThan(12);
  };

  await page.goto("/courses");
  await page.mouse.move(1, 1);
  const current = page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Courses" });
  await evenOutside(current, "on the current page");
  // The current key is one flat fill: no paler rim just inside its frame.
  const box = await current.boundingBox();
  const right = box.x + box.width;
  const y = box.y + box.height / 2;
  const [rim, face] = await pixels(page, { x: right, y }, [
    [right - 4, y],
    [right - 12, y],
  ]);
  expect(
    Math.max(...rim.map((v, i) => Math.abs(v - face[i]))),
    "current key fill is even up to its frame",
  ).toBeLessThan(10);

  await page.goto("/home");
  await page.mouse.move(1, 1);
  const explore = page.getByRole("button", { name: /Start Beginner/ });
  await evenOutside(explore, "at rest");
  if (await page.evaluate(() => matchMedia("(hover: hover)").matches)) {
    await explore.hover();
    await evenOutside(explore, "on hover");
  }
});

test("the header and its tray are framed in the brand gradient", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 760 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/courses");
  await page.mouse.move(1, 1);
  const header = page.locator(".header");
  const tray = page.locator(".header-actions");
  // Frames are thinner by day (1px) than by night (2px), so measure the nav
  // keys in each theme.
  const navKeyWidth = () =>
    page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name: "Timer" })
      .evaluate((el) => getComputedStyle(el).borderTopWidth);
  let keyWidth = await navKeyWidth();
  // The frame matches the nav keys' width. By day the header is raised
  // molding with a soft shadow below it, not a hard offset; by night it
  // casts none.
  await expect(header).toHaveCSS("border-top-width", keyWidth);
  const shadow = await header.evaluate((el) => getComputedStyle(el).boxShadow);
  expect(shadow).not.toBe("none");
  // No hard offset: nothing with a sideways offset and zero blur.
  expect(shadow).not.toMatch(/\) [1-9]\d*px [1-9]\d*px 0px/);
  expect(shadow, "a soft, blurred shadow").toMatch(/\) 0px \d+px [1-9]\d*px/);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await expect(header).toHaveCSS("box-shadow", "none");
  keyWidth = await navKeyWidth();
  await expect(header).toHaveCSS("border-top-width", keyWidth);
  await expect(tray).toHaveCSS("border-top-width", keyWidth);
  // Painted frames: pink (red-led) along the top edge, purple (blue-led)
  // along the bottom, for the header and the tray alike.
  for (const [name, locator] of [
    ["header", header],
    ["tray", tray],
  ]) {
    const box = await locator.boundingBox();
    const x = box.x + box.width / 2;
    // Crop below the edge so the crop never starts above the page.
    const [top] = await pixels(page, { x, y: box.y + 40 }, [[x, box.y + 1]]);
    const [bottom] = await pixels(page, { x, y: box.y + box.height }, [
      [x, box.y + box.height - 1],
    ]);
    expect(top[0], `${name} top edge is pink`).toBeGreaterThan(top[2]);
    expect(top[0], `${name} top edge is bright`).toBeGreaterThan(180);
    expect(bottom[2], `${name} bottom edge is purple`).toBeGreaterThan(
      bottom[0],
    );
  }
  // The keys keep their neutral frames rather than the brand gradient.
  for (const key of await tray.locator(".icon-button").all()) {
    await expect(key).toHaveCSS("border-top-width", keyWidth);
    await expect(key).toHaveCSS("border-top-color", "rgb(107, 107, 116)");
  }
});
