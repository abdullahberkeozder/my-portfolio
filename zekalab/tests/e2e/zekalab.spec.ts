import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";

const SCREENSHOTS_DIR = path.resolve(process.cwd(), "docs/screenshots");

test.describe("ZekaLab Critical E2E Journey & Visual Capture", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("anti-spoiler quiz flow, Socratic hint, Analytics Radar, Leaderboard, and AI Studio HITL edit & publish", async ({
    page,
  }) => {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });

    // 1. Intercept /api/sessions/start to verify zero answer-key leakage
    let startPayload: { questions?: Array<Record<string, unknown>> } | null = null;
    page.on("response", async (res) => {
      if (res.url().includes("/api/sessions/start") && res.status() === 201) {
        startPayload = await res.json();
      }
    });

    await page.goto("/");
    await expect(page.getByText("ZekaLab").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "arena-hero-light.png") });

    // 2. Start Adaptive Session
    await page.getByRole("button", { name: /Adaptif Oturumu Başlat|Start Adaptive Session/i }).click();
    await expect(page.getByText("1 / 5")).toBeVisible();

    expect(startPayload).not.toBeNull();
    for (const q of startPayload!.questions ?? []) {
      expect(q).not.toHaveProperty("correctOptionIndex");
      expect(q).not.toHaveProperty("explanation");
    }

    // 3. Keyboard-first UX: Socratic Hint via 'H', select option 1 via '1', submit via Enter
    await page.keyboard.press("h");
    await expect(page.getByText(/Socratic Hint L1/i)).toBeVisible();
    await page.keyboard.press("1");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: /Sonraki Soru|Next Question/i })).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "arena-quiz-active.png") });

    // 4. Analytics Radar & Elo Progression
    await page.getByRole("button", { name: /Analitik|Analytics/i }).click();
    await expect(page.getByText(/PERCENT_RANK/i).first()).toBeVisible();
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "analytics-radar-light.png") });

    // 5. Leaderboard Top-3 Podium & Table
    await page.getByRole("button", { name: /Liderlik|Leaderboard/i }).click();
    await expect(page.getByRole("table")).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "leaderboard-podium-light.png") });

    // 6. Switch Demo Role to Editor, enable Dark Mode, run LangGraph Blind Verifier, edit draft, and publish
    await page.getByLabel("Demo Role").selectOption("editor");
    await page.getByRole("button", { name: /AI Stüdyo|AI Studio/i }).click();
    await page.getByRole("button", { name: "Toggle Theme" }).first().click();

    await page.getByRole("button", { name: /LangGraph ile Soru Üret|Generate Puzzle via LangGraph/i }).click();
    await expect(page.getByText(/LangGraph StateGraph Execution Trace/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /Onayla & Yayınla|Approve & Publish/i }).first()).toBeVisible();
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "studio-langgraph-dark.png") });

    // 7. Test HITL Draft Editor Modal (Edit -> Save Changes -> Publish)
    await page.getByRole("button", { name: /Düzenle|Edit Draft/i }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const eloInput = dialog.locator('input[type="number"]');
    await eloInput.fill("1550");
    await dialog.getByRole("button", { name: /Değişiklikleri Kaydet|Save Changes/i }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Elo 1550").first()).toBeVisible();

    await page.getByRole("button", { name: /Onayla & Yayınla|Approve & Publish/i }).first().click();
  });
});
