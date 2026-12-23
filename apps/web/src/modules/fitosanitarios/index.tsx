// Inicio del trámite: elegir el tipo de certificado, verificar el mail y crear la solicitud.
// Desde ahí la persona sigue con su enlace privado (Solicitud.tsx).
import Cargando from '@botonera/marca/Cargando';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, ChevronDown, FileText, MailCheck } from '@botonera/marca/iconos';
import { etiquetasEstado, type TipoSolicitudPublico } from '@botonera/shared';
import { Button } from '@/components/ui/button';
import { FloatingInput } from '@/components/watermelon/floating-input';
import { cn } from '@/lib/utils';
import { api, ErrorApi, fechaHora, pesos, type SolicitudExistente, persona } from './api';
import { confirmar } from '@/lib/alertas';
import { Aviso, Kicker, Pagina, Pasos, Tarjeta } from './comunes';

type Paso = 'tipo' | 'mail' | 'codigo' | 'existentes';

const inputClase = 'h-12 bg-card text-base focus:ring-3 focus:ring-primary/20';

function TarjetaTipo({ tipo, elegir }: { tipo: TipoSolicitudPublico; elegir: () => void }) {
  const [abierto, setAbierto] = useState(false);
  // Incluye los que se piden por cada vehículo, dron u operario.
  const documentos = tipo.requisitos
    .flatMap((r) => (r.tipo === 'lista' ? (r.campos ?? []).map((c) => ({ ...c, clave: `${r.clave}.${c.clave}`, etiqueta: `Por cada ${r.item?.toLowerCase()}: ${c.etiqueta}` })) : [r]))
    .filter((r) => r.tipo === 'documento' && !r.soloRenovacion);
  return (
    <motion.div layout className="row-span-5 grid grid-rows-subgrid gap-0 eco-tarjeta p-4">
      <h3 className="text-lg font-bold text-foreground">{tipo.nombre}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{tipo.descripcion}</p>
      <p className="mt-3 text-sm">
        {tipo.importeCentavos !== null ? (
          <>
            Tasa anual: <strong className="text-primary">{pesos(tipo.importeCentavos)}</strong> {tipo.unidad}
          </>
        ) : (
          <span className="text-muted-foreground">La tasa se informa al aprobarse la solicitud.</span>
        )}
      </p>
      <div className="flex flex-col">
      <button
        type="button"
        onClick={() => setAbierto(!abierto)}
        aria-expanded={abierto}
        className="group mt-3 inline-flex items-center gap-1 self-start text-sm font-medium text-primary"
      >
        <span className="group-hover:underline">{documentos.length} documentos para presentar</span>
        <ChevronDown className={cn('size-4 transition-transform', abierto && 'rotate-180')} />
      </button>
      <AnimatePresence initial={false}>
        {abierto && (
          <motion.ul
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="mt-2 flex flex-col gap-1.5 overflow-hidden text-sm"
          >
            {documentos.map((d) => (
              <li key={d.clave} className="flex items-start gap-2">
                <FileText className="mt-0.5 size-4 shrink-0 text-primary" />
                {d.etiqueta}
                {!d.obligatorio && <span className="text-muted-foreground">(opcional)</span>}
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
      </div>
      <Button className="mt-4" onClick={elegir}>
        Iniciar solicitud
      </Button>
    </motion.div>
  );
}

/** Por qué se llegó acá sin sesión: enlace vencido o reemplazado, o enlace que ya se usó (y cuándo). */
function AvisoEnlace() {
  const q = new URLSearchParams(window.location.search);
  const motivo = q.get('enlace');
  if (motivo === 'usado') {
    const cuando = q.get('cuando');
    return (
      <div className="mt-8">
        <Aviso>
          Este enlace ya se usó{cuando && !Number.isNaN(Date.parse(cuando)) ? ` el ${fechaHora(cuando)}` : ''}; los enlaces valen una sola vez. Si fuiste vos, pedí un enlace nuevo con tu mail acá abajo. Si no fuiste vos, pedí igual uno nuevo (cierra la sesión anterior) y avisanos.
        </Aviso>
      </div>
    );
  }
  if (motivo === 'vencido') {
    return (
      <div className="mt-8">
        <Aviso>
          <strong className="block font-medium">Tu sesión se cerró</strong>
          La sesión se cierra sola después de unos 30 minutos sin actividad, o a las 4 horas de haber entrado. Lo que ya guardaste sigue ahí.
          Para continuar, entrá con tu mail acá abajo y elegí tu solicitud. Pasa lo mismo si el enlace del mail ya se usó o lo reemplazó uno más nuevo.
        </Aviso>
      </div>
    );
  }
  return null;
}

export default function Fitosanitarios() {
  const navigate = useNavigate();
  const [tipos, setTipos] = useState<TipoSolicitudPublico[] | null>(null);
  const [errorTipos, setErrorTipos] = useState('');
  const [paso, setPaso] = useState<Paso>('tipo');
  const [tipo, setTipo] = useState<TipoSolicitudPublico | null>(null);
  const [email, setEmail] = useState('');
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [existentes, setExistentes] = useState<SolicitudExistente[]>([]);
  // Mail ya verificado en este navegador: con él no hace falta pedir otro código.
  const [conocido, setConocido] = useState('');

  useEffect(() => {
    persona.misTitulares().then((r) => setConocido(r.email), () => setConocido(''));
  }, []);

  /** Con el mail ya verificado: se pregunta y se pasa directo a la solicitud (o a elegir una en curso). */
  async function empezarConSesion(t: TipoSolicitudPublico) {
    if (!(await confirmar({ titulo: `¿Iniciar una solicitud de ${t.nombre}?`, texto: `Se hace con tu mail ${conocido}.`, boton: 'Sí, empezar' }))) return;
    setTipo(t);
    setCodigo('');
    setError('');
    try {
      const r = await api.crear(conocido, '', t.slug, false);
      if ('existentes' in r) {
        setExistentes(r.existentes);
        setPaso('existentes');
        return;
      }
      navigate('/pagar/fitosanitarios/solicitud', { replace: true });
    } catch (err) {
      // La sesión pudo vencer mientras tanto: se sigue por el camino del código.
      setConocido('');
      setEmail(conocido);
      setError((err as Error).message);
      setPaso('mail');
    }
  }

  useEffect(() => {
    api.tipos().then(setTipos, (e: Error) => setErrorTipos(e.message));
  }, []);

  async function pedirCodigo(e?: FormEvent) {
    e?.preventDefault();
    setError('');
    setOcupado(true);
    try {
      await api.pedirCodigo(email);
      setCodigo('');
      setPaso('codigo');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  async function crear(e?: FormEvent, nueva = false) {
    e?.preventDefault();
    if (!tipo) return;
    setError('');
    setOcupado(true);
    try {
      const r = await api.crear(email, codigo.trim(), tipo.slug, nueva);
      if ('existentes' in r) {
        setExistentes(r.existentes);
        setPaso('existentes');
        setOcupado(false);
        return;
      }
      navigate('/pagar/fitosanitarios/solicitud', { replace: true });
    } catch (err) {
      setError(err instanceof ErrorApi ? err.message : 'No pudimos crear la solicitud.');
      setOcupado(false);
    }
  }

  async function continuar(numero: string) {
    setOcupado(true);
    setError('');
    try {
      await api.continuar(email, codigo.trim(), numero);
      navigate('/pagar/fitosanitarios/solicitud');
    } catch (err) {
      setError(err instanceof ErrorApi ? err.message : 'No pudimos abrir la solicitud.');
      setOcupado(false);
    }
  }

  const indice = paso === 'tipo' ? 0 : 1;

  return (
    <Pagina
      volver={paso === 'tipo' ? undefined : () => setPaso(paso === 'mail' || conocido ? 'tipo' : 'mail')}
      titulo="Certificado de fitosanitarios y domisanitarios"
      bajada="Presentá la solicitud en línea. Los técnicos del área la revisan y, cuando la aprueban, te avisamos por mail para que hagas el pago."
    >
      <Pasos nombres={['Tipo de certificado', 'Tu mail', 'Requisitos', 'Revisión y pago']} actual={indice} />

      <AnimatePresence mode="wait">
        {paso === 'tipo' && (
          <motion.div key="tipo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <h2 className="mb-1 text-xl font-medium text-foreground">¿Qué querés habilitar?</h2>
            <p className="mb-5 text-muted-foreground">Cada tipo pide sus propios datos y documentos. Tené a mano los archivos en PDF, JPG o PNG.</p>
            {errorTipos && <Aviso>{errorTipos}</Aviso>}
            {!tipos && !errorTipos && <Cargando />}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {tipos?.map((t) => (
                <TarjetaTipo
                  key={t.slug}
                  tipo={t}
                  elegir={() => {
                    if (conocido) return void empezarConSesion(t);
                    setTipo(t);
                    setPaso('mail');
                  }}
                />
              ))}
            </div>
            <AvisoEnlace />
            <section className="mt-10 flex flex-col gap-3 rounded-2xl border border-primary/40 bg-card p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div>
                <h2 className="font-medium text-foreground">¿Ya tenés certificados o tenés solicitudes en trámite?</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {conocido
                    ? <>Estás con el mail <strong className="text-foreground">{conocido}</strong>. Seguí tus solicitudes, descargá tus certificados o renovalos.</>
                    : 'Entrá con tu mail: te mandamos un código y vas a ver tus solicitudes para seguirlas, y tus certificados para descargarlos o renovarlos.'}
                </p>
              </div>
              <Button asChild size="lg" className="rounded-lg">
                <Link to="/pagar/fitosanitarios/mis-certificados">{conocido ? 'Ver mis trámites' : 'Entrar con mi mail'} <ArrowRight className="size-4" /></Link>
              </Button>
            </section>
          </motion.div>
        )}

        {paso === 'mail' && tipo && (
          <Tarjeta k="mail">
            <Kicker>{tipo.nombre}</Kicker>
            <h2 className="mt-1 text-xl font-medium text-foreground">¿A qué mail te avisamos?</h2>
            <p className="mt-1 text-muted-foreground">
              No hace falta crear una cuenta. Te mandamos un código para confirmar que el mail es tuyo; ahí te van a llegar las novedades y el enlace para seguir la solicitud.
            </p>
            <form className="mt-6 flex max-w-2xl flex-col gap-3 sm:flex-row sm:items-end" onSubmit={pedirCodigo}>
              <div className="flex-1">
                <FloatingInput label="Mail" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} labelClassName="bg-card" className={inputClase} />
              </div>
              <Button type="submit" size="lg" className="h-12 rounded-lg px-6" disabled={ocupado}>
                Enviar código
              </Button>
            </form>
            {error && <div className="mt-4"><Aviso>{error}</Aviso></div>}
            <Button variant="link" className="mt-4 px-0 text-primary" onClick={() => setPaso('tipo')}>
              Elegir otro tipo
            </Button>
          </Tarjeta>
        )}

        {paso === 'codigo' && tipo && (
          <Tarjeta k="codigo">
            <span className="mb-4 flex size-12 items-center justify-center rounded-full bg-secondary text-primary">
              <MailCheck className="size-6" />
            </span>
            <h2 className="text-xl font-medium text-foreground">Revisá tu mail</h2>
            <p className="mt-1 text-muted-foreground">
              Te mandamos un código de 6 números a <strong className="text-foreground">{email}</strong>. Vence en 15 minutos. Si no lo ves, buscá en spam.
            </p>
            <form className="mt-6 flex max-w-2xl flex-col gap-3 sm:flex-row sm:items-end" onSubmit={crear}>
              <div className="flex-1">
                <FloatingInput
                  label="Código"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))}
                  labelClassName="bg-card"
                  className={cn(inputClase, 'tracking-[0.4em]')}
                />
              </div>
              <Button type="submit" size="lg" className="h-12 rounded-lg px-6" disabled={ocupado || codigo.length !== 6}>
                Verificar y empezar
              </Button>
            </form>
            {error && <div className="mt-4"><Aviso>{error}</Aviso></div>}
            <div className="mt-4 flex flex-wrap gap-x-4">
              <Button variant="link" className="px-0 text-primary" onClick={() => pedirCodigo()} disabled={ocupado}>
                Mandar otro código
              </Button>
              <Button variant="link" className="px-0 text-primary" onClick={() => setPaso('mail')}>
                Cambiar el mail
              </Button>
            </div>
          </Tarjeta>
        )}

        {paso === 'existentes' && tipo && (
          <Tarjeta k="existentes">
            <Kicker>Mail verificado</Kicker>
            <h2 className="mt-1 text-xl font-medium text-foreground">
              {existentes.length === 1 ? 'Ya tenés una solicitud en curso' : `Ya tenés ${existentes.length} solicitudes en curso`}
            </h2>
            <p className="mt-1 text-muted-foreground">
              Antes de empezar otra, fijate si es alguna de estas. Podés seguirla desde donde la dejaste.
            </p>
            <ul className="mt-5 flex flex-col gap-3">
              {existentes.map((x) => (
                <li key={x.numero} className="flex flex-col gap-3 rounded-xl border border-border p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-medium text-foreground">{x.tipoNombre}</p>
                    <p className="text-sm text-muted-foreground">
                      {x.numero} · {etiquetasEstado[x.estado]} · {fechaHora(x.actualizadaEn)}
                    </p>
                  </div>
                  <Button className="rounded-lg" disabled={ocupado} onClick={() => continuar(x.numero)}>
                    Continuar <ArrowRight className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
            {error && <div className="mt-4"><Aviso>{error}</Aviso></div>}
            <div className="mt-6 border-t border-border pt-4">
              <p className="text-sm text-muted-foreground">¿Es un trámite distinto? Podés iniciar una solicitud nueva de «{tipo.nombre}».</p>
              <Button variant="outline" className="mt-3 rounded-lg" disabled={ocupado} onClick={() => crear(undefined, true)}>
                Iniciar una solicitud nueva
              </Button>
            </div>
          </Tarjeta>
        )}
      </AnimatePresence>
    </Pagina>
  );
}
