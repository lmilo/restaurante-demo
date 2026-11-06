-- PV-H13: el día de corte de cada cobro se congela al generarlo. Antes `dueDate` se calculaba al leer con el
-- cut_day vivo de la cuenta, así que cambiar el corte reescribía el vencimiento de cobros ya generados.
-- Nullable a propósito: el código cae al corte vigente si una fila no lo trae.
ALTER TABLE "platform"."charges" ADD COLUMN "due_date" date;
--> statement-breakpoint
-- Cobros existentes: el corte vigente hoy (default 5 si la cuenta no existe), en el mes de period_start.
UPDATE platform.charges c
SET due_date = (date_trunc('month', c.period_start)::date + (COALESCE(
  (SELECT a.cut_day FROM platform.accounts a WHERE a.tenant_id = c.tenant_id), 5) - 1))
WHERE c.due_date IS NULL;
