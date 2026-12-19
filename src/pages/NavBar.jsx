import { useState } from "react";
import {
  LayoutDashboard,
  Users,
  FlaskConical,
  ClipboardList,
  Stethoscope,
  Wallet,
  Settings,
  ChevronLeft,
  Pin,
  LogOut,
  User as UserIcon,
  Shield,
  Code2,
  UserCheck,
  Menu,
  X,
  Snowflake,
  Phone,
  Mail,
} from "lucide-react";
import NavItem from "../components/NavItem.jsx";
import SnowCap3D from "../components/common/SnowCap3D.jsx";
import { BRAND } from "../config/brand";

const primaryItems = [
  { name: "Dashboard", path: "/", icon: LayoutDashboard },
  { name: "Patients", path: "/patients", icon: Users },
  { name: "Samples", path: "/samples", icon: FlaskConical },
  { name: "Tests", path: "/tests", icon: ClipboardList },
  { name: "Diagnosis", path: "/diagnosis", icon: Stethoscope },
  { name: "Collection", path: "/collection", icon: Wallet },
  { name: "Doctors", path: "/doctors", icon: UserCheck },
];

const mobileQuickItems = [
  { name: "Dashboard", label: "Home", path: "/", icon: LayoutDashboard },
  { name: "Patients", label: "Patients", path: "/patients", icon: Users },
  { name: "Samples", label: "Samples", path: "/samples", icon: FlaskConical },
  {
    name: "Diagnosis",
    label: "Diagnosis",
    path: "/diagnosis",
    icon: Stethoscope,
  },
];

const NAV_SNOWFLAKES = [
  {
    left: "12%",
    size: 4.5,
    duration: "12s",
    delay: "-2s",
    drift: "8px",
    opacity: 0.55,
    z: "18px",
  },
  {
    left: "34%",
    size: 3.5,
    duration: "15s",
    delay: "-6s",
    drift: "-6px",
    opacity: 0.5,
    z: "12px",
  },
  {
    left: "58%",
    size: 5.5,
    duration: "14s",
    delay: "-9s",
    drift: "10px",
    opacity: 0.45,
    z: "26px",
  },
  {
    left: "78%",
    size: 3.5,
    duration: "11s",
    delay: "-4s",
    drift: "-8px",
    opacity: 0.6,
    z: "14px",
  },
  {
    left: "90%",
    size: 4.5,
    duration: "16s",
    delay: "-11s",
    drift: "6px",
    opacity: 0.45,
    z: "22px",
  },
];

