import { formOptions, COUNTRIES, COUNTRY_CODES } from './data';

let cached: Awaited<ReturnType<typeof build>> | null = null;
async function build() {
  return { programmes: await formOptions(), countries: COUNTRIES.map((c) => c[0] as string), countryCodes: COUNTRY_CODES };
}
/** Validation context derived from the content collections (cached per server process). */
export async function enquiryContext() {
  if (!cached) cached = await build();
  return cached;
}
