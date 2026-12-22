import { useMemo, useState } from 'react';
import { PlayCircle } from 'lucide-react';
import { TutorialVideoModal, useMagranaI18n } from '@magrana/ui';
import {
  useEscapeTutorials,
  type EscapeTutorialSection,
} from '../hooks/useEscapeTutorials';

const SECTION_LABELS: Record<EscapeTutorialSection, string> = {
  panel: 'Panel principal, carpetas y Crear con IA',
  editor: 'Editor de Escenas e Inspector de Hotspots',
  sessions: 'Salas (Presencial / Asíncrono) y Sala de Mando',
  'student-play': 'Experiencia real del alumnado',
  evaluation: 'Evaluación, Minijuegos y Comunidad',
};

export function teacherTabToEscapeTutorialSection(
  tab: 'mine' | 'sessions' | 'evaluation' | 'community'
): EscapeTutorialSection {
  switch (tab) {
    case 'sessions':
      return 'sessions';
    case 'evaluation':
    case 'community':
      return 'evaluation';
    case 'mine':
    default:
      return 'panel';
  }
}

interface EscapeTutorialButtonProps {
  section?: EscapeTutorialSection;
  label?: string;
}

export default function EscapeTutorialButton({
  section = 'panel',
  label = 'Vídeo',
}: EscapeTutorialButtonProps) {
  const { locale } = useMagranaI18n();
  const tutorials = useEscapeTutorials();
  const [modalOpen, setModalOpen] = useState(false);

  const initialSlug = useMemo(() => {
    const match = tutorials.find((item) => item.section === section);
    return match?.slug || tutorials[0]?.slug;
  }, [tutorials, section]);

  if (!tutorials.length) return null;

  const sectionLabel = SECTION_LABELS[section] || SECTION_LABELS.panel;

  return (
    <>
      <button
        type="button"
        onClick={() => setModalOpen(true)}
        title={`Ver videotutorial: ${sectionLabel}`}
        aria-label={`Ver videotutorial: ${sectionLabel}`}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-800 dark:text-sky-200 transition-colors cursor-pointer text-xs font-extrabold shrink-0 whitespace-nowrap"
      >
        <PlayCircle className="w-4 h-4 shrink-0" />
        <span>{label}</span>
      </button>

      <TutorialVideoModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        tutorials={tutorials}
        initialSlug={initialSlug}
        locale={locale}
        sectionTitle={`Magrana Escape · ${sectionLabel}`}
      />
    </>
  );
}