function SnowOverlay() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {/* Frosted winter cap */}
      <div className="absolute inset-x-0 top-0 h-16 bg-linear-to-b from-sky-200/18 via-white/4 to-transparent" />
      {NAV_SNOWFLAKES.map((flake, idx) => (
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
  );
}

export default function NavBar({
  activePage,
  navigateTo,
  collapsed,
  onToggleCollapse,
  user,
  onLogout,
}) {
  const [hovered, setHovered] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const isCollapsed = collapsed && !hovered;

  const role = (user?.role || "user").toLowerCase();
  const isDeveloper = role === "developer";

  const roleBadges = {
    developer: {
      label: "DEVELOPER",
      color: "bg-purple-500/20 text-purple-300 border-purple-500/30",
      icon: Code2,
    },
    admin: {
      label: "ADMIN",
      color: "bg-amber-500/20 text-amber-300 border-amber-500/30",
      icon: Shield,
    },
    user: {
      label: "USER",
      color: "bg-teal-500/20 text-teal-300 border-teal-500/30",
      icon: UserIcon,
    },
  };

  const currentBadge = roleBadges[role] || roleBadges.user;
  const RoleIcon = currentBadge.icon;

  function handleNavigate(path) {
    setMobileDrawerOpen(false);
    navigateTo(path);
  }

  return (
    <>
      {/* Mobile Top Header Bar (< md) */}
      <header className="nav-textured-surface fixed top-0 inset-x-0 z-40 flex h-14 items-center justify-between border-b border-sky-200/15 px-3 text-slate-100 shadow-lg md:hidden print:hidden overflow-hidden">
        <SnowOverlay />
        <div className="relative z-10 flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Open navigation menu"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/15 bg-white/10 text-white hover:bg-white/20 active:scale-95 cursor-pointer"
          >
            <Menu size={20} />
          </button>

          <button
            type="button"
            onClick={() => handleNavigate("/")}
            className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
          >
            <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white p-0.5 shadow-sm border border-sky-200/40">
              <img
                src={BRAND.logo}
                alt={`${BRAND.companyName} logo`}
                className="h-full w-full object-contain rounded-md"
              />
              <Snowflake
                size={9}
                className="absolute -top-1 -right-1 text-sky-100"
              />
            </span>
            <div className="min-w-0">
              <span className="block text-sm font-extrabold leading-none tracking-tight text-white truncate">
                {BRAND.shortName}{" "}
                <span className="text-teal-300">{BRAND.accentName}</span>
              </span>
              <span className="block truncate text-[10px] font-semibold text-sky-200/80">
                {activePage}
              </span>
            </div>
          </button>
        </div>

        <div className="relative z-10 flex items-center gap-1.5 shrink-0">
          {user && (
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wider ${currentBadge.color}`}
            >
              <RoleIcon size={10} />
              <span>{user.lab_code || currentBadge.label}</span>
            </span>
          )}
          {isDeveloper && (
            <button
              type="button"
              onClick={() => handleNavigate("/settings")}
              aria-label="Settings"
              className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 bg-white/5 text-slate-200 hover:bg-white/15 cursor-pointer"
            >
              <Settings size={16} />
            </button>
          )}
        </div>
      </header>

      {/* Mobile Slide-Over Navigation Drawer (< md) */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden print:hidden">
          <div
            onClick={() => setMobileDrawerOpen(false)}
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs"
            aria-hidden="true"
          />
          <aside className="nav-textured-surface relative z-10 flex h-full w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-sky-200/20 text-slate-200 shadow-2xl">
            <SnowOverlay />
            <div className="relative z-10 flex h-16 shrink-0 items-center justify-between px-4 border-b border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white p-0.5 shadow-sm border border-sky-200/40">
                  <img
                    src={BRAND.logo}
                    alt={`${BRAND.companyName} logo`}
                    className="h-full w-full object-contain rounded-lg"
                  />
                  <Snowflake
                    size={10}
                    className="absolute -top-1 -right-1 text-sky-100"
                  />
                </span>
                <span className="min-w-0">
                  <span className="block text-base font-extrabold leading-none tracking-tight text-white truncate">
                    {BRAND.shortName}{" "}
                    <span className="text-teal-300">{BRAND.accentName}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[9px] font-bold tracking-[0.14em] text-sky-200/75">
                    {user?.lab_code ? `${user.lab_code}` : BRAND.tagline}
                  </span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="grid h-9 w-9 place-items-center rounded-lg border border-white/15 bg-white/10 text-white hover:bg-white/20 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <p className="relative z-10 px-5 pb-2 pt-4 text-[10px] font-bold uppercase tracking-[0.16em] text-sky-200/70">
              Workspace
            </p>

            <nav aria-label="Mobile navigation" className="relative z-10 px-2">
              <ul className="space-y-1">
                {primaryItems.map((item) => (
                  <NavItem
                    key={item.name}
                    item={item}
                    active={activePage === item.name}
                    collapsed={false}
                    onClick={() => handleNavigate(item.path)}
                  />
                ))}
              </ul>
            </nav>

            <div className="flex-1" />

            {user && (
              <div className="relative z-10 mx-2 mb-2 rounded-xl border border-white/10 bg-white/5 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-white">
                      {user.display_name || user.username}
                    </span>
                    <span className="block truncate text-[11px] text-slate-300">
                      @{user.username}
                    </span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-black uppercase tracking-wider shrink-0 ${currentBadge.color}`}
                  >
                    <RoleIcon size={11} strokeWidth={2.5} />
                    <span>{currentBadge.label}</span>
                  </span>
                </div>
                {user.lab_name && (
                  <div className="mt-2 truncate text-[10px] font-medium text-slate-300 border-t border-white/10 pt-1.5">
                    {user.lab_name}
                  </div>
                )}
              </div>
            )}

            <div className="relative z-10 space-y-1 border-t border-white/10 p-2">
              {isDeveloper && (
                <ul className="space-y-1">
                  <NavItem
                    item={{ name: "Settings", icon: Settings }}
                    active={activePage === "Settings"}
                    collapsed={false}
                    showSnow
                    onClick={() => handleNavigate("/settings")}
                  />
                </ul>
              )}
              {user && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    onLogout?.();
                  }}
                  className="group relative flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-left transition-colors hover:bg-rose-500/15 hover:text-rose-300 text-slate-300 cursor-pointer"
                >
                  <span className="pointer-events-none absolute -top-1.5 inset-x-1 opacity-0 group-hover:opacity-80 transition-opacity">
                    <SnowCap3D variant="nav" className="h-2.5" />
                  </span>
                  <LogOut
                    size={17}
                    className="shrink-0 text-slate-300 group-hover:text-rose-400"
                  />
                  <span className="text-[13px] font-medium">Sign Out</span>
                </button>
              )}
              <div className="mt-2 rounded-lg border border-white/10 bg-white/4 px-2.5 py-2 text-[10px] text-slate-300 space-y-1">
                <p className="font-semibold text-sky-200/90 leading-snug">
                  {BRAND.description}
                </p>
                <div className="flex flex-col gap-0.5 text-slate-300/90">
                  <a
                    href={`tel:+91${BRAND.phoneRaw}`}
                    className="inline-flex items-center gap-1.5 hover:text-teal-300 transition-colors"
                  >
                    <Phone size={10} className="text-teal-400 shrink-0" />
                    <span>{BRAND.phoneDisplay}</span>
                  </a>
                  <a
                    href={`mailto:${BRAND.email}`}
                    className="inline-flex items-center gap-1.5 hover:text-teal-300 transition-colors truncate"
                  >
                    <Mail size={10} className="text-teal-400 shrink-0" />
                    <span className="truncate">{BRAND.email}</span>
                  </a>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Mobile Bottom Quick-Access Bar (< md) */}
      <nav
        aria-label="Mobile quick navigation"
        className="nav-textured-surface fixed bottom-0 inset-x-0 z-40 grid grid-cols-5 border-t border-sky-200/15 text-slate-200 shadow-2xl md:hidden print:hidden"
      >
        {mobileQuickItems.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.name;
          return (
            <button
              key={item.name}
              type="button"
              onClick={() => handleNavigate(item.path)}
              className={`flex flex-col items-center justify-center py-2 px-1 text-[10px] font-bold transition cursor-pointer ${
                isActive
                  ? "text-teal-300 bg-white/10"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Icon size={18} strokeWidth={isActive ? 2.4 : 1.9} />
              <span className="mt-0.5 truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className="flex flex-col items-center justify-center py-2 px-1 text-[10px] font-bold text-slate-300 hover:text-white cursor-pointer"
        >
          <Menu size={18} />
          <span className="mt-0.5">More</span>
        </button>
      </nav>

      {/* Desktop Collapsible Sidebar (>= md) */}
      <aside
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setHovered(false);
          }
        }}
        className={`nav-textured-surface fixed inset-y-0 left-0 z-50 hidden md:flex h-screen flex-col overflow-y-auto overflow-x-hidden border-r border-sky-200/15 text-slate-200 transition-[width] duration-200 ease-out print:hidden ${
          isCollapsed ? "w-18" : "w-64 shadow-2xl"
        }`}
      >
        <SnowOverlay />

        {/* Top Header Branding */}
        <div
          className={`relative z-10 flex h-16 shrink-0 items-center ${
            isCollapsed ? "justify-center px-2" : "gap-2.5 px-3.5"
          }`}
        >
          <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white p-1 shadow-sm shadow-black/25 border border-sky-200/40">
            <img
              src={BRAND.logo}
              alt={`${BRAND.companyName} logo`}
              className="h-full w-full object-contain rounded-lg"
            />
            <Snowflake
              size={10}
              className="absolute -top-1 -right-1 text-sky-100"
            />
          </span>
          {!isCollapsed && (
            <span className="min-w-0">
              <span className="block text-base font-extrabold leading-none tracking-tight text-white truncate">
                {BRAND.shortName}{" "}
                <span className="text-teal-300">{BRAND.accentName}</span>
              </span>
              <span className="mt-1 block truncate text-[9px] font-bold tracking-[0.14em] text-sky-200/75 uppercase">
                {user?.lab_code ? `${user.lab_code}` : BRAND.tagline}
              </span>
            </span>
          )}
        </div>

        {/* Navigation Group Header */}
        {!isCollapsed && (
          <p className="relative z-10 px-5 pb-2 pt-4 text-[10px] font-bold uppercase tracking-[0.16em] text-sky-200/70">
            Workspace
          </p>
        )}

        {/* Primary Navigation List */}
        <nav aria-label="Main navigation" className="relative z-10 px-2">
          <ul className="space-y-1">
            {primaryItems.map((item) => (
              <NavItem
                key={item.name}
                item={item}
                active={activePage === item.name}
                collapsed={isCollapsed}
                onClick={() => handleNavigate(item.path)}
              />
            ))}
          </ul>
        </nav>

        <div className="flex-1" />

        {/* User Role Card in Navigation */}
        {user && (
          <div className="relative z-10 mx-2 mb-2">
            {!isCollapsed ? (
              <div className="relative">
                <SnowCap3D
                  variant="nav"
                  className="relative z-10 -mb-1.5 px-2 h-2.5"
                />
                <div className="rounded-xl border border-sky-200/20 bg-white/8 backdrop-blur-xs p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-white">
                          {user.display_name || user.username}
                        </span>
                      </div>
                      {/* <div className="mt-0.5 truncate text-[11px] text-slate-300">
                        @{user.username}
                      </div> */}
                    </div>

                    {/* Role Badge (Developer / Admin / User) */}
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-black uppercase tracking-wider shrink-0 ${currentBadge.color}`}
                    >
                      <RoleIcon size={11} strokeWidth={2.5} />
                      <span>{currentBadge.label}</span>
                    </span>
                  </div>

                  {/* Lab Affiliation */}
                  {user.lab_name && (
                    <div className="mt-2 truncate text-[10px] font-medium text-slate-300 border-t border-white/10 pt-1.5">
                      {user.lab_name}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div
                className="flex justify-center p-2"
                title={`${user.display_name} (${currentBadge.label})`}
              >
                <span
                  className={`grid h-9 w-9 place-items-center rounded-xl border ${currentBadge.color}`}
                >
                  <RoleIcon size={16} />
                </span>
              </div>
            )}
          </div>
        )}

        {/* Settings (Developer Only), Shortcuts, Collapse and Logout Bar */}
        <div className="relative z-10 space-y-1 border-t border-white/10 p-2">
          {isDeveloper && (
            <ul className="space-y-1">
              <NavItem
                item={{ name: "Settings", icon: Settings }}
                active={activePage === "Settings"}
                collapsed={isCollapsed}
                showSnow
                onClick={() => handleNavigate("/settings")}
              />
            </ul>
          )}

          {/* {onOpenShortcuts && (
            <button
              type="button"
              onClick={onOpenShortcuts}
              title={isCollapsed ? "Keyboard Shortcuts (?)" : undefined}
              className={`group relative flex min-h-10 w-full items-center rounded-lg px-3 text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer ${
                isCollapsed ? "justify-center" : "justify-between"
              }`}
            >
              <span className="pointer-events-none absolute -top-1.5 inset-x-1 opacity-0 group-hover:opacity-80 transition-opacity">
                <SnowCap3D variant="nav" className="h-2.5" />
              </span>
              <span className="flex items-center gap-3">
                <Keyboard size={17} className="shrink-0" />
                {!isCollapsed && (
                  <span className="text-[13px] font-medium">Shortcuts</span>
                )}
              </span>
              {!isCollapsed && (
                <kbd className="rounded border border-white/20 bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-200">
                  ?
                </kbd>
              )}
            </button>
          )} */}

          <div className="flex items-center gap-1.5">
            {/* Sidebar Collapse Toggle */}
            <button
              type="button"
              onClick={onToggleCollapse}
              title={collapsed ? "Pin sidebar open" : "Collapse sidebar"}
              aria-label={collapsed ? "Pin sidebar open" : "Collapse sidebar"}
              className={`group relative flex min-h-10 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-300 cursor-pointer ${
                isCollapsed ? "hidden" : collapsed ? "w-10" : "px-2.5 gap-1.5"
              }`}
            >
              <span className="pointer-events-none absolute -top-1.5 inset-x-1 opacity-0 group-hover:opacity-75 transition-opacity">
                <SnowCap3D variant="nav" className="h-2.5" />
              </span>
              {collapsed ? (
                <Pin size={17} />
              ) : (
                <>
                  <ChevronLeft size={17} />
                  <span className="text-xs whitespace-nowrap">Collapse</span>
                </>
              )}
            </button>
            {/* Logout Button */}
            {user && (
              <button
                type="button"
                onClick={onLogout}
                title={isCollapsed ? "Sign Out" : undefined}
                className={`group relative flex min-h-10 flex-1 items-center justify-center rounded-lg px-3 transition-colors hover:bg-rose-500/15 hover:text-rose-300 text-slate-300 cursor-pointer ${
                  isCollapsed ? "" : "gap-2"
                }`}
              >
                <span className="pointer-events-none absolute -top-1.5 inset-x-1 opacity-0 group-hover:opacity-80 transition-opacity">
                  <SnowCap3D variant="nav" className="h-2.5" />
                </span>
                <LogOut
                  size={17}
                  className="shrink-0 text-slate-300 group-hover:text-rose-400"
                />
                {!isCollapsed && (
                  <span className="text-[13px] font-medium text-slate-200 group-hover:text-rose-300">
                    Sign Out
                  </span>
                )}
              </button>
            )}
          </div>

          {!isCollapsed && (
            <div className="mt-1 rounded-lg border border-white/10 bg-white/4 px-2.5 py-2 text-[10px] text-slate-300 space-y-1">
              <p className="font-semibold text-sky-200/90 leading-snug">
                {BRAND.description}
              </p>
              <div className="flex flex-col gap-0.5 text-slate-300/90">
                <a
                  href={`tel:+91${BRAND.phoneRaw}`}
                  className="inline-flex items-center gap-1.5 hover:text-teal-300 transition-colors"
                >
                  <Phone size={10} className="text-teal-400 shrink-0" />
                  <span>{BRAND.phoneDisplay}</span>
                </a>
                <a
                  href={`mailto:${BRAND.email}`}
                  className="inline-flex items-center gap-1.5 hover:text-teal-300 transition-colors truncate"
                >
                  <Mail size={10} className="text-teal-400 shrink-0" />
                  <span className="truncate">{BRAND.email}</span>
                </a>
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
