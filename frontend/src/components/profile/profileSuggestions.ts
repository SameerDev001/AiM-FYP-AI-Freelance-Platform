/**
 * Ready-made options for the headline and skills fields, so people can pick
 * instead of typing. Free text is always allowed too.
 */

export const SKILL_GROUPS: { group: string; skills: string[] }[] = [
  {
    group: 'Roles',
    skills: ['Web Development', 'Mobile App Development', 'Full-Stack Development', 'Frontend Development',
      'Backend Development', 'UI/UX Design', 'E-commerce Development', 'API Development', 'Software Testing'],
  },
  {
    group: 'Frontend',
    skills: ['React', 'Next.js', 'Vue.js', 'Angular', 'TypeScript', 'JavaScript', 'HTML', 'CSS', 'Tailwind CSS',
      'Bootstrap', 'Redux'],
  },
  {
    group: 'Backend',
    skills: ['Node.js', 'Express.js', 'NestJS', 'Laravel', 'PHP', 'Python', 'Django', 'FastAPI', 'Flask',
      'ASP.NET Core', 'C#', 'Java', 'Spring Boot', 'Go', 'REST APIs', 'GraphQL'],
  },
  {
    group: 'Mobile',
    skills: ['Flutter', 'Dart', 'React Native', 'Kotlin', 'Android', 'Swift', 'iOS'],
  },
  {
    group: 'Databases',
    skills: ['MySQL', 'PostgreSQL', 'MongoDB', 'Firebase', 'Supabase', 'SQL Server', 'Redis', 'Prisma'],
  },
  {
    group: 'CMS and e-commerce',
    skills: ['WordPress', 'WooCommerce', 'Shopify', 'Elementor'],
  },
  {
    group: 'Design',
    skills: ['Figma', 'Adobe XD', 'Adobe Photoshop', 'Adobe Illustrator', 'Graphic Design'],
  },
  {
    group: 'Cloud and DevOps',
    skills: ['AWS', 'Google Cloud', 'Azure', 'Docker', 'Kubernetes', 'Git', 'CI/CD', 'Linux', 'Vercel'],
  },
  {
    group: 'Data and AI',
    skills: ['Machine Learning', 'Deep Learning', 'Data Analysis', 'Pandas', 'TensorFlow', 'PyTorch', 'Power BI',
      'Excel', 'OpenAI API', 'Chatbots'],
  },
  {
    group: 'Payments and integrations',
    skills: ['JazzCash', 'Easypaisa', 'Stripe', 'Payment Gateway Integration', 'WhatsApp API', 'Google Maps API'],
  },
  {
    group: 'Other',
    skills: ['SEO', 'Unity', 'Game Development', 'Jest', 'Selenium', 'Cypress', 'Web Scraping', 'Chrome Extensions'],
  },
]

export const ALL_SKILLS = SKILL_GROUPS.flatMap((g) => g.skills)

export const SKILL_GROUP: Record<string, string> = Object.fromEntries(
  SKILL_GROUPS.flatMap((g) => g.skills.map((s) => [s, g.group])),
)

/** Short forms people type, mapped to the option they mean. */
const ALIASES: Record<string, string> = {
  js: 'JavaScript', ts: 'TypeScript', node: 'Node.js', nodejs: 'Node.js', express: 'Express.js', expressjs: 'Express.js',
  next: 'Next.js', nextjs: 'Next.js', vue: 'Vue.js', vuejs: 'Vue.js', reactjs: 'React', 'react js': 'React',
  rn: 'React Native', nest: 'NestJS', 'nest js': 'NestJS', postgres: 'PostgreSQL', mongo: 'MongoDB', wp: 'WordPress',
  tailwind: 'Tailwind CSS', 'asp.net': 'ASP.NET Core', dotnet: 'ASP.NET Core', '.net': 'ASP.NET Core', 'c sharp': 'C#',
  spring: 'Spring Boot', golang: 'Go', ml: 'Machine Learning', ai: 'Machine Learning', ui: 'UI/UX Design',
  ux: 'UI/UX Design', 'ui/ux': 'UI/UX Design', 'web dev': 'Web Development', 'app development': 'Mobile App Development',
  'mobile development': 'Mobile App Development', 'android development': 'Android', 'ios development': 'iOS',
  'full stack': 'Full-Stack Development', fullstack: 'Full-Stack Development', 'front end': 'Frontend Development',
  'back end': 'Backend Development', qa: 'Software Testing', testing: 'Software Testing', k8s: 'Kubernetes',
  gcp: 'Google Cloud', ps: 'Adobe Photoshop', photoshop: 'Adobe Photoshop', illustrator: 'Adobe Illustrator',
}

