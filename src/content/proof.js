// Evidence for the public site: case studies, client quotes, client names and the leadership team.
//
// A section with no entries is hidden. (An entry marked `placeholder: true` shows only while running the
// site locally with a "Placeholder" label, and is left out of production builds.)
// Never publish a client name, logo, quote or number without the client's written permission.

export const SHOW_PLACEHOLDERS = import.meta.env.DEV;

export const live = (items) => items.filter((i) => !i.placeholder || SHOW_PLACEHOLDERS);

// Case studies ("Selected work"). Empty means the section is hidden. Each entry looks like:
// {
//   client: 'A regional distributor, 600 staff',   // or the client's name, with permission
//   industry: 'Distribution',
//   title: 'One line on what changed for the client',
//   systems: ['SAP', 'Salesforce'],
//   result: '40%',
//   resultLabel: 'less time to close the books',
//   summary: 'Two sentences: the problem they had, and what CAID built or connected to fix it.',
// }
export const CASE_STUDIES = [];

// Client quotes for the home page. Empty means the section is hidden. To show one, add
// { quote: '…', name: 'Full name', role: 'Job title, Company' } (approved by the client in writing).
export const TESTIMONIALS = [];

// Client or partner names shown in a single "Trusted by" line under the home page hero.
// Empty means the line is hidden. Add entries like { name: 'Company name' }.
export const CLIENTS = [];

export const TEAM = [
  // Photos live in public/team/. Edit the bios freely; they show under each name on the About page.
  // `linkedin` is optional: add the profile URL to show a LinkedIn link under the bio.
  { name: 'Kalyan Reddivari', role: 'Founder and CEO', photo: '/team/kalyan.jpg', initials: 'KR', linkedin: '',
    bio: 'About 18 years in enterprise architecture, platform engineering, systems integration and AI. '
      + "Sets CAID's direction, leads architecture on client engagements, and works with clients on where integration and AI pay off." },
  // Hidden for now. Uncomment to show them again.
  // { name: 'Sandeep Reddivari', role: 'Co-Founder', photo: '/team/sandeep.jpg', initials: 'SR',
  //   bio: "Builds CAID's client partnerships and keeps every engagement focused on outcomes." },
  // { name: 'Sangeetha Gattam', role: 'Chief of Operations', photo: '/team/sangeetha.jpg', initials: 'SG',
  //   bio: 'Runs delivery, people and operations so projects ship on time and on budget.' },
];

// Short company facts for the About page. Add more as needed, e.g. { label: 'Founded', value: '2019' }.
export const COMPANY_FACTS = [
  { label: 'Legal entity', value: 'CAID LLC' },
  { label: 'Headquarters', value: 'Atlanta, Georgia' },
];
