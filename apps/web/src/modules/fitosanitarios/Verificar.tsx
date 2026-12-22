// Página pública que abre el QR del certificado: dice si es auténtico, en qué estado está hoy y muestra TODA su información.
// No pide sesión ni pago: la usan, por ejemplo, los técnicos en los controles a campo (se lee bien en el celular).
import Cargando from '@botonera/marca/Cargando';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CircleCheck, CircleX, Clock, RefreshCcw } from '@botonera/marca/iconos';
import type { VerificacionPublica } from '@botonera/shared';
import { cn } from '@/lib/utils';
import Marco from '../../components/Marco';
import { ErrorApi, fecha, verificar } from './api';
import { Kicker } from './comunes';

const estados: Record<VerificacionPublica['estado'], { titulo: string; clase: string; icono: typeof CircleCheck }> = {
  vigente: { titulo: 'Certificado vigente', clase: 'bg-ok/12 text-ok', icono: CircleCheck },
  por_comenzar: { titulo: 'Certificado todavía no vigente', clase: 'bg-aviso/12 text-aviso', icono: Clock },
  vencido: { titulo: 'Certificado vencido', clase: 'bg-destructive/10 text-destructive', icono: CircleX },
  revocado: { titulo: 'Certificado revocado', clase: 'bg-destructive/10 text-destructive', icono: CircleX },
  reemplazado: { titulo: 'Certificado reemplazado por uno más nuevo', clase: 'bg-aviso/12 text-aviso', icono: RefreshCcw },
};

function Datos({ filas }: { filas: { etiqueta: string; valor: string | null }[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {filas.filter((f) => f.valor).map((f) => (
        <div key={f.etiqueta}>
          <dt className="text-xs text-muted-foreground">{f.etiqueta}</dt>
          <dd className="mt-0.5 font-medium break-words">{f.valor}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function Verificar() {
  const { codigo = '' } = useParams();
  const [v, setV] = useState<VerificacionPublica | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setV(null);
    setError('');
    verificar(codigo).then(setV, (e) => setError(e instanceof ErrorApi && e.status === 404 ? 'No encontramos un certificado con este código.' : (e as Error).message));
  }, [codigo]);

  const e = v ? estados[v.estado] : null;
  return (
    <Marco>
      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-10">
        <Kicker>Verificación de certificado</Kicker>
        <h1 className="mt-2 mb-6 text-3xl font-medium tracking-tight text-foreground">Fitosanitarios y domisanitarios</h1>
        {!v && !error && <Cargando />}
        {error && (
          <div role="alert" className="rounded-2xl bg-destructive/8 p-5 text-destructive">
            <p className="flex items-center gap-2 font-medium"><CircleX className="size-5" /> {error}</p>
            <p className="mt-1 text-sm">Si el código viene de un papel, el certificado puede no ser auténtico.</p>
          </div>
        )}
        {v && e && (
          <div className="flex flex-col gap-4">
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
              <p className={cn('flex items-center gap-3 rounded-xl px-4 py-3 text-lg font-medium', e.clase)}>
                <e.icono className="size-6 shrink-0" /> {e.titulo}
              </p>
              {v.revocadoMotivo && <p className="mt-3 text-sm text-destructive">Motivo: {v.revocadoMotivo}</p>}
              {v.reemplazadoPor && (
                <p className="mt-3 text-sm">
                  Lo reemplaza el certificado{' '}
                  <Link to={`/pagar/fitosanitarios/verificar/${v.reemplazadoPor.codigo}`} className="font-medium text-primary hover:underline">{v.reemplazadoPor.numero}</Link>.
                </p>
              )}
              {v.reemplaza && <p className="mt-3 text-sm text-muted-foreground">Reemplaza al certificado {v.reemplaza} (mismo vencimiento).</p>}
              <div className="mt-5">
                <Datos
                  filas={[
                    { etiqueta: 'Número', valor: v.numero },
                    { etiqueta: 'Tipo', valor: v.tipoNombre },
                    { etiqueta: v.tipoNombre?.toLowerCase().startsWith('veh') ? 'Patente' : 'Objeto', valor: v.etiqueta },
                    { etiqueta: 'Vigente desde', valor: fecha(v.vigenteDesde) },
                    { etiqueta: 'Vence el', valor: fecha(v.venceEn) },
                    { etiqueta: 'Emitido el', valor: fecha(v.emitidoEn.slice(0, 10)) },
                    { etiqueta: 'VTV vence el', valor: v.vtvVenceEn ? fecha(v.vtvVenceEn) : null },
                  ]}
                />
              </div>
            </div>

            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
              <h2 className="mb-3 text-lg font-medium text-foreground">Titular</h2>
              <Datos
                filas={[
                  { etiqueta: 'Nombre o razón social', valor: v.titular },
                  { etiqueta: 'DNI o CUIT', valor: v.titularIdentificador },
                  { etiqueta: 'Domicilio', valor: v.titularDomicilio },
                ]}
              />
            </section>

            {v.secciones.map((s, i) => (
              <section key={`${s.titulo}-${i}`} className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
                <h2 className="mb-3 text-lg font-medium text-foreground">{s.titulo ?? 'Datos del trámite'}</h2>
                <Datos filas={s.filas.map((f) => ({ etiqueta: f.etiqueta, valor: f.valor }))} />
              </section>
            ))}
            <p className="text-xs text-muted-foreground">El estado se calcula al momento de la consulta.</p>
          </div>
        )}
      </main>
    </Marco>
  );
}
