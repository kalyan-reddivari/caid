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
  // Web app URL of the "CAID Website" Google Sheet script (see google-apps-script/README.md).
  // It serves the job openings, the /admin page, job applications and the contact forms.
  formsUrl: import.meta.env.VITE_FORMS_URL || '',
  // Auth0 login for the /admin page only (Single Page Application). These two values are public by design,
  // not secrets. In the Auth0 application settings list:
  //   Allowed Callback URLs: https://caid-us.com/admin, http://localhost:5173/admin
  //   Allowed Logout URLs and Allowed Web Origins: https://caid-us.com, http://localhost:5173
  // Keep `domain` the same as CONFIG.AUTH0_DOMAIN in google-apps-script/Code.gs.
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
