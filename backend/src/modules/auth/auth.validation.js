import { z } from "zod";

export const authValidation = {
  register: {
    body: z
      .object({
        name: z.string().trim().min(2).max(100),
        email: z.string().trim().toLowerCase().email(),
        password: z
          .string()
          .min(8, "Password must be at least 8 characters")
          .max(100)
          .regex(
            /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
            "Password must include uppercase, lowercase, and a number"
          ),
      })
      .strict("Unexpected fields like role or plan are forbidden"),
  },

  login: {
    body: z
      .object({
        email: z.string().trim().toLowerCase().email(),
        password: z.string().min(1),
      })
      .strict(),
  },
};
