import { z } from 'zod';

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

export const signupSchema = z.object({
  email: z
    .string({ required_error: 'Email is required.' })
    .trim()
    .min(1, 'Email is required.')
    .email('Please enter a valid email address.')
    .max(254, 'Email is too long.')
    .transform((v) => v.toLowerCase()),
  displayName: z
    .string()
    .trim()
    .max(60, 'Display name must be 60 characters or fewer.')
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  password: z
    .string({ required_error: 'Password is required.' })
    .min(1, 'Password is required.')
    .min(8, 'Password must be at least 8 characters long.')
    .max(128, 'Password must be 128 characters or fewer.'),
});

export const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email is required.' })
    .trim()
    .min(1, 'Email is required.')
    .email('Please enter a valid email address.')
    .transform((v) => v.toLowerCase()),
  password: z
    .string({ required_error: 'Password is required.' })
    .min(1, 'Password is required.'),
});

export const forgotPasswordSchema = z.object({
  email: z
    .string({ required_error: 'Email is required.' })
    .trim()
    .min(1, 'Email is required.')
    .email('Please enter a valid email address.')
    .max(254, 'Email is too long.')
    .transform((v) => v.toLowerCase()),
}).strict();

export const resetPasswordSchema = z.object({
  token: z
    .string({ required_error: 'Reset token is required.' })
    .length(43, 'Reset token is invalid.')
    .regex(/^[A-Za-z0-9_-]+$/, 'Reset token is invalid.'),
  newPassword: z
    .string({ required_error: 'New password is required.' })
    .min(1, 'New password is required.')
    .min(8, 'Password must be at least 8 characters long.')
    .max(128, 'Password must be 128 characters or fewer.'),
}).strict();

export const shareRoleSchema = z.enum(['editor', 'viewer']);

export const shareListSchema = z.object({
  email: z
    .string({ required_error: 'Email is required.' })
    .trim()
    .min(1, 'Email is required.')
    .email('Please enter a valid email address.')
    .transform((v) => v.toLowerCase()),
  role: shareRoleSchema.optional().default('editor'),
});

export const updateShareSchema = z.object({
  role: shareRoleSchema,
});

export const listNameSchema = z.object({
  name: z
    .string({ required_error: 'List name is required.' })
    .trim()
    .min(1, 'List name cannot be empty.')
    .max(100, 'List name must be 100 characters or fewer.'),
});

export const createItemSchema = z.object({
  text: z
    .string({ required_error: 'Task description is required.' })
    .trim()
    .min(1, 'Task description cannot be empty.')
    .max(500, 'Task description must be 500 characters or fewer.'),
  dueDate: z
    .string()
    .regex(isoDatePattern, 'Due date must be in YYYY-MM-DD format.')
    .nullable()
    .optional(),
});

export const updateItemSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(1, 'Task description cannot be empty.')
      .max(500, 'Task description must be 500 characters or fewer.')
      .optional(),
    isDone: z.boolean().optional(),
    dueDate: z
      .string()
      .regex(isoDatePattern, 'Due date must be in YYYY-MM-DD format.')
      .nullable()
      .optional(),
  })
  .refine(
    (data) => data.text !== undefined || data.isDone !== undefined || data.dueDate !== undefined,
    { message: 'At least one field (text, isDone, or dueDate) must be provided.' }
  );

export const reorderItemsSchema = z.object({
  itemIds: z
    .array(z.string().min(1))
    .min(1, 'At least one item ID is required.')
    .max(1000),
});

export function formatZodError(error: z.ZodError): {
  message: string;
  fieldErrors: Record<string, string>;
} {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0] ? String(issue.path[0]) : '_form';
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  const firstMessage = error.issues[0]?.message ?? 'Invalid request data.';
  return { message: firstMessage, fieldErrors };
}
