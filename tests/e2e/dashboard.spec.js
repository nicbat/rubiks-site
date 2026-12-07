import { test, expect, seed, saved, openProgress } from "./fixtures.js";
import { captureScreenshot } from "./screenshots.js";

const navigation = (page) =>
  page.getByRole("navigation", { name: "Main navigation" });

test("Dashboard is the single landing destination and preserves old links and history", async ({
  page,
}) => {
  for (const path of ["/", "/dashboard", "/home", "/#/dashboard", "/#/home"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/home$/);
    await expect(navigation(page).getByRole("button")).toHaveText([
      "Dashboard",
      "Courses",
      "Profile",
      "Timer",
      "About",
      "Settings",
    ]);
    await expect(
      navigation(page).getByRole("button", {
        name: "Dashboard",
        exact: true,
      }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      page.getByRole("heading", { name: "Continue learning", exact: true }),
    ).toBeVisible();
    await expect(
      page.locator(".study-card, .learning-starter, #practice-method"),
    ).toHaveCount(0);
    await expect(page.locator(".dashboard-today")).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Quick actions" }),
    ).toBeVisible();
  }
  await page
    .getByRole("button", { name: "View progress", exact: true })
    .click();
  await expect(page).toHaveURL(/\/progress$/);
  await expect(
    page.getByRole("heading", { name: "Activity heatmap" }),
  ).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/home$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/progress$/);
  await page.getByRole("link", { name: "Last Layer" }).click();
  await expect(page).toHaveURL(/\/home$/);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toHaveCount(1);
});

test("a new learner can start Beginner or CFOP without duplicate course panels", async ({
  page,
}) => {
  await page.goto("/home");
  await expect(
    page.getByRole("button", { name: "Open CFOP", exact: true }),
  ).toHaveCount(1);
  await page
    .getByRole("button", { name: "Start Beginner", exact: true })
    .click();
  await expect(page).toHaveURL(/\/courses\/beginner\//);
  await navigation(page)
    .getByRole("button", { name: "Dashboard", exact: true })
    .click();
  const resume = page.getByRole("group", { name: "Beginner", exact: true });
  await expect(
    resume.getByRole("button", { name: "Continue course" }),
  ).toHaveCount(1);
  await resume.getByRole("button", { name: "Continue course" }).click();
  await expect(page).toHaveURL(/\/courses\/beginner\//);
});

test("recent activity combines local dates and penalties, and tools retain their destinations", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-10-17T12:00:00") });
  await seed(page);
  await page.evaluate(() => {
    const solve = (id, day, elapsed, penalty) => ({
      id,
      cubeId: null,
      elapsed,
      date: `${day}T10:00:00Z`,
      day,
      scramble: Array(10).fill("R U").join(" "),
      ...(penalty ? { penalty } : {}),
    });
    localStorage.setItem(
      "last-layer.solves.v1",
      JSON.stringify([
        solve("yesterday", "2026-10-16", 50000),
        solve("plus-two", "2026-10-17", 30000, "+2"),
        solve("dnf", "2026-10-17", 20000, "dnf"),
      ]),
    );
  });
  await page.reload();
  await navigation(page)
    .getByRole("button", { name: "Dashboard", exact: true })
    .click();
  const recent = page.getByRole("region", {
    name: "Recent activity",
    exact: true,
  });
  await expect(page.locator(".dashboard-today dd")).toHaveText([
    "0",
    "2",
    "32.00",
  ]);
  await expect(recent.getByRole("listitem").first()).toHaveText(
    /2026-10-17\s*0 practice attempts · 2\s+solves/,
  );
  const original = await saved(page);
  const tools = page.getByRole("navigation", { name: "Quick actions" });
  const viewCase = page
    .locator(".dashboard-case")
    .getByRole("button", { name: "View case", exact: true });
  await viewCase.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(viewCase).toBeFocused();
  for (const [name, url] of [
    ["Start timer", /\/timer$/],
    ["Browse algorithms", /\/library\//],
    ["PLL quiz", /\/pll-quiz$/],
  ]) {
    await tools
      .getByRole("button", { name: new RegExp(`^${name}\\b`) })
      .click();
    await expect(page).toHaveURL(url);
    await navigation(page)
      .getByRole("button", { name: "Dashboard", exact: true })
      .click();
  }
  expect(await saved(page)).toEqual(original);
});

for (const theme of ["light", "dark"])
  for (const viewport of [
    { width: 320, height: 720 },
    { width: 667, height: 375 },
  ])
    test(`consolidated learning actions fit ${viewport.width}x${viewport.height} ${theme}`, async ({
      page,
    }, info) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript(
        (theme) => localStorage.setItem("last-layer-theme", theme),
        theme,
      );
      await seed(page);
      const before = await saved(page);
      await navigation(page)
        .getByRole("button", { name: "Dashboard", exact: true })
        .click();
      for (const control of await page
        .locator("main button, main [role='combobox']")
        .all()) {
        await control.scrollIntoViewIfNeeded();
        const box = await control.boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(-1);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
        // Firefox can report a 44px target as 43.999969 after scrolling.
        // Normalize floating-point noise while retaining the 44px minimum.
        expect(Math.round(box.height * 1000) / 1000).toBeGreaterThanOrEqual(44);
      }
      await captureScreenshot(page, {
        path: info.outputPath("my-learning.png"),
        fullPage: true,
      });
      await page
        .getByRole("button", { name: "Open learning set", exact: true })
        .click();
      await expect(page).toHaveURL(/\/home\/study$/);
      await expect(page.locator(".study-card")).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(/\/home$/);
      const practice = page
        .getByRole("navigation", { name: "Quick actions" })
        .getByRole("button", { name: /^Hidden practice/ });
      await practice.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/home\/practice$/);
      await expect(
        page.getByRole("combobox", { name: "Practice method", exact: true }),
      ).toBeVisible();
      await expect(page.locator(".study-card, .dashboard-case")).toHaveCount(0);
      await page.reload();
      for (const control of await page
        .locator("main button, main [role='combobox']")
        .all()) {
        await control.scrollIntoViewIfNeeded();
        const box = await control.boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(-1);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
        // Firefox can report a 44px target as 43.999969 after scrolling.
        // Normalize floating-point noise while retaining the 44px minimum.
        expect(Math.round(box.height * 1000) / 1000).toBeGreaterThanOrEqual(44);
      }
      await page.getByRole("button", { name: "Start hidden practice" }).click();
      await expect(page).toHaveURL(/\/practice$/);
      await expect(
        page.locator(
          ".answer-diagram, .trainer .algorithm, .trainer .case-occurrence",
        ),
      ).toHaveCount(0);
      expect(await saved(page)).toEqual(before);
      await page
        .getByRole("button", { name: "End practice", exact: true })
        .click();
      await expect(page).toHaveURL(/\/home\/practice$/);
      await openProgress(page);
      await expect(
        page.getByRole("heading", { name: "Activity heatmap" }),
      ).toBeVisible();
    });

