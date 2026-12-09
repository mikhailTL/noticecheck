import { z } from "zod";

const minNotice = z.object({
  value: z.number().positive(),
  unit: z.enum(["hours", "business_days", "calendar_days"]),
  exclude: z.array(z.enum(["saturday", "sunday", "legal_holiday"])).optional(),
  postingDayCounts: z.boolean().optional(),
});

const timingRule = z
  .object({
    meetingType: z.enum(["regular", "special", "emergency", "any"]),
    kind: z.enum(["fixed", "reasonable_no_number"]),
    minNotice: minNotice.optional(),
    appliesOnlyIfScheduledAheadDays: z.number().int().positive().optional(),
    websiteIsLegalPostingPlace: z.enum(["yes", "no", "unconfirmed"]),
    cite: z.string().min(1),
    citeUrl: z.string().url(),
    advisoryNote: z.string().optional(),
    appliesWhen: z
      .object({
        bodyTypes: z.array(z.enum(["city_council", "county_commission", "school_board", "other"])).optional(),
        meetingHeldAwayFromSuperintendentOffice: z.literal(true).optional(),
      })
      .optional(),
  })
  .refine((r) => (r.kind === "fixed") === (r.minNotice !== undefined), {
    message: "fixed rules need minNotice; reasonable_no_number rules must not have one",
  });

export const rulePackSchema = z.object({
  state: z.enum(["FL", "CA", "TX", "MA", "NY"]),
  law: z.string().min(1),
  lastVerified: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  approvedBy: z.string().optional(),
  timing: z.array(timingRule).min(1),
  agendaDetail: z.object({
    rule: z.string(),
    description: z.string(),
    cite: z.string(),
    citeUrl: z.string().url().optional(),
    approxWordLimit: z.number().optional(),
  }),
  closedSession: z.object({
    allowedPurposesCite: z.string(),
    purposeCount: z.number().int().positive(),
    citeUrl: z.string().url().optional(),
    requiresCitationOrAnnouncement: z.boolean(),
    note: z.string().optional(),
  }),
  remedy: z.object({ description: z.string(), cite: z.string(), citeUrl: z.string().url().optional() }),
});
