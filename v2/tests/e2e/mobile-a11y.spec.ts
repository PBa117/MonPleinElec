import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

test.describe("Accueil mobile (390 px)", () => {
  test("aucun débordement horizontal et aucune violation d'accessibilité axe", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "MonPleinElec" })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    // Ouvre les sections repliées pour auditer tout le formulaire.
    await page.locator('[aria-controls="section-battery"]').click();
    await page.locator('[aria-controls="section-operators"]').click();

    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(results.violations).toEqual([]);
  });

  test("sections repliables, thème clair mémorisé et cibles tactiles", async ({ page }) => {
    await page.goto("/");

    const batteryToggle = page.locator('[aria-controls="section-battery"]');
    await expect(batteryToggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#section-battery")).toBeHidden();
    await batteryToggle.click();
    await expect(batteryToggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#section-battery")).toBeVisible();

    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.locator(".theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

    const smallControls = await page
      .locator(".form-panel button, .form-panel input, .form-panel select, .mobile-cta-bar button")
      .evaluateAll(
        (elements) =>
          elements.filter((element) => {
            const rect = element.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 && rect.height < 44;
          }).length,
      );
    expect(smallControls).toBe(0);
  });
});
