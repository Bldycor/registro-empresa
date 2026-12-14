# Registro de cambios

Todos los cambios notables de SEPA (Seguimiento de la Etapa Productiva del Aprendiz) se anotan aquí.
El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

El proyecto todavía no tiene etiquetas (tags) de versión, así que los cambios se agrupan por mes, de
lo más reciente a lo más antiguo, y cada mes lleva la fecha de su último cambio. Cuando se empiece a
etiquetar versiones, cada mes pasará a ser una entrada `[x.y.z]`.

## [Diciembre 2026] - 2026-12-14

### Added
- **Índice de secciones fijo** en el Tablero de indicadores y en Funciones en la empresa: queda arriba al desplazarse y lleva a cada sección. Funciones trae además «Cómo leer este informe», con el significado de cada clasificación (coincide con una competencia, solo la eligió el aprendiz, no contemplada).
- **Alertas por causal:** una pantalla con los aprendices que hoy tienen algo que atender, agrupados por causa —riesgo de deserción, plazo de 24 meses, causal de llamado de atención, planes de mejoramiento vencidos, no cumplidos o devueltos, evidencias atrasadas, evidencias rechazadas que no se han vuelto a enviar y novedades fuera de plazo—, con el conteo de cada una, el enlace al expediente y a la pantalla donde se resuelve. El instructor ve sus fichas; Coordinación, el administrador y Coordinación de Formación, todo el centro, con filtros por ficha, instructor y coordinación. Usa las mismas reglas de las demás pantallas y no envía correos.
- **Anotaciones sobre el PDF de una evidencia:** quien la revisa hace clic en un punto del documento y escribe qué corregir, sin tocar el PDF original. En las seis evidencias en PDF (Alternativa EP, Formalización, el GFPI-F-023 de los tres Momentos, Bitácoras y Certificación del empresario). Mientras la evidencia está pendiente son un borrador que solo ven los revisores; al avalarla, rechazarla o devolverla se publican, el aprendiz las ve con «Ver anotaciones del revisor» y quedan fijas. El correo de rechazo y el de devolución de un Momento dicen cuántas hay. Si el aprendiz sube otro archivo, las del anterior se conservan como «envíos anteriores».
- **Llamado de atención verbal** desde Seguimiento: cuando una entrega del aprendiz (bitácora o Momento) lleva más de 15 días vencida, o tiene dos o más vencidas a la vez, el instructor puede enviarle un correo redactado con el reglamento del aprendiz (Acuerdo 009), con copia a él y a Coordinación. Cada llamado queda registrado y el plan de mejoramiento lo trae precargado.
- **Recordatorio de entregas por correo, masivo:** a todo un grupo (filtrando por ficha) o a los aprendices que el instructor elija, con lo que a cada uno le falta entregar.
- **Mi agenda:** las reuniones del instructor (Concertaciones, Momentos 2 y 3, extraordinarias y sesiones grupales) en un calendario por semana o por mes, con las horas ocupadas de cada día.
- **Copia de seguridad en Google Drive** para el administrador: copia las evidencias de los aprendices en carpetas por programa, ficha, instructor y aprendiz, por tandas y solo lo que todavía no está en Drive.
- **Firma electrónica de aval** en los tres Momentos: el instructor avala y firma, y queda una constancia con código, fecha y hora.
- **Copia sellada del PDF** firmado: lleva en cada página un pie con el código y el enlace de verificación, y una hoja final con la constancia. La descargan el instructor, la coordinación y el aprendiz dueño del documento.
- **Verificación pública** en `/verificar`: cualquier persona comprueba con el código, o arrastrando el PDF (que no sale de su equipo), si una firma es válida. Solo muestra datos mínimos: validez, Momento, ficha, iniciales del aprendiz, nombre del instructor, fecha y hora.
- **Bandeja «Por revisar»** para el instructor, observación al rechazar una evidencia, Excel por columnas y sección de Formatos.
- **Empresas reguladas:** lista, buscador por NIT o razón social con aviso de si la empresa ya está en SEPA, NIT con o sin dígito de verificación, registro por el aprendiz y coformador con un clic.
- **Caso de entrenamiento** ficticio, con cuentas de instructor y aprendiz, excluido de reportes y correos.

