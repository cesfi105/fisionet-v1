import React, { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../context/AuthContext';
import {
  Stethoscope, CheckCircle2, XCircle, Clock, Search,
  RefreshCw, ShieldCheck, AlertCircle, Mail, Calendar,
  FileText, Award, Eye, ExternalLink, X, MapPin
} from 'lucide-react';

export default function GestionFisioterapeutas() {
  const { user } = useAuth();
  const [fisioterapeutas, setFisioterapeutas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [procesandoId, setProcesandoId] = useState(null);
  const [filtroEstado, setFiltroEstado] = useState('TODOS');
  const [busqueda, setBusqueda] = useState('');
  const [mensaje, setMensaje] = useState({ tipo: '', texto: '' });
  const [fisioInspeccion, setFisioInspeccion] = useState(null);

  const cargarFisioterapeutas = async () => {
    setLoading(true);
    setMensaje({ tipo: '', texto: '' });
    try {
      const { data: rolData, error: errRol } = await supabase
        .from('tbl_sec_roles')
        .select('rol_id')
        .eq('rol_codigo', 'ROL_FISIO')
        .maybeSingle();

      if (errRol) throw errRol;
      if (!rolData) throw new Error('No se encontró ROL_FISIO en tbl_sec_roles');

      const { data: asignaciones, error: errAsig } = await supabase
        .from('tbl_sec_usuarios_roles')
        .select('usr_id')
        .eq('rol_id', rolData.rol_id);

      if (errAsig) throw errAsig;

      const idsFisios = (asignaciones || []).map((a) => a.usr_id);
      if (idsFisios.length === 0) {
        setFisioterapeutas([]);
        return;
      }

      const { data: usuarios, error: errUsers } = await supabase
        .from('tbl_sec_usuarios')
        .select('*')
        .in('usr_id', idsFisios)
        .order('usr_id', { ascending: false });

      if (errUsers) throw errUsers;

      // Traer datos profesionales y URLs de documentos desde tbl_fisioterapeutas
      const { data: perfiles } = await supabase
        .from('tbl_fisioterapeutas')
        .select('*')
        .in('id_usuario', idsFisios);

      const mapaPerfiles = {};
      (perfiles || []).forEach((p) => {
        mapaPerfiles[p.id_usuario] = p;
      });

      const combinados = (usuarios || []).map((u) => ({
        ...u,
        perfil: mapaPerfiles[u.usr_id] || null,
      }));

      setFisioterapeutas(combinados);
    } catch (err) {
      console.error('Error cargando fisioterapeutas:', err);
      setMensaje({
        tipo: 'error',
        texto: 'Error al consultar fisioterapeutas: ' + err.message,
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargarFisioterapeutas();
  }, []);

  const cambiarEstadoAcceso = async (fisio, nuevoEstado) => {
    setProcesandoId(fisio.usr_id);
    setMensaje({ tipo: '', texto: '' });
    try {
      const { error } = await supabase
        .from('tbl_sec_usuarios')
        .update({ usr_estado: nuevoEstado })
        .eq('usr_id', fisio.usr_id);

      if (error) throw error;

      // Sincronizar también tbl_fisioterapeutas si tiene registro
      await supabase
        .from('tbl_fisioterapeutas')
        .update({ estado_validacion: nuevoEstado === 'ACTIVO' ? 'APROBADO' : 'RECHAZADO' })
        .eq('id_usuario', fisio.usr_id);

      const accionTexto =
        nuevoEstado === 'ACTIVO'
          ? 'APROBACION_FISIOTERAPEUTA'
          : 'SUSPENSION_FISIOTERAPEUTA';

      await supabase.from('tbl_sec_bitacora_auditoria').insert([
        {
          usr_email: user?.usr_email || 'admin@fisionet.hn',
          aud_tipo_accion: accionTexto,
          aud_modulo: 'FISIOTERAPEUTAS',
          aud_detalle: `Administrador cambió estado de ${fisio.usr_nombre_completo || fisio.usr_username} (${fisio.usr_email}) a ${nuevoEstado}`,
          aud_direccion_ip: '190.53.21.14',
          aud_estado: 'EXITOSO',
        },
      ]);

      setMensaje({
        tipo: 'exito',
        texto:
          nuevoEstado === 'ACTIVO'
            ? `¡Acceso aprobado! ${fisio.usr_nombre_completo || fisio.usr_username} ya puede iniciar sesión con 2FA.`
            : `El acceso de ${fisio.usr_nombre_completo || fisio.usr_username} fue suspendido.`,
      });

      setFisioInspeccion(null);
      await cargarFisioterapeutas();
    } catch (err) {
      setMensaje({
        tipo: 'error',
        texto: 'No se pudo actualizar el estado: ' + err.message,
      });
    } finally {
      setProcesandoId(null);
    }
  };

  const esUrlValida = (url) => url && url.startsWith('http');
  const esPdf = (url) => url && url.toLowerCase().includes('.pdf');

  const fisiosFiltrados = fisioterapeutas.filter((f) => {
    const coincideEstado =
      filtroEstado === 'TODOS'
        ? true
        : filtroEstado === 'PENDIENTE'
        ? f.usr_estado === 'INACTIVO'
        : f.usr_estado === 'ACTIVO';

    const texto = busqueda.toLowerCase();
    const nombre = (f.usr_nombre_completo || f.usr_username || '').toLowerCase();
    const correo = (f.usr_email || '').toLowerCase();

    return coincideEstado && (nombre.includes(texto) || correo.includes(texto));
  });

  const pendientesCount = fisioterapeutas.filter((f) => f.usr_estado === 'INACTIVO').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Validación de Fisioterapeutas</h1>
          <p className="text-sm text-slate-500">
            Revisa credenciales, currículum y título antes de habilitar el acceso (CU-09).
          </p>
        </div>

        <button
          onClick={cargarFisioterapeutas}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 shadow-sm cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Actualizar lista
        </button>
      </div>

      {mensaje.texto && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            mensaje.tipo === 'exito'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {mensaje.tipo === 'exito' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          )}
          <span>{mensaje.texto}</span>
        </div>
      )}

      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col sm:flex-row gap-3 justify-between">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setFiltroEstado('TODOS')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
              filtroEstado === 'TODOS'
                ? 'bg-sky-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Todos ({fisioterapeutas.length})
          </button>
          <button
            onClick={() => setFiltroEstado('PENDIENTE')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
              filtroEstado === 'PENDIENTE'
                ? 'bg-amber-500 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Pendientes ({pendientesCount})
          </button>
          <button
            onClick={() => setFiltroEstado('ACTIVO')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
              filtroEstado === 'ACTIVO'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Aprobados
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Buscar por nombre o correo..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-sky-500"
          />
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4">Profesional</th>
                <th className="py-3.5 px-4">Colegiación / Especialidad</th>
                <th className="py-3.5 px-4">Documentación</th>
                <th className="py-3.5 px-4">Estado</th>
                <th className="py-3.5 px-4 text-right">Acciones de Validación</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan="5" className="py-8 text-center text-slate-400 text-xs">
                    Cargando solicitudes de fisioterapeutas...
                  </td>
                </tr>
              ) : fisiosFiltrados.length === 0 ? (
                <tr>
                  <td colSpan="5" className="py-8 text-center text-slate-400 text-xs">
                    No se encontraron fisioterapeutas con ese filtro.
                  </td>
                </tr>
              ) : (
                fisiosFiltrados.map((fisio) => {
                  const esActivo = fisio.usr_estado === 'ACTIVO';
                  const perfil = fisio.perfil;
                  return (
                    <tr key={fisio.usr_id} className="hover:bg-slate-50/70 transition">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-sky-100 text-sky-700 flex items-center justify-center font-bold text-xs shrink-0">
                            <Stethoscope className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="font-semibold text-slate-800">
                              {fisio.usr_nombre_completo || fisio.usr_username}
                            </p>
                            <p className="text-[11px] text-slate-500 flex items-center gap-1">
                              <Mail className="w-3 h-3 text-slate-400" /> {fisio.usr_email}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-xs">
                        {perfil ? (
                          <div>
                            <p className="font-semibold text-slate-800">{perfil.num_colegiacion}</p>
                            <p className="text-[11px] text-slate-500">{perfil.especialidad}</p>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">Sin ficha extendida</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <button
                          onClick={() => setFisioInspeccion(fisio)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-sky-50 text-slate-700 hover:text-sky-700 border border-slate-200 text-xs font-semibold transition cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-sky-600" />
                          Revisar CV y Título
                        </button>
                      </td>

                      <td className="py-3.5 px-4">
                        {esActivo ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <ShieldCheck className="w-3 h-3" /> Aprobado / Activo
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                            <Clock className="w-3 h-3" /> Pendiente de Aprobación
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        {!esActivo ? (
                          <button
                            disabled={procesandoId === fisio.usr_id}
                            onClick={() => cambiarEstadoAcceso(fisio, 'ACTIVO')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shadow-sm transition disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {procesandoId === fisio.usr_id ? 'Aprobando...' : 'Aprobar Acceso'}
                          </button>
                        ) : (
                          <button
                            disabled={procesandoId === fisio.usr_id}
                            onClick={() => cambiarEstadoAcceso(fisio, 'INACTIVO')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            {procesandoId === fisio.usr_id ? 'Procesando...' : 'Suspender'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL DE INSPECCIÓN DE DOCUMENTOS (CV Y TÍTULO) */}
      {fisioInspeccion && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-hidden shadow-2xl border border-slate-200 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-sky-100 text-sky-700 flex items-center justify-center">
                  <Stethoscope className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Expediente de Validación: {fisioInspeccion.usr_nombre_completo || fisioInspeccion.usr_username}
                  </h3>
                  <p className="text-xs text-slate-500">{fisioInspeccion.usr_email}</p>
                </div>
              </div>
              <button
                onClick={() => setFisioInspeccion(null)}
                className="p-2 rounded-full hover:bg-slate-200/70 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {/* Datos Profesionales */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-sky-50/60 p-4 rounded-2xl border border-sky-100 text-xs">
                <div>
                  <span className="text-slate-500 block">N.º Colegiación</span>
                  <span className="font-bold text-slate-900 text-sm">
                    {fisioInspeccion.perfil?.num_colegiacion || 'No registrado'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Especialidad Clínica</span>
                  <span className="font-bold text-slate-900 text-sm">
                    {fisioInspeccion.perfil?.especialidad || 'No registrada'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Zona de Cobertura</span>
                  <span className="font-bold text-slate-900 text-sm flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-sky-600" />
                    {fisioInspeccion.perfil?.zona_cobertura || 'Tegucigalpa'}
                  </span>
                </div>
              </div>

              {/* Vista previa de CV y Título */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Currículum */}
                <div className="border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-sky-600" /> Currículum Vitae
                    </span>
                    {esUrlValida(fisioInspeccion.perfil?.url_curriculum) && (
                      <a
                        href={fisioInspeccion.perfil.url_curriculum}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] font-semibold text-sky-600 hover:underline flex items-center gap-1"
                      >
                        Abrir completo <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <div className="h-72 bg-slate-100 flex items-center justify-center p-2">
                    {esUrlValida(fisioInspeccion.perfil?.url_curriculum) ? (
                      esPdf(fisioInspeccion.perfil.url_curriculum) ? (
                        <iframe
                          src={fisioInspeccion.perfil.url_curriculum}
                          title="Currículum"
                          className="w-full h-full rounded-lg border-0"
                        />
                      ) : (
                        <img
                          src={fisioInspeccion.perfil.url_curriculum}
                          alt="Currículum"
                          className="max-h-full max-w-full object-contain rounded-lg"
                        />
                      )
                    ) : (
                      <p className="text-xs text-slate-400 text-center px-4">
                        Este registro fue creado antes de habilitar el bucket de documentos o no tiene archivo adjunto.
                      </p>
                    )}
                  </div>
                </div>

                {/* Título de Colegiación */}
                <div className="border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Award className="w-4 h-4 text-amber-600" /> Título / Carné de Colegiación
                    </span>
                    {esUrlValida(fisioInspeccion.perfil?.url_titulo_colegiacion) && (
                      <a
                        href={fisioInspeccion.perfil.url_titulo_colegiacion}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] font-semibold text-sky-600 hover:underline flex items-center gap-1"
                      >
                        Abrir completo <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <div className="h-72 bg-slate-100 flex items-center justify-center p-2">
                    {esUrlValida(fisioInspeccion.perfil?.url_titulo_colegiacion) ? (
                      esPdf(fisioInspeccion.perfil.url_titulo_colegiacion) ? (
                        <iframe
                          src={fisioInspeccion.perfil.url_titulo_colegiacion}
                          title="Título de Colegiación"
                          className="w-full h-full rounded-lg border-0"
                        />
                      ) : (
                        <img
                          src={fisioInspeccion.perfil.url_titulo_colegiacion}
                          alt="Título de Colegiación"
                          className="max-h-full max-w-full object-contain rounded-lg"
                        />
                      )
                    ) : (
                      <p className="text-xs text-slate-400 text-center px-4">
                        No se encontró imagen o PDF del título adjunto para este usuario.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Pie del Modal con botones de decisión */}
            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-3">
              <button
                onClick={() => setFisioInspeccion(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cerrar
              </button>
              {fisioInspeccion.usr_estado !== 'ACTIVO' ? (
                <button
                  disabled={procesandoId === fisioInspeccion.usr_id}
                  onClick={() => cambiarEstadoAcceso(fisioInspeccion, 'ACTIVO')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shadow-sm cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Documentos Válidos · Aprobar Acceso
                </button>
              ) : (
                <button
                  disabled={procesandoId === fisioInspeccion.usr_id}
                  onClick={() => cambiarEstadoAcceso(fisioInspeccion, 'INACTIVO')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-sm cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  Revocar / Suspender Acceso
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}