import { NavLink, Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { useEffect } from 'react';
import { ProveedorSesion, useSesion } from './core/lib/contexto';
import { rolEn } from './core/lib/sesion';
import { cuentasDe, guardarUltima } from './core/lib/cuentaActiva';
import { Proteger } from './core/componentes/Proteger';
import { Marca } from './central/componentes/Marca';
import { BotonMenu } from './central/componentes/BotonMenu';
import { GruposDelMenu } from './central/componentes/GruposDelMenu';
import { useMenuLateral } from './central/lib/useMenuLateral';
import { EncabezadoComercio } from './central/componentes/EncabezadoComercio';
import { SiNoOculta, useConsolaOculta } from './central/componentes/ConsolaOculta';
import { esVisible } from '../../functions/src/central/consola-oculta';
import { Ingresar } from './central/paginas/Ingresar';
import { Tenants } from './plataforma/paginas/Tenants';
import { CuentaNegocio } from './plataforma/paginas/CuentaNegocio';
import { Configuracion } from './central/paginas/Configuracion';
import { Conversaciones } from './central/paginas/Conversaciones';
import { Consumo } from './central/paginas/Consumo';
import { Usuarios } from './central/paginas/Usuarios';
import { Contactos } from './central/paginas/Contactos';
import { Bloqueados } from './central/paginas/Bloqueados';
import { useCantidadBloqueados } from './central/lib/useBloqueados';
import { rotuloBloqueados } from './central/lib/bloqueo';
import { EstadoCuenta } from './central/paginas/EstadoCuenta';
import { Pagar } from './central/paginas/Pagar';
import { Reclamos } from './central/paginas/Reclamos';
import { Bitacora } from './central/paginas/Bitacora';
import { Funcionarios } from './modulos/agenda/Funcionarios';
import { Tablero, TableroDeLaCuenta } from './central/paginas/Tablero';
import { SoloConVariasCuentas } from './central/componentes/SoloConVariasCuentas';
import { SelectorDeCuenta } from './central/componentes/SelectorDeCuenta';
import { MiCuenta } from './central/paginas/MiCuenta';
import { Manual } from './central/paginas/Manual';
import { BotonAyuda, rutaDelManual } from './central/componentes/Ayuda';
import { seccionDelInicio } from './central/lib/ayuda';
import { Catalogo } from './modulos/productos/Catalogo';
import { Campanas } from './modulos/campanas/Campanas';
import { Cobro } from './modulos/cobros/Cobro';
import { Inventario } from './modulos/inventario/Inventario';
import { Pedidos } from './modulos/pedidos/Pedidos';
import { Cobros } from './modulos/cobros/Cobros';
import { Captacion } from './modulos/captacion/Captacion';
import { tramoDeTitulo } from './core/lib/tramoDeTitulo';
import { etiquetaDeCatalogoDe, pestanasVisibles, useModulos } from './central/lib/flujos';
import type { IdModulo } from './central/lib/flujos';

/**
 * Menú, filtrado por rol.
 *
 * Es COSMÉTICO —quien autoriza es `firestore.rules`— pero no por eso da igual.
 * Antes se pintaban todos los enlaces para todo el mundo, así que un operador
 * veía «Configuración», «Contactos» y «Cuenta» y al entrar se topaba con «Sin
 * permiso». Un menú que ofrece puertas cerradas hace que el sistema parezca
 * roto y entrena a la gente a ignorar los mensajes de permiso, que es
 * exactamente lo que no se quiere. Se detectó probando a mano con la siembra.
 *
 * PESTAÑAS POR FLUJO. Un negocio tiene uno o más flujos y cada flujo trae las
 * suyas, del registro (`functions/src/registro.ts`): «Agenda» solo con reservas, «Pedidos y cobro» solo
 * con venta. Antes «Funcionarios» se ofrecía a todo administrador, y el de un
 * restaurante entraba a una pantalla cuyo alta el servidor le rechazaba.
 *
 * EL MENÚ NO PUEDE DEPENDER SOLO DE LA RUTA. Los enlaces del negocio salían del
 * `tenantId` de la dirección, así que en las pantallas que no lo llevan —el
 * tablero de inicio y «Mi cuenta»— la barra quedaba vacía: se entraba y no
 * había por dónde salir. Ahora, si la ruta no dice a qué negocio, se toma el
 * único que la persona administra, que es el caso de casi todos los comercios.
 * Con varios negocios no se adivina: se ofrece volver al inicio a elegir.
 */
/**
 * TÍTULO DE LA PESTAÑA DEL NAVEGADOR, por página.
 *
 * Decía «NovuChat · Panel administrativo» en las quince pantallas. Quien deja
 * la consola abierta al lado del correo y de WhatsApp Web —que es exactamente
 * cómo la usa el dueño de un negocio— no tiene forma de saber cuál de sus
 * pestañas es cuál, ni de volver a la que estaba. Con dos pestañas de la
 * consola abiertas, menos.
 *
 * El nombre sale de un tramo de la RUTA (`tramoDeTitulo`: el tercero bajo `/negocio`, nunca el id de una conversación)
 * y no de un rótulo que cada página
 * escriba por su cuenta: así una pantalla nueva ya sale con título y no hay dos
 * listas de nombres que se separen con el tiempo. La única que no es literal es
 * el catálogo, que se llama «Servicios» o «Productos» según los flujos del
 * negocio, igual que su pestaña del menú.
 */
const TITULOS: Record<string, string> = {
  '': 'Inicio',
  inicio: 'Inicio',
  cuentas: 'Elegir cuenta',
  negocios: 'Negocios',
  administrar: 'Administrar negocio',
  bitacora: 'Bitácora',
  bloqueados: 'Teléfonos bloqueados',
  'mi-cuenta': 'Mi cuenta',
  manual: 'Manual',
  configuracion: 'Configuración',
  conversaciones: 'Conversaciones',
  usuarios: 'Usuarios',
  contactos: 'Contactos',
  agenda: 'Agenda',
  cobros: 'Cobros',
  // Decía «Pedidos y cobro», el nombre viejo de la pestaña (§4nonies). Desde el
  // 17/09 la abre también un negocio de reservas para su seña, y «pedidos» ahí
  // no significa nada.
  cobro: 'Configuración de QR',
  captacion: 'Captación',
  campanas: 'Campañas',
  consumo: 'Consumo',
  cuenta: 'Cuenta',
  pagar: 'Pagar',
  reclamos: 'Reclamos',
  ingresar: 'Ingresar',
};

function useTituloDePagina(modulos: IdModulo[] | null): void {
  const { pathname } = useLocation();
  const tramo = tramoDeTitulo(pathname);
  const nombre = tramo === 'catalogo' ? etiquetaDeCatalogoDe(modulos ?? []) : TITULOS[tramo];
  useEffect(() => {
    document.title = nombre ? `${nombre} · NovuChat` : 'NovuChat · Panel administrativo';
  }, [nombre]);
}

function Cabecera() {
  const { usuario, permisos, salir } = useSesion();
  const { tenantId: tenantDeLaRuta } = useParams();
  const { pathname } = useLocation();
  const negocios = Object.keys(permisos.tenants);
  const cuentas = cuentasDe(permisos);
  const uid = usuario?.uid ?? '';
  const tenantId = tenantDeLaRuta ?? (negocios.length === 1 ? negocios[0] : undefined);
  const modulos = useModulos(tenantId);
  // Lo que NovuChat decidió no ofrecer a este comercio (presentación, no límite).
  // Mientras carga (`null`) no se pinta «Pagar»: no aparece y desaparece.
  const ocultos = useConsolaOculta(tenantId);
  useTituloDePagina(modulos);
  const { abierto, alternar, cerrar, botonRef, esEscritorio } = useMenuLateral(pathname);
  // Recuerda la última cuenta usada: solo una preferencia para destacarla en el
  // selector; la autorización la decide el servidor en cada petición.
  const miembroDeLaRuta = tenantDeLaRuta !== undefined && cuentas.includes(tenantDeLaRuta);
  useEffect(() => {
    if (uid && tenantDeLaRuta && miembroDeLaRuta) guardarUltima(uid, tenantDeLaRuta);
  }, [uid, tenantDeLaRuta, miembroDeLaRuta]);
  const rol = tenantId ? rolEn(permisos, tenantId) : null;
  const esAdminDelNegocio = rol === 'admin';
  const esPersona = rol === 'admin' || rol === 'oper';
  // «Teléfonos bloqueados (N)»: solo el administrador del negocio (no el propietario de NovuChat), como la lista de siempre.
  const veBloqueados = esAdminDelNegocio && !permisos.propietario;
  const bloqueados = useCantidadBloqueados(tenantId, veBloqueados, pathname);
  if (!usuario) return null;

  return (
    /* La cabecera es PEGAJOSA y su contenido va dentro de `.contenedor`, igual
       que en novuchat.site. Antes era un `<header class="nav">` a borde
       completo: en un monitor ancho el nombre quedaba pegado al filo izquierdo
       y «Salir» al derecho, con un metro de vacío en medio, mientras el
       contenido de abajo sí venía centrado. Se leía como dos páginas distintas
       una encima de la otra. */
    <header className="cabecera">
      <div className="contenedor nav">
      <BotonMenu abierto={abierto} alAlternar={alternar} botonRef={botonRef} />
      <Marca />
      {/* El comercio que se está mirando y si es PRUEBA o PRODUCCIÓN, en LA MISMA línea que la marca (17/11/2026,
          pedido de Andres: antes tenía una franja propia debajo). Si el nombre es largo se recorta con «…»; el chip solo
          se pide a quien las reglas le dejan leer `cuenta/estado`: admin y propietario. */}
      {tenantId &&
        <EncabezadoComercio tenantId={tenantId} leeCuenta={esAdminDelNegocio || permisos.propietario} />}
      {/* «Ayuda» en TODAS las pantallas (13/12/2026): explica la pantalla actual y enlaza a su sección del manual. */}
      <BotonAyuda tenantId={tenantId}
        seccionDeInicio={seccionDelInicio({ propietario: permisos.propietario, cuentas: cuentas.length })} />
      {!esEscritorio && abierto && <div className="menu-velo" onClick={cerrar} aria-hidden="true" />}
      <nav id="menu-lateral" aria-label="Menú principal" className="menu-lateral" inert={!abierto}>
        {/* Los enlaces y sus condiciones se deciden AQUÍ; `GruposDelMenu` solo los reparte por grupo (`menuGrupos.ts`). */}
        <GruposDelMenu pathname={pathname}>
        {permisos.propietario && <NavLink to="/negocios">Negocios</NavLink>}
        {permisos.propietario && <NavLink to="/bitacora">Bitácora</NavLink>}
        {tenantId && esPersona && <NavLink to={`/negocio/${tenantId}/inicio`}>Inicio</NavLink>}
        {tenantId && esAdminDelNegocio &&
          <NavLink to={`/negocio/${tenantId}/configuracion`}>Configuración</NavLink>}
        {tenantId && esAdminDelNegocio && modulos &&
          <NavLink to={`/negocio/${tenantId}/catalogo`}>{etiquetaDeCatalogoDe(modulos)}</NavLink>}
        {/* CAMPAÑAS: capa común (24/09/2026). Un anuncio lleva al número del
            comercio, no a un flujo, así que va con el catálogo y no en
            `web/src/central/lib/flujos.ts`. Solo el administrador: la regla no deja escribir
            a nadie más. */}
        {tenantId && esAdminDelNegocio &&
          <NavLink to={`/negocio/${tenantId}/campanas`}>Campañas</NavLink>}
        {/* PESTAÑAS DE MÓDULO, del registro (`functions/src/registro.ts`, por la
            fachada `web/src/central/lib/flujos.ts`): la lista, el orden y los
            roles de cada una salen de los manifiestos, no de esta pantalla.
            La compuerta de roles no da por sentado que pestaña de módulo =
            administrador («Pedidos» la mira el cocinero; «Captación» la ve
            además el propietario). Una por ruta, aunque dos flujos la
            compartan (la seña de reservas y el cobro de venta).
            Esto es COSMÉTICO, como todo el menú: quien autoriza es
            `firestore.rules`. Lo que evita es ofrecerle a un operador una
            puerta que el servidor le va a cerrar. */}
        {tenantId && pestanasVisibles(modulos ?? [], { rol, propietario: permisos.propietario }).map((p) =>
          <NavLink key={p.ruta} to={`/negocio/${tenantId}/${p.ruta}`}>{p.titulo}</NavLink>)}
        {tenantId && esPersona &&
          <NavLink to={`/negocio/${tenantId}/conversaciones`}>Conversaciones</NavLink>}
        {tenantId && esAdminDelNegocio &&
          <NavLink to={`/negocio/${tenantId}/usuarios`}>Usuarios</NavLink>}
        {tenantId && esAdminDelNegocio &&
          <NavLink to={`/negocio/${tenantId}/contactos`}>Contactos</NavLink>}
        {tenantId && veBloqueados &&
          <NavLink to={`/negocio/${tenantId}/bloqueados`}>{rotuloBloqueados(bloqueados)}</NavLink>}
        {tenantId && (esPersona || permisos.propietario) &&
          <NavLink to={`/negocio/${tenantId}/consumo`}>Consumo</NavLink>}
        {tenantId && esAdminDelNegocio &&
          <NavLink to={`/negocio/${tenantId}/cuenta`}>Cuenta</NavLink>}
        {/* «Pagar» solo para el administrador del comercio y el propietario: un
            operador no compromete gasto. La puerta real es la callable, que
            exige lo mismo (`exigirAdminOPropietario`); esto es la cortesia de
            no mostrar lo que el servidor va a rechazar. */}
        {tenantId && (esAdminDelNegocio || permisos.propietario) && esVisible(ocultos, 'pagar') &&
          <NavLink to={`/negocio/${tenantId}/pagar`}>Pagar</NavLink>}
        {tenantId && esPersona &&
          <NavLink to={`/negocio/${tenantId}/reclamos`}>Reclamos</NavLink>}
        {tenantId && esAdminDelNegocio &&
          <NavLink to={`/negocio/${tenantId}/bitacora`}>Bitácora</NavLink>}
        </GruposDelMenu>
        {/* «Mi cuenta» y «Salir» viven al pie del menú (17/11/2026): la barra de arriba queda solo con ☰ y la marca. */}
        <div className="menu-pie">
          {/* Con varias cuentas se ofrece volver al selector (salvo que ya se esté
              en él o en el inicio, que lo muestra): adivinar cuál quiere ver sería
              peor que preguntarlo. Va al pie, junto a «Mi cuenta» y «Salir»
              (pedido de Andres, 09/12/2026): es de la sesión, no del negocio. */}
          {!permisos.propietario && cuentas.length > 1 && pathname !== '/cuentas' && pathname !== '/' &&
            <NavLink to="/cuentas">Cambiar de cuenta</NavLink>}
          {/* «Manual»: la ayuda de todas las pantallas, con índice. Dentro del negocio se filtra por su menú. */}
          <NavLink to={rutaDelManual(tenantId)}>Manual</NavLink>
          <NavLink to="/mi-cuenta">Mi cuenta</NavLink>
          <button type="button" className="menu-salir" onClick={salir}>Salir</button>
        </div>
      </nav>
      </div>
    </header>
  );
}

/**
 * Pantalla de ingreso, pero solo para quien NO tiene sesión.
 *
 * DEFECTO QUE ARREGLA, encontrado probando a mano con datos sembrados: al
 * ingresar correctamente, el panel se quedaba en `/ingresar`. La petición a
 * Firebase devolvía 200, la sesión quedaba abierta y no había ningún error en
 * consola — simplemente nada pasaba. `Proteger` empuja al NO autenticado HACIA
 * `/ingresar`, pero nada empujaba al autenticado en el sentido contrario.
 *
 * No lo detectó ninguna prueba de reglas, porque no es un problema de permisos.
 * Es la clase de cosa que solo aparece cuando una persona usa el sistema.
 */
function Entrada() {
  const { usuario, cargando } = useSesion();
  if (cargando) return <p>Cargando…</p>;
  if (usuario) return <Navigate to="/" replace />;
  return <><div className="ayuda-de-ingreso"><BotonAyuda sinManual /></div><Ingresar /></>;
}

/**
 * Inicio. Ya no desvía: muestra el tablero que corresponde al rol.
 *
 * El desvío era correcto y no decía nada. La primera pantalla es la que decide
 * si alguien siente que el sistema está bajo control o que se lo tiene que
 * adivinar, y para el dueño de una PyME que entra desde el celular esa
 * impresión es la que sostiene —o no— que vuelva a entrar mañana.
 */
function DesvioAConsumo() {
  const { tenantId } = useParams();
  return <Navigate to={`/negocio/${tenantId}/consumo`} replace />;
}

function DesvioAAgenda() {
  const { tenantId } = useParams();
  return <Navigate to={`/negocio/${tenantId}/agenda`} replace />;
}

/**
 * Todo `/negocio/:tenantId/*` cuelga de acá con `key={tenantId}`: al pasar de
 * una cuenta a otra se desmonta el árbol y no se pinta estado de la anterior.
 */
function PorCuenta() {
  const { tenantId } = useParams();
  return <Outlet key={tenantId} />;
}

function Inicio() {
  return <><Cabecera /><Tablero /></>;
}

export function App() {
  return (
    <ProveedorSesion>
      <Routes>
        <Route path="/ingresar" element={<Entrada />} />
        <Route path="/" element={<Proteger><Inicio /></Proteger>} />
        <Route path="/cuentas" element={
          <Proteger><SoloConVariasCuentas><><Cabecera /><SelectorDeCuenta /></></SoloConVariasCuentas></Proteger>} />
        {/* Mi cuenta la ve CUALQUIERA que haya entrado, sin importar el rol ni
            si tiene un negocio asociado: hasta quien todavía no fue vinculado
            necesita poder cambiar su contraseña. */}
        <Route path="/mi-cuenta" element={
          <Proteger><><Cabecera /><MiCuenta /></></Proteger>} />
        {/* El manual lo lee cualquiera que haya entrado, como «Mi cuenta»: es texto de ayuda. */}
        <Route path="/manual" element={
          <Proteger><><Cabecera /><Manual /></></Proteger>} />
        <Route path="/negocios" element={
          <Proteger requiere="propietario"><><Cabecera /><Tenants /></></Proteger>} />
        {/* PLATAFORMA: un negocio visto por NovuChat. Los tres ejes, el modelo,
            los umbrales, suspender, el pago a mano y el corte del comercio.
            Solo el propietario, y cada acción la valida el servidor. */}
        <Route path="/negocios/:tenantId/administrar" element={
          <Proteger requiere="propietario"><><Cabecera /><CuentaNegocio /></></Proteger>} />
        {/* Las rutas del negocio comparten un árbol con key={tenantId}; se dejan a la
            sangría de las demás para que el diff y las pruebas que leen este
            archivo vean cada <Route> igual que antes. */}
        <Route element={<PorCuenta />}>
        <Route path="/negocio/:tenantId/inicio" element={
          <Proteger requiere="miembroTenant"><><Cabecera /><TableroDeLaCuenta /></></Proteger>} />
        <Route path="/negocio/:tenantId/configuracion" element={
          <Proteger requiere="adminTenant"><><Cabecera /><Configuracion /></></Proteger>} />
        <Route path="/negocio/:tenantId/conversaciones/:conversacionId?" element={
          <Proteger requiere="miembroTenant"><><Cabecera /><Conversaciones /></></Proteger>} />
        <Route path="/negocio/:tenantId/usuarios" element={
          <Proteger requiere="adminTenant"><><Cabecera /><Usuarios /></></Proteger>} />
        <Route path="/negocio/:tenantId/contactos" element={
          <Proteger requiere="adminTenant"><><Cabecera /><Contactos /></></Proteger>} />
        <Route path="/negocio/:tenantId/bloqueados" element={
          <Proteger requiere="adminTenant"><><Cabecera /><Bloqueados /></></Proteger>} />
        {/* Pestañas de FLUJO. Se pintan solo si el negocio tiene ese flujo, y
            las reglas rechazan la escritura si no lo tiene: la ruta existe
            siempre, la puerta la cierra el servidor. */}
        <Route path="/negocio/:tenantId/catalogo" element={
          <Proteger requiere="adminTenant"><><Cabecera /><Catalogo /></></Proteger>} />
        <Route path="/negocio/:tenantId/campanas" element={
          <Proteger requiere="adminTenant"><><Cabecera /><Campanas /></></Proteger>} />
        <Route path="/negocio/:tenantId/agenda" element={
          <Proteger requiere="adminTenant"><><Cabecera /><Funcionarios /></></Proteger>} />
        <Route path="/negocio/:tenantId/funcionarios" element={<DesvioAAgenda />} />
        <Route path="/negocio/:tenantId/inventario" element={
          <Proteger requiere="adminTenant"><><Cabecera /><Inventario /></></Proteger>} />
        {/* PEDIDOS la ve también el OPERADOR: es la pantalla del cocinero y del
            repartidor. Es la única ruta de flujo que no exige administrador. */}
        <Route path="/negocio/:tenantId/pedidos" element={
          <Proteger requiere="miembroTenant"><><Cabecera /><Pedidos /></></Proteger>} />
        <Route path="/negocio/:tenantId/cobros" element={
          <Proteger requiere="miembroTenant"><><Cabecera /><Cobros /></></Proteger>} />
        <Route path="/negocio/:tenantId/cobro" element={
          <Proteger requiere="adminTenant"><><Cabecera /><Cobro /></></Proteger>} />
        {/* CAPTACIÓN: hasta el 15/09 era el flujo propio de NovuChat y la ruta
            pedía propietario, igual que la regla de su documento. Desde ese
            día es un flujo genérico: la edita el administrador del comercio
            que lo tiene, y el propietario sigue entrando para instalarlo. El
            operador no, como en las demás pestañas de configuración de flujo.
            Si el negocio no tiene el flujo, la pantalla lo dice y la regla
            rechaza la lectura: la puerta la cierra el servidor. */}
        <Route path="/negocio/:tenantId/captacion" element={
          <Proteger requiere="adminOPropietario"><><Cabecera /><Captacion /></></Proteger>} />
        <Route path="/negocio/:tenantId/consumo" element={
          <Proteger requiere="miembroOPropietario"><><Cabecera /><Consumo /></></Proteger>} />
        {/* Los dos nombres anteriores de esta pantalla —«Uso» y «Cierres»—
            siguen funcionando. Un enlace viejo en un correo o en un marcador no
            tiene por qué romperse porque nosotros cambiamos de vocabulario. */}
        <Route path="/negocio/:tenantId/uso" element={<DesvioAConsumo />} />
        <Route path="/negocio/:tenantId/cierres" element={<DesvioAConsumo />} />
        <Route path="/negocio/:tenantId/cuenta" element={
          <Proteger requiere="adminTenant"><><Cabecera /><EstadoCuenta /></></Proteger>} />
        <Route path="/negocio/:tenantId/pagar" element={
          <Proteger requiere="adminOPropietario"><><Cabecera /><SiNoOculta id="pagar"><Pagar /></SiNoOculta></></Proteger>} />
        <Route path="/negocio/:tenantId/reclamos" element={
          <Proteger requiere="miembroTenant"><><Cabecera /><Reclamos /></></Proteger>} />
        <Route path="/negocio/:tenantId/manual" element={
          <Proteger requiere="miembroOPropietario"><><Cabecera /><Manual /></></Proteger>} />
        <Route path="/negocio/:tenantId/bitacora" element={
          <Proteger requiere="adminTenant"><><Cabecera /><Bitacora /></></Proteger>} />
        </Route>
        {/* Vista de plataforma: todos los comercios, por consulta de grupo. */}
        <Route path="/bitacora" element={
          <Proteger requiere="propietario"><><Cabecera /><Bitacora /></></Proteger>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ProveedorSesion>
  );
}
