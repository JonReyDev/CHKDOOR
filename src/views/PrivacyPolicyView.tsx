import BrandLogo from "@/components/BrandLogo";

const contact = <a className="text-blue-800 underline" href="mailto:jreyesdev11@gmail.com">jreyesdev11@gmail.com</a>;

export default function PrivacyPolicyView() {
  return (
    <main className="min-h-screen bg-gray-50 px-5 py-12 text-gray-800">
      <article className="mx-auto max-w-3xl rounded-2xl bg-white p-7 shadow-sm sm:p-10">
        <a href="/" aria-label="CHKDor, inicio"><BrandLogo /></a>
        <h1 className="mt-3 text-3xl font-bold text-gray-950">Aviso de privacidad integral de CHKDor</h1>
        <p className="mt-2 text-sm text-gray-500">Última actualización: 10 de diciembre de 2026</p>

        <div className="mt-8 space-y-6 leading-7">
          <section>
            <h2 className="text-lg font-semibold text-gray-900">1. Responsable y contacto</h2>
            <p>CHKDor (también identificado anteriormente como CHEKDoor), servicio de control de asistencia operado por <strong>JONY REYES PÉREZ</strong>, RFC <strong>REPJ880411HS1</strong>, es responsable de los datos de las personas que visitan el sitio y de quienes crean o administran una cuenta. Domicilio de contacto: Av. Acuitlapilco, Mz. 1, Lt. 7, Col. Unión Antorchista, Chimalhuacán, Estado de México, C.P. 56335. Para ejercer derechos o formular consultas, escribe a {contact}. La empresa cliente es responsable de informar a su personal sobre el tratamiento de sus datos laborales.</p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-gray-900">2. Responsable y encargado respecto al personal</h2>
            <p>La empresa que contrata CHKDor decide qué colaboradores registra y cómo utiliza sus datos de asistencia; respecto de esa información actúa como responsable. CHKDor la trata como encargado para prestar el servicio y siguiendo las instrucciones de la empresa. Si eres colaborador y quieres consultar, corregir o solicitar la cancelación de tus datos laborales, dirígete primero a la empresa que te dio de alta. También puedes escribirnos y canalizaremos la solicitud con ella cuando corresponda.</p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-gray-900">3. Datos personales tratados</h2>
            <ul className="list-disc space-y-2 pl-6">
              <li>Cuenta y empresa: nombre y correo electrónico del administrador; nombre de la empresa, zona horaria y, si la empresa los proporciona, razón social, RFC, correo y teléfono de contacto.</li>
              <li>Expediente de colaboradores: nombre, teléfono, número de empleado, puesto, departamento, centro de trabajo, fecha de ingreso y demás datos que la empresa decida capturar, como correo, fecha de nacimiento, datos de contacto de emergencia, activos asignados y campos personalizados.</li>
              <li>Asistencia y operación: tipo, fecha y hora de entradas, salidas y pausas; turnos y horarios; incidencias, ausencias, vacaciones, incapacidades declaradas como tipo y periodo, tiempo extraordinario, solicitudes y decisiones de revisión.</li>
              <li>Correcciones y trazabilidad: dato original y corregido, fecha, motivo, identificador y usuario que realizó la acción cuando este dato está disponible.</li>
              <li>Mensajes de WhatsApp enviados a la cuenta empresarial conectada, número de origen, identificadores y estados necesarios para procesar marcajes, solicitudes y avisos operativos.</li>
              <li>Datos técnicos indispensables para iniciar sesión, proteger la cuenta, evitar duplicados y mantener el servicio.</li>
            </ul>
            <p className="mt-3">La empresa debe limitar los datos del expediente y los campos personalizados a los que sean pertinentes para sus fines laborales. CHKDor no solicita diagnósticos médicos ni documentos clínicos; las incapacidades pueden registrarse como tipo de ausencia y fechas. CHKDor no utiliza huella, reconocimiento facial ni otros datos biométricos para registrar asistencia. La aplicación no realiza seguimiento GPS continuo; no anunciamos geolocalización como función de marcaje.</p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-gray-900">4. Finalidades</h2>
            <p>Usamos los datos de cuenta para crear y proteger accesos, administrar empresas, brindar soporte y gestionar la suscripción. Por instrucciones de la empresa cliente, procesamos los datos laborales para registrar y consultar jornadas, organizar horarios y centros de trabajo, documentar incidencias y correcciones, calcular horas para reportes, administrar solicitudes de vacaciones y generar o exportar reportes. Cuando la empresa lo configura, enviamos avisos operativos por WhatsApp o resúmenes al correo indicado por la administración. CHKDor no procesa nómina ni sustituye la revisión de la empresa o de sus asesores.</p>
            <p>Los mensajes promocionales, si se habilitan en el futuro, serán opcionales y podrán rechazarse sin afectar el servicio esencial. Esta versión del servicio se centra en comunicaciones operativas y de cuenta.</p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-gray-900">5. Proveedores y comunicaciones</h2>
            <p>CHKDor utiliza Supabase para autenticación, base de datos y funciones de servidor; Firebase Hosting de Google para publicar el sitio y la aplicación; Meta Platforms, cuando la empresa habilita WhatsApp Business, para recibir o enviar mensajes; y las instituciones bancarias para verificar transferencias SPEI. Los pagos nuevos se realizan por transferencia, sin cargo ni renovación automática. Para conservar y corregir el historial de autorizaciones anteriores, CHKDor puede mantener identificadores, estado, importe y periodos de pagos procesados previamente por Mercado Pago. CHKDor no solicita ni almacena números completos de tarjeta o códigos de seguridad. Estos proveedores procesan datos conforme a sus servicios y condiciones.</p>
            <p>El uso de estos proveedores puede implicar tratamiento de datos en ubicaciones distintas a México. CHKDor no afirma una región de almacenamiento específica hasta que se confirme en la configuración vigente del proyecto. Los datos también podrán comunicarse cuando sea necesario para cumplir una obligación legal o atender un requerimiento válido de autoridad.</p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-gray-900">6. Derechos ARCO y solicitudes</h2>
            <p>Puedes solicitar acceso, rectificación, cancelación u oposición al tratamiento de tus datos conforme a la legislación aplicable. Envía tu solicitud a {contact} indicando tu nombre, un medio para responderte, la empresa relacionada, los datos y el derecho que deseas ejercer; podremos pedir información razonable para verificar identidad o representación. Para datos de colaboradores, CHKDor coordinará la solicitud con la empresa que actúa como responsable. Las solicitudes se atenderán dentro de los plazos legales aplicables.</p>
            <p>La cancelación puede limitarse cuando exista una obligación legal de conservación o sea necesario mantener los datos para atender responsabilidades. La empresa cliente determina y comunica los plazos de conservación de sus registros laborales conforme a sus obligaciones. Para limitar comunicaciones operativas, solicita a la empresa administradora que actualice su configuración.</p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-gray-900">7. Conservación y cierre de cuenta</h2>
            <p>Los datos de cuenta se conservan durante la prestación del servicio y el tiempo necesario para atender obligaciones y reclamaciones. Los datos de trabajadores se conservan según las instrucciones de la empresa cliente y sus obligaciones legales. Al terminar el servicio, la empresa puede solicitar la exportación o eliminación, sujeto a obligaciones de conservación, respaldos y plazos técnicos razonables para su supresión.</p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-gray-900">8. Seguridad</h2>
            <p>Aplicamos controles de autenticación, permisos por rol y separación de información por empresa, además de comunicaciones HTTPS y medidas técnicas razonables para proteger los datos. Las correcciones laborales mantienen historial de auditoría conforme a la disponibilidad de los datos de autor. Ningún sistema conectado a internet puede garantizar seguridad absoluta; notificaremos los incidentes conforme a las obligaciones aplicables.</p>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-gray-900">9. Cambios al aviso</h2>
            <p>Podemos actualizar este aviso para reflejar cambios en CHKDor, sus proveedores o la legislación. La versión vigente y su fecha se publicarán en esta dirección. Si el cambio modifica sustancialmente las finalidades, se comunicará por los medios disponibles cuando corresponda.</p>
          </section>
        </div>
      </article>
    </main>
  );
}
