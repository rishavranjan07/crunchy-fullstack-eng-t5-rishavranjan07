const targetUrl = (process.env.TARGET_URL || "").replace(/\/+$/, "");
const maxAttempts = Number(process.env.VERIFY_MAX_ATTEMPTS || 24);
const intervalMs = Number(process.env.VERIFY_INTERVAL_MS || 5000);

if (!targetUrl) {
  console.error("TARGET_URL environment variable is required.");
  process.exit(1);
}

async function check(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    const body = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, body };
  } catch (err) {
    return { ok: false, status: 0, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const start = Date.now();
  for (let i = 1; i <= maxAttempts; i++) {
    const health = await check(`${targetUrl}/health`);
    const ready = await check(`${targetUrl}/ready`);
    if (health.ok && ready.ok) {
      const sec = ((Date.now() - start) / 1000).toFixed(1);
      console.log(`SUCCESS in ${sec}s: /health=${health.status}, /ready=${ready.status}, sha=${health.body?.gitSha}`);
      process.exit(0);
    }
    console.log(`Attempt ${i}/${maxAttempts}: /health=${health.status}, /ready=${ready.status}`);
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  console.error("Health verification timed out.");
  process.exit(1);
}

main();
