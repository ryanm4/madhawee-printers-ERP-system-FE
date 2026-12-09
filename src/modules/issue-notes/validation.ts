import { z } from "zod";

export const issueNoteItemSchema = z.object({
  item_id: z.coerce.number().min(1, "Item is required"),
  quantity: z.coerce.number(),
});

export const issueNoteSchema = z.object({
  date: z.date().min(new Date(0), "Date is required"),
  remarks: z.string().optional(),
  collector_name: z.string().min(1, "Collector name is required"),
  job_id: z.coerce.number().min(1, "Job is required"),
  items: z.array(issueNoteItemSchema).min(1, "At least one item is required"),
});

/** Creating from an MRN: the job becomes optional, but one of the two is needed */
export const createIssueNoteSchema = issueNoteSchema
  .extend({
    job_id: z.coerce.number().min(0),
    mrn_id: z.coerce.number().optional(),
  })
  .refine((v) => v.job_id > 0 || (v.mrn_id ?? 0) > 0, { message: "Pick a job or an MRN", path: ["job_id"] });
