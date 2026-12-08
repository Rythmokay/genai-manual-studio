import { z } from "zod";

/**
 * Valid Login ID / email format: 3-64 characters supporting emails and handles.
 */
export const loginIdSchema = z
  .string()
  .trim()
  .min(3, "Login ID must be at least 3 characters.")
  .max(64, "Login ID cannot exceed 64 characters.")
  .regex(
    /^[a-zA-Z0-9._@+-]+$/,
    "Login ID contains invalid characters."
  );

/**
 * Password policy enforcing minimum length and character diversity.
 */
export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password cannot exceed 128 characters.")
  .regex(/[a-zA-Z]/, "Password must include at least one letter.")
  .regex(/[0-9]/, "Password must include at least one number.")
  .regex(/[^A-Za-z0-9]/, "Password must include at least one special character.");

export const loginSchema = z.object({
  loginId: loginIdSchema,
  password: z.string().min(1, "Password is required.").max(128),
});

export const registerSchema = z
  .object({
    loginId: loginIdSchema,
    displayName: z
      .string()
      .trim()
      .min(2, "Display name must be at least 2 characters.")
      .max(48, "Display name cannot exceed 48 characters."),
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Please confirm your password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

export const sessionPayloadSchema = z.object({
  sub: z.string().min(1),
  loginId: loginIdSchema,
  displayName: z.string().min(1),
  role: z.enum(["operator", "admin"]),
  iat: z.number().int().positive(),
  exp: z.number().int().positive(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type SessionPayload = z.infer<typeof sessionPayloadSchema>;
