/** Countries offered as nationalities. The value sent to the server is the ISO 3166-1 alpha-2 code. */
const CODES = ('IQ IR LB TR SY JO SA AE QA KW BH OM YE EG PS SD MA TN DZ LY PK IN AF BD AZ AM GE TM UZ KZ KG TJ RU UA CN JP KR ID MY PH TH VN LK NP '
  + 'US CA MX BR AR CL CO PE VE GB IE FR DE IT ES PT NL BE LU CH AT SE NO DK FI IS PL CZ SK HU RO BG GR CY MT HR SI RS BA ME MK AL XK EE LV LT BY MD '
  + 'AU NZ ZA NG GH KE ET SO DJ ER MR TD NE ML SN CM CI UG TZ RW AO MZ ZM ZW').split(' ');

export function countryOptions(lang: 'ar' | 'en'): Array<{ code: string; name: string }> {
  const names = new Intl.DisplayNames([lang], { type: 'region' });
  return CODES.map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name, lang));
}
