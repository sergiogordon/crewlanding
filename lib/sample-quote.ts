// Fixed inputs for the public assessment. The server owns the contact details;
// browsers never need to submit a real person's name, phone or email.
export const SAMPLE_QUOTE = {
  name: "Jordan Sample",
  phone: "(254) 555-0142",
  message: "Synthetic assessment request. Please do not contact.",
} as const;
