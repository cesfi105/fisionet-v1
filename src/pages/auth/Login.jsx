import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { HeartPulse, Lock, Mail, AlertCircle, ShieldCheck, Clock, KeyRound, Eye, EyeOff } from 'lucide-react';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [bloqueadoHasta, setBloqueadoHasta] = useState(null);
  const [segundosRestantes, setSegundosRestantes] = useState(0);

  const { loginStep1 } = useAuth();
  const navigate = useNavigate();

  // Temporizador en vivo cuando la cuenta está bloqueada
  useEffect(() => {
    if (!bloqueadoHasta) return;

    const actualizarContador = () => {
      const diff = Math.ceil((new Date(bloqueadoHasta) - new Date()) / 1000);
      if (diff <= 0) {
        setBloqueadoHasta(null);
        setSegundosRestantes(0);
        setErrorMsg('');
      } else {
        setSegundosRestantes(diff);
      }
    };

    actualizarContador();
    const timer = setInterval(actualizarContador, 1000);
    return () => clearInterval(timer);
  }, [bloqueadoHasta]);

  const formatearTiempo = (totalSegundos) => {
    const min = Math.floor(totalSegundos / 60).toString().padStart(2, '0');
    const seg = (totalSegundos % 60).toString().padStart(2, '0');
    return `${min}:${seg}`;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setBloqueadoHasta(null);
    setLoading(true);
    try {
      const result = await loginStep1(email, password);
      if (result.requires2FA) {
        navigate('/verify-2fa');
      } else {
        navigate('/panel');
      }
    } catch (err) {
      setErrorMsg(err.message);
      if (err.bloqueadoHasta) {
        setBloqueadoHasta(err.bloqueadoHasta);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
        {/* Logo FisioNet */}
        <div className="flex flex-col items-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-[#0284C7] flex items-center justify-center text-white shadow-md mb-3">
            <HeartPulse size={30} />
          </div>
          <h1 className="text-2xl font-bold text-[#0F172A]">FisioNet</h1>
          <p className="text-sm text-slate-500 mt-1">Portal de Acceso Seguro · Tegucigalpa, M.D.C.</p>
        </div>

        {/* Alerta de Error o Bloqueo con Contador */}
        {errorMsg && (
          <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
            <div className="flex items-start gap-2.5">
              <AlertCircle size={18} className="shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>

            {segundosRestantes > 0 && (
              <div className="mt-3 pt-2.5 border-t border-red-200/70 space-y-2">
                <div className="flex items-center justify-between bg-white/70 px-3 py-2 rounded-lg">
                  <span className="text-xs font-semibold text-red-800 flex items-center gap-1.5">
                    <Clock size={14} /> Tiempo restante de bloqueo:
                  </span>
                  <span className="font-mono font-bold text-base text-red-700">
                    {formatearTiempo(segundosRestantes)}
                  </span>
                </div>

                <Link
                  to="/recover-account"
                  className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-bold text-red-800 hover:text-red-950 bg-white/80 hover:bg-white py-2 rounded-lg border border-red-200 transition"
                >
                  <KeyRound size={13} /> Desbloquear cuenta ahora con OTP / 2FA
                </Link>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Correo Electrónico
            </label>
            <div className="relative">
              <Mail size={18} className="absolute left-3.5 top-3 text-slate-400" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@fisionet.hn"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0284C7]"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Contraseña
            </label>
            <div className="relative">
              <Lock size={18} className="absolute left-3.5 top-3 text-slate-400" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••"
                className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0284C7]"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
                title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition cursor-pointer"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            <div className="flex justify-center mt-1.5">
              <Link
                to="/recover-account"
                className="text-xs font-semibold text-[#0284C7] hover:underline"
              >
                ¿Olvidaste tu contraseña o cuenta bloqueada?
              </Link>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || segundosRestantes > 0}
            className="w-full py-3 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white font-semibold text-sm transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {segundosRestantes > 0
              ? `Cuenta bloqueada (${formatearTiempo(segundosRestantes)})`
              : loading
              ? 'Verificando credenciales...'
              : 'Iniciar Sesión'}
          </button>
        </form>

        {/* Enlace al Registro de Nuevos Usuarios */}
        <p className="text-center text-sm text-slate-600 mt-5">
          ¿No tienes cuenta en FisioNet?{' '}
          <Link to="/register" className="text-[#0284C7] font-semibold hover:underline">
            Regístrate aquí
          </Link>
        </p>

        {/* Pie informativo de políticas de seguridad */}
        <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-center gap-2 text-xs text-slate-400">
          <ShieldCheck size={15} className="text-[#0284C7]" />
          <span>Encriptación SHA-256 · Bloqueo tras 3 intentos · 2FA</span>
        </div>
      </div>
    </div>
  );
}