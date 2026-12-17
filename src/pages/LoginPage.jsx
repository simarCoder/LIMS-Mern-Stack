import { useState, useEffect, useCallback, useRef } from "react";
import {
  Microscope,
  Building2,
  User,
  Lock,
  ArrowRight,
  AlertCircle,
  ShieldCheck,
  CheckCircle2,
  Activity,
  RotateCw,
  Snowflake,
  Phone,
  Mail,
} from "lucide-react";
import { fetchLabByCode, checkServerHealth } from "../services/api";
import SnowCap3D from "../components/common/SnowCap3D";
import SnowflakeLoaderOverlay from "../components/common/SnowflakeLoaderOverlay";
import { BRAND } from "../config/brand";

const LOGIN_SNOWFLAKES = [
  { left: "6%", size: 5, duration: "13s", delay: "-2s", drift: "18px", opacity: 0.55, z: "18px" },
  { left: "14%", size: 7, duration: "16s", delay: "-7s", drift: "-14px", opacity: 0.5, z: "32px" },
  { left: "23%", size: 3.5, duration: "11s", delay: "-4s", drift: "12px", opacity: 0.65, z: "10px" },
  { left: "32%", size: 6, duration: "15s", delay: "-9s", drift: "-18px", opacity: 0.45, z: "26px" },
  { left: "41%", size: 4.5, duration: "12s", delay: "-1s", drift: "16px", opacity: 0.55, z: "14px" },
  { left: "52%", size: 7, duration: "17s", delay: "-6s", drift: "-12px", opacity: 0.5, z: "34px" },
  { left: "63%", size: 3.5, duration: "10s", delay: "-3s", drift: "14px", opacity: 0.65, z: "12px" },
  { left: "72%", size: 6, duration: "14s", delay: "-10s", drift: "-16px", opacity: 0.5, z: "28px" },
  { left: "81%", size: 4.5, duration: "13s", delay: "-5s", drift: "10px", opacity: 0.6, z: "16px" },
  { left: "90%", size: 7, duration: "16s", delay: "-8s", drift: "-15px", opacity: 0.5, z: "30px" },
  { left: "19%", size: 4, duration: "18s", delay: "-12s", drift: "20px", opacity: 0.4, z: "8px" },
  { left: "58%", size: 3.5, duration: "15s", delay: "-11s", drift: "-10px", opacity: 0.45, z: "10px" },
  { left: "77%", size: 5, duration: "19s", delay: "-14s", drift: "14px", opacity: 0.4, z: "20px" },
  { left: "95%", size: 4, duration: "12s", delay: "-4s", drift: "-12px", opacity: 0.55, z: "14px" },
];

