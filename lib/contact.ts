import { z } from "zod";

/**
 * The visitor's real contact details, validated the same way in the browser (for friendly
 * messages) and on the server (the part that counts). Nothing here is a sample or a default:
 * a request without usable contact details is rejected, not filled in.
 */
const digits = (s: string) => s.replace(/\D/g, "");

export const ContactSchema = z.object({
  name: z.string().trim().min(2, "Please enter your name.").max(80, "That name is too long."),
  phone: z.string().trim().max(24, "That phone number is too long.")
    .regex(/^[0-9()+.\-\s]+$/, "Enter a phone number using digits only.")
    .refine((p) => digits(p).length >= 10 && digits(p).length <= 15, "Enter a mobile number with area code."),
  email: z.string().trim().max(120, "That email is too long.").pipe(z.email("Enter a valid email address.")),
  address: z.string().trim().min(5, "Enter the property address.").max(160, "That address is too long."),
});

export type Contact = z.infer<typeof ContactSchema>;

/** First problem per field, or null when everything is valid. For the form. */
export function contactErrors(input: Partial<Record<keyof Contact, string>>): Partial<Record<keyof Contact, string>> | null {
  const r = ContactSchema.safeParse({ name: input.name ?? "", phone: input.phone ?? "", email: input.email ?? "", address: input.address ?? "" });
  if (r.success) return null;
  const out: Partial<Record<keyof Contact, string>> = {};
  for (const issue of r.error.issues) {
    const k = issue.path[0] as keyof Contact;
    if (!out[k]) out[k] = issue.message;
  }
  return out;
}
