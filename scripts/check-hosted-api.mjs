const value = process.env.VITE_API_BASE_URL?.trim();
const api = value && URL.canParse(value) ? new URL(value) : null;
if (!api || api.protocol !== "https:" || api.username || api.password ||
    api.search || api.hash || !/^\/api\/v[1-9]\d*\/?$/.test(api.pathname) ||
    /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(api.hostname)) {
  throw new Error("Set VITE_API_BASE_URL to the public HTTPS API URL including /api/v1 in Vercel, then rebuild.");
}
