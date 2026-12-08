/**
 * 樂知學 管理中心 - Supabase 全域連線設定檔 (js/supabase-config.js)
 * 注意：此腳本須在 HTML 中於 @supabase/supabase-js CDN 之後引入
 */

const SUPABASE_URL = 'https://jvcbhwxmlsmuitkwcodt.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp2Y2Jod3htbHNtdWl0a3djb2R0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIzMTU5ODQsImV4cCI6MjEwNzg5MTk4NH0.lhGzuIJDX9ARPP4nMZWZ4d75KZZ9zQuVjgcapqNo880';

(function () {
    if (window.supabase && window.supabase.createClient) {
        try {
            window.supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
                auth: {
                    autoRefreshToken: true,
                    persistSession: true,
                    detectSessionInUrl: false
                }
            });
        } catch (err) {
            console.error("Supabase 初始化失敗:", err);
        }
    } else {
        console.error("找不到 Supabase SDK，請確認 HTML 已先引入 @supabase/supabase-js@2。");
    }
})();