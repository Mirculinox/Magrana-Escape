import { ShieldCheck } from 'lucide-react';
import { useMagranaI18n } from '@magrana/ui';
import type { GraphValidationReport } from '../../utils/graphValidator';

interface EscapeValidatorTabProps {
  validation: GraphValidationReport;
}

export function EscapeValidatorTab({ validation }: EscapeValidatorTabProps) {
  const { t } = useMagranaI18n();
  return (
    <div className="max-w-3xl mx-auto rounded-3xl bg-slate-900 border border-white/10 p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck
            className={`w-5 h-5 ${validation.valid ? 'text-emerald-400' : 'text-rose-400'}`}
          />
          <h2 className="text-base font-black text-white">
            {t('editor.validatorTitle')}
          </h2>
        </div>
        <span className="text-xs font-bold text-slate-400">
          {t('editor.validatorReachable', {
            reachable: validation.reachableSceneCount,
            total: validation.totalScenes,
          })}
        </span>
      </div>

      {validation.issues.length === 0 ? (
        <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-xs font-bold">
          {t('editor.validatorAllGood')}
        </div>
      ) : (
        <div className="space-y-2">
          {validation.issues.map((iss, idx) => (
            <div
              key={idx}
              className={`p-3 rounded-xl border text-xs font-bold ${
                iss.level === 'error'
                  ? 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                  : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
              }`}
            >
              {iss.level === 'error' ? t('editor.validatorErrorPrefix') : t('editor.validatorWarnPrefix')}
              {iss.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
