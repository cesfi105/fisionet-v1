import { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '../lib/supabaseClient';
import { hashPasswordSHA256 } from '../utils/crypto';

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [pending2FAUser, setPending2FAUser] = useState(null);
  const [jwtExpiresAt, setJwtExpiresAt] = useState(null);
  const [loading, setLoading] = useState(true);

  const registrarAuditoria = async (email, tipoAccion, modulo, detalle, estado = 'EXITOSO') => {
    await supabase.from('tbl_sec_bitacora_auditoria').insert([
      {
        usr_email: email,
        aud_tipo_accion: tipoAccion,
        aud_modulo: modulo,
        aud_detalle: detalle,
        aud_direccion_ip: '190.53.21.14',
        aud_estado: estado,
      },
    ]);
  };

  useEffect(() => {
    const savedSession = localStorage.getItem('fisionet_session');
    if (savedSession) {
      const parsed = JSON.parse(savedSession);
      if (new Date(parsed.expiresAt) > new Date()) {
        setUser(parsed.user);
        setRole(parsed.role);
        setPermissions(parsed.permissions);
        setJwtExpiresAt(parsed.expiresAt);
      } else {
        localStorage.removeItem('fisionet_session');
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!jwtExpiresAt || !user) return;
    const interval = setInterval(() => {
      if (new Date() >= new Date(jwtExpiresAt)) {
        registrarAuditoria(user.usr_email, 'JWT_EXPIRADO', 'SEGURIDAD', 'Sesión cerrada por caducidad de tiempo de sesión', 'ALERTA');
        logout(true);
        alert('Tu sesión ha expirado por política de seguridad. Inicia sesión nuevamente.');
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [jwtExpiresAt, user]);

  const renovarSesion = async () => {
    if (!user) return;

    const { data: jwtParam } = await supabase
      .from('tbl_sec_parametros')
      .select('par_valor')
      .eq('par_codigo', 'JWT_EXPIRACION_SEG')
      .maybeSingle();

    const segundosVigencia = parseInt(jwtParam?.par_valor || '900', 10);
    const nuevaExpiracion = new Date(Date.now() + segundosVigencia * 1000).toISOString();

    const sessionPayload = {
      user,
      role,
      permissions,
      expiresAt: nuevaExpiracion,
    };
    localStorage.setItem('fisionet_session', JSON.stringify(sessionPayload));
    setJwtExpiresAt(nuevaExpiracion);

    await registrarAuditoria(
      user.usr_email,
      'RENOVACION_SESION',
      'SEGURIDAD',
      `Sesión renovada manualmente por ${segundosVigencia} segundos adicionales`,
      'EXITOSO'
    );
  };

  const loginStep1 = async (email, password) => {
    const { data: paramData } = await supabase
      .from('tbl_sec_parametros')
      .select('par_valor')
      .eq('par_codigo', 'MAX_INTENTOS_LOGIN')
      .maybeSingle();
    const maxIntentos = parseInt(paramData?.par_valor || '3', 10);

    const { data: usr, error } = await supabase
      .from('tbl_sec_usuarios')
      .select('*')
      .eq('usr_email', email.trim().toLowerCase())
      .maybeSingle();

    if (error) {
      throw new Error(`Error de BD: ${error.message}`);
    }
    if (!usr) {
      await registrarAuditoria(email, 'LOGIN_FALLIDO', 'AUTENTICACION', 'Intento de acceso con correo inexistente', 'FALLIDO');
      throw new Error('Credenciales inválidas. Verifica tu correo y contraseña.');
    }

    if (usr.usr_estado === 'INACTIVO') {
      await registrarAuditoria(usr.usr_email, 'ACCESO_DENEGADO_PENDIENTE', 'SEGURIDAD', 'Intento de ingreso con cuenta pendiente de aprobación', 'ALERTA');
      throw new Error('Tu cuenta está PENDIENTE de aprobación por un administrador. Podrás ingresar cuando validen tu registro.');
    }

    if (usr.usr_estado === 'BLOQUEADO') {
      if (usr.usr_bloqueado_hasta && new Date(usr.usr_bloqueado_hasta) > new Date()) {
        await registrarAuditoria(usr.usr_email, 'ACCESO_DENEGADO_BLOQUEO', 'SEGURIDAD', 'Intento de ingreso en cuenta bloqueada', 'BLOQUEADO');
        const err = new Error('Cuenta BLOQUEADA por exceder los 3 intentos fallidos.');
        err.bloqueadoHasta = usr.usr_bloqueado_hasta;
        throw err;
      } else {
        await supabase
          .from('tbl_sec_usuarios')
          .update({ usr_estado: 'ACTIVO', usr_intentos_fallidos: 0, usr_bloqueado_hasta: null })
          .eq('usr_id', usr.usr_id);
        usr.usr_estado = 'ACTIVO';
        usr.usr_intentos_fallidos = 0;
      }
    }

    if (usr.usr_clave_expira_en && new Date(usr.usr_clave_expira_en) < new Date()) {
      await registrarAuditoria(usr.usr_email, 'CLAVE_EXPIRADA', 'SEGURIDAD', 'Contraseña vencida por política de vigencia', 'ALERTA');
      throw new Error('Tu contraseña ha expirado según las políticas globales. Usa "Recuperar cuenta" para renovarla.');
    }

    const inputHash = await hashPasswordSHA256(password);
    if (inputHash !== usr.usr_password_hash) {
      const nuevosIntentos = (usr.usr_intentos_fallidos || 0) + 1;

      if (nuevosIntentos >= maxIntentos) {
        const { data: usrRol } = await supabase
          .from('tbl_sec_usuarios_roles')
          .select('tbl_sec_roles(rol_codigo)')
          .eq('usr_id', usr.usr_id)
          .maybeSingle();

        const rolCodigo = usrRol?.tbl_sec_roles?.rol_codigo || 'ROL_PACIENTE';
        let minutosBloqueo = 15;
        if (rolCodigo === 'ROL_PACIENTE') minutosBloqueo = 3;
        if (rolCodigo === 'ROL_FISIO') minutosBloqueo = 10;

        const bloqueoHasta = new Date(Date.now() + minutosBloqueo * 60 * 1000).toISOString();

        await supabase
          .from('tbl_sec_usuarios')
          .update({
            usr_intentos_fallidos: nuevosIntentos,
            usr_estado: 'BLOQUEADO',
            usr_bloqueado_hasta: bloqueoHasta,
          })
          .eq('usr_id', usr.usr_id);

        await registrarAuditoria(
          usr.usr_email,
          'CUENTA_BLOQUEADA',
          'SEGURIDAD',
          `Cuenta bloqueada por ${minutosBloqueo} min tras ${nuevosIntentos} intentos fallidos (${rolCodigo})`,
          'BLOQUEADO'
        );

        const err = new Error(`Contraseña incorrecta. Límite de ${maxIntentos} intentos alcanzado: Cuenta BLOQUEADA por ${minutosBloqueo} minutos.`);
        err.bloqueadoHasta = bloqueoHasta;
        throw err;
      } else {
        await supabase
          .from('tbl_sec_usuarios')
          .update({ usr_intentos_fallidos: nuevosIntentos })
          .eq('usr_id', usr.usr_id);

        await registrarAuditoria(
          usr.usr_email,
          'LOGIN_FALLIDO',
          'AUTENTICACION',
          `Clave incorrecta (Intento ${nuevosIntentos} de ${maxIntentos})`,
          'FALLIDO'
        );
        throw new Error(`Contraseña incorrecta. Intento ${nuevosIntentos} de ${maxIntentos}.`);
      }
    }

    await supabase
      .from('tbl_sec_usuarios')
      .update({ usr_intentos_fallidos: 0, usr_bloqueado_hasta: null })
      .eq('usr_id', usr.usr_id);

    if (usr.usr_mfa_enabled) {
      const esDemoFijo = ['admin@fisionet.hn', 'sofia.paz@fisionet.hn'].includes(usr.usr_email);
      let usuarioPara2FA = usr;

      if (!esDemoFijo) {
        const codigoDinamico = Math.floor(100000 + Math.random() * 900000).toString();

        const { error: updateErr } = await supabase
          .from('tbl_sec_usuarios')
          .update({ usr_mfa_secret: codigoDinamico })
          .eq('usr_id', usr.usr_id);

        if (updateErr) {
          throw new Error('No se pudo generar el código de verificación 2FA.');
        }

        const { error: fnError } = await supabase.functions.invoke('send-otp', {
          body: {
            email: usr.usr_email,
            nombre: usr.usr_username,
            otpCode: codigoDinamico,
          },
        });

        if (fnError) {
          throw new Error('No se pudo enviar el correo de verificación 2FA. Revisa tu conexión.');
        }

        usuarioPara2FA = { ...usr, usr_mfa_secret: codigoDinamico };
      }

      setPending2FAUser(usuarioPara2FA);
      await registrarAuditoria(
        usr.usr_email,
        'CREDENCIALES_VALIDAS_2FA',
        'AUTENTICACION',
        esDemoFijo
          ? 'Primer factor superado. Esperando código OTP 2FA de demostración'
          : 'Primer factor superado. Código OTP de 6 dígitos enviado por correo vía SendGrid',
        'PENDIENTE'
      );
      return { requires2FA: true };
    } else {
      await finalizarInicioSesion(usr);
      return { requires2FA: false };
    }
  };

  const verify2FACode = async (code) => {
    if (!pending2FAUser) throw new Error('No hay una verificación 2FA pendiente.');

    if (code.trim() !== pending2FAUser.usr_mfa_secret) {
      await registrarAuditoria(pending2FAUser.usr_email, '2FA_FALLIDO', 'AUTENTICACION', 'Código OTP 2FA incorrecto', 'FALLIDO');
      throw new Error('Código de verificación 2FA incorrecto. Intenta nuevamente.');
    }

    const usrVerificado = pending2FAUser;
    const esDemoFijo = ['admin@fisionet.hn', 'sofia.paz@fisionet.hn'].includes(usrVerificado.usr_email);

    if (!esDemoFijo) {
      const nuevoSecret = Math.floor(100000 + Math.random() * 900000).toString();
      await supabase
        .from('tbl_sec_usuarios')
        .update({ usr_mfa_secret: nuevoSecret })
        .eq('usr_id', usrVerificado.usr_id);
    }

    await registrarAuditoria(usrVerificado.usr_email, '2FA_VERIFICADO', 'AUTENTICACION', 'Doble factor validado correctamente', 'EXITOSO');
    await finalizarInicioSesion(usrVerificado);
    setPending2FAUser(null);
  };

  // =========================================================================
  // MÉTODOS DE RECUPERACIÓN DE CUENTA (1: CORREO + OTP | 2: CÓDIGO 2FA ACTIVO)
  // =========================================================================
  const solicitarRecuperacionOTP = async (email, metodo = 'EMAIL_OTP') => {
    const emailNorm = email.trim().toLowerCase();
    const { data: usr, error } = await supabase
      .from('tbl_sec_usuarios')
      .select('*')
      .eq('usr_email', emailNorm)
      .maybeSingle();

    if (error || !usr) {
      await registrarAuditoria(emailNorm, 'RECUPERACION_FALLIDA', 'RECUPERACION_CUENTA', 'Solicitud de recuperación para correo no registrado', 'FALLIDO');
      throw new Error('No existe una cuenta asociada a ese correo electrónico.');
    }

    if (usr.usr_estado === 'INACTIVO') {
      throw new Error('Tu cuenta aún está pendiente de aprobación por el administrador.');
    }

    const esDemoFijo = ['admin@fisionet.hn', 'sofia.paz@fisionet.hn'].includes(usr.usr_email);

    if (metodo === '2FA_DIRECTO') {
      if (!usr.usr_mfa_enabled || !usr.usr_mfa_secret) {
        throw new Error('Esta cuenta no tiene un código 2FA activo disponible. Usa el método de Correo + Código OTP.');
      }
      await registrarAuditoria(usr.usr_email, 'SOLICITUD_RECUPERACION_2FA', 'RECUPERACION_CUENTA', 'Inicio de recuperación de cuenta mediante 2FA activo', 'PENDIENTE');
      return {
        esDemoFijo,
        codigoDemo: esDemoFijo ? usr.usr_mfa_secret : null,
        mensaje: 'Ingresa el código 2FA de 6 dígitos vinculado a tu cuenta y define tu nueva contraseña.',
      };
    }

    const codigoOTP = esDemoFijo
      ? usr.usr_mfa_secret || '123456'
      : Math.floor(100000 + Math.random() * 900000).toString();

    if (!esDemoFijo) {
      const { error: updErr } = await supabase
        .from('tbl_sec_usuarios')
        .update({ usr_mfa_secret: codigoOTP })
        .eq('usr_id', usr.usr_id);

      if (updErr) {
        throw new Error('No se pudo generar el código de recuperación.');
      }

      const { error: fnError } = await supabase.functions.invoke('send-otp', {
        body: {
          email: usr.usr_email,
          nombre: usr.usr_username,
          otpCode: codigoOTP,
        },
      });

      if (fnError) {
        throw new Error('No se pudo enviar el correo de recuperación. Verifica tu conexión.');
      }
    }

    await registrarAuditoria(
      usr.usr_email,
      'SOLICITUD_RECUPERACION_OTP',
      'RECUPERACION_CUENTA',
      esDemoFijo
        ? 'Código OTP de recuperación generado (modo demostración)'
        : 'Código OTP de recuperación de 6 dígitos enviado al correo vía SendGrid',
      'PENDIENTE'
    );

    return {
      esDemoFijo,
      codigoDemo: esDemoFijo ? codigoOTP : null,
      mensaje: esDemoFijo
        ? 'Cuenta demo detectada: usa el código de verificación mostrado abajo.'
        : `Hemos enviado un código OTP de 6 dígitos a ${usr.usr_email}.`,
    };
  };

  const confirmarRecuperacionCuenta = async ({ email, otpCode, nuevaPassword, metodo = 'EMAIL_OTP', soloDesbloquear = false }) => {
    const emailNorm = email.trim().toLowerCase();
    const { data: usr } = await supabase
      .from('tbl_sec_usuarios')
      .select('*')
      .eq('usr_email', emailNorm)
      .maybeSingle();

    if (!usr) {
      throw new Error('Usuario no encontrado.');
    }

    if (!usr.usr_mfa_secret || otpCode.trim() !== usr.usr_mfa_secret) {
      await registrarAuditoria(
        usr.usr_email,
        'RECUPERACION_OTP_INVALIDO',
        'RECUPERACION_CUENTA',
        `Código ${metodo} incorrecto durante recuperación de cuenta`,
        'FALLIDO'
      );
      throw new Error('El código de verificación de 6 dígitos es incorrecto.');
    }

    const esDemoFijo = ['admin@fisionet.hn', 'sofia.paz@fisionet.hn'].includes(usr.usr_email);
    const nuevoSecretInvalidador = Math.floor(100000 + Math.random() * 900000).toString();

    const camposActualizar = {
      usr_estado: 'ACTIVO',
      usr_intentos_fallidos: 0,
      usr_bloqueado_hasta: null,
      usr_mfa_secret: esDemoFijo ? usr.usr_mfa_secret : nuevoSecretInvalidador,
    };

    if (!soloDesbloquear && nuevaPassword) {
      camposActualizar.usr_password_hash = await hashPasswordSHA256(nuevaPassword);

      if ('usr_clave_expira_en' in usr) {
        const { data: paramVigencia } = await supabase
          .from('tbl_sec_parametros')
          .select('par_valor')
          .eq('par_codigo', 'VIGENCIA_CLAVE_DIAS')
          .maybeSingle();
        const diasVigencia = parseInt(paramVigencia?.par_valor || '90', 10);
        camposActualizar.usr_clave_expira_en = new Date(
          Date.now() + diasVigencia * 24 * 60 * 60 * 1000
        ).toISOString();
      }
    }

    const { error: errUpdate } = await supabase
      .from('tbl_sec_usuarios')
      .update(camposActualizar)
      .eq('usr_id', usr.usr_id);

    if (errUpdate) {
      throw new Error(`Error al actualizar cuenta: ${errUpdate.message}`);
    }

    const detalleAuditoria = soloDesbloquear
      ? `Cuenta desbloqueada exitosamente mediante ${metodo}`
      : `Contraseña restablecida y cuenta activa mediante ${metodo}`;

    await registrarAuditoria(
      usr.usr_email,
      soloDesbloquear ? 'CUENTA_DESBLOQUEADA_USUARIO' : 'CLAVE_RESTABLECIDA',
      'RECUPERACION_CUENTA',
      detalleAuditoria,
      'EXITOSO'
    );
  };

  const finalizarInicioSesion = async (usr) => {
    const { data: usrRol } = await supabase
      .from('tbl_sec_usuarios_roles')
      .select('rol_id, tbl_sec_roles(*)')
      .eq('usr_id', usr.usr_id)
      .maybeSingle();

    const rolObj = usrRol?.tbl_sec_roles || { rol_id: 1, rol_codigo: 'ROL_ADMIN', rol_nombre: 'Administrador' };

    const { data: permsData } = await supabase
      .from('tbl_sec_permisos')
      .select('*, tbl_sec_objetos(*)')
      .eq('rol_id', rolObj.rol_id);

    const { data: jwtParam } = await supabase
      .from('tbl_sec_parametros')
      .select('par_valor')
      .eq('par_codigo', 'JWT_EXPIRACION_SEG')
      .maybeSingle();
    const segundosVigencia = parseInt(jwtParam?.par_valor || '900', 10);
    const expiresAt = new Date(Date.now() + segundosVigencia * 1000).toISOString();

    await supabase
      .from('tbl_sec_usuarios')
      .update({ usr_ultimo_login: new Date().toISOString() })
      .eq('usr_id', usr.usr_id);

    await registrarAuditoria(usr.usr_email, 'LOGIN_EXITOSO', 'AUTENTICACION', `Acceso concedido con rol ${rolObj.rol_codigo}`, 'EXITOSO');

    const sessionPayload = { user: usr, role: rolObj, permissions: permsData || [], expiresAt };
    localStorage.setItem('fisionet_session', JSON.stringify(sessionPayload));

    setUser(usr);
    setRole(rolObj);
    setPermissions(permsData || []);
    setJwtExpiresAt(expiresAt);
  };

  const logout = async (isAuto = false) => {
    if (user && !isAuto) {
      await registrarAuditoria(user.usr_email, 'LOGOUT', 'AUTENTICACION', 'Cierre de sesión manual', 'EXITOSO');
    }
    localStorage.removeItem('fisionet_session');
    setUser(null);
    setRole(null);
    setPermissions([]);
    setPending2FAUser(null);
    setJwtExpiresAt(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        permissions,
        pending2FAUser,
        jwtExpiresAt,
        loading,
        loginStep1,
        verify2FACode,
        solicitarRecuperacionOTP,
        confirmarRecuperacionCuenta,
        renovarSesion,
        logout,
        registrarAuditoria,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);