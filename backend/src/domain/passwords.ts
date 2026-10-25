import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 8;
// Upper bound stops absurdly long inputs being fed to the (deliberately slow) hash.
export const PASSWORD_MAX_LENGTH = 128;

// A short list of the passwords attackers try first, lower-cased. Not a substitute for length:
// it only removes the worst choices that still pass an 8 character minimum. Extend as needed.
const COMMON_PASSWORDS = new Set([
  "password", "password1", "password12", "password123", "passw0rd", "p@ssw0rd", "p@ssword",
  "12345678", "123456789", "1234567890", "123123123", "12341234", "11111111", "00000000", "87654321",
  "qwertyui", "qwertyuiop", "qwerty123", "qwerty12", "1q2w3e4r", "1qaz2wsx", "zxcvbnm1", "asdfghjk", "asdfghjkl",
  "iloveyou", "iloveyou1", "welcome1", "welcome123", "letmein1", "letmein123", "admin123", "administrator",
  "abc12345", "abcd1234", "abcdefgh", "monkey123", "dragon123", "football", "football1", "baseball", "superman",
  "princess", "sunshine", "trustno1", "whatever", "starwars", "master123", "login123", "changeme", "changeme1",
  "nigeria1", "nigeria123", "lagos123", "naija123", "ibadan123", "ogbomoso", "ogbomosho", "ogbomoso1",
  "lautech1", "lautech12", "lautech123", "lautech2020", "lautech2024", "lautech2025", "lautech2026",
  "mssnlautech", "mssn1234", "mssn12345", "bismillah", "bismillah1", "alhamdulillah", "allahuakbar",
  "muhammad1", "muhammad123", "abdullah1", "bismillah123", "inshaallah", "mashaallah", "ramadan123",
]);

export const isCommonPassword = (password: string) => COMMON_PASSWORDS.has(password.toLowerCase());

/** Policy for choosing a new password (sign-up, reset, change). */
export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters.`)
  .max(PASSWORD_MAX_LENGTH, `Use at most ${PASSWORD_MAX_LENGTH} characters.`)
  .refine((p) => !isCommonPassword(p), "That password is too common. Choose another.");

/** Sign-in only checks the length cap; the stored hash decides the rest. */
export const existingPasswordSchema = z.string().min(1, "Enter your password.").max(PASSWORD_MAX_LENGTH);
