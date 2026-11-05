CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('kpi','soon','overdue')),
  record_id uuid REFERENCES public.sales_records(id) ON DELETE CASCADE,
  employee_id uuid REFERENCES public.employees(id) ON DELETE CASCADE,
  title text NOT NULL,
  detail text NOT NULL DEFAULT '',
  notif_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS notifications_debt_one_per_record ON public.notifications(record_id) WHERE kind IN ('soon','overdue');
CREATE UNIQUE INDEX IF NOT EXISTS notifications_kpi_one_per_day ON public.notifications(employee_id, notif_date) WHERE kind = 'kpi';

GRANT SELECT ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "notifications read" ON public.notifications FOR SELECT TO authenticated
USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'director') OR employee_id = public.current_employee_id());

CREATE OR REPLACE FUNCTION public.generate_daily_notifications()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _today date := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  _month_start date := date_trunc('month', _today)::date;
  _y int := EXTRACT(YEAR FROM _today)::int;
  _m int := EXTRACT(MONTH FROM _today)::int;
BEGIN
  WITH w AS (
    SELECT r.id, r.employee_id, r.voucher_no, r.customer,
           GREATEST(r.gross - r.deposit, 0) AS amt,
           CASE WHEN r.due_date < _today THEN 'overdue' ELSE 'soon' END AS kind
    FROM sales_records r
    WHERE r.debt_status NOT IN ('thanh_toan_du','thua_tien')
      AND r.gross - r.deposit > 0
      AND r.due_date - _today < 7
  )
  INSERT INTO notifications(kind, record_id, employee_id, title, detail, notif_date, created_at)
  SELECT kind, id, employee_id,
         'Phiếu ' || voucher_no || CASE WHEN kind='overdue' THEN ' đã quá hạn' ELSE ' sắp đến hạn' END,
         COALESCE(NULLIF(customer,''),'Chưa có khách hàng') || ' · Còn nợ ' || replace(to_char(amt,'FM999,999,999,999'),',','.') || ' đ',
         _today, now()
  FROM w
  ON CONFLICT (record_id) WHERE kind IN ('soon','overdue')
  DO UPDATE SET kind = EXCLUDED.kind, employee_id = EXCLUDED.employee_id, title = EXCLUDED.title,
                detail = EXCLUDED.detail, notif_date = EXCLUDED.notif_date, created_at = EXCLUDED.created_at;

  DELETE FROM notifications n WHERE n.kind IN ('soon','overdue') AND n.notif_date < _today;

  IF EXTRACT(DAY FROM _today) IN (1, 15, 22) THEN
    WITH t AS (
      SELECT e.id, e.full_name,
        COALESCE(
          (SELECT k.amount::numeric FROM kpi_targets k WHERE k.employee_id=e.id AND k.target_year=_y AND k.period='month' AND k.period_no=_m LIMIT 1),
          (SELECT k.amount::numeric/3 FROM kpi_targets k WHERE k.employee_id=e.id AND k.target_year=_y AND k.period='quarter' AND k.period_no=CEIL(_m/3.0) LIMIT 1),
          (SELECT k.amount::numeric/12 FROM kpi_targets k WHERE k.employee_id=e.id AND k.target_year=_y AND k.period='year' LIMIT 1),
          e.monthly_target::numeric) AS target,
        COALESCE((SELECT SUM((r.gross - r.discount - r.accessories - r.vat - r.kts_commission - r.project_cost)
                   * CASE WHEN r.nature='cong_ty' THEN 0.5 ELSE 1 END)
                  FROM sales_records r WHERE r.employee_id=e.id AND r.record_date BETWEEN _month_start AND _today),0) AS sales
      FROM employees e
    )
    INSERT INTO notifications(kind, employee_id, title, detail, notif_date)
    SELECT 'kpi', id, full_name || ' chưa đạt KPI tháng',
           'Đạt ' || round(sales/target*100) || '% · ' || replace(to_char(round(sales),'FM999,999,999,999'),',','.') || ' đ / '
             || replace(to_char(round(target),'FM999,999,999,999'),',','.') || ' đ',
           _today
    FROM t WHERE target > 0 AND sales/target*100 < 70
    ON CONFLICT (employee_id, notif_date) WHERE kind='kpi'
    DO UPDATE SET title = EXCLUDED.title, detail = EXCLUDED.detail, created_at = now();
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.generate_daily_notifications() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('daily_notifications', '0 0 * * *', 'SELECT public.generate_daily_notifications()');