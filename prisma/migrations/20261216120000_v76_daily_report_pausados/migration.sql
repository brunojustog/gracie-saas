-- v76: coluna de "pausados" (congelados SEM receita / PAUSADO) no snapshot diário.
-- Explica a variação de "Ativos" que não vem de matrícula/cancelamento.
-- Default 0 nas linhas existentes; preenchido corretamente a partir do próximo
-- cron das 22h (e via backfill pontual da coluna, best-effort pelos dias já gravados).
ALTER TABLE "DailyReportSnapshot" ADD COLUMN "pausados" INTEGER NOT NULL DEFAULT 0;
