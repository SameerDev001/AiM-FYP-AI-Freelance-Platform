import 'dotenv/config';
import { PrismaClient, Role, ProjectStatus } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';

const connectionString = process.env.DATABASE_URL;
const pool = new pg.Pool({
  connectionString,
  ssl: connectionString?.includes('supabase') ? { rejectUnauthorized: false } : undefined,
});
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function runCrudVerification() {
  console.log('🧪 Starting Step 13: Controlled CRUD Verification...');
  const testEmail = `crud.test.${Date.now()}@aim-test.local`;
  let createdUserId: string | null = null;
  let createdProjectId: string | null = null;

  try {
    // 1. Create a development test user with Profile
    console.log('1. Testing User + Profile creation...');
    const user = await prisma.user.create({
      data: {
        email: testEmail,
        hashedPassword: '$2b$10$temporaryverificationpasswordhash12345678',
        role: Role.CLIENT,
        profile: {
          create: {
            name: 'CRUD Test Client',
            bio: 'Temporary client created for database integration verification.',
          },
        },
      },
      include: { profile: true },
    });
    createdUserId = user.id;
    console.log(`✓ User created successfully with ID: ${user.id}`);
    if (!user.profile || user.profile.name !== 'CRUD Test Client') {
      throw new Error('Profile creation failed.');
    }

    // 2. Read the user
    console.log('2. Testing User read by unique email...');
    const fetched = await prisma.user.findUnique({
      where: { email: testEmail },
      include: { profile: true },
    });
    if (!fetched || fetched.id !== createdUserId) {
      throw new Error('User read failed.');
    }
    console.log(`✓ Read verified for user: ${fetched.email}`);

    // 3. Update the user profile
    console.log('3. Testing Profile update...');
    const updatedProfile = await prisma.profile.update({
      where: { userId: createdUserId },
      data: { bio: 'Updated bio for verification test.' },
    });
    if (updatedProfile.bio !== 'Updated bio for verification test.') {
      throw new Error('Profile update verification failed.');
    }
    console.log('✓ Profile update verified.');

    // 4. Verify unique email constraint enforcement
    console.log('4. Testing unique email constraint enforcement...');
    let constraintPassed = false;
    try {
      await prisma.user.create({
        data: {
          email: testEmail, // duplicate
          hashedPassword: 'anotherpasswordhash',
          role: Role.DEVELOPER,
        },
      });
    } catch (e: any) {
      // Expecting P2002 Unique constraint failed
      if (e.code === 'P2002' || (e.message && e.message.includes('Unique constraint'))) {
        constraintPassed = true;
        console.log('✓ Unique email constraint correctly rejected duplicate.');
      } else {
        throw e;
      }
    }
    if (!constraintPassed) {
      throw new Error('Unique email constraint was NOT enforced!');
    }

    // 5. Create a project record (ProjectBrief)
    console.log('5. Testing ProjectBrief creation associated with Client...');
    const project = await prisma.projectBrief.create({
      data: {
        clientId: createdUserId,
        title: 'Temporary Verification Project',
        description: 'Verifying foreign key relationship with client user.',
        status: ProjectStatus.DRAFT,
        completenessScore: 40.0,
      },
    });
    createdProjectId = project.id;
    console.log(`✓ ProjectBrief created with ID: ${project.id}`);

    // 6. Create associated ProjectRequirement
    console.log('6. Testing ProjectRequirement creation...');
    const req = await prisma.projectRequirement.create({
      data: {
        projectId: createdProjectId,
        requirementText: 'Perform comprehensive integration test pass.',
        isMandatory: true,
      },
    });
    console.log(`✓ ProjectRequirement created with ID: ${req.id}`);

    // 7. Verify foreign key relationship
    console.log('7. Verifying foreign key relationships and cascade...');
    const projectWithReqs = await prisma.projectBrief.findUnique({
      where: { id: createdProjectId },
      include: { requirements: true, client: true },
    });
    if (!projectWithReqs || projectWithReqs.requirements.length !== 1) {
      throw new Error('Foreign key query failed.');
    }
    console.log('✓ Foreign key traversal succeeded.');

    // 8. Delete only test records created by the verification procedure
    console.log('8. Cleaning up test verification records...');
    await prisma.projectRequirement.deleteMany({ where: { projectId: createdProjectId } });
    await prisma.projectBrief.delete({ where: { id: createdProjectId } });
    await prisma.profile.delete({ where: { userId: createdUserId } });
    await prisma.user.delete({ where: { id: createdUserId } });
    console.log('✓ Test records deleted cleanly.');

    console.log('\n✅ All CRUD operations and constraints passed successfully!\n');
  } catch (error) {
    console.error('❌ CRUD verification failed:', error);
    // Cleanup if possible
    if (createdProjectId) {
      await prisma.projectRequirement.deleteMany({ where: { projectId: createdProjectId } }).catch(() => {});
      await prisma.projectBrief.delete({ where: { id: createdProjectId } }).catch(() => {});
    }
    if (createdUserId) {
      await prisma.profile.delete({ where: { userId: createdUserId } }).catch(() => {});
      await prisma.user.delete({ where: { id: createdUserId } }).catch(() => {});
    }
    process.exit(1);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

runCrudVerification();
