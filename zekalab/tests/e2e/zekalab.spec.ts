import { test, expect } from "@playwright/test";

test.describe("ZekaLab Critical E2E Journey", () => {
  test("anti-spoiler adaptive quiz flow, Socratic hint, analytics radar & AI Studio HITL", async ({ page }) => {
    // 1. Intercept /api/sessions/start to verify zero answer-key leakage
    let startPayload: { questions?: Array<Record<string, unknown>> } | null = null;
    page.on("response", async (res) => {
      if (res.url().includes("/api/sessions/start") && res.status() === 201) {
        startPayload = await res.json();
      }
    });

    await page.goto("/");
    await expect(page.getByText("ZekaLab")).toBeVisible();

    // 2. Start Adaptive Session
    await page.getByRole("button", { name: /Adaptif Oturumu Başlat|Start Adaptive Session/i }).click();
    await expect(page.getByText("1 / 5")).toBeVisible();

    expect(startPayload).not.toBeNull();
    for (const q of startPayload!.questions ?? []) {
      expect(q).not.toHaveProperty("correctOptionIndex");
      expect(q).not.toHaveProperty("explanation");
    }

    // 3. Keyboard-first UX: request Socratic Hint via 'H', select option 1 via '1', submit via Enter
    await page.keyboard.press("h");
    await expect(page.getByText(/Socratic Hint L1/i)).toBeVisible();
    await page.keyboard.press("1");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: /Sonraki Soru|Next Question/i })).toBeVisible();

    // 4. Switch to Analytics & Leaderboard views
    await page.getByRole("button", { name: /Analitik|Analytics/i }).click();
    await expect(page.getByText(/PERCENT_RANK/i).first()).toBeVisible();

    await page.getByRole("button", { name: /Liderlik|Leaderboard/i }).click();
    await expect(page.getByRole("table")).toBeVisible();

    // 5. Switch Demo Role to Editor and run LangGraph Blind Verifier in AI Studio
    await page.getByLabel("Demo Role").selectOption("editor");
    await page.getByRole("button", { name: /AI Stüdyo|AI Studio/i }).click();
    await page.getByRole("button", { name: /LangGraph ile Soru Üret|Generate Puzzle via LangGraph/i }).click();
    await expect(page.getByText(/LangGraph StateGraph Execution Trace/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /Onayla & Yayınla|Approve & Publish/i }).first()).toBeVisible();
  });
});
