import type { SupabaseClientForRequest } from "../auth/types.ts";
import { ApiError } from "../middleware/errors.ts";
import type { Listing, Submission } from "./validation.ts";

const databaseErrors = new Map([
  ["CC410", new ApiError(409, "PHOTO_ALREADY_REPORTED", "You already submitted this photograph. Choose a different photo.")],
  ["CC411", new ApiError(409, "PHOTO_IN_PROGRESS", "This photo is already being submitted. Check My Complaints before retrying.")],
  ["CC400", new ApiError(400, "VALIDATION_ERROR", "The complaint request contains invalid fields.")],
  ["CC403", new ApiError(403, "ACCOUNT_RESTRICTED", "This account cannot submit complaints.")],
  ["CC422", new ApiError(400, "CATEGORY_UNAVAILABLE", "The complaint category is unavailable.")],
  ["CC409", new ApiError(409, "IDEMPOTENCY_CONFLICT", "This idempotency key was used for a different submission.")],
  ["CC429", new ApiError(429, "RATE_LIMIT_EXCEEDED", "Too many complaints were submitted.")],
  ["PGRST301", new ApiError(401, "INVALID_ACCESS_TOKEN", "The access token is invalid.")],
  ["PGRST303", new ApiError(401, "INVALID_ACCESS_TOKEN", "The access token is invalid.")],
]);

function unavailable() {
  return new ApiError(503, "DATABASE_UNAVAILABLE", "Complaint data is temporarily unavailable.");
}

function check(error: { code: string } | null, status: number, visibilityScoped = false): boolean {
  if (!error) return true;
  if (visibilityScoped && (error.code === "42501" || status === 403)) return false;
  const expected = databaseErrors.get(error.code);
  if (expected) throw expected;
  if (error.code === "42501" || status === 403) throw new ApiError(403, "FORBIDDEN", "Access is denied.");
  if (status === 0 || status === 429 || status === 503 || status === 504
      || error.code.startsWith("08") || error.code === "57014") throw unavailable();
  throw new ApiError(500, "INTERNAL_SERVER_ERROR", "An unexpected error occurred.");
}

const summary = "id,complaint_number,title,category_id,status,priority,reported_at,created_at,updated_at,latitude,longitude,location_address";
const detail = `${summary},description,landmark,department_id,jurisdiction_id,submitted_at,resolved_at,category:complaint_categories(id,name,slug)`;

export async function submitComplaint(client: SupabaseClientForRequest, input: Submission, signal: AbortSignal) {
  const response = input.p_photo_hash
    ? await client.rpc("civic_submit_photo_report", { ...input, p_photo_hash: input.p_photo_hash }).abortSignal(signal).single().retry(false)
    : input.p_priority === undefined && input.p_duplicate_acknowledged === undefined
    ? await client.rpc("civic_create_complaint", input).abortSignal(signal).single().retry(false)
    : await client.rpc("civic_create_reviewed_complaint", input).abortSignal(signal).single().retry(false);
  check(response.error, response.status);
  if (!response.data) throw unavailable();
  return response.data;
}

export async function listComplaints(client: SupabaseClientForRequest, filters: Listing, signal: AbortSignal) {
  // The citizen_id column is intentionally ungranted. The request-scoped RLS owner policy supplies the scope.
  let query = client.from("complaints").select(summary);
  if (filters.status) query = query.eq("status", filters.status);
  if (filters.category_id) query = query.eq("category_id", filters.category_id);
  if (filters.from) query = query.gte("reported_at", filters.from);
  if (filters.to) query = query.lte("reported_at", filters.to);
  if (filters.search) {
    const escaped = filters.search.replace(/[\\%_]/g, character => "\\" + character);
    query = query.ilike("title", `%${escaped}%`);
  }
  const ascending = filters.sort === "oldest";
  const offset = (filters.page - 1) * filters.limit;
  const response = await query.order(filters.sort === "updated" ? "updated_at" : "reported_at", { ascending })
    .order("id", { ascending }).range(offset, offset + filters.limit).abortSignal(signal).retry(false);
  check(response.error, response.status);
  if (!response.data) throw unavailable();
  return {
    items: response.data.slice(0, filters.limit),
    pagination: { page: filters.page, limit: filters.limit, hasMore: response.data.length > filters.limit },
  };
}

export async function readComplaint(client: SupabaseClientForRequest, id: string, signal: AbortSignal) {
  const response = await client.from("complaints").select(detail).eq("id", id)
    .abortSignal(signal).maybeSingle().retry(false);
  if (!check(response.error, response.status, true) || !response.data) {
    throw new ApiError(404, "COMPLAINT_NOT_FOUND", "Complaint not found.");
  }
  return response.data;
}

export async function readCategories(client: SupabaseClientForRequest, signal: AbortSignal) {
  const response = await client.from("complaint_categories").select("id,name,slug,description,icon")
    .eq("is_active", true).order("name").order("id").limit(1000).abortSignal(signal).retry(false);
  check(response.error, response.status);
  if (!response.data) throw unavailable();
  return response.data;
}
