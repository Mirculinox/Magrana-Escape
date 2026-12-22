import { describe, expect, it } from 'vitest';
import { teacherTabToEscapeTutorialSection } from './EscapeTutorialButton';
import { FALLBACK_ESCAPE_TUTORIALS } from '../hooks/useEscapeTutorials';

describe('EscapeTutorialButton mapping', () => {
  it('maps each TeacherDashboard tab to the right Escape tutorial section', () => {
    expect(teacherTabToEscapeTutorialSection('mine')).toBe('panel');
    expect(teacherTabToEscapeTutorialSection('sessions')).toBe('sessions');
    expect(teacherTabToEscapeTutorialSection('evaluation')).toBe('evaluation');
    expect(teacherTabToEscapeTutorialSection('community')).toBe('evaluation');
  });

  it('provides 5 fallback Escape tutorials with valid YouTube URLs', () => {
    expect(FALLBACK_ESCAPE_TUTORIALS).toHaveLength(5);
    for (const item of FALLBACK_ESCAPE_TUTORIALS) {
      expect(item.youtube_url_es).toMatch(/^https:\/\/youtu\.be\/[A-Za-z0-9_-]{11}$/);
    }
  });
});
