/**
 * Whole messages for the connected Privacy screen (8.27.33, G-036). They join the acceptance catalogs next to the
 * demonstration's Privacy messages, which the connected screen reuses for each permission's words. Actors, reasons and
 * the privacy office's own reason are records the server holds: they are shown as held, never translated or rebuilt.
 */
export const PRIVACY_SERVER_MESSAGES = {
  'en-US': {
    'privacy.server.intro': 'You decide what the assistant can use and who can open your record. This is what the college\'s server holds, and each change is saved when you turn a switch.',
    'privacy.server.loading': 'Loading your permissions and who opened your record.',
    'privacy.server.consentUnavailable': 'The college did not return your permissions, so the switches are not shown. Nothing has changed.',
    'privacy.server.logUnavailable': 'The college did not return the access log, so it is not shown. This is not a sign that no one opened your record.',
    'privacy.server.logNote': 'The college records each time staff or someone you authorized opens your record. Each entry shows who, what, why and when, as the college recorded it.',
    'privacy.server.saved.on': '{scope} is on and saved.',
    'privacy.server.saved.off': '{scope} is off and saved.',
    'privacy.server.saveFailed': 'The change to {scope} was not saved, so it is unchanged. Try again.',
    'privacy.log.viaProxy': 'Opened by someone you authorized',
    'privacy.server.reportNote': 'Your report goes to the privacy office, which decides it. A report does not change the access or this log. Its decision appears here.',
    'privacy.server.reportSent': 'Your report was sent to the privacy office.',
    'privacy.server.reportFailed': 'Your report was not sent. Reload the screen and try again.',
    'privacy.server.reportAlready': 'You have already reported this access.',
    'privacy.server.report.waiting': 'You reported this on {date}. The privacy office has not decided yet.',
    'privacy.server.report.upheld': 'You reported this on {date}. The privacy office agreed with your report on {decided}.',
    'privacy.server.report.dismissed': 'You reported this on {date}. The privacy office closed your report on {decided}.',
    'privacy.server.report.reason': 'Reason from the privacy office',
  },
  'es-US': {
    'privacy.server.intro': 'Usted decide qué puede usar el asistente y quién puede abrir su expediente. Esto es lo que guarda el servidor de la universidad, y cada cambio se guarda al activar o desactivar un interruptor.',
    'privacy.server.loading': 'Cargando sus permisos y quién abrió su expediente.',
    'privacy.server.consentUnavailable': 'La universidad no devolvió sus permisos, así que no se muestran los interruptores. Nada ha cambiado.',
    'privacy.server.logUnavailable': 'La universidad no devolvió el registro de accesos, así que no se muestra. Esto no significa que nadie haya abierto su expediente.',
    'privacy.server.logNote': 'La universidad registra cada vez que el personal o alguien que usted autorizó abre su expediente. Cada entrada muestra quién, qué, por qué y cuándo, tal como la registró la universidad.',
    'privacy.server.saved.on': '{scope} está activado y guardado.',
    'privacy.server.saved.off': '{scope} está desactivado y guardado.',
    'privacy.server.saveFailed': 'El cambio en {scope} no se guardó, así que sigue igual. Inténtelo de nuevo.',
    'privacy.log.viaProxy': 'Abierto por alguien que usted autorizó',
    'privacy.server.reportNote': 'Su reporte va a la oficina de privacidad, que lo decide. Un reporte no cambia el acceso ni este registro. Su decisión aparecerá aquí.',
    'privacy.server.reportSent': 'Su reporte se envió a la oficina de privacidad.',
    'privacy.server.reportFailed': 'Su reporte no se envió. Vuelva a cargar la pantalla e inténtelo de nuevo.',
    'privacy.server.reportAlready': 'Usted ya reportó este acceso.',
    'privacy.server.report.waiting': 'Usted lo reportó el {date}. La oficina de privacidad aún no lo ha decidido.',
    'privacy.server.report.upheld': 'Usted lo reportó el {date}. La oficina de privacidad estuvo de acuerdo con su reporte el {decided}.',
    'privacy.server.report.dismissed': 'Usted lo reportó el {date}. La oficina de privacidad cerró su reporte el {decided}.',
    'privacy.server.report.reason': 'Motivo de la oficina de privacidad',
  },
}
