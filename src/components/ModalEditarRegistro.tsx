import React, { useState } from 'react';
import { X, Save, Lock } from 'lucide-react';
import type { Venta, Gasto } from '../types';
import { actualizarVenta, actualizarGasto } from '../lib/supabase';

const METODOS: { value: string; label: string }[] = [
  { value: 'efectivo', label: 'Efectivo' },
  { value: 'yappy', label: 'Yappy' },
  { value: 'transferencia', label: 'Transferencia' },
  { value: 'abono', label: 'Abono' },
  { value: 'contra_entrega', label: 'Contra entrega' },
];

const CATEGORIAS_GASTO = [
  'Mercancía e Inventario',
  'Alquiler y Local',
  'Servicios Básicos',
  'Transporte y Envíos',
  'Publicidad y Marketing',
  'Nómina y Sueldos',
  'Mantenimiento',
  'Otros Gastos',
];

const inputCls =
  'w-full bg-[#1A1816] text-white px-3 py-2.5 rounded-xl border border-[#38332B] focus:outline-none focus:border-[#C59A4D] disabled:opacity-50';
const labelCls = 'font-extrabold text-[#E6C687] block mb-1 text-xs';

const dinero = (n: number) => `$${(Number(n) || 0).toFixed(2)}`;

interface Props {
  venta?: Venta | null;
  gasto?: Gasto | null;
  /** Dueño o administrador: puede cambiar montos. El trabajador solo corrige datos escritos. */
  puedeCambiarMontos: boolean;
  onClose: () => void;
  onVentaGuardada?: (antes: Venta, despues: Venta, cambios: string[]) => void;
  onGastoGuardado?: (antes: Gasto, despues: Gasto, cambios: string[]) => void;
}

