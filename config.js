// Supabase connection for the leaderboard.
// Both values are PUBLIC by design (Row Level Security protects the data).
// NEVER put a secret key (sb_secret_...) or the service_role key here.
window.ITECH_CONFIG = {
  supabaseUrl: "https://cdynmtheuysnsxkemxqg.supabase.co",  // e.g. "https://abcdefgh.supabase.co"
  supabaseKey: "sb_publishable_wEPBmANKrswBiavzXuzJYA_NUfL56Rl"   // publishable key: "sb_publishable_..."
};
