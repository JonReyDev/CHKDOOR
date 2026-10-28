/*
# Time Clock System with WhatsApp Integration

## Overview
Creates the full database schema for a time clock (reloj checador) system where
employees check in/out by sending WhatsApp messages. The system records entries,
generates payroll periods (repartes/nóminas), and calculates hours and pay.

## New Tables

1. **employees** — Company employees who check in via WhatsApp
   - id (uuid, PK)
   - name (text, not null) — employee full name
   - phone (text, unique, not null) — WhatsApp phone number in E.164 format (e.g. 5215512345678)
   - pin (text, not null) — 4-digit PIN for manual admin check-in
   - hourly_rate (numeric, not null, default 0) — pay per hour for payroll calculations
   - active (boolean, default true) — whether the employee can check in
   - created_at (timestamptz)

2. **clock_entries** — Individual check-in/check-out records
   - id (uuid, PK)
   - employee_id (uuid, FK to employees)
   - type (text, not null) — 'in' or 'out'
   - source (text, not null, default 'whatsapp') — 'whatsapp' or 'manual'
   - timestamp (timestamptz, not null, default now()) — when the event occurred
   - raw_message (text) — original WhatsApp message text (nullable for manual)
   - created_at (timestamptz)

3. **payrolls** — Payroll periods (nóminas/repartes)
   - id (uuid, PK)
   - name (text, not null) — descriptive name (e.g. "Nómina Sep 2026 Semana 1")
   - start_date (date, not null)
   - end_date (date, not null)
   - status (text, not null, default 'open') — 'open', 'closed', 'paid'
   - created_at (timestamptz)

4. **payroll_items** — Per-employee breakdown within a payroll
   - id (uuid, PK)
   - payroll_id (uuid, FK to payrolls)
   - employee_id (uuid, FK to employees)
   - total_hours (numeric, not null, default 0)
   - regular_hours (numeric, not null, default 0)
   - overtime_hours (numeric, not null, default 0) — hours beyond 8/day
   - gross_pay (numeric, not null, default 0)
   - entries_count (integer, not null, default 0)
   - UNIQUE(payroll_id, employee_id)

## Indexes
- clock_entries_employee_id_timestamp (for querying entries by employee + date range)
- clock_entries_timestamp (for dashboard activity feed)
- payroll_items_payroll_id (for loading payroll breakdowns)

## Security
- This is a single-tenant admin app (no sign-in requested) — all policies use
  TO anon, authenticated with USING (true) / WITH CHECK (true) because the data
  is intentionally shared within the organization.
- RLS enabled on all tables.
*/

-- Employees
CREATE TABLE IF NOT EXISTS employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text UNIQUE NOT NULL,
  pin text NOT NULL DEFAULT '0000',
  hourly_rate numeric(10,2) NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE employees ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_employees" ON employees;
CREATE POLICY "anon_select_employees" ON employees FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_employees" ON employees;
CREATE POLICY "anon_insert_employees" ON employees FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_employees" ON employees;
CREATE POLICY "anon_update_employees" ON employees FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_employees" ON employees;
CREATE POLICY "anon_delete_employees" ON employees FOR DELETE
  TO anon, authenticated USING (true);

-- Clock entries
CREATE TABLE IF NOT EXISTS clock_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('in','out')),
  source text NOT NULL DEFAULT 'whatsapp' CHECK (source IN ('whatsapp','manual')),
  timestamp timestamptz NOT NULL DEFAULT now(),
  raw_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE clock_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_clock_entries" ON clock_entries;
CREATE POLICY "anon_select_clock_entries" ON clock_entries FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_clock_entries" ON clock_entries;
CREATE POLICY "anon_insert_clock_entries" ON clock_entries FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_clock_entries" ON clock_entries;
CREATE POLICY "anon_update_clock_entries" ON clock_entries FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_clock_entries" ON clock_entries;
CREATE POLICY "anon_delete_clock_entries" ON clock_entries FOR DELETE
  TO anon, authenticated USING (true);

CREATE INDEX IF NOT EXISTS idx_clock_entries_employee_timestamp
  ON clock_entries (employee_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_clock_entries_timestamp
  ON clock_entries (timestamp DESC);

-- Payrolls
CREATE TABLE IF NOT EXISTS payrolls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','paid')),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE payrolls ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_payrolls" ON payrolls;
CREATE POLICY "anon_select_payrolls" ON payrolls FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_payrolls" ON payrolls;
CREATE POLICY "anon_insert_payrolls" ON payrolls FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_payrolls" ON payrolls;
CREATE POLICY "anon_update_payrolls" ON payrolls FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_payrolls" ON payrolls;
CREATE POLICY "anon_delete_payrolls" ON payrolls FOR DELETE
  TO anon, authenticated USING (true);

-- Payroll items
CREATE TABLE IF NOT EXISTS payroll_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payroll_id uuid NOT NULL REFERENCES payrolls(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  total_hours numeric(10,2) NOT NULL DEFAULT 0,
  regular_hours numeric(10,2) NOT NULL DEFAULT 0,
  overtime_hours numeric(10,2) NOT NULL DEFAULT 0,
  gross_pay numeric(12,2) NOT NULL DEFAULT 0,
  entries_count integer NOT NULL DEFAULT 0,
  UNIQUE(payroll_id, employee_id)
);

ALTER TABLE payroll_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_payroll_items" ON payroll_items;
CREATE POLICY "anon_select_payroll_items" ON payroll_items FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_payroll_items" ON payroll_items;
CREATE POLICY "anon_insert_payroll_items" ON payroll_items FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_payroll_items" ON payroll_items;
CREATE POLICY "anon_update_payroll_items" ON payroll_items FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_payroll_items" ON payroll_items;
CREATE POLICY "anon_delete_payroll_items" ON payroll_items FOR DELETE
  TO anon, authenticated USING (true);

CREATE INDEX IF NOT EXISTS idx_payroll_items_payroll_id
  ON payroll_items (payroll_id);
;
