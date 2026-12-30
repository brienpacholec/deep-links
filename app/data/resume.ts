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

// ---- The journey, in the order you fly past it ----

export interface Stop {
  id: string
  figure?: string
  title: string
  when?: string
  body: string
}

export const stops: Stop[] = [
  {
    id: 'hello',
    title: 'Every star out here is a document. I build the systems that find the right one.',
    body: "I'm Brien, an Elastic Certified Engineer in Layton, Utah. Scroll to fly.",
  },
  {
    id: 'origins',
    title: 'Computer science, then the web, then an MBA',
    when: 'Ithaca College and Daemen College, 2019 to 2022',
    body: 'I built student and faculty portals in PHP and Vue.js, automated data pipelines with Airflow, and finished an MBA while doing it.',
  },
  {
    id: 'founding',
    figure: '1,500',
    title: 'people a day use the health app I run engineering for',
    when: 'Muscle Dummies, Head of Engineering, 2020 to now',
    body: 'iOS, Android, backend, sign in, billing and admin tools. Subscriptions bring in over $20,000 a month, and the storefronts I built sell over $2 million a year.',
  },
  {
    id: 'scale',
    figure: '50M',
    title: 'records, searched in under 200ms',
    when: 'ACV Auctions, Software Engineer II, 2022 to 2024',
    body: 'FastAPI search services on the Elastic Stack, with multi cloud disaster recovery: back up in 15 minutes, losing 5 minutes of data at most.',
  },
  {
    id: 'speed',
    figure: '21ms',
    title: 'p99, while indexing billions of documents a day',
    when: 'ACV Auctions, Software Engineer III, 2024 to 2025',
    body: 'A notification tracking system on Elasticsearch that follows messages across every service.',
  },
  {
    id: 'failure',
    figure: '90',
    title: 'minutes to recover from an outage',
    when: 'ACV Auctions, Software Engineer IV, 2025 to now',
    body: 'I break search on purpose every quarter, so the team knows how to bring it back. Recovery went from 90 minutes to 15.',
  },
]

// ---- The search index ----

export interface Doc {
  title: string
  body: string
  stop: string
}

const stopForRole: Record<string, string> = {
  'Software Engineer IV, Search': 'failure',
  'Software Engineer III, Search': 'speed',
  'Software Engineer II, Search': 'scale',
  'Head of Engineering, Founding': 'founding',
  'Web Developer': 'origins',
}

export const docs: Doc[] = [
  { title: person.name, body: person.summary, stop: 'hello' },
  ...jobs.flatMap(j =>
    j.roles.flatMap(r => r.points.map(p => ({ title: `${j.company}, ${r.title}`, body: p, stop: stopForRole[r.title]! }))),
  ),
  ...education.map(e => ({ title: e.school, body: `${e.degree}, ${e.date}`, stop: 'origins' })),
  ...skills.map(([k, v]) => ({ title: `Skills: ${k}`, body: v, stop: 'hello' })),
  { title: 'Contact', body: `Email ${person.email}. Based in ${person.place}.`, stop: 'result' },
]
