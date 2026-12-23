// "Mis certificados": con el mail verificado la persona ve los titulares de los que es representante,
// sus certificados y vencimientos, y renueva uno o varios. La búsqueda por DNI/CUIT no es pública.
import { confirmar } from '@/lib/alertas';
import Cargando from '@botonera/marca/Cargando';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CircleX, Clock, Download, FileText, History, Hourglass, Loader2, LogOut, MailCheck, Plus, RefreshCcw, X } from '@botonera/marca/iconos';
import type { MisTitularesResponse, ObjetoVista } from '@botonera/shared';
import { etiquetasEstado } from '@botonera/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FloatingInput } from '@/components/watermelon/floating-input';
import { cn } from '@/lib/utils';
import BotonPagar from '@/components/BotonPagar';
import { api, ErrorApi, fecha, persona, pesos } from './api';
import { Aviso, Pagina, Tarjeta } from './comunes';

type Titular = MisTitularesResponse['titulares'][number];

const colorObjeto: Record<ObjetoVista['estado'], string> = {
  vigente: 'bg-ok/12 text-ok',
  vencido: 'bg-destructive/10 text-destructive',
  revocado: 'bg-destructive/10 text-destructive',
  sin_certificado: 'bg-secondary text-foreground',
};
const textoObjeto: Record<ObjetoVista['estado'], string> = {
  vigente: 'Vigente', vencido: 'Vencido', revocado: 'Revocado', sin_certificado: 'Sin certificado',
};

const dias = (n: number) => (n === 0 ? 'vence hoy' : n > 0 ? `vence en ${n} ${n === 1 ? 'día' : 'días'}` : `venció hace ${-n} ${n === -1 ? 'día' : 'días'}`);

function Ingreso({ alEntrar }: { alEntrar: () => void }) {
  const [email, setEmail] = useState('');
  const [codigo, setCodigo] = useState('');
  const [paso, setPaso] = useState<'mail' | 'codigo'>('mail');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  async function pedir(e?: FormEvent) {
    e?.preventDefault();
    setOcupado(true);
    setError('');
    try {
      await api.pedirCodigo(email, 'persona');
      setCodigo('');
      setPaso('codigo');
    } catch (err) {
      setError((err as Error).message);
    }
    setOcupado(false);
  }
  async function entrar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setError('');
    try {
      await persona.entrar(email, codigo.trim());
      alEntrar();
    } catch (err) {
      setError((err as Error).message);
      setOcupado(false);
    }
  }

  return (
    <Tarjeta k="ingreso">
      <span className="mb-4 flex size-12 items-center justify-center rounded-full bg-secondary text-primary">
        <MailCheck className="size-6" />
      </span>
      <h2 className="text-xl font-medium text-foreground">Entrá con tu mail</h2>
      <p className="mt-1 text-muted-foreground">
        {paso === 'mail'
          ? 'Te mandamos un código para confirmar que el mail es tuyo. Vas a ver tus solicitudes y los certificados de los titulares a los que tu mail está vinculado.'
          : <>Te mandamos un código de 6 números a <strong className="text-foreground">{email}</strong>. Vence en 15 minutos.</>}
      </p>
      <form className="mt-6 flex max-w-2xl flex-col gap-3 sm:flex-row sm:items-end" onSubmit={paso === 'mail' ? pedir : entrar}>
        <div className="flex-1">
          {paso === 'mail' ? (
            <FloatingInput label="Mail" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} labelClassName="bg-card" className="h-12 bg-card text-base" />
          ) : (
            <FloatingInput
              label="Código"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))}
              labelClassName="bg-card"
              className="h-12 bg-card text-base tracking-[0.4em]"
            />
          )}
        </div>
        <Button type="submit" size="lg" className="h-12 rounded-lg px-6" disabled={ocupado || (paso === 'codigo' && codigo.length !== 6)}>
          {paso === 'mail' ? 'Enviar código' : 'Entrar'}
        </Button>
      </form>
      {error && <div className="mt-4"><Aviso>{error}</Aviso></div>}
      {paso === 'codigo' && (
        <div className="mt-4 flex gap-x-4">
          <Button variant="link" className="px-0 text-primary" onClick={() => pedir()} disabled={ocupado}>Mandar otro código</Button>
          <Button variant="link" className="px-0 text-primary" onClick={() => setPaso('mail')}>Cambiar el mail</Button>
        </div>
      )}
    </Tarjeta>
  );
}

