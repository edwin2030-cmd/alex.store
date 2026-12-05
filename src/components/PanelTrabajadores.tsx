import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';

// ============================================================================
// Panel de Trabajadores (solo el dueño): equipo con código personal,
// ranking de quién vendió más / menos y todo lo que hizo cada uno.
// Mismo archivo en Alex Store y en Gorras de Alex; cada tienda le pasa
// sus ventas y movimientos ya convertidos con `cargar`.
// ============================================================================

export interface VentaTrabajador {
  id: string;
  fecha: string;
  vendedor: string;
  total: number;
  cobrado: number;
  cliente: string;
  codigo?: string | null;
  esAbono: boolean;
  detalle?: string;
}

export interface MovimientoTrabajador {
  id: string;
  fecha: string;
  usuario: string;
  accion: string;
  detalle?: string;
}

interface Trabajador {
  id: string;
  nombre: string;
  activo: boolean;
  creado_en: string;
}

type Periodo = 'hoy' | 'semana' | 'mes' | 'anio' | 'todo';

interface Props {
  cargar: () => Promise<{ ventas: VentaTrabajador[]; movimientos: MovimientoTrabajador[] }>;
}

const dinero = (n: number) =>
  `$${(Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const diaPanama = (f: string | Date) =>
  new Date(f).toLocaleDateString('en-CA', { timeZone: 'America/Panama' }); // AAAA-MM-DD

const fechaCorta = (f: string) =>
  new Date(f).toLocaleString('es-PA', {
    timeZone: 'America/Panama',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

// "Jason zapatillas", "Jayson", "JASON" → todos son Jason.
const sinAcentos = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const primeraPalabra = (s: string) => sinAcentos(s).split(/[^a-z0-9ñ]+/).filter(Boolean)[0] || '';
const distancia = (a: string, b: string) => {
  const m = a.length, n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
};
const esDe = (texto: string | null | undefined, nombre: string) => {
  if (!texto) return false;
  if (sinAcentos(texto) === sinAcentos(nombre)) return true;
  const a = primeraPalabra(texto), b = primeraPalabra(nombre);
  if (!a || !b) return false;
  if (a === b) return true;
  return a.length >= 4 && b.length >= 4 && distancia(a, b) <= 1;
};

const inicioPeriodo = (p: Periodo): string | null => {
  const hoy = diaPanama(new Date());
  if (p === 'todo') return null;
  if (p === 'hoy') return hoy;
  if (p === 'mes') return hoy.slice(0, 7) + '-01';
  if (p === 'anio') return hoy.slice(0, 4) + '-01-01';
  const d = new Date(hoy + 'T12:00:00');
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // lunes
  return d.toISOString().slice(0, 10);
};

export const PanelTrabajadores: React.FC<Props> = ({ cargar }) => {
  const [trabajadores, setTrabajadores] = useState<Trabajador[]>([]);
  const [ventas, setVentas] = useState<VentaTrabajador[]>([]);
  const [movimientos, setMovimientos] = useState<MovimientoTrabajador[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [elegido, setElegido] = useState<string | null>(null);
  const [verTodo, setVerTodo] = useState(false);

  // Formulario
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoCodigo, setNuevoCodigo] = useState('');
  const [editandoCodigo, setEditandoCodigo] = useState<string | null>(null);
  const [codigoEditado, setCodigoEditado] = useState('');
  const [editandoNombre, setEditandoNombre] = useState<string | null>(null);
  const [nombreEditado, setNombreEditado] = useState('');
  const [guardando, setGuardando] = useState(false);

  const recargar = async () => {
    setCargando(true);
    setError(null);
    try {
      const [{ data: lista, error: errLista }, datos] = await Promise.all([
        supabase.rpc('trabajadores_lista'),
        cargar(),
      ]);
      if (errLista) {
        throw new Error(
          errLista.code === 'PGRST202'
            ? 'Falta activar la tabla de trabajadores en la base de datos (paso pendiente de configuración).'
            : errLista.message
        );
      }
      setTrabajadores((lista || []) as Trabajador[]);
      setVentas(datos.ventas);
      setMovimientos(datos.movimientos);
    } catch (e: any) {
      setError(e?.message || 'No se pudo cargar la información de trabajadores.');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    recargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mostrarAviso = (t: string) => {
    setAviso(t);
    setTimeout(() => setAviso(null), 4000);
  };

  const guardar = async (id: string | null, nombre: string, codigo: string | null, activo: boolean) => {
    setGuardando(true);
    setError(null);
    const { error: err } = await supabase.rpc('trabajador_guardar', {
      p_id: id,
      p_nombre: nombre,
      p_codigo: codigo || null,
      p_activo: activo,
    });
    setGuardando(false);
    if (err) {
      setError(err.message);
      return false;
    }
    await recargar();
    return true;
  };

  const eliminar = async (t: Trabajador) => {
    const ok = window.confirm(
      `¿Eliminar a ${t.nombre}?

