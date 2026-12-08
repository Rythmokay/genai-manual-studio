import { z } from "zod";

export const manualLayoutModeSchema = z.enum([
  "8-panel-strip",
  "8-panel-folded",
  "12-panel-folded",
]);

export const specRowSchema = z.object({
  label: z.string().trim().min(1).max(80),
  value: z.string().trim().min(1).max(200),
});

export const calloutItemSchema = z.object({
  label: z.string().trim().min(1).max(80),
  target: z.string().trim().min(1).max(160),
});

export const manualThemeSchema = z.object({
  backgroundColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default("#ffffff"),
  textColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default("#000000"),
  accentColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default("#000000"),
  borderColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default("#262626"),
});

export const manualFontFamilySchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-zA-Z0-9\s._-]+$/, "Invalid font family name.")
  .default("Inter");
export const manualFontScaleSchema = z.enum(["compact", "normal", "large"]);

export const manualTypographySchema = z.object({
  fontFamily: manualFontFamilySchema,
  scale: manualFontScaleSchema.default("normal"),
  autoFit: z.boolean().default(true),
});

export const productManualSchema = z.object({
  brandName: z.string().trim().min(1, "Brand name is required.").max(64),
  welcomeLine: z.string().trim().min(1).max(120),
  productName: z.string().trim().min(1, "Product name is required.").max(80),
  productSubtitle: z.string().trim().max(120),
  layout: manualLayoutModeSchema,
  brandStory: z.string().trim().max(2500),
  overview: z.string().trim().max(2500),
  keyFeatures: z.array(z.string().trim().max(240)).max(20),
  callouts: z.array(calloutItemSchema).max(16),
  appTitle: z.string().trim().max(80),
  appDescription: z.string().trim().max(2000),
  appUrl: z.string().trim().max(200),
  usageSteps: z.array(z.string().trim().max(400)).max(20),
  troubleshooting: z.array(z.string().trim().max(500)).max(20),
  specifications: z.array(specRowSchema).max(30),
  packageContents: z.array(z.string().trim().max(200)).max(20),
  customerCareEmail: z.string().trim().max(120),
  safetyNotes: z.array(z.string().trim().max(300)).max(15),
  theme: manualThemeSchema.optional(),
  typography: manualTypographySchema.optional(),
  productImageDataUrl: z
    .string()
    .max(2_000_000)
    .refine(
      (val) => val === "" || /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(val),
      "Invalid product image format."
    )
    .optional(),
  qrImageDataUrl: z
    .string()
    .max(1_000_000)
    .refine(
      (val) => val === "" || /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(val),
      "Invalid QR image format."
    )
    .optional(),
});

export const manualExportFormatSchema = z.enum(["pdf", "curve-pdf", "svg", "eps"]);

export const manualExportRequestSchema = z.object({
  format: manualExportFormatSchema,
  imposeBottomRow: z.boolean().default(true),
  manual: productManualSchema,
});

export type ManualLayoutMode = z.infer<typeof manualLayoutModeSchema>;
export type SpecRow = z.infer<typeof specRowSchema>;
export type CalloutItem = z.infer<typeof calloutItemSchema>;
export type ManualTheme = z.infer<typeof manualThemeSchema>;
export type ManualFontFamily = z.infer<typeof manualFontFamilySchema>;
export type ManualFontScale = z.infer<typeof manualFontScaleSchema>;
export type ManualTypography = z.infer<typeof manualTypographySchema>;
export type ProductManual = z.infer<typeof productManualSchema>;
export type ManualExportFormat = z.infer<typeof manualExportFormatSchema>;
export type ManualExportRequest = z.infer<typeof manualExportRequestSchema>;
