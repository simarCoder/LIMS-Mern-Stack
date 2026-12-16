/**
 * Optional Vercel Serverless Keep-Alive Endpoint (/api/keepalive).
 * Can be triggered by Vercel Pro Cron (every 13 minutes) or an external free uptime monitor
 * (e.g. cron-job.org / UptimeRobot every 13 minutes) to keep Render awake even when
 * all browser tabs are closed.
 */
export default async function handler(req, res) {
  const targetUrl =
    process.env.BACKEND_HEALTH_URL || "https://laboralims.onrender.com/api/health?ping=1";

  try {
    const upstream = await fetch(targetUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    const body = await upstream.json().catch(() => ({}));
    return res.status(upstream.ok ? 200 : 502).json({
      ok: upstream.ok,
      upstream_status: upstream.status,
      backend: body,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err?.message || "Failed to reach backend health endpoint.",
      timestamp: new Date().toISOString(),
    });
  }
}
