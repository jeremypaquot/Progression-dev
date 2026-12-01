import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://jeremypaquot.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const pageSize = 1000;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

const bytesToBase64 = (bytes: Uint8Array) => {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const adminId = Deno.env.get("BACKUP_ADMIN_USER_ID");
  const githubToken = Deno.env.get("GITHUB_BACKUP_TOKEN");
  const repository = Deno.env.get("BACKUP_GITHUB_REPOSITORY") || "jeremypaquot/Progression-Svg";
  const authorization = request.headers.get("Authorization");
  if (!url || !anonKey || !serviceRoleKey || !adminId || !githubToken || !authorization) {
    return json({ error: "Configuration de sauvegarde incomplète." }, 500);
  }

  const sessionClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: { user }, error: userError } = await sessionClient.auth.getUser();
  if (userError || !user) return json({ error: "Authentification requise." }, 401);
  if (user.id !== adminId) return json({ error: "Accès administrateur requis." }, 403);

  const admin = createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const readAll = async (table: "profiles" | "measurements") => {
    const rows: Record<string, unknown>[] = [];
    for (let from = 0;; from += pageSize) {
      const { data, error } = await admin.from(table).select("*").order("id").range(from, from + pageSize - 1);
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < pageSize) return rows;
    }
  };

  try {
    const [profiles, measurements] = await Promise.all([readAll("profiles"), readAll("measurements")]);
    const authUsers: Array<{ id: string; email?: string; created_at?: string }> = [];
    for (let page = 1;; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: pageSize });
      if (error) throw error;
      authUsers.push(...data.users);
      if (data.users.length < pageSize) break;
    }
    const profilesById = new Map(profiles.map((profile) => [String(profile.id), profile]));
    const measurementsByUser = new Map<string, Record<string, unknown>[]>();
    for (const measurement of measurements) {
      const id = String(measurement.user_id);
      measurementsByUser.set(id, [...(measurementsByUser.get(id) || []), measurement]);
    }
    const createdAt = new Date().toISOString();
    const payload = {
      version: 1,
      created_at: createdAt,
      users: authUsers.map((authUser) => ({
        id: authUser.id,
        email: authUser.email,
        created_at: authUser.created_at,
        profile: profilesById.get(String(authUser.id)) || null,
        measurements: measurementsByUser.get(String(authUser.id)) || [],
      })),
    };
    const stamp = createdAt.replace(/[:.]/g, "-");
    const path = `backups/e-volution-${stamp}.json`;
    const githubResponse = await fetch(`https://api.github.com/repos/${repository}/contents/${path}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${githubToken}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: JSON.stringify({
        message: `Sauvegarde E-Volution ${createdAt}`,
        content: bytesToBase64(new TextEncoder().encode(JSON.stringify(payload, null, 2))),
      }),
    });
    if (!githubResponse.ok) throw new Error(`GitHub a refusé la sauvegarde (${githubResponse.status}).`);
    return json({ path, users: authUsers.length, profiles: profiles.length, measurements: measurements.length });
  } catch (error) {
    console.error("backup-to-github failed", error);
    return json({ error: "La sauvegarde n’a pas pu être créée." }, 500);
  }
});
