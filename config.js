// Supabase connection for the leaderboard.
// Both values are PUBLIC by design (Row Level Security protects the data).
// NEVER put a secret key (sb_secret_...) or the service_role key here.
window.ITECH_CONFIG = {
  supabaseUrl: "",  // e.g. "https://abcdefgh.supabase.co"
  supabaseKey: ""   // publishable key: "sb_publishable_..."
};