for (const theme of ["light", "dark"])
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 320, height: 720 },
    { width: 667, height: 375 },
  ])
    test(`populated dashboard resume has no inner corner lines at ${viewport.width}x${viewport.height} ${theme}`, async ({
      page,
    }, info) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript((theme) => {
        localStorage.setItem("last-layer-theme", theme);
        localStorage.setItem(
          "last-layer.preferences.v1",
          JSON.stringify({ testData: true }),
        );
      }, theme);
      await page.goto("/home");
      const card = page.locator(".dashboard-next");
      const resume = card.getByRole("group");
      await expect(resume).not.toHaveCount(0);
      for (const row of await resume.all()) {
        const style = await row.evaluate((el) => ({
          engraving: getComputedStyle(el, "::before").content,
          clip: getComputedStyle(el).clipPath,
          border: parseFloat(getComputedStyle(el).borderTopWidth),
          background: getComputedStyle(el).backgroundImage,
        }));
        expect(style.engraving).toBe("none");
        expect(style.clip).toBe("none");
        expect(style.border).toBe(0);
        expect(style.background).toBe("none");
        await expect(
          row.getByRole("button", { name: "Continue course" }),
        ).toBeVisible();
      }
      expect(
        await card.evaluate((el) => getComputedStyle(el, "::before").content),
      ).not.toBe("none");
      await captureScreenshot(card, {
        path: info.outputPath("dashboard-resume.png"),
      });
      await page
        .getByRole("navigation", { name: "Main navigation" })
        .getByRole("button", { name: "Courses", exact: true })
        .click();
      const courseRow = page
        .getByRole("region", { name: "Courses in progress" })
        .getByRole("group")
        .first();
      expect(
        await courseRow.evaluate(
          (el) => getComputedStyle(el, "::before").content,
        ),
      ).not.toBe("none");
    });

