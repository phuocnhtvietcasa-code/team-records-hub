CREATE TABLE public.customer_deposits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name text NOT NULL DEFAULT '',
  project_name text NOT NULL DEFAULT '',
  normalized_key text GENERATED ALWAYS AS (lower(trim(regexp_replace(customer_name, '\s+', ' ', 'g')) || '||' || trim(regexp_replace(project_name, '\s+', ' ', 'g')))) STORED,
  staff_name text NOT NULL DEFAULT '',
  staff_id uuid REFERENCES public.employees(id),
  amount numeric NOT NULL DEFAULT 0 CHECK (amount >= 0),
  refunded_amount numeric NOT NULL DEFAULT 0,
  deposit_date date NOT NULL DEFAULT current_date,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customer_deposits_refunded_nonnegative CHECK (refunded_amount >= 0),
  CONSTRAINT customer_deposits_refunded_not_over_amount CHECK (refunded_amount <= amount)
);
CREATE INDEX customer_deposits_normalized_key_idx ON public.customer_deposits(normalized_key);
CREATE INDEX customer_deposits_staff_id_idx ON public.customer_deposits(staff_id);
CREATE OR REPLACE FUNCTION public.set_deposit_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER customer_deposits_set_updated_at BEFORE UPDATE ON public.customer_deposits
  FOR EACH ROW EXECUTE FUNCTION public.set_deposit_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_deposits TO authenticated;
GRANT ALL ON public.customer_deposits TO service_role;
ALTER TABLE public.customer_deposits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "customer deposits read" ON public.customer_deposits FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'director') OR public.is_manager_or_admin(auth.uid()) OR public.can_read_employee(staff_id));
CREATE POLICY "customer deposits admin write" ON public.customer_deposits FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "customer deposits admin update" ON public.customer_deposits FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "customer deposits admin delete" ON public.customer_deposits FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.deposit_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deposit_id uuid NOT NULL REFERENCES public.customer_deposits(id),
  sales_record_id uuid NOT NULL REFERENCES public.sales_records(id),
  applied_amount numeric NOT NULL DEFAULT 0 CHECK (applied_amount >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT deposit_allocations_deposit_record_unique UNIQUE (deposit_id, sales_record_id)
);
CREATE INDEX deposit_allocations_sales_record_id_idx ON public.deposit_allocations(sales_record_id);
CREATE TRIGGER deposit_allocations_set_updated_at BEFORE UPDATE ON public.deposit_allocations
  FOR EACH ROW EXECUTE FUNCTION public.set_deposit_updated_at();
CREATE OR REPLACE FUNCTION public.prevent_deposit_over_refund() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE
  allocated_amount numeric;
BEGIN
  SELECT COALESCE(sum(a.applied_amount), 0) INTO allocated_amount
  FROM public.deposit_allocations a
  WHERE a.deposit_id = NEW.id;
  IF NEW.amount - NEW.refunded_amount < allocated_amount THEN
    RAISE EXCEPTION 'Deposit amount after refunds cannot be less than allocated amount';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER customer_deposits_prevent_over_refund
  BEFORE UPDATE OF amount, refunded_amount ON public.customer_deposits
  FOR EACH ROW EXECUTE FUNCTION public.prevent_deposit_over_refund();
REVOKE INSERT, UPDATE, DELETE ON public.deposit_allocations FROM authenticated;
GRANT SELECT ON public.deposit_allocations TO authenticated;
GRANT ALL ON public.deposit_allocations TO service_role;
ALTER TABLE public.deposit_allocations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deposit allocations read" ON public.deposit_allocations FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'director') OR public.is_manager_or_admin(auth.uid()) OR EXISTS (
      SELECT 1 FROM public.sales_records sr
      WHERE sr.id = sales_record_id AND public.can_read_employee(sr.employee_id)
    )
  );

