import type { ThemeSkin } from '../types/escape';

export interface SkinThemeMeta {
  id: ThemeSkin;
  label: string;
  icon: string;
  pageBg: string;
  headerBg: string;
  panelBg: string;
  panelBorder: string;
  accentText: string;
  accentBadge: string;
  buttonPrimary: string;
  fontClass: string;
  sceneFallbackBg: string;
}

export const THEME_SKINS: Record<ThemeSkin, SkinThemeMeta> = {
  lab: {
    id: 'lab',
    label: 'Laboratorio / Clínica',
    icon: '🔬',
    pageBg: 'bg-slate-950 text-slate-100',
    headerBg: 'bg-slate-900/95 border-cyan-500/30',
    panelBg: 'bg-slate-900/95',
    panelBorder: 'border-cyan-500/35',
    accentText: 'text-cyan-300',
    accentBadge: 'bg-cyan-500/15 text-cyan-300 border border-cyan-400/35',
    buttonPrimary: 'bg-cyan-500 hover:bg-cyan-400 text-slate-950',
    fontClass: 'font-sans',
    sceneFallbackBg: 'from-slate-900 via-cyan-950/60 to-slate-950',
  },
  cyber: {
    id: 'cyber',
    label: 'Cyber / Terminal',
    icon: '💻',
    pageBg: 'bg-[#030b07] text-emerald-100',
    headerBg: 'bg-[#07150e]/95 border-emerald-500/35',
    panelBg: 'bg-[#08170f]/95',
    panelBorder: 'border-emerald-500/40',
    accentText: 'text-emerald-400',
    accentBadge: 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/40',
    buttonPrimary: 'bg-emerald-500 hover:bg-emerald-400 text-slate-950',
    fontClass: 'font-mono',
    sceneFallbackBg: 'from-[#04110a] via-emerald-950/50 to-black',
  },
  mystery: {
    id: 'mystery',
    label: 'Misterio / Biblioteca',
    icon: '🕯️',
    pageBg: 'bg-[#120d0a] text-amber-50',
    headerBg: 'bg-[#1c140e]/95 border-amber-500/30',
    panelBg: 'bg-[#1f1610]/95',
    panelBorder: 'border-amber-500/35',
    accentText: 'text-amber-300',
    accentBadge: 'bg-amber-500/15 text-amber-300 border border-amber-400/40',
    buttonPrimary: 'bg-amber-500 hover:bg-amber-400 text-slate-950',
    fontClass: 'font-serif',
    sceneFallbackBg: 'from-[#1a110b] via-amber-950/45 to-[#0c0806]',
  },
  scifi: {
    id: 'scifi',
    label: 'Nave Espacial / Sci-Fi',
    icon: '🚀',
    pageBg: 'bg-[#070614] text-indigo-100',
    headerBg: 'bg-[#100e26]/95 border-violet-500/35',
    panelBg: 'bg-[#110f29]/95',
    panelBorder: 'border-violet-400/40',
    accentText: 'text-violet-300',
    accentBadge: 'bg-violet-500/20 text-violet-200 border border-violet-400/40',
    buttonPrimary: 'bg-violet-500 hover:bg-violet-400 text-white',
    fontClass: 'font-sans',
    sceneFallbackBg: 'from-indigo-950 via-violet-950/60 to-slate-950',
  },
  adventure: {
    id: 'adventure',
    label: 'Aventura / Museo',
    icon: '🏛️',
    pageBg: 'bg-[#16120c] text-stone-100',
    headerBg: 'bg-[#221b12]/95 border-yellow-600/35',
    panelBg: 'bg-[#241c13]/95',
    panelBorder: 'border-yellow-500/35',
    accentText: 'text-yellow-300',
    accentBadge: 'bg-yellow-500/15 text-yellow-300 border border-yellow-500/40',
    buttonPrimary: 'bg-yellow-500 hover:bg-yellow-400 text-slate-950',
    fontClass: 'font-sans',
    sceneFallbackBg: 'from-stone-900 via-yellow-950/45 to-stone-950',
  },
  custom: {
    id: 'custom',
    label: 'Personalizado',
    icon: '🎨',
    pageBg: 'bg-slate-950 text-slate-100',
    headerBg: 'bg-slate-900/95 border-rose-500/30',
    panelBg: 'bg-slate-900/95',
    panelBorder: 'border-rose-500/35',
    accentText: 'text-rose-300',
    accentBadge: 'bg-rose-500/15 text-rose-300 border border-rose-400/35',
    buttonPrimary: 'bg-rose-500 hover:bg-rose-400 text-white',
    fontClass: 'font-sans',
    sceneFallbackBg: 'from-slate-900 via-rose-950/40 to-slate-950',
  },
};

export function getSkin(skin?: ThemeSkin | null): SkinThemeMeta {
  return THEME_SKINS[skin || 'mystery'] || THEME_SKINS.mystery;
}
