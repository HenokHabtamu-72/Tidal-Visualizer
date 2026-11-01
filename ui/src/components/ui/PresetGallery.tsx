import { useState } from 'react';
import type { CSSProperties } from 'react';
import { RotateCcw, Save, Shuffle, Trash } from 'lucide-react';
import { GENRES, GENRE_PRESETS, presetById, presetMatches } from '../../lib/presets/genres';
import type { Genre, GenrePreset } from '../../lib/presets/genres';
import { vibeById } from '../../lib/visualization/vibes';
import { displayStyle, skinOf } from '../../lib/theme/skins';
import { useSessionStore } from '../../store/sessionStore';
import { IconButton, Section } from './controls';

/** A still of each preset on the demo song (made by scripts/preset-thumbs.cjs). */
const THUMBS = import.meta.glob<string>('../../assets/presets/*.webp', { eager: true, query: '?url', import: 'default' });
const thumbOf = (id: string): string | undefined => THUMBS[`../../assets/presets/${id}.webp`];

type Filter = Genre | 'all';

function LookCard({ preset: p, active }: { preset: GenrePreset; active: boolean }) {
  const v = vibeById(p.look.vibe);
  const thumb = thumbOf(p.id);
  return (
    <button
      type="button"
      className={`look-card ${active ? 'is-active' : ''}`}
      aria-pressed={active}
      title={`${p.style}. ${p.tagline}`}
      onClick={() => useSessionStore.getState().applyGenrePreset(p.id)}
    >
      <span className="look-shot" style={{ '--top': v.sky[0], '--horizon': v.sky[1], '--glow': v.sky[2] } as CSSProperties}>
        {thumb && <img src={thumb} alt="" loading="lazy" decoding="async" draggable={false} />}
      </span>
      <span className="look-name" style={displayStyle(skinOf(p.look.vibe), 13)}>
        {p.name}
      </span>
      <span className="look-style">{p.style}</span>
    </button>
  );
}

/** The ready-made genre looks: filter by genre, click to apply, or let it surprise you. */
export function GenrePresetSection() {
  const [filter, setFilter] = useState<Filter>('all');
  const activeId = useSessionStore((s) => GENRE_PRESETS.find((p) => presetMatches(p, s.settings, s.layers))?.id ?? null);
  const active = activeId ? presetById(activeId) : null;
  const shown = filter === 'all' ? GENRE_PRESETS : GENRE_PRESETS.filter((p) => p.genre === filter);

  const surprise = () => {
    const pool = shown.filter((p) => p.id !== activeId);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) useSessionStore.getState().applyGenrePreset(pick.id);
  };

  return (
    <Section
      title="Genre presets"
      sub={`${GENRE_PRESETS.length} looks, one click.`}
      aside={
        <button type="button" className="link look-surprise" onClick={surprise} title="Apply a random preset from the genre you are viewing">
          <Shuffle size={12} /> Surprise me
        </button>
      }
    >
      <div className="chips look-filter" role="radiogroup" aria-label="Genre">
        {(['all', ...GENRES] as Filter[]).map((g) => (
          <button key={g} type="button" role="radio" aria-checked={filter === g} className={`chip ${filter === g ? 'is-active' : ''}`} onClick={() => setFilter(g)}>
            {g === 'all' ? 'All' : g}
          </button>
        ))}
      </div>
      <div className="look-grid">
        {shown.map((p) => (
          <LookCard key={p.id} preset={p} active={p.id === activeId} />
        ))}
      </div>
      <p className="small look-note">
        {active ? (
          <>
            <b>{active.name}</b> · {active.style}. {active.tagline}
          </>
        ) : (
          'A preset sets the vibe, arrangement, camera move, effects and shapes. Your sources, files, artwork and titles stay as they are.'
        )}
      </p>
    </Section>
  );
}

/** Your own looks, kept on this computer for every TIDAL. */
export function SavedPresetSection() {
  const presets = useSessionStore((s) => s.presets);
  const { savePreset, loadPreset, deletePreset, resetDefaults } = useSessionStore.getState();
  const [name, setName] = useState('');
  return (
    <Section title="Your presets" sub="Save the look.">
      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          savePreset(name);
          setName('');
        }}
      >
        <input className="text" placeholder="Preset name" aria-label="Preset name" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn">
          <Save size={14} /> Save
        </button>
      </form>
      {presets.length > 0 && (
        <ul className="preset-list">
          {presets.map((p) => (
            <li key={p.id}>
              <button type="button" className="preset-name" onClick={() => loadPreset(p.id)} title="Load preset">
                {p.name}
              </button>
              <IconButton size="sm" tip="Delete preset" tipSide="left" onClick={() => deletePreset(p.id)}>
                <Trash size={12} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="text-btn" onClick={resetDefaults}>
        <RotateCcw size={12} /> Reset all visual settings
      </button>
    </Section>
  );
}
