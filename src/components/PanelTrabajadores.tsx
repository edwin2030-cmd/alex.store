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
  metodo?: string;
  saldo?: number;
  items?: { nombre: string; cantidad: number; precio: number; extra?: string }[];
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
                  onClick={() => setElegido(r.trabajador.id)}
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

      {/* ===== Lo que hizo cada trabajador, día por día ===== */}
      {actual && (
        <div className={tarjeta}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-lg font-black text-white">📋 Lo que hizo {actual.nombre}</h3>
              <p className="text-xs text-[#8C8375]">Elige el día: sus ventas, abonos y todo lo demás que hizo ese día.</p>
            </div>
            <select
              value={actual.id}
              onChange={(e) => setElegido(e.target.value)}
              className="rounded-xl border border-[#2D2822] bg-[#1C1A17] px-3 py-2 text-sm font-bold text-white focus:outline-none focus:border-[#C59A4D]"
            >
              {trabajadores.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre}
                </option>
              ))}
            </select>
          </div>
          <DiaTrabajador nombre={actual.nombre} ventas={ventas} movimientos={movimientos} />
        </div>
      )}

      {/* ===== Equipo ===== */}
      <div className={tarjeta}>
        <h3 className="text-lg font-black text-white">👥 Equipo</h3>
        <p className="text-xs text-[#8C8375] mb-4">
          Cada trabajador entra con la cuenta de trabajador + su nombre + <strong>su código personal</strong>. El código se
          guarda cifrado: nadie lo puede ver, solo cambiarlo aquí. Tras 5 códigos incorrectos se bloquea 10 minutos.
          Pueden entrar aunque la caja esté cerrada, pero <strong>no pueden registrar ventas, abonos ni cobros</strong> hasta que abras la caja.
          Cada trabajador ve <strong>solo lo suyo</strong> en su sección <strong>Mi día</strong>.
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

// ============================================================================
// Día de un trabajador: qué ventas hizo ese día (con lo que vendió), qué abonos
// registró o cobró y todo lo demás. Lo usa el dueño (eligiendo trabajador) y el
// propio trabajador en "Mi día" (solo ve lo suyo).
// ============================================================================

const ACCIONES_COBRO = /cobr[oó] saldo/i;
const ACCIONES_REPETIDAS = /registr[oó] venta manual/i; // ya sale en la lista de ventas