### Changed
- **SEPA preparado para 3.000 a 4.000 aprendices y 50 instructores:** Alertas y Reportes calculan hasta 40 veces más rápido, y las listas largas se muestran de a 100 con «Mostrar más» o «Mostrar todos (para imprimir)»; el buscador y los filtros siguen buscando en todos. Alertas muestra 100 por causa con «Ver los N restantes», y el detalle por ficha de Funciones en la empresa se abre al pedirlo. Las páginas pesan hasta seis veces menos.
- **Menús con los mismos grupos en todos los roles:** Acompañamiento, Revisión y aval, Reuniones y novedades, Consultas, Estructura, Administración y Ayuda y cuenta. La guía de uso sigue el menú tal cual.
- **Tablero de indicadores y Funciones en la empresa** con la misma estructura: encabezado con el grupo del menú, filtros en una franja con «Inicio de la etapa productiva» como un solo filtro, y lo más accionable primero (quiénes requieren atención; las recomendaciones curriculares). Las tarjetas de Funciones muestran la cantidad y su porcentaje juntos.
- Un aprendiz **Certificado** ya no cuenta como atrasado en Reportes, igual que en Alertas. La lista «Necesitan atención» explica los aprendices con práctica interrumpida y causal de deserción.
- El nombre de la aplicación es **SEPA** en el título de la pestaña, los correos y las invitaciones.
- Cada pantalla deja de pedir la sesión al servidor dos veces (y otra al volver a la pestaña).
- **Sesiones grupales con una sola invitación de calendario:** en una sesión virtual, el instructor y Coordinación (en el Momento 1) recibían la invitación de Google y además la adjunta al correo de SEPA, y la sesión podía verse dos veces en su calendario. Ahora, si Google ya los invitó, el correo de SEPA va sin adjunto y lo dice. A los aprendices y coformadores les sigue llegando la invitación adjunta.
- El plan de mejoramiento puede originarse en las **Bitácoras**, además de los tres Momentos.
- **Copia en Drive:** se detiene al primer error de configuración (la API apagada, la autorización revocada, la carpeta que no existe, Drive lleno) y muestra un solo mensaje con qué hacer y el botón para arreglarlo, en vez de repetir el error por cada archivo. Antes de copiar comprueba la carpeta de destino, y sube cuatro archivos a la vez.
- **Recordatorio masivo:** envía varios correos a la vez, y usa el mismo envío y registro que los avisos diarios de plazo.
- El botón de cierre de los comentarios del instructor ahora dice «Avalar y firmar».
- **Formato GFPI-F-023:** el tipo de documento se elige por sigla, los campos del aprendiz son obligatorios y el correo institucional acepta «N/A» u otra leyenda.
- **Importar aprendices:** las columnas se reconocen por su contenido y la alternativa es opcional.
- **Reuniones:** el aprendiz recibe una sola invitación de calendario y el instructor, un segundo correo.
- Al corregir la cédula de una cuenta, la contraseña pasa a ser la nueva cédula, y se levanta el bloqueo por intentos fallidos.

### Fixed
- En el expediente, un plan de mejoramiento de las Bitácoras salía como «Momento 0».
- **Bitácora:** el lector reconoce la tabla de actividades cuando los títulos vienen partidos o la tabla continúa en otra página.

## [Noviembre 2026] - 2026-11-25

### Added
- **Sesiones grupales de los Momentos**, convocadas por el instructor («Convocar a N aprendices»).
- **Protección de datos (Ley 1581):** aviso y manejo de datos personales.
- **Reportes:** el resumen, las recomendaciones y las hojas del Excel siguen las funciones de cada coordinación.
- **Bitácora del aprendiz en tres pasos:** adjuntar el PDF, verificar lo leído y confirmar. Las actividades se toman del PDF adjunto.
- **Aviso por correo** cuando se rechaza una evidencia.
- Filtro por coordinación y consultas más rápidas.

### Changed
- Departamento y municipio reemplazan a la comuna en los datos de ubicación.
- Los avisos de rechazo pendientes se envían una sola vez y las consultas se leen mejor.

### Fixed
- El lector de bitácoras reconoce la tabla aunque falten los títulos de fecha.
- Textos de las sesiones grupales: singular correcto y fecha con mayúscula inicial.

## [Octubre 2026] - 2026-10-28

### Added
- **Rol Coordinación de Formación:** tablero de indicadores de la Etapa Productiva, de solo consulta, con avance real por evidencia, grupo «Sin iniciar» y gráficos.
- **Catálogo de empresas por NIT**, con el RUES y la división oficial del DANE; sedes de la empresa.
- **Resumen semanal de pendientes** para Coordinación.
- **Indicadores pedagógicos** y gestión de instructores.
- **Devolver un momento** al aprendiz y subir el PDF de otro momento.
- Rúbrica: «Marcar todos como Satisfactorio»; la rúbrica de los Momentos 2 y 3 se lee del PDF y la observación es obligatoria.
- Formato GFPI-F-023 y bitácora: se reconocen fotos y se piden los datos a mano cuando el PDF no se lee.
- Seguimiento: cada indicador dice qué pieza falta y abre la evidencia centrada en el aprendiz.

