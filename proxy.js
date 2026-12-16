createServer(async (req, res) => {
  if (req.url !== "/api/posts") {
    return send(res, 404, { error: "Not found. Use /api/posts." });
  }
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return send(res, 405, { error: "Only GET is supported." });
  }

  try {
    const response = await fetch(upstream, {
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`Upstream returned ${response.status}.`);

    const posts = await response.json();
    send(res, 200, posts);
  } catch {
    send(res, 502, { error: "Could not fetch sample posts." });
  }
}).listen(port, "0.0.0.0", () => {
  console.log(`Proxy listening on port ${port}`);
});
