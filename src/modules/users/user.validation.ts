import { z } from "zod";

export const updateProfileSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").max(60).optional(),
  image: z.string().url("Profile image must be a valid URL").optional().or(z.literal("")),
  phone: z.string().max(25).optional().or(z.literal("")),
  bio: z.string().max(500).optional().or(z.literal("")),
});

export const changeRoleSchema = z.object({
  role: z.enum(["buyer", "seller", "admin"]),
});

export const toggleBlockSchema = z.object({
  isBlocked: z.boolean(),
});