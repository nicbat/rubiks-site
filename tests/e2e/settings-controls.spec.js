import { test, expect, openSettings } from "./fixtures.js";

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 320, height: 720 },
  { width: 667, height: 375 },
]) {
  test(`Settings headings, reading panel and selectors keep the site styling at ${viewport.width}×${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => {
      localStorage.setItem(
        "last-layer.preferences.v1",
        JSON.stringify({ testData: true }),
      );
    });
    await page.goto("/settings");
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    await expect(
      nav.getByRole("button", { name: "Settings", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      page
        .getByRole("banner")
        .getByRole("button", { name: "Settings", exact: true }),
    ).toHaveCount(0);
    const spacing = await page.locator(".settings-card").evaluate((card) => {
      const panel = card.getBoundingClientRect();
      const nav = document.querySelector(".nav-wrap").getBoundingClientRect();
      return {
        left: panel.left - nav.left,
        right: panel.right - nav.right,
        gap: panel.top - nav.bottom,
      };
    });
    expect(Math.abs(spacing.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(spacing.right)).toBeLessThanOrEqual(1);
    expect(spacing.gap).toBeGreaterThanOrEqual(20);
    expect(spacing.gap).toBeLessThanOrEqual(32);
    await page.getByText("Advanced", { exact: true }).click();
    const settings = page.getByRole("region", {
      name: "Settings",
      exact: true,
    });
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      // The page follows the system theme asynchronously; wait for it before
      // reading theme-dependent styles.
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const cards = settings.locator('[data-slot="card"].settings-card');
      await expect(cards).toHaveCount(1);
      for (const card of await cards.all()) {
        const surface = await card.evaluate((element) => {
          const style = getComputedStyle(element);
          const box = element.getBoundingClientRect();
          return {
            background: style.backgroundColor,
            gradient: style.backgroundImage,
            top: style.getPropertyValue("--edge-top").trim(),
            bottom: style.getPropertyValue("--edge-bottom").trim(),
            deviceTop: style.getPropertyValue("--device-edge-top").trim(),
            deviceBottom: style.getPropertyValue("--device-edge-bottom").trim(),
            padding: parseFloat(style.paddingLeft),
            left: box.left,
            right: box.right,
          };
        });
        expect(
          surface.background,
          `${theme}: reading surface is opaque`,
        ).toMatch(/^rgb\(/);
        expect(surface.gradient).toContain("linear-gradient");
        expect(surface.top).toBe(surface.deviceTop);
        expect(surface.bottom).toBe(surface.deviceBottom);
        expect(surface.padding).toBeGreaterThanOrEqual(16);
        expect(surface.left).toBeGreaterThanOrEqual(0);
        expect(surface.right).toBeLessThanOrEqual(viewport.width);
      }
      // Headings use the display face: wide printed capitals by day, the
      // pixel face by night.
      for (const heading of await settings.getByRole("heading").all()) {
        expect(
          await heading.evaluate(
            (element) => getComputedStyle(element).fontFamily,
          ),
        ).toContain(theme === "dark" ? "Silkscreen" : "Martian Mono");
      }
      const selectors = [
        page.locator(".theme-options"),
        ...(await settings.getByRole("combobox").all()),
      ];
      expect(selectors).toHaveLength(4);
      for (const selector of selectors) {
        await selector.scrollIntoViewIfNeeded();
        const corners = await selector.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const contains = (x, y) =>
            element.contains(document.elementFromPoint(x, y));
          return {
            topLeft: contains(box.left + 1.5, box.top + 1.5),
            topRight: contains(box.right - 1.5, box.top + 1.5),
            bottomLeft: contains(box.left + 1.5, box.bottom - 1.5),
            bottomRight: contains(box.right - 1.5, box.bottom - 1.5),
          };
        });
        // Dog-eared by night; by day the small rounded corners still take
        // hits this close in.
        expect(corners).toEqual({
          topLeft: true,
          topRight: theme === "light",
          bottomLeft: theme === "light",
          bottomRight: true,
        });
      }
      for (const dropdown of await settings.getByRole("combobox").all()) {
        // Raised key shadows add a dark inset stripe across native dropdowns.
        expect(
          await dropdown.evaluate(
            (element) => getComputedStyle(element).boxShadow,
          ),
        ).not.toContain("inset");
        if (viewport.width === 1280) {
          await dropdown.hover();
          expect(
            await dropdown.evaluate(
              (element) => getComputedStyle(element).boxShadow,
            ),
          ).not.toContain("inset");
        }
      }
      await page.getByLabel("Time format", { exact: true }).focus();
      await expect(
        page.getByLabel("Time format", { exact: true }),
      ).toBeFocused();
    }
  });

  test(`theme positions switch on a pointer click at ${viewport.width}×${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.goto("/home");
    await openSettings(page);
    const group = page.getByRole("radiogroup", { name: "Color theme" });
    for (const [name, theme] of [
      ["Dark", "dark"],
      ["Light", "light"],
      ["System", "light"],
    ]) {
      // Click where a person would: the visible position label.
      const label = group.getByText(name, { exact: true });
      await label.scrollIntoViewIfNeeded();
      const box = await label.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(
        group.getByRole("radio", { name, exact: true }),
      ).toBeChecked();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const cell = group
        .locator(".theme-option")
        .filter({ has: page.getByRole("radio", { name, exact: true }) });
      await cell.scrollIntoViewIfNeeded();
      const geometry = await cell.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const target = element
          .querySelector('[role="radio"]')
          .getBoundingClientRect();
        const contains = (x, y) =>
          element.contains(document.elementFromPoint(x, y));
        return {
          corners: {
            topLeft: contains(box.left + 1.5, box.top + 1.5),
            topRight: contains(box.right - 1.5, box.top + 1.5),
            bottomLeft: contains(box.left + 1.5, box.bottom - 1.5),
            bottomRight: contains(box.right - 1.5, box.bottom - 1.5),
          },
          width: target.width,
          height: target.height,
        };
      });
      expect(geometry.corners).toEqual({
        topLeft: true,
        topRight: theme === "light",
        bottomLeft: theme === "light",
        bottomRight: true,
      });
      expect(geometry.width).toBeGreaterThanOrEqual(44);
      expect(geometry.height).toBeGreaterThanOrEqual(44);
    }
  });
}

