import { captureScreenshot } from "./screenshots.js";
import {
  test,
  expect,
  seed,
  openLibrary,
  openSettings,
  closeSettings,
} from "./fixtures.js";

for (const viewport of [
  { width: 320, height: 720 },
  { width: 667, height: 375 },
]) {
  test(`styled dropdowns retain selection and keyboard controls at ${viewport.width}×${viewport.height}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await seed(page);
    for (const theme of ["light", "dark"]) {
      await openSettings(page);
      await page
        .getByLabel(theme === "light" ? "Light" : "Dark", { exact: true })
        .check();
      await closeSettings(page);
      await openLibrary(page);
      const control = page.getByRole("combobox", { name: "Learning method" });
      await control.focus();
      await page.keyboard.press("ArrowDown");
      const options = page.getByRole("listbox", { name: "Learning method" });
      await expect(options).toBeVisible();
      await expect(control).toHaveAttribute("aria-expanded", "true");
      const full = options.getByRole("option", {
        name: "Full OLL / PLL",
        exact: true,
      });
      // Bits UI retains DOM focus on the trigger and highlights via ARIA.
      await expect(control).toBeFocused();
      await expect(full).toHaveAttribute("data-highlighted", "");
      await expect(control).toHaveAttribute(
        "aria-activedescendant",
        await full.getAttribute("id"),
      );
      await expect(options.getByRole("option", { selected: true })).toHaveCSS(
        "font-weight",
        "700",
      );
      // The shared control radius: 2px by night, a little softer by day.
      await expect(control).toHaveCSS(
        "border-radius",
        theme === "dark" ? "2px" : "3px",
      );
      expect(
        await options
          .getByRole("option", { selected: true })
          .evaluate((el) => getComputedStyle(el, "::after").content),
      ).toBe('"✓"');
      const bounds = await options.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
      await captureScreenshot(page, {
        path: testInfo.outputPath(`dropdown-${theme}.png`),
      });
      await page.keyboard.press("End");
      const twoLook = options.getByRole("option", {
        name: "2-look OLL / PLL",
        exact: true,
      });
      await expect(control).toBeFocused();
      await expect(twoLook).toHaveAttribute("data-highlighted", "");
      await expect(control).toHaveAttribute(
        "aria-activedescendant",
        await twoLook.getAttribute("id"),
      );
      await page.keyboard.press("Enter");
      await expect(control).toBeFocused();
      await expect(control).toHaveAttribute("aria-expanded", "false");
      await expect(control).toContainText("2-look");
      // Restore the first option so both theme passes start at the same selection.
      await control.press("ArrowDown");
      await page.keyboard.press("Home");
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Guides", exact: true }).click();
      await page.getByRole("button", { name: "Notation", exact: true }).click();
      const move = page.getByRole("combobox", { name: "Move to preview" });
      // Square and dog-eared by night; small rounded corners by day.
      await expect(move).toHaveCSS(
        "border-radius",
        theme === "dark" ? "0px" : /^[1-9][\d.]*px$/,
      );
      await expect(move).toHaveCSS("box-shadow", "none");
      const size = await move.boundingBox();
      expect(size.height).toBeGreaterThanOrEqual(44);
      expect(size.x + size.width).toBeLessThanOrEqual(viewport.width);
      await move.selectOption("M");
      await expect(move).toHaveValue("M");
      await expect(
        page.getByRole("img", { name: "After M", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("region", { name: "3D cube player", exact: true }),
      ).toBeVisible();
    }
  });
}