/** Ventana para corregir una venta/abono o un gasto que se escribió mal. */
export const ModalEditarRegistro: React.FC<Props> = ({
  venta,
  gasto,
  puedeCambiarMontos,
  onClose,
  onVentaGuardada,
  onGastoGuardado,
}) => {
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Venta
  const [cliente, setCliente] = useState(venta?.cliente_nombre || '');
  const [telefono, setTelefono] = useState(venta?.cliente_telefono || '');
  const [metodo, setMetodo] = useState(venta?.metodo_pago || 'efectivo');
  const [total, setTotal] = useState(String(venta ? Number(venta.total) || 0 : ''));
  const [abonado, setAbonado] = useState(
    String(venta ? (venta.monto_abonado !== undefined ? Number(venta.monto_abonado) : Number(venta.total)) || 0 : '')
  );
  const [notaVenta, setNotaVenta] = useState(venta?.descripcion || venta?.notas || '');
  const tieneSaldo =
    !!venta && ((Number(venta.saldo_pendiente) || 0) > 0 || venta.metodo_pago === 'abono' || venta.metodo_pago === 'contra_entrega' || venta.tipo === 'abono');

  // Gasto
  const [concepto, setConcepto] = useState(gasto?.concepto || '');
  const [monto, setMonto] = useState(String(gasto ? Number(gasto.monto) || 0 : ''));
  const [categoria, setCategoria] = useState(gasto?.categoria || 'Mercancía e Inventario');
  const [notaGasto, setNotaGasto] = useState(gasto?.notas || '');

  const totalNum = Number(total) || 0;
  const abonadoNum = tieneSaldo ? Number(abonado) || 0 : totalNum;
  const saldo = Math.max(0, totalNum - abonadoNum);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (venta) {
      if (!cliente.trim()) return setError('Escribe el nombre del cliente.');
      if (totalNum < 0 || abonadoNum < 0) return setError('Los montos no pueden ser negativos.');
      if (abonadoNum > totalNum) return setError('Lo pagado no puede ser mayor que el total.');

      const cambios: string[] = [];
      const antesTel = venta.cliente_telefono || '';
      const antesNota = venta.descripcion || venta.notas || '';
      const antesAbonado = venta.monto_abonado !== undefined ? Number(venta.monto_abonado) : Number(venta.total);
      if (cliente.trim() !== venta.cliente_nombre) cambios.push(`cliente "${venta.cliente_nombre}" → "${cliente.trim()}"`);
      if (telefono.trim() !== antesTel) cambios.push(`teléfono "${antesTel || '—'}" → "${telefono.trim() || '—'}"`);
      if (metodo !== venta.metodo_pago) cambios.push(`pago ${venta.metodo_pago} → ${metodo}`);
      if (totalNum !== Number(venta.total)) cambios.push(`total ${dinero(venta.total)} → ${dinero(totalNum)}`);
      if (tieneSaldo && abonadoNum !== antesAbonado) cambios.push(`pagado ${dinero(antesAbonado)} → ${dinero(abonadoNum)}`);
      if (notaVenta.trim() !== antesNota.trim()) cambios.push('nota corregida');
      if (cambios.length === 0) return onClose();

      setGuardando(true);
      const res = await actualizarVenta(venta.id || venta.codigo, {
        cliente_nombre: cliente,
        cliente_telefono: telefono,
        metodo_pago: metodo,
        total: totalNum,
        monto_abonado: abonadoNum,
        notas: notaVenta,
      });
      setGuardando(false);
      if (!res.success || !res.data) return setError(res.error || 'No se pudo guardar.');
      onVentaGuardada?.(venta, res.data, cambios);
      return;
    }

    if (gasto) {
      const montoNum = Number(monto) || 0;
      if (!concepto.trim()) return setError('Escribe el concepto del gasto.');
      if (montoNum <= 0) return setError('El monto debe ser mayor que $0.');
      const cambios: string[] = [];
      if (concepto.trim() !== gasto.concepto) cambios.push(`concepto "${gasto.concepto}" → "${concepto.trim()}"`);
      if (montoNum !== Number(gasto.monto)) cambios.push(`monto ${dinero(gasto.monto)} → ${dinero(montoNum)}`);
      if (categoria !== gasto.categoria) cambios.push(`categoría ${gasto.categoria} → ${categoria}`);
      if (notaGasto.trim() !== (gasto.notas || '').trim()) cambios.push('nota corregida');
      if (cambios.length === 0) return onClose();

      setGuardando(true);
      const res = await actualizarGasto(gasto.id!, { concepto, monto: montoNum, categoria, notas: notaGasto });
      setGuardando(false);
      if (!res.success || !res.data) return setError(res.error || 'No se pudo guardar.');
      onGastoGuardado?.(gasto, res.data, cambios);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => !guardando && onClose()}
    >
      <form
        onSubmit={guardar}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-[#141210] border border-[#38332B] rounded-t-3xl sm:rounded-3xl shadow-2xl text-sm"
      >
        <div className="sticky top-0 bg-[#141210] flex items-center justify-between px-5 py-4 border-b border-[#26221E]">
          <div>
            <h3 className="font-black text-white text-base">
              ✏️ {venta ? `Corregir venta #${venta.codigo}` : 'Corregir gasto'}
            </h3>
            <p className="text-[11px] text-[#A69F93] mt-0.5">
              Arregla lo que se escribió mal. El cambio queda guardado en el historial.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={guardando}
            className="p-2 rounded-xl text-[#A69F93] hover:text-white hover:bg-[#1E1B18] cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {venta && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Cliente</label>
                  <input className={inputCls} value={cliente} onChange={(e) => setCliente(e.target.value)} autoFocus />
                </div>
                <div>
                  <label className={labelCls}>Teléfono</label>
                  <input className={inputCls} value={telefono} onChange={(e) => setTelefono(e.target.value)} inputMode="tel" />
                </div>
              </div>

              <div>
                <label className={labelCls}>Método de pago</label>
                <select className={inputCls} value={metodo} onChange={(e) => setMetodo(e.target.value)}>
                  {METODOS.concat(METODOS.some((m) => m.value === venta.metodo_pago) ? [] : [{ value: venta.metodo_pago, label: venta.metodo_pago }]).map((m) => (
                    <option key={m.value} value={m.value} className="bg-[#1A1816] text-white">
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className={`grid gap-3 ${tieneSaldo ? 'grid-cols-2' : 'grid-cols-1'}`}>
                <div>
                  <label className={labelCls}>Total de la venta ($)</label>
                  <input
                    className={inputCls}
                    type="number"
                    step="0.01"
                    min="0"
                    inputMode="decimal"
                    value={total}
                    onChange={(e) => setTotal(e.target.value)}
                    disabled={!puedeCambiarMontos}
                  />
                </div>
                {tieneSaldo && (
                  <div>
                    <label className={labelCls}>Ya pagó ($)</label>
                    <input
                      className={inputCls}
                      type="number"
                      step="0.01"
                      min="0"
                      inputMode="decimal"
                      value={abonado}
                      onChange={(e) => setAbonado(e.target.value)}
                      disabled={!puedeCambiarMontos}
                    />
                  </div>
                )}
              </div>
              {tieneSaldo && (
                <p className="text-xs text-[#A69F93]">
                  Le queda por pagar: <span className="font-black text-amber-300">{dinero(saldo)}</span>
                </p>
              )}
              {!puedeCambiarMontos && (
                <p className="text-[11px] text-[#A69F93] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" /> Los montos solo los puede cambiar el dueño o el administrador.
                </p>
              )}

              <div>
                <label className={labelCls}>Nota / descripción</label>
                <textarea className={inputCls} rows={3} value={notaVenta} onChange={(e) => setNotaVenta(e.target.value)} />
              </div>

              <p className="text-[11px] text-[#A69F93]">
                Los artículos de la venta no se cambian aquí (el inventario ya se descontó). Si se vendió otro producto, elimina la
                venta y regístrala de nuevo.
              </p>
            </>
          )}

          {gasto && (
            <>
              <div>
                <label className={labelCls}>Concepto</label>
                <input className={inputCls} value={concepto} onChange={(e) => setConcepto(e.target.value)} autoFocus />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Monto ($)</label>
                  <input
                    className={inputCls}
                    type="number"
                    step="0.01"
                    min="0"
                    inputMode="decimal"
                    value={monto}
                    onChange={(e) => setMonto(e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelCls}>Categoría</label>
                  <select className={inputCls} value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                    {CATEGORIAS_GASTO.concat(CATEGORIAS_GASTO.includes(gasto.categoria) ? [] : [gasto.categoria]).map((c) => (
                      <option key={c} value={c} className="bg-[#1A1816] text-white">
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className={labelCls}>Nota</label>
                <textarea className={inputCls} rows={3} value={notaGasto} onChange={(e) => setNotaGasto(e.target.value)} />
              </div>
            </>
          )}

          {error && (
            <div className="px-3 py-2 rounded-xl bg-rose-950/50 border border-rose-900/60 text-rose-300 text-xs font-bold">{error}</div>
          )}
        </div>

        <div className="sticky bottom-0 bg-[#141210] flex gap-2 px-5 py-4 border-t border-[#26221E]">
          <button
            type="button"
            onClick={onClose}
            disabled={guardando}
            className="flex-1 py-2.5 rounded-xl border border-[#38332B] text-[#A69F93] font-bold hover:text-white cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="flex-1 py-2.5 rounded-xl bg-[#C59A4D] hover:bg-[#D4AA5E] text-[#141312] font-black inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {guardando ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>
      </form>
    </div>
  );
};
