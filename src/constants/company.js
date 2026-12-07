/**
 * Business details from the company's branding (RMC truck livery and website
 * mock-up). Anything not known yet (e.g. operating hours) is left out rather than invented.
 */
export const COMPANY = {
  name: 'Real Moving Canada',
  legalName: 'Real Moving Canada Inc.',
  /** The company motto — used everywhere a tagline or slogan appears. */
  motto: 'Movers You Can Trust',
  services: 'Moving • Junk Removal • Storage',
  /** Toll-free — the primary number shown everywhere a single phone number appears. */
  phone: '1-888-221-1443',
  phoneTel: '+18882211443',
  /** Local Saskatoon lines — shown alongside the toll-free number where more than one appears. */
  phone2: '+1 (306) 880 4560',
  phone2Tel: '+13068804560',
  phone3: '+1 (306) 202 7026',
  phone3Tel: '+13062027026',
  email: 'info@realmovingcanada.ca',
  website: 'www.realmovingcanada.ca',
  address: {
    street: '231 Flynn Bend',
    city: 'Saskatoon',
    province: 'Saskatchewan',
    provinceCode: 'SK',
    postal: 'S7V 1R9',
  },
};

/**
 * The three brand lines to use consistently across the site: the main slogan,
 * a supporting message, and the service promise.
 */
export const BRAND = {
  slogan: 'Movers You Can Trust.',
  message: 'Every Move Matters. Every Item Deserves Care.',
  promise: 'We Treat Your Items Like New, Every Time.',
};

export const ADDRESS_LINE = `${COMPANY.address.street}, ${COMPANY.address.city}, ${COMPANY.address.provinceCode} ${COMPANY.address.postal}`;

export const MAP_EMBED_URL =
  'https://www.google.com/maps/embed?origin=mfe&pb=!1m3!2m1!1s231+Flynn+Bend,+Saskatoon,+SK+S7V+1R9!6i15';
export const MAP_DIRECTIONS_URL =
  'https://www.google.com/maps/dir/?api=1&destination=231+Flynn+Bend%2C+Saskatoon%2C+SK+S7V+1R9';
