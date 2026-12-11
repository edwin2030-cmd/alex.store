import { createClient } from '@supabase/supabase-js';
import { CATEGORIAS_INICIALES } from '../data/initialData';
import { firmarComprobantes } from './comprobantes';
import { Categoria, Producto, Pedido, Venta, Gasto, UsuarioPanel, RolUsuario, EstadoPedido, MovimientoTrabajador, RegistroCaja } from '../types';

export const SUPABASE_URL = "https://unvqhdetppbtpkanaklo.supabase.co";
export const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVudnFoZGV0cHBidHBrYW5ha2xvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQwOTIxMjMsImV4cCI6MjEwOTY2ODEyM30.-Rhu1skC6gk6h2VmK1co-iuyubtgEJl3X4KzE6w0u_g";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ==========================================
// CATEGORÍAS
// ==========================================
export async function getCategorias(): Promise<Categoria[]> {
  try {
    const { data, error } = await supabase
      .from('categorias')
      .select('*')
      .order('creado_en', { ascending: true });

    if (error || !data || data.length === 0) {
      return CATEGORIAS_INICIALES;
    }

    // Orden elegido en el panel (columna orden); si falta, el orden en que se crearon.
    return ordenarCategorias(
      data.map((item) => ({
        ...item,
        activa: item.activa ?? item.activo ?? true,
      }))
    );
  } catch (err) {
    console.warn("Fallo cargando categorías de Supabase:", err);
    return CATEGORIAS_INICIALES;
  }
}

export function ordenarCategorias<T extends { orden?: number | null }>(lista: T[]): T[] {
  return lista
    .map((c, i) => ({ c, i }))
    .sort((a, b) => {
      const oa = typeof a.c.orden === 'number' ? a.c.orden : 9999;
      const ob = typeof b.c.orden === 'number' ? b.c.orden : 9999;
      return oa !== ob ? oa - ob : a.i - b.i;
    })
    .map((x) => x.c);
}

