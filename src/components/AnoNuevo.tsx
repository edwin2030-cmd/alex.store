import React, { useMemo } from 'react';

// Decoración de Año Nuevo (31 dic – 15 ene, ver src/lib/navidad.ts).
// Todo es CSS liviano: no bloquea clics y se apaga con "reducir movimiento".

const DORADOS = ['#E6C77A', '#C59A4D', '#F7E3A8', '#D9D9D9', '#B88A2E', '#FFF4D6'];

// ---------- Confeti dorado y plateado que cae por la página ----------
export const Confeti: React.FC<{ cantidad?: number }> = ({ cantidad = 34 }) => {
  const piezas = useMemo(() => {
    const n = typeof window !== 'undefined' && window.innerWidth < 640 ? Math.ceil(cantidad * 0.5) : cantidad;
    return Array.from({ length: n }, (_, i) => ({
      id: i,
      left: Math.round(Math.random() * 100),
      ancho: 4 + Math.round(Math.random() * 4),
      alto: 7 + Math.round(Math.random() * 7),
      color: DORADOS[i % DORADOS.length],
      duracion: 10 + Math.random() * 9,
      retraso: -Math.random() * 18,
      deriva: Math.round(Math.random() * 80 - 40),
      giro: Math.round(360 + Math.random() * 540) * (Math.random() < 0.5 ? -1 : 1),
      redondo: i % 4 === 0,
    }));
  }, [cantidad]);

  return (
    <div className="confeti-capa" aria-hidden="true">
      {piezas.map((p) => (
        <span
          key={p.id}
          className="confeti-pieza"
          style={{
            left: `${p.left}%`,
            width: p.redondo ? p.ancho + 1 : p.ancho,
            height: p.redondo ? p.ancho + 1 : p.alto,
            borderRadius: p.redondo ? '9999px' : '1.5px',
            background: p.color,
            animationDuration: `${p.duracion}s`,
            animationDelay: `${p.retraso}s`,
            ['--deriva' as string]: `${p.deriva}px`,
            ['--giro' as string]: `${p.giro}deg`,
          } as React.CSSProperties}
        />
      ))}
    </div>
  );
};

// ---------- Fuegos artificiales (para el banner) ----------
const FUEGOS = [
  { left: '78%', top: '26%', tam: 150, color: '#E6C77A', retraso: '0s' },
  { left: '90%', top: '62%', tam: 110, color: '#F4F1EA', retraso: '1.1s' },
  { left: '64%', top: '70%', tam: 96, color: '#C59A4D', retraso: '2.2s' },
  { left: '55%', top: '18%', tam: 80, color: '#FFE7A3', retraso: '3.0s' },
];

export const FuegosArtificiales: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`fuegos ${className}`} aria-hidden="true">
    {FUEGOS.map((f, i) => (
      <div
        key={i}
        className="fuego"
        style={{ left: f.left, top: f.top, width: f.tam, height: f.tam, animationDelay: f.retraso, ['--fuego' as string]: f.color } as React.CSSProperties}
      >
        {Array.from({ length: 14 }, (_, k) => (
          <span key={k} className="fuego-rayo" style={{ transform: `rotate(${k * (360 / 14)}deg)`, animationDelay: f.retraso }} />
        ))}
      </div>
    ))}
  </div>
);

// ---------- Guirnalda brillante bajo el encabezado ----------
export const GuirnaldaAnoNuevo: React.FC = () => (
  <div className="guirnalda-ano" aria-hidden="true">
    <div className="guirnalda-ano-brillo" />
    {Array.from({ length: 26 }, (_, i) => (
      <span
        key={i}
        className={`guirnalda-ano-estrella ${i % 2 ? 'gae-chica' : ''}`}
        style={{ left: `${(i + 0.5) * (100 / 26)}%`, animationDelay: `${(i % 6) * 0.45}s` } as React.CSSProperties}
      />
    ))}
  </div>
);
