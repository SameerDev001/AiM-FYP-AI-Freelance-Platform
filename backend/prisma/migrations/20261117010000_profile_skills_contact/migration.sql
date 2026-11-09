-- FR-ACC-09: developer skill tags and contact details on the profile
ALTER TABLE "Profile" ADD COLUMN "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "phone" TEXT,
ADD COLUMN "location" TEXT;
