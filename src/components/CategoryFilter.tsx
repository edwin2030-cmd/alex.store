import React, { useEffect, useRef, useState } from 'react';
import { Categoria } from '../types';

interface CategoryFilterProps {
  categorias: Categoria[];
  categoriaSeleccionada: string | null;
  onSelectCategoria: (id: string | null) => void;
  countsPorCategoria: Record<string, number>;
  fotoPorCategoria?: Record<string, string>;
  totalCount: number;
}

export const CategoryFilter: React.FC<CategoryFilterProps> = ({
  categorias,
  categoriaSeleccionada,
  onSelectCategoria,
  countsPorCategoria,
  fotoPorCategoria = {},
  totalCount,
}) => {
  // La categoría elegida se centra sola en la barra
  const fila = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const f = fila.current;
    const el = f?.querySelector<HTMLElement>(`[data-cat="${categoriaSeleccionada ?? 'todos'}"]`);
    if (f && el) f.scrollTo({ left: el.offsetLeft - f.clientWidth / 2 + el.clientWidth / 2, behavior: 'smooth' });
  }, [categoriaSeleccionada]);

  // Se pega justo debajo del encabezado (en celular es más alto porque lleva el buscador)
  const [altoHeader, setAltoHeader] = useState(64);
  useEffect(() => {
    const header = document.querySelector('header');
    if (!header) return;
    const medir = () => setAltoHeader(header.getBoundingClientRect().height);
    medir();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(medir) : null;
    ro?.observe(header);
    window.addEventListener('resize', medir);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', medir);
    };
  }, []);

  return (
    // Barra pegada arriba al bajar: así siempre se ven las categorías
    <div style={{ top: altoHeader }} className="sticky z-30 mb-3 sm:mb-5 px-3 sm:px-6 lg:px-8 pt-5 pb-1 bg-[#FAF8F5]/95 backdrop-blur-md border-b border-[#EAE5DC] shadow-[0_6px_12px_-10px_rgba(0,0,0,0.25)]">
      <p className="text-[10px] font-black uppercase tracking-[0.15em] text-[#A07C3B] mb-1">Categorías · desliza →</p>
      <div ref={fila} className="relative flex items-center gap-2 sm:gap-2.5 overflow-x-auto pb-2 pt-0.5 no-scrollbar touch-pan-x -mx-3 px-3 sm:mx-0 sm:px-0 scroll-smooth">
        {/* "TODOS" button */}
        <button
          data-cat="todos"
          onClick={() => onSelectCategoria(null)}
          className={`px-3.5 sm:px-5 py-2 sm:py-2.5 min-h-[38px] rounded-full text-[11px] sm:text-xs font-black tracking-wider uppercase whitespace-nowrap transition-all shadow-xs cursor-pointer shrink-0 active:scale-95 touch-manipulation ${
            categoriaSeleccionada === null
              ? 'bg-[#141312] text-white shadow-md'
              : 'bg-white border border-[#C59A4D]/60 hover:bg-[#F3EBDD] text-[#2A2724]'
          }`}
        >
          TODOS ({totalCount})
        </button>

        {/* Dynamic categories */}
        {categorias.map((cat) => {
          const isSelected = categoriaSeleccionada === cat.id;
          const count = countsPorCategoria[cat.id] ?? 0;
          const foto = fotoPorCategoria[cat.id];

          return (
            <button
              key={cat.id}
              data-cat={cat.id}
              onClick={() => onSelectCategoria(cat.id)}
              className={`${foto ? 'pl-1 sm:pl-1.5' : 'pl-3.5 sm:pl-5'} pr-3.5 sm:pr-5 py-1 sm:py-1.5 min-h-[38px] rounded-full text-[11px] sm:text-xs font-bold tracking-wider uppercase whitespace-nowrap transition-all shadow-xs flex items-center gap-1.5 sm:gap-2 cursor-pointer shrink-0 active:scale-95 touch-manipulation ${
                isSelected
                  ? 'bg-[#141312] text-white shadow-md'
                  : 'bg-white border border-[#C59A4D]/60 hover:bg-[#F3EBDD] text-[#2A2724]'
              }`}
            >
              {foto && (
                <img
                  src={foto}
                  alt=""
                  loading="lazy"
                  className="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover bg-white shrink-0 ring-1 ring-black/5"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                />
              )}
              <span>{cat.nombre}</span>
              <span
                className={`text-[10px] sm:text-[11px] font-black px-1.5 py-0.2 rounded-full ${
                  isSelected ? 'bg-white/20 text-white' : 'text-[#7A7368]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
