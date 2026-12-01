import { z } from "zod";

/** A saved measurement profile as the customer sends it (values in cm). */
export const profileSchema = z.object({
  name: z.string().trim().min(1).max(60),
  wearer: z.enum(["MAN", "BOY"]),
  unit: z.enum(["in", "cm"]),
  values: z.record(z.string(), z.number()),
});
