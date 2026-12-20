// Serves the public Supabase settings to the browser.
// The anon key is designed to be public; row-level security in the database protects the data.
export default function handler(req, res) {
  const cfg = {
    supabaseUrl: process.env.SUPABASE_URL || "",
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY || "",
  };
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.status(200).send("window.ONSITE_CONFIG = " + JSON.stringify(cfg) + ";");
}
