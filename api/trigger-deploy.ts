import { timingSafeEqual } from "node:crypto";

type ApiRequest = {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
};

type ApiResponse = {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => { json: (body: unknown) => void };
};

function isAuthorized(authHeader: string | string[] | undefined, secret: string): boolean {
  if (typeof authHeader !== "string") return false;
  const expected = `Bearer ${secret}`;
  const providedBuf = Buffer.from(authHeader);
  const expectedBuf = Buffer.from(expected);
  if (providedBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(providedBuf, expectedBuf);
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    res.status(405).json({ ok: false, error: "Method Not Allowed" });
    return;
  }

  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    res.status(500).json({ ok: false, error: "CRON_SECRET not set" });
    return;
  }

  if (!isAuthorized(req.headers?.authorization, cronSecret)) {
    res.status(401).json({ ok: false, error: "Unauthorized" });
    return;
  }

  const url = process.env.VERCEL_BUILD_HOOK_URL;
  if (!url) {
    res.status(500).json({ ok: false, error: "VERCEL_BUILD_HOOK_URL not set" });
    return;
  }

  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(15000),
  });
  res.status(r.ok ? 200 : 500).json({ ok: r.ok });
}
