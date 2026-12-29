/**
 * SupermercadoScanView
 * MVP: Escáner de códigos de barra via cámara del navegador.
 * Usa ZXing (BrowserMultiFormatReader) — soporta 1D y 2D.
 * Ruta: /supermercado/scan
 */
import { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { BrowserMultiFormatReader } from '@zxing/browser';
import type { IScannerControls } from '@zxing/browser';
import { NotFoundException } from '@zxing/library';
import { ArrowLeft, Camera, RefreshCw, Package, Link2, Check, X, Search } from 'lucide-react';
import { apiFetch } from './supermercado/api';
import { Logger } from '../utils/logger';
import { mutationErrorToast } from '../services/mutationErrorToast.service';

// ─── Types ───────────────────────────────────────────────────
interface ScanResult {
  text: string;
  format: string;
  timestamp: Date;
}

interface MatchedProduct {
  id: number;
  name: string;
  sectionName: string;
  alias: string | null;
  preferredStore: string | null;
  barcodes: { code: string; brand: string }[] | null;
}


// ─── Component ───────────────────────────────────────────────
export function SupermercadoScanView() {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const readerRef = useRef<BrowserMultiFormatReader | null>(null);

  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedCamera, setSelectedCamera] = useState<string | undefined>(undefined);
  const [history, setHistory] = useState<ScanResult[]>([]);

  // Lookup
  const [matchedProduct, setMatchedProduct] = useState<MatchedProduct | null | 'not-found'>(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  // Picker (asociar)
  const [showPicker, setShowPicker] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerBrand, setPickerBrand] = useState('');
  const [allProducts, setAllProducts] = useState<MatchedProduct[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [associating, setAssociating] = useState(false);
  const [associateOk, setAssociateOk] = useState(false);

  // Guards contra carreras: id de la última búsqueda, último código escaneado y
  // sesión de cámara vigente (para detener controles que llegan tarde).
  const lookupSeqRef = useRef(0);
  const lastScanRef = useRef<{ code: string; at: number } | null>(null);
  const scanSessionRef = useRef(0);

  const lookupProduct = useCallback(async (code: string) => {
    const seq = ++lookupSeqRef.current;
    setLookupLoading(true);
    setMatchedProduct(null);
    setAssociateOk(false);
    try {
      const variants: MatchedProduct[] = await apiFetch(
        `/variants?barcode=${encodeURIComponent(code)}`
      );
      if (seq !== lookupSeqRef.current) return;
      setMatchedProduct(variants.length > 0 ? variants[0] : 'not-found');
    } catch (error) {
      if (seq !== lookupSeqRef.current) return;
      Logger.error('Barcode lookup failed', error);
      mutationErrorToast.notify('No se pudo buscar el código de barras. Revisa la conexión e inténtalo de nuevo.');
      setMatchedProduct(null);
    } finally {
      if (seq === lookupSeqRef.current) setLookupLoading(false);
    }
  }, []);

  // Cargar todos los productos para el picker (lazy, solo una vez)
  const openPicker = useCallback(async () => {
    setShowPicker(true);
    setPickerSearch('');
    setPickerBrand('');
    if (allProducts.length > 0) return;
    setPickerLoading(true);
    try {
      const data = await apiFetch('/products?includeInactive=true');
      setAllProducts(data);
    } catch (error) {
      Logger.error('Failed to load products for picker', error);
      mutationErrorToast.notify('No se pudo cargar la lista de productos. Cierra y vuelve a abrir el selector.');
    } finally {
      setPickerLoading(false);
    }
  }, [allProducts.length]);

  // Asociar barcode a un producto existente
  const associateBarcode = useCallback(async (product: MatchedProduct) => {
    if (!result) return;
    setAssociating(true);
    try {
      const existing: { code: string; brand: string }[] = product.barcodes ?? [];
      const already = existing.some(b => b.code === result.text);
      const updated = already
        ? existing
        : [...existing, { code: result.text, brand: pickerBrand.trim() }];
      const saved: MatchedProduct = await apiFetch(`/products/${product.id}`, {
        method: 'PUT',
        body: JSON.stringify({ barcodes: updated }),
      });
      setMatchedProduct(saved);
      setShowPicker(false);
      setAssociateOk(true);
      // Actualizar cache local
      setAllProducts(prev => prev.map(p => p.id === saved.id ? saved : p));
    } catch (e) {
      Logger.error('Failed to associate barcode', e);
      mutationErrorToast.notify('No se pudo asociar el código al producto. Inténtalo de nuevo.');
    } finally {
      setAssociating(false);
    }
  }, [result, pickerBrand]);

  // ── Cámaras ──────────────────────────────────────────────
  useEffect(() => {
    BrowserMultiFormatReader.listVideoInputDevices()
      .then((devices) => {
        setCameras(devices);
        const back = devices.find((d) => /back|rear|environment/i.test(d.label));
        setSelectedCamera(back?.deviceId ?? devices[0]?.deviceId);
      })
      .catch(() => setError('No se pudo acceder a la lista de cámaras.'));
  }, []);

  // ── Iniciar escaneo ──────────────────────────────────────
  const startScanning = useCallback(async () => {
    if (!videoRef.current) return;
    if (controlsRef.current) { controlsRef.current.stop(); controlsRef.current = null; }
    setError(null);
    setScanning(true);
    const session = ++scanSessionRef.current;
    const reader = new BrowserMultiFormatReader();
    readerRef.current = reader;
    try {
      const controls = await reader.decodeFromVideoDevice(
        selectedCamera,
        videoRef.current,
        (res, err) => {
          if (res) {
            // ZXing dispara el callback en cada frame: ignorar el mismo código por 4s.
            const code = res.getText();
            const now = Date.now();
            const last = lastScanRef.current;
            if (last && last.code === code && now - last.at < 4000) return;
            lastScanRef.current = { code, at: now };
            const scan: ScanResult = {
              text: res.getText(),
              format: res.getBarcodeFormat().toString(),
              timestamp: new Date(),
            };
            setResult(scan);
            setHistory((prev) => [scan, ...prev].slice(0, 10));
            lookupProduct(res.getText());
          }
          if (err && !(err instanceof NotFoundException)) {
            console.warn('[ZXing]', err.message);
          }
        }
      );
      // Si la vista se desmontó o se cambió de cámara mientras esperábamos,
      // esta sesión ya no es la vigente: apagar la cámara en vez de dejarla viva.
      if (session !== scanSessionRef.current) { controls.stop(); return; }
      controlsRef.current = controls;
    } catch (e: unknown) {
      if (session !== scanSessionRef.current) return;
      setError(`Error al iniciar cámara: ${e instanceof Error ? e.message : String(e)}`);
      setScanning(false);
    }
  }, [selectedCamera, lookupProduct]);

  const stopScanning = useCallback(() => {
    scanSessionRef.current++;
    if (controlsRef.current) { controlsRef.current.stop(); controlsRef.current = null; }
    setScanning(false);
  }, []);

  useEffect(() => {
    if (selectedCamera) startScanning();
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps -- contador, no un nodo DOM
      scanSessionRef.current++;
      if (controlsRef.current) { controlsRef.current.stop(); controlsRef.current = null; }
    };
  }, [selectedCamera]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCameraChange = (deviceId: string) => { stopScanning(); setSelectedCamera(deviceId); };

  // Productos filtrados para el picker
  const pickerFiltered = allProducts.filter(p => {
    const q = pickerSearch.toLowerCase();
    return !q || p.name.toLowerCase().includes(q) || (p.sectionName ?? '').toLowerCase().includes(q);
  });

  return (
    <div className="min-h-dvh bg-gray-950 text-white flex flex-col">
      {/* Header */}
      <header className="flex items-center gap-3 px-4 py-3 bg-gray-900 border-b border-gray-800">
        <button
          onClick={() => { stopScanning(); navigate('/supermercado'); }}
          className="flex items-center gap-1 min-h-11 text-gray-300 hover:text-white transition-colors"
        >
          <ArrowLeft size={20} />
          <span className="text-sm">Volver</span>
        </button>
        <div className="flex-1 text-center">
          <h1 className="text-base font-semibold tracking-wide">📦 Escáner de Código de Barras</h1>
        </div>
        <button
          onClick={scanning ? stopScanning : startScanning}
          aria-label={scanning ? 'Detener cámara' : 'Reiniciar cámara'}
          className="flex items-center justify-center min-h-11 min-w-11 text-gray-300 hover:text-white transition-colors"
          title={scanning ? 'Detener' : 'Reiniciar'}
        >
          <RefreshCw size={18} className={scanning ? 'animate-spin' : ''} />
        </button>
      </header>

      {/* Selector de cámara */}
      {cameras.length > 1 && (
        <div className="bg-gray-900 px-4 py-2 flex gap-2 overflow-x-auto">
          {cameras.map((cam) => (
            <button
              key={cam.deviceId}
              onClick={() => handleCameraChange(cam.deviceId)}
              className={`text-xs px-3 py-1.5 rounded-full whitespace-nowrap transition-colors ${
                selectedCamera === cam.deviceId
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
              }`}
            >
              {cam.label || `Cámara ${cameras.indexOf(cam) + 1}`}
            </button>
          ))}
        </div>
      )}

      {/* Visor */}
      <div className="relative flex-1 flex flex-col items-center justify-start bg-black">
        <div className="relative w-full max-w-lg aspect-video bg-black">
          <video
            ref={videoRef}
            className="w-full h-full object-cover"
            style={{ transform: 'scaleX(-1)' }}
            playsInline
            muted
          />
          {scanning && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="relative w-3/4 h-1/2">
                <span className="absolute top-0 left-0 w-6 h-6 border-t-4 border-l-4 border-green-400 rounded-tl" />
                <span className="absolute top-0 right-0 w-6 h-6 border-t-4 border-r-4 border-green-400 rounded-tr" />
                <span className="absolute bottom-0 left-0 w-6 h-6 border-b-4 border-l-4 border-green-400 rounded-bl" />
                <span className="absolute bottom-0 right-0 w-6 h-6 border-b-4 border-r-4 border-green-400 rounded-br" />
                <div className="absolute inset-x-0 h-0.5 bg-green-400 opacity-80 animate-scan" />
              </div>
            </div>
          )}
          {!scanning && !error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70">
              <Camera size={48} className="text-gray-500" />
              <p className="text-gray-400 text-sm">Cámara detenida</p>
              <button onClick={startScanning} className="px-4 py-2 bg-blue-600 rounded-lg text-sm hover:bg-blue-500 transition-colors">
                Iniciar cámara
              </button>
            </div>
          )}
          {error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 px-6">
              <p className="text-red-400 text-sm text-center">⚠️ {error}</p>
              <button onClick={startScanning} className="px-4 py-2 bg-red-700 rounded-lg text-sm hover:bg-red-600 transition-colors">
                Reintentar
              </button>
            </div>
          )}
        </div>

        {/* Resultado */}
        <div className="w-full max-w-lg px-4 mt-4">
          {result ? (
            <div className="bg-green-950 border border-green-700 rounded-xl p-4">
              {/* Código */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-green-400 font-medium mb-1 uppercase tracking-wide">
                    ✅ Código detectado
                  </p>
                  <p className="text-2xl font-mono font-bold text-white break-all leading-tight">
                    {result.text}
                  </p>
                  <p className="text-xs text-green-500 mt-1">
                    {result.format} · {result.timestamp.toLocaleTimeString()}
                  </p>
                </div>
                <button
                  onClick={() => navigator.clipboard?.writeText(result.text)}
                  className="shrink-0 text-xs text-green-400 hover:text-white bg-green-900 hover:bg-green-800 px-2 py-1 rounded-sm transition-colors"
                >
                  Copiar
                </button>
              </div>

              {/* Estado del producto */}
              <div className="mt-3 pt-3 border-t border-green-900">
                {lookupLoading && (
                  <p className="text-xs text-green-500 flex items-center gap-1">
                    <RefreshCw size={12} className="animate-spin" /> Buscando producto...
                  </p>
                )}

                {/* Asociado OK (recién guardado) */}
                {associateOk && matchedProduct && matchedProduct !== 'not-found' && (
                  <div className="flex items-center gap-2 text-green-400 text-xs mb-2">
                    <Check size={14} /> Asociado correctamente
                  </div>
                )}

                {/* Producto encontrado */}
                {!lookupLoading && matchedProduct && matchedProduct !== 'not-found' && (
                  <div className="flex items-center gap-2">
                    <Package size={16} className="text-green-400 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-white">{matchedProduct.name}</p>
                      <p className="text-xs text-green-500">
                        {matchedProduct.sectionName}
                        {matchedProduct.alias && ` · ${matchedProduct.alias}`}
                        {matchedProduct.preferredStore && ` · ${matchedProduct.preferredStore}`}
                      </p>
                    </div>
                  </div>
                )}

                {/* No encontrado → botón asociar */}
                {!lookupLoading && matchedProduct === 'not-found' && !showPicker && (
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-gray-500 italic">Sin producto asociado</p>
                    <button
                      onClick={openPicker}
                      className="flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 bg-blue-950 hover:bg-blue-900 px-3 py-1.5 rounded-lg transition-colors font-medium"
                    >
                      <Link2 size={12} /> Asociar producto
                    </button>
                  </div>
                )}

                {/* Picker inline */}
                {showPicker && (
                  <div className="mt-2 bg-gray-900 rounded-xl overflow-hidden border border-gray-700">
                    {/* Header picker */}
                    <div className="flex items-center justify-between px-3 py-2 bg-gray-800">
                      <span className="text-xs font-semibold text-gray-300">¿A qué producto pertenece?</span>
                      <button onClick={() => setShowPicker(false)} aria-label="Cerrar lista" className="min-h-11 min-w-11 flex items-center justify-center text-gray-400 hover:text-white">
                        <X size={14} aria-hidden="true" />
                      </button>
                    </div>

                    {/* Marca opcional */}
                    <div className="px-3 pt-2 pb-1">
                      <input
                        type="text"
                        value={pickerBrand}
                        onChange={e => setPickerBrand(e.target.value)}
                        placeholder="Marca de esta versión (opcional, ej: Maseca)"
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-gray-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                      />
                    </div>

                    {/* Búsqueda */}
                    <div className="px-3 pb-1 flex items-center gap-2 bg-gray-900">
                      <Search size={13} className="text-gray-500 shrink-0" />
                      <input
                        type="text"
                        value={pickerSearch}
                        onChange={e => setPickerSearch(e.target.value)}
                        placeholder="Buscar producto..."
                        autoFocus
                        className="flex-1 bg-transparent text-sm text-white placeholder-gray-600 py-1.5 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-400"
                      />
                    </div>

                    {/* Lista */}
                    <div className="max-h-48 overflow-y-auto divide-y divide-gray-800">
                      {pickerLoading && (
                        <p className="text-xs text-gray-500 text-center py-4">Cargando productos...</p>
                      )}
                      {!pickerLoading && pickerFiltered.length === 0 && (
                        <p className="text-xs text-gray-500 text-center py-4">Sin resultados</p>
                      )}
                      {!pickerLoading && pickerFiltered.map(p => (
                        <button
                          key={p.id}
                          disabled={associating}
                          onClick={() => associateBarcode(p)}
                          className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-gray-800 transition-colors text-left disabled:opacity-50"
                        >
                          <Package size={14} className="text-green-500 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm text-white truncate">{p.name}</p>
                            <p className="text-xs text-gray-500">{p.sectionName}</p>
                          </div>
                          {associating && (
                            <RefreshCw size={12} className="animate-spin text-gray-400 shrink-0" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 text-center">
              <p className="text-gray-500 text-sm">
                {scanning ? '🔍 Apunta la cámara a un código de barras...' : '📷 Inicia la cámara para escanear'}
              </p>
            </div>
          )}
        </div>

        {/* Historial */}
        {history.length > 0 && (
          <div className="w-full max-w-lg px-4 mt-4 mb-6">
            <p className="text-xs text-gray-500 mb-2 uppercase tracking-wide">Últimos escaneos</p>
            <div className="flex flex-col gap-2">
              {history.map((item, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between bg-gray-900 border border-gray-800 rounded-lg px-3 py-2"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-mono text-white truncate">{item.text}</p>
                    <p className="text-xs text-gray-500">{item.format}</p>
                  </div>
                  <span className="text-xs text-gray-600 shrink-0 ml-2">
                    {item.timestamp.toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <style>{`
        @keyframes scan {
          0%   { top: 0; }
          50%  { top: calc(100% - 2px); }
          100% { top: 0; }
        }
        .animate-scan { animation: scan 2s linear infinite; }
      `}</style>
    </div>
  );
}

export default SupermercadoScanView;