CREATE OR REPLACE FUNCTION public.replace_deposit_allocations(_sales_record_id uuid, _allocations jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  invoice_customer text;
  invoice_project text;
  invoice_normalized_key text;
  requested_allocations jsonb := COALESCE(_allocations, '[]'::jsonb);
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'admin') IS DISTINCT FROM true THEN RAISE EXCEPTION 'Forbidden'; END IF;
  SELECT sr.customer, sr.project INTO invoice_customer, invoice_project
  FROM public.sales_records sr
  WHERE sr.id = _sales_record_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sales record not found'; END IF;

  IF jsonb_typeof(requested_allocations) <> 'array' THEN
    RAISE EXCEPTION 'Allocations must be a JSON array';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(requested_allocations) AS item(value)
    WHERE jsonb_typeof(item.value) IS DISTINCT FROM 'object'
       OR jsonb_typeof(item.value->'deposit_id') IS DISTINCT FROM 'string'
       OR jsonb_typeof(item.value->'applied_amount') IS DISTINCT FROM 'number'
  ) THEN
    RAISE EXCEPTION 'Each allocation must include a deposit_id and numeric applied_amount';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(requested_allocations) AS x(deposit_id uuid, applied_amount numeric)
    WHERE x.deposit_id IS NULL OR x.applied_amount IS NULL OR x.applied_amount <= 0
  ) THEN
    RAISE EXCEPTION 'Allocation deposit_id is required and applied_amount must be greater than zero';
  END IF;
  IF EXISTS (
    SELECT x.deposit_id
    FROM jsonb_to_recordset(requested_allocations) AS x(deposit_id uuid, applied_amount numeric)
    GROUP BY x.deposit_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate deposit_id in allocations';
  END IF;

  IF jsonb_array_length(requested_allocations) > 0 THEN
    invoice_normalized_key := lower(
      trim(regexp_replace(invoice_customer, '\s+', ' ', 'g')) || '||' ||
      trim(regexp_replace(invoice_project, '\s+', ' ', 'g'))
    );
    IF trim(regexp_replace(invoice_customer, '\s+', ' ', 'g')) = '' THEN
      RAISE EXCEPTION 'Cannot allocate deposits to a sales record without a customer';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM jsonb_to_recordset(requested_allocations) AS x(deposit_id uuid, applied_amount numeric)
      LEFT JOIN public.customer_deposits d ON d.id = x.deposit_id
      WHERE d.id IS NULL OR d.normalized_key IS DISTINCT FROM invoice_normalized_key
    ) THEN
      RAISE EXCEPTION 'Deposit does not exist or does not match the sales record customer and project';
    END IF;
  END IF;

  PERFORM d.id
  FROM public.customer_deposits d
  JOIN (
    SELECT x.deposit_id
    FROM jsonb_to_recordset(requested_allocations) AS x(deposit_id uuid, applied_amount numeric)
    GROUP BY x.deposit_id
  ) requested ON requested.deposit_id = d.id
  ORDER BY d.id
  FOR UPDATE OF d;
  IF EXISTS (
    SELECT 1
    FROM public.customer_deposits d
    JOIN (
      SELECT x.deposit_id, sum(x.applied_amount) AS requested_amount
      FROM jsonb_to_recordset(requested_allocations) AS x(deposit_id uuid, applied_amount numeric)
      GROUP BY x.deposit_id
    ) requested ON requested.deposit_id = d.id
    WHERE requested.requested_amount > d.amount - d.refunded_amount - COALESCE((
      SELECT sum(a.applied_amount) FROM public.deposit_allocations a
      WHERE a.deposit_id = d.id AND a.sales_record_id <> _sales_record_id
    ), 0)
  ) THEN RAISE EXCEPTION 'Deposit allocation exceeds available balance'; END IF;
  DELETE FROM public.deposit_allocations WHERE sales_record_id = _sales_record_id;
  INSERT INTO public.deposit_allocations (deposit_id, sales_record_id, applied_amount)
  SELECT x.deposit_id, _sales_record_id, x.applied_amount
  FROM jsonb_to_recordset(requested_allocations) AS x(deposit_id uuid, applied_amount numeric);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.replace_deposit_allocations(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.replace_deposit_allocations(uuid, jsonb) TO authenticated;

-- Optional legacy migration hint only; intentionally disabled to avoid copying or mutating existing records.
-- INSERT INTO public.customer_deposits (customer_name, project_name, staff_id, amount, deposit_date, note)
-- SELECT customer, project, employee_id, deposit, record_date, 'Optional legacy deposit backfill'
-- FROM public.sales_records WHERE deposit > 0;