/** Skills that usually go together, used for the "Quick add" row. */
const RELATED: Record<string, string[]> = {
  React: ['Next.js', 'TypeScript', 'Tailwind CSS', 'Redux', 'Node.js'],
  'Next.js': ['React', 'TypeScript', 'Tailwind CSS', 'Vercel'],
  'Vue.js': ['JavaScript', 'Laravel', 'Tailwind CSS'],
  Angular: ['TypeScript', 'ASP.NET Core', 'SQL Server'],
  'Node.js': ['Express.js', 'MongoDB', 'REST APIs', 'NestJS'],
  'Express.js': ['Node.js', 'MongoDB', 'REST APIs'],
  NestJS: ['Node.js', 'TypeScript', 'PostgreSQL', 'Prisma'],
  Laravel: ['PHP', 'MySQL', 'Vue.js', 'REST APIs'],
  PHP: ['Laravel', 'MySQL', 'WordPress'],
  Python: ['Django', 'FastAPI', 'Pandas', 'PostgreSQL'],
  Django: ['Python', 'PostgreSQL', 'REST APIs'],
  Flutter: ['Dart', 'Firebase', 'Android', 'iOS'],
  'React Native': ['React', 'JavaScript', 'Firebase', 'Android', 'iOS'],
  Kotlin: ['Android', 'Firebase'],
  Swift: ['iOS', 'Firebase'],
  WordPress: ['WooCommerce', 'Elementor', 'PHP', 'SEO'],
  Shopify: ['E-commerce Development', 'SEO'],
  'UI/UX Design': ['Figma', 'Adobe XD', 'Adobe Photoshop'],
  Figma: ['UI/UX Design', 'Adobe XD'],
  'Machine Learning': ['Python', 'TensorFlow', 'PyTorch', 'Pandas'],
  'Data Analysis': ['Python', 'Pandas', 'Power BI', 'Excel'],
  'ASP.NET Core': ['C#', 'SQL Server', 'Angular'],
  'Web Development': ['HTML', 'CSS', 'JavaScript', 'React', 'Node.js'],
  'Mobile App Development': ['Flutter', 'React Native', 'Firebase'],
  'Full-Stack Development': ['React', 'Node.js', 'MongoDB', 'Express.js'],
  'E-commerce Development': ['Shopify', 'WooCommerce', 'Payment Gateway Integration'],
}

export const STARTER_SKILLS = ['React', 'Node.js', 'Laravel', 'Flutter', 'WordPress', 'Python', 'MySQL', 'Figma']

export const DEVELOPER_HEADLINES = [
  'Full-Stack Developer (MERN)',
  'React and Node.js Developer',
  'Laravel and PHP Developer',
  'Flutter Mobile App Developer',
  'React Native Developer',
  'Android Developer (Kotlin)',
  'iOS Developer (Swift)',
  'Next.js Frontend Developer',
  'Python and Django Developer',
  'ASP.NET Core Developer',
  'WordPress and WooCommerce Developer',
  'Shopify Store Developer',
  'UI/UX Designer (Figma)',
  'Machine Learning Engineer',
  'DevOps and Cloud Engineer',
  'QA and Test Automation Engineer',
]

export const CLIENT_HEADLINES = [
  'Small business owner',
  'Startup founder',
  'Retail shop or store',
  'Restaurant or café',
  'School, college or academy',
  'Clinic or hospital',
  'Hotel or guest house',
  'Real estate agency',
  'E-commerce brand',
  'NGO or non-profit',
  'Agency hiring for client work',
  'Student with a project',
]

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

/** Edit distance, for catching typos like "Web develeopment". */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return row[b.length]
}

const allowedTypos = (len: number) => (len >= 9 ? 2 : len >= 5 ? 1 : 0)

