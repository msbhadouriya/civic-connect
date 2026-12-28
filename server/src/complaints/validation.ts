import { z } from "zod";
import type { Request } from "express";
import { uuid } from "../auth/token.ts";
import { ApiError } from "../middleware/errors.ts";

const text = (max: number) => z.string().trim().refine(value =>
  value.length > 0 && [...value].length <= max && !value.includes("\0"));
const optionalText = (max: number) => text(max).nullish();

const creation = z.strictObject({
  title: text(120),
  description: text(4000),
  category_id: uuid,
  latitude: z.number().min(-90).max(90).nullish(),
  longitude: z.number().min(-180).max(180).nullish(),
  location_address: optionalText(300),
  landmark: optionalText(200),
  severity: z.enum(["low", "medium", "high", "critical"]).optional(),
  photo_hash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  duplicate_acknowledged: z.boolean().optional(),
}).refine(body => (body.latitude == null) === (body.longitude == null));

const positiveInteger = z.string().regex(/^[1-9][0-9]{0,4}$/).transform(Number);
const isoTime = z.iso.datetime({ offset: true }).refine(value => Number.isFinite(Date.parse(value)));
const statuses = ["submitted", "pending", "in_progress", "resolved", "reopened", "rejected"] as const;

const listing = z.strictObject({
  status: z.enum(statuses).optional(),
  category_id: uuid.optional(),
  search: text(80).refine(value => !value.includes("*")).optional(),
  from: isoTime.optional(),
  to: isoTime.optional(),
  page: positiveInteger.prefault("1"),
  limit: positiveInteger.pipe(z.number().max(50)).prefault("20"),
  sort: z.enum(["newest", "oldest", "updated"]).default("newest"),
}).refine(query => (query.page - 1) * query.limit <= 5000 &&
  (!query.from || !query.to || Date.parse(query.from) <= Date.parse(query.to)));

function validate<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw new ApiError(400, "VALIDATION_ERROR", "The complaint request contains invalid fields.");
  return result.data;
}

export function complaintId(input: unknown) {
  return validate(uuid, input);
}

export function complaintListing(input: unknown) {
  return validate(listing, input);
}

export type Listing = z.output<typeof listing>;

export function complaintSubmission(req: Pick<Request, "headersDistinct" | "body">) {
  const values = req.headersDistinct["idempotency-key"];
  if (!values) throw new ApiError(400, "IDEMPOTENCY_KEY_REQUIRED", "An Idempotency-Key header is required.");
  const key = values[0];
  if (values.length !== 1 || !key || !/^[A-Za-z0-9._~-]{16,128}$/.test(key)) {
    throw new ApiError(400, "VALIDATION_ERROR", "The idempotency key is invalid.");
  }
  const body = validate(creation, req.body);
  return {
    p_idempotency_key: key,
    p_title: body.title,
    p_description: body.description,
    p_category_id: body.category_id,
    ...(body.latitude == null ? {} : { p_latitude: body.latitude, p_longitude: body.longitude! }),
    ...(body.location_address == null ? {} : { p_location_address: body.location_address }),
    ...(body.landmark == null ? {} : { p_landmark: body.landmark }),
    ...(body.severity === undefined ? {} : { p_priority: body.severity }),
    ...(body.photo_hash === undefined ? {} : { p_photo_hash: body.photo_hash }),
    ...(body.duplicate_acknowledged === undefined ? {} : { p_duplicate_acknowledged: body.duplicate_acknowledged }),
  };
}

export type Submission = ReturnType<typeof complaintSubmission>;