// The Dashboard console: today's case on a whole cube beside the course in
// progress, LED progress segments, a Today instrument with an LCD window, and
// function keys with sticker legends. Each theme supplies its own colors.
for (const theme of ["light", "dark"])
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 320, height: 720 },
    { width: 667, height: 375 },
  ])
    test(`dashboard console shows its cube, instrument and keys at ${viewport.width}x${viewport.height} ${theme}`, async ({
      page,
    }, info) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript((theme) => {
        localStorage.setItem("last-layer-theme", theme);
        localStorage.setItem(
          "last-layer.preferences.v1",
          JSON.stringify({ testData: true }),
        );
      }, theme);
      await page.goto("/home");
      const panel = page.locator(".dashboard-next");
      const cube = panel.locator(".dashboard-cube");
      await expect(cube).toHaveAttribute("aria-hidden", "true");
      await expect(cube.locator("svg")).toBeVisible();
      const look = await page.evaluate(() => {
        // A color custom property as an element sees it, resolved to rgb().
        const resolve = (el, name) => {
          const probe = document.createElement("i");
          probe.style.color = getComputedStyle(el).getPropertyValue(name);
          el.append(probe);
          const color = getComputedStyle(probe).color;
          probe.remove();
          return color;
        };
        const tokens = {
          U: "--cube-yellow",
          D: "--cube-white",
          F: "--cube-green",
          B: "--cube-blue",
          R: "--cube-orange",
          L: "--cube-red",
        };
        const cube = document.querySelector(".dashboard-cube");
        const stickers = [...cube.querySelectorAll("polygon")];
        const box = cube.querySelector("svg").getBoundingClientRect();
        const cubeWidth = box.width;
        // Text beside the cube: each line's own box, not its padded element.
        const texts = [
          ...document.querySelectorAll(
            ".dashboard-next h2, .dashboard-next .course-resume-row :is(strong, p)",
          ),
        ].flatMap((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return [...range.getClientRects()].map((r) => r.toJSON());
        });
        const overlaps = texts.filter(
          (r) =>
            r.left < box.right &&
            r.right > box.left &&
            r.top < box.bottom &&
            r.bottom > box.top,
        ).length;
        const today = document.querySelector(".dashboard-today");
        const lcdWindow = today.querySelector("dl");
        // Each key's legend: its sticker color, in the key's top-right corner.
        const keys = [...document.querySelectorAll(".quick-key")].map((key) => {
          const legend = getComputedStyle(key, "::before");
          return {
            sticker: legend.backgroundColor === resolve(key, "--c"),
            corner:
              parseFloat(legend.right) <= 24 && parseFloat(legend.top) <= 24,
          };
        });
        const segments = [...document.querySelectorAll(".step-bar i")];
        const bar = document.querySelector(".step-bar");
        return {
          stickers: stickers.length,
          cubeWidth,
          themed: stickers.every(
            (s) =>
              getComputedStyle(s).fill ===
              resolve(cube, tokens[s.dataset.color]),
          ),
          overlaps,
          lcd:
            getComputedStyle(lcdWindow).backgroundColor ===
            resolve(today, "--instrument-lcd"),
          // The window against its instrument, and the tray against the page.
          windowApart:
            getComputedStyle(lcdWindow).backgroundColor !==
            resolve(today, "--plate"),
          trayApart:
            getComputedStyle(document.querySelector(".quick-actions"))
              .backgroundColor !== resolve(document.documentElement, "--page"),
          rims: [lcdWindow, document.querySelector(".quick-actions")].map(
            (el) => getComputedStyle(el).boxShadow,
          ),
          digits: [...lcdWindow.querySelectorAll("dd")].every(
            (dd) => getComputedStyle(dd).color === resolve(today, "--lcd-ink"),
          ),
          keys,
          well: getComputedStyle(document.querySelector(".quick-actions"))
            .backgroundColor,
          lit: segments.filter((s) => s.classList.contains("done")).length,
          litColor: segments
            .filter((s) => s.classList.contains("done"))
            .every(
              (s) =>
                getComputedStyle(s).backgroundColor ===
                resolve(bar, "--led-on"),
            ),
          offColor: segments
            .filter((s) => !s.classList.contains("done"))
            .every(
              (s) =>
                getComputedStyle(s).backgroundColor ===
                resolve(bar, "--segment-off"),
            ),
          shadows: [".dashboard-next", ".dashboard-learning"].map(
            (selector) =>
              getComputedStyle(document.querySelector(selector)).boxShadow,
          ),
          rack: (() => {
            const rack = document.querySelector(".learning-set-preview");
            const box = rack.getBoundingClientRect();
            const bays = [...rack.children];
            const boxes = bays.map((bay) => bay.getBoundingClientRect());
            return {
              recessed:
                getComputedStyle(rack).backgroundColor ===
                resolve(rack, "--well"),
              bays: bays.length,
              // The bays tile the rack edge to edge, with nothing loose.
              covered:
                boxes.reduce((sum, b) => sum + b.width * b.height, 0) /
                (box.width * box.height),
              held: bays.every((bay) => bay.scrollWidth <= bay.clientWidth),
              // How far the diagrams' unlit squares stand from the well.
              unlit: (() => {
                const luminance = (rgb) => {
                  const [r, g, b] = rgb.match(/[\d.]+/g).map((v) => {
                    const c = v / 255;
                    return c <= 0.03928
                      ? c / 12.92
                      : ((c + 0.055) / 1.055) ** 2.4;
                  });
                  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
                };
                const well = luminance(getComputedStyle(rack).backgroundColor);
                const fills = [...rack.querySelectorAll("svg rect")]
                  .map((rect) => getComputedStyle(rect).fill)
                  .filter(
                    (fill) => fill === resolve(rack, "--well-diagram-muted"),
                  );
                const [hi, lo] = [well, luminance(fills[0])].sort(
                  (a, b) => b - a,
                );
                return {
                  count: fills.length,
                  contrast: (hi + 0.05) / (lo + 0.05),
                };
              })(),
              more: rack
                .querySelector(".learning-set-more")
                .textContent.trim()
                .replace(/\s+/g, " "),
            };
          })(),
          fits: document.documentElement.scrollWidth <= innerWidth,
        };
      });
      // The learning set is a recessed rack: four case bays and a count of
      // the rest, filling it with no loose parts.
      expect(look.rack.recessed, "the rack is a well").toBe(true);
      expect(look.rack.bays).toBe(5);
      expect(look.rack.covered, "bays fill the rack").toBeGreaterThan(0.98);
      expect(look.rack.covered).toBeLessThan(1.02);
      expect(look.rack.held, "each bay holds its content").toBe(true);
      expect(
        look.rack.unlit.count,
        "unlit squares use the well's tone",
      ).toBeGreaterThan(0);
      expect(
        look.rack.unlit.contrast,
        "unlit squares stand clear of the well",
      ).toBeGreaterThanOrEqual(1.3);
      expect(look.rack.more).toMatch(/^\+\d+ more$/);
      expect(look.stickers, "a whole cube's three visible faces").toBe(27);
      // The hero cube at full size beside the course, smaller in the corner
      // on phones.
      expect(look.cubeWidth).toBeCloseTo(viewport.width > 700 ? 190 : 76, 0);
      expect(look.themed, "stickers take the theme's cube colors").toBe(true);
      expect(look.overlaps, "text stays clear of the cube").toBe(0);
      expect(look.lcd, "Today reads out on the LCD").toBe(true);
      expect(look.digits).toBe(true);
      expect(look.keys).toHaveLength(4);
      for (const key of look.keys)
        expect(key).toEqual({ sticker: true, corner: true });
      expect(look.well, "keys sit in a well").not.toBe("rgba(0, 0, 0, 0)");
      expect(look.trayApart, "the tray is not the page's color").toBe(true);
      expect(look.windowApart, "the window is not its plate's color").toBe(
        true,
      );
      if (theme === "dark") {
        // By night each recess has a lit rim: green for the LCD window,
        // the brand's purple for the tray.
        expect(look.rims[0]).toContain("rgba(43, 255, 136");
        expect(look.rims[1]).toContain("rgba(157, 60, 255");
      }
      // The demo learner is part-way through a course.
      expect(look.lit).toBeGreaterThan(0);
      expect(look.litColor, "done sections light their LED").toBe(true);
      expect(look.offColor, "the rest stay dark").toBe(true);
      if (theme === "light")
        expect(
          look.shadows[0],
          "the console stands above the quiet tier",
        ).not.toBe(look.shadows[1]);
      expect(look.fits, "no sideways scrolling").toBe(true);
      await captureScreenshot(page, {
        path: info.outputPath("dashboard-console.png"),
        fullPage: true,
      });
    });