export default function LoginPage({ onLoginSuccess, authError: initialError = "" }) {
  const [labCode, setLabCode] = useState("");
  const [labName, setLabName] = useState("");
  const [isLookingUpLab, setIsLookingUpLab] = useState(false);
  const [labFound, setLabFound] = useState(false);

  // Server health state: 'checking' | 'online' | 'waking' | 'offline'
  const [serverStatus, setServerStatus] = useState("checking");
  const [wakeElapsed, setWakeElapsed] = useState(0);
  const pollTimerRef = useRef(null);
  const elapsedTimerRef = useRef(null);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(initialError);

  // Health probe routine
  const probeHealth = useCallback(async () => {
    const res = await checkServerHealth();
    if (res.ok) {
      setServerStatus("online");
      setWakeElapsed(0);
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
      return true;
    } else {
      setServerStatus("waking");
      return false;
    }
  }, []);

  // Monitor server health & auto-wake polling
  useEffect(() => {
    let isMounted = true;

    async function initialCheck() {
      const isUp = await probeHealth();
      if (!isUp && isMounted) {
        // Start counter
        setWakeElapsed(1);
        elapsedTimerRef.current = setInterval(() => {
          setWakeElapsed((prev) => prev + 1);
        }, 1000);

        // Poll every 3.5 seconds
        pollTimerRef.current = setInterval(async () => {
          const ok = await probeHealth();
          if (ok && isMounted) {
            clearInterval(pollTimerRef.current);
            clearInterval(elapsedTimerRef.current);
          }
        }, 3500);
      }
    }

    initialCheck();

    return () => {
      isMounted = false;
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
    };
  }, [probeHealth]);

  function handleLabCodeChange(val) {
    const uppercaseVal = val.toUpperCase();
    setLabCode(uppercaseVal);
    if (!uppercaseVal.trim()) {
      setLabName("");
      setLabFound(false);
    }
  }

  // Lookup of Lab Name by Lab Code (also triggers when server comes online)
  useEffect(() => {
    const code = labCode.trim().toUpperCase();
    if (!code) return;

    let active = true;
    const timer = setTimeout(() => {
      setIsLookingUpLab(true);
      fetchLabByCode(code)
        .then((data) => {
          if (active && data?.lab_name) {
            setLabName(data.lab_name);
            setLabFound(true);
            setErrorMessage("");
          }
        })
        .catch(() => {
          if (active) {
            setLabName("");
            setLabFound(false);
          }
        })
        .finally(() => {
          if (active) setIsLookingUpLab(false);
        });
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [labCode, serverStatus]);

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMessage("");

    const code = labCode.trim().toUpperCase();
    const uname = username.trim();

    if (!code) {
      setErrorMessage("Please enter the Lab Code.");
      return;
    }
    if (!uname) {
      setErrorMessage("Please enter your Username.");
      return;
    }
    if (!password) {
      setErrorMessage("Please enter your Password.");
      return;
    }

    if (serverStatus === "waking") {
      setErrorMessage("Cloud backend is currently waking up from sleep mode (~20s). Please wait for the indicator to turn green.");
      return;
    }

    setIsSubmitting(true);
    try {
      await onLoginSuccess(code, uname, password);
      setPassword("");
    } catch (err) {
      setErrorMessage(err.message || "Invalid credentials. Please check your details.");
    } finally {
      setIsSubmitting(false);
    }
  }

  // Quick preset helper for development/testing
  function handleQuickFill(presetRole) {
    if (!labCode.trim()) {
      setLabCode("LAB01");
    }
    if (presetRole === "developer") {
      setUsername("developer");
      setPassword("dev123");
    } else if (presetRole === "admin") {
      setUsername("admin");
      setPassword("admin123");
    } else {
      setUsername("staff");
      setPassword("staff123");
    }
    setErrorMessage("");
  }

  return (
    <div className="login-light-grid relative min-h-screen w-full overflow-hidden flex flex-col justify-center items-center p-3.5 sm:p-6 text-zinc-100 selection:bg-teal-500 selection:text-white">
      <SnowflakeLoaderOverlay
        visible={isSubmitting}
        label="Signing In..."
        sublabel="Verifying laboratory credentials"
        blocking
      />

      {/* Seasonal 3D Snowy Frost Texture Overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-sky-200/12 via-white/[0.03] to-transparent" />
        {LOGIN_SNOWFLAKES.map((flake, idx) => (
          <span
            key={idx}
            className="snow-flake"
            style={{
              left: flake.left,
              width: `${flake.size}px`,
              height: `${flake.size}px`,
              "--snow-duration": flake.duration,
              "--snow-delay": flake.delay,
              "--snow-drift": flake.drift,
              "--snow-opacity": flake.opacity,
              "--snow-z": flake.z,
            }}
          />
        ))}
      </div>

      <div className="relative z-10 w-full max-w-md">
        {/* Header Branding */}
        <div className="text-center mb-5 sm:mb-6">
          <div className="relative inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-white p-1.5 shadow-xl shadow-teal-500/20 mb-3 border border-sky-200/60">
            <SnowCap3D variant="nav" className="absolute -top-2 inset-x-0 px-0.5" />
            <img
              src={BRAND.logo}
              alt={`${BRAND.companyName} logo`}
              className="h-full w-full object-contain rounded-xl"
            />
            <Snowflake
              size={12}
              className="crystal-twinkle absolute -top-1.5 -right-1.5 text-sky-200 drop-shadow"
            />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            {BRAND.shortName}{" "}
            <span className="text-teal-400">{BRAND.accentName}</span>
          </h1>
          <p className="mt-1 text-xs font-medium text-sky-200/80 tracking-wide">
            {BRAND.description}
          </p>
        </div>

        {/* Deep Charcoal / Obsidian Login Card with 3D Snowdrift Cap */}
        <div className="relative">
          <SnowCap3D
            variant="card"
            className="relative z-20 -mb-2.5 px-2.5 sm:px-3"
          />
          <div className="relative z-10 rounded-2xl border border-sky-200/20 bg-[#0e1118]/95 backdrop-blur-md p-5 sm:p-7 shadow-2xl shadow-black/80">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-3.5 mb-5">
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">Sign In</h2>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {serverStatus === "online" && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-400 border border-emerald-500/25">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400"></span>
                  Server Online
                </span>
              )}
              {serverStatus === "waking" && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-amber-400 border border-amber-500/25 animate-pulse">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-ping"></span>
                  Waking Up ({wakeElapsed}s)...
                </span>
              )}
              {serverStatus === "checking" && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-800 px-2.5 py-0.5 text-[10px] font-semibold text-zinc-400 border border-zinc-700">
                  <Activity size={10} className="animate-spin text-teal-400" />
                  Connecting...
                </span>
              )}
              <span className="rounded-md bg-teal-500/10 px-2 py-0.5 text-[10px] font-bold text-teal-400 border border-teal-500/25">
                Secure Session
              </span>
            </div>
          </div>

          {/* Cloud Auto-Wake Notice */}
          {serverStatus === "waking" && (
            <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              <div className="flex items-start gap-2.5">
                <RotateCw size={16} className="shrink-0 text-amber-400 animate-spin mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-amber-300">
                    Cloud Backend Waking Up (~20-25s)
                  </p>
                  <p className="text-[11px] text-amber-200/80 leading-relaxed">
                    Render free-tier instances sleep after inactivity. We are waking it up automatically ({wakeElapsed}s elapsed). Your lab will connect as soon as it boots!
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Error Message */}
          {errorMessage && (
            <div
              role="alert"
              className="mb-4 flex items-center gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs sm:text-sm text-rose-300"
            >
              <AlertCircle size={16} className="shrink-0 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {/* Lab Code */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1">
                Lab Code *
              </label>
              <div className="relative">
                <Building2
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500"
                />
                <input
                  type="text"
                  value={labCode}
                  onChange={(e) => handleLabCodeChange(e.target.value)}
                  placeholder="Enter Lab Code (e.g. BDS)"
                  className="w-full rounded-xl border border-zinc-800 bg-[#060709] py-2.5 pl-10 pr-10 text-sm font-mono font-bold text-white uppercase placeholder:text-zinc-600 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  required
                />
                {labFound && (
                  <CheckCircle2
                    size={16}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-emerald-400"
                  />
                )}
              </div>
            </div>

            {/* Lab Name (Autofilled display) */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Lab Name (Autofilled)
              </label>
              <input
                type="text"
                value={
                  isLookingUpLab
                    ? "Verifying lab code..."
                    : labName || (labCode ? "No laboratory found for this code" : "Enter Lab Code above")
                }
                readOnly
                disabled
                className={`w-full rounded-xl border py-2.5 px-3.5 text-xs sm:text-sm font-medium select-none ${
                  labFound
                    ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-300 font-semibold"
                    : "border-zinc-800/50 bg-[#08090b] text-zinc-500 italic"
                }`}
              />
            </div>

            {/* Username */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1">
                Username *
              </label>
              <div className="relative">
                <User
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500"
                />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. developer, admin, or staff"
                  autoComplete="username"
                  className="w-full rounded-xl border border-zinc-800 bg-[#060709] py-2.5 pl-10 pr-3.5 text-sm text-white placeholder:text-zinc-600 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  required
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1">
                Password *
              </label>
              <div className="relative">
                <Lock
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500"
                />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-zinc-800 bg-[#060709] py-2.5 pl-10 pr-3.5 text-sm text-white placeholder:text-zinc-600 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  required
                />
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 py-2.5 text-sm font-bold text-white shadow-lg shadow-teal-900/30 transition hover:bg-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-400 disabled:opacity-50 cursor-pointer"
            >
              <span>{isSubmitting ? "Authenticating..." : "Sign In to Workspace"}</span>
              <ArrowRight size={15} />
            </button>
          </form>

          {/* Quick Demo Credentials (Local Development Only — Excluded in Production Builds) */}
          {import.meta.env.DEV && (
            <div className="mt-5 border-t border-zinc-800/80 pt-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-2 flex items-center gap-1.5">
                <ShieldCheck size={12} className="text-teal-400" />
                <span>Quick Test Accounts (Dev Only):</span>
              </p>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleQuickFill("developer")}
                  className="rounded-lg border border-purple-500/30 bg-purple-500/10 px-2 py-1.5 text-xs font-bold text-purple-300 transition hover:bg-purple-500/20 cursor-pointer"
                >
                  Developer
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFill("admin")}
                  className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs font-bold text-amber-300 transition hover:bg-amber-500/20 cursor-pointer"
                >
                  Admin
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFill("user")}
                  className="rounded-lg border border-teal-500/30 bg-teal-500/10 px-2 py-1.5 text-xs font-bold text-teal-300 transition hover:bg-teal-500/20 cursor-pointer"
                >
                  Staff (User)
                </button>
              </div>
            </div>
          )}
        </div>
        </div>

        {/* Company Info & Support Footer */}
        <div className="mt-4 rounded-xl border border-white/10 bg-[#0e1118]/80 backdrop-blur-sm px-4 py-3 text-center shadow-lg">
          <p className="text-[11px] font-bold tracking-wide text-slate-200">
            {BRAND.companyName}{" "}
            <span className="text-teal-400/90 font-semibold">· {BRAND.tagline}</span>
          </p>
          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
            <a
              href={`tel:+91${BRAND.phoneRaw}`}
              className="inline-flex items-center gap-1.5 hover:text-teal-300 transition-colors"
            >
              <Phone size={11} className="text-teal-400" />
              <span>{BRAND.phoneDisplay}</span>
            </a>
            <a
              href={`mailto:${BRAND.email}`}
              className="inline-flex items-center gap-1.5 hover:text-teal-300 transition-colors"
            >
              <Mail size={11} className="text-teal-400" />
              <span>{BRAND.email}</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
