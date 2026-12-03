-- v1.3-F: links na bio com atribuição de campanha + captura de ctwa.
ALTER TABLE "Tenant" ADD COLUMN "leadWhatsappNumber" TEXT;
ALTER TABLE "Tenant" ADD COLUMN "bioGreeting" TEXT;

-- Novo tipo de nota: origem de anúncio detectada na 1ª mensagem.
ALTER TYPE "LeadNoteKind" ADD VALUE IF NOT EXISTS 'AD_ATTRIBUTION';
