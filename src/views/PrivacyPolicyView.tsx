import BrandLogo from "@/components/BrandLogo";
export default function PrivacyPolicyView() {
  return (
    <main className="min-h-screen bg-gray-50 px-5 py-12 text-gray-800">
      <article className="mx-auto max-w-3xl rounded-2xl bg-white p-7 shadow-sm sm:p-10">
        <a href="/" aria-label="CHKDor, inicio"><BrandLogo /></a>
        <h1 className="mt-3 text-3xl font-bold text-gray-950">Aviso de privacidad</h1>
        <p className="mt-2 text-sm text-gray-500">Última actualización: 19 de octubre de 2026</p>

        <div className="mt-8 space-y-6 leading-7">
          <section>
            <h2 className="text-lg font-semibold text-gray-900">Responsable y contacto</h2>
            <p>CHEKDoor (Reloj Checador), a cargo de Jony Reyes, proporciona una herramienta para que las empresas administren registros de asistencia. Para consultas sobre privacidad, acceso, corrección o eliminación de datos, contacta al administrador de la empresa que te invitó a usar el servicio o escribe a <a className="text-teal-700 underline" href="mailto:jreyesdev11@gmail.com">jreyesdev11@gmail.com</a>.</p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-gray-900">Datos que tratamos</h2>
            <p>Según el uso que haga cada empresa, podemos tratar nombre, número telefónico, empresa, registros de entrada y salida, incidencias laborales y mensajes que una persona envíe por WhatsApp para registrar su asistencia. También se procesan datos técnicos básicos necesarios para mantener la sesión y proteger el servicio.</p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-gray-900">Finalidades</h2>
            <p>Los datos se usan para identificar a los trabajadores registrados, registrar y consultar asistencia e incidencias, generar reportes para la empresa y enviar comunicaciones operativas relacionadas con el registro o la cuenta. CHEKDoor no procesa nómina.</p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-gray-900">WhatsApp y proveedores</h2>
            <p>Cuando la empresa activa WhatsApp, el número y el contenido del mensaje se procesan para identificar al trabajador y registrar su marcaje. Antes de enviar mensajes, la empresa debe obtener y conservar el consentimiento explícito del trabajador para comunicaciones operativas del negocio identificado en el perfil de este número de WhatsApp. El trabajador puede enviar BAJA para detener futuros mensajes; conservamos el registro mínimo necesario para respetar esa solicitud, que se aplica a su número aunque esté registrado en más de una empresa. Meta Platforms procesa los mensajes conforme a sus propias condiciones y políticas. La aplicación también usa Supabase para autenticación, almacenamiento y operación de la base de datos.</p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-gray-900">Conservación, seguridad y derechos</h2>
            <p>Los datos se conservan mientras la empresa mantenga la cuenta o durante el periodo que esta necesite para sus registros de asistencia, sujeto a sus obligaciones aplicables. Aplicamos controles de acceso y medidas técnicas razonables. Para ejercer derechos sobre tus datos o solicitar su eliminación, contacta al administrador de tu empresa o escribe a <a className="text-teal-700 underline" href="mailto:jreyesdev11@gmail.com">jreyesdev11@gmail.com</a>.</p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-gray-900">Cambios a este aviso</h2>
            <p>Este aviso puede actualizarse para reflejar cambios en el servicio o en las prácticas de privacidad. La versión vigente se publicará en esta dirección con su fecha de actualización.</p>
          </section>
        </div>
      </article>
    </main>
  );
}