/**
 * How well `option` matches what was typed: lower is better, null hides it.
 * Handles prefixes ("rea"), words inside ("native"), short forms ("node")
 * and small typos ("develeopment").
 */
export function matchScore(option: string, typed: string): number | null {
  const q = norm(typed)
  if (!q) return 0
  const o = option.toLowerCase()
  if (o.startsWith(q)) return 0
  if (ALIASES[q] === option) return 0
  if (o.split(/[\s/.()-]+/).some((w) => w.startsWith(q))) return 1
  if (o.includes(q)) return 2
  const typos = allowedTypos(q.length)
  if (typos) {
    // Compare against the option and against each tail that starts at a word,
    // so "develeopment" finds "Web Development".
    const tails = [o, ...[...o.matchAll(/[\s/(-]+/g)].map((m) => o.slice((m.index ?? 0) + m[0].length))]
    if (tails.some((t) => distance(q, t) <= typos || distance(q, t.slice(0, q.length)) <= typos)) return 3
  }
  return null
}

/** Best options first, for an Autocomplete's filterOptions. */
export function rankOptions(options: string[], typed: string, limit = 40): string[] {
  if (!norm(typed)) return options
  return options
    .map((o, i) => ({ o, i, s: matchScore(o, typed) }))
    .filter((x): x is { o: string; i: number; s: number } => x.s !== null)
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.o)
}

/**
 * Turn typed text into a clean skill: the matching option's spelling if it is
 * a known skill, a short form, or a near typo of exactly one; else the text as typed.
 */
export function canonicalSkill(raw: string): string {
  const text = raw.trim().replace(/\s+/g, ' ').slice(0, 40)
  const q = norm(text)
  if (!q) return ''
  const exact = ALL_SKILLS.find((s) => s.toLowerCase() === q)
  if (exact) return exact
  if (ALIASES[q]) return ALIASES[q]
  const typos = allowedTypos(q.length)
  if (typos) {
    const close = ALL_SKILLS.filter((s) => distance(q, s.toLowerCase()) <= typos)
    if (close.length === 1) return close[0]
  }
  return text
}

const skillKey = (s: string) => canonicalSkill(s).toLowerCase().replace(/[^a-z0-9#+]/g, '')

/**
 * Which of a brief's tech requirements are on a developer's profile. Short forms
 * count ("node" covers "Node.js backend"), but "Java" does not cover "JavaScript".
 */
export function matchSkills(requirements: string[], skills: string[]): Set<string> {
  const mine = new Set(skills.map(skillKey).filter(Boolean))
  const hits = new Set<string>()
  for (const req of requirements) {
    const words = req.split(/[\s,/()]+/).filter(Boolean)
    if (mine.has(skillKey(req)) || words.some((w) => mine.has(skillKey(w)))) hits.add(req)
  }
  return hits
}

const KNOWN = new Set(ALL_SKILLS.map((s) => s.toLowerCase()))

/**
 * Whether a brief's tech requirement names an actual skill ("React", "Node.js
 * backend") rather than a description ("Web browser based application").
 */
export function isKnownSkill(requirement: string): boolean {
  const known = (s: string) => KNOWN.has(canonicalSkill(s).toLowerCase())
  return known(requirement) || requirement.split(/[\s,/()]+/).some((w) => w.length > 1 && known(w))
}

/** Skills to offer as one-tap additions, based on the headline and what is already picked. */
export function suggestSkills(headline: string, selected: string[], limit = 8): string[] {
  const have = new Set(selected.map((s) => s.toLowerCase()))
  const out: string[] = []
  const push = (s: string) => {
    if (!have.has(s.toLowerCase()) && !out.includes(s)) out.push(s)
  }
  const h = headline.toLowerCase()
  if (/\bmern\b/.test(h)) ['React', 'Node.js', 'Express.js', 'MongoDB'].forEach(push)
  for (const s of ALL_SKILLS) {
    const word = new RegExp(`(?<![a-z0-9])${s.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`)
    if (s.length > 2 && word.test(h)) {
      push(s)
      RELATED[s]?.forEach(push)
    }
  }
  for (const s of selected) {
    const known = canonicalSkill(s)
    RELATED[known]?.forEach(push)
  }
  STARTER_SKILLS.forEach(push)
  return out.slice(0, limit)
}
