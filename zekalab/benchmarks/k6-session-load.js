import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  stages: [
    { duration: "15s", target: 25 },
    { duration: "30s", target: 100 },
    { duration: "15s", target: 0 },
  ],
  thresholds: {
    http_req_duration: ["p(95)<60"],
    http_req_failed: ["rate<0.01"],
  },
};

const BASE_URL = __ENV.ZEKALAB_API_URL || "http://localhost:4000";

export default function () {
  const headers = {
    "Content-Type": "application/json",
    "X-Demo-Role": "player",
  };

  const health = http.get(`${BASE_URL}/health`);
  check(health, { "health is 200": (r) => r.status === 200 });

  const start = http.post(
    `${BASE_URL}/api/sessions/start`,
    JSON.stringify({ mode: "adaptive", questionCount: 3 }),
    { headers }
  );
  check(start, {
    "session started (201)": (r) => r.status === 201,
    "anti-spoiler enforced": (r) => !r.body.includes("correctOptionIndex"),
  });

  if (start.status === 201) {
    const body = start.json();
    const qvId = body.questions[0].questionVersionId;
    const ans = http.post(
      `${BASE_URL}/api/sessions/${body.sessionId}/answer`,
      JSON.stringify({ questionVersionId: qvId, submittedOptionIndex: 1, responseMs: 3200 }),
      { headers }
    );
    check(ans, { "answer graded (200)": (r) => r.status === 200 });

    const fin = http.post(`${BASE_URL}/api/sessions/${body.sessionId}/finish`, null, { headers });
    check(fin, { "session finished (200)": (r) => r.status === 200 });
  }

  const analytics = http.get(`${BASE_URL}/api/analytics/me`, { headers });
  check(analytics, { "analytics window SQL (200)": (r) => r.status === 200 });

  sleep(0.5);
}