// Guarda el nuevo orden de las categorías (lista de ids en el orden deseado).
export async function guardarOrdenCategorias(ids: string[]): Promise<{ success: boolean; error?: string }> {
  try {
    const resultados = await Promise.all(
      ids.map((id, i) => supabase.from('categorias').update({ orden: (i + 1) * 10 }).eq('id', id).select('id'))
    );
    const fallo = resultados.find((r) => r.error || !r.data || r.data.length === 0);
    if (fallo) {
      return { success: false, error: fallo.error?.message || 'Supabase no guardó el orden (revisa tu sesión).' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al guardar el orden' };
  }
}

// "Lo más vendido": puesto de cada producto dentro de su categoría (1 = el que más se vende).
// Viene de la función mas_vendidos() de Supabase, que solo da el puesto, no cuántas unidades.
export async function getMasVendidos(): Promise<Record<string, number>> {
  try {
    const { data, error } = await supabase.rpc('mas_vendidos');
    if (error || !Array.isArray(data)) return {};
    const mapa: Record<string, number> = {};
    data.forEach((r: any) => {
      if (r?.producto_id) mapa[r.producto_id] = Number(r.puesto) || 99;
    });
    return mapa;
  } catch {
    return {};
  }
}

// Guarda el orden de los productos de una categoría (lista de ids en el orden deseado).
export async function guardarOrdenProductos(ids: string[]): Promise<{ success: boolean; error?: string }> {
  try {
    const resultados = await Promise.all(
      ids.map((id, i) => supabase.from('productos').update({ orden: (i + 1) * 10 }).eq('id', id).select('id'))
    );
    const fallo = resultados.find((r) => r.error || !r.data || r.data.length === 0);
    if (fallo) {
      return { success: false, error: fallo.error?.message || 'Supabase no guardó el orden (revisa tu sesión).' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al guardar el orden' };
  }
}

// Fija o quita un producto de "Lo más vendido" de su categoría.
export async function marcarDestacado(id: string, destacado: boolean): Promise<{ success: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.from('productos').update({ destacado }).eq('id', id).select('id');
    if (error || !data || data.length === 0) {
      return { success: false, error: error?.message || 'Supabase no guardó el cambio (revisa tu sesión).' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al guardar' };
  }
}

// Pone un producto en promoción: el precio pasa a ser el de oferta y se guarda el normal en precio_antes.
// Al llegar oferta_hasta, Supabase (tarea programada) devuelve solo el precio normal.
export async function ponerPromocion(
  prod: { id: string; precio: number; precio_antes?: number | null },
  precioOferta: number,
  hasta: string | null
): Promise<{ success: boolean; error?: string }> {
  try {
    const normal = prod.precio_antes && prod.precio_antes > 0 ? prod.precio_antes : prod.precio;
    if (!(precioOferta > 0) || precioOferta >= normal) {
      return { success: false, error: `El precio de promoción debe ser menor que el normal ($${Number(normal).toFixed(2)}).` };
    }
    const { data, error } = await supabase
      .from('productos')
      .update({ precio: precioOferta, precio_antes: normal, oferta_hasta: hasta })
      .eq('id', prod.id)
      .select('id');
    if (error || !data || data.length === 0) {
      return { success: false, error: error?.message || 'Supabase no guardó la promoción (revisa tu sesión).' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al guardar la promoción' };
  }
}

// Quita la promoción y devuelve el precio normal.
export async function quitarPromocion(prod: { id: string; precio: number; precio_antes?: number | null }): Promise<{ success: boolean; error?: string }> {
  try {
    const normal = prod.precio_antes && prod.precio_antes > 0 ? prod.precio_antes : prod.precio;
    const { data, error } = await supabase
      .from('productos')
      .update({ precio: normal, precio_antes: null, oferta_hasta: null })
      .eq('id', prod.id)
      .select('id');
    if (error || !data || data.length === 0) {
      return { success: false, error: error?.message || 'Supabase no quitó la promoción (revisa tu sesión).' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al quitar la promoción' };
  }
}

// Orden de los productos dentro de una categoría: primero el orden del panel, luego los más nuevos.
// Entrega inmediata primero, luego por pedido / sin indicar, y los agotados al final
export const rangoEntrega = (e?: string | null) => (e === 'inmediata' ? 0 : e === 'agotado' ? 2 : 1);

export function compararOrdenProducto(a: { orden?: number | null; creado_en?: string; entrega?: string | null }, b: { orden?: number | null; creado_en?: string; entrega?: string | null }): number {
  const ea = rangoEntrega(a.entrega);
  const eb = rangoEntrega(b.entrega);
  if (ea !== eb) return ea - eb;
  const oa = typeof a.orden === 'number' ? a.orden : 1e9;
  const ob = typeof b.orden === 'number' ? b.orden : 1e9;
  if (oa !== ob) return oa - ob;
  return String(b.creado_en || '').localeCompare(String(a.creado_en || ''));
}

export async function crearCategoria(cat: {
  nombre: string;
  descripcion?: string;
  imagen_url?: string;
  activa: boolean;
}): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('categorias')
      .insert([
        {
          nombre: cat.nombre,
          descripcion: cat.descripcion || null,
          imagen_url: cat.imagen_url || null,
          activa: cat.activa,
          activo: cat.activa,
        }
      ])
      .select();

    if (error) throw error;
    return { success: true, data: data?.[0] };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al crear categoría' };
  }
}

export async function actualizarCategoria(
  id: string,
  cat: {
    nombre: string;
    descripcion?: string;
    imagen_url?: string;
    activa: boolean;
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from('categorias')
      .update({
        nombre: cat.nombre,
        descripcion: cat.descripcion || null,
        imagen_url: cat.imagen_url || null,
        activa: cat.activa,
        activo: cat.activa,
      })
      .eq('id', id);

    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ==========================================
// AYUDA PARA BORRAR: revisa la respuesta real de Supabase
// ==========================================

// Sin sesión, Supabase no deja borrar pero tampoco da error; por eso se revisa antes de borrar.
async function exigirSesionParaBorrar(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    if (!data?.session) {
      return 'Tu sesión del panel venció. Cierra sesión, vuelve a entrar e inténtalo de nuevo. No se borró nada.';
    }
    return null;
  } catch {
    return 'No se pudo comprobar la sesión con Supabase. No se borró nada.';
  }
}

// Devuelve el mensaje de error de un borrado. Ignora tablas antiguas que ya no existen y
// los id guardados solo en este navegador (sin formato uuid no pueden estar en Supabase).
function errorDeBorrado(res: any): string | null {
  const e = res?.error;
  if (!e) return null;
  const code = String(e.code || '');
  const msg = String(e.message || '');
  if (code === 'PGRST205' || code === '42P01' || /could not find the table|does not exist/i.test(msg)) return null;
  if (code === '22P02') return null;
  return msg || 'Supabase rechazó el borrado.';
}

// Junta los errores de varios borrados en un solo mensaje (null si todo salió bien).
function primerErrorDeBorrado(...resultados: any[]): string | null {
  for (const r of resultados) {
    const e = errorDeBorrado(r);
    if (e) return e;
  }
  return null;
}

export async function eliminarCategoria(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const sinSesion = await exigirSesionParaBorrar();
    if (sinSesion) return { success: false, error: sinSesion };

    const { error } = await supabase
      .from('categorias')
      .delete()
      .eq('id', id);

    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ==========================================
// PRODUCTOS & INVENTARIO
// ==========================================
// Entrega automática según el stock (categorías que usan "entrega", ej. taquillos):
// si tiene tallas con existencia → Entrega inmediata; si no hay (agotado o sin tallas) → Por pedido especial.
// Los productos sin tallas cargadas cuentan como pedido (el 10 de relleno no es stock real).
export function aplicarEntregaAutomatica<T extends { categoria_id?: string | null; entrega?: string | null; tallas?: string[]; stock?: number }>(lista: T[]): T[] {
  const cats = new Set(lista.filter((p) => p.entrega && p.categoria_id).map((p) => p.categoria_id as string));
  return lista.map((p) => {
    if (!p.categoria_id || !cats.has(p.categoria_id)) return p;
    const hayStock = (p.tallas?.length ?? 0) > 0 && (Number(p.stock) || 0) > 0;
    return { ...p, entrega: hayStock ? 'inmediata' : 'pedido' };
  });
}

export async function getProductos(): Promise<Producto[]> {
  try {
    const [prodRes, invRes, detRes] = await Promise.all([
      supabase.from('productos').select('*').order('creado_en', { ascending: false }),
      supabase.from('inventario').select('*'),
      Promise.resolve(supabase.from('detalles_productos').select('*')).catch(() => ({ data: null, error: null } as any)),
    ]);

    if (prodRes.error || !prodRes.data) {
      return [];
    }

    const stockMap: Record<string, { cantidad: number; stock_minimo: number }> = {};
    if (invRes.data && Array.isArray(invRes.data)) {
      invRes.data.forEach((inv: any) => {
        stockMap[inv.producto_id] = {
          cantidad: inv.cantidad,
          stock_minimo: inv.stock_minimo ?? 5,
        };
      });
    }

    const detallesMap: Record<string, { tallas?: string[]; colores?: string[]; tallas_stock?: Record<string, number> }> = {};
    if (detRes && (detRes as any).data && Array.isArray((detRes as any).data)) {
      (detRes as any).data.forEach((d: any) => {
        detallesMap[d.producto_id] = {
          tallas: d.tallas || [],
          colores: d.colores || [],
          tallas_stock: d.tallas_stock && typeof d.tallas_stock === 'object' ? d.tallas_stock : undefined,
        };
      });
    }

    const lista: Producto[] = prodRes.data.map((p: any) => {
      const det = detallesMap[p.id];

      // 1. Extraer de metadatos persistidos en descripcion (máxima fidelidad garantizada en Supabase para todos los navegadores)
      let tallas_stock: Record<string, number> = {};
      let cleanDescripcion = p.descripcion || '';
      if (typeof cleanDescripcion === 'string') {
        const metaMatch = cleanDescripcion.match(/<!--ALEX_TALLAS_STOCK:([\s\S]*?)-->/);
        if (metaMatch && metaMatch[1]) {
          try {
            const parsedMeta = JSON.parse(metaMatch[1]);
            if (parsedMeta && typeof parsedMeta === 'object' && Object.keys(parsedMeta).length > 0) {
              tallas_stock = { ...parsedMeta };
            }
          } catch {}
        }
        cleanDescripcion = cleanDescripcion.replace(/<!--ALEX_TALLAS_STOCK:[\s\S]*?-->/g, '').trim();
      }

      // Extraer tipo ('producto' | 'arreglo')
      let tipo: 'producto' | 'arreglo' = (p as any).tipo === 'arreglo' ? 'arreglo' : 'producto';
      if (typeof cleanDescripcion === 'string') {
        const tipoMatch = cleanDescripcion.match(/<!--ALEX_TIPO:(producto|arreglo)-->/);
        if (tipoMatch && tipoMatch[1]) {
          tipo = tipoMatch[1] as 'producto' | 'arreglo';
        }
        cleanDescripcion = cleanDescripcion.replace(/<!--ALEX_TIPO:[\s\S]*?-->/g, '').trim();
      }

      // 2. Extraer de columna nativa si existe y no vino en descripción
      if (Object.keys(tallas_stock).length === 0 && p.tallas_stock && typeof p.tallas_stock === 'object' && Object.keys(p.tallas_stock).length > 0) {
        tallas_stock = { ...p.tallas_stock };
      }

      // 3. Extraer de detalles_productos si existe
      if (Object.keys(tallas_stock).length === 0 && det?.tallas_stock && typeof det.tallas_stock === 'object' && Object.keys(det.tallas_stock).length > 0) {
        tallas_stock = { ...det.tallas_stock };
      }

      // 4. Extraer de variantes si existen
      if (Object.keys(tallas_stock).length === 0 && Array.isArray(p.variantes) && p.variantes.length > 0) {
        p.variantes.forEach((v: any) => {
          const tName = v.opciones?.Talla || v.opciones?.talla || (v.titulo ? v.titulo.replace(/^Talla:\s*/i, '').trim() : '');
          if (tName) {
            tallas_stock[tName] = Number(v.stock) || 0;
          }
        });
      }

      // 5. Respaldo de seguridad en caché local
      if (Object.keys(tallas_stock).length === 0) {
        try {
          const cached = localStorage.getItem('alexstore_tallas_stock_' + p.id);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (parsed && typeof parsed === 'object') {
              tallas_stock = parsed;
            }
          }
        } catch {}
      }

      // Sincronizar en caché local para acceso offline instantáneo
      if (Object.keys(tallas_stock).length > 0) {
        try {
          localStorage.setItem('alexstore_tallas_stock_' + p.id, JSON.stringify(tallas_stock));
        } catch {}
      }

      // Parsear tallas robustamente respetando las eliminaciones del usuario y preservando conteos exactos
      let parsedTallas: string[] = [];
      if (Array.isArray(p.tallas) && p.tallas.length > 0) {
        // La columna p.tallas manda como fuente de la verdad
        parsedTallas = p.tallas.map((x: any) => String(x).trim()).filter(Boolean);
      } else if (typeof p.tallas === 'string' && p.tallas.trim()) {
        const raw = p.tallas.replace(/^\{|\}$|^\[|\]$/g, '');
        parsedTallas = raw.split(/[,;\s]+/).map((s: string) => s.trim().replace(/^"|"$/g, '')).filter(Boolean);
      } else if (det?.tallas && Array.isArray(det.tallas) && det.tallas.length > 0) {
        parsedTallas = det.tallas.map((x: any) => String(x).trim()).filter(Boolean);
      } else if (Object.keys(tallas_stock).length > 0) {
        parsedTallas = Object.keys(tallas_stock).map(String);
      } else if (p.atributos && Array.isArray(p.atributos)) {
        const tallaAttr = p.atributos.find((a: any) => /talla|tallas|size|calzado|numero|número/i.test(a?.nombre || ''));
        if (tallaAttr && Array.isArray(tallaAttr.valores)) {
          parsedTallas = tallaAttr.valores.map((x: any) => String(x).trim()).filter(Boolean);
        }
      }

      const tallas = parsedTallas;
      const colores = (Array.isArray(p.colores) && p.colores.length > 0) ? p.colores.map(String) : (det?.colores || []);

      // Sincronizar tallas_stock: mantener exactamente las cantidades contadas y descartar tallas eliminadas
      if (tallas.length > 0) {
        const cleanStock: Record<string, number> = {};
        const baseStock = stockMap[p.id]?.cantidad ?? p.stock ?? 0;
        const defaultPerTalla = Math.max(0, Math.floor(baseStock / tallas.length));
        tallas.forEach((t: string) => {
          cleanStock[t] = tallas_stock[t] !== undefined ? Number(tallas_stock[t]) : defaultPerTalla;
        });
        tallas_stock = cleanStock;
      } else {
        tallas_stock = {};
      }

      const sumTallas = tallas.length > 0 && Object.keys(tallas_stock).length > 0
        ? Object.values(tallas_stock).reduce((acc, q) => acc + (Number(q) || 0), 0)
        : undefined;

      return {
        ...p,
        tipo,
        descripcion: cleanDescripcion || null,
        tallas,
        colores,
        tallas_stock,
        activo: p.activo ?? true,
        tiene_variantes: Boolean(p.tiene_variantes || tallas.length > 0 || colores.length > 0),
        atributos: p.atributos || [],
        variantes: p.variantes || [],
        sku: p.sku || '',
        costo: p.costo || 0,
        stock: sumTallas !== undefined ? sumTallas : (stockMap[p.id]?.cantidad ?? (p.stock || 0)),
        stock_minimo: stockMap[p.id]?.stock_minimo ?? (p.stock_minimo || 5),
        precio_antes: p.precio_antes != null ? Number(p.precio_antes) : null,
        oferta_hasta: p.oferta_hasta || null,
      };
    });
    return aplicarEntregaAutomatica(lista);
  } catch (err) {
    console.warn("Fallo cargando productos de Supabase:", err);
    return [];
  }
}

export async function crearProducto(
  producto: {
    id?: string;
    nombre: string;
    descripcion?: string;
    tipo?: 'producto' | 'arreglo';
    precio: number;
    costo?: number;
    categoria_id?: string;
    imagen_url?: string;
    imagenes?: string[];
    activo: boolean;
    sku?: string;
    tallas?: string[];
    colores?: string[];
    tallas_stock?: Record<string, number>;
    tiene_variantes?: boolean;
    atributos?: any[];
    variantes?: any[];
    entrega?: 'inmediata' | 'pedido' | 'agotado' | null;
  },
  cantidadInicial = 10,
  stockMinimo = 5
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const prodId = producto.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `prod_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);
    
    const tipo = producto.tipo || 'producto';

    // Cálculo de tallas y variantes con stock individual por talla
    const tallas = producto.tallas || (producto.tallas_stock ? Object.keys(producto.tallas_stock) : []);
    const tallasStock = producto.tallas_stock || {};
    let finalStock = cantidadInicial;
    if (tallasStock && Object.keys(tallasStock).length > 0) {
      finalStock = Object.values(tallasStock).reduce((acc, v) => acc + (Number(v) || 0), 0);
    }

    let variantesToSave = producto.variantes || [];
    if (variantesToSave.length === 0 && tallas.length > 0) {
      variantesToSave = tallas.map((t) => ({
        id: `var_${t.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
        titulo: `Talla: ${t}`,
        opciones: { Talla: t },
        stock: Number(tallasStock[t] ?? finalStock),
        activo: true,
      }));
    }

    let cleanDesc = (producto.descripcion || '')
      .replace(/<!--ALEX_TALLAS_STOCK:[\s\S]*?-->/g, '')
      .replace(/<!--ALEX_TIPO:[\s\S]*?-->/g, '')
      .trim();
    let finalDescripcion = cleanDesc;
    if (tipo === 'arreglo') {
      finalDescripcion = finalDescripcion ? `${finalDescripcion}\n<!--ALEX_TIPO:arreglo-->` : `<!--ALEX_TIPO:arreglo-->`;
    }
    if (tallasStock && Object.keys(tallasStock).length > 0) {
      finalDescripcion = finalDescripcion ? `${finalDescripcion}\n<!--ALEX_TALLAS_STOCK:${JSON.stringify(tallasStock)}-->` : `<!--ALEX_TALLAS_STOCK:${JSON.stringify(tallasStock)}-->`;
    }

    const insertPayload: any = {
      id: prodId,
      nombre: producto.nombre.trim(),
      tipo,
      descripcion: finalDescripcion || null,
      precio: tipo === 'arreglo' ? 0 : (Number(producto.precio) || 0),
      costo: Number(producto.costo) || 0,
      categoria_id: producto.categoria_id && producto.categoria_id.trim() ? producto.categoria_id.trim() : null,
      imagen_url: producto.imagen_url || (producto.imagenes && producto.imagenes[0]) || null,
      imagenes: producto.imagenes || [],
      activo: producto.activo ?? true,
      sku: producto.sku || null,
      stock: tipo === 'arreglo' ? 999 : finalStock,
      tallas: tipo === 'arreglo' ? [] : tallas,
      colores: producto.colores || [],
      tallas_stock: tipo === 'arreglo' ? {} : tallasStock,
      tiene_variantes: tipo === 'arreglo' ? false : Boolean(producto.tiene_variantes || tallas.length > 0 || (producto.colores && producto.colores.length > 0)),
      atributos: tipo === 'arreglo' ? [] : (producto.atributos || []),
      variantes: tipo === 'arreglo' ? [] : variantesToSave,
      entrega: producto.entrega || null,
    };

    // Resilient insert con eliminación automática de columnas no existentes en la BD
    const optionalCols = ['tipo', 'costo', 'sku', 'tallas', 'colores', 'tallas_stock', 'atributos', 'variantes', 'tiene_variantes', 'imagenes', 'stock', 'entrega'];
    let res = await supabase.from('productos').insert([insertPayload]).select();
    
    // Si la BD reporta que alguna columna opcional no existe, eliminarla y reintentar
    let attempts = 0;
    while (res.error && res.error.message && attempts < 10) {
      attempts++;
      const msg = res.error.message.toLowerCase();
      let stripped = false;
      for (const col of optionalCols) {
        if (insertPayload[col] !== undefined && (msg.includes(col.toLowerCase()) || msg.includes(`"${col.toLowerCase()}"`))) {
          delete insertPayload[col];
          stripped = true;
          break;
        }
      }
      if (!stripped && (msg.includes('foreign key') || msg.includes('categoria_id'))) {
        if (insertPayload.categoria_id !== null) {
          insertPayload.categoria_id = null;
          stripped = true;
        }
      }
      if (stripped) {
        res = await supabase.from('productos').insert([insertPayload]).select();
      } else {
        break;
      }
    }

    if (res.error || !res.data || res.data.length === 0) {
      throw res.error || new Error('No se pudo crear el producto');
    }

    const nuevoProd = res.data[0];

    // 2. Guardar en la tabla detalles_productos para persistencia en SQL
    try {
      await supabase.from('detalles_productos').upsert([
        {
          producto_id: nuevoProd.id,
          tallas: tallas,
          colores: producto.colores || [],
          actualizado_en: new Date().toISOString(),
        }
      ]);
    } catch (detErr) {
      console.warn("Aviso al guardar en detalles_productos:", detErr);
    }

    // 3. Insertar o actualizar inventario asociado
    try {
      await supabase.from('inventario').upsert([
        {
          producto_id: nuevoProd.id,
          cantidad: finalStock,
          stock_minimo: stockMinimo,
          actualizado_en: new Date().toISOString(),
        }
      ], { onConflict: 'producto_id' });
    } catch (invErr) {
      console.warn("Aviso al crear inventario asociado:", invErr);
    }

    return { success: true, data: { ...nuevoProd, tallas, colores: producto.colores, tallas_stock: tallasStock, stock: finalStock } };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al registrar producto' };
  }
}

export async function actualizarProducto(
  id: string,
  producto: {
    nombre: string;
    descripcion?: string;
    tipo?: 'producto' | 'arreglo';
    precio: number;
    costo?: number;
    categoria_id?: string;
    imagen_url?: string;
    imagenes?: string[];
    activo: boolean;
    sku?: string;
    tallas?: string[];
    colores?: string[];
    tallas_stock?: Record<string, number>;
    tiene_variantes?: boolean;
    atributos?: any[];
    variantes?: any[];
    entrega?: 'inmediata' | 'pedido' | 'agotado' | null;
  },
  stock?: number,
  stockMinimo?: number
): Promise<{ success: boolean; error?: string }> {
  try {
    const tipo = producto.tipo || 'producto';

    // Tallas que el usuario quiere guardar (respetando eliminaciones)
    const tallas = Array.isArray(producto.tallas)
      ? producto.tallas.map(String).map((s) => s.trim()).filter(Boolean)
      : (producto.tallas_stock ? Object.keys(producto.tallas_stock).map(String) : []);

    // Sincronizar tallasStock para preservar conteos exactos solo de las tallas que no fueron eliminadas
    const tallasStock: Record<string, number> = {};
    if (producto.tallas_stock && typeof producto.tallas_stock === 'object') {
      tallas.forEach((t) => {
        tallasStock[t] = producto.tallas_stock![t] !== undefined ? Number(producto.tallas_stock![t]) : 0;
      });
    }

    let finalStock = stock;
    if (tallasStock && Object.keys(tallasStock).length > 0) {
      finalStock = Object.values(tallasStock).reduce((acc, v) => acc + (Number(v) || 0), 0);
    }

    let variantesToSave = producto.variantes || [];
    if (variantesToSave.length === 0 && tallas.length > 0) {
      variantesToSave = tallas.map((t) => ({
        id: `var_${t.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
        titulo: `Talla: ${t}`,
        opciones: { Talla: t },
        stock: Number(tallasStock[t] ?? finalStock ?? 0),
        activo: true,
      }));
    }

    // Actualizar caché local sin las tallas eliminadas
    try {
      localStorage.setItem('alexstore_tallas_stock_' + id, JSON.stringify(tallasStock));
    } catch {}

    let cleanDesc = (producto.descripcion || '')
      .replace(/<!--ALEX_TALLAS_STOCK:[\s\S]*?-->/g, '')
      .replace(/<!--ALEX_TIPO:[\s\S]*?-->/g, '')
      .trim();
    let finalDescripcion = cleanDesc;
    if (tipo === 'arreglo') {
      finalDescripcion = finalDescripcion ? `${finalDescripcion}\n<!--ALEX_TIPO:arreglo-->` : `<!--ALEX_TIPO:arreglo-->`;
    }
    if (tallasStock && Object.keys(tallasStock).length > 0) {
      finalDescripcion = cleanDesc ? `${cleanDesc}\n<!--ALEX_TALLAS_STOCK:${JSON.stringify(tallasStock)}-->` : `<!--ALEX_TALLAS_STOCK:${JSON.stringify(tallasStock)}-->`;
    }

    const updatePayload: Record<string, any> = {
      nombre: producto.nombre.trim(),
      tipo,
      descripcion: finalDescripcion || null,
      precio: tipo === 'arreglo' ? 0 : (Number(producto.precio) || 0),
      costo: Number(producto.costo) || 0,
      categoria_id: producto.categoria_id && producto.categoria_id.trim() ? producto.categoria_id.trim() : null,
      imagen_url: producto.imagen_url || (producto.imagenes && producto.imagenes[0]) || null,
      imagenes: producto.imagenes || [],
      activo: producto.activo,
      sku: producto.sku || null,
      stock: tipo === 'arreglo' ? 999 : finalStock,
      tallas: tipo === 'arreglo' ? [] : tallas,
      colores: producto.colores || [],
      tallas_stock: tipo === 'arreglo' ? {} : tallasStock,
      tiene_variantes: tipo === 'arreglo' ? false : Boolean(producto.tiene_variantes || tallas.length > 0 || (producto.colores && producto.colores.length > 0)),
      atributos: tipo === 'arreglo' ? [] : (producto.atributos || []),
      variantes: tipo === 'arreglo' ? [] : variantesToSave,
      entrega: producto.entrega || null,
    };

    const updateRes = await safeUpdateProducto(id, updatePayload);
    if (!updateRes.success) throw updateRes.error;

    // Sincronizar en la tabla detalles_productos
    try {
      await supabase.from('detalles_productos').upsert([
        {
          producto_id: id,
          tallas: tallas,
          colores: producto.colores || [],
          tallas_stock: tallasStock,
        }
      ], { onConflict: 'producto_id' });
    } catch (detErr) {
      try {
        await supabase.from('detalles_productos').upsert([
          {
            producto_id: id,
            tallas: tallas,
            colores: producto.colores || [],
          }
        ], { onConflict: 'producto_id' });
      } catch {}
    }

    if (finalStock !== undefined) {
      await actualizarStockRapido(id, finalStock, stockMinimo);
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al actualizar producto' };
  }
}

/**
 * Función ultra-resiliente para actualizar productos en Supabase.
 * Detecta y descarta automáticamente columnas no existentes en la BD
 * garantizando que la descripción con los metadatos de tallas_stock y el stock SIEMPRE se guarden.
 */
export async function safeUpdateProducto(
  productoId: string,
  payload: Record<string, any>
): Promise<{ success: boolean; data?: any; error?: any }> {
  const currentPayload: Record<string, any> = { ...payload };

  // Evitar columnas problemáticas conocidas que rompen el UPDATE en tablas Supabase estándar
  delete currentPayload.actualizado_en;
  delete currentPayload.created_at;
  delete currentPayload.updated_at;

  const potentialOptionalCols = [
    'tipo',
    'tallas_stock',
    'variantes',
    'tiene_variantes',
    'tallas',
    'colores',
    'atributos',
    'sku',
    'costo',
    'stock',
    'imagenes',
    'categoria_id',
    'entrega',
  ];

  let res = await supabase.from('productos').update(currentPayload).eq('id', productoId);

  let attempts = 0;
  while (res.error && attempts < 12) {
    attempts++;
    const errMsg = (res.error.message || '').toLowerCase();
    console.warn(`[safeUpdateProducto] Reintento ${attempts} para ${productoId}: ${errMsg}`);

    let stripped = false;
    for (const col of potentialOptionalCols) {
      if (
        currentPayload[col] !== undefined &&
        (errMsg.includes(col.toLowerCase()) || errMsg.includes(`"${col.toLowerCase()}"`))
      ) {
        delete currentPayload[col];
        stripped = true;
        break;
      }
    }

    if (!stripped) {
      if (currentPayload.tallas_stock !== undefined) {
        delete currentPayload.tallas_stock;
        stripped = true;
      } else if (currentPayload.variantes !== undefined) {
        delete currentPayload.variantes;
        stripped = true;
      } else if (currentPayload.tiene_variantes !== undefined) {
        delete currentPayload.tiene_variantes;
        stripped = true;
      } else if (currentPayload.tallas !== undefined) {
        delete currentPayload.tallas;
        stripped = true;
      } else if (currentPayload.colores !== undefined) {
        delete currentPayload.colores;
        stripped = true;
      } else if (currentPayload.atributos !== undefined) {
        delete currentPayload.atributos;
        stripped = true;
      } else if (currentPayload.costo !== undefined) {
        delete currentPayload.costo;
        stripped = true;
      } else if (currentPayload.sku !== undefined) {
        delete currentPayload.sku;
        stripped = true;
      } else if (currentPayload.stock !== undefined) {
        delete currentPayload.stock;
        stripped = true;
      } else {
        break;
      }
    }

    res = await supabase.from('productos').update(currentPayload).eq('id', productoId);
  }

  // Si falló por columnas complejas, pero tenemos descripción (con metadata de tallas), actualizar al menos la descripción
  if (res.error && payload.descripcion) {
    try {
      console.warn('[safeUpdateProducto] Intentando guardar solo descripcion');
      const minRes = await supabase
        .from('productos')
        .update({ descripcion: payload.descripcion })
        .eq('id', productoId);
      if (!minRes.error) {
        return { success: true };
      }
    } catch {}
  }

  if (res.error) {
    console.error('[safeUpdateProducto] Error al actualizar producto:', res.error);
    return { success: false, error: res.error };
  }

  return { success: true };
}

export async function actualizarStockPorTallas(
  productoId: string,
  tallasStock: Record<string, number>,
  stockMinimo = 5
): Promise<{ success: boolean; nuevoStockTotal?: number; error?: string }> {
  try {
    const tallas = Object.keys(tallasStock);
    const total = Object.values(tallasStock).reduce((acc, v) => acc + (Number(v) || 0), 0);

    const variantes: any[] = tallas.map((t) => ({
      id: `var_${t.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
      titulo: `Talla: ${t}`,
      opciones: { Talla: t },
      stock: Number(tallasStock[t]) || 0,
      activo: true,
    }));

    // Cache local inmediato de respaldo
    try {
      localStorage.setItem('alexstore_tallas_stock_' + productoId, JSON.stringify(tallasStock));
    } catch {}

    // 1. Obtener la descripción actual del producto para anexar metadatos seguros de servidor
    let cleanDesc = '';
    try {
      const { data: curProd } = await supabase
        .from('productos')
        .select('descripcion')
        .eq('id', productoId)
        .maybeSingle();
      const rawDesc = curProd?.descripcion || '';
      cleanDesc = rawDesc.replace(/<!--ALEX_TALLAS_STOCK:[\s\S]*?-->/g, '').trim();
    } catch {}
    const meta = `<!--ALEX_TALLAS_STOCK:${JSON.stringify(tallasStock)}-->`;
    const finalDesc = cleanDesc ? `${cleanDesc}\n${meta}` : meta;

    // 2. Actualizar en Supabase productos con safeUpdateProducto
    const updatePayload: any = {
      descripcion: finalDesc,
      stock: total,
      tallas: tallas,
      tallas_stock: tallasStock,
      variantes: variantes,
    };

    const updateRes = await safeUpdateProducto(productoId, updatePayload);
    if (!updateRes.success) {
      console.warn("Aviso en safeUpdateProducto:", updateRes.error);
    }

    // 3. Sincronizar en la tabla detalles_productos
    try {
      await supabase.from('detalles_productos').upsert([
        {
          producto_id: productoId,
          tallas: tallas,
          tallas_stock: tallasStock,
        }
      ], { onConflict: 'producto_id' });
    } catch {
      try {
        await supabase.from('detalles_productos').upsert([
          {
            producto_id: productoId,
            tallas: tallas,
          }
        ], { onConflict: 'producto_id' });
      } catch {}
    }

    // 4. Actualizar en inventario
    await actualizarStockRapido(productoId, total, stockMinimo);

    return { success: true, nuevoStockTotal: total };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
}

export async function eliminarProducto(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const sinSesion = await exigirSesionParaBorrar();
    if (sinSesion) return { success: false, error: sinSesion };

    // 1. Obtener producto para borrar sus fotos del Supabase Storage
    try {
      const { data: prod } = await supabase.from('productos').select('*').eq('id', id).maybeSingle();
      if (prod) {
        const imgsABorrar: string[] = [];
        if (prod.imagen_url) imgsABorrar.push(prod.imagen_url);
        if (Array.isArray(prod.imagenes)) {
          prod.imagenes.forEach((img: string) => {
            if (img && !imgsABorrar.includes(img)) imgsABorrar.push(img);
          });
        }
        for (const imgUrl of imgsABorrar) {
          await eliminarArchivoStorage(imgUrl, 'productos');
        }
      }
    } catch (stErr) {
      console.warn("Aviso limpiando fotos de storage para producto:", stErr);
    }

    // 2. Eliminar de tablas relacionadas
    try {
      await supabase.from('detalles_productos').delete().eq('producto_id', id);
    } catch {}
    try {
      await supabase.from('inventario').delete().eq('producto_id', id);
    } catch {}

    // 3. Eliminar de la tabla productos
    const { error } = await supabase.from('productos').delete().eq('id', id);
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function actualizarStockRapido(
  productoId: string,
  nuevoStock: number,
  stockMinimo = 5
): Promise<{ success: boolean; error?: string }> {
  try {
    const { data: existing } = await supabase
      .from('inventario')
      .select('id')
      .eq('producto_id', productoId)
      .maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from('inventario')
        .update({
          cantidad: Math.max(0, nuevoStock),
          stock_minimo: stockMinimo,
          actualizado_en: new Date().toISOString(),
        })
        .eq('producto_id', productoId);

      if (error) throw error;
    } else {
      const { error } = await supabase.from('inventario').insert([
        {
          producto_id: productoId,
          cantidad: Math.max(0, nuevoStock),
          stock_minimo: stockMinimo,
        }
      ]);
      if (error) throw error;
    }

    // Sincronizar también en la tabla productos para mantener coherencia total
    try {
      await safeUpdateProducto(productoId, {
        stock: Math.max(0, nuevoStock),
      });
    } catch {}

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ==========================================
// PEDIDOS
// ==========================================
export async function getPedidos(): Promise<Pedido[]> {
  try {
    const { data, error } = await supabase
      .from('pedidos')
      .select('*')
      .order('creado_en', { ascending: false });

    if (error || !data) return [];
    // Los comprobantes están en una carpeta privada: el panel los ve con enlaces temporales firmados
    const firmados = await firmarComprobantes(data.map((p: Pedido) => p.comprobante_url));
    return data.map((p: Pedido, i: number) => ({ ...p, comprobante_url: firmados[i] ?? p.comprobante_url }));
  } catch {
    return [];
  }
}

export async function crearPedido(pedido: Pedido): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    // 1. Obtener productos de la base de datos para validación estricta de precios y variantes en servidor
    let productosDb: Producto[] = [];
    try {
      const { data: pData } = await supabase.from('productos').select('*');
      if (pData && Array.isArray(pData)) {
        productosDb = pData;
      }
    } catch (e) {
      console.warn("Aviso obteniendo catálogo para validación en servidor:", e);
    }

    const prodMap = new Map<string, Producto>();
    productosDb.forEach((p) => {
      prodMap.set(p.id, p);
      if (p.sku) prodMap.set(p.sku, p);
    });

    // 2. Validación de precios y cantidades en servidor (sin confiar ciegamente en el cliente)
    const itemsValidados = pedido.items.map((it) => {
      const prodId = it.producto_id || it.id;
      const dbProd = prodMap.get(prodId);
      let precioValido = Number(it.precio) || 0;

      if (dbProd) {
        if (it.variante_id && dbProd.variantes && dbProd.variantes.length > 0) {
          const matchingVar = dbProd.variantes.find((v) => v.id === it.variante_id);
          if (matchingVar && matchingVar.precio !== undefined && matchingVar.precio > 0) {
            precioValido = Number(matchingVar.precio);
          } else {
            precioValido = Number(dbProd.precio);
          }
        } else {
          precioValido = Number(dbProd.precio);
        }
      }

      const cantidadValida = Math.max(1, Math.floor(Number(it.cantidad) || 1));
      const subtotalItem = Math.round(precioValido * cantidadValida * 100) / 100;

      return {
        ...it,
        producto_id: prodId,
        precio: precioValido,
        cantidad: cantidadValida,
        subtotal: subtotalItem,
      };
    });

    const subtotalCalculado = itemsValidados.reduce((acc, it) => acc + (it.subtotal || (it.precio * it.cantidad)), 0);
    const descuento = Math.max(0, Number(pedido.descuento) || 0);
    const envio = Math.max(0, Number(pedido.costo_envio) || 0);
    const totalValidado = Math.max(0, Math.round((subtotalCalculado - descuento + envio) * 100) / 100);

    const payload: any = {
      codigo: pedido.codigo,
      cliente_nombre: pedido.cliente_nombre.trim(),
      cliente_telefono: pedido.cliente_telefono.trim(),
      cliente_direccion: pedido.cliente_direccion || '',
      metodo_pago: pedido.metodo_pago,
      comprobante_url: pedido.comprobante_url || null,
      comprobante_path: pedido.comprobante_path || null,
      total: totalValidado,
      subtotal: subtotalCalculado,
      descuento: descuento,
      costo_envio: envio,
      estado: pedido.estado || 'pendiente',
      estado_pago: pedido.estado_pago || (pedido.comprobante_url ? 'pendiente_revision' : 'pendiente_revision'),
      items: itemsValidados,
      notas: pedido.notas || '',
      creado_en: new Date().toISOString(),
    };

    // Función segura: el cliente crea su pedido sin tener acceso a la tabla de pedidos.
    try {
      const { data: filaSegura, error: errSeguro } = await supabase.rpc('crear_pedido_publico', { p: payload });
      if (!errSeguro && filaSegura) {
        return { success: true, data: filaSegura };
      }
    } catch {
      // Si la función no existe todavía, se usa el método anterior.
    }

    const { data, error } = await supabase.from('pedidos').insert([payload]).select();

    if (error) {
      // Fallback si la tabla aún no tiene las columnas subtotal, descuento, comprobante_path
      const simplifiedPayload = {
        codigo: payload.codigo,
        cliente_nombre: payload.cliente_nombre,
        cliente_telefono: payload.cliente_telefono,
        cliente_direccion: payload.cliente_direccion,
        metodo_pago: payload.metodo_pago,
        comprobante_url: payload.comprobante_url,
        total: payload.total,
        estado: payload.estado,
        items: payload.items,
        notas: payload.notas,
      };
      const { data: fallbackData, error: fallbackErr } = await supabase
        .from('pedidos')
        .insert([simplifiedPayload])
        .select();

      if (fallbackErr) throw fallbackErr;
      return { success: true, data: fallbackData?.[0] };
    }

    return { success: true, data: data?.[0] };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function actualizarEstadoPedido(
  idOrCodigo: string,
  nuevoEstado: string,
  revisadoPor?: string,
  estadoPago?: 'pendiente_revision' | 'verificado' | 'rechazado'
): Promise<{ success: boolean; error?: string }> {
  try {
    const updatePayload: any = {
      estado: nuevoEstado,
      actualizado_en: new Date().toISOString(),
    };

    if (revisadoPor) {
      updatePayload.revisado_por = revisadoPor;
      updatePayload.revisado_en = new Date().toISOString();
    }

    if (estadoPago) {
      updatePayload.estado_pago = estadoPago;
    } else if (nuevoEstado === 'aprobado' || nuevoEstado === 'aceptado') {
      updatePayload.estado_pago = 'verificado';
    } else if (nuevoEstado === 'cancelado' || nuevoEstado === 'rechazado') {
      updatePayload.estado_pago = 'rechazado';
    }

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrCodigo);
    let error = null;

    if (isUuid) {
      const res = await supabase.from('pedidos').update(updatePayload).eq('id', idOrCodigo);
      error = res.error;
    } else {
      const res = await supabase.from('pedidos').update(updatePayload).eq('codigo', idOrCodigo);
      error = res.error;
    }

    if (error) {
      // Reintento por el otro campo en caso de discrepancia
      await supabase.from('pedidos').update(updatePayload).eq('codigo', idOrCodigo);
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function actualizarEstadoPagoPedido(
  idOrCodigo: string,
  nuevoEstadoPago: 'pendiente_revision' | 'verificado' | 'rechazado',
  revisadoPor?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const updatePayload = {
      estado_pago: nuevoEstadoPago,
      revisado_por: revisadoPor || null,
      revisado_en: new Date().toISOString(),
      actualizado_en: new Date().toISOString(),
    };

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrCodigo);
    if (isUuid) {
      await supabase.from('pedidos').update(updatePayload).eq('id', idOrCodigo);
    }
    await supabase.from('pedidos').update(updatePayload).eq('codigo', idOrCodigo);

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function vincularComprobanteAPedido(
  idOrCodigo: string,
  comprobanteUrl: string,
  comprobantePath?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const updatePayload = {
      comprobante_url: comprobanteUrl,
      comprobante_path: comprobantePath || null,
      estado_pago: 'pendiente_revision',
      actualizado_en: new Date().toISOString(),
    };

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrCodigo);
    if (isUuid) {
      await supabase.from('pedidos').update(updatePayload).eq('id', idOrCodigo);
    }
    await supabase.from('pedidos').update(updatePayload).eq('codigo', idOrCodigo);

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Extrae el nombre del bucket y la ruta interna de un archivo en Supabase Storage
 */
export function extraerStoragePath(url: string): { bucket: string; path: string } | null {
  if (!url || typeof url !== 'string') return null;
  const match = url.match(/\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/);
  if (match) {
    const rawPath = match[2].split('?')[0];
    return { bucket: match[1], path: decodeURIComponent(rawPath) };
  }
  return null;
}

/**
 * Elimina permanentemente un archivo de Supabase Storage
 */
export async function eliminarArchivoStorage(urlOrPath: string, bucketDefault = 'productos'): Promise<boolean> {
  try {
    if (!urlOrPath) return false;
    let bucket = bucketDefault;
    let path = urlOrPath;

    const extracted = extraerStoragePath(urlOrPath);
    if (extracted) {
      bucket = extracted.bucket;
      path = extracted.path;
    } else {
      if (path.startsWith('productos/')) {
        bucket = 'productos';
      } else if (path.startsWith('recibos/')) {
        bucket = 'comprobantes';
      }
    }

    const { error } = await supabase.storage.from(bucket).remove([path]);
    if (error) {
      console.warn(`Aviso eliminando de storage [${bucket}/${path}]:`, error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Error en eliminarArchivoStorage:', err);
    return false;
  }
}

export async function eliminarPedido(idOrCodigo: string): Promise<{ success: boolean; error?: string }> {
  try {
    const sinSesion = await exigirSesionParaBorrar();
    if (sinSesion) return { success: false, error: sinSesion };

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrCodigo);
    // 1. Obtener pedido para borrar su comprobante de pago de Supabase Storage
    try {
      let q = supabase.from('pedidos').select('comprobante_url, comprobante_path');
      if (isUuid) {
        q = q.eq('id', idOrCodigo);
      } else {
        q = q.eq('codigo', idOrCodigo);
      }
      const { data: ped } = await q.maybeSingle();
      if (ped) {
        if (ped.comprobante_url) {
          await eliminarArchivoStorage(ped.comprobante_url, 'comprobantes');
        }
        if (ped.comprobante_path) {
          await eliminarArchivoStorage(ped.comprobante_path, 'comprobantes');
        }
      }
    } catch (stErr) {
      console.warn("Aviso eliminando comprobante de storage:", stErr);
    }

    // 2. Eliminar fila de la tabla pedidos
    const rId = isUuid ? await supabase.from('pedidos').delete().eq('id', idOrCodigo) : null;
    const rCodigo = await supabase.from('pedidos').delete().eq('codigo', idOrCodigo);
    const fallo = primerErrorDeBorrado(rId, rCodigo);
    if (fallo) return { success: false, error: 'No se pudo eliminar el pedido en Supabase: ' + fallo };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function eliminarTodosLosPedidos(): Promise<{ success: boolean; error?: string }> {
  try {
    const sinSesion = await exigirSesionParaBorrar();
    if (sinSesion) return { success: false, error: sinSesion };

    // 1. Obtener todos los comprobantes para borrarlos del Storage
    try {
      const { data: todos } = await supabase.from('pedidos').select('comprobante_url, comprobante_path');
      if (todos && todos.length > 0) {
        for (const p of todos) {
          if (p.comprobante_url) await eliminarArchivoStorage(p.comprobante_url, 'comprobantes');
          if (p.comprobante_path) await eliminarArchivoStorage(p.comprobante_path, 'comprobantes');
        }
      }
    } catch (stErr) {
      console.warn("Aviso limpiando comprobantes de storage:", stErr);
    }

    // 2. Eliminar todos los pedidos
    const fallo = errorDeBorrado(
      await supabase.from('pedidos').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    );
    if (fallo) return { success: false, error: 'No se pudieron eliminar los pedidos en Supabase: ' + fallo };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
}

// ==========================================
// VENTAS & FACTURACIÓN (SUPABASE + LOCAL STORAGE)
// ==========================================
const STORAGE_KEY_VENTAS = 'alexstore_local_ventas';

export async function getVentas(): Promise<Venta[]> {
  const remoteMap = new Map<string, Venta>();

  // 1. Obtener desde la tabla 'ventas' en Supabase si existe
  try {
    const { data, error } = await supabase
      .from('ventas')
      .select('*')
      .order('creado_en', { ascending: false });

    if (!error && Array.isArray(data)) {
      data.forEach((v: any) => {
        const descRaw = (v.descripcion || v.notas || '').trim() || null;
        const cleanV: Venta = {
          id: v.id,
          codigo: v.codigo,
          pedido_id: v.pedido_id || undefined,
          cliente_nombre: v.cliente_nombre || 'Cliente',
          cliente_telefono: v.cliente_telefono || null,
          metodo_pago: v.metodo_pago || 'efectivo',
          total: Number(v.total) || 0,
          monto_abonado: v.monto_abonado !== undefined ? Number(v.monto_abonado) : Number(v.total) || 0,
          saldo_pendiente: v.saldo_pendiente !== undefined ? Number(v.saldo_pendiente) : 0,
          estado_pago: v.estado_pago || 'completo',
          cajero_nombre: v.cajero_nombre || v.registrado_por || 'Cajero',
          registrado_por: v.registrado_por || v.cajero_nombre || 'Cajero',
          items: Array.isArray(v.items) ? v.items : [],
          tipo: v.tipo || (v.pedido_id ? 'web' : 'manual'),
          notas: descRaw,
          descripcion: descRaw,
          creado_en: v.creado_en || new Date().toISOString(),
        };
        const key = cleanV.codigo || cleanV.id;
        if (key) remoteMap.set(key, cleanV);
      });
    }
  } catch (err) {
    console.warn('Aviso cargando ventas de Supabase:', err);
  }

  // 2. Sincronizar SIEMPRE con TODOS los pedidos aprobados, entregados, aceptados o con código VNT- en Supabase
  // Esto garantiza que si una venta manual se guardó en pedidos (o un pedido se aprobó), aparezca en TODOS los navegadores
  try {
    const { data: peds } = await supabase
      .from('pedidos')
      .select('*')
      .or('estado.in.(aprobado,entregado,aceptado),estado_pago.eq.verificado,codigo.ilike.VNT-%')
      .order('creado_en', { ascending: false });

    if (peds && Array.isArray(peds)) {
      peds.forEach((p: any) => {
        const rawCode = p.codigo || '';
        const cleanDigits = rawCode.replace(/[^0-9]/g, '') || Math.floor(1000 + Math.random() * 9000);
        const codVenta = rawCode.startsWith('VNT-') ? rawCode : `VNT-${cleanDigits}`;

        // Extraer metadatos si vienen incrustados en p.notas
        let metaParsed: any = null;
        let cleanNotas = p.notas || '';
        if (typeof cleanNotas === 'string') {
          const match = cleanNotas.match(/<!--ALEX_VENTA_META:([\s\S]*?)-->/);
          if (match && match[1]) {
            try {
              metaParsed = JSON.parse(match[1]);
            } catch {}
            cleanNotas = cleanNotas.replace(/<!--ALEX_VENTA_META:[\s\S]*?-->/g, '').trim();
          }
        }
        if (cleanNotas.startsWith('[VENTA_MANUAL]')) {
          cleanNotas = cleanNotas.replace(/^\[VENTA_MANUAL\]\s*/, '').trim();
        }

        const isManual = rawCode.startsWith('VNT-') || metaParsed?.tipo === 'manual' || metaParsed?.tipo === 'pedido_especial' || p.cliente_direccion === 'Venta Mostrador';
        const totalNum = Number(p.total) || 0;
        const montoAbonado = metaParsed?.monto_abonado !== undefined ? Number(metaParsed.monto_abonado) : totalNum;
        const saldoPendiente = metaParsed?.saldo_pendiente !== undefined ? Number(metaParsed.saldo_pendiente) : 0;
        const estadoPago = metaParsed?.estado_pago || (p.estado_pago === 'verificado' ? 'completo' : 'abono_pendiente');
        const cajero = metaParsed?.cajero_nombre || metaParsed?.cajero || p.revisado_por || 'Cajero';
        const finalDesc = cleanNotas || metaParsed?.descripcion || metaParsed?.notas || (isManual ? null : `Venta generada del pedido ${p.codigo}.`);
        const tipoFinal = metaParsed?.tipo || (isManual ? 'manual' : 'web');

        // Si ya existe en remoteMap (de la tabla ventas), solo enriquecer si faltan datos
        const existing = remoteMap.get(codVenta) || (p.id ? remoteMap.get(p.id) : undefined);
        if (!existing) {
          const synthVenta: Venta = {
            id: p.id || `vnt_${cleanDigits}`,
            codigo: codVenta,
            pedido_id: isManual ? undefined : p.id,
            cliente_nombre: p.cliente_nombre || 'Cliente',
            cliente_telefono: p.cliente_telefono || null,
            metodo_pago: p.metodo_pago || 'efectivo',
            total: totalNum,
            monto_abonado: montoAbonado,
            saldo_pendiente: saldoPendiente,
            estado_pago: estadoPago,
            cajero_nombre: cajero,
            registrado_por: cajero,
            items: metaParsed?.items || p.items || [],
            tipo: tipoFinal,
            notas: finalDesc,
            descripcion: finalDesc,
            creado_en: p.creado_en || p.actualizado_en || new Date().toISOString(),
          };
          remoteMap.set(codVenta, synthVenta);
        } else {
          if (!existing.descripcion && finalDesc) {
            existing.descripcion = finalDesc;
            existing.notas = finalDesc;
          }
          if (existing.saldo_pendiente === 0 && saldoPendiente > 0) {
            existing.saldo_pendiente = saldoPendiente;
            existing.monto_abonado = montoAbonado;
            existing.estado_pago = estadoPago;
          }
          if (cajero && cajero !== 'Cajero' && (!existing.cajero_nombre || existing.cajero_nombre === 'Cajero')) {
            existing.cajero_nombre = cajero;
            existing.registrado_por = cajero;
          }
        }
      });
    }
  } catch (pedErr) {
    console.warn('Aviso sincronizando pedidos a ventas:', pedErr);
  }

  // 3. Mergear con localStorage local para respaldo offline
  let localList: Venta[] = [];
  try {
    const local = localStorage.getItem(STORAGE_KEY_VENTAS);
    if (local) localList = JSON.parse(local);
  } catch {}

  localList.forEach((v) => {
    const key = v.codigo || v.id;
    if (key && !remoteMap.has(key)) {
      remoteMap.set(key, v);
    }
  });

  const merged = Array.from(remoteMap.values()).sort(
    (a, b) => new Date(b.creado_en || 0).getTime() - new Date(a.creado_en || 0).getTime()
  );

  try {
    localStorage.setItem(STORAGE_KEY_VENTAS, JSON.stringify(merged));
  } catch {}

  return merged;
}

/**
 * Descuenta stock automáticamente de las tablas 'inventario' y 'productos'
 * Descuenta EXCLUSIVAMENTE de la talla vendida (ej: solo XL, dejando intactas las demás)
 * y recalcula el stock total del producto.
 */
/**
 * Descuenta stock de un producto de forma atómica y consistente,
 * manejando desglose exacto por talla si está disponible,
 * y recalcula el stock total del producto.
 */
export async function descontarStockProducto(
  productoId: string,
  cantidadADescontar: number,
  varianteId?: string,
  varianteTitulo?: string,
  talla?: string
): Promise<{ success: boolean; nuevoStock?: number; error?: string }> {
  try {
    const cant = Math.max(1, Number(cantidadADescontar) || 1);

    // 1. Obtener estado actual del producto desde Supabase con select('*') para no fallar si columnas no existen
    let prodData: any = null;
    try {
      const { data, error } = await supabase
        .from('productos')
        .select('*')
        .eq('id', productoId)
        .maybeSingle();
      if (!error && data) {
        prodData = data;
      }
    } catch (e) {
      console.warn('Aviso leyendo producto para descuento:', e);
    }

    // Obtener detalles adicionales si existen (detalles_productos)
    let detData: any = null;
    try {
      const { data } = await supabase
        .from('detalles_productos')
        .select('*')
        .eq('producto_id', productoId)
        .maybeSingle();
      detData = data;
    } catch {}

    // Obtener registro de inventario actual si existe
    let invData: any = null;
    try {
      const { data } = await supabase
        .from('inventario')
        .select('id, cantidad, stock_minimo')
        .eq('producto_id', productoId)
        .maybeSingle();
      invData = data;
    } catch {}

    // Extraer mapa de tallas desde:
    // a) columna nativa en productos
    // b) metadatos <!--ALEX_TALLAS_STOCK:...--> en descripcion
    // c) columna en detalles_productos
    // d) variantes
    // e) cache localStorage
    let tallasMap: Record<string, number> = {};

    if (prodData?.tallas_stock && typeof prodData.tallas_stock === 'object' && Object.keys(prodData.tallas_stock).length > 0) {
      tallasMap = { ...prodData.tallas_stock };
    } else if (prodData?.descripcion && typeof prodData.descripcion === 'string') {
      const metaMatch = prodData.descripcion.match(/<!--ALEX_TALLAS_STOCK:([\s\S]*?)-->/);
      if (metaMatch && metaMatch[1]) {
        try {
          const parsed = JSON.parse(metaMatch[1]);
          if (parsed && typeof parsed === 'object') {
            tallasMap = { ...parsed };
          }
        } catch {}
      }
    }

    if (Object.keys(tallasMap).length === 0 && detData?.tallas_stock && typeof detData.tallas_stock === 'object' && Object.keys(detData.tallas_stock).length > 0) {
      tallasMap = { ...detData.tallas_stock };
    }

    if (Object.keys(tallasMap).length === 0 && Array.isArray(prodData?.variantes) && prodData.variantes.length > 0) {
      prodData.variantes.forEach((v: any) => {
        const tName = v.opciones?.Talla || v.opciones?.talla || (v.titulo ? v.titulo.replace(/^Talla:\s*/i, '').trim() : '');
        if (tName) {
          tallasMap[tName] = Number(v.stock) || 0;
        }
      });
    }

    if (Object.keys(tallasMap).length === 0) {
      try {
        const cached = localStorage.getItem('alexstore_tallas_stock_' + productoId);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed && typeof parsed === 'object') {
            tallasMap = { ...parsed };
          }
        }
      } catch {}
    }

    const rawTallasList: string[] =
      (Array.isArray(prodData?.tallas) && prodData.tallas.length > 0)
        ? prodData.tallas
        : (Array.isArray(detData?.tallas) && detData.tallas.length > 0)
        ? detData.tallas
        : [];

    const currentBaseStock = Number(prodData?.stock ?? invData?.cantidad ?? 0);

    if (Object.keys(tallasMap).length === 0 && rawTallasList.length > 0) {
      const perTalla = Math.max(0, Math.floor(currentBaseStock / rawTallasList.length));
      rawTallasList.forEach((t) => {
        tallasMap[t] = perTalla;
      });
    }

    // Helper de normalización de talla
    const normalizeSize = (str?: string) =>
      (str || '')
        .toString()
        .toLowerCase()
        .replace(/^(talla|talle|size)\s*[:\-]?\s*/i, '')
        .trim();

    const targetSizeNorm = normalizeSize(talla) || normalizeSize(varianteTitulo);

    let nuevoStockProd = currentBaseStock;
    let nuevasTallasStock: Record<string, number> | undefined = undefined;

    if (Object.keys(tallasMap).length > 0) {
      // 1. Buscar coincidencia exacta normalizada (ej: 's' === 's', 'm' === 'm', '32' === '32')
      let matchedKey = Object.keys(tallasMap).find((k) => normalizeSize(k) === targetSizeNorm);

      // 2. Si no se encontró exacta, buscar con límites de palabra para no mezclar letras individuales
      if (!matchedKey && targetSizeNorm) {
        matchedKey = Object.keys(tallasMap).find((k) => {
          const nk = normalizeSize(k);
          if (!nk) return false;
          const re1 = new RegExp(`(^|[^a-z0-9])${nk}([^a-z0-9]|$)`, 'i');
          const re2 = new RegExp(`(^|[^a-z0-9])${targetSizeNorm}([^a-z0-9]|$)`, 'i');
          return re1.test(targetSizeNorm) || re2.test(nk);
        });
      }

      // 3. Aplicar descuento ÚNICAMENTE a la talla seleccionada
      if (matchedKey) {
        const actualQty = Number(tallasMap[matchedKey]) || 0;
        tallasMap[matchedKey] = Math.max(0, actualQty - cant);
      } else if (!targetSizeNorm) {
        // Si no se especificó talla en la venta, descontar de la primera que tenga existencias disponibles
        const firstAvailable = Object.keys(tallasMap).find((k) => (Number(tallasMap[k]) || 0) >= cant) || Object.keys(tallasMap)[0];
        if (firstAvailable) {
          const actual = Number(tallasMap[firstAvailable]) || 0;
          tallasMap[firstAvailable] = Math.max(0, actual - cant);
        }
      }

      nuevasTallasStock = tallasMap;
      // El nuevo stock del producto es la SUMA EXACTA de las tallas actualizadas
      nuevoStockProd = Object.values(tallasMap).reduce((sum, q) => sum + (Number(q) || 0), 0);
    } else {
      // Descuento estándar si no tiene desglose de tallas
      nuevoStockProd = Math.max(0, currentBaseStock - cant);
    }

    // Descontar en variantes si existen
    let nuevasVariantes: any[] | undefined = undefined;
    if (Array.isArray(prodData?.variantes) && prodData.variantes.length > 0) {
      nuevasVariantes = prodData.variantes.map((v: any) => {
        const vTallaNorm = normalizeSize(v.opciones?.Talla || v.opciones?.talla || v.titulo);
        const matches =
          (varianteId && (v.id === varianteId || v.titulo === varianteId)) ||
          (targetSizeNorm && vTallaNorm === targetSizeNorm);
        if (matches) {
          const varStock = Number(v.stock) || 0;
          return { ...v, stock: Math.max(0, varStock - cant) };
        }
        return v;
      });
    }

    // Actualizar tabla productos de forma ultra-segura
    const updateProdPayload: any = {
      stock: nuevoStockProd,
    };
    if (nuevasTallasStock) {
      updateProdPayload.tallas_stock = nuevasTallasStock;
      try {
        localStorage.setItem('alexstore_tallas_stock_' + productoId, JSON.stringify(nuevasTallasStock));
      } catch {}
      const rawDesc = prodData?.descripcion || '';
      const cleanDesc = rawDesc.replace(/<!--ALEX_TALLAS_STOCK:[\s\S]*?-->/g, '').trim();
      updateProdPayload.descripcion = cleanDesc
        ? `${cleanDesc}\n<!--ALEX_TALLAS_STOCK:${JSON.stringify(nuevasTallasStock)}-->`
        : `<!--ALEX_TALLAS_STOCK:${JSON.stringify(nuevasTallasStock)}-->`;
    }
    if (nuevasVariantes) {
      updateProdPayload.variantes = nuevasVariantes;
    }

    await safeUpdateProducto(productoId, updateProdPayload);

    // Sincronizar en la tabla detalles_productos
    if (nuevasTallasStock) {
      try {
        if (detData) {
          await supabase
            .from('detalles_productos')
            .update({ tallas_stock: nuevasTallasStock })
            .eq('producto_id', productoId);
        } else {
          await supabase
            .from('detalles_productos')
            .insert([
              {
                producto_id: productoId,
                tallas_stock: nuevasTallasStock,
                tallas: Object.keys(nuevasTallasStock),
              }
            ]);
        }
      } catch {}
    }

    // Sincronizar en la tabla 'inventario'
    try {
      if (invData) {
        await supabase
          .from('inventario')
          .update({ cantidad: nuevoStockProd })
          .eq('producto_id', productoId);
      } else {
        await supabase
          .from('inventario')
          .insert([
            {
              producto_id: productoId,
              cantidad: nuevoStockProd,
              stock_minimo: 3,
            }
          ]);
      }
    } catch (invErr) {
      console.warn('Aviso descontando en tabla inventario:', invErr);
    }

    return { success: true, nuevoStock: nuevoStockProd };
  } catch (err: any) {
    console.error('Error en descontarStockProducto:', err);
    return { success: false, error: err.message };
  }
}

export async function crearVentaManual(venta: {
  cliente_nombre: string;
  cliente_telefono?: string;
  metodo_pago: string;
  total: number;
  monto_abonado?: number;
  saldo_pendiente?: number;
  estado_pago?: 'completo' | 'abono_pendiente' | 'contra_entrega_pendiente';
  cajero_nombre?: string;
  registrado_por?: string;
  items: any[];
  tipo?: 'web' | 'manual' | 'pedido_especial' | 'fuera_catalogo' | 'abono';
  notas?: string;
  descripcion?: string;
}): Promise<{ success: boolean; data?: Venta; error?: string }> {
  try {
    const codigo = `VNT-${Math.floor(1000 + Math.random() * 9000)}`;
    const now = new Date().toISOString();
    const totalNum = Number(venta.total) || 0;
    const abonadoNum =
      venta.monto_abonado !== undefined
        ? Number(venta.monto_abonado)
        : venta.metodo_pago === 'contra_entrega'
        ? 0
        : totalNum;
    const saldoPendiente = Math.max(0, totalNum - abonadoNum);
    const estadoPago =
      venta.estado_pago ||
      (venta.metodo_pago === 'abono' && saldoPendiente > 0
        ? 'abono_pendiente'
        : venta.metodo_pago === 'contra_entrega'
        ? 'contra_entrega_pendiente'
        : 'completo');

    const author = venta.cajero_nombre || venta.registrado_por || 'Cajero';
    const descText = (venta.descripcion || venta.notas || '').trim() || null;

    const newVentaRecord: Venta = {
      id: `vnt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      codigo,
      cliente_nombre: venta.cliente_nombre.trim(),
      cliente_telefono: venta.cliente_telefono?.trim() || null,
      metodo_pago: venta.metodo_pago || 'efectivo',
      total: totalNum,
      monto_abonado: abonadoNum,
      saldo_pendiente: saldoPendiente,
      estado_pago: estadoPago,
      cajero_nombre: author,
      registrado_por: author,
      items: venta.items || [],
      tipo: venta.tipo || 'manual',
      notas: descText,
      descripcion: descText,
      creado_en: now,
    };

    // 1. Guardar en Supabase en la tabla 'ventas' (con adaptación progresiva si faltan columnas)
    try {
      const payloadVentas: any = {
        codigo: newVentaRecord.codigo,
        cliente_nombre: newVentaRecord.cliente_nombre,
        cliente_telefono: newVentaRecord.cliente_telefono,
        metodo_pago: newVentaRecord.metodo_pago,
        total: newVentaRecord.total,
        monto_abonado: newVentaRecord.monto_abonado,
        saldo_pendiente: newVentaRecord.saldo_pendiente,
        estado_pago: newVentaRecord.estado_pago,
        cajero_nombre: newVentaRecord.cajero_nombre,
        registrado_por: newVentaRecord.registrado_por,
        items: newVentaRecord.items,
        tipo: newVentaRecord.tipo,
        notas: newVentaRecord.notas,
        descripcion: newVentaRecord.descripcion,
        creado_en: newVentaRecord.creado_en,
      };

      let vRes = await supabase.from('ventas').insert([payloadVentas]).select().maybeSingle();

      // Si falla por columnas que aún no existen en la tabla ventas, reintentar eliminando columnas opcionales
      if (vRes.error) {
        const errStr = (vRes.error.message || '').toLowerCase();
        console.warn('Aviso insertando en tabla ventas, adaptando columnas:', errStr);
        const stripCandidates = ['descripcion', 'registrado_por', 'cajero_nombre', 'monto_abonado', 'saldo_pendiente', 'estado_pago', 'tipo', 'notas', 'items'];
        for (const col of stripCandidates) {
          if (errStr.includes(col)) {
            delete payloadVentas[col];
          }
        }
        vRes = await supabase.from('ventas').insert([payloadVentas]).select().maybeSingle();
      }

      if (!vRes.error && vRes.data) {
        newVentaRecord.id = vRes.data.id || newVentaRecord.id;
      }
    } catch (vErr) {
      console.warn('Aviso insertando venta en tabla ventas:', vErr);
    }

    // 2. DUAL-WRITE DE ALTA DISPONIBILIDAD EN TABLA 'pedidos':
    // Como 'pedidos' siempre existe en Supabase y sincroniza con todos los clientes,
    // insertamos la venta aquí con estado 'entregado' para garantizar que CUALQUIER
    // otro navegador (administrador, dueño, trabajador) la reciba al instante.
    try {
      const metaTag = `<!--ALEX_VENTA_META:${JSON.stringify({
        tipo: newVentaRecord.tipo || 'manual',
        cajero_nombre: author,
        monto_abonado: abonadoNum,
        saldo_pendiente: saldoPendiente,
        estado_pago: estadoPago,
        descripcion: descText,
        notas: descText,
        items: newVentaRecord.items,
      })}-->`;

      const fallbackPedidoPayload: any = {
        codigo: newVentaRecord.codigo,
        cliente_nombre: newVentaRecord.cliente_nombre,
        cliente_telefono: newVentaRecord.cliente_telefono || null,
        cliente_direccion: 'Venta Mostrador',
        metodo_pago: newVentaRecord.metodo_pago,
        total: totalNum,
        estado: 'entregado',
        estado_pago: estadoPago === 'completo' ? 'verificado' : 'pendiente_revision',
        items: newVentaRecord.items,
        notas: `[VENTA_MANUAL] ${descText ? descText + '\n' : ''}${metaTag}`,
        revisado_por: author,
        revisado_en: now,
        actualizado_en: now,
        creado_en: now,
      };

      const { data: pedData, error: pedErr } = await supabase.from('pedidos').insert([fallbackPedidoPayload]).select().maybeSingle();
      if (pedErr) {
        const minPedPayload = {
          codigo: fallbackPedidoPayload.codigo,
          cliente_nombre: fallbackPedidoPayload.cliente_nombre,
          cliente_telefono: fallbackPedidoPayload.cliente_telefono,
          cliente_direccion: fallbackPedidoPayload.cliente_direccion,
          metodo_pago: fallbackPedidoPayload.metodo_pago,
          total: fallbackPedidoPayload.total,
          estado: 'entregado',
          items: fallbackPedidoPayload.items,
          notas: fallbackPedidoPayload.notas,
        };
        await supabase.from('pedidos').insert([minPedPayload]);
      } else if (pedData && typeof newVentaRecord.id === 'string' && newVentaRecord.id.startsWith('vnt_')) {
        newVentaRecord.id = pedData.id || newVentaRecord.id;
      }
    } catch (pedErr) {
      console.warn('Aviso duplicando venta en tabla pedidos:', pedErr);
    }

    // 3. Persistir en localStorage
    try {
      const local = localStorage.getItem(STORAGE_KEY_VENTAS);
      const list: Venta[] = local ? JSON.parse(local) : [];
      const updated = [newVentaRecord, ...list.filter((v) => v.codigo !== newVentaRecord.codigo)];
      localStorage.setItem(STORAGE_KEY_VENTAS, JSON.stringify(updated));
    } catch {}

    // 4. Emitir evento BroadcastChannel para sincronización instantánea entre pestañas abiertas
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel('alexstore_cross_sync');
        bc.postMessage({ type: 'VENTA_NUEVA', venta: newVentaRecord });
        bc.close();
      }
    } catch {}

    // 5. Descontar automáticamente el stock del inventario y producto por cada artículo vendido (solo productos regulares del catálogo)
    if (venta.tipo !== 'pedido_especial' && venta.tipo !== 'fuera_catalogo' && venta.tipo !== 'abono' && venta.items && Array.isArray(venta.items) && venta.items.length > 0) {
      for (const item of venta.items) {
        if (item.is_especial || item.es_pedido_especial) continue;
        const prodId = item.producto_id || item.id;
        const cant = Number(item.cantidad) || 1;
        if (prodId) {
          await descontarStockProducto(prodId, cant, item.variante_id, item.variante_titulo, item.talla);
        }
      }
    }

    return { success: true, data: newVentaRecord };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error guardando venta manual' };
  }
}

/**
 * Liquida el saldo pendiente de una venta (abono o contra entrega completada al recibir)
 */
export async function liquidarSaldoVenta(
  idOrCodigo: string,
  liquidadoPor?: string
): Promise<{ success: boolean; data?: Venta; error?: string }> {
  try {
    const ventas = await getVentas();
    const venta = ventas.find((v) => v.id === idOrCodigo || v.codigo === idOrCodigo);
    if (!venta) return { success: false, error: 'Venta no encontrada' };

    const total = Number(venta.total) || 0;
    const now = new Date().toISOString();
    const updatePayload = {
      monto_abonado: total,
      saldo_pendiente: 0,
      estado_pago: 'completo',
      notas: (venta.notas ? venta.notas + ' • ' : '') + `Cobro completado / Liquidado por: ${liquidadoPor || 'Caja'}. (${new Date().toLocaleString('es-PA')})`,
    };

    // 1. Actualizar en Supabase tabla 'ventas' (si Supabase no lo guarda, se avisa en vez de decir "éxito")
    {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrCodigo);
      const q = supabase.from('ventas').update(updatePayload);
      const { data: filas, error: errVenta } = await (isUuid ? q.eq('id', idOrCodigo) : q.eq('codigo', idOrCodigo)).select('id');
      if (errVenta) return { success: false, error: errVenta.message };
      if (!filas || filas.length === 0) {
        // La venta puede existir solo como pedido (ventas viejas); en ese caso se actualiza abajo.
        const { data: ped } = await supabase.from('pedidos').select('id').eq('codigo', venta.codigo).maybeSingle();
        if (!ped) return { success: false, error: 'Supabase no guardó el cobro. Revisa tu sesión e inténtalo de nuevo.' };
      }
    }

    // 2. Actualizar también en tabla 'pedidos' si existe registro allí
    try {
      const { data: pedRow } = await supabase
        .from('pedidos')
        .select('id, notas')
        .or(`id.eq.${idOrCodigo},codigo.eq.${venta.codigo}`)
        .maybeSingle();

      if (pedRow) {
        let cleanNotas = (pedRow.notas || '').replace(/<!--ALEX_VENTA_META:[\s\S]*?-->/g, '').trim();
        const updatedMeta = `<!--ALEX_VENTA_META:${JSON.stringify({
          tipo: 'manual',
          cajero_nombre: venta.cajero_nombre || 'Cajero',
          monto_abonado: total,
          saldo_pendiente: 0,
          estado_pago: 'completo',
          items: venta.items,
        })}-->`;
        const finalNotas = `${cleanNotas ? cleanNotas + '\n' : ''}${updatedMeta}`;
        await supabase.from('pedidos').update({
          estado_pago: 'verificado',
          notas: finalNotas,
          actualizado_en: now,
        }).eq('id', pedRow.id);
      }
    } catch (pedUpErr) {
      console.warn('Aviso actualizando saldo liquidado en pedidos:', pedUpErr);
    }

    // 3. Actualizar localmente
    const updatedVenta: Venta = {
      ...venta,
      ...updatePayload,
      estado_pago: 'completo',
    };

    try {
      const local = localStorage.getItem(STORAGE_KEY_VENTAS);
      const list: Venta[] = local ? JSON.parse(local) : [];
      const updatedList = list.map((v) => (v.id === idOrCodigo || v.codigo === idOrCodigo ? updatedVenta : v));
      localStorage.setItem(STORAGE_KEY_VENTAS, JSON.stringify(updatedList));
    } catch {}

    // 4. Emitir broadcast
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel('alexstore_cross_sync');
        bc.postMessage({ type: 'VENTA_LIQUIDADA', venta: updatedVenta });
        bc.close();
      }
    } catch {}

    return { success: true, data: updatedVenta };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error liquidando saldo' };
  }
}

/**
 * Corrige una venta ya registrada (nombre del cliente mal escrito, teléfono, método de pago,
 * total o monto pagado equivocado, nota). No toca los artículos ni el inventario.
 */
export async function actualizarVenta(
  idOrCodigo: string,
  cambios: {
    cliente_nombre: string;
    cliente_telefono: string | null;
    metodo_pago: string;
    total: number;
    monto_abonado: number;
    notas: string | null;
  }
): Promise<{ success: boolean; data?: Venta; error?: string }> {
  try {
    const ventas = await getVentas();
    const venta = ventas.find((v) => v.id === idOrCodigo || v.codigo === idOrCodigo);
    if (!venta) return { success: false, error: 'Venta no encontrada' };

    const total = Math.max(0, Number(cambios.total) || 0);
    const abonado = Math.min(total, Math.max(0, Number(cambios.monto_abonado) || 0));
    const saldo = Math.round((total - abonado) * 100) / 100;
    const estado_pago: Venta['estado_pago'] =
      saldo > 0 ? (cambios.metodo_pago === 'contra_entrega' ? 'contra_entrega_pendiente' : 'abono_pendiente') : 'completo';
    const nota = (cambios.notas || '').trim() || null;

    const payload = {
      cliente_nombre: cambios.cliente_nombre.trim() || 'Cliente',
      cliente_telefono: (cambios.cliente_telefono || '').trim() || null,
      metodo_pago: cambios.metodo_pago,
      total,
      monto_abonado: abonado,
      saldo_pendiente: saldo,
      estado_pago,
      notas: nota,
      descripcion: nota,
    };

    // 1. Tabla 'ventas'
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrCodigo);
    const q = supabase.from('ventas').update(payload);
    const { data: filas, error: errVenta } = await (isUuid ? q.eq('id', idOrCodigo) : q.eq('codigo', idOrCodigo)).select('id');
    if (errVenta) return { success: false, error: errVenta.message };

    // 2. Si la venta también vive como pedido (ventas viejas o de la web), corregirlo ahí también
    const { data: pedRow } = await supabase
      .from('pedidos')
      .select('id, notas')
      .eq('codigo', venta.codigo)
      .maybeSingle();
    if (pedRow) {
      const notasViejas = (pedRow.notas || '').replace(/<!--ALEX_VENTA_META:[\s\S]*?-->/g, '').trim();
      const soloEnPedidos = !filas || filas.length === 0;
      const prefijo = notasViejas.startsWith('[VENTA_MANUAL]') ? '[VENTA_MANUAL] ' : '';
      // Si la venta solo existe como pedido, la nota que se ve sale de aquí: se guarda la corregida.
      const notasLimpias = soloEnPedidos ? `${prefijo}${nota || ''}`.trim() : notasViejas;
      const tieneMeta = /<!--ALEX_VENTA_META:/.test(pedRow.notas || '');
      const meta = tieneMeta
        ? `<!--ALEX_VENTA_META:${JSON.stringify({
            tipo: venta.tipo || 'manual',
            cajero_nombre: venta.cajero_nombre || 'Cajero',
            monto_abonado: abonado,
            saldo_pendiente: saldo,
            estado_pago,
            items: venta.items,
          })}-->`
        : '';
      const { error: errPed } = await supabase
        .from('pedidos')
        .update({
          cliente_nombre: payload.cliente_nombre,
          cliente_telefono: payload.cliente_telefono,
          metodo_pago: payload.metodo_pago,
          total,
          notas: `${notasLimpias}${notasLimpias && meta ? '\n' : ''}${meta}` || null,
          actualizado_en: new Date().toISOString(),
        })
        .eq('id', pedRow.id);
      if (errPed && (!filas || filas.length === 0)) return { success: false, error: errPed.message };
    } else if (!filas || filas.length === 0) {
      return { success: false, error: 'Supabase no guardó el cambio. Revisa tu sesión e inténtalo de nuevo.' };
    }

    const actualizada: Venta = { ...venta, ...payload };
    try {
      const local = localStorage.getItem(STORAGE_KEY_VENTAS);
      const list: Venta[] = local ? JSON.parse(local) : [];
      localStorage.setItem(
        STORAGE_KEY_VENTAS,
        JSON.stringify(list.map((v) => (v.id === idOrCodigo || v.codigo === idOrCodigo ? actualizada : v)))
      );
    } catch {}

    return { success: true, data: actualizada };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error guardando el cambio' };
  }
}

/** Corrige un gasto ya registrado (concepto, monto, categoría o nota mal escritos). */
export async function actualizarGasto(
  id: string,
  cambios: { concepto: string; monto: number; categoria: string; notas: string | null }
): Promise<{ success: boolean; data?: Gasto; error?: string }> {
  try {
    const payload = {
      concepto: cambios.concepto.trim(),
      monto: Math.max(0, Number(cambios.monto) || 0),
      categoria: cambios.categoria,
      notas: (cambios.notas || '').trim() || null,
    };
    if (!payload.concepto) return { success: false, error: 'Escribe el concepto del gasto.' };
    const { data, error } = await supabase.from('gastos').update(payload).eq('id', id).select().maybeSingle();
    if (error) return { success: false, error: error.message };
    if (!data) return { success: false, error: 'Supabase no guardó el cambio. Revisa tu sesión e inténtalo de nuevo.' };
    try {
      const local = localStorage.getItem(STORAGE_KEY_GASTOS);
      if (local) {
        const list: Gasto[] = JSON.parse(local);
        localStorage.setItem(STORAGE_KEY_GASTOS, JSON.stringify(list.map((g) => (g.id === id ? (data as Gasto) : g))));
      }
    } catch {}
    return { success: true, data: data as Gasto };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error guardando el gasto' };
  }
}

export async function eliminarVenta(idOrCodigo: string): Promise<{ success: boolean; error?: string }> {
  const sinSesion = await exigirSesionParaBorrar();
  if (sinSesion) return { success: false, error: sinSesion };

  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrCodigo);
    const campo = isUuid ? 'id' : 'codigo';
    const rVenta = await supabase.from('ventas').delete().eq(campo, idOrCodigo);
    // Eliminar también de pedidos si fue almacenada allí
    const rPedido = await supabase.from('pedidos').delete().eq(campo, idOrCodigo);
    const fallo = primerErrorDeBorrado(rVenta, rPedido);
    if (fallo) return { success: false, error: 'No se pudo eliminar la venta en Supabase: ' + fallo };
  } catch (err: any) {
    return { success: false, error: 'No se pudo eliminar la venta en Supabase: ' + (err?.message || 'error de conexión') };
  }

  try {
    const local = localStorage.getItem(STORAGE_KEY_VENTAS);
    if (local) {
      const list: Venta[] = JSON.parse(local);
      const filtered = list.filter((v) => v.id !== idOrCodigo && v.codigo !== idOrCodigo);
      localStorage.setItem(STORAGE_KEY_VENTAS, JSON.stringify(filtered));
    }
  } catch {}

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel('alexstore_cross_sync');
      bc.postMessage({ type: 'VENTA_ELIMINADA', id: idOrCodigo });
      bc.close();
    }
  } catch {}

  return { success: true };
}

export async function eliminarTodasLasVentas(): Promise<{ success: boolean; error?: string }> {
  const sinSesion = await exigirSesionParaBorrar();
  if (sinSesion) return { success: false, error: sinSesion };

  try {
    const rVentas = await supabase.from('ventas').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    const rPedidos = await supabase.from('pedidos').delete().ilike('codigo', 'VNT-%');
    const fallo = primerErrorDeBorrado(rVentas, rPedidos);
    if (fallo) return { success: false, error: 'No se pudieron eliminar las ventas en Supabase: ' + fallo };
  } catch (err: any) {
    return { success: false, error: 'No se pudieron eliminar las ventas en Supabase: ' + (err?.message || 'error de conexión') };
  }
  try {
    localStorage.removeItem(STORAGE_KEY_VENTAS);
  } catch {}
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel('alexstore_cross_sync');
      bc.postMessage({ type: 'VENTAS_RESET' });
      bc.close();
    }
  } catch {}
  return { success: true };
}

export async function eliminarVentasPorIds(ids: string[]): Promise<{ success: boolean; error?: string }> {
  if (!ids || ids.length === 0) return { success: true };
  const sinSesion = await exigirSesionParaBorrar();
  if (sinSesion) return { success: false, error: sinSesion };

  try {
    // Los id son uuid; los que no lo son se buscan solo por código (evita errores de formato)
    const uuids = ids.filter((x) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x));
    const r1 = uuids.length ? await supabase.from('ventas').delete().in('id', uuids) : null;
    const r2 = await supabase.from('ventas').delete().in('codigo', ids);
    const r3 = uuids.length ? await supabase.from('pedidos').delete().in('id', uuids) : null;
    const r4 = await supabase.from('pedidos').delete().in('codigo', ids);
    const fallo = primerErrorDeBorrado(r1, r2, r3, r4);
    if (fallo) return { success: false, error: 'No se pudieron eliminar las ventas en Supabase: ' + fallo };
  } catch (err: any) {
    return { success: false, error: 'No se pudieron eliminar las ventas en Supabase: ' + (err?.message || 'error de conexión') };
  }
  try {
    const local = localStorage.getItem(STORAGE_KEY_VENTAS);
    if (local) {
      const list: Venta[] = JSON.parse(local);
      const filtered = list.filter((v) => !ids.includes(v.id || '') && !ids.includes(v.codigo));
      localStorage.setItem(STORAGE_KEY_VENTAS, JSON.stringify(filtered));
    }
  } catch {}
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel('alexstore_cross_sync');
      bc.postMessage({ type: 'VENTAS_UPDATED' });
      bc.close();
    }
  } catch {}
  return { success: true };
}

export async function eliminarCliente(telefonoONombre: string): Promise<{ success: boolean; error?: string }> {
  const sinSesion = await exigirSesionParaBorrar();
  if (sinSesion) return { success: false, error: sinSesion };

  try {
    const cleanPhone = telefonoONombre.replace(/\D/g, '');
    let filter = `cliente_nombre.eq.${telefonoONombre}`;
    if (cleanPhone.length >= 6) {
      filter = `cliente_telefono.ilike.%${cleanPhone}%,cliente_nombre.eq.${telefonoONombre}`;
    }
    const rPedidos = await supabase.from('pedidos').delete().or(filter);
    const rVentas = await supabase.from('ventas').delete().or(filter);
    const fallo = primerErrorDeBorrado(rPedidos, rVentas);
    if (fallo) return { success: false, error: 'No se pudo eliminar el cliente en Supabase: ' + fallo };
  } catch (e: any) {
    return { success: false, error: 'No se pudo eliminar el cliente en Supabase: ' + (e?.message || 'error de conexión') };
  }

  // Limpiar también de ventas locales asociadas al cliente
  try {
    const cleanPhone = telefonoONombre.replace(/\D/g, '');
    const local = localStorage.getItem(STORAGE_KEY_VENTAS);
    if (local) {
      const list: Venta[] = JSON.parse(local);
      const filtered = list.filter((v) => {
        const vPhone = (v.cliente_telefono || '').replace(/\D/g, '');
        if (cleanPhone && vPhone && (vPhone.includes(cleanPhone) || cleanPhone.includes(vPhone))) return false;
        if (v.cliente_nombre.toLowerCase() === telefonoONombre.toLowerCase()) return false;
        return true;
      });
      localStorage.setItem(STORAGE_KEY_VENTAS, JSON.stringify(filtered));
    }
  } catch {}

  return { success: true };
}

/**
 * Aprueba un pedido, descuenta existencias automáticamente de inventario y registra la venta en el panel de ventas
 */
export async function aprobarPedidoYDescontarStock(
  pedidoId: string,
  pedido: Pedido,
  aprobadoPor?: string
): Promise<{ success: boolean; data?: Venta; error?: string }> {
  try {
    const now = new Date().toISOString();
    const reviewer = aprobadoPor || 'Administrador';
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pedidoId);

    const cleanCode = (pedido.codigo || '').replace(/[^0-9]/g, '') || Math.floor(1000 + Math.random() * 9000);
    const codigoVenta = `VNT-${cleanCode}`;

    const ventaRecord: Venta = {
      id: `vnt_${cleanCode}`,
      codigo: codigoVenta,
      pedido_id: pedido.id || pedidoId,
      cliente_nombre: pedido.cliente_nombre || 'Cliente',
      cliente_telefono: pedido.cliente_telefono || null,
      metodo_pago: pedido.metodo_pago || 'transferencia',
      total: Number(pedido.total) || 0,
      monto_abonado: Number(pedido.total) || 0,
      saldo_pendiente: 0,
      estado_pago: 'completo',
      cajero_nombre: reviewer,
      registrado_por: reviewer,
      items: pedido.items || [],
      tipo: 'web',
      notas: `Venta generada automáticamente al aprobar el pedido ${pedido.codigo}. Comprobante verificado por: ${reviewer}`,
      creado_en: now,
    };

    // 1. Dual-write en tabla 'pedidos': actualizar estado a 'aprobado' e incrustar metadatos seguros de venta
    const rawNotas = pedido.notas || '';
    const cleanNotas = rawNotas.replace(/<!--ALEX_VENTA_META:[\s\S]*?-->/g, '').trim();
    const metaTag = `<!--ALEX_VENTA_META:${JSON.stringify({
      tipo: 'web',
      cajero_nombre: reviewer,
      monto_abonado: Number(pedido.total) || 0,
      saldo_pendiente: 0,
      estado_pago: 'completo',
      items: pedido.items || [],
    })}-->`;
    const finalNotas = cleanNotas ? `${cleanNotas}\n${metaTag}` : metaTag;

    const updateOrderPayload: any = {
      estado: 'aprobado',
      estado_pago: 'verificado',
      revisado_por: reviewer,
      revisado_en: now,
      actualizado_en: now,
      notas: finalNotas,
    };

    if (isUuid) {
      await supabase.from('pedidos').update(updateOrderPayload).eq('id', pedidoId);
    }
    if (pedido.codigo) {
      await supabase.from('pedidos').update(updateOrderPayload).eq('codigo', pedido.codigo);
    }

    // 2. Descontar stock automáticamente de cada producto o variante tanto en inventario como en productos
    if (pedido.items && pedido.items.length > 0) {
      for (const item of pedido.items) {
        const prodId = item.producto_id || item.id;
        const cant = Number(item.cantidad) || 1;
        if (prodId) {
          await descontarStockProducto(prodId, cant, item.variante_id, item.variante_titulo, item.talla);
        }
      }
    }

    // 3. Registrar en tabla 'ventas' de Supabase con adaptación de columnas
    try {
      const payloadVentas: any = {
        codigo: ventaRecord.codigo,
        pedido_id: isUuid ? pedidoId : (pedido.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pedido.id) ? pedido.id : null),
        cliente_nombre: ventaRecord.cliente_nombre,
        cliente_telefono: ventaRecord.cliente_telefono,
        metodo_pago: ventaRecord.metodo_pago,
        total: ventaRecord.total,
        monto_abonado: ventaRecord.total,
        saldo_pendiente: 0,
        estado_pago: 'completo',
        cajero_nombre: ventaRecord.cajero_nombre,
        registrado_por: ventaRecord.registrado_por,
        items: ventaRecord.items,
        tipo: ventaRecord.tipo,
        notas: ventaRecord.notas,
        creado_en: ventaRecord.creado_en,
      };

      let vRes = await supabase.from('ventas').insert([payloadVentas]).select().maybeSingle();

      if (vRes.error) {
        const errStr = (vRes.error.message || '').toLowerCase();
        console.warn('Aviso insertando venta en Supabase, adaptando columnas:', errStr);
        const stripCandidates = ['registrado_por', 'cajero_nombre', 'monto_abonado', 'saldo_pendiente', 'estado_pago', 'tipo', 'notas', 'items'];
        for (const col of stripCandidates) {
          if (errStr.includes(col)) {
            delete payloadVentas[col];
          }
        }
        vRes = await supabase.from('ventas').insert([payloadVentas]).select().maybeSingle();
      }

      if (!vRes.error && vRes.data?.id) {
        ventaRecord.id = vRes.data.id;
      }
    } catch (vErr) {
      console.warn('Aviso guardando venta aprobada en tabla ventas:', vErr);
    }

    // 4. Guardar también en localStorage para consistencia inmediata
    try {
      const local = localStorage.getItem(STORAGE_KEY_VENTAS);
      const list: Venta[] = local ? JSON.parse(local) : [];
      const updated = [ventaRecord, ...list.filter((v) => v.codigo !== codigoVenta)];
      localStorage.setItem(STORAGE_KEY_VENTAS, JSON.stringify(updated));
    } catch {}

    // 5. Emitir evento cross-browser a todas las pestañas y navegadores abiertos
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel('alexstore_cross_sync');
        bc.postMessage({ type: 'VENTA_NUEVA', venta: ventaRecord, pedidoId: pedido.id || pedidoId });
        bc.close();
      }
    } catch {}

    return { success: true, data: ventaRecord };
  } catch (err: any) {
    console.error('Error en aprobarPedidoYDescontarStock:', err);
    return { success: false, error: err?.message || 'Error al aprobar pedido y descontar stock' };
  }
}

// ==========================================
// GASTOS & BALANCE FINANCIERO
// ==========================================
const STORAGE_KEY_GASTOS = 'alexstore_local_gastos';

export async function getGastos(): Promise<Gasto[]> {
  try {
    const { data, error } = await supabase
      .from('gastos')
      .select('*')
      .order('fecha', { ascending: false });

    if (!error && data && data.length > 0) {
      try {
        localStorage.setItem(STORAGE_KEY_GASTOS, JSON.stringify(data));
      } catch {}
      return data as Gasto[];
    }
  } catch (err) {
    console.warn('Aviso cargando gastos de Supabase:', err);
  }

  try {
    const local = localStorage.getItem(STORAGE_KEY_GASTOS);
    if (local) {
      return JSON.parse(local) as Gasto[];
    }
  } catch {}

  return [];
}

export async function crearGasto(gasto: {
  concepto: string;
  monto: number;
  categoria: string;
  fecha?: string;
  notas?: string;
  creado_por?: string;
}): Promise<{ success: boolean; data?: Gasto; error?: string }> {
  const newId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `gst_${Date.now()}`;
  const fecha = gasto.fecha || new Date().toISOString();
  const newGastoRecord: Gasto = {
    id: newId,
    concepto: gasto.concepto.trim(),
    monto: Number(gasto.monto) || 0,
    categoria: gasto.categoria || 'Mercancía e Inventario',
    fecha,
    notas: gasto.notas?.trim() || null,
    creado_por: gasto.creado_por || 'Administrador',
    creado_en: new Date().toISOString(),
  };

  // 1. Intentar guardar en Supabase si la tabla existe (sin forzar ID inválido)
  try {
    const insertPayload: any = {
      concepto: newGastoRecord.concepto,
      monto: newGastoRecord.monto,
      categoria: newGastoRecord.categoria,
      fecha: newGastoRecord.fecha,
      notas: newGastoRecord.notas,
      creado_por: newGastoRecord.creado_por,
      creado_en: newGastoRecord.creado_en,
    };

    const { data, error } = await supabase
      .from('gastos')
      .insert([insertPayload])
      .select()
      .maybeSingle();

    if (!error && data) {
      try {
        const currentList = await getGastos();
        const updated = [data as Gasto, ...currentList.filter((g) => g.id !== data.id)];
        localStorage.setItem(STORAGE_KEY_GASTOS, JSON.stringify(updated));
      } catch {}
      return { success: true, data: data as Gasto };
    }
  } catch (err: any) {
    console.warn('Aviso insertando gasto en Supabase, guardando en local:', err);
  }

  // 2. Persistencia local garantizada para funcionamiento ininterrumpido
  try {
    const local = localStorage.getItem(STORAGE_KEY_GASTOS);
    const list: Gasto[] = local ? JSON.parse(local) : [];
    const updated = [newGastoRecord, ...list];
    localStorage.setItem(STORAGE_KEY_GASTOS, JSON.stringify(updated));
    return { success: true, data: newGastoRecord };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error guardando gasto' };
  }
}

export async function eliminarGasto(id: string): Promise<{ success: boolean; error?: string }> {
  const sinSesion = await exigirSesionParaBorrar();
  if (sinSesion) return { success: false, error: sinSesion };

  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    const r = isUuid
      ? await supabase.from('gastos').delete().eq('id', id)
      : await supabase.from('gastos').delete().eq('concepto', id);
    const fallo = errorDeBorrado(r);
    if (fallo) return { success: false, error: 'No se pudo eliminar el gasto en Supabase: ' + fallo };
  } catch (err: any) {
    return { success: false, error: 'No se pudo eliminar el gasto en Supabase: ' + (err?.message || 'error de conexión') };
  }

  try {
    const local = localStorage.getItem(STORAGE_KEY_GASTOS);
    if (local) {
      const list: Gasto[] = JSON.parse(local);
      const filtered = list.filter((g) => g.id !== id);
      localStorage.setItem(STORAGE_KEY_GASTOS, JSON.stringify(filtered));
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function eliminarTodosLosGastos(): Promise<{ success: boolean; error?: string }> {
  const sinSesion = await exigirSesionParaBorrar();
  if (sinSesion) return { success: false, error: sinSesion };

  try {
    const fallo = errorDeBorrado(
      await supabase.from('gastos').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    );
    if (fallo) return { success: false, error: 'No se pudieron eliminar los gastos en Supabase: ' + fallo };
  } catch (err: any) {
    return { success: false, error: 'No se pudieron eliminar los gastos en Supabase: ' + (err?.message || 'error de conexión') };
  }
  try {
    localStorage.removeItem(STORAGE_KEY_GASTOS);
  } catch {}
  return { success: true };
}

export async function eliminarGastosPorIds(ids: string[]): Promise<{ success: boolean; error?: string }> {
  if (!ids || ids.length === 0) return { success: true };
  const sinSesion = await exigirSesionParaBorrar();
  if (sinSesion) return { success: false, error: sinSesion };

  try {
    // Solo los id con formato uuid existen en Supabase (los demás son gastos guardados solo en este navegador)
    const uuids = ids.filter((x) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x));
    const fallo = uuids.length ? errorDeBorrado(await supabase.from('gastos').delete().in('id', uuids)) : null;
    if (fallo) return { success: false, error: 'No se pudieron eliminar los gastos en Supabase: ' + fallo };
  } catch (err: any) {
    return { success: false, error: 'No se pudieron eliminar los gastos en Supabase: ' + (err?.message || 'error de conexión') };
  }
  try {
    const local = localStorage.getItem(STORAGE_KEY_GASTOS);
    if (local) {
      const list: Gasto[] = JSON.parse(local);
      const filtered = list.filter((g) => !ids.includes(g.id || ''));
      localStorage.setItem(STORAGE_KEY_GASTOS, JSON.stringify(filtered));
    }
  } catch {}
  return { success: true };
}

// ==========================================
// CONTROL DE APERTURA Y CIERRE DE CAJA (SINCRONIZACIÓN MULTI-NAVEGADOR)
// ==========================================
const STORAGE_KEY_CAJA_ACTUAL = 'alexstore_local_caja_activa';
const STORAGE_KEY_CAJA_HISTORIAL = 'alexstore_local_caja_historial';
export const CAJA_SYNC_BROADCAST = 'alexstore_caja_channel';

function generateValidUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function broadcastCajaChange(sesion: RegistroCaja | null) {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(CAJA_SYNC_BROADCAST);
      bc.postMessage({ type: 'CAJA_UPDATED', sesion });
      bc.close();
    }
  } catch {}
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('caja-status-changed', { detail: sesion }));
    }
  } catch {}
}

export async function getSesionCajaActiva(): Promise<RegistroCaja | null> {
  let dbChecked = false;
  let explicitDbClosed = false;

  // 1. Intentar consultar en registros_caja de Supabase
  try {
    const { data, error } = await supabase
      .from('registros_caja')
      .select('*')
      .eq('estado', 'abierta')
      .order('fecha_apertura', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!error) {
      dbChecked = true;
      if (data && data.estado === 'abierta') {
        try { localStorage.setItem(STORAGE_KEY_CAJA_ACTUAL, JSON.stringify(data)); } catch {}
        return data as RegistroCaja;
      } else {
        // Consultar si el último registro de caja registrado en Supabase está cerrado
        const { data: ult, error: ultErr } = await supabase
          .from('registros_caja')
          .select('*')
          .order('fecha_apertura', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!ultErr && ult && ult.estado === 'cerrada') {
          explicitDbClosed = true;
        }
      }
    }
  } catch (err) {
    console.warn('Aviso consultando registros_caja en Supabase:', err);
  }

  // 2. Intentar consultar en caja_sesiones (por si fue creada con este nombre)
  try {
    const { data, error } = await supabase
      .from('caja_sesiones')
      .select('*')
      .eq('estado', 'abierta')
      .order('fecha_apertura', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!error) {
      dbChecked = true;
      if (data && data.estado === 'abierta') {
        try { localStorage.setItem(STORAGE_KEY_CAJA_ACTUAL, JSON.stringify(data)); } catch {}
        return data as RegistroCaja;
      }
    }
  } catch (err) {}

  // 3. Si la base de datos se consultó con éxito y confirmó explícitamente que la caja fue cerrada:
  if (dbChecked && explicitDbClosed) {
    // Si tenemos una sesión local abierta muy recientemente (hace menos de 15 seg), protegerla de latencia
    try {
      const local = localStorage.getItem(STORAGE_KEY_CAJA_ACTUAL);
      if (local) {
        const parsed = JSON.parse(local);
        if (parsed?.estado === 'abierta' && parsed.fecha_apertura) {
          const ageMs = Date.now() - new Date(parsed.fecha_apertura).getTime();
          if (ageMs < 15000) {
            return parsed as RegistroCaja;
          }
        }
      }
    } catch {}

    try { localStorage.removeItem(STORAGE_KEY_CAJA_ACTUAL); } catch {}
    return null;
  }

  // 4. Si la base de datos no está migrada aún o arrojó error de conexión, utilizar el estado local
  try {
    const local = localStorage.getItem(STORAGE_KEY_CAJA_ACTUAL);
    if (local) {
      const parsed = JSON.parse(local);
      if (parsed && parsed.estado === 'abierta') {
        return parsed as RegistroCaja;
      }
    }
  } catch {}

  return null;
}

export async function getHistorialCaja(limit = 100): Promise<RegistroCaja[]> {
  try {
    const { data, error } = await supabase
      .from('registros_caja')
      .select('*')
      .order('fecha_apertura', { ascending: false })
      .limit(limit);

    if (!error && data && data.length > 0) {
      try {
        localStorage.setItem(STORAGE_KEY_CAJA_HISTORIAL, JSON.stringify(data));
      } catch {}
      return data as RegistroCaja[];
    }
  } catch (err) {}

  try {
    const { data, error } = await supabase
      .from('caja_sesiones')
      .select('*')
      .order('fecha_apertura', { ascending: false })
      .limit(limit);

    if (!error && data && data.length > 0) {
      try {
        localStorage.setItem(STORAGE_KEY_CAJA_HISTORIAL, JSON.stringify(data));
      } catch {}
      return data as RegistroCaja[];
    }
  } catch (err) {}

  try {
    const local = localStorage.getItem(STORAGE_KEY_CAJA_HISTORIAL);
    if (local) return JSON.parse(local);
  } catch {}

  return [];
}

export async function abrirCaja(params: {
  monto_inicial?: number;
  abierto_por: string;
  usuario_id?: string | null;
  notas?: string;
}): Promise<{ success: boolean; data?: RegistroCaja; error?: string }> {
  try {
    const now = new Date().toISOString();
    const sessionId = generateValidUuid();
    const newSession: RegistroCaja = {
      id: sessionId,
      estado: 'abierta',
      monto_inicial: Number(params.monto_inicial) || 0,
      fecha_apertura: now,
      abierto_por: params.abierto_por,
      usuario_id: params.usuario_id || null,
      notas: params.notas || null,
      creado_en: now,
    };

    // Validar si el usuario_id tiene formato UUID para evitar rechazo en tablas estrictas
    const isValidUuid = (str?: string | null) =>
      typeof str === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
    const safeUsuarioId = isValidUuid(params.usuario_id) ? params.usuario_id : null;

    // 1. Guardar de inmediato en almacenamiento local para no perder el estado
    try {
      localStorage.setItem(STORAGE_KEY_CAJA_ACTUAL, JSON.stringify(newSession));
      const hist = await getHistorialCaja();
      const updated = [newSession, ...hist.filter((h) => h.id !== newSession.id)];
      localStorage.setItem(STORAGE_KEY_CAJA_HISTORIAL, JSON.stringify(updated));
    } catch {}

    // Notificar inmediatamente a otras pestañas del navegador
    broadcastCajaChange(newSession);

    // 2. Insertar en registros_caja de Supabase para reflejarse en todos los dispositivos y navegadores
    try {
      const payload: any = {
        id: newSession.id,
        estado: 'abierta',
        monto_inicial: newSession.monto_inicial,
        fecha_apertura: newSession.fecha_apertura,
        abierto_por: newSession.abierto_por,
        notas: newSession.notas,
        creado_en: newSession.creado_en,
      };
      if (safeUsuarioId) payload.usuario_id = safeUsuarioId;

      let { data, error } = await supabase
        .from('registros_caja')
        .insert([payload])
        .select()
        .maybeSingle();

      if (error) {
        console.warn('Reintentando insert en registros_caja sin id predefinido:', error.message);
        // Si falló por id o usuario_id, reintentar con campos esenciales
        delete payload.id;
        delete payload.usuario_id;
        const retry = await supabase.from('registros_caja').insert([payload]).select().maybeSingle();
        if (!retry.error && retry.data) {
          newSession.id = retry.data.id || newSession.id;
          try {
            localStorage.setItem(STORAGE_KEY_CAJA_ACTUAL, JSON.stringify(newSession));
          } catch {}
        }
      } else if (data) {
        newSession.id = data.id || newSession.id;
        try {
          localStorage.setItem(STORAGE_KEY_CAJA_ACTUAL, JSON.stringify(newSession));
        } catch {}
      }
    } catch (e) {
      console.warn('Aviso guardando en registros_caja:', e);
    }

    // 3. Insertar también en caja_sesiones por compatibilidad
    try {
      await supabase.from('caja_sesiones').insert([
        {
          id: newSession.id,
          estado: 'abierta',
          monto_inicial: newSession.monto_inicial,
          fecha_apertura: newSession.fecha_apertura,
          abierto_por: newSession.abierto_por,
          notas: newSession.notas,
        },
      ]);
    } catch (e) {}

    // 4. Registrar en auditoría
    await registrarMovimiento({
      usuario_id: safeUsuarioId || undefined,
      usuario_nombre: params.abierto_por,
      usuario_email: '',
      rol: 'cajero',
      accion: 'Apertura de Caja',
      modulo: 'caja',
      detalles: 'Abrió turno de caja.',
    });

    return { success: true, data: newSession };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function cerrarCaja(params: {
  sesionId: string;
  monto_final_real: number;
  monto_esperado: number;
  diferencia: number;
  cerrado_por: string;
  notas?: string;
}): Promise<{ success: boolean; data?: RegistroCaja; error?: string }> {
  try {
    const now = new Date().toISOString();
    const updatePayload = {
      estado: 'cerrada',
      monto_final_real: Number(params.monto_final_real) || 0,
      monto_esperado: Number(params.monto_esperado) || 0,
      diferencia: Number(params.diferencia) || 0,
      fecha_cierre: now,
      cerrado_por: params.cerrado_por,
      notas: params.notas || null,
    };

    // 1. Limpiar almacenamiento local inmediatamente y actualizar historial local
    try {
      localStorage.removeItem(STORAGE_KEY_CAJA_ACTUAL);
      const hist = await getHistorialCaja();
      const updated = hist.map((h) =>
        h.id === params.sesionId || h.estado === 'abierta' ? { ...h, ...updatePayload } : h
      );
      localStorage.setItem(STORAGE_KEY_CAJA_HISTORIAL, JSON.stringify(updated));
    } catch {}

    // Notificar inmediatamente a las demás pestañas
    broadcastCajaChange(null);

    // 2. Cerrar en registros_caja de Supabase
    try {
      if (params.sesionId) {
        await supabase.from('registros_caja').update(updatePayload).eq('id', params.sesionId);
      }
      await supabase.from('registros_caja').update(updatePayload).eq('estado', 'abierta');
    } catch (e) {
      console.warn('Aviso cerrando caja en registros_caja:', e);
    }

    // 3. Cerrar también en caja_sesiones
    try {
      if (params.sesionId) {
        await supabase.from('caja_sesiones').update(updatePayload).eq('id', params.sesionId);
      }
      await supabase.from('caja_sesiones').update(updatePayload).eq('estado', 'abierta');
    } catch (e) {}

    // 4. Registrar en auditoría
    await registrarMovimiento({
      usuario_nombre: params.cerrado_por,
      usuario_email: '',
      rol: 'cajero',
      accion: 'Cierre de Caja',
      modulo: 'caja',
      detalles: `Cerró turno de caja. Esperado: $${params.monto_esperado.toFixed(2)}, Contado: $${params.monto_final_real.toFixed(2)}, Diferencia: $${params.diferencia.toFixed(2)}.`,
    });

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function eliminarRegistroCaja(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const sinSesion = await exigirSesionParaBorrar();
    if (sinSesion) return { success: false, error: sinSesion };

    // 1. Eliminar de Supabase en registros_caja
    const rRegistros = await supabase.from('registros_caja').delete().eq('id', id);

    // 2. Eliminar de caja_sesiones y sesiones_caja por compatibilidad
    const rSesiones = await supabase.from('caja_sesiones').delete().eq('id', id);
    const rSesionesViejas = await supabase.from('sesiones_caja').delete().eq('id', id);

    const fallo = primerErrorDeBorrado(rRegistros, rSesiones, rSesionesViejas);
    if (fallo) return { success: false, error: 'No se pudo eliminar el registro de caja en Supabase: ' + fallo };

    // 3. Eliminar de almacenamiento local (historial)
    try {
      const local = localStorage.getItem(STORAGE_KEY_CAJA_HISTORIAL);
      if (local) {
        const hist: RegistroCaja[] = JSON.parse(local);
        const filtered = hist.filter((h) => h.id !== id);
        localStorage.setItem(STORAGE_KEY_CAJA_HISTORIAL, JSON.stringify(filtered));
      }
    } catch {}

    // 4. Si era la sesión de caja actualmente abierta, resetearla
    try {
      const actualStr = localStorage.getItem(STORAGE_KEY_CAJA_ACTUAL);
      if (actualStr) {
        const actual: RegistroCaja = JSON.parse(actualStr);
        if (actual.id === id) {
          localStorage.removeItem(STORAGE_KEY_CAJA_ACTUAL);
          broadcastCajaChange(null);
        }
      }
    } catch {}

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function vaciarHistorialCaja(): Promise<{ success: boolean; error?: string }> {
  try {
    const sinSesion = await exigirSesionParaBorrar();
    if (sinSesion) return { success: false, error: sinSesion };

    // 1. Eliminar registros en Supabase
    const rRegistros = await supabase.from('registros_caja').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    const rSesiones = await supabase.from('caja_sesiones').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    const rSesionesViejas = await supabase.from('sesiones_caja').delete().neq('id', '00000000-0000-0000-0000-000000000000');

    const fallo = primerErrorDeBorrado(rRegistros, rSesiones, rSesionesViejas);
    if (fallo) return { success: false, error: 'No se pudo vaciar el historial de caja en Supabase: ' + fallo };

    // 2. Limpiar historial local dejando solo la caja activa si la hay
    try {
      const actualStr = localStorage.getItem(STORAGE_KEY_CAJA_ACTUAL);
      if (actualStr) {
        localStorage.setItem(STORAGE_KEY_CAJA_HISTORIAL, JSON.stringify([JSON.parse(actualStr)]));
      } else {
        localStorage.removeItem(STORAGE_KEY_CAJA_HISTORIAL);
      }
    } catch {}

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ==========================================
// USUARIOS, ROLES Y PERMISOS DEL PANEL
// ==========================================

export async function getUsuarioActual(): Promise<UsuarioPanel | null> {
  try {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !session?.user) {
      return null;
    }

    const user = session.user;

    // 1. Consultar registro en la tabla de usuarios de Supabase
    try {
      const { data, error } = await supabase
        .from('usuarios')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      if (!error && data) {
        return data as UsuarioPanel;
      }
    } catch (e) {
      console.warn("Tabla usuarios aún no disponible en Supabase:", e);
    }

    // 2. Si no existe en la tabla aún, derivar según metadatos o email maestro
    const isMasterEmail =
      user.email?.toLowerCase().includes('admin') ||
      user.email?.toLowerCase().includes('alex') ||
      user.email?.toLowerCase().includes('pedro');
    const defaultRol: RolUsuario = isMasterEmail ? 'dueno' : 'cajero';

    const fallbackProfile: UsuarioPanel = {
      id: user.id,
      email: user.email || '',
      nombre: user.user_metadata?.nombre || user.email?.split('@')[0] || 'Administrador',
      rol: (user.user_metadata?.rol as RolUsuario) || defaultRol,
      activo: true,
      creado_en: user.created_at || new Date().toISOString(),
      actualizado_en: new Date().toISOString(),
    };

    // Intentar registrarlo en la tabla si ya existe
    try {
      await supabase.from('usuarios').upsert([
        {
          id: fallbackProfile.id,
          email: fallbackProfile.email,
          nombre: fallbackProfile.nombre,
          rol: fallbackProfile.rol,
          activo: fallbackProfile.activo,
        }
      ]);
    } catch {
      // Ignorar si la tabla no está creada aún en Supabase
    }

    return fallbackProfile;
  } catch (err) {
    console.warn("Error en getUsuarioActual:", err);
    return null;
  }
}

const STORAGE_KEY_LOCAL_USUARIOS = 'alexstore_local_usuarios';

export async function getUsuarios(): Promise<UsuarioPanel[]> {
  try {
    // 1. Intentar leer de perfiles_usuarios o usuarios en Supabase
    const [perfRes, userRes] = await Promise.all([
      supabase.from('perfiles_usuarios').select('*').order('creado_en', { ascending: false }),
      supabase.from('usuarios').select('*').order('creado_en', { ascending: false }),
    ]);

    const items = (perfRes.data && perfRes.data.length > 0) ? perfRes.data : (userRes.data || []);

    if (items && items.length > 0) {
      const list: UsuarioPanel[] = items.map((u: any) => ({
        id: u.id,
        email: u.email,
        nombre: u.nombre || u.email.split('@')[0],
        rol: (u.rol as RolUsuario) || 'cajero',
        activo: u.activo ?? true,
        creado_por: u.creado_por || 'Sistema',
        creado_en: u.creado_en || new Date().toISOString(),
        actualizado_en: u.actualizado_en,
      }));
      try {
        localStorage.setItem(STORAGE_KEY_LOCAL_USUARIOS, JSON.stringify(list));
      } catch {}
      return list;
    }
  } catch (err) {
    console.warn("Error cargando usuarios de Supabase:", err);
  }

  // Fallback a localStorage
  try {
    const local = localStorage.getItem(STORAGE_KEY_LOCAL_USUARIOS);
    if (local) {
      return JSON.parse(local);
    }
  } catch {}

  const defaultList: UsuarioPanel[] = [
    {
      id: 'usr_dueno_inicial',
      email: 'admin@alexmstore.com',
      nombre: 'Dueño AlexStore',
      rol: 'dueno',
      activo: true,
      creado_en: new Date().toISOString(),
      creado_por: 'Sistema Inicial',
    },
    {
      id: 'usr_cajero_inicial',
      email: 'cajero@alexmstore.com',
      nombre: 'Trabajador / Mostrador',
      rol: 'cajero',
      activo: true,
      creado_en: new Date().toISOString(),
      creado_por: 'admin@alexmstore.com',
    },
  ];
  try {
    localStorage.setItem(STORAGE_KEY_LOCAL_USUARIOS, JSON.stringify(defaultList));
  } catch {}
  return defaultList;
}

export async function crearUsuarioPanel(data: {
  email: string;
  password: string;
  nombre: string;
  rol: RolUsuario;
  creadoPorEmail?: string;
}): Promise<{ success: boolean; data?: UsuarioPanel; error?: string }> {
  try {
    const cleanEmail = data.email.trim().toLowerCase();
    const cleanNombre = data.nombre.trim();
    const cleanPass = data.password.trim();

    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, error: 'Ingresa un correo electrónico válido.' };
    }
    if (!cleanPass || cleanPass.length < 6) {
      return { success: false, error: 'La contraseña debe tener al menos 6 caracteres para registrar en Supabase Authentication.' };
    }

    // 1. Crear la cuenta en Supabase Authentication usando un cliente aislado
    // (para no cerrar la sesión ni afectar el token del administrador actual en el navegador)
    const tempClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data: authData, error: authErr } = await tempClient.auth.signUp({
      email: cleanEmail,
      password: cleanPass,
      options: {
        data: {
          nombre: cleanNombre,
          rol: data.rol,
        },
      },
    });

    // Si ya existe en auth o da error, no detener el registro en perfiles si es duplicado recuperable
    if (authErr && !authErr.message.toLowerCase().includes('already registered')) {
      console.warn("Aviso en auth.signUp:", authErr.message);
    }

    const newUserId = authData?.user?.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `usr_${Date.now()}`);
    const fechaActual = new Date().toISOString();

    const newRecord: UsuarioPanel = {
      id: newUserId,
      email: cleanEmail,
      nombre: cleanNombre,
      rol: data.rol,
      activo: true,
      creado_por: data.creadoPorEmail || 'Dueño',
      creado_en: fechaActual,
      actualizado_en: fechaActual,
    };

    // 2. Insertar / Upsert simultáneo en ambas tablas de perfiles de Supabase
    try {
      await Promise.all([
        supabase.from('usuarios').upsert([
          {
            id: newRecord.id,
            email: newRecord.email,
            nombre: newRecord.nombre,
            rol: newRecord.rol,
            activo: newRecord.activo,
            creado_por: newRecord.creado_por,
            creado_en: newRecord.creado_en,
            actualizado_en: newRecord.actualizado_en,
          }
        ], { onConflict: 'email' }),
        supabase.from('perfiles_usuarios').upsert([
          {
            id: newRecord.id,
            email: newRecord.email,
            nombre: newRecord.nombre,
            rol: newRecord.rol,
            activo: newRecord.activo,
            creado_por: newRecord.creado_por,
            creado_en: newRecord.creado_en,
            actualizado_en: newRecord.actualizado_en,
          }
        ], { onConflict: 'email' })
      ]);
    } catch (dbErr: any) {
      console.warn("Aviso guardando en tablas usuarios/perfiles_usuarios:", dbErr?.message);
    }

    // 3. Persistencia local inmediata garantizada
    try {
      const local = localStorage.getItem(STORAGE_KEY_LOCAL_USUARIOS);
      const list: UsuarioPanel[] = local ? JSON.parse(local) : [];
      const updated = [newRecord, ...list.filter((u) => u.email !== cleanEmail)];
      localStorage.setItem(STORAGE_KEY_LOCAL_USUARIOS, JSON.stringify(updated));
    } catch {}

    return { success: true, data: newRecord };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al crear usuario en Supabase' };
  }
}

export async function cambiarEstadoUsuario(
  userId: string,
  activo: boolean,
  actorEmail?: string
): Promise<{ success: boolean; error?: string }> {
  const fecha = new Date().toISOString();
  try {
    await Promise.all([
      supabase.from('usuarios').update({ activo, actualizado_por: actorEmail || null, actualizado_en: fecha }).eq('id', userId),
      supabase.from('perfiles_usuarios').update({ activo, actualizado_por: actorEmail || null, actualizado_en: fecha }).eq('id', userId),
    ]);
  } catch (err) {
    console.warn("Aviso actualizando estado en Supabase:", err);
  }

  try {
    const local = localStorage.getItem(STORAGE_KEY_LOCAL_USUARIOS);
    if (local) {
      const list: UsuarioPanel[] = JSON.parse(local);
      const updated = list.map((u) => (u.id === userId ? { ...u, activo, actualizado_en: fecha } : u));
      localStorage.setItem(STORAGE_KEY_LOCAL_USUARIOS, JSON.stringify(updated));
    }
  } catch {}

  return { success: true };
}

export async function cambiarRolUsuario(
  userId: string,
  nuevoRol: RolUsuario,
  actorEmail?: string
): Promise<{ success: boolean; error?: string }> {
  const fecha = new Date().toISOString();
  try {
    await Promise.all([
      supabase.from('usuarios').update({ rol: nuevoRol, actualizado_por: actorEmail || null, actualizado_en: fecha }).eq('id', userId),
      supabase.from('perfiles_usuarios').update({ rol: nuevoRol, actualizado_por: actorEmail || null, actualizado_en: fecha }).eq('id', userId),
    ]);
  } catch (err) {
    console.warn("Aviso actualizando rol en Supabase:", err);
  }

  try {
    const local = localStorage.getItem(STORAGE_KEY_LOCAL_USUARIOS);
    if (local) {
      const list: UsuarioPanel[] = JSON.parse(local);
      const updated = list.map((u) => (u.id === userId ? { ...u, rol: nuevoRol, actualizado_en: fecha } : u));
      localStorage.setItem(STORAGE_KEY_LOCAL_USUARIOS, JSON.stringify(updated));
    }
  } catch {}

  return { success: true };
}

export async function eliminarUsuarioPanel(userId: string): Promise<{ success: boolean; error?: string }> {
  const sinSesion = await exigirSesionParaBorrar();
  if (sinSesion) return { success: false, error: sinSesion };

  try {
    const resultados = await Promise.all([
      supabase.from('usuarios').delete().eq('id', userId),
      supabase.from('perfiles_usuarios').delete().eq('id', userId),
    ]);
    const fallo = primerErrorDeBorrado(...resultados);
    if (fallo) return { success: false, error: 'No se pudo eliminar el usuario en Supabase: ' + fallo };
  } catch (err: any) {
    return { success: false, error: 'No se pudo eliminar el usuario en Supabase: ' + (err?.message || 'error de conexión') };
  }

  try {
    const local = localStorage.getItem(STORAGE_KEY_LOCAL_USUARIOS);
    if (local) {
      const list: UsuarioPanel[] = JSON.parse(local);
      const updated = list.filter((u) => u.id !== userId);
      localStorage.setItem(STORAGE_KEY_LOCAL_USUARIOS, JSON.stringify(updated));
    }
  } catch {}

  return { success: true };
}

export async function cerrarSesion(): Promise<void> {
  try {
    await supabase.auth.signOut();
  } catch (e) {
    console.warn("Error al cerrar sesión:", e);
  }
}

// ==========================================
// STORAGE: SUBIDA DE FOTOS Y COMPROBANTES
// ==========================================
export async function subirFotoStorage(
  file: File | Blob,
  bucket = 'comprobantes',
  fileNameOverride?: string
): Promise<{ url: string | null; path?: string; fileName?: string; error?: string }> {
  try {
    // 1. Validación de tamaño (máximo 10MB)
    const MAX_SIZE = 10 * 1024 * 1024; // 10MB
    if ('size' in file && file.size > MAX_SIZE) {
      return {
        url: null,
        error: `El archivo excede el tamaño máximo permitido de 10MB (${(file.size / (1024 * 1024)).toFixed(1)}MB). Por favor selecciona una imagen más liviana.`,
      };
    }

    const rawExt = (file as File).name?.split('.').pop() || 'jpg';
    const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const cleanExt = ['jpg', 'jpeg', 'png', 'webp', 'pdf'].includes(ext) ? ext : 'jpg';
    const fileName =
      fileNameOverride || `${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${cleanExt}`;
    const filePath = bucket === 'comprobantes' ? `recibos/${fileName}` : `productos/${fileName}`;
    const publicUrl = `https://unvqhdetppbtpkanaklo.supabase.co/storage/v1/object/public/${bucket}/${filePath}`;
    const mimeType =
      file.type && (file.type.startsWith('image/') || file.type === 'application/pdf')
        ? file.type
        : cleanExt === 'pdf'
        ? 'application/pdf'
        : 'image/jpeg';

    // 2. Direct REST upload using SUPABASE_ANON_KEY (garantiza persistencia inmediata)
    const uploadEndpoint = `https://unvqhdetppbtpkanaklo.supabase.co/storage/v1/object/${bucket}/${filePath}`;
    try {
      const res = await fetch(uploadEndpoint, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': mimeType,
          // Los comprobantes nunca reemplazan un archivo existente (la carpeta es privada)
          'x-upsert': bucket === 'comprobantes' ? 'false' : 'true',
        },
        body: file,
      });

      if (res.ok) {
        return { url: publicUrl, path: filePath, fileName };
      }
    } catch (fetchErr) {
      console.warn('REST upload attempt failed, falling back to SDK:', fetchErr);
    }

    // 3. Fallback: supabase storage client upload
    const { error: uploadError } = await supabase.storage
      .from(bucket)
      .upload(filePath, file, {
        cacheControl: '3600',
        contentType: mimeType,
        upsert: bucket !== 'comprobantes',
      });

    if (!uploadError) {
      const { data: pubData } = supabase.storage.from(bucket).getPublicUrl(filePath);
      return {
        url: pubData?.publicUrl || publicUrl,
        path: filePath,
        fileName,
      };
    }

    if (bucket === 'comprobantes') {
      // No se subió: no devolver un enlace a un archivo que no existe
      return { url: null, error: 'No se pudo subir la foto del comprobante. Revisa tu conexión e inténtalo de nuevo.' };
    }
    return { url: publicUrl, path: filePath, fileName };
  } catch (err: any) {
    console.error("Error subiendo foto a Supabase Storage:", err);
    return { url: null, error: err?.message || 'Error al subir comprobante a Supabase Storage' };
  }
}

/**
 * Permite descargar un comprobante o imagen directamente desde el panel
 */
export async function descargarArchivo(url: string, nombreArchivo?: string): Promise<void> {
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = nombreArchivo || `comprobante_${Date.now()}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(blobUrl);
  } catch (e) {
    console.warn("Fallo descarga directa blob, abriendo ventana:", e);
    window.open(url, '_blank');
  }
}

// ==========================================
// REGISTRO DE MOVIMIENTOS Y AUDITORÍA DE TRABAJADORES
// ==========================================
const LOCAL_STORAGE_MOVIMIENTOS = 'alexstore_movimientos_trabajadores';

/**
 * Registra una acción / movimiento realizado por un trabajador o usuario del sistema
 */
export async function registrarMovimiento(mov: {
  usuario_id?: string | null;
  usuario_nombre: string;
  usuario_email: string;
  rol: string;
  accion: string;
  modulo?: string | null;
  detalles?: string | null;
  ip_address?: string | null;
}): Promise<{ success: boolean; data?: MovimientoTrabajador; error?: string }> {
  const nuevoRegistro: MovimientoTrabajador = {
    id: `mov_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    usuario_id: mov.usuario_id || null,
    usuario_nombre: mov.usuario_nombre,
    usuario_email: mov.usuario_email,
    rol: mov.rol,
    accion: mov.accion,
    modulo: mov.modulo || 'general',
    detalles: mov.detalles || null,
    ip_address: mov.ip_address || null,
    creado_en: new Date().toISOString(),
  };

  // 1. Guardar siempre en localStorage para persistencia y respaldo inmediato
  try {
    const local = localStorage.getItem(LOCAL_STORAGE_MOVIMIENTOS);
    const list: MovimientoTrabajador[] = local ? JSON.parse(local) : [];
    list.unshift(nuevoRegistro);
    // Limitar a los últimos 300 movimientos localmente
    localStorage.setItem(LOCAL_STORAGE_MOVIMIENTOS, JSON.stringify(list.slice(0, 300)));
  } catch (e) {
    console.warn('Error guardando movimiento local:', e);
  }

  // 2. Intentar guardar en la tabla public.movimientos_trabajadores de Supabase
  try {
    const { data, error } = await supabase
      .from('movimientos_trabajadores')
      .insert([
        {
          usuario_id: nuevoRegistro.usuario_id,
          usuario_nombre: nuevoRegistro.usuario_nombre,
          usuario_email: nuevoRegistro.usuario_email,
          rol: nuevoRegistro.rol,
          accion: nuevoRegistro.accion,
          modulo: nuevoRegistro.modulo,
          detalles: nuevoRegistro.detalles,
          ip_address: nuevoRegistro.ip_address,
          creado_en: nuevoRegistro.creado_en,
        },
      ])
      .select();

    if (!error && data && data[0]) {
      return { success: true, data: data[0] as MovimientoTrabajador };
    }
  } catch (err: any) {
    console.warn('Tabla movimientos_trabajadores aún no migrada o error en Supabase:', err?.message);
  }

  return { success: true, data: nuevoRegistro };
}

/**
 * Obtiene la lista completa de movimientos ordenados por fecha descendente
 */
export async function getMovimientosTrabajadores(limit = 150): Promise<MovimientoTrabajador[]> {
  try {
    const { data, error } = await supabase
      .from('movimientos_trabajadores')
      .select('*')
      .order('creado_en', { ascending: false })
      .limit(limit);

    if (!error && data && data.length > 0) {
      // Sincronizar en localStorage
      try {
        localStorage.setItem(LOCAL_STORAGE_MOVIMIENTOS, JSON.stringify(data));
      } catch {}
      return data as MovimientoTrabajador[];
    }
  } catch (err) {
    console.warn('Aviso consultando movimientos_trabajadores en Supabase:', err);
  }

  // Fallback a localStorage
  try {
    const local = localStorage.getItem(LOCAL_STORAGE_MOVIMIENTOS);
    if (local) {
      return JSON.parse(local);
    }
  } catch {}

  return [];
}

/**
 * Elimina un registro de movimiento individual
 */
export async function eliminarMovimiento(id: string): Promise<{ success: boolean; error?: string }> {
  const sinSesion = await exigirSesionParaBorrar();
  if (sinSesion) return { success: false, error: sinSesion };

  try {
    const fallo = errorDeBorrado(await supabase.from('movimientos_trabajadores').delete().eq('id', id));
    if (fallo) return { success: false, error: 'No se pudo eliminar el movimiento en Supabase: ' + fallo };
  } catch (e: any) {
    return { success: false, error: 'No se pudo eliminar el movimiento en Supabase: ' + (e?.message || 'error de conexión') };
  }

  try {
    const local = localStorage.getItem(LOCAL_STORAGE_MOVIMIENTOS);
    if (local) {
      const list: MovimientoTrabajador[] = JSON.parse(local);
      localStorage.setItem(
        LOCAL_STORAGE_MOVIMIENTOS,
        JSON.stringify(list.filter((m) => m.id !== id))
      );
    }
  } catch {}

  return { success: true };
}

/**
 * Limpia el historial completo de movimientos (solo Dueño)
 */
export async function limpiarHistorialMovimientos(): Promise<{ success: boolean; error?: string }> {
  const sinSesion = await exigirSesionParaBorrar();
  if (sinSesion) return { success: false, error: sinSesion };

  try {
    const fallo = errorDeBorrado(
      await supabase.from('movimientos_trabajadores').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    );
    if (fallo) return { success: false, error: 'No se pudo vaciar el historial de movimientos en Supabase: ' + fallo };
  } catch (e: any) {
    return { success: false, error: 'No se pudo vaciar el historial de movimientos en Supabase: ' + (e?.message || 'error de conexión') };
  }

  try {
    localStorage.removeItem(LOCAL_STORAGE_MOVIMIENTOS);
  } catch {}

  return { success: true };
}

