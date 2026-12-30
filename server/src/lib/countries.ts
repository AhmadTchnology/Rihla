/** Nationality handling: Shati expects ISO 3166-1 alpha-2 codes. */
const CODES = ('AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ '
  + 'DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP '
  + 'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ '
  + 'OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ '
  + 'UA UG US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW').split(' ');
const VALID = new Set(CODES);

/** Free-text values accepted from older clients and the agency group list. */
const NAMES: Record<string, string> = {
  iraqi: 'IQ', iraq: 'IQ', 'عراقي': 'IQ', 'كردي': 'IQ', iranian: 'IR', iran: 'IR', 'ايراني': 'IR', lebanese: 'LB', lebanon: 'LB', 'لبناني': 'LB',
  turkish: 'TR', turkey: 'TR', 'تركي': 'TR', omani: 'OM', oman: 'OM', saudi: 'SA', 'saudi arabia': 'SA', 'سعودي': 'SA',
  emirati: 'AE', uae: 'AE', 'اماراتي': 'AE', qatari: 'QA', qatar: 'QA', jordanian: 'JO', jordan: 'JO', 'اردني': 'JO',
  egyptian: 'EG', egypt: 'EG', 'مصري': 'EG', syrian: 'SY', syria: 'SY', 'سوري': 'SY', kuwaiti: 'KW', kuwait: 'KW', 'كويتي': 'KW',
  bahraini: 'BH', bahrain: 'BH', yemeni: 'YE', yemen: 'YE', pakistani: 'PK', indian: 'IN', american: 'US', british: 'GB', uk: 'GB',
  german: 'DE', french: 'FR', canadian: 'CA', australian: 'AU', azerbaijani: 'AZ', georgian: 'GE', russian: 'RU', chinese: 'CN',
  palestinian: 'PS', 'فلسطيني': 'PS', afghan: 'AF', sudanese: 'SD', moroccan: 'MA', tunisian: 'TN', algerian: 'DZ', libyan: 'LY',
};

/** Returns null for anything unrecognised: guessing would put the wrong nationality on a ticket. */
export function nationalityIso2(value: string): string | null {
  const raw = (value || '').trim().toLowerCase().replace(/[أإآ]/g, 'ا');
  if (NAMES[raw]) return NAMES[raw];
  const code = raw.toUpperCase();
  return VALID.has(code) ? code : null;
}
