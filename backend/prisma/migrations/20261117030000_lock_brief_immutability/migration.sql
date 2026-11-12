-- NFR-REL-05 / FR-SCP-07: a locked project brief is immutable at the database
-- level, not only in application code. Blocks content edits, un-locking and
-- deletion of a frozen brief, while still allowing the workflow to advance
-- operational fields (status, embedding, updatedAt) in later use cases.

CREATE OR REPLACE FUNCTION enforce_locked_brief_immutable()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."isFrozen" THEN
      RAISE EXCEPTION 'Locked project brief % cannot be deleted (NFR-REL-05)', OLD."id";
    END IF;
    RETURN OLD;
  END IF;

  -- UPDATE on an already-frozen brief
  IF OLD."isFrozen" THEN
    IF NEW."isFrozen" IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'Locked project brief % cannot be unlocked (FR-SCP-07)', OLD."id";
    END IF;
    IF NEW."clientId"         IS DISTINCT FROM OLD."clientId"
      OR NEW."title"           IS DISTINCT FROM OLD."title"
      OR NEW."description"     IS DISTINCT FROM OLD."description"
      OR NEW."completenessScore" IS DISTINCT FROM OLD."completenessScore"
      OR NEW."briefHash"       IS DISTINCT FROM OLD."briefHash"
      OR NEW."deliverables"    IS DISTINCT FROM OLD."deliverables"
      OR NEW."timeline"        IS DISTINCT FROM OLD."timeline"
      OR NEW."techRequirements" IS DISTINCT FROM OLD."techRequirements"
      OR NEW."targetUsers"     IS DISTINCT FROM OLD."targetUsers"
      OR NEW."milestones"      IS DISTINCT FROM OLD."milestones"
      OR NEW."fieldCoverage"   IS DISTINCT FROM OLD."fieldCoverage"
      OR NEW."missingInfo"     IS DISTINCT FROM OLD."missingInfo"
      OR NEW."scopingMode"     IS DISTINCT FROM OLD."scopingMode"
      OR NEW."lockedAt"        IS DISTINCT FROM OLD."lockedAt"
      OR NEW."createdAt"       IS DISTINCT FROM OLD."createdAt"
    THEN
      RAISE EXCEPTION 'Locked project brief % content is immutable (NFR-REL-05)', OLD."id";
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS project_brief_immutable ON "ProjectBrief";
CREATE TRIGGER project_brief_immutable
  BEFORE UPDATE OR DELETE ON "ProjectBrief"
  FOR EACH ROW EXECUTE FUNCTION enforce_locked_brief_immutable();
