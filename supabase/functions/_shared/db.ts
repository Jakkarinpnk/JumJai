import { createClient } from 'npm:@supabase/supabase-js@2'

// ใช้ service role ได้เฉพาะฝั่งเซิร์ฟเวอร์เท่านั้น
export const db = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
)
