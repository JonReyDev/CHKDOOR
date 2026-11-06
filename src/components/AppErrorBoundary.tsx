import { Component, type ReactNode } from 'react';
export default class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="flex min-h-screen items-center justify-center bg-gray-50 p-6"><section className="max-w-md rounded-2xl border bg-white p-6 shadow-sm"><h1 className="text-xl font-semibold text-gray-900">No se pudo abrir esta pantalla</h1><p className="mt-3 text-sm leading-6 text-gray-600">Puede haber una actualización disponible o una interrupción de conexión. Recarga para volver a intentarlo. Los registros guardados se conservan.</p><button onClick={() => window.location.reload()} className="mt-5 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white">Recargar aplicación</button></section></main>;
  }
}
