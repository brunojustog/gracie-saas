-- v1.3-D: renovação anual da matrícula.
ALTER TABLE "Enrollment" ADD COLUMN "renewedUntil" TIMESTAMP(3);
ALTER TABLE "Enrollment" ADD COLUMN "lastRenewedAt" TIMESTAMP(3);

-- Novo tipo de nota no diário do aluno.
ALTER TYPE "LeadNoteKind" ADD VALUE IF NOT EXISTS 'ENROLLMENT_RENEWED';
