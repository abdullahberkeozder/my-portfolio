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

    await page.goto("/");
    await expect(page.getByText("ZekaLab").first()).toBeVisible();
    await expect(page.getByLabel(/Günlük Görevler|Daily Quests/i)).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "arena-hero-light.png") });

    // 1b. Switch Hero Preview tab to Ordering, Function, and Analogy Labs
    await page.getByRole("tab", { name: "Ordering" }).click();
    await expect(page.getByText("ORDERING LAB", { exact: true })).toBeVisible();
    // Initial order: [F, H, E, G] -> swap F (slot 1) with G (slot 4) => [G, H, E, F], then swap H (2) with E (3) => [G, E, H, F]
    await page.getByRole("button", { name: /Tile F|F taşı/i }).click();
    await page.getByRole("button", { name: /Tile G|G taşı/i }).click();
    await page.getByRole("button", { name: /Tile H|H taşı/i }).click();
    await page.getByRole("button", { name: /Tile E|E taşı/i }).click();
    await expect(page.getByText(/Tüm kısıtlar sağlandı|All constraints satisfied/i)).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "ordering-lab-light.png") });

    // 1c. Function Machine hypothesis test + Live Procedural Shuffle button
    await page.getByRole("tab", { name: "Function" }).click();
    await expect(page.getByText("FUNCTION MACHINE", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /n=4/i }).click();
    await page.getByRole("button", { name: "2^(n+1) - 1" }).click();
    await expect(page.getByText(/Eşleşti!|Match!/i)).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "function-machine-light.png") });

    // Click live procedural Shuffle button and verify the board updates without errors
    await page.getByRole("button", { name: /Yeni örnek üret|Generate new example/i }).click();
    await page.waitForTimeout(300);
    await expect(page.getByText("FUNCTION MACHINE", { exact: true })).toBeVisible();

    // 1d. Analogy Bridge matching
    await page.getByRole("tab", { name: "Analogy" }).click();
    await expect(page.getByText("ANALOGY BRIDGE", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /Pusula|Compass/i }).click();
    await page.getByRole("button", { name: /Yön|Direction/i }).click();
    await page.getByRole("button", { name: /Termometre|Thermometer/i }).click();
    await page.getByRole("button", { name: /Sıcaklık|Temperature/i }).click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "analogy-bridge-light.png") });

    // 2. Start Adaptive Session (verify zero answer-key leakage deterministically)
    const startResponsePromise = page.waitForResponse(
      (res) => res.url().includes("/api/sessions/start") && res.status() === 201
    );
    await page.getByRole("button", { name: /Adaptif Oturumu Başlat|Start Adaptive Session/i }).click();
    const startResponse = await startResponsePromise;
    const startPayload = (await startResponse.json()) as { questions?: Array<Record<string, unknown>> };
    await expect(page.getByText("1 / 5")).toBeVisible();

    for (const q of startPayload.questions ?? []) {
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

    // 4. Analytics Radar, 28-Day Activity Heatmap & Elo Progression
    await page.getByRole("button", { name: /Analitik|Analytics/i }).click();
    await expect(page.getByText(/PERCENT_RANK/i).first()).toBeVisible();
    await expect(page.getByLabel(/28 Günlük Aktivite Takvimi|28-Day Activity Heatmap/i)).toBeVisible();
    await expect(page.getByText(/5\s*gün seri|5\s*day streak/i).first()).toBeVisible();
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "analytics-radar-light.png"), fullPage: true });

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

    // 6b. Inspect Blind Proof & Repair Diff Drawer
    await page.getByRole("button", { name: /Kör Kanıt & Diff|Inspect Blind Proof/i }).first().click();
    await expect(page.getByText("[REDACTED: canonicalAnswerIndex]").first()).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "studio-drawer-blind-proof-dark.png") });
    await page.getByRole("tab", { name: /Onarım Diff|Repair Diff/i }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByText("[REDACTED: canonicalAnswerIndex]")).toBeHidden();

    // 7. Test HITL Draft Editor Modal (keyboard isolation, Edit -> Save Changes -> Toast -> Publish)
    await page.getByRole("button", { name: /Düzenle|Edit Draft/i }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    // Verify modal keyboard isolation: Alt+1 and Ctrl+K must NOT escape behind/over the HITL modal
    await page.keyboard.press("Alt+1");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: /Komut Paleti|Command Palette/i })).toBeHidden();

    const eloInput = dialog.locator('input[type="number"]');
    await eloInput.fill("1550");
    await dialog.getByRole("button", { name: /Değişiklikleri Kaydet|Save Changes/i }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("status").first()).toBeVisible();
    await expect(page.getByText("Elo 1550").first()).toBeVisible();

    await page.getByRole("button", { name: /Onayla & Yayınla|Approve & Publish/i }).first().click();

    // 8. Generate Neuro-Symbolic Interactive Ordering Puzzle and capture live HITL preview
    await page.getByRole("switch", { name: /Neuro-Symbolic/i }).click();
    await page.getByRole("switch", { name: /1\. Turda Belirsizlik|Simulate 1st-Pass/i }).click();
    await page.getByRole("button", { name: /LangGraph ile Soru Üret|Generate Puzzle via LangGraph/i }).click();
    await expect(page.getByText("1/24 Formal Verified").first()).toBeVisible();
    await expect(
      page.locator("p").filter({ hasText: /Neuro-Symbolic solver proved unique solution/i }).first()
    ).toBeVisible();
    // Dismiss active toasts cleanly for a crisp full-page Neuro-Symbolic screenshot
    const dismissBtns = page.getByRole("button", { name: "Dismiss notification" });
    while ((await dismissBtns.count()) > 0) {
      await dismissBtns.first().click();
    }
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "studio-neuro-symbolic-dark.png"), fullPage: true });
  });

  test("Ctrl+K Command Palette arrow navigation, Sound aria-pressed toggle, Toast, and dark palette capture", async ({
    page,
  }) => {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
    await page.goto("/");
    await expect(page.getByText("ZekaLab").first()).toBeVisible();

    // Verify Sound toggle updates aria-pressed & triggers toast
    const soundBtn = page.getByRole("button", { name: "Toggle Sound" }).first();
    await expect(soundBtn).toHaveAttribute("aria-pressed", "true");
    await soundBtn.click();
    await expect(soundBtn).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByRole("status").first()).toBeVisible();

    // Enable Dark Mode and capture Raycast-grade Command Palette screenshot
    await page.getByRole("button", { name: "Toggle Theme" }).first().click();
    await page.keyboard.press("Control+k");
    const palette = page.getByRole("dialog", { name: /Komut Paleti|Command Palette/i });
    await expect(palette).toBeVisible();
    await expect(palette.getByRole("combobox")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "command-palette-dark.png") });

    // Filter Leaderboard & wait deterministically for the option before pressing Enter
    await palette.getByRole("combobox").fill("Liderlik");
    await expect(palette.getByRole("option", { name: /Liderlik Tablosu/i })).toBeVisible();
    await page.keyboard.press("Enter");

    await expect(palette).toBeHidden();
    await expect(page.getByRole("table")).toBeVisible();
  });

  test("Infinite Procedural toggle launches all-procedural anti-spoiler session", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("ZekaLab").first()).toBeVisible();

    const procSwitch = page.getByRole("switch", { name: /Sonsuz Prosedürel|Infinite Procedural/i });
    await expect(procSwitch).toHaveAttribute("aria-checked", "false");
    await procSwitch.click();
    await expect(procSwitch).toHaveAttribute("aria-checked", "true");

    await page.getByRole("button", { name: /Adaptif Oturumu Başlat|Start Adaptive Session/i }).click();
    await expect(page.getByText("1 / 5")).toBeVisible();
    await expect(page.getByText(/Prosedürel|Procedural/i).first()).toBeVisible();
  });

  test("complete 3-question Logic drill and capture Session Review Adaptive Difficulty Curve", async ({
    page,
  }) => {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
    await page.goto("/");
    await expect(page.getByText("ZekaLab").first()).toBeVisible();

    // Select Logic category drill (3 questions)
    await page.getByRole("button", { name: /Mantık|Logic/i }).first().click();
    await page.getByRole("button", { name: /Adaptif Oturumu Başlat|Start Adaptive Session/i }).click();
    await expect(page.getByText("1 / 3")).toBeVisible();

    // Answer Q1, Q2, Q3 using the known seeded options when present (creates a mixed green/red curve)
    for (let qIdx = 0; qIdx < 3; qIdx++) {
      await expect(page.getByText(`${qIdx + 1} / 3`)).toBeVisible();
      const bodyText = await page.locator("main").innerText();
      if (bodyText.includes("Tüm algoritmalar")) await page.keyboard.press("2");
      else if (bodyText.includes("Üç kutudan")) await page.keyboard.press("1");
      else if (bodyText.includes("Dört yarışmacı")) await page.keyboard.press("4");
      else await page.keyboard.press(qIdx === 1 ? "2" : "1");
      await page.keyboard.press("Enter");
      if (qIdx < 2) {
        await expect(page.getByRole("button", { name: /Sonraki Soru|Next Question/i })).toBeVisible();
        await page.keyboard.press("Enter");
      } else {
        await expect(page.getByRole("button", { name: /Oturumu Bitir|Finish & Compute/i })).toBeVisible();
        await page.keyboard.press("Enter");
      }
    }

    // Verify Session Review Adaptive Difficulty & Elo Curve rendered
    await expect(page.getByText(/Oturum İncelemesi|Session Review/i)).toBeVisible();
    await page.waitForTimeout(650);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "session-review-light.png"), fullPage: true });
  });

  test("AI Studio Simulate n8n Approval resolves pending draft via n8n callback", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("ZekaLab").first()).toBeVisible();

    await page.getByLabel("Demo Role").selectOption("editor");
    await page.getByRole("button", { name: /AI Stüdyo|AI Studio/i }).click();
    await page.getByRole("button", { name: /LangGraph ile Soru Üret|Generate Puzzle via LangGraph/i }).click();

    const simulateBtn = page.getByRole("button", { name: /n8n Onay Simüle Et|Simulate n8n Approval/i }).first();
    await expect(simulateBtn).toBeVisible();

    const decisionPromise = page.waitForResponse(
      (res) => /\/api\/agent\/questions\/.+\/n8n-decision/.test(res.url()) && res.status() === 200
    );
    await simulateBtn.click();
    const decisionResponse = await decisionPromise;
    const decisionPayload = (await decisionResponse.json()) as {
      ok?: boolean;
      n8nStatus?: string;
      decisionSource?: string;
    };

    expect(decisionPayload.ok).toBe(true);
    expect(decisionPayload.n8nStatus).toBe("approved_n8n");
    expect(decisionPayload.decisionSource).toBe("n8n_callback");

    await expect(page.getByRole("status").first()).toBeVisible();
    await expect(page.getByText(/n8n Onaylı|Approved via n8n/i).first()).toBeVisible();
  });
});
