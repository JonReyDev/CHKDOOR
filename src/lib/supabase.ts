import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
export const hasSupabaseClientConfig =
  /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(supabaseUrl ?? "") &&
  supabaseKey.startsWith("sb_publishable_");
  
// Never let a server-only sb_secret key enter a Vite bundle.
// The placeholder keeps the local pilot screens renderable until a publishable key is configured.
export const supabase = createClient(
  supabaseUrl || "https://invalid-project.supabase.co",
  hasSupabaseClientConfig ? supabaseKey      : "publishable-key-not-configured",
);

export async function getFunctionErrorMessage(error: unknown): Promise<string> {
  if (!(error instanceof Error)) return "No se pudo completar la solicitud.";

  if ("context" in error && error.context instanceof Response) {
    try {
      const body: unknown = await error.context.clone().json();
      if (typeof body === "object" && body !== null) {
        if ("error" in body && typeof body.error === "string") return body.error;
        if ("message" in body && typeof body.message === "string") return body.message;
      }
    } catch {
      return error.message;
    }
  }

  return error.message;
}

export interface Employee {
  id: string;
  organization_id: string;
  name: string;
  phone: string;
  pin: string;
  active: boolean;
  role: string;
  employee_number: string | null;
  curp?: string | null;
  department: string;
  is_demo?: boolean;
  work_center_id: string | null;
  created_at: string;
  updated_at?: string;
  whatsapp_opt_in_at?: string | null;
  whatsapp_opt_in_source?: string | null;
}

export interface ClockEntry {
  id: string;
  organization_id: string;
  employee_id: string;
  type: "in" | "out" | "break_start" | "break_end";
  source: "whatsapp" | "manual";
  timestamp: string;
  work_center_id: string | null;
  raw_message: string | null;
  created_at: string;
  is_demo?: boolean;
  recorded_by?: string | null;
  correction_of_entry_id?: string | null;
  correction_note?: string | null;
  correction_action?: "replace" | "void";
  break_paid?: boolean;
  provider_message_id?: string | null;
  employee?: Employee;
}

export interface AttendanceIncident {
  id: string;
  organization_id: string;
  employee_id: string;
  incident_date: string;
  quantity?: number;
  work_center_id: string | null;
  work_center_assignment_reason?: string | null;
  incident_type: "late_arrival" | "missing_check_in" | "missing_check_out" | "vacation" | "permission" | "early_departure" | "forgotten_record" | "sick_leave" | "other" | "HE1" | "HE2" | "HE3" | "HE4" | "HE5" | "TRAB" | "PCS" | "PSS" | "ATRB" | "ATRY" | "ENFG" | "INC" | "MAT" | "VAC" | "FINJ" | "CAST" | "RET" | "L140" | "DFT";
  source?: "automatic" | "manual" | "whatsapp";
  request_message_id?: string | null;
  scheduled_at: string;
  detected_at: string;
  related_entry_id: string | null;
  status: "open" | "resolved" | "excused";
  resolution_note: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  employee?: Pick<Employee, "id" | "name" | "phone">;
}

export interface WorkerRecordRequest {
  id: string;
  organization_id: string;
  employee_id: string;
  clock_entry_id: string;
  kind: "clarification" | "correction";
  requested_action: "clarification" | "replace" | "void";
  requested_type: "in" | "out" | "break_start" | "break_end" | null;
  requested_timestamp: string | null;
  reason: string;
  status: "pending" | "approved" | "rejected";
  requested_at: string;
  deadline_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  resolution_note: string | null;
  correction_entry_id: string | null;
  created_at: string;
}
