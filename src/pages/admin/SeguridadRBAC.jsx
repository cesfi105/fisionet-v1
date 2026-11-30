import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../context/AuthContext';
import { hashPasswordSHA256 } from '../../utils/crypto';
import {
  Shield,
  CheckCircle2,
  UserCog,
  AlertTriangle,
  Search,
  Clock,
  ShieldCheck,
  Lock,
  X,
  Plus,
  Pencil,
  Trash2,
  UserPlus,
  Power,
  Layers,
} from 'lucide-react';

const ROLES_BASE = ['ROL_ADMIN', 'ROL_FISIO', 'ROL_PACIENTE'];
const OBJETOS_BASE = ['MOD_PANEL', 'MOD_RBAC', 'MOD_PARAMETROS', 'MOD_AUDITORIA', 'MOD_BACKUP'];

export default function SeguridadRBAC() {
  const { user, registrarAuditoria } = useAuth();
  const [roles, setRoles] = useState([]);
  const [selectedRolId, setSelectedRolId] = useState(2); // Fisioterapeuta por defecto
  const [objetos, setObjetos] = useState([]);
  const [permisos, setPermisos] = useState([]);
  const [usuariosRoles, setUsuariosRoles] = useState([]);
  const [mensaje, setMensaje] = useState('');
  const [errorSeguridad, setErrorSeguridad] = useState('');

  // Filtros para Usuarios
  const [filtroRol, setFiltroRol] = useState('TODOS');
  const [filtroEstado, setFiltroEstado] = useState('TODOS');
  const [busquedaUsuario, setBusquedaUsuario] = useState('');

  // Modal de confirmación de cambio de rol
  const [cambioPendiente, setCambioPendiente] = useState(null);
  const [guardandoRol, setGuardandoRol] = useState(false);

  // Modal CRUD Roles
  const [modalRol, setModalRol] = useState(null); // { modo: 'CREAR'|'EDITAR', rol_id?, rol_codigo, rol_nombre, rol_descripcion }
  const [guardandoModal, setGuardandoModal] = useState(false);

  // Modal CRUD Objetos
  const [modalObjeto, setModalObjeto] = useState(null); // { modo: 'CREAR'|'EDITAR', obj_id?, obj_codigo, obj_nombre, obj_ruta }

  // Modal CRUD Usuarios
  const [modalUsuario, setModalUsuario] = useState(null); // { modo: 'CREAR'|'EDITAR', usr_id?, usr_nombre_completo, usr_username, usr_email, password, rol_id, usr_estado }

  const cargarTodo = async () => {
    const { data: r } = await supabase.from('tbl_sec_roles').select('*').order('rol_id');
    const { data: o } = await supabase.from('tbl_sec_objetos').select('*').order('obj_id');
    const { data: p } = await supabase.from('tbl_sec_permisos').select('*');
    const { data: ur } = await supabase
      .from('tbl_sec_usuarios')
      .select(
        'usr_id, usr_nombre_completo, usr_username, usr_email, usr_estado, tbl_sec_usuarios_roles(rol_id, tbl_sec_roles(rol_codigo, rol_nombre))'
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
    setMensaje('');
    setErrorSeguridad('');

    const rolSeleccionadoObj = roles.find((r) => r.rol_id === selectedRolId);

    if (obj.obj_codigo === 'MOD_BACKUP' && rolSeleccionadoObj?.rol_codigo !== 'ROL_ADMIN') {
      setErrorSeguridad('Por seguridad del sistema, el módulo Backup y Restore es exclusivo del Administrador.');
      return;
    }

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

    const rolNombre = rolSeleccionadoObj?.rol_codigo;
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

  // =========================================================================
  // CRUD MANTENIMIENTO DE ROLES (tbl_sec_roles)
  // =========================================================================
  const guardarRol = async (e) => {
    e.preventDefault();
    setErrorSeguridad('');
    setMensaje('');
    setGuardandoModal(true);

    try {
      const codigoNorm = modalRol.rol_codigo.trim().toUpperCase().replace(/\s+/g, '_');
      const payload = {
        rol_codigo: codigoNorm,
        rol_nombre: modalRol.rol_nombre.trim(),
        rol_descripcion: modalRol.rol_descripcion?.trim() || null,
      };

      if (modalRol.modo === 'CREAR') {
        const { data: nuevoRol, error } = await supabase
          .from('tbl_sec_roles')
          .insert([payload])
          .select()
          .single();

        if (error) throw new Error(error.message);

        // Inicializar permisos en false para el nuevo rol
        if (nuevoRol && objetos.length > 0) {
          const filasPerm = objetos.map((o) => ({
            rol_id: nuevoRol.rol_id,
            obj_id: o.obj_id,
            per_puede_crear: false,
            per_puede_leer: o.obj_codigo === 'MOD_PANEL',
            per_puede_actualizar: false,
            per_puede_eliminar: false,
          }));
          await supabase.from('tbl_sec_permisos').insert(filasPerm);
        }

        await registrarAuditoria(
          user.usr_email,
          'CREAR_ROL',
          'MANTENIMIENTO_ROLES',
          `Nuevo rol creado: ${codigoNorm} (${payload.rol_nombre})`,
          'EXITOSO'
        );
        setMensaje(`Rol "${payload.rol_nombre}" creado correctamente.`);
      } else {
        const { error } = await supabase
          .from('tbl_sec_roles')
          .update(payload)
          .eq('rol_id', modalRol.rol_id);

        if (error) throw new Error(error.message);

        await registrarAuditoria(
          user.usr_email,
          'EDITAR_ROL',
          'MANTENIMIENTO_ROLES',
          `Rol actualizado: ${codigoNorm} (${payload.rol_nombre})`,
          'EXITOSO'
        );
        setMensaje(`Rol "${payload.rol_nombre}" actualizado.`);
      }

      setModalRol(null);
      await cargarTodo();
    } catch (err) {
      setErrorSeguridad(`Error al guardar rol: ${err.message}`);
    } finally {
      setGuardandoModal(false);
    }
  };

  const eliminarRol = async (rol) => {
    if (ROLES_BASE.includes(rol.rol_codigo)) {
      setErrorSeguridad('Los roles base del sistema no pueden eliminarse.');
      return;
    }
    const asignados = usuariosRoles.filter((u) => getRolCodigoUsuario(u) === rol.rol_codigo).length;
    if (asignados > 0) {
      setErrorSeguridad(`No se puede eliminar "${rol.rol_nombre}" porque tiene ${asignados} usuario(s) asignado(s).`);
      return;
    }

    if (!window.confirm(`¿Eliminar el rol "${rol.rol_nombre}" (${rol.rol_codigo})?`)) return;

    const { error } = await supabase.from('tbl_sec_roles').delete().eq('rol_id', rol.rol_id);
    if (error) {
      setErrorSeguridad(`No se pudo eliminar el rol: ${error.message}`);
      return;
    }

    await registrarAuditoria(
      user.usr_email,
      'ELIMINAR_ROL',
      'MANTENIMIENTO_ROLES',
      `Rol eliminado: ${rol.rol_codigo}`,
      'EXITOSO'
    );
    if (selectedRolId === rol.rol_id) setSelectedRolId(1);
    setMensaje(`Rol "${rol.rol_nombre}" eliminado.`);
    await cargarTodo();
  };

  // =========================================================================
  // CRUD MANTENIMIENTO DE OBJETOS / MÓDULOS (tbl_sec_objetos)
  // =========================================================================
  const guardarObjeto = async (e) => {
    e.preventDefault();
    setErrorSeguridad('');
    setMensaje('');
    setGuardandoModal(true);

    try {
      const codigoNorm = modalObjeto.obj_codigo.trim().toUpperCase().replace(/\s+/g, '_');
      const rutaNorm = modalObjeto.obj_ruta?.trim()
        ? modalObjeto.obj_ruta.trim().startsWith('/')
          ? modalObjeto.obj_ruta.trim()
          : `/${modalObjeto.obj_ruta.trim()}`
        : null;

      const payload = {
        obj_codigo: codigoNorm,
        obj_nombre: modalObjeto.obj_nombre.trim(),
        obj_ruta: rutaNorm,
      };

      if (modalObjeto.modo === 'CREAR') {
        const { data: nuevoObj, error } = await supabase
          .from('tbl_sec_objetos')
          .insert([payload])
          .select()
          .single();

        if (error) throw new Error(error.message);

        // Asignar permiso total al Administrador por defecto
        const rolAdmin = roles.find((r) => r.rol_codigo === 'ROL_ADMIN');
        if (nuevoObj && rolAdmin) {
          await supabase.from('tbl_sec_permisos').insert([
            {
              rol_id: rolAdmin.rol_id,
              obj_id: nuevoObj.obj_id,
              per_puede_crear: true,
              per_puede_leer: true,
              per_puede_actualizar: true,
              per_puede_eliminar: true,
            },
          ]);
        }

        await registrarAuditoria(
          user.usr_email,
          'CREAR_OBJETO',
          'MANTENIMIENTO_OBJETOS',
          `Objeto/Módulo creado: ${codigoNorm} (${payload.obj_nombre})`,
          'EXITOSO'
        );
        setMensaje(`Objeto "${payload.obj_nombre}" creado correctamente.`);
      } else {
        const { error } = await supabase
          .from('tbl_sec_objetos')
          .update(payload)
          .eq('obj_id', modalObjeto.obj_id);

        if (error) throw new Error(error.message);

        await registrarAuditoria(
          user.usr_email,
          'EDITAR_OBJETO',
          'MANTENIMIENTO_OBJETOS',
          `Objeto/Módulo actualizado: ${codigoNorm} (${payload.obj_nombre})`,
          'EXITOSO'
        );
        setMensaje(`Objeto "${payload.obj_nombre}" actualizado.`);
      }

      setModalObjeto(null);
      await cargarTodo();
    } catch (err) {
      setErrorSeguridad(`Error al guardar objeto: ${err.message}`);
    } finally {
      setGuardandoModal(false);
    }
  };

  const eliminarObjeto = async (obj) => {
    if (OBJETOS_BASE.includes(obj.obj_codigo)) {
      setErrorSeguridad('Los objetos principales de gobernanza no pueden eliminarse.');
      return;
    }

    if (!window.confirm(`¿Eliminar el objeto "${obj.obj_nombre}" (${obj.obj_codigo})?`)) return;

    const { error } = await supabase.from('tbl_sec_objetos').delete().eq('obj_id', obj.obj_id);
    if (error) {
      setErrorSeguridad(`No se pudo eliminar el objeto: ${error.message}`);
      return;
    }

    await registrarAuditoria(
      user.usr_email,
      'ELIMINAR_OBJETO',
      'MANTENIMIENTO_OBJETOS',
      `Objeto/Módulo eliminado: ${obj.obj_codigo}`,
      'EXITOSO'
    );
    setMensaje(`Objeto "${obj.obj_nombre}" eliminado.`);
    await cargarTodo();
  };

  // =========================================================================
  // CRUD MANTENIMIENTO DE USUARIOS (tbl_sec_usuarios + tbl_sec_usuarios_roles)
  // =========================================================================
  const guardarUsuario = async (e) => {
    e.preventDefault();
    setErrorSeguridad('');
    setMensaje('');
    setGuardandoModal(true);

    try {
      const emailNorm = modalUsuario.usr_email.trim().toLowerCase();
      const usernameNorm =
        modalUsuario.usr_username?.trim() || emailNorm.split('@')[0];

      if (modalUsuario.modo === 'CREAR') {
        if (!modalUsuario.password || modalUsuario.password.length < 8) {
          throw new Error('La contraseña inicial debe tener al menos 8 caracteres.');
        }

        const passHash = await hashPasswordSHA256(modalUsuario.password);
        const secretInicial = Math.floor(100000 + Math.random() * 900000).toString();

        const { data: nuevoUsr, error } = await supabase
          .from('tbl_sec_usuarios')
          .insert([
            {
              usr_nombre_completo: modalUsuario.usr_nombre_completo.trim(),
              usr_username: usernameNorm,
              usr_email: emailNorm,
              usr_password_hash: passHash,
              usr_mfa_enabled: true,
              usr_mfa_secret: secretInicial,
              usr_estado: modalUsuario.usr_estado || 'ACTIVO',
              usr_intentos_fallidos: 0,
            },
          ])
          .select()
          .single();

        if (error) throw new Error(error.message);

        await supabase.from('tbl_sec_usuarios_roles').insert([
          {
            usr_id: nuevoUsr.usr_id,
            rol_id: parseInt(modalUsuario.rol_id, 10),
          },
        ]);

        await registrarAuditoria(
          user.usr_email,
          'CREAR_USUARIO',
          'MANTENIMIENTO_USUARIOS',
          `Nuevo usuario creado: ${emailNorm} (Estado: ${modalUsuario.usr_estado})`,
          'EXITOSO'
        );
        setMensaje(`Usuario "${modalUsuario.usr_nombre_completo}" creado exitosamente.`);
      } else {
        const camposUpdate = {
          usr_nombre_completo: modalUsuario.usr_nombre_completo.trim(),
          usr_username: usernameNorm,
          usr_email: emailNorm,
          usr_estado: modalUsuario.usr_estado,
          ...(modalUsuario.usr_estado === 'ACTIVO'
            ? { usr_intentos_fallidos: 0, usr_bloqueado_hasta: null }
            : {}),
        };

        if (modalUsuario.password && modalUsuario.password.trim().length > 0) {
          if (modalUsuario.password.length < 8) {
            throw new Error('Si cambias la contraseña, debe tener al menos 8 caracteres.');
          }
          camposUpdate.usr_password_hash = await hashPasswordSHA256(modalUsuario.password);
        }

        const { error } = await supabase
          .from('tbl_sec_usuarios')
          .update(camposUpdate)
          .eq('usr_id', modalUsuario.usr_id);

        if (error) throw new Error(error.message);

        // Actualizar rol si no es el administrador fijo
        if (!modalUsuario.esAdminFijo && modalUsuario.rol_id) {
          await supabase.from('tbl_sec_usuarios_roles').delete().eq('usr_id', modalUsuario.usr_id);
          await supabase.from('tbl_sec_usuarios_roles').insert([
            {
              usr_id: modalUsuario.usr_id,
              rol_id: parseInt(modalUsuario.rol_id, 10),
            },
          ]);
        }

        await registrarAuditoria(
          user.usr_email,
          'EDITAR_USUARIO',
          'MANTENIMIENTO_USUARIOS',
          `Usuario actualizado: ${emailNorm} (Estado: ${modalUsuario.usr_estado})`,
          'EXITOSO'
        );
        setMensaje(`Datos de "${modalUsuario.usr_nombre_completo}" actualizados.`);
      }

      setModalUsuario(null);
      await cargarTodo();
    } catch (err) {
      setErrorSeguridad(`Error al guardar usuario: ${err.message}`);
    } finally {
      setGuardandoModal(false);
    }
  };

  const toggleEstadoUsuario = async (usr) => {
    const esAdminFijo =
      getRolCodigoUsuario(usr) === 'ROL_ADMIN' || usr.usr_id === user?.usr_id || usr.usr_id === 1;
    if (esAdminFijo) return;

    const nuevoEstado = usr.usr_estado === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO';
    const { error } = await supabase
      .from('tbl_sec_usuarios')
      .update({
        usr_estado: nuevoEstado,
        usr_intentos_fallidos: 0,
        usr_bloqueado_hasta: null,
      })
      .eq('usr_id', usr.usr_id);

    if (error) {
      setErrorSeguridad(`Error al cambiar estado: ${error.message}`);
      return;
    }

    await registrarAuditoria(
      user.usr_email,
      nuevoEstado === 'ACTIVO' ? 'ACTIVAR_USUARIO' : 'INACTIVAR_USUARIO',
      'MANTENIMIENTO_USUARIOS',
      `Usuario ${usr.usr_email} cambiado a estado ${nuevoEstado}`,
      'EXITOSO'
    );
    setMensaje(`Usuario ${usr.usr_nombre_completo} ahora está ${nuevoEstado}.`);
    await cargarTodo();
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

  // Abre el modal de advertencia antes de guardar el cambio rápido de rol
  const solicitarCambioRol = (usr, nuevoRolIdStr) => {
    const nuevoRolId = parseInt(nuevoRolIdStr, 10);
    const rolActualId = usr.tbl_sec_usuarios_roles?.[0]?.rol_id || 3;
    const codigoRolActual = getRolCodigoUsuario(usr);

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

  // Lista filtrada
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

  const rolSeleccionadoActual = roles.find((r) => r.rol_id === selectedRolId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Control de Acceso y Mantenimiento de Seguridad</h1>
        <p className="text-sm text-slate-500 mt-1">
          Administración CRUD de roles, objetos del sistema, privilegios por módulo y mantenimiento de usuarios.
        </p>
      </div>

      {mensaje && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 size={18} />
          <span>{mensaje}</span>
        </div>
      )}

      {errorSeguridad && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
          <AlertTriangle size={18} className="shrink-0" />
          <span>{errorSeguridad}</span>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECCIÓN 1: MANTENIMIENTO DE ROLES (CRUD COMPLETO)                     */}
      {/* ===================================================================== */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider flex items-center gap-2">
            <Shield size={16} className="text-[#0284C7]" /> Mantenimiento de Roles ({roles.length})
          </h2>
          <button
            type="button"
            onClick={() =>
              setModalRol({
                modo: 'CREAR',
                rol_codigo: 'ROL_',
                rol_nombre: '',
                rol_descripcion: '',
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-bold transition cursor-pointer shadow-xs"
          >
            <Plus size={15} /> Nuevo Rol
          </button>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          {roles.map((r) => {
            const esBase = ROLES_BASE.includes(r.rol_codigo);
            return (
              <div
                key={r.rol_id}
                onClick={() => {
                  setSelectedRolId(r.rol_id);
                  setErrorSeguridad('');
                }}
                className={`p-4 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between ${
                  selectedRolId === r.rol_id
                    ? 'bg-sky-50 border-[#0284C7] shadow-sm'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-slate-900">{r.rol_nombre}</span>
                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        title="Editar rol"
                        onClick={() =>
                          setModalRol({
                            modo: 'EDITAR',
                            rol_id: r.rol_id,
                            rol_codigo: r.rol_codigo,
                            rol_nombre: r.rol_nombre,
                            rol_descripcion: r.rol_descripcion || '',
                          })
                        }
                        className="p-1.5 rounded-lg text-slate-400 hover:text-[#0284C7] hover:bg-white transition cursor-pointer"
                      >
                        <Pencil size={14} />
                      </button>
                      {!esBase && (
                        <button
                          type="button"
                          title="Eliminar rol"
                          onClick={() => eliminarRol(r)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-white transition cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs font-mono text-[#0284C7] mb-1">{r.rol_codigo}</p>
                  <p className="text-xs text-slate-500">{r.rol_descripcion}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SECCIÓN 2: MANTENIMIENTO DE OBJETOS Y MATRIZ DE PERMISOS              */}
      {/* ===================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
            <Layers size={18} className="text-[#0284C7]" />
            Mantenimiento de Objetos y Permisos — Rol:{' '}
            <span className="text-[#0284C7]">{rolSeleccionadoActual?.rol_nombre}</span>
          </h2>

          <button
            type="button"
            onClick={() =>
              setModalObjeto({
                modo: 'CREAR',
                obj_codigo: 'MOD_',
                obj_nombre: '',
                obj_ruta: '/',
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#0284C7] bg-sky-50 hover:bg-sky-100 text-[#0284C7] text-xs font-bold transition cursor-pointer"
          >
            <Plus size={15} /> Nuevo Objeto / Módulo
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-400">
                <th className="py-3 px-4">Módulo / Objeto</th>
                <th className="py-3 px-4 text-center">Crear</th>
                <th className="py-3 px-4 text-center">Leer (Ver Menú)</th>
                <th className="py-3 px-4 text-center">Actualizar</th>
                <th className="py-3 px-4 text-center">Eliminar</th>
                <th className="py-3 px-4 text-right">Acciones Objeto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {objetos.map((obj) => {
                const perm = getPermiso(obj.obj_id);
                const bloqueadoSoloAdmin =
                  obj.obj_codigo === 'MOD_BACKUP' && rolSeleccionadoActual?.rol_codigo !== 'ROL_ADMIN';
                const esObjetoBase = OBJETOS_BASE.includes(obj.obj_codigo);

                return (
                  <tr
                    key={obj.obj_id}
                    className={bloqueadoSoloAdmin ? 'bg-slate-50/80 opacity-75' : 'hover:bg-slate-50'}
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-slate-800">{obj.obj_nombre}</p>
                        {bloqueadoSoloAdmin && (
                          <span
                            title="Módulo exclusivo del Administrador"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200"
                          >
                            <Lock size={10} /> Solo Admin
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-mono text-slate-400">
                        {obj.obj_codigo} · {obj.obj_ruta || 'Sin ruta'}
                      </p>
                    </td>
                    {['per_puede_crear', 'per_puede_leer', 'per_puede_actualizar', 'per_puede_eliminar'].map(
                      (campo) => (
                        <td key={campo} className="py-3 px-4 text-center">
                          <input
                            type="checkbox"
                            disabled={bloqueadoSoloAdmin}
                            checked={!!perm[campo]}
                            onChange={() => togglePermiso(obj, campo)}
                            className="w-4 h-4 accent-[#0284C7] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                          />
                        </td>
                      )
                    )}
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          title="Editar objeto"
                          onClick={() =>
                            setModalObjeto({
                              modo: 'EDITAR',
                              obj_id: obj.obj_id,
                              obj_codigo: obj.obj_codigo,
                              obj_nombre: obj.obj_nombre,
                              obj_ruta: obj.obj_ruta || '',
                            })
                          }
                          className="p-1.5 rounded-lg text-slate-400 hover:text-[#0284C7] hover:bg-sky-50 transition cursor-pointer"
                        >
                          <Pencil size={14} />
                        </button>
                        {!esObjetoBase && (
                          <button
                            type="button"
                            title="Eliminar objeto"
                            onClick={() => eliminarObjeto(obj)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SECCIÓN 3: MANTENIMIENTO DE USUARIOS Y ASIGNACIÓN DE ROLES            */}
      {/* ===================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
            <UserCog size={18} className="text-[#0284C7]" /> Mantenimiento de Usuarios y Roles
          </h2>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-60">
              <Search size={15} className="text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Buscar por nombre o correo..."
                value={busquedaUsuario}
                onChange={(e) => setBusquedaUsuario(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0284C7]"
              />
            </div>

            <button
              type="button"
              onClick={() =>
                setModalUsuario({
                  modo: 'CREAR',
                  usr_nombre_completo: '',
                  usr_username: '',
                  usr_email: '',
                  password: '',
                  rol_id: roles.find((r) => r.rol_codigo === 'ROL_PACIENTE')?.rol_id || 3,
                  usr_estado: 'ACTIVO',
                  esAdminFijo: false,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-bold transition cursor-pointer"
            >
              <UserPlus size={15} /> Nuevo Usuario
            </button>
          </div>
        </div>

        {/* Filtros por Rol y Estado */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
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

          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            {[
              { id: 'TODOS', label: 'Todos los estados' },
              { id: 'ACTIVO', label: 'Activos' },
              { id: 'INACTIVO', label: 'Inactivos / Bloq.' },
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

        {/* Lista de usuarios */}
        <div className="space-y-2.5">
          {usuariosFiltrados.length === 0 ? (
            <p className="text-center text-xs text-slate-400 py-8">
              No se encontraron usuarios con ese filtro.
            </p>
          ) : (
            usuariosFiltrados.map((u) => {
              const rolActualId = u.tbl_sec_usuarios_roles?.[0]?.rol_id || 3;
              const estadoActual = u.usr_estado || 'ACTIVO';
              const esActivo = estadoActual === 'ACTIVO';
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
                          <Clock size={11} /> {estadoActual}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {u.usr_email} {u.usr_username ? `· @${u.usr_username}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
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
                        className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:border-[#0284C7] cursor-pointer"
                      >
                        {roles.map((r) => (
                          <option key={r.rol_id} value={r.rol_id}>
                            {r.rol_nombre}
                          </option>
                        ))}
                      </select>
                    )}

                    {/* Botón Editar Usuario */}
                    <button
                      type="button"
                      title="Editar datos del usuario"
                      onClick={() =>
                        setModalUsuario({
                          modo: 'EDITAR',
                          usr_id: u.usr_id,
                          usr_nombre_completo: u.usr_nombre_completo || '',
                          usr_username: u.usr_username || '',
                          usr_email: u.usr_email || '',
                          password: '',
                          rol_id: rolActualId,
                          usr_estado: estadoActual,
                          esAdminFijo,
                        })
                      }
                      className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-[#0284C7] hover:border-[#0284C7] transition cursor-pointer"
                    >
                      <Pencil size={14} />
                    </button>

                    {/* Botón Activar / Inactivar Usuario */}
                    {!esAdminFijo && (
                      <button
                        type="button"
                        title={esActivo ? 'Inactivar usuario' : 'Activar / Desbloquear usuario'}
                        onClick={() => toggleEstadoUsuario(u)}
                        className={`p-2 rounded-xl border transition cursor-pointer ${
                          esActivo
                            ? 'border-slate-200 bg-white text-slate-500 hover:text-amber-600 hover:border-amber-300'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        <Power size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MODAL 1: CONFIRMAR CAMBIO DE ROL                                      */}
      {/* ===================================================================== */}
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

      {/* ===================================================================== */}
      {/* MODAL 2: CREAR / EDITAR ROL                                           */}
      {/* ===================================================================== */}
      {modalRol && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={guardarRol}
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {modalRol.modo === 'CREAR' ? 'Nuevo Rol del Sistema' : 'Editar Rol'}
              </h3>
              <button
                type="button"
                onClick={() => setModalRol(null)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Código del Rol</label>
                <input
                  type="text"
                  required
                  disabled={modalRol.modo === 'EDITAR' && ROLES_BASE.includes(modalRol.rol_codigo)}
                  value={modalRol.rol_codigo}
                  onChange={(e) => setModalRol({ ...modalRol, rol_codigo: e.target.value })}
                  placeholder="ROL_AUDITOR"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-mono uppercase focus:outline-none focus:border-[#0284C7] disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre del Rol</label>
                <input
                  type="text"
                  required
                  value={modalRol.rol_nombre}
                  onChange={(e) => setModalRol({ ...modalRol, rol_nombre: e.target.value })}
                  placeholder="Auditor de Seguridad"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0284C7]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Descripción</label>
                <textarea
                  rows={2}
                  value={modalRol.rol_descripcion}
                  onChange={(e) => setModalRol({ ...modalRol, rol_descripcion: e.target.value })}
                  placeholder="Descripción de responsabilidades del rol..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:border-[#0284C7]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalRol(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={guardandoModal}
                className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {guardandoModal ? 'Guardando...' : 'Guardar Rol'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: CREAR / EDITAR OBJETO                                        */}
      {/* ===================================================================== */}
      {modalObjeto && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={guardarObjeto}
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {modalObjeto.modo === 'CREAR' ? 'Nuevo Objeto / Módulo' : 'Editar Objeto'}
              </h3>
              <button
                type="button"
                onClick={() => setModalObjeto(null)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Código del Objeto</label>
                <input
                  type="text"
                  required
                  disabled={modalObjeto.modo === 'EDITAR' && OBJETOS_BASE.includes(modalObjeto.obj_codigo)}
                  value={modalObjeto.obj_codigo}
                  onChange={(e) => setModalObjeto({ ...modalObjeto, obj_codigo: e.target.value })}
                  placeholder="MOD_REPORTES"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-mono uppercase focus:outline-none focus:border-[#0284C7] disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre Visible</label>
                <input
                  type="text"
                  required
                  value={modalObjeto.obj_nombre}
                  onChange={(e) => setModalObjeto({ ...modalObjeto, obj_nombre: e.target.value })}
                  placeholder="Reportes Clínicos"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0284C7]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ruta del Sistema</label>
                <input
                  type="text"
                  value={modalObjeto.obj_ruta}
                  onChange={(e) => setModalObjeto({ ...modalObjeto, obj_ruta: e.target.value })}
                  placeholder="/reportes"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-mono focus:outline-none focus:border-[#0284C7]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalObjeto(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={guardandoModal}
                className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {guardandoModal ? 'Guardando...' : 'Guardar Objeto'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 4: CREAR / EDITAR USUARIO                                       */}
      {/* ===================================================================== */}
      {modalUsuario && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={guardarUsuario}
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {modalUsuario.modo === 'CREAR' ? 'Registrar Nuevo Usuario' : 'Editar Usuario'}
              </h3>
              <button
                type="button"
                onClick={() => setModalUsuario(null)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre Completo</label>
                <input
                  type="text"
                  required
                  value={modalUsuario.usr_nombre_completo}
                  onChange={(e) => setModalUsuario({ ...modalUsuario, usr_nombre_completo: e.target.value })}
                  placeholder="Lic. Carlos Mendoza"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0284C7]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Usuario</label>
                  <input
                    type="text"
                    required
                    value={modalUsuario.usr_username}
                    onChange={(e) => setModalUsuario({ ...modalUsuario, usr_username: e.target.value })}
                    placeholder="cmendoza"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:border-[#0284C7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Estado</label>
                  <select
                    disabled={modalUsuario.esAdminFijo}
                    value={modalUsuario.usr_estado}
                    onChange={(e) => setModalUsuario({ ...modalUsuario, usr_estado: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:outline-none focus:border-[#0284C7] disabled:bg-slate-100"
                  >
                    <option value="ACTIVO">ACTIVO</option>
                    <option value="INACTIVO">INACTIVO</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Correo Electrónico</label>
                <input
                  type="email"
                  required
                  value={modalUsuario.usr_email}
                  onChange={(e) => setModalUsuario({ ...modalUsuario, usr_email: e.target.value })}
                  placeholder="usuario@fisionet.hn"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0284C7]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Rol Asignado</label>
                <select
                  disabled={modalUsuario.esAdminFijo}
                  value={modalUsuario.rol_id}
                  onChange={(e) => setModalUsuario({ ...modalUsuario, rol_id: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white focus:outline-none focus:border-[#0284C7] disabled:bg-slate-100"
                >
                  {roles.map((r) => (
                    <option key={r.rol_id} value={r.rol_id}>
                      {r.rol_nombre} ({r.rol_codigo})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {modalUsuario.modo === 'CREAR'
                    ? 'Contraseña Inicial (mín. 8 caracteres)'
                    : 'Nueva Contraseña (dejar vacío para mantener)'}
                </label>
                <input
                  type="password"
                  required={modalUsuario.modo === 'CREAR'}
                  value={modalUsuario.password}
                  onChange={(e) => setModalUsuario({ ...modalUsuario, password: e.target.value })}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0284C7]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalUsuario(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={guardandoModal}
                className="px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {guardandoModal ? 'Guardando...' : 'Guardar Usuario'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}