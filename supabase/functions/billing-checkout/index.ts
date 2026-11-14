import { withSupabase } from 'npm:@supabase/server@1';
export default {
  fetch: withSupabase({ auth: 'user' }, async () => Response.json({
    error: 'El cobro con Mercado Pago fue desactivado. Consulta los datos SPEI en Configuración; la administración confirma las transferencias.',
  }, { status: 410 })),
};