const moverDia = (dia: string, n: number) => {
  const d = new Date(dia + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

const horaPanama = (f: string) =>
  new Date(f).toLocaleTimeString('es-PA', { timeZone: 'America/Panama', hour: '2-digit', minute: '2-digit' });

const nombreDia = (dia: string) => {
  const hoy = diaPanama(new Date());
  if (dia === hoy) return 'Hoy';
  if (dia === moverDia(hoy, -1)) return 'Ayer';
  return new Date(dia + 'T12:00:00').toLocaleDateString('es-PA', { weekday: 'long', day: 'numeric', month: 'long' });
};

const VentaDelDia: React.FC<{ v: VentaTrabajador }> = ({ v }) => (
  <div className="rounded-2xl border border-[#26221E] bg-black/20 px-3.5 py-3">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="text-sm font-bold text-white">
          {v.esAbono ? '🤝' : '🛒'} {v.codigo ? '#' + v.codigo + ' · ' : ''}
          {v.cliente || 'Cliente'}
        </div>
        <div className="text-[11px] text-[#8C8375]">
          {horaPanama(v.fecha)}
          {v.metodo ? ' · ' + v.metodo : ''}
        </div>
      </div>
      <div className="text-right shrink-0">
        <div className="font-mono text-sm font-black text-[#C59A4D]">{dinero(v.total)}</div>
        {v.esAbono && (
          <div className="text-[10px] font-bold text-amber-300">
            abonó {dinero(v.cobrado)}
            {(v.saldo || 0) > 0 ? ` · debe ${dinero(v.saldo || 0)}` : ' · pagado'}
          </div>
        )}
      </div>
    </div>
    {v.items && v.items.length > 0 ? (
      <ul className="mt-2 space-y-0.5 border-t border-[#26221E] pt-2">
        {v.items.map((it, i) => (
          <li key={i} className="flex justify-between gap-2 text-[12px] text-[#CFC6B8]">
            <span className="min-w-0 break-words">
              {it.cantidad}× {it.nombre}
              {it.extra ? <span className="text-[#8C8375]"> ({it.extra})</span> : null}
            </span>
            <span className="font-mono text-[#8C8375] shrink-0">{dinero(it.precio * it.cantidad)}</span>
          </li>
        ))}
      </ul>
    ) : v.detalle ? (
      <p className="mt-2 border-t border-[#26221E] pt-2 text-[12px] text-[#CFC6B8] break-words">{v.detalle}</p>
    ) : null}
  </div>
);

export const DiaTrabajador: React.FC<{
  nombre: string;
  ventas: VentaTrabajador[];
  movimientos: MovimientoTrabajador[];
}> = ({ nombre, ventas, movimientos }) => {
  const hoy = diaPanama(new Date());
  const [dia, setDia] = useState(hoy);

  const suyas = useMemo(() => ventas.filter((v) => esDe(v.vendedor, nombre)), [ventas, nombre]);
  const susMovs = useMemo(() => movimientos.filter((m) => esDe(m.usuario, nombre)), [movimientos, nombre]);

  // Últimos días en que hizo algo (para saltar rápido)
  const diasConActividad = useMemo(() => {
    const cuenta = new Map<string, number>();
    suyas.forEach((v) => {
      const d = diaPanama(v.fecha);
      cuenta.set(d, (cuenta.get(d) || 0) + 1);
    });
    susMovs.forEach((m) => {
      const d = diaPanama(m.fecha);
      if (!cuenta.has(d)) cuenta.set(d, 0);
    });
    return [...cuenta.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 10);
  }, [suyas, susMovs]);

  const ventasDia = suyas
    .filter((v) => diaPanama(v.fecha) === dia)
    .sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
  const normales = ventasDia.filter((v) => !v.esAbono);
  const abonos = ventasDia.filter((v) => v.esAbono);
  const movsDia = susMovs
    .filter((m) => diaPanama(m.fecha) === dia)
    .sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
  const cobros = movsDia.filter((m) => ACCIONES_COBRO.test(m.accion));
  const otros = movsDia.filter((m) => !ACCIONES_COBRO.test(m.accion) && !ACCIONES_REPETIDAS.test(m.accion));

  const total = ventasDia.reduce((a, v) => a + v.total, 0);
  const cobrado = ventasDia.reduce((a, v) => a + v.cobrado, 0);
  const prendas = ventasDia.reduce((a, v) => a + (v.items || []).reduce((s, it) => s + (it.cantidad || 0), 0), 0);

  const boton =
    'rounded-xl border border-[#2D2822] bg-[#1C1A17] px-3 py-2 text-sm font-black text-[#C59A4D] hover:bg-[#26221E] disabled:opacity-40';
  const titulo = 'text-[11px] font-black uppercase tracking-wider text-[#8C8375] mb-2';

  return (
    <div className="space-y-4">
      {/* Elegir día */}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={boton} onClick={() => setDia(moverDia(dia, -1))} aria-label="Día anterior">
          ◀
        </button>
        <input
          type="date"
          value={dia}
          max={hoy}
          onChange={(e) => e.target.value && setDia(e.target.value)}
          className="rounded-xl border border-[#2D2822] bg-[#1C1A17] px-3 py-2 text-sm font-bold text-white focus:outline-none focus:border-[#C59A4D] [color-scheme:dark]"
        />
        <button
          type="button"
          className={boton}
          disabled={dia >= hoy}
          onClick={() => setDia(moverDia(dia, 1))}
          aria-label="Día siguiente"
        >
          ▶
        </button>
        {dia !== hoy && (
          <button type="button" className={boton} onClick={() => setDia(hoy)}>
            Hoy
          </button>
        )}
        <span className="text-sm font-black capitalize text-white">{nombreDia(dia)}</span>
      </div>

      {diasConActividad.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <span className="self-center text-[10px] font-bold uppercase text-[#6E685F]">Días con actividad:</span>
          {diasConActividad.map(([d, n]) => (
            <button
              key={d}
              type="button"
              onClick={() => setDia(d)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                d === dia
                  ? 'border-[#C59A4D] bg-[#C59A4D] text-[#141312]'
                  : 'border-[#2D2822] text-[#A69F93] hover:text-white'
              }`}
            >
              {new Date(d + 'T12:00:00').toLocaleDateString('es-PA', { day: 'numeric', month: 'short' })}
              {n > 0 ? ` · ${n}` : ''}
            </button>
          ))}
        </div>
      )}

      {/* Resumen del día */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          ['Ventas', String(normales.length)],
          ['Abonos', String(abonos.length + cobros.length)],
          ['Vendido', dinero(total)],
          ['Cobrado', dinero(cobrado)],
        ].map(([k, val]) => (
          <div key={k} className="rounded-2xl border border-[#26221E] bg-black/30 px-3 py-2.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-[#8C8375]">{k}</div>
            <div className="font-mono text-lg font-black text-white">{val}</div>
          </div>
        ))}
      </div>
      {prendas > 0 && <p className="text-[11px] text-[#8C8375]">{prendas} artículo{prendas === 1 ? '' : 's'} vendido{prendas === 1 ? '' : 's'} este día.</p>}

      {ventasDia.length === 0 && movsDia.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[#2D2822] px-4 py-6 text-center text-sm text-[#8C8375]">
          {nombre} no registró nada este día.
        </p>
      ) : (
        <>
          <div>
            <h4 className={titulo}>🛒 Ventas ({normales.length})</h4>
            {normales.length === 0 ? (
              <p className="text-xs text-[#6E685F]">Sin ventas este día.</p>
            ) : (
              <div className="space-y-2">
                {normales.map((v) => (
                  <VentaDelDia key={v.id} v={v} />
                ))}
              </div>
            )}
          </div>

          <div>
            <h4 className={titulo}>🤝 Abonos ({abonos.length + cobros.length})</h4>
            {abonos.length === 0 && cobros.length === 0 ? (
              <p className="text-xs text-[#6E685F]">Sin abonos este día.</p>
            ) : (
              <div className="space-y-2">
                {abonos.map((v) => (
                  <VentaDelDia key={v.id} v={v} />
                ))}
                {cobros.map((m) => (
                  <div key={m.id} className="rounded-2xl border border-amber-500/30 bg-amber-500/5 px-3.5 py-2.5">
                    <div className="text-sm font-bold text-amber-200">💵 {m.accion}</div>
                    {m.detalle && <div className="text-[12px] text-[#CFC6B8] break-words">{m.detalle}</div>}
                    <div className="text-[10px] text-[#6E685F] mt-0.5">{horaPanama(m.fecha)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {otros.length > 0 && (
            <div>
              <h4 className={titulo}>📋 Otras cosas que hizo ({otros.length})</h4>
              <div className="space-y-1.5">
                {otros.map((m) => (
                  <div key={m.id} className="rounded-xl border border-[#26221E] bg-black/20 px-3 py-2">
                    <div className="flex justify-between gap-2">
                      <span className="text-[13px] font-bold text-white">{m.accion}</span>
                      <span className="text-[10px] text-[#6E685F] shrink-0">{horaPanama(m.fecha)}</span>
                    </div>
                    {m.detalle && <div className="text-[11px] text-[#8C8375] break-words line-clamp-2">{m.detalle}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

// "Mi día": el trabajador ve SOLO lo que él registró.
export const MiDia: React.FC<{
  nombre: string;
  cargar: () => Promise<{ ventas: VentaTrabajador[]; movimientos: MovimientoTrabajador[] }>;
}> = ({ nombre, cargar }) => {
  const [datos, setDatos] = useState<{ ventas: VentaTrabajador[]; movimientos: MovimientoTrabajador[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recargar = () => {
    setError(null);
    cargar()
      .then((d) =>
        setDatos({
          ventas: d.ventas.filter((v) => esDe(v.vendedor, nombre)),
          movimientos: d.movimientos.filter((m) => esDe(m.usuario, nombre)),
        })
      )
      .catch((e) => setError(e?.message || 'No se pudo cargar tu actividad.'));
  };

  useEffect(() => {
    recargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nombre]);

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="bg-[#13110F] rounded-3xl p-5 border border-[#26221E] shadow-md">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h3 className="text-lg font-black text-white">📅 Mi día · {nombre}</h3>
            <p className="text-xs text-[#8C8375]">Lo que tú registraste: tus ventas, tus abonos y lo demás. Solo ves lo tuyo.</p>
          </div>
          <button
            type="button"
            onClick={recargar}
            className="rounded-xl border border-[#2D2822] px-3 py-2 text-xs font-bold text-[#C59A4D] hover:bg-[#1C1A17] shrink-0"
          >
            ↻ Actualizar
          </button>
        </div>
        {error ? (
          <p className="text-sm text-rose-300">{error}</p>
        ) : !datos ? (
          <p className="text-sm text-[#8C8375]">Cargando…</p>
        ) : (
          <DiaTrabajador nombre={nombre} ventas={datos.ventas} movimientos={datos.movimientos} />
        )}
      </div>
    </div>
  );
};

export default PanelTrabajadores;
