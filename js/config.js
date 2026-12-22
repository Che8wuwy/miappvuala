// Configuración general de MiAppVuala.
// Cambia APP_VERSION en cada publicación (y también CACHE_VERSION en sw.js).

export const APP_NOMBRE = 'MiAppVuala';
export const APP_VERSION = '2.3.0';

// Base de datos local (IndexedDB)
export const DB_NOMBRE = 'miappvuala';
export const DB_VERSION = 1; // súbelo solo al agregar una migración en js/core/db.js

// Reglas del código de lote
export const CODIGO_MIN = 5;   // longitud mínima aceptada
export const CODIGO_MAX = 12;  // longitud máxima aceptada (hoy se ven de 9)
export const CODIGO_REGEX = new RegExp(`^[A-Z0-9]{${CODIGO_MIN},${CODIGO_MAX}}$`);

// OCR (lector de texto)
export const OCR = {
  workerPath: './vendor/tesseract/worker.min.js',
  corePath: './vendor/tesseract/core',
  langPath: './vendor/tesseract/lang',
  idioma: 'eng',
  listaBlanca: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
};

// Recorte del fondo de las fotos de figuras (ONNX Runtime + modelo u2netp)
export const RECORTE = {
  script: './vendor/onnx/ort.wasm.min.js',
  carpeta: './vendor/onnx/',
  modelo: './vendor/onnx/u2netp.onnx',
};

// Reconocimiento de figuras (v2.2): MobileNetV2 int8, huella de 1280 números por foto
export const RECONOCIMIENTO = {
  modelo: './vendor/onnx/mobilenetv2-huella.onnx',
  muyProbable: 0.85, // desde aquí: "muy probablemente ya la tienes"
  parecida: 0.70,    // desde aquí: "se parece"; abajo: "probablemente es nueva"
};

// Funciones habilitadas (para crecer por fases sin romper lo existente)
export const FUNCIONES = {
  figuras: true,  // Fase 2: catálogo de figuras con imágenes por colección
};

// Valores por defecto de Configuración
export const AJUSTES_DEFAULT = {
  modoOscuro: false,
  colorPrincipal: '#e85d04',
  tamanoLetra: 100,          // porcentaje
  permitirArchivar: false,   // "Borrar colección" deshabilitado por defecto
  vibrar: true,
  formatoCodigo: 'LLLLNNLLL', // L = letra, N = número, ? = cualquiera; vacío = sin formato
};

export const COLORES = ['#e85d04', '#d62828', '#2563eb', '#16a34a', '#7c3aed', '#0f766e'];