// The nav row has its own day/night switch at the right of the keys (under
// them on phones). It sets Light or Dark outright, by pointer or keyboard,
// and the choice shows in Settings and survives a reload.
for (const viewport of [
  { width: 1280, height: 800 },
  { width: 320, height: 720 },
  { width: 667, height: 375 },
])
  test(`the nav row's theme switch flips the theme at ${viewport.width}×${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.goto("/home");
    const html = page.locator("html");
    const toggle = page.getByRole("switch", { name: "Dark mode", exact: true });
    await expect(html).toHaveAttribute("data-theme", "light");
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    // It is not a destination.
    await expect(
      page
        .getByRole("navigation", { name: "Main navigation" })
        .getByRole("switch"),
    ).toHaveCount(0);
    const layout = () =>
      toggle.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const row = el.parentElement.getBoundingClientRect();
        const keys = [...el.parentElement.querySelectorAll("nav button")].map(
          (key) => key.getBoundingClientRect(),
        );
        const cap = el.querySelector(".theme-switch-cap");
        const capBox = cap.getBoundingClientRect();
        const track = el
          .querySelector(".theme-switch-track")
          .getBoundingClientRect();
        return {
          width: box.width,
          height: box.height,
          rightGap: row.right - box.right,
          top: box.top,
          bottom: box.bottom,
          left: box.left,
          firstRowTop: Math.min(...keys.map((key) => key.top)),
          firstRowBottom: Math.min(...keys.map((key) => key.bottom)),
          keysBottom: Math.max(...keys.map((key) => key.bottom)),
          keysRight: Math.max(
            ...keys
              .filter((key) => key.top < box.bottom && key.bottom > box.top)
              .map((key) => key.right),
            -Infinity,
          ),
          capInTrack:
            capBox.left >= track.left &&
            capBox.right <= track.right &&
            capBox.top >= track.top &&
            capBox.bottom <= track.bottom,
          capSide:
            capBox.left + capBox.width / 2 < track.left + track.width / 2
              ? "left"
              : "right",
          icons: [...cap.querySelectorAll("svg")].filter(
            (svg) => getComputedStyle(svg).display !== "none",
          ).length,
          fits: document.documentElement.scrollWidth <= innerWidth,
        };
      });
    const check = async (side) => {
      const look = await layout();
      expect(look.width).toBeGreaterThanOrEqual(44);
      expect(look.height).toBeGreaterThanOrEqual(44);
      expect(
        Math.abs(look.rightGap),
        "aligned to the row's right",
      ).toBeLessThan(1);
      if (viewport.width > 700) {
        // On the keys' first row, clear of every key beside it.
        expect(look.top).toBeLessThan(look.firstRowBottom);
        expect(look.bottom).toBeGreaterThan(look.firstRowTop);
        expect(look.keysRight).toBeLessThanOrEqual(look.left);
      } else expect(look.top).toBeGreaterThanOrEqual(look.keysBottom);
      expect(look.capInTrack, "the cap stays in its track").toBe(true);
      expect(look.capSide).toBe(side);
      expect(look.icons, "one icon on the cap").toBe(1);
      expect(look.fits, "no sideways scrolling").toBe(true);
    };
    await check("left");
    await toggle.click();
    await expect(html).toHaveAttribute("data-theme", "dark");
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await check("right");
    expect(
      await page.evaluate(() => localStorage.getItem("last-layer-theme")),
    ).toBe("dark");
    // The explicit choice outlasts a reload, whatever the device asks for.
    await page.reload();
    await expect(html).toHaveAttribute("data-theme", "dark");
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    // The keyboard flips it back, and Settings shows the same choice.
    await toggle.focus();
    await page.keyboard.press("Space");
    await expect(html).toHaveAttribute("data-theme", "light");
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(toggle).toBeFocused();
    await check("left");
    await openSettings(page);
    await expect(
      page
        .getByRole("radiogroup", { name: "Color theme" })
        .getByRole("radio", { name: "Light", exact: true }),
    ).toBeChecked();
  });

// With System chosen, the switch follows the device until it is used.
test("the theme switch follows the system theme until it is used", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/home");
  const toggle = page.getByRole("switch", { name: "Dark mode", exact: true });
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await expect(toggle).toHaveAttribute("aria-checked", "true");
});

test("toggle caps sit centered in their tracks when off and on", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/home");
  await openSettings(page);
  const toggle = page.getByRole("checkbox", {
    name: "Show PLL movement arrows",
  });
  for (const state of ["on", "off"]) {
    if (state === "on") await toggle.check();
    else await toggle.uncheck();
    const gaps = await toggle.evaluate((button) => {
      const track = button.querySelector(".checkbox-indicator");
      const cap = getComputedStyle(track, "::after");
      const border = (side) => parseFloat(cap[`border${side}Width`]);
      const outer = (size, a, b) =>
        cap.boxSizing === "border-box"
          ? parseFloat(cap[size])
          : parseFloat(cap[size]) + border(a) + border(b);
      const height = outer("height", "Top", "Bottom");
      const width = outer("width", "Left", "Right");
      const shift = new DOMMatrixReadOnly(cap.transform).m41;
      const top = parseFloat(cap.top);
      const left = parseFloat(cap.left) + shift;
      return {
        top,
        bottom: track.clientHeight - top - height,
        left,
        right: track.clientWidth - left - width,
      };
    });
    expect(gaps.bottom, `${state}: vertical gaps match`).toBeCloseTo(gaps.top);
    expect(gaps.top).toBeGreaterThanOrEqual(0);
    // The cap rests against one end with the same gap it keeps vertically.
    const end = state === "on" ? gaps.right : gaps.left;
    expect(end, `${state}: end gap matches`).toBeCloseTo(gaps.top);
  }
});