// A new learner's console has two path choices; the cube moves aside so
// each choice keeps room for its text and key.
for (const theme of ["light", "dark"])
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1024, height: 760 },
    { width: 320, height: 720 },
  ])
    test(`a new learner's path choices clear the cube at ${viewport.width}x${viewport.height} ${theme}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.goto("/home");
      await expect(page.locator(".path-choice")).toHaveCount(2);
      const layout = await page.evaluate(() => {
        const cube = document
          .querySelector(".dashboard-cube svg")
          .getBoundingClientRect();
        const hits = (r) =>
          r.left < cube.right &&
          r.right > cube.left &&
          r.top < cube.bottom &&
          r.bottom > cube.top;
        const lines = [
          ...document.querySelectorAll(
            ".dashboard-next > h2, .path-choice :is(h3, p)",
          ),
        ].flatMap((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return [...range.getClientRects()];
        });
        return {
          overlaps: lines.filter(hits).length,
          choices: [...document.querySelectorAll(".path-choice")].map(
            (choice) => {
              const box = choice.getBoundingClientRect();
              const key = choice
                .querySelector("button")
                .getBoundingClientRect();
              return {
                hitsCube: hits(box),
                // The key keeps clear of its choice's edges.
                inside:
                  key.left >= box.left + 8 &&
                  key.right <= box.right - 8 &&
                  key.bottom <= box.bottom - 8,
              };
            },
          ),
        };
      });
      expect(layout.overlaps, "text stays clear of the cube").toBe(0);
      for (const choice of layout.choices)
        expect(choice).toEqual({ hitsCube: false, inside: true });
    });