function FilaObjeto({ o, elegido, alternar, modificar }: { o: ObjetoVista; elegido: boolean; alternar: () => void; modificar: () => void }) {
  const [historial, setHistorial] = useState(false);
  const actual = o.certificados.find((c) => c.id === o.certificadoActualId);
  return (
    <li className="rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start gap-3">
        <input
          type="checkbox"
          checked={elegido}
          disabled={!o.puedeRenovar}
          onChange={alternar}
          aria-label={`Renovar ${o.etiqueta ?? o.tipoNombre ?? 'certificado'}`}
          className="mt-1.5 size-5 accent-[var(--color-verde-600)] disabled:opacity-30"
        />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-medium">
            {o.tipoNombre}
            {o.etiqueta && <span className="rounded-md bg-secondary px-2 py-0.5 font-mono text-sm text-foreground">{o.etiqueta}</span>}
            <Badge className={cn('border-0', colorObjeto[o.estado])}>{textoObjeto[o.estado]}</Badge>
          </p>
          {o.venceEn && (
            <p className="mt-1 text-sm text-muted-foreground">
              Vence el <strong className="text-foreground">{fecha(o.venceEn)}</strong>
              {o.diasParaVencer !== null && ` (${dias(o.diasParaVencer)})`}
            </p>
          )}
          {o.vtvVenceEn && (
            <p className={cn('mt-0.5 flex items-center gap-1 text-sm', o.vtvVencida ? 'font-medium text-destructive' : 'text-muted-foreground')}>
              {o.vtvVencida && <AlertTriangle className="size-4" />}
              VTV {o.vtvVencida ? 'vencida el' : 'vence el'} {fecha(o.vtvVenceEn)}
            </p>
          )}
          {!o.puedeRenovar && o.motivoNoRenovar && <p className="mt-1 text-xs text-muted-foreground">{o.motivoNoRenovar}</p>}
          {o.modificacionEnCurso && <p className="mt-1 text-xs text-muted-foreground">Modificación en curso ({o.modificacionEnCurso}).</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {o.puedeModificar && (
            <Button variant="outline" size="sm" className="rounded-lg" onClick={modificar}>
              <Plus /> Drones o curso
            </Button>
          )}
          {actual && (
            <Button asChild variant="outline" size="sm" className="rounded-lg">
              <a href={persona.urlPdf(actual.id)} target="_blank" rel="noreferrer"><Download /> Certificado</a>
            </Button>
          )}
          <Button variant="ghost" size="sm" className="rounded-lg" onClick={() => setHistorial(!historial)} aria-expanded={historial}>
            <History /> Historial
          </Button>
        </div>
      </div>
      {historial && (
        <ol className="mt-3 flex flex-col gap-2 border-l-2 border-border pl-4 text-sm">
          {o.certificados.map((c) => (
            <li key={c.id}>
              <strong className="font-medium">{c.numero}</strong> · {fecha(c.vigenteDesde)} a {fecha(c.venceEn)} ·{' '}
              <span className="text-muted-foreground">{{ vigente: 'vigente', por_comenzar: 'por comenzar', vencido: 'vencido', revocado: 'revocado', reemplazado: 'reemplazado por una modificación' }[c.estado]}</span>
              {c.revocadoMotivo && <span className="text-destructive"> · {c.revocadoMotivo}</span>}
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

type SolicitudMia = MisTitularesResponse['solicitudesSinTitular'][number] & { importeCentavos?: number | null };

/** Una sección de solicitudes. Las aprobadas con tasa se pueden tildar para pagarlas juntas. */
/** Cuatro grupos de solicitudes como tarjetas con la cantidad; al tocar una se abre la lista en una ventana. */
function SolicitudesEnTarjetas({ grupos, nombres, aPagar, alternarPago }: {
  grupos: { clave: string; titulo: string; lista: SolicitudMia[]; icono: ReactNode; tono: string; ayuda: string; nueva?: boolean }[];
  nombres: Map<string, string>;
  aPagar: Set<string>;
  alternarPago: (numero: string) => void;
}) {
  const ventana = useRef<HTMLDialogElement>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const visibles = grupos.filter((g) => g.lista.length);
  if (!visibles.length) return null;
  const actual = visibles.find((g) => g.clave === abierta);
  const abrir = (c: string) => {
    setAbierta(c);
    requestAnimationFrame(() => ventana.current?.showModal());
  };
  const cerrar = () => ventana.current?.close();
  const paraPagar = (lista: SolicitudMia[]) => lista.filter((s) => s.estado === 'aprobada' && !!s.importeCentavos).length;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        {visibles.map((g) => {
          const listas = paraPagar(g.lista);
          return (
            <button
              key={g.clave}
              type="button"
              onClick={() => abrir(g.clave)}
              className="flex items-center gap-4 rounded-2xl border border-border bg-card p-5 text-left transition-colors hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-primary/35 focus-visible:outline-none"
            >
              <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-full', g.tono)}>{g.icono}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-foreground">{g.titulo}</span>
                <span className="block text-sm text-muted-foreground">
                  {g.lista.length === 1 ? '1 solicitud' : `${g.lista.length} solicitudes`}
                  {listas > 0 && ` · ${listas === 1 ? '1 lista para pagar' : `${listas} listas para pagar`}`}
                </span>
              </span>
              <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
            </button>
          );
        })}
      </div>
      <dialog
        ref={ventana}
        onClose={() => setAbierta(null)}
        onClick={(e) => e.target === ventana.current && cerrar()}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-border bg-card p-0 text-foreground backdrop:bg-black/40"
      >
        {actual && (
          <div className="p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <h2 className="text-lg font-medium">{actual.titulo}</h2>
              <button type="button" onClick={cerrar} aria-label="Cerrar" className="rounded-lg p-1 text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-primary/35 focus-visible:outline-none">
                <X className="size-5" />
              </button>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{actual.ayuda}</p>
            <ul className="mt-4 flex flex-col gap-3 text-sm">
              {actual.lista.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-border p-3">
                  {s.estado === 'aprobada' && !!s.importeCentavos && (
                    <input type="checkbox" className="size-4 accent-primary" checked={aPagar.has(s.numero)} onChange={() => alternarPago(s.numero)} aria-label={`Pagar la solicitud ${s.numero}`} />
                  )}
                  <span className="inline-flex items-center gap-1 text-primary">
                    <Link to={`/pagar/fitosanitarios/solicitud?n=${s.numero}`} className="hover:underline">
                      {s.numero} · {nombres.get(s.tipo) ?? s.tipo} · {{ alta: 'Alta', renovacion: 'Renovación', modificacion: 'Modificación' }[s.tipoSolicitud]}
                    </Link>
                    <ArrowRight className="size-3.5" />
                  </span>
                  <span className="text-muted-foreground">{etiquetasEstado[s.estado as keyof typeof etiquetasEstado] ?? s.estado}</span>
                  {s.estado === 'aprobada' && !!s.importeCentavos && <span className="text-muted-foreground">· tasa {pesos(s.importeCentavos)}</span>}
                </li>
              ))}
            </ul>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              {actual.nueva && <Button asChild variant="outline" className="rounded-lg"><Link to="/pagar/fitosanitarios">Iniciar una solicitud nueva</Link></Button>}
              <Button className="rounded-lg" onClick={cerrar}>{paraPagar(actual.lista) ? 'Listo' : 'Cerrar'}</Button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}

function TarjetaTitular({ t, elegidos, alternar, recargar, modificar }: { t: Titular; elegidos: Set<string>; alternar: (id: string) => void; recargar: () => void; modificar: (certificadoId: string) => void }) {
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  async function bajaPropia() {
    if (!(await confirmar({ titulo: '¿Dejar de representar?', texto: 'Vas a dejar de ver los certificados de este titular.', boton: 'Sí, dejar de representar', peligro: true }))) return;
    setError('');
    try {
      await persona.bajaPropia(t.id);
      recargar();
    } catch (err) {
      setError((err as Error).message);
    }
  }
  async function pedirBaja(id: number) {
    if (!(await confirmar({ titulo: '¿Pedir su baja?', texto: 'Los técnicos del área van a revisar el pedido.', boton: 'Sí, pedir la baja', peligro: true }))) return;
    setError('');
    try {
      await persona.pedirBaja(id);
      setAviso('Pedimos la baja a los técnicos del área; te avisamos cuando la resuelvan.');
      recargar();
    } catch (err) {
      setError((err as Error).message);
    }
  }
  return (
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-medium text-foreground">{t.nombre}</h2>
        <p className="text-sm text-muted-foreground">{t.cuit ? `CUIT ${t.cuit}` : `DNI ${t.dni}`}</p>
      </header>
      {t.objetos.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Todavía no tiene certificados emitidos.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-3">
          {t.objetos.map((o) => (
            <FilaObjeto key={o.id} o={o} elegido={!!o.certificadoActualId && elegidos.has(o.certificadoActualId)} alternar={() => o.certificadoActualId && alternar(o.certificadoActualId)} modificar={() => o.certificadoActualId && modificar(o.certificadoActualId)} />
          ))}
        </ul>
      )}
      <details className="mt-5 text-sm">
        <summary className="cursor-pointer text-muted-foreground">Representantes y bajas</summary>
        <ul className="mt-3 flex flex-col gap-2">
          {t.representantes.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>{r.email}{r.soyYo && <span className="text-muted-foreground"> (vos)</span>}</span>
              {r.soyYo ? (
                <Button variant="outline" size="sm" className="rounded-lg" onClick={bajaPropia}>Dejar de representar</Button>
              ) : r.bajaSolicitada ? (
                <span className="text-muted-foreground">Baja pedida</span>
              ) : (
                <Button variant="ghost" size="sm" className="rounded-lg" onClick={() => pedirBaja(r.id)}>Pedir su baja</Button>
              )}
            </li>
          ))}
        </ul>
        {aviso && <div className="mt-3"><Aviso tono="ok">{aviso}</Aviso></div>}
        {error && <div className="mt-3"><Aviso>{error}</Aviso></div>}
      </details>
    </section>
  );
}

export default function MisCertificados() {
  const navigate = useNavigate();
  const [datos, setDatos] = useState<MisTitularesResponse | null>(null);
  const [cargando, setCargando] = useState(true);
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [aPagar, setAPagar] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [renovando, setRenovando] = useState(false);
  const [creadas, setCreadas] = useState<{ numero: string }[]>([]);

  const cargar = useCallback(async () => {
    try {
      setDatos(await persona.misTitulares());
    } catch (err) {
      if (!(err instanceof ErrorApi && err.status === 401)) setError((err as Error).message);
      setDatos(null);
    }
    setCargando(false);
  }, []);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const [nombres, setNombres] = useState(new Map<string, string>());
  useEffect(() => {
    api.tipos().then((t) => setNombres(new Map(t.map((x) => [x.slug, x.nombre]))), () => undefined);
  }, []);
  const solicitudes: SolicitudMia[] = [...(datos?.titulares ?? []).flatMap((t) => t.misSolicitudes), ...(datos?.solicitudesSinTitular ?? [])];
  const enPreparacion = solicitudes.filter((s) => s.estado === 'borrador');
  const rechazadas = solicitudes.filter((s) => s.estado === 'rechazada');
  const vencidas = solicitudes.filter((s) => s.estado === 'vencida');
  const enTramite = solicitudes.filter((s) => ['enviada', 'en_revision', 'observada', 'aprobada', 'pagada'].includes(s.estado));

  const alternarPago = (numero: string) =>
    setAPagar((previo) => {
      const nuevo = new Set(previo);
      if (!nuevo.delete(numero)) nuevo.add(numero);
      return nuevo;
    });
  // Solo cuentan las que siguen aprobadas en lo último que trajo el servidor; el total final lo vuelve a calcular el servidor.
  const solicitudesAPagar = (datos?.titulares ?? []).flatMap((x) => x.misSolicitudes).filter((s) => aPagar.has(s.numero) && s.estado === 'aprobada' && !!s.importeCentavos);
  const totalAPagar = solicitudesAPagar.reduce((a, s) => a + (s.importeCentavos ?? 0), 0);
  const alternar = (id: string) =>
    setElegidos((previo) => {
      const nuevo = new Set(previo);
      if (!nuevo.delete(id)) nuevo.add(id);
      return nuevo;
    });

  async function renovar() {
    if (!(await confirmar({ titulo: '¿Renovar lo elegido?', texto: `Se ${elegidos.size === 1 ? 'crea una solicitud de renovación' : `crean ${elegidos.size} solicitudes de renovación`}.`, boton: 'Sí, renovar' }))) return;
    setRenovando(true);
    setError('');
    try {
      const r = await persona.renovar([...elegidos]);
      setCreadas(r.solicitudes);
      setElegidos(new Set());
      await cargar();
    } catch (err) {
      setError((err as Error).message);
    }
    setRenovando(false);
  }
  async function modificar(certificadoId: string) {
    if (!(await confirmar({ titulo: '¿Agregar drones o acreditar el curso?', texto: 'Se crea una solicitud de modificación sin tasa. La revisan los técnicos y, si está todo en orden, recibís un certificado nuevo que reemplaza al actual y mantiene su vencimiento.', boton: 'Sí, continuar' }))) return;
    setError('');
    try {
      const r = await persona.modificar(certificadoId);
      navigate(`/pagar/fitosanitarios/solicitud?n=${r.solicitudes[0].numero}`);
    } catch (err) {
      setError((err as Error).message);
    }
  }
  async function salir() {
    if (!(await confirmar({ titulo: '¿Salir?', texto: 'Para volver a entrar vas a necesitar un código nuevo.', boton: 'Salir' }))) return;
    await persona.salir().catch(() => undefined);
    navigate('/');
  }

  return (
    <Pagina
      titulo="Mis certificados y solicitudes"
      bajada="Tus certificados con sus vencimientos, para renovar uno o varios a la vez, y tus solicitudes."
    >
      {cargando ? (
        <Cargando />
      ) : !datos ? (
        <>
          {error && <div className="mb-4"><Aviso>{error}</Aviso></div>}
          <Ingreso alEntrar={() => { setCargando(true); void cargar(); }} />
        </>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>Sesión de <strong className="text-foreground">{datos.email}</strong></span>
            <Button variant="ghost" size="sm" className="rounded-lg" onClick={salir}><LogOut /> Salir</Button>
          </div>

          {creadas.length > 0 && (
            <Aviso tono="ok">
              Preparamos {creadas.length === 1 ? 'la renovación' : `${creadas.length} renovaciones`}. Revisá y enviá cada una:{' '}
              {creadas.map((c, i) => (
                <span key={c.numero}>
                  {i > 0 && ', '}
                  <Link to={`/pagar/fitosanitarios/solicitud?n=${c.numero}`} className="font-medium underline">{c.numero}</Link>
                </span>
              ))}
              . Las que no tengan cambios se aprueban solas.
            </Aviso>
          )}

          {!datos.titulares.some((t) => t.objetos.some((o) => o.estado === 'vigente')) && (
            <Tarjeta k="vacio">
              <h2 className="text-lg font-medium text-foreground">No tenés certificados vigentes</h2>
              <p className="mt-1 text-muted-foreground">¿Querés empezar un trámite?</p>
              <Button asChild className="mt-4 rounded-lg"><Link to="/pagar/fitosanitarios">Empezar un trámite</Link></Button>
            </Tarjeta>
          )}

          {datos.titulares.map((t) => (
            <TarjetaTitular key={t.id} t={t} elegidos={elegidos} alternar={alternar} modificar={modificar} recargar={() => void cargar()} />
          ))}

          <SolicitudesEnTarjetas
            nombres={nombres}
            aPagar={aPagar}
            alternarPago={alternarPago}
            grupos={[
              { clave: 'tramite', titulo: 'Solicitudes en trámite', lista: enTramite, icono: <Hourglass className="size-5" />, tono: 'bg-primary/10 text-primary', ayuda: 'Las que enviaste y están en revisión, aprobadas para pagar o ya pagadas. Tildá las aprobadas que quieras pagar juntas.' },
              { clave: 'preparacion', titulo: 'Solicitudes en preparación', lista: enPreparacion, icono: <FileText className="size-5" />, tono: 'bg-secondary text-muted-foreground', ayuda: 'Borradores: seguí completándolos y envialos cuando estén listos.' },
              { clave: 'rechazadas', titulo: 'Solicitudes rechazadas', lista: rechazadas, icono: <CircleX className="size-5" />, tono: 'bg-destructive/10 text-destructive', ayuda: 'Podés iniciar una solicitud nueva cuando quieras.', nueva: true },
              { clave: 'vencidas', titulo: 'Solicitudes vencidas', lista: vencidas, icono: <Clock className="size-5" />, tono: 'bg-secondary text-muted-foreground', ayuda: 'Pasó el plazo para pagar: hay que iniciar una solicitud nueva.', nueva: true },
            ]}
          />

          {error && <Aviso>{error}</Aviso>}

          <div className="sticky bottom-4 z-10 flex flex-col gap-2 empty:hidden">
          {solicitudesAPagar.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary bg-card p-4 shadow-lg">
              <p className="text-sm">
                <strong>{solicitudesAPagar.length}</strong> {solicitudesAPagar.length === 1 ? 'solicitud elegida' : 'solicitudes elegidas'} para pagar. Total: <strong className="text-primary">{pesos(totalAPagar)}</strong> (las tasas se suman en un solo pago).
              </p>
              <BotonPagar iniciar={(reintentar) => persona.pagar(solicitudesAPagar.map((s) => s.numero), reintentar)} texto="Pagar lo elegido" />
            </div>
          )}
          {elegidos.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary bg-card p-4 shadow-lg">
              <p className="text-sm">
                <strong>{elegidos.size}</strong> {elegidos.size === 1 ? 'certificado elegido' : 'certificados elegidos'}. La tasa se paga al aprobarse; los importes se suman.
              </p>
              <Button size="lg" className="rounded-lg" disabled={renovando} onClick={renovar}>
                {renovando ? <Loader2 className="animate-spin" /> : <RefreshCcw />} Renovar
              </Button>
            </div>
          )}
          </div>
        </div>
      )}
    </Pagina>
  );
}
