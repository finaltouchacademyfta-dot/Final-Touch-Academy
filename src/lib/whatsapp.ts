/**
 * WhatsApp click-to-chat links. These only OPEN WhatsApp with a prefilled
 * message; the visitor must press Send. Nothing is submitted automatically.
 */
export function waDigits(e164: string) {
  return e164.replace(/\D/g, '');
}
export function waLink(e164: string | null | undefined, text: string) {
  if (!e164) return null;
  return `https://wa.me/${waDigits(e164)}?text=${encodeURIComponent(text)}`;
}
export const waSubjectMessage = (subject: string, context?: string) =>
  `Assalamu alaikum, Final Touch Academy. I would like to discuss ${subject}${context ? ` (${context})` : ''} mentorship. Could you tell me about mentor availability?`;
export const waGeneralMessage = () =>
  'Assalamu alaikum, Final Touch Academy. I would like to know more about one to one mentorship for a student.';