### Changed
- Las competencias y resultados de aprendizaje salen solo del catálogo de Coordinación, sin duplicados; la lista de la bitácora muestra solo las competencias.
- **Contraseñas:** solo el administrador puede cambiarlas, confirmando con la suya.
- Mejoras de seguridad, trazabilidad, velocidad, menús y reportes.
- Las bitácoras son siempre seis, con comentarios y textos al día con esa regla.

### Fixed
- Los lectores de PDF toleran los exportados desde Mac (palabras partidas y orden distinto).
- Al devolver un momento se cancelan solo las reuniones futuras, nunca queda un pendiente sin fecha y el momento sale de recordatorios y plazos.

## [Septiembre 2026] - 2026-09-28

### Added
- **Evidencia (e) Certificación del Empresario** y el estado **«Por certificar»**, con correo de requisitos y vista de Coordinación.
- **Evaluaciones de los Momentos 2 (seguimiento) y 3 (cierre)**, y valoración del instructor en el Momento 1 (Concertación) con selector de competencias.
- **Formato GFPI-F-023** diligenciado por el aprendiz en los tres Momentos. SEPA lee el PDF adjunto al adjuntarlo y completa lo que falta.
- **Panel de seguimiento** con semáforo de atrasos por aprendiz.
- **Interrupción y retoma** de la Etapa Productiva con otra alternativa; **aplazamiento por novedad**, **deserción** y plazos de la institución (guía GFPI-G-040); **registro de novedades** y **plan de mejoramiento** con las reglas del Acuerdo 009.
- **Reuniones:** citaciones, recordatorio antes de cada reunión, aviso al reprogramar, reprogramación por el instructor y **reunión extraordinaria** (la agenda el aprendiz y la aprueba el instructor).
- **Avisos de plazo por correo.**
- **Expediente del aprendiz:** todo su proceso en una vista, guardable en PDF.
- **Consultas y reportes** (métricas, cumplimiento y listado) en Excel y PDF; consolidado por ficha y por programa; plantillas oficiales; aviso del tope de 80 aprendices por instructor y plazo de 24 meses.
- Constancia de registro en SofiaPlus al avalar una alternativa.
- Coordinación **Virtualidad**; identidad SENA, saludo de bienvenida, menús por tarea con ayuda por rol y datos del centro parametrizados.
- Búsquedas y filtros por aprendiz, programa, instructor y coordinación; aprendices agrupados por programa.

### Changed
- Las fechas de Etapa Productiva se calculan al crear al aprendiz y el instructor puede editarlas.
- Las fechas de envío y los plazos se muestran en hora de Colombia.
- Una sola forma de salir: «Cerrar sesión» en el encabezado.
- Cumplimiento de bitácoras con cadencia mensual cuando son seis.

### Fixed
- La Concertación quedaba atrasada para siempre si se agendó tarde.
- Conteo de días del semáforo, invitaciones de calendario al reprogramar y envío de correo al agendar los Momentos 2 y 3.
- Error 500 al reautorizar Google Calendar.
- Envíos con archivo vacío cuando se enviaba mientras aún se subía; subida de evidencias más resistente a conexiones inestables.
- Texto de las bitácoras: la Etapa Productiva siempre dura seis meses.
- Legibilidad: el verde deja de ser fondo de tarjeta y las fechas de la ficha se leen bien.

## [Agosto 2026] - 2026-08-31

### Added
- Aplicación base desplegada en producción, con correo de bienvenida, ingreso con cédula y recuperación de contraseña.
- **Roles** Aprendiz, Instructor, Coordinador y Administrador; registro por rol, gestión de instructores, fichas y aprendices.
- **Gestión de evidencias de la Etapa Productiva:** Selección de Alternativa (GFPI-F-165) y las evidencias siguientes, con aval del instructor; bitácoras quincenales con tabla de actividades y ARL, y catálogo de competencias por programa.
- Creación e importación masiva de aprendices y fichas, con programa de formación como catálogo cerrado y asignación masiva de ficha.
- «Mi perfil» para todos los roles, insignia de evidencias rechazadas y de atrasos en el menú del aprendiz.

### Changed
- El registro público de Coordinador se cerró: solo el administrador crea esas cuentas.
- Calendario desplegable en todos los formularios con fecha; formulario de bitácora simplificado y con datos precargados.

### Fixed
- Los botones «Cancelar» de los formularios de evidencia ahora vuelven atrás sin dejar el adjunto.
- El administrador veía el formulario del aprendiz.
- Faltaban el encabezado y los datos propios del aprendiz en su primer ingreso.
- Errores de subida de archivos («Failed to retrieve the client token»): reintento automático y corrección de la causa.
- Importación de fichas con encabezados de fecha sin el prefijo «FECHA».
