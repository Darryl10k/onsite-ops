// The ops assistant. Runs on your server so your Anthropic API key never reaches the browser.
// Only signed-in staff can use it.
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic(); // reads ANTHROPIC_API_KEY
const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
const MAX_CHARS = 400000;

async function signedInUser(token) {
  if (!token) return null;
  const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: process.env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
  });
  return r.ok ? r.json() : null;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(503).json({ error: "The assistant isn't set up yet. Add ANTHROPIC_API_KEY in your hosting settings and redeploy." });
  }
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const user = await signedInUser(token).catch(() => null);
  if (!user || !user.id) return res.status(401).json({ error: "Sign in again to use the assistant." });

  const incoming = Array.isArray(req.body && req.body.messages) ? req.body.messages : [];
  if (!incoming.length) return res.status(400).json({ error: "Nothing to answer." });
  if (JSON.stringify(incoming).length > MAX_CHARS) return res.status(413).json({ error: "That's too much at once. Start over and ask a shorter question." });

  // The app sends its instructions and a summary of records as the first message. Use it as the system prompt.
  const [first, ...rest] = incoming;
  const system = String(first.content || "");
  const messages = rest
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content }));
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length) return res.status(400).json({ error: "Nothing to answer." });

  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system,
      output_config: { effort: "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages,
    });
    if (response.stop_reason === "refusal") {
      return res.status(200).json({ text: "I can't help with that one. Try asking a different way." });
    }
    const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
    return res.status(200).json({ text, truncated: response.stop_reason === "max_tokens" });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return res.status(429).json({ error: "Too many requests right now. Try again in a little while." });
    if (err instanceof Anthropic.AuthenticationError) return res.status(503).json({ error: "The assistant's API key isn't working. Check ANTHROPIC_API_KEY in your hosting settings." });
    if (err instanceof Anthropic.APIError) return res.status(502).json({ error: "The assistant had a problem. Try again." });
    return res.status(500).json({ error: "Something went wrong. Try again." });
  }
}
