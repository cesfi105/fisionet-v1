import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../context/AuthContext';
import {
  Shield,
  CheckCircle2,
  UserCog,
  AlertTriangle,
  Search,
  Clock,
  ShieldCheck,
  X,
} from 'lucide-react';

export default function SeguridadRBAC() {
  const { user, registrarAuditoria } = useAuth();
  const [roles, setRoles] = useState([]);
  const [selectedRolId, setSelectedRolId] = useState(2); // Fisioterapeuta por defecto
  const [objetos, setObjetos] = useState([]);
  const [permisos, setPermisos] = useState([]);
  const [usuariosRoles, setUsuariosRoles] = useState([]);
  const [mensaje, setMensaje] = useState('');

  // Filtros para la sección de Asignación de Roles a Usuarios
  const [filtroRol, setFiltroRol] = useState('TODOS'); // 'TODOS' | 'ROL_FISIO' | 'ROL_PACIENTE' | 'ROL_ADMIN'
  const [filtroEstado, setFiltroEstado] = useState('TODOS'); // 'TODOS' | 'ACTIVO' | 'INACTIVO'
  const [busquedaUsuario, setBusquedaUsuario] = useState('');

  // Estado para la ventana modal de confirmación de cambio de rol
  const [cambioPendiente, setCambioPendiente] = useState(null);
  const [guardandoRol, setGuardandoRol] = useState(false);

  const cargarTodo = async () => {
    const { data: r } = await supabase.from('tbl_sec_roles').select('*').order('rol_id');
    const { data: o } = await supabase.from('tbl_sec_objetos').select('*').order('obj_id');
    const { data: p } = await supabase.from('tbl_sec_permisos').select('*');
    const { data: ur } = await supabase
      .from('tbl_sec_usuarios')
      .select(
        'usr_id, usr_nombre_completo, usr_email, usr_estado, tbl_sec_usuarios_roles(rol_id, tbl_sec_roles(rol_codigo, rol_nombre))'
      )
      .order('usr_id');

    setRoles(r || []);
    setObjetos(o || []);
    setPermisos(p || []);
    setUsuariosRoles(ur || []);
  };

  useEffect(() => {
    cargarTodo();
  }, []);

  const getPermiso = (objId) => {
    return (
      permisos.find((p) => p.rol_id === selectedRolId && p.obj_id === objId) || {
        per_puede_crear: false,
        per_puede_leer: false,
        per_puede_actualizar: false,
        per_puede_eliminar: false,
      }
    );
  };

  const togglePermiso = async (obj, campo) => {
    const actual = getPermiso(obj.obj_id);
    const nuevoValor = !actual[campo];

    if (actual.per_id) {
      await supabase
        .from('tbl_sec_permisos')
        .update({ [campo]: nuevoValor })
        .eq('per_id', actual.per_id);
    } else {
      await supabase.from('tbl_sec_permisos').insert([
        {
          rol_id: selectedRolId,
          obj_id: obj.obj_id,
          [campo]: nuevoValor,
        },
      ]);
    }

    const rolNombre = roles.find((r) => r.rol_id === selectedRolId)?.rol_codigo;
    await registrarAuditoria(
      user.usr_email,
      'CAMBIO_PERMISO_RBAC',
      'SEGURIDAD_RBAC',
      `Rol ${rolNombre}: ${campo} = ${nuevoValor} en módulo ${obj.obj_codigo}`,
      'EXITOSO'
    );

    setMensaje(`Permiso actualizado para ${obj.obj_nombre}.`);
    cargarTodo();
  };

  // Helper para obtener el rol_codigo de cada usuario
  const getRolCodigoUsuario = (u) => {
    const rolId = u.tbl_sec_usuarios_roles?.[0]?.rol_id;
    return (
      u.tbl_sec_usuarios_roles?.[0]?.tbl_sec_roles?.rol_codigo ||
      roles.find((r) => r.rol_id === rolId)?.rol_codigo ||
      'ROL_PACIENTE'
    );
  };

  // Abre el modal de advertencia antes de guardar el cambio de rol
  const solicitarCambioRol = (usr, nuevoRolIdStr) => {
    const nuevoRolId = parseInt(nuevoRolIdStr, 10);
    const rolActualId = usr.tbl_sec_usuarios_roles?.[0]?.rol_id || 3;
    const codigoRolActual = getRolCodigoUsuario(usr);

    // Bloqueo de seguridad: un Administrador es fijo y no puede degradarse a Paciente ni Fisioterapeuta
    if (codigoRolActual === 'ROL_ADMIN' || usr.usr_id === user?.usr_id || usr.usr_id === 1) {
      return;
    }

    if (nuevoRolId === rolActualId) return;

    const rolActualObj = roles.find((r) => r.rol_id === rolActualId);
    const nuevoRolObj = roles.find((r) => r.rol_id === nuevoRolId);

    setCambioPendiente({
      usuario: usr,
      rolAnteriorNombre: rolActualObj?.rol_nombre || 'Sin rol',
      nuevoRolId,
      nuevoRolNombre: nuevoRolObj?.rol_nombre || 'Nuevo rol',
      nuevoRolCodigo: nuevoRolObj?.rol_codigo || '',
    });
  };

  // Ejecuta el cambio definitivo en Supabase tras confirmar en el modal
  const confirmarCambioRol = async () => {
    if (!cambioPendiente) return;
    setGuardandoRol(true);
    try {
      const { usuario, nuevoRolId, nuevoRolNombre, nuevoRolCodigo } = cambioPendiente;

      await supabase.from('tbl_sec_usuarios_roles').delete().eq('usr_id', usuario.usr_id);
      await supabase
        .from('tbl_sec_usuarios_roles')
        .insert([{ usr_id: usuario.usr_id, rol_id: nuevoRolId }]);

      await registrarAuditoria(
        user.usr_email,
        'CAMBIO_ROL_USUARIO',
        'SEGURIDAD_RBAC',
        `Usuario ${usuario.usr_email} asignado al rol ${nuevoRolCodigo}`,
        'EXITOSO'
      );

      setMensaje(`Rol de ${usuario.usr_nombre_completo} cambiado a ${nuevoRolNombre}.`);
      setCambioPendiente(null);
      await cargarTodo();
    } finally {
      setGuardandoRol(false);
    }
  };

  // Contadores por categoría
  const countFisios = usuariosRoles.filter((u) => getRolCodigoUsuario(u) === 'ROL_FISIO').length;
  const countPacientes = usuariosRoles.filter((u) => getRolCodigoUsuario(u) === 'ROL_PACIENTE').length;
  const countAdmins = usuariosRoles.filter((u) => getRolCodigoUsuario(u) === 'ROL_ADMIN').length;

  // Lista filtrada por rol, estado y búsqueda
  const usuariosFiltrados = usuariosRoles.filter((u) => {
    const codigoRol = getRolCodigoUsuario(u);
    const coincideRol = filtroRol === 'TODOS' || codigoRol === filtroRol;

    const estadoActual = u.usr_estado || 'ACTIVO';
    const coincideEstado =
      filtroEstado === 'TODOS' ||
      (filtroEstado === 'ACTIVO' && estadoActual === 'ACTIVO') ||
      (filtroEstado === 'INACTIVO' && estadoActual !== 'ACTIVO');

    const texto = busquedaUsuario.toLowerCase();
    const coincideTexto =
      (u.usr_nombre_completo || '').toLowerCase().includes(texto) ||
      (u.usr_email || '').toLowerCase().includes(texto);

    return coincideRol && coincideEstado && coincideTexto;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Control de Acceso Basado en Roles (RBAC)</h1>
        <p className="text-sm text-slate-500 mt-1">
          Administración dinámica de privilegios CRUD por módulo y asignación de roles.
        </p>
      </div>

      {mensaje && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 size={18} />
          <span>{mensaje}</span>
        </div>
      )}

      {/* Selector de Rol */}
      <div className="grid sm:grid-cols-3 gap-4">
        {roles.map((r) => (
          <button
            key={r.rol_id}
            onClick={() => setSelectedRolId(r.rol_id)}
            className={`p-4 rounded-2xl border text-left transition cursor-pointer ${
              selectedRolId === r.rol_id
                ? 'bg-sky-50 border-[#0284C7] shadow-sm'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold text-slate-900">{r.rol_nombre}</span>
              <Shield size={16} className={selectedRolId === r.rol_id ? 'text-[#0284C7]' : 'text-slate-400'} />
            </div>
            <p className="text-xs font-mono text-[#0284C7] mb-1">{r.rol_codigo}</p>
            <p className="text-xs text-slate-500">{r.rol_descripcion}</p>
          </button>
        ))}
      </div>

      {/* Matriz de Permisos por Módulo */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-800 mb-4">
          Matriz de Permisos — Rol seleccionado:{' '}
          <span className="text-[#0284C7]">{roles.find((r) => r.rol_id === selectedRolId)?.rol_nombre}</span>
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-400">
                <th className="py-3 px-4">Módulo / Objeto</th>
                <th className="py-3 px-4 text-center">Crear</th>
                <th className="py-3 px-4 text-center">Leer (Ver Menú)</th>
                <th className="py-3 px-4 text-center">Actualizar</th>
                <th className="py-3 px-4 text-center">Eliminar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {objetos.map((obj) => {
                const perm = getPermiso(obj.obj_id);
                return (
                  <tr key={obj.obj_id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-800">{obj.obj_nombre}</p>
                      <p className="text-xs font-mono text-slate-400">
                        {obj.obj_codigo} · {obj.obj_ruta}
                      </p>
                    </td>
                    {['per_puede_crear', 'per_puede_leer', 'per_puede_actualizar', 'per_puede_eliminar'].map(
                      (campo) => (
                        <td key={campo} className="py-3 px-4 text-center">
                          <input
                            type="checkbox"
                            checked={!!perm[campo]}
                            onChange={() => togglePermiso(obj, campo)}
                            className="w-4 h-4 accent-[#0284C7] cursor-pointer"
                          />
                        </td>
                      )
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Asignación de Roles a Usuarios */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
            <UserCog size={18} className="text-[#0284C7]" /> Asignación de Roles a Usuarios
          </h2>

          {/* Buscador rápido */}
          <div className="relative w-full sm:w-64">
            <Search size={15} className="text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Buscar por nombre o correo..."
              value={busquedaUsuario}
              onChange={(e) => setBusquedaUsuario(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0284C7]"
            />
          </div>
        </div>

        {/* Botones de filtro por Rol y por Estado (Activo / Inactivo) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          {/* Pestañas de Rol */}
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'TODOS', label: `Todos (${usuariosRoles.length})` },
              { id: 'ROL_FISIO', label: `Fisioterapeutas (${countFisios})` },
              { id: 'ROL_PACIENTE', label: `Pacientes (${countPacientes})` },
              { id: 'ROL_ADMIN', label: `Administradores (${countAdmins})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFiltroRol(tab.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  filtroRol === tab.id
                    ? 'bg-[#0284C7] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Filtro secundario de Estado */}
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            {[
              { id: 'TODOS', label: 'Todos los estados' },
              { id: 'ACTIVO', label: 'Activos' },
              { id: 'INACTIVO', label: 'Inactivos' },
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setFiltroEstado(st.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                  filtroEstado === st.id
                    ? 'bg-white text-slate-800 shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        {/* Lista de usuarios filtrados */}
        <div className="space-y-2.5">
          {usuariosFiltrados.length === 0 ? (
            <p className="text-center text-xs text-slate-400 py-8">
              No se encontraron usuarios con ese filtro.
            </p>
          ) : (
            usuariosFiltrados.map((u) => {
              const rolActualId = u.tbl_sec_usuarios_roles?.[0]?.rol_id || 3;
              const esActivo = (u.usr_estado || 'ACTIVO') === 'ACTIVO';
              const esAdminFijo =
                getRolCodigoUsuario(u) === 'ROL_ADMIN' || u.usr_id === user?.usr_id || u.usr_id === 1;

              return (
                <div
                  key={u.usr_id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold text-slate-800">{u.usr_nombre_completo}</p>
                      {esActivo ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <ShieldCheck size={11} /> Activo
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                          <Clock size={11} /> Inactivo
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{u.usr_email}</p>
                  </div>

                  {esAdminFijo ? (
                    <div
                      title="Por seguridad del sistema, el rol Administrador es fijo y no puede degradarse"
                      className="px-3.5 py-2 rounded-xl border border-sky-200 bg-sky-50 text-xs font-bold text-[#0284C7] flex items-center gap-1.5 select-none"
                    >
                      <Shield size={14} />
                      Administrador (Fijo)
                    </div>
                  ) : (
                    <select
                      value={rolActualId}
                      onChange={(e) => solicitarCambioRol(u, e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 focus:outline-none focus:border-[#0284C7] cursor-pointer"
                    >
                      {roles.map((r) => (
                        <option key={r.rol_id} value={r.rol_id}>
                          {r.rol_nombre}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* MODAL DE ADVERTENCIA PARA CONFIRMAR CAMBIO DE ROL */}
      {cambioPendiente && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                  <AlertTriangle size={22} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">¿Confirmar cambio de rol?</h3>
                  <p className="text-xs text-slate-500">Esta acción modificará los privilegios de acceso.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCambioPendiente(null)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 text-xs text-slate-700 space-y-1.5">
              <p>
                Estás a punto de cambiar el rol de{' '}
                <strong className="text-slate-900">{cambioPendiente.usuario.usr_nombre_completo}</strong> (
                {cambioPendiente.usuario.usr_email}):
              </p>
              <p className="pt-1">
                De <span className="font-semibold text-slate-600">{cambioPendiente.rolAnteriorNombre}</span>{' '}
                → a <span className="font-bold text-[#0284C7]">{cambioPendiente.nuevoRolNombre}</span>
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={guardandoRol}
                onClick={() => setCambioPendiente(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={guardandoRol}
                onClick={confirmarCambioRol}
                className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-sky-700 text-white text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-50"
              >
                {guardandoRol ? 'Aplicando cambio...' : 'Sí, cambiar rol'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}