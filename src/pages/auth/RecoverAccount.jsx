import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  KeyRound,
  Mail,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

export default function RecoverAccount() {
  const { solicitarRecuperacionOTP, confirmarRecuperacionCuenta } = useAuth();
  const navigate = useNavigate();

  const [paso, setPaso] = useState(1); // 1: Solicitar OTP | 2: Validar OTP y Nueva Contraseña

  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [nuevaPassword, setNuevaPassword] = useState('');
  const [confirmarPassword, setConfirmarPassword] = useState('');

  const [infoMsg, setInfoMsg] = useState('');
  const [codigoDemo, setCodigoDemo] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [exitoFinal, setExitoFinal] = useState(false);
  const [loading, setLoading] = useState(false);

  const validarPoliticaClave = (pwd) => {
    if (pwd.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
    if (!/[A-Z]/.test(pwd)) return 'Debe incluir al menos una letra mayúscula.';
    if (!/[a-z]/.test(pwd)) return 'Debe incluir al menos una letra minúscula.';
    if (!/[0-9]/.test(pwd)) return 'Debe incluir al menos un número.';
    return null;
  };

  const handlePaso1 = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setCodigoDemo(null);
    setLoading(true);

    try {
      const resp = await solicitarRecuperacionOTP(email, 'EMAIL_OTP');
      setInfoMsg(resp.mensaje);
      if (resp.codigoDemo) setCodigoDemo(resp.codigoDemo);
      setPaso(2);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handlePaso2 = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    const errPolitica = validarPoliticaClave(nuevaPassword);
    if (errPolitica) {
      setErrorMsg(errPolitica);
      return;
    }
    if (nuevaPassword !== confirmarPassword) {
      setErrorMsg('Las contraseñas no coinciden.');
      return;
    }

    setLoading(true);
    try {
      await confirmarRecuperacionCuenta({
        email,
        otpCode,
        nuevaPassword,
        metodo: 'EMAIL_OTP',
        soloDesbloquear: false,
      });
      setExitoFinal(true);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 mb-5"
        >
          <ArrowLeft size={15} /> Volver al inicio de sesión
        </Link>

        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center mb-3">
            <KeyRound size={28} />
          </div>
          <h1 className="text-xl font-bold text-[#0F172A]">Recuperación de Contraseña</h1>
          <p className="text-xs text-slate-500 mt-1">
            Te enviaremos un código OTP de 6 dígitos a tu correo electrónico para restablecer tu clave.
          </p>
        </div>

        {exitoFinal ? (
          <div className="text-center space-y-4 py-4">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 size={30} />
            </div>
            <h2 className="text-lg font-bold text-slate-900">¡Contraseña Restablecida!</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tu nueva contraseña se ha guardado con cifrado SHA-256 y tu cuenta está lista para iniciar sesión.
            </p>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="w-full py-3 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white font-semibold text-sm transition cursor-pointer"
            >
              Ir a Iniciar Sesión
            </button>
          </div>
        ) : (
          <>
            {errorMsg && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2 text-red-700 text-xs">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {infoMsg && (
              <div className="mb-4 p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 text-xs">
                {infoMsg}
                {codigoDemo && (
                  <p className="mt-1.5 font-mono font-bold text-sky-900">
                    Código OTP Demo: {codigoDemo}
                  </p>
                )}
              </div>
            )}

            {paso === 1 ? (
              <form onSubmit={handlePaso1} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Correo Electrónico Registrado
                  </label>
                  <div className="relative">
                    <Mail size={17} className="absolute left-3.5 top-3 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="usuario@fisionet.hn"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0284C7]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white font-semibold text-sm transition cursor-pointer disabled:opacity-60"
                >
                  {loading ? 'Enviando código OTP...' : 'Enviar Código OTP al Correo'}
                </button>
              </form>
            ) : (
              <form onSubmit={handlePaso2} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Código OTP recibido (6 dígitos)
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000"
                    className="w-full text-center tracking-[0.45em] text-xl font-bold py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:border-[#0284C7]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nueva Contraseña
                  </label>
                  <input
                    type="password"
                    required
                    value={nuevaPassword}
                    onChange={(e) => setNuevaPassword(e.target.value)}
                    placeholder="Mín. 8 caracteres, Mayús, Minús y Número"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0284C7]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Confirmar Nueva Contraseña
                  </label>
                  <input
                    type="password"
                    required
                    value={confirmarPassword}
                    onChange={(e) => setConfirmarPassword(e.target.value)}
                    placeholder="Repite la nueva contraseña"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0284C7]"
                  />
                </div>

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPaso(1);
                      setErrorMsg('');
                      setInfoMsg('');
                    }}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Atrás
                  </button>
                  <button
                    type="submit"
                    disabled={loading || otpCode.length < 6}
                    className="flex-1 py-2.5 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white font-semibold text-sm transition cursor-pointer disabled:opacity-50"
                  >
                    {loading ? 'Validando...' : 'Restablecer Contraseña'}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}