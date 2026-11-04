import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'http://10.0.52.252:8000'
const supabaseAnonKey = 'sb_publishable_9xfrl39K1x47ra8nRDH7wr_7AN7dyiE'

export const supabase = createClient(supabaseUrl, supabaseAnonKey)