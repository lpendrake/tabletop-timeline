/** True for URLs the app may hand to the operating system (http, https, mailto). */
export function isExternalUrl(url: string): boolean {
  return /^(?:https?|mailto):/i.test(url);
}
