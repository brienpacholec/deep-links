// The one source for everything on the site: the journey, the search index and /resume.
// The phone number is left out on purpose. This file ships to the public.

export interface Job {
  company: string
  place: string
  roles: { title: string; dates: string; points: string[] }[]
}

export const person = {
  name: 'Brien Pacholec',
  email: 'brienpacholec@gmail.com',
  site: 'brienpacholec.com',
  place: 'Layton, UT',
  summary:
    'Elastic Certified Engineer with 4+ years building and operating search at scale on the Elastic Stack. Builds low latency search APIs, high volume indexing pipelines, and performance benchmarking for Elasticsearch clusters. Owns search systems end to end, from cluster design and ingestion to query performance, resiliency, and security.',
}

export const skills: [string, string][] = [
  ['Search', 'Elasticsearch, Elastic Stack, Elastic Rally, index and query design, search API development, cluster resiliency and failover'],
  ['Languages and frameworks', 'Python, FastAPI, PHP, Vue.js, Nuxt'],
  ['Infrastructure', 'AWS (Amplify, IAM, DynamoDB), Docker, Wiz container security'],
  ['Data', 'MySQL, Microsoft SQL Server, Apache Airflow'],
  ['Certifications', 'Elastic Certified Engineer'],
]

export const jobs: Job[] = [
  {
    company: 'ACV Auctions',
    place: 'Buffalo NY',
    roles: [
      {
        title: 'Software Engineer IV, Search',
        dates: 'May 2025 to Present',
        points: [
          "Introduced Elastic Rally macrobenchmarking into the search service pipeline, establishing the team's first performance baselines for query and indexing regression detection",
          'Orchestrated quarterly resiliency fire drills on search infrastructure, driving failover improvements that cut mean time to recovery from 90 minutes to 15 minutes',
          'Remediated every critical and high severity Wiz finding across 21 deployed search services, bringing all container images to a clean scan state',
          'Led search feature initiatives end to end across a team of 4 engineers, owning scoping, ticket creation, and delivery',
        ],
      },
      {
        title: 'Software Engineer III, Search',
        dates: 'April 2024 to May 2025',
        points: [
          'Engineered a cross service notification tracking system on Elasticsearch, indexing billions of documents per day at 21ms p99 latency',
          'Architected large scale search system designs and translated them into groomed, executable backlogs for a team of 4',
        ],
      },
      {
        title: 'Software Engineer II, Search',
        dates: 'Jan 2022 to April 2024',
        points: [
          'Built FastAPI search services on the Elastic Stack serving queries across 50 million records with sub 200ms response times',
          'Implemented a multi cloud disaster recovery strategy for search, achieving a 15 minute RTO and 5 minute RPO',
        ],
      },
    ],
  },
  {
    company: 'Muscle Dummies',
    place: 'Remote',
    roles: [
      {
        title: 'Head of Engineering, Founding',
        dates: 'October 2020 to Present',
        points: [
          'Own the full stack of a consumer health app on AWS Amplify, including iOS and Android frontends, backend data layer, authentication, and internal admin tooling',
          'Lead a small engineering team with end to end accountability for roadmap, ticket grooming, and release cadence',
          'Built subscription and monetization infrastructure supporting 1,500 daily active users and over $20,000 MRR across trial, monthly, and lifetime tiers',
          'Built and scaled e-commerce storefronts for health and fitness brands generating over $2 million in annual sales',
        ],
      },
    ],
  },
  {
    company: 'Daemen College',
    place: 'Buffalo NY',
    roles: [
      {
        title: 'Web Developer',
        dates: 'Jan 2019 to Jan 2022',
        points: [
          'Automated data pipelines with Apache Airflow and built system wide third party integrations',
          'Built full stack student and faculty portal features using PHP, Vue.js, and MySQL',
          'Developed ASP.NET reporting systems on Microsoft SQL Server',
        ],
      },
    ],
  },
]

export const education = [
  { school: 'Daemen College, Buffalo NY', degree: 'Master of Business Administration, International Business', date: 'Dec 2021' },
  { school: 'Ithaca College, Ithaca NY', degree: 'Bachelor of Arts, Computer Science', date: 'May 2019' },
]

// ---- The journey: one search, and each step down in size is one step of it ----

export interface Stop {
  id: string
  scale: string // the size of thing you are looking at
  figure?: string
  title: string
  when?: string
  body: string
}

export const stops: Stop[] = [
  {
    id: 'everything',
    scale: 'Cosmic web',
    title: 'Every search starts with everything',
    body: 'Picture each point of light as a record. I built search across 50 million of them that answers in under 200ms.',
    when: 'ACV Auctions, Software Engineer II, 2022 to 2024',
  },
  {
    id: 'index',
    scale: 'Galaxy cluster',
    figure: '21ms',
    title: 'An index knows where to look, so you can skip the rest of the universe',
    body: 'The one I built takes in billions of documents a day at 21ms p99.',
    when: 'ACV Auctions, Software Engineer III, 2024 to 2025',
  },
  {
    id: 'failure',
    scale: 'Galaxy group',
    figure: '90',
    title: 'minutes until two become one again',
    body: 'When a search cluster fails, everything it was doing crashes into the one taking over. Until they settle, you are in the danger zone. I set off that collision on purpose every quarter, and recovery went from 90 minutes to 15.',
    when: 'ACV Auctions, Software Engineer IV, 2025 to now',
  },
  {
    id: 'filter',
    scale: 'Galaxy',
    title: 'Then ask for exactly what you need',
    body: 'Every star that does not match goes dark. Try switching these off and on.',
  },
  {
    id: 'rank',
    scale: 'Solar system',
    title: 'What is left gets ranked, and the strongest match pulls everything in',
    body: 'This is the work that gives mine its gravity.',
  },
]

export const filters = ['Elastic Certified', 'Python', 'Has led a team'] as const

// Closest orbit first, Mercury to Neptune: one for each planet in cosmos.ts. Always a number and two words,
// so it reads at a glance, and always something the jobs above back up.
export const orbits = [
  { figure: '1B+', text: 'documents daily' },
  { figure: '<200ms', text: 'search latency' },
  { figure: '1,500', text: 'daily users' },
  { figure: '21', text: 'services secured' },
  { figure: '$2M+', text: 'annual sales' },
  { figure: '50M', text: 'records searched' },
  { figure: '15 min', text: 'recovery time' },
  { figure: '$20K+', text: 'monthly revenue' },
]

// How many candidates are left at each step. Only the first and last numbers mean anything
// outside this story: the steps between are made up to show the search narrowing.
export const remaining = { everything: 50_000_000, index: 1_900_000, group: 214_000, rank: 12 }
