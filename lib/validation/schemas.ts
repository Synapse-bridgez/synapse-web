import { z } from "zod";

/**
 * Reusable validation schemas for admin and future forms (e.g. ABI playground).
 *
 * Stellar strkey addresses are validated for checksum correctness, not just
 * format/length, so malformed input is caught before any wallet prompt.
 */

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Decode a base32 string (RFC 4648, no padding) into bytes. Returns null on invalid chars. */
function base32Decode(input: string): Uint8Array | null {
  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (const char of input) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return new Uint8Array(output);
}

/** CRC16-XModem checksum used by Stellar strkey encoding. */
function crc16xmodem(data: Uint8Array): number {
  let crc = 0x0000;
  for (const byte of data) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc & 0xffff;
}

/**
 * Validate a Stellar strkey address (account `G...` or contract `C...`),
 * verifying the CRC16-XModem checksum, not just the format/length.
 */
export function isValidStellarAddress(value: string): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length !== 56) return false;
  if (!/^[GC][A-Z2-7]{55}$/.test(trimmed)) return false;

  const decoded = base32Decode(trimmed);
  if (!decoded || decoded.length !== 35) return false;

  const payload = decoded.subarray(0, 33);
  const checksum = decoded[32]! | (decoded[33]! << 8);
  return crc16xmodem(payload) === checksum;
}

/**
 * Validate a Stellar contract strkey (`C...`), verifying the CRC16-XModem
 * checksum. Reuses the shared strkey decoding logic above.
 */
export function isValidContractId(value: string): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length !== 56) return false;
  if (!/^C[A-Z2-7]{55}$/.test(trimmed)) return false;
  return isValidStellarAddress(trimmed);
}

/** Zod schema for a required, checksum-valid Stellar address. */
export const stellarAddressSchema = z
  .string()
  .trim()
  .min(1, "Address is required")
  .max(56, "Invalid Stellar address (checksum failed)")
  .refine(isValidStellarAddress, "Invalid Stellar address (checksum failed)");

/** Inferred type for a required Stellar address. */
export type StellarAddress = z.infer<typeof stellarAddressSchema>;

/** Zod schema for an optional Stellar address (empty string allowed). */
export const optionalStellarAddressSchema = z
  .string()
  .trim()
  .max(56, "Invalid Stellar address (checksum failed)")
  .refine((v) => v === "" || isValidStellarAddress(v), "Invalid Stellar address (checksum failed)");

/** Inferred type for an optional Stellar address. */
export type OptionalStellarAddress = z.infer<typeof optionalStellarAddressSchema>;

/** Zod schema for a required numeric parameter within an inclusive range. */
export function numericParamSchema(min: number, max: number) {
  return z
    .union([z.string(), z.number()])
    .transform((v) => (typeof v === "string" ? v.trim() : v))
    .refine((v) => v !== "", "Value is required")
    .refine((v) => Number.isFinite(Number(v)), "Must be a finite number (NaN and Infinity are not allowed)")
    .refine((v) => Number(v) >= min && Number(v) <= max, `Must be between ${min} and ${max}`)
    .refine(
      (v) => min < 0 || Number(v) >= 0,
      "Negative values are not allowed for unsigned numeric types"
    );
}

/** Inferred type for a numeric parameter value. */
export type NumericParam = z.infer<ReturnType<typeof numericParamSchema>>;

/** Zod schema for a required non-empty text parameter. */
export const requiredTextSchema = z
  .string()
  .trim()
  .min(1, "Value is required")
  .max(256, "Value must be at most 256 characters")
  .refine((value) => !/[<>\u0000-\u001f]/.test(value), "Value contains unsafe characters");

/** Inferred type for a required text parameter. */
export type RequiredText = z.infer<typeof requiredTextSchema>;

export const labelSchema = z
  .string()
  .trim()
  .min(1, "Label is required")
  .max(80, "Label must be at most 80 characters")
  .regex(/^[\p{L}\p{N} _.,'()-]+$/u, "Label contains unsupported characters");

/** Inferred type for a label. */
export type Label = z.infer<typeof labelSchema>;

export const savedViewNameSchema = labelSchema.max(60, "Name must be at most 60 characters");

/** Inferred type for a saved view name. */
export type SavedViewName = z.infer<typeof savedViewNameSchema>;

export const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(2048, "URL is too long")
  .transform((value, context) => {
    try {
      const url = new URL(value);
      if (!['http:', 'https:'].includes(url.protocol)) {
        context.addIssue({ code: z.ZodIssueCode.custom, message: "Only HTTP(S) URLs are allowed" });
        return z.NEVER;
      }
      return url.toString();
    } catch {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid URL" });
      return z.NEVER;
    }
  });

/** Inferred type for a safe HTTP(S) URL. */
export type SafeHttpUrl = z.infer<typeof safeHttpUrlSchema>;

/**
 * Build a validation schema for an entrypoint's parameter set.
 * Each parameter is validated against its expected type.
 */
export type ParamKind = "address" | "number" | "text";

export interface ParamSpec {
  name: string;
  kind: ParamKind;
  min?: number;
  max?: number;
  optional?: boolean;
}

export function buildParamSchema(specs: ParamSpec[]) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const spec of specs) {
    if (spec.kind === "address") {
      shape[spec.name] = spec.optional ? optionalStellarAddressSchema : stellarAddressSchema;
    } else if (spec.kind === "number") {
      shape[spec.name] = numericParamSchema(
        spec.min ?? Number.MIN_SAFE_INTEGER,
        spec.max ?? Number.MAX_SAFE_INTEGER
      );
    } else {
      shape[spec.name] = spec.optional ? z.string().trim() : requiredTextSchema;
    }
  }
  return z.object(shape);
}

/** Inferred type for a built parameter set. */
export type ParamValues = z.infer<ReturnType<typeof buildParamSchema>>;

/**
 * Zod schema for a single transaction row.
 *
 * Field-level issues are attached with explicit `path` values so callers can
 * report `field: message` instead of a generic root-level error.
 */
export const transactionRowSchema = z
  .object({
    amount: z.union([z.string(), z.number()]),
    asset: z.string().trim().min(1, "Asset is required"),
    destination: z.string().trim(),
    memo: z.string().optional(),
  })
  .superRefine((row, ctx) => {
    const rawAmount = typeof row.amount === "string" ? row.amount.trim() : row.amount;
    const amount = Number(rawAmount);
    if (rawAmount === "" || !Number.isFinite(amount)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["amount"],
        message: "Amount must be a finite number",
      });
    } else if (amount <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["amount"],
        message: "Amount must be greater than 0",
      });
    }

    if (row.destination !== "" && !isValidStellarAddress(row.destination)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["destination"],
        message: "Invalid Stellar address (checksum failed)",
      });
    }
  });

/** Inferred type for a transaction row. */
export type TransactionRow = z.infer<typeof transactionRowSchema>;
