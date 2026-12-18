/**
 * Firestore Security Rules Unit Test Suite (runs against Firebase Local Emulator)
 * Usage:
 *   firebase emulators:exec --only firestore "npx vitest run firebase/firestore.rules.test.ts"
 */
import fs from "node:fs";
import path from "node:path";
import { describe, it, beforeAll, afterEach, afterAll } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc } from "firebase/firestore";

const shouldRunEmulatorTests = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

describe.skipIf(!shouldRunEmulatorTests)("ZekaLab Firestore Security Rules", () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: "zekalab-rules-test",
      firestore: {
        rules: fs.readFileSync(path.resolve(__dirname, "firestore.rules"), "utf8"),
        host: "127.0.0.1",
        port: 8080,
      },
    });
  });

  afterEach(async () => {
    await testEnv.clearFirestore();
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  it("allows public read on leaderboards but DENIES all client score writes", async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(anonDb, "leaderboards/all_time/entries/demo-player-uid")));

    const playerDb = testEnv.authenticatedContext("demo-player-uid").firestore();
    await assertFails(
      setDoc(doc(playerDb, "leaderboards/all_time/entries/demo-player-uid"), {
        elo: 9999,
        displayName: "Cheater",
      })
    );
  });

  it("allows owner-only read on live_sessions and blocks other users + client writes", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "live_sessions/sess-1"), {
        uid: "player-a",
        status: "active",
        scoreSoFar: 200,
      });
    });

    const ownerDb = testEnv.authenticatedContext("player-a").firestore();
    const intruderDb = testEnv.authenticatedContext("player-b").firestore();

    await assertSucceeds(getDoc(doc(ownerDb, "live_sessions/sess-1")));
    await assertFails(getDoc(doc(intruderDb, "live_sessions/sess-1")));
    await assertFails(setDoc(doc(ownerDb, "live_sessions/sess-1"), { scoreSoFar: 99999 }));
  });
});
