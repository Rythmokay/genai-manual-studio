import { z } from "zod";

export const chatMessageSchema = z.object({
  role: z.enum(["system", "user", "assistant"]),
  content: z.string().trim().min(1, "Message cannot be empty.").max(8000),
});

export const chatRequestSchema = z.object({
  mode: z.enum(["chat", "agent"]).default("chat"),
  prompt: z.string().trim().min(1, "Prompt cannot be empty.").max(4000),
  temperature: z.number().min(0).max(2).optional(),
});

export const ragIngestSchema = z.object({
  action: z.literal("ingest"),
  sourceId: z.string().trim().min(1, "Source ID is required.").max(120),
  text: z.string().trim().min(10, "Document text must be at least 10 characters.").max(50000),
});

export const ragQuerySchema = z.object({
  action: z.literal("query"),
  question: z.string().trim().min(2, "Question is too short.").max(2000),
});

export const ragRequestSchema = z.discriminatedUnion("action", [
  ragIngestSchema,
  ragQuerySchema,
]);

export type ChatRequestInput = z.infer<typeof chatRequestSchema>;
export type RagRequestInput = z.infer<typeof ragRequestSchema>;