Ya no podrá entrar al panel. Sus ventas viejas se quedan guardadas, pero ya no saldrá en el ranking.

Si solo quieres que no entre (y seguir viendo lo que vendió), usa "Desactivar".`
    );
    if (!ok) return;
    setGuardando(true);
    setError(null);
    const { error: err } = await supabase.rpc('trabajador_eliminar', { p_id: t.id });
    setGuardando(false);
    if (err) {
      setError(err.message);
      return;
    }
    if (elegido === t.id) setElegido(null);
    await recargar();
    mostrarAviso(`${t.nombre} eliminado.`);
  };

  const desde = inicioPeriodo(periodo);
  const enPeriodo = (f: string) => !desde || diaPanama(f) >= desde;

  const ranking = useMemo(() => {
    const filas = trabajadores.map((t) => {
      const suyas = ventas.filter((v) => enPeriodo(v.fecha) && esDe(v.vendedor, t.nombre));
      return {
        trabajador: t,
        ventas: suyas.length,
        total: suyas.reduce((a, v) => a + v.total, 0),
        cobrado: suyas.reduce((a, v) => a + v.cobrado, 0),
        abonos: suyas.filter((v) => v.esAbono).length,
      };
    });
    return filas.sort((a, b) => b.total - a.total || b.ventas - a.ventas);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trabajadores, ventas, periodo]);

  const otrasVentas = ventas.filter(
    (v) => enPeriodo(v.fecha) && !trabajadores.some((t) => esDe(v.vendedor, t.nombre))
  );
  const maxTotal = Math.max(1, ...ranking.map((r) => r.total));
  const actual = trabajadores.find((t) => t.id === elegido) || ranking[0]?.trabajador || null;

  const actividad = useMemo(() => {
    if (!actual) return [];
    const vs = ventas
      .filter((v) => enPeriodo(v.fecha) && esDe(v.vendedor, actual.nombre))
      .map((v) => ({
        id: 'v' + v.id,
        fecha: v.fecha,
        tipo: 'venta' as const,
        titulo: `${v.esAbono ? '🤝 Abono' : '🛒 Venta'} ${v.codigo ? '#' + v.codigo + ' ' : ''}· ${v.cliente || 'Cliente'}`,
        detalle: v.detalle || '',
        monto: v.total,
      }));
    const ms = movimientos
      .filter((m) => enPeriodo(m.fecha) && esDe(m.usuario, actual.nombre))
      .map((m) => ({
        id: 'm' + m.id,
        fecha: m.fecha,
        tipo: 'mov' as const,
        titulo: m.accion,
        detalle: m.detalle || '',
        monto: null as number | null,
      }));
    return [...vs, ...ms].sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actual, ventas, movimientos, periodo]);

  const periodos: [Periodo, string][] = [
    ['hoy', 'Hoy'],
    ['semana', 'Semana'],
    ['mes', 'Mes'],
    ['anio', 'Año'],
    ['todo', 'Todo'],
  ];

  const tarjeta = 'bg-[#13110F] rounded-3xl p-5 border border-[#26221E] shadow-md';
  const input =
    'w-full bg-[#1C1A17] text-sm text-white placeholder-[#5A554D] px-3.5 py-2.5 rounded-xl border border-[#2D2822] focus:outline-none focus:border-[#C59A4D]';

  return (
    <div className="space-y-6 animate-fade-in">
      {error && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300 font-semibold">
          {error}
        </div>
      )}
      {aviso && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300 font-semibold">
          {aviso}
        </div>
      )}

      {/* ===== Ranking ===== */}
      <div className={tarjeta}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-lg font-black text-white">🏆 ¿Quién vendió más?</h3>
            <p className="text-xs text-[#8C8375]">Ventas registradas por cada trabajador (incluye abonos por su valor total).</p>
          </div>
          <div className="flex flex-wrap gap-1 rounded-xl border border-[#26221E] bg-black/30 p-1">
            {periodos.map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPeriodo(id)}
                className={`rounded-lg px-3 py-1.5 text-[11px] font-black uppercase tracking-wider ${
                  periodo === id ? 'bg-[#C59A4D] text-[#141312]' : 'text-[#A69F93] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {cargando ? (
          <p className="text-sm text-[#8C8375]">Cargando…</p>
        ) : trabajadores.length === 0 ? (
          <p className="text-sm text-[#A69F93]">
            Todavía no hay trabajadores registrados. Agrégalos abajo en <strong>Equipo</strong> con su código.
          </p>
        ) : (
          <div className="space-y-2.5">
            {ranking.map((r, i) => {
              const esPrimero = i === 0 && r.total > 0;
              const esUltimo = ranking.length > 1 && i === ranking.length - 1;
              return (
                <button
                  key={r.trabajador.id}
                  type="button"
                  onClick={() => {
                    setElegido(r.trabajador.id);
                    setVerTodo(false);
                  }}
                  className={`w-full text-left rounded-2xl border p-3.5 transition-colors ${
                    actual?.id === r.trabajador.id
                      ? 'border-[#C59A4D] bg-[#C59A4D]/10'
                      : 'border-[#26221E] bg-black/20 hover:border-[#3A342C]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#221F1B] text-sm font-black text-[#C59A4D]">
                        {i + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-black text-white truncate">{r.trabajador.nombre}</span>
                          {esPrimero && (
                            <span className="rounded-full bg-emerald-500/15 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                              🏆 MÁS VENDIÓ
                            </span>
                          )}
                          {esUltimo && (
                            <span className="rounded-full bg-rose-500/15 border border-rose-500/40 px-2 py-0.5 text-[10px] font-black text-rose-300">
                              🐢 MENOS VENDIÓ
                            </span>
                          )}
                          {!r.trabajador.activo && (
                            <span className="rounded-full bg-[#221F1B] px-2 py-0.5 text-[10px] font-bold text-[#8C8375]">
                              Desactivado
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-[#8C8375]">
                          {r.ventas} venta{r.ventas === 1 ? '' : 's'}
                          {r.abonos > 0 ? ` · ${r.abonos} abono${r.abonos === 1 ? '' : 's'}` : ''} · cobrado {dinero(r.cobrado)}
                        </span>
                      </div>
                    </div>
                    <span className="font-mono text-lg font-black text-[#C59A4D] shrink-0">{dinero(r.total)}</span>
                  </div>
                  <div className="mt-2.5 h-2 rounded-full bg-[#221F1B] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#C59A4D] to-[#E5C07B]"
                      style={{ width: `${(r.total / maxTotal) * 100}%` }}
                    />
                  </div>
                </button>
              );
            })}
            {otrasVentas.length > 0 && (
              <p className="text-[11px] text-[#7A7368] pt-1">
                Además hay {otrasVentas.length} venta{otrasVentas.length === 1 ? '' : 's'} del dueño u otros nombres (
                {dinero(otrasVentas.reduce((a, v) => a + v.total, 0))}) que no son de estos trabajadores.
              </p>
            )}
          </div>
        )}
      </div>

      {/* ===== Lo que hizo cada trabajador ===== */}
      {actual && (
        <div className={tarjeta}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-lg font-black text-white">📋 Lo que hizo {actual.nombre}</h3>
              <p className="text-xs text-[#8C8375]">
                Sus ventas, abonos, entradas al panel y cambios ({periodos.find((p) => p[0] === periodo)?.[1].toLowerCase()}).
              </p>
            </div>
            <select
              value={actual.id}
              onChange={(e) => {
                setElegido(e.target.value);
                setVerTodo(false);
              }}
              className="rounded-xl border border-[#2D2822] bg-[#1C1A17] px-3 py-2 text-sm font-bold text-white focus:outline-none focus:border-[#C59A4D]"
            >
              {trabajadores.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre}
                </option>
              ))}
            </select>
          </div>

          {actividad.length === 0 ? (
            <p className="text-sm text-[#8C8375]">No hay actividad de {actual.nombre} en este período.</p>
          ) : (
            <div className="space-y-2">
              {(verTodo ? actividad : actividad.slice(0, 40)).map((a) => (
                <div
                  key={a.id}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-[#26221E] bg-black/20 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white">{a.titulo}</div>
                    {a.detalle && <div className="text-[11px] text-[#8C8375] break-words line-clamp-2">{a.detalle}</div>}
                    <div className="text-[10px] text-[#6E685F] mt-0.5">{fechaCorta(a.fecha)}</div>
                  </div>
                  {a.monto !== null && (
                    <span className="font-mono text-sm font-black text-[#C59A4D] shrink-0">{dinero(a.monto)}</span>
                  )}
                </div>
              ))}
              {!verTodo && actividad.length > 40 && (
                <button
                  type="button"
                  onClick={() => setVerTodo(true)}
                  className="w-full rounded-xl border border-[#2D2822] py-2 text-xs font-bold text-[#C59A4D] hover:bg-[#1C1A17]"
                >
                  Ver todo ({actividad.length})
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===== Equipo ===== */}
      <div className={tarjeta}>
        <h3 className="text-lg font-black text-white">👥 Equipo</h3>
        <p className="text-xs text-[#8C8375] mb-4">
          Cada trabajador entra con la cuenta de trabajador + su nombre + <strong>su código personal</strong>. El código se
          guarda cifrado: nadie lo puede ver, solo cambiarlo aquí. Tras 5 códigos incorrectos se bloquea 10 minutos.
          Los trabajadores <strong>solo pueden entrar con la caja abierta</strong>, y si cierras la caja se les cierra la sesión.
        </p>

        <div className="space-y-2 mb-5">
          {trabajadores.map((t) => (
            <div key={t.id} className="rounded-2xl border border-[#26221E] bg-black/20 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${t.activo ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                  <span className="font-bold text-white">{t.nombre}</span>
                  <span className="text-[10px] text-[#7A7368]">{t.activo ? 'Activo' : 'Desactivado'}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={guardando}
                    onClick={() => {
                      setEditandoCodigo(editandoCodigo === t.id ? null : t.id);
                      setCodigoEditado('');
                    }}
                    className="rounded-lg border border-[#2D2822] px-2.5 py-1 text-[11px] font-bold text-[#C59A4D] hover:bg-[#1C1A17]"
                  >
                    🔑 Cambiar código
                  </button>
                  <button
                    type="button"
                    disabled={guardando}
                    onClick={() => {
                      setEditandoNombre(editandoNombre === t.id ? null : t.id);
                      setNombreEditado(t.nombre);
                    }}
                    className="rounded-lg border border-[#2D2822] px-2.5 py-1 text-[11px] font-bold text-[#A69F93] hover:bg-[#1C1A17]"
                  >
                    ✏️ Cambiar nombre
                  </button>
                  <button
                    type="button"
                    disabled={guardando}
                    onClick={async () => {
                      if (await guardar(t.id, t.nombre, null, !t.activo))
                        mostrarAviso(`${t.nombre} ${t.activo ? 'desactivado: ya no puede entrar' : 'activado'}.`);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                      t.activo
                        ? 'border-rose-500/40 text-rose-300 hover:bg-rose-500/10'
                        : 'border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10'
                    }`}
                  >
                    {t.activo ? 'Desactivar' : 'Activar'}
                  </button>
                  <button
                    type="button"
                    disabled={guardando}
                    onClick={() => eliminar(t)}
                    className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500/20"
                  >
                    🗑️ Eliminar
                  </button>
                </div>
              </div>
              {editandoNombre === t.id && (
                <form
                  className="mt-2.5 flex flex-col sm:flex-row gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const n = nombreEditado.trim();
                    if (n.length < 2) {
                      setError('Escribe el nombre del trabajador.');
                      return;
                    }
                    if (await guardar(t.id, n, null, t.activo)) {
                      setEditandoNombre(null);
                      mostrarAviso(`Nombre cambiado a ${n}. Desde ahora entra con ese nombre.`);
                    }
                  }}
                >
                  <input
                    type="text"
                    value={nombreEditado}
                    onChange={(e) => setNombreEditado(e.target.value)}
                    placeholder="Nombre nuevo"
                    className={input}
                  />
                  <button
                    type="submit"
                    disabled={guardando}
                    className="rounded-xl bg-[#C59A4D] px-4 py-2.5 text-xs font-black uppercase text-[#141312] hover:brightness-110 disabled:opacity-60"
                  >
                    Guardar
                  </button>
                </form>
              )}
              {editandoCodigo === t.id && (
                <form
                  className="mt-2.5 flex flex-col sm:flex-row gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (codigoEditado.trim().length < 4) {
                      setError('El código debe tener al menos 4 caracteres.');
                      return;
                    }
                    if (await guardar(t.id, t.nombre, codigoEditado.trim(), t.activo)) {
                      setEditandoCodigo(null);
                      setCodigoEditado('');
                      mostrarAviso(`Código de ${t.nombre} cambiado.`);
                    }
                  }}
                >
                  <input
                    type="text"
                    autoComplete="off"
                    value={codigoEditado}
                    onChange={(e) => setCodigoEditado(e.target.value)}
                    placeholder={`Nuevo código para ${t.nombre}`}
                    className={input}
                  />
                  <button
                    type="submit"
                    disabled={guardando}
                    className="rounded-xl bg-[#C59A4D] px-4 py-2.5 text-xs font-black uppercase text-[#141312] hover:brightness-110 disabled:opacity-60"
                  >
                    Guardar
                  </button>
                </form>
              )}
            </div>
          ))}
        </div>

        <form
          className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const n = nuevoNombre.trim();
            if (n.length < 2) {
              setError('Escribe el nombre del trabajador.');
              return;
            }
            if (nuevoCodigo.trim().length < 4) {
              setError('El código debe tener al menos 4 caracteres.');
              return;
            }
            if (await guardar(null, n, nuevoCodigo.trim(), true)) {
              setNuevoNombre('');
              setNuevoCodigo('');
              mostrarAviso(`${n} agregado. Ya puede entrar con su nombre y su código.`);
            }
          }}
        >
          <input
            type="text"
            value={nuevoNombre}
            onChange={(e) => setNuevoNombre(e.target.value)}
            placeholder="Nombre (ej: Jason)"
            className={input}
          />
          <input
            type="text"
            autoComplete="off"
            value={nuevoCodigo}
            onChange={(e) => setNuevoCodigo(e.target.value)}
            placeholder="Su código (mín. 4)"
            className={input}
          />
          <button
            type="submit"
            disabled={guardando}
            className="rounded-xl bg-[#C59A4D] px-4 py-2.5 text-xs font-black uppercase text-[#141312] hover:brightness-110 disabled:opacity-60"
          >
            + Agregar
          </button>
        </form>
      </div>
    </div>
  );
};

export default PanelTrabajadores;
