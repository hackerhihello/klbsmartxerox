export const upiHint =
  "Enter a UPI ID like shop@bank or leave it blank for cash only.";
export function validUpi(value: unknown) {
  return (
    typeof value === "string" &&
    (!value.trim() || /^[\w.-]+@[\w.-]+$/.test(value.trim()))
  );
}
export const logoHint = "Choose a JPG or PNG logo under 85 KB.";
