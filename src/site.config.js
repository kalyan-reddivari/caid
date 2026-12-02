// Company details used across the public site. Change them here, not in the pages.
// Anything left empty ('') is hidden on the site instead of showing a placeholder.
// See CONTENT-TODO.md for the values that still need confirming before launch.

const SITE = {
  name: 'CAID',
  legalName: 'CAID LLC',
  // Used for canonical URLs, the sitemap and share previews. Override with VITE_SITE_URL at build time.
  url: (import.meta.env.VITE_SITE_URL || 'https://caid.com').replace(/\/$/, ''),
  email: 'info@caid-us.com',
  careersEmail: 'careers@caid-us.com',
  // Where the forms are sent: the email functions in api/mail/, which Vercel serves at /api/mail.
  // They mail through the Namecheap mailbox set in Vercel's environment variables (see README.md).
  mailApi: import.meta.env.VITE_MAIL_API || '/api/mail',
  // Supabase project that stores the job postings (see supabase/README.md). The publishable key is public
  // by design; row-level security in the database decides who may change jobs. Never put the secret key here.
  supabase: {
    url: import.meta.env.VITE_SUPABASE_URL || 'https://uvrjktszjbefsypbomcr.supabase.co',
    key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_a0wGAtwxMTr-bDMKhGYmug_rGSF0CEo',
  },
  // Auth0 login for the /admin page only (Single Page Application). These two values are public by design,
  // not secrets. In the Auth0 application settings list:
  //   Allowed Callback URLs: https://www.caid-us.com/admin, https://caid-us.com/admin, http://localhost:5173/admin
  //   Allowed Logout URLs and Allowed Web Origins: https://www.caid-us.com, https://caid-us.com, http://localhost:5173
  // Supabase trusts this tenant through Third-Party Auth (supabase/README.md).
  auth0: {
    domain: import.meta.env.VITE_AUTH0_DOMAIN || 'dev-w0mqgqtou6c6q46z.us.auth0.com',
    clientId: import.meta.env.VITE_AUTH0_CLIENT_ID || 'jYrvNPcfeMYzIUpFpcsYfjKjkURdolGP',
  },
  // E.164 for the tel: link, and how it should read on the page. Leave both empty to hide the phone number.
  phone: '',
  phoneDisplay: '',
  city: 'Atlanta',
  region: 'Georgia',
  regionCode: 'GA',
  country: 'US',
  hours: 'Monday to Friday, 9 am to 6 pm ET',
  // A scheduling page (Cal.com, Calendly, Microsoft Bookings…). When set, every "Book a call" button opens it.
  // When empty, the buttons open the contact page with "Discovery call" selected and we reply with times.
  bookingUrl: '',
  social: {
    linkedin: '',
    github: '',
  },
};

export default SITE;

export const hasBooking = () => !!SITE.bookingUrl;
