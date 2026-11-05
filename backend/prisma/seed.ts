import 'dotenv/config';
import { PrismaClient, Role, ProjectStatus, ChallengeStatus } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';

const connectionString = process.env.DATABASE_URL;
const pool = new pg.Pool({
  connectionString,
  ssl: connectionString?.includes('supabase') ? { rejectUnauthorized: false } : undefined,
});
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('🌱 Starting development database seeding for AiM Platform...\n');

  // 1. Seed Technical Skills
  const technicalSkills = [
    { name: 'TypeScript', category: 'Language' },
    { name: 'NestJS', category: 'Backend' },
    { name: 'React', category: 'Frontend' },
    { name: 'PostgreSQL', category: 'Database' },
    { name: 'pgvector', category: 'AI & Vector Search' },
    { name: 'Tailwind CSS', category: 'Frontend' },
    { name: 'Python', category: 'AI/ML' },
    { name: 'Docker', category: 'DevOps' },
  ];

  console.log('Seeding core skills...');
  const skillMap = new Map<string, string>();
  for (const s of technicalSkills) {
    const skill = await prisma.skill.upsert({
      where: { name: s.name },
      update: { category: s.category },
      create: { name: s.name, category: s.category },
    });
    skillMap.set(s.name, skill.id);
  }
  console.log(`✓ Seeded ${skillMap.size} technical skills.`);

  // 2. Seed Illustrative Regional Market Rates (Pakistan market reference)
  // Explicitly marked isIllustrative: true as per task requirements
  console.log('Seeding illustrative regional market rates (PK & Global)...');
  const illustrativeRates = [
    {
      skillName: 'NestJS',
      region: 'PK',
      hourlyRateMin: 20.0,
      hourlyRateMax: 45.0,
      currency: 'USD',
      isIllustrative: true,
    },
    {
      skillName: 'React',
      region: 'PK',
      hourlyRateMin: 18.0,
      hourlyRateMax: 40.0,
      currency: 'USD',
      isIllustrative: true,
    },
    {
      skillName: 'pgvector',
      region: 'PK',
      hourlyRateMin: 25.0,
      hourlyRateMax: 55.0,
      currency: 'USD',
      isIllustrative: true,
    },
    {
      skillName: 'TypeScript',
      region: 'PK',
      hourlyRateMin: 18.0,
      hourlyRateMax: 42.0,
      currency: 'USD',
      isIllustrative: true,
    },
  ];

  for (const rate of illustrativeRates) {
    const skillId = skillMap.get(rate.skillName);
    if (skillId) {
      await prisma.regionalMarketRate.upsert({
        where: {
          skillId_region: {
            skillId,
            region: rate.region,
          },
        },
        update: {
          hourlyRateMin: rate.hourlyRateMin,
          hourlyRateMax: rate.hourlyRateMax,
          currency: rate.currency,
          isIllustrative: rate.isIllustrative,
        },
        create: {
          skillId,
          region: rate.region,
          hourlyRateMin: rate.hourlyRateMin,
          hourlyRateMax: rate.hourlyRateMax,
          currency: rate.currency,
          isIllustrative: rate.isIllustrative,
        },
      });
    }
  }
  console.log('✓ Seeded illustrative regional market rates.');

  // 3. Seed Test Fictional Users for Development (Client and Developer)
  console.log('Seeding development test users...');

  // Fictional Client (UC-01 & UC-02 testing)
  const clientUser = await prisma.user.upsert({
    where: { email: 'client.dev@aim-platform.local' },
    update: {},
    create: {
      email: 'client.dev@aim-platform.local',
      hashedPassword: '$2b$10$fictionalhashedpasswordforclientdev1234567890',
      role: Role.CLIENT,
      isVerified: true,
      profile: {
        create: {
          name: 'Apex Innovations (Client Dev)',
          bio: 'Development seed test client account for AiM platform project scoping.',
        },
      },
    },
  });

  // Fictional Developer (UC-01 & UC-04 testing)
  const devUser = await prisma.user.upsert({
    where: { email: 'developer.dev@aim-platform.local' },
    update: {},
    create: {
      email: 'developer.dev@aim-platform.local',
      hashedPassword: '$2b$10$fictionalhashedpasswordfordeveloperdev1234567',
      role: Role.DEVELOPER,
      isVerified: true,
      profile: {
        create: {
          name: 'Ahmed Tariq (Dev Seed)',
          bio: 'Full-stack engineer specializing in NestJS, React, and PostgreSQL.',
          ratingAvg: 4.9,
        },
      },
      portfolios: {
        create: [
          {
            title: 'High-Throughput Fintech Ledger',
            description: 'Designed a fault-tolerant transaction processing engine using PostgreSQL and TypeScript.',
            url: 'https://github.com/aim-dev-seed/fintech-ledger',
            challenges: {
              create: [
                {
                  challengeText: 'Implement idempotent distributed transaction rollback mechanism.',
                  status: ChallengeStatus.PASSED,
                },
              ],
            },
          },
        ],
      },
    },
  });

  // 4. Seed Sample ProjectBrief with Scoping Requirements & Cost Estimate (UC-02 & UC-03)
  console.log('Seeding sample scoped project brief...');
  const sampleBrief = await prisma.projectBrief.upsert({
    where: { id: '00000000-0000-0000-0000-000000000001' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-000000000001',
      clientId: clientUser.id,
      title: 'Healthcare Appointment Scheduling Microservice',
      description: 'A compliant, responsive scheduling service integrating doctors, patients, and calendar synchronization.',
      status: ProjectStatus.SCOPED,
      completenessScore: 92.5,
      isFrozen: false,
      requirements: {
        create: [
          { requirementText: 'HIPAA-compliant patient data encryption at rest and in transit.', isMandatory: true },
          { requirementText: 'Real-time WebSocket notifications for appointment reschedule requests.', isMandatory: true },
          { requirementText: 'Automated email reminders via SMTP 24 hours prior.', isMandatory: false },
        ],
      },
      costEstimate: {
        create: {
          minBudget: 1500.0,
          maxBudget: 2800.0,
          currency: 'USD',
          estimatedDaysMin: 14,
          estimatedDaysMax: 24,
          regionalMultiplier: 0.85,
          notes: 'Derived from regional market rates for backend engineering and security compliance.',
        },
      },
    },
  });

  console.log(`✓ Seeded sample project brief: "${sampleBrief.title}".`);
  console.log('\n✅ Database seeding complete.\n');
}

main()
  .catch((e) => {
    console.error('❌ Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
