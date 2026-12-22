import React from 'react';
import { Categoria } from '../types';

interface Props {
  categorias: Categoria[];
  countsPorCategoria: Record<string, number>;
  fotoPorCategoria: Record<string, string>;
  totalCount: number;
  categoriaSeleccionada: string | null;
  onSelectCategoria: (id: string | null) => void;
}

// Bloque grande y llamativo con una tarjeta con foto por categoría (va arriba del catálogo).
export const CategoriasDestacadas: React.FC<Props> = ({
  categorias,
  countsPorCategoria,
  fotoPorCategoria,
  totalCount,
  categoriaSeleccionada,
  onSelectCategoria,
}) => (
  <section
    className="relative mx-3 sm:mx-6 lg:mx-8 mb-5 sm:mb-7 rounded-3xl overflow-hidden p-3.5 sm:p-6 bg-[#141312] shadow-xl shadow-black/20"
    aria-label="Categorías"
  >
    <div className="pointer-events-none absolute -top-20 -right-16 w-64 h-64 rounded-full bg-[#C59A4D]/30 blur-3xl" />
    <div className="pointer-events-none absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-[#C59A4D]/15 blur-3xl" />
    <div className="relative mb-3.5 sm:mb-5 px-0.5">
      <p className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E6C687] text-[#141312] text-[10px] sm:text-xs font-black uppercase tracking-[0.15em] shadow-sm">
        <span className="animate-bounce">👇</span> Busca por categoría
      </p>
      <h2 className="mt-1.5 text-xl sm:text-3xl font-black text-white leading-tight">¿Qué estás buscando?</h2>
      <p className="text-[11px] sm:text-sm font-semibold text-white/75">Toca una categoría para ver solo esos productos.</p>
    </div>

    <div className="relative grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-4">
      <button
        onClick={() => onSelectCategoria(null)}
        className={`relative aspect-[4/3] rounded-2xl border-2 flex flex-col items-center justify-center text-center p-2 transition-all active:scale-95 cursor-pointer touch-manipulation bg-gradient-to-br from-[#E6C687] to-[#C59A4D] ${
          categoriaSeleccionada === null ? 'border-white shadow-lg shadow-[#C59A4D]/40' : 'border-transparent hover:border-white'
        }`}
      >
        <span className="text-3xl sm:text-4xl">🛍️</span>
        <span className="mt-1 text-sm sm:text-lg font-black uppercase text-[#141312]">Ver todo</span>
        <span className="mt-1 px-2.5 py-0.5 rounded-full bg-[#141312] text-[#E6C687] text-[10px] sm:text-xs font-black">
          {totalCount} productos
        </span>
      </button>

      {categorias.map((cat) => {
        const activa = categoriaSeleccionada === cat.id;
        const foto = fotoPorCategoria[cat.id];
        return (
          <button
            key={cat.id}
            onClick={() => onSelectCategoria(cat.id)}
            className={`group relative aspect-[4/3] rounded-2xl overflow-hidden border-2 text-left transition-all active:scale-95 cursor-pointer touch-manipulation bg-[#2A2724] ${
              activa ? 'border-[#E6C687] shadow-lg shadow-[#C59A4D]/40' : 'border-white/10 hover:border-[#E6C687]'
            }`}
          >
            {foto && (
              <img
                src={foto}
                alt=""
                loading="lazy"
                className="absolute inset-0 w-full h-full object-cover bg-white transition-transform duration-500 group-hover:scale-110"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-2 sm:p-3">
              <span className="block text-[12px] sm:text-base font-black leading-tight text-white drop-shadow line-clamp-2 break-words">
                {cat.nombre}
              </span>
              <span className="mt-1 inline-flex items-center px-2 py-0.5 rounded-full bg-[#E6C687] text-[#141312] text-[10px] sm:text-[11px] font-black">
                {countsPorCategoria[cat.id] ?? 0} · Ver →
              </span>
            </div>
          </button>
        );
      })}
    </div>
  </section>
);
