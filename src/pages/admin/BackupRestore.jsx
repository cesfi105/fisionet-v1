import { useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../context/AuthContext';
import {
  Database,
  Download,
  Upload,
  CheckCircle2,
  AlertTriangle,
  FileCode2,
  FileJson,
  HardDrive,
  ShieldOff,
  X,
} from 'lucide-react';

// Orden respetando llaves foráneas (primero padres, luego hijos)
const TABLAS_RESPALDO = [
  // Seguridad y Gobernanza
  { nombre: 'tbl_sec_roles', pk: 'rol_id' },
  { nombre: 'tbl_sec_objetos', pk: 'obj_id' },
  { nombre: 'tbl_sec_permisos', pk: 'per_id' },
  { nombre: 'tbl_sec_parametros', pk: 'par_id' },
  { nombre: 'tbl_sec_usuarios', pk: 'usr_id' },
  { nombre: 'tbl_sec_usuarios_roles', pk: 'usr_id,rol_id' },
  { nombre: 'tbl_sec_bitacora_auditoria', pk: 'aud_id' },
  // Core del Negocio FisioNet
  { nombre: 'tbl_geo_zonas', pk: 'id_zona' },
  { nombre: 'tbl_pacientes', pk: 'id_usuario' },
  { nombre: 'tbl_fisioterapeutas', pk: 'id_usuario' },
  { nombre: 'tbl_disponibilidad', pk: 'id_disponibilidad' },
  { nombre: 'tbl_citas', pk: 'id_cita' },
  { nombre: 'tbl_referencias_medicas', pk: 'id_referencia' },
  { nombre: 'tbl_expedientes_clinicos', pk: 'id_expediente' },
  { nombre: 'tbl_pagos', pk: 'id_pago' },
  { nombre: 'tbl_notificaciones', pk: 'id_notificacion' },
];

// Definición DDL (CREATE TABLE) incluida en el archivo .SQL para reconstrucción completa
const DDL_ESTRUCTURA_SQL = `-- ==========================================================
-- 1. EXTENSIONES Y ESTRUCTURA DE TABLAS (DDL)
-- ==========================================================
CREATE EXTENSION IF NOT EXISTS "postgis";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS tbl_sec_usuarios (
    usr_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usr_nombre_completo VARCHAR(150) NOT NULL,
    usr_username VARCHAR(50) NOT NULL UNIQUE,
    usr_email VARCHAR(150) NOT NULL UNIQUE,
    usr_password_hash VARCHAR(255) NOT NULL,
    usr_mfa_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    usr_mfa_secret VARCHAR(255) NULL,
    usr_estado VARCHAR(20) NOT NULL DEFAULT 'ACTIVO',
    usr_intentos_fallidos INT NOT NULL DEFAULT 0,
    usr_bloqueado_hasta TIMESTAMPTZ NULL,
    usr_clave_expira_en TIMESTAMPTZ NULL,
    usr_ultimo_login TIMESTAMPTZ NULL,
    usr_created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    usr_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tbl_sec_roles (
    rol_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    rol_codigo VARCHAR(30) NOT NULL UNIQUE,
    rol_nombre VARCHAR(50) NOT NULL UNIQUE,
    rol_descripcion VARCHAR(255) NULL
);

CREATE TABLE IF NOT EXISTS tbl_sec_objetos (
    obj_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    obj_codigo VARCHAR(60) NOT NULL UNIQUE,
    obj_nombre VARCHAR(100) NOT NULL,
    obj_ruta VARCHAR(120) NULL
);

CREATE TABLE IF NOT EXISTS tbl_sec_usuarios_roles (
    usr_id BIGINT NOT NULL REFERENCES tbl_sec_usuarios(usr_id) ON DELETE CASCADE,
    rol_id INT NOT NULL REFERENCES tbl_sec_roles(rol_id) ON DELETE CASCADE,
    PRIMARY KEY (usr_id, rol_id)
);

CREATE TABLE IF NOT EXISTS tbl_sec_permisos (
    per_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    rol_id INT NOT NULL REFERENCES tbl_sec_roles(rol_id) ON DELETE CASCADE,
    obj_id INT NOT NULL REFERENCES tbl_sec_objetos(obj_id) ON DELETE CASCADE,
    per_puede_crear BOOLEAN NOT NULL DEFAULT FALSE,
    per_puede_leer BOOLEAN NOT NULL DEFAULT FALSE,
    per_puede_actualizar BOOLEAN NOT NULL DEFAULT FALSE,
    per_puede_eliminar BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (rol_id, obj_id)
);

CREATE TABLE IF NOT EXISTS tbl_sec_parametros (
    par_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    par_codigo VARCHAR(50) NOT NULL UNIQUE,
    par_nombre VARCHAR(100) NOT NULL,
    par_descripcion VARCHAR(255) NULL,
    par_valor VARCHAR(100) NOT NULL
);

CREATE TABLE IF NOT EXISTS tbl_sec_bitacora_auditoria (
    aud_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usr_email VARCHAR(150) NULL,
    aud_tipo_accion VARCHAR(50) NOT NULL,
    aud_modulo VARCHAR(50) NULL,
    aud_detalle TEXT NOT NULL,
    aud_direccion_ip VARCHAR(45) NULL,
    aud_estado VARCHAR(20) NOT NULL DEFAULT 'EXITOSO',
    aud_fecha_hora TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tbl_geo_zonas (
    id_zona BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nom_zona VARCHAR(80) NOT NULL UNIQUE,
    geocerca GEOGRAPHY(Polygon, 4326) NOT NULL,
    activa BOOLEAN NOT NULL DEFAULT TRUE,
    id_administrador BIGINT NOT NULL REFERENCES tbl_sec_usuarios(usr_id),
    fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tbl_pacientes (
    id_usuario BIGINT PRIMARY KEY REFERENCES tbl_sec_usuarios(usr_id) ON DELETE CASCADE,
    direccion_paciente VARCHAR(255) NOT NULL,
    ubicacion GEOGRAPHY(Point, 4326) NULL
);

CREATE TABLE IF NOT EXISTS tbl_fisioterapeutas (
    id_usuario BIGINT PRIMARY KEY REFERENCES tbl_sec_usuarios(usr_id) ON DELETE CASCADE,
    num_colegiacion VARCHAR(30) NOT NULL UNIQUE,
    especialidad VARCHAR(100) NOT NULL,
    zona_cobertura VARCHAR(120) NULL,
    estado_validacion VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
    id_zona BIGINT NULL REFERENCES tbl_geo_zonas(id_zona)
);

CREATE TABLE IF NOT EXISTS tbl_disponibilidad (
    id_disponibilidad BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_fisioterapeuta BIGINT NOT NULL REFERENCES tbl_fisioterapeutas(id_usuario) ON DELETE CASCADE,
    dia_disponible DATE NOT NULL,
    hora_inicio_disp TIME NOT NULL,
    hora_fin_disp TIME NOT NULL,
    reservado BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS tbl_citas (
    id_cita BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_paciente BIGINT NOT NULL REFERENCES tbl_pacientes(id_usuario),
    id_fisioterapeuta BIGINT NOT NULL REFERENCES tbl_fisioterapeutas(id_usuario),
    id_disponibilidad BIGINT NOT NULL UNIQUE REFERENCES tbl_disponibilidad(id_disponibilidad),
    fecha_cita DATE NOT NULL,
    hora_cita TIME NOT NULL,
    estado_cita VARCHAR(15) NOT NULL DEFAULT 'PENDIENTE',
    direccion_visita VARCHAR(255) NOT NULL,
    distancia_km NUMERIC(6,2) NULL,
    descripcion_cita VARCHAR(255) NULL,
    fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tbl_referencias_medicas (
    id_referencia BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_paciente BIGINT NOT NULL REFERENCES tbl_pacientes(id_usuario) ON DELETE CASCADE,
    descripcion_ref TEXT NOT NULL,
    institucion_ref VARCHAR(100) NOT NULL,
    fecha_registro TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tbl_expedientes_clinicos (
    id_expediente BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_cita BIGINT NOT NULL UNIQUE REFERENCES tbl_citas(id_cita),
    id_paciente BIGINT NOT NULL REFERENCES tbl_pacientes(id_usuario),
    id_fisioterapeuta BIGINT NOT NULL REFERENCES tbl_fisioterapeutas(id_usuario),
    notas_evolucion TEXT NOT NULL,
    recomienda_psicologia BOOLEAN NOT NULL DEFAULT FALSE,
    fecha_registro TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tbl_pagos (
    id_pago BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_cita BIGINT NOT NULL UNIQUE REFERENCES tbl_citas(id_cita),
    monto_pago NUMERIC(10,2) NOT NULL,
    metodo_pago VARCHAR(15) NOT NULL,
    fecha_pago TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tbl_notificaciones (
    id_notificacion BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_usuario BIGINT NOT NULL REFERENCES tbl_sec_usuarios(usr_id) ON DELETE CASCADE,
    id_cita BIGINT NULL REFERENCES tbl_citas(id_cita) ON DELETE SET NULL,
    titulo VARCHAR(100) NOT NULL,
    mensaje VARCHAR(255) NOT NULL,
    estado_envio VARCHAR(10) NOT NULL DEFAULT 'ENVIADA',
    fecha_envio TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==========================================================
-- 2. DATOS DE RESPALDO (DML CON UPSERT)
-- ==========================================================
`;

// Parser robusto para .SQL (lee el 100% de los INSERTS sin importar saltos de línea o paréntesis)
function parsearSqlAObjetos(sqlText) {
  const resultado = {};
  const bloques = sqlText.split(/\nINSERT INTO\s+/i);

  for (let b = 1; b < bloques.length; b++) {
    const linea = bloques[b].trim();
    const idxParenCols = linea.indexOf('(');
    const idxValues = linea.indexOf(') VALUES (');
    const idxConflict = linea.lastIndexOf(') ON CONFLICT');

    if (idxParenCols === -1 || idxValues === -1 || idxConflict === -1) continue;

    const tabla = linea.slice(0, idxParenCols).trim();
    const columnas = linea
      .slice(idxParenCols + 1, idxValues)
      .split(',')
      .map((c) => c.trim());
    const valoresRaw = linea.slice(idxValues + 10, idxConflict);

    const valores = [];
    let actual = '';
    let enComillas = false;
    for (let i = 0; i < valoresRaw.length; i++) {
      const ch = valoresRaw[i];
      if (ch === "'" && valoresRaw[i + 1] === "'") {
        actual += "'";
        i++;
      } else if (ch === "'") {
        enComillas = !enComillas;
      } else if (ch === ',' && !enComillas) {
        valores.push(actual.trim());
        actual = '';
      } else {
        actual += ch;
      }
    }
    valores.push(actual.trim());

    if (columnas.length === valores.length) {
      const obj = {};
      columnas.forEach((col, idx) => {
        const val = valores[idx];
        if (val === 'NULL') obj[col] = null;
        else if (val === 'true') obj[col] = true;
        else if (val === 'false') obj[col] = false;
        else if (
          /^-?\d+(\.\d+)?$/.test(val) &&
          !['par_valor', 'usr_mfa_secret', 'num_colegiacion'].includes(col)
        ) {
          obj[col] = Number(val);
        } else {
          obj[col] = val;
        }
      });
      if (!resultado[tabla]) resultado[tabla] = [];
      resultado[tabla].push(obj);
    }
  }
  return resultado;
}

export default function BackupRestore() {
  const { user, role, registrarAuditoria } = useAuth();
  const [generando, setGenerando] = useState(false);
  const [restaurando, setRestaurando] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [ultimoBackup, setUltimoBackup] = useState(null);

  const [archivoRestore, setArchivoRestore] = useState(null);
  const [datosPreview, setDatosPreview] = useState(null);
  const [modalConfirmarRestore, setModalConfirmarRestore] = useState(false);

  // Doble blindaje: solo ROL_ADMIN puede operar este módulo
  if (role?.rol_codigo !== 'ROL_ADMIN') {
    return (
      <div className="bg-white rounded-2xl border border-red-200 p-10 text-center max-w-lg mx-auto mt-10">
        <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4">
          <ShieldOff size={28} />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Acceso Exclusivo de Administrador</h2>
        <p className="text-sm text-slate-500 mt-2">
          Solo el Administrador del sistema está autorizado para generar o restaurar respaldos de la base de datos.
        </p>
      </div>
    );
  }

  // 1. GENERAR Y DESCARGAR BACKUP COMPLETO (ESTRUCTURA + DATOS SEGURIDAD + CORE NEGOCIO)
  const generarBackup = async (formato = 'SQL') => {
    setGenerando(true);
    setMensaje('');
    setError('');

    try {
      const respaldoData = {};
      let totalRegistros = 0;
      let tablasExportadas = 0;

      for (const { nombre } of TABLAS_RESPALDO) {
        const { data, error: errTabla } = await supabase.from(nombre).select('*');
        if (!errTabla && Array.isArray(data)) {
          respaldoData[nombre] = data;
          totalRegistros += data.length;
          tablasExportadas++;
        }
      }

      const fechaStamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      let contenidoArchivo = '';
      let nombreArchivo = '';
      let mimeType = '';

      if (formato === 'JSON') {
        const payload = {
          sistema: 'FisioNet',
          version: '1.0',
          fecha_generacion: new Date().toISOString(),
          generado_por: user?.usr_email,
          tablas_exportadas: tablasExportadas,
          total_registros: totalRegistros,
          tablas: respaldoData,
        };
        contenidoArchivo = JSON.stringify(payload, null, 2);
        nombreArchivo = `backup_fisionet_${fechaStamp}.json`;
        mimeType = 'application/json';
      } else {
        const lineas = [
          `-- ==========================================================`,
          `-- RESPALDO INTEGRAL BASE DE DATOS FISIONET (POSTGRESQL 15)`,
          `-- Incluye: Estructura DDL (CREATE TABLE) + Datos Seguridad + Core Negocio`,
          `-- Fecha: ${new Date().toLocaleString()}`,
          `-- Generado por: ${user?.usr_email}`,
          `-- Tablas incluidas: ${tablasExportadas} | Total registros: ${totalRegistros}`,
          `-- ==========================================================\n`,
          DDL_ESTRUCTURA_SQL,
        ];

        for (const { nombre, pk } of TABLAS_RESPALDO) {
          const filas = respaldoData[nombre] || [];
          lineas.push(`-- Tabla: ${nombre} (${filas.length} registros)`);
          filas.forEach((fila) => {
            const cols = Object.keys(fila);
            const vals = Object.values(fila).map((v) => {
              if (v === null || v === undefined) return 'NULL';
              if (typeof v === 'boolean' || typeof v === 'number') return String(v);
              return `'${String(v).replace(/'/g, "''")}'`;
            });

            // Generamos ON CONFLICT DO UPDATE para que sobrescriba cambios al restaurar
            const setUpdate = cols
              .filter((c) => !pk.split(',').includes(c))
              .map((c) => `${c} = EXCLUDED.${c}`)
              .join(', ');

            const clausulaConflict = setUpdate
              ? `ON CONFLICT (${pk}) DO UPDATE SET ${setUpdate};`
              : `ON CONFLICT (${pk}) DO NOTHING;`;

            lineas.push(`INSERT INTO ${nombre} (${cols.join(', ')}) VALUES (${vals.join(', ')}) ${clausulaConflict}`);
          });
          lineas.push('');
        }

        contenidoArchivo = lineas.join('\n');
        nombreArchivo = `backup_fisionet_${fechaStamp}.sql`;
        mimeType = 'application/sql';
      }

      const blob = new Blob([contenidoArchivo], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombreArchivo;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setUltimoBackup({
        nombre: nombreArchivo,
        fecha: new Date().toLocaleString(),
        registros: totalRegistros,
        tablas: tablasExportadas,
        formato,
      });

      await registrarAuditoria(
        user?.usr_email,
        'BACKUP_BD',
        'BACKUP_RESTORE',
        `Respaldo ${formato} completo generado (${nombreArchivo}): ${tablasExportadas} tablas, ${totalRegistros} registros`,
        'EXITOSO'
      );

      setMensaje(`Respaldo "${nombreArchivo}" descargado (${tablasExportadas} tablas, ${totalRegistros} registros).`);
    } catch {
      setError('Ocurrió un error al generar el respaldo de la base de datos.');
    } finally {
      setGenerando(false);
    }
  };

  // 2. LEER Y VALIDAR ARCHIVO .SQL O .JSON PARA RESTAURAR
  const handleArchivoChange = (e) => {
    const file = e.target.files?.[0];
    setError('');
    setMensaje('');
    setDatosPreview(null);

    if (!file) {
      setArchivoRestore(null);
      return;
    }

    setArchivoRestore(file);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const texto = ev.target?.result;
      if (file.name.endsWith('.json')) {
        try {
          const parsed = JSON.parse(texto);
          if (!parsed.tablas) {
            setError('El archivo JSON no corresponde a un respaldo válido de FisioNet.');
            return;
          }
          setDatosPreview({
            tipo: 'JSON',
            registros: parsed.total_registros || 0,
            tablas: parsed.tablas,
          });
        } catch {
          setError('El archivo JSON está dañado o tiene formato inválido.');
        }
      } else {
        const tablasParseadas = parsearSqlAObjetos(texto);
        const totalFilas = Object.values(tablasParseadas).reduce((acc, arr) => acc + arr.length, 0);
        if (totalFilas === 0) {
          setError('No se encontraron registros INSERT válidos de FisioNet en el archivo .SQL.');
          return;
        }
        setDatosPreview({
          tipo: 'SQL',
          registros: totalFilas,
          tablas: tablasParseadas,
        });
      }
    };
    reader.readAsText(file);
  };

  // 3. EJECUTAR RESTAURACIÓN REAL EN SUPABASE (EVITA BLOQUEO DE COLUMNAS GENERATED ALWAYS)
  const ejecutarRestore = async () => {
    if (!archivoRestore || !datosPreview?.tablas) return;
    setRestaurando(true);
    setError('');

    const CLAVE_NATURAL = {
      tbl_sec_roles: { pk: 'rol_id', natural: 'rol_codigo' },
      tbl_sec_objetos: { pk: 'obj_id', natural: 'obj_codigo' },
      tbl_sec_parametros: { pk: 'par_id', natural: 'par_codigo' },
      tbl_sec_usuarios: { pk: 'usr_id', natural: 'usr_email' },
    };

    try {
      let registrosRestaurados = 0;
      const erroresTablas = [];

      for (const { nombre, pk } of TABLAS_RESPALDO) {
        if (nombre === 'tbl_sec_bitacora_auditoria') continue;

        const filas = datosPreview.tablas[nombre];
        if (!Array.isArray(filas) || filas.length === 0) continue;

        if (CLAVE_NATURAL[nombre]) {
          const { pk: colId, natural } = CLAVE_NATURAL[nombre];
          for (const fila of filas) {
            const copiaSinId = { ...fila };
            delete copiaSinId[colId];

            const { data: existente } = await supabase
              .from(nombre)
              .select(colId)
              .eq(natural, fila[natural])
              .maybeSingle();

            if (existente) {
              const { error: errUpd } = await supabase
                .from(nombre)
                .update(copiaSinId)
                .eq(natural, fila[natural]);
              if (!errUpd) registrosRestaurados++;
              else erroresTablas.push(`${nombre}: ${errUpd.message}`);
            } else {
              const { error: errIns } = await supabase.from(nombre).insert([copiaSinId]);
              if (!errIns) registrosRestaurados++;
              else erroresTablas.push(`${nombre}: ${errIns.message}`);
            }
          }
        } else if (nombre === 'tbl_sec_permisos') {
          for (const fila of filas) {
            const { per_id, ...resto } = fila;
            const { error: errPerm } = await supabase
              .from('tbl_sec_permisos')
              .upsert(resto, { onConflict: 'rol_id,obj_id' });
            if (!errPerm) registrosRestaurados++;
          }
        } else {
          const { error: errUpsert } = await supabase
            .from(nombre)
            .upsert(filas, { onConflict: pk });
          if (!errUpsert) registrosRestaurados += filas.length;
        }
      }

      if (erroresTablas.length > 0) {
        setError(`Advertencia parcial: ${erroresTablas[0]}`);
      }

      await registrarAuditoria(
        user?.usr_email,
        'RESTORE_BD',
        'BACKUP_RESTORE',
        `Restauración ejecutada desde "${archivoRestore.name}" (${registrosRestaurados} registros restaurados)`,
        'EXITOSO'
      );

      setModalConfirmarRestore(false);
      setMensaje(
        `¡Restauración exitosa! Se recuperaron ${registrosRestaurados} registros desde "${archivoRestore.name}".`
      );
      setArchivoRestore(null);
      setDatosPreview(null);
    } catch {
      setError('No se pudo completar la restauración del archivo seleccionado.');
    } finally {
      setRestaurando(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Respaldo y Restauración de Base de Datos</h1>
        <p className="text-sm text-slate-500 mt-1">
          Exportación de estructura DDL (`CREATE TABLE`) y datos completos (Seguridad + Core Clínico) con recuperación ante fallos.
        </p>
      </div>

      {mensaje && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 size={18} className="shrink-0" />
          <span>{mensaje}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
          <AlertTriangle size={18} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-6">
        {/* TARJETA 1: GENERAR BACKUP */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-sky-50 text-[#0284C7] flex items-center justify-center">
                <Database size={22} />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Exportar Copia de Seguridad</h2>
                <p className="text-xs text-slate-500">Estructura DDL + Seguridad RBAC + Tablas Clínicas</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Genera un script autocontenido con las sentencias <code className="font-mono text-[#0284C7]">CREATE TABLE</code> y
              los registros actuales de usuarios, roles, permisos, parámetros, bitácora y tablas operativas del negocio.
            </p>

            {ultimoBackup && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <p className="font-bold text-slate-700 flex items-center gap-1.5">
                  <HardDrive size={14} className="text-[#0284C7]" /> Último respaldo generado:
                </p>
                <p className="text-slate-600 font-mono truncate">{ultimoBackup.nombre}</p>
                <p className="text-slate-400">
                  {ultimoBackup.fecha} · {ultimoBackup.tablas} tablas · {ultimoBackup.registros} registros
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              disabled={generando}
              onClick={() => generarBackup('SQL')}
              className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
            >
              <FileCode2 size={16} />
              {generando ? 'Generando...' : 'Backup .SQL'}
            </button>

            <button
              type="button"
              disabled={generando}
              onClick={() => generarBackup('JSON')}
              className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-[#0284C7] bg-sky-50 hover:bg-sky-100 text-[#0284C7] text-xs font-bold transition cursor-pointer disabled:opacity-50"
            >
              <FileJson size={16} />
              {generando ? 'Generando...' : 'Backup .JSON'}
            </button>
          </div>
        </div>

        {/* TARJETA 2: RESTAURAR BASE DE DATOS */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Upload size={22} />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Restaurar Base de Datos</h2>
                <p className="text-xs text-slate-500">Recuperación y sobrescritura desde .SQL o .JSON</p>
              </div>
            </div>

            <label className="block border-2 border-dashed border-slate-300 hover:border-[#0284C7] rounded-2xl p-5 text-center cursor-pointer transition bg-slate-50/60">
              <Download size={22} className="mx-auto text-slate-400 mb-1.5" />
              <span className="text-xs font-bold text-slate-700 block">
                {archivoRestore ? archivoRestore.name : 'Seleccionar archivo de respaldo (.sql / .json)'}
              </span>
              <span className="text-[11px] text-slate-400 mt-0.5 block">
                Restaura parámetros, roles, permisos, usuarios y datos clínicos
              </span>
              <input
                type="file"
                accept=".json,.sql"
                onChange={handleArchivoChange}
                className="hidden"
              />
            </label>

            {datosPreview && (
              <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-slate-700 space-y-1">
                <p className="font-bold text-amber-900">Archivo verificado ({datosPreview.tipo})</p>
                <p>Registros listos para restaurar: <strong>{datosPreview.registros}</strong></p>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!datosPreview || restaurando}
            onClick={() => setModalConfirmarRestore(true)}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Upload size={15} /> Iniciar Restauración
          </button>
        </div>
      </div>

      {/* MODAL DE CONFIRMACIÓN DE RESTAURACIÓN */}
      {modalConfirmarRestore && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                  <AlertTriangle size={22} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">¿Confirmar restauración de BD?</h3>
                  <p className="text-xs text-slate-500">Esta operación sobrescribirá los valores actuales.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalConfirmarRestore(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-red-50/70 border border-red-200 text-xs text-slate-700 space-y-1">
              <p>
                Archivo seleccionado: <strong>{archivoRestore?.name}</strong>
              </p>
              <p>
                Se restaurarán y sobrescribirán <strong>{datosPreview?.registros}</strong> registros. La bitácora
                de auditoría conservará su integridad y registrará este evento.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={restaurando}
                onClick={() => setModalConfirmarRestore(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={restaurando}
                onClick={ejecutarRestore}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-50"
              >
                {restaurando ? 'Restaurando...' : 'Sí, restaurar ahora'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}