import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { useKinetiqStore } from '../api/clientStore';
import { soundEngine } from '../audio/soundEngine';

export const SoundLocaleBar: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { locale, setLocale } = useKinetiqStore();
  const [prefs, setPrefs] = useState(() => soundEngine.getPrefs());

  useEffect(() => {
    return soundEngine.subscribe(setPrefs);
  }, []);

  const toggleMute = () => {
    const next = !prefs.enabled;
    soundEngine.setEnabled(next);
    setPrefs(soundEngine.getPrefs());
    if (next) soundEngine.play('action.success', { force: true });
  };

  return (
    <div className="inline-flex items-center gap-2 shrink-0">
      <button
        type="button"
        onClick={toggleMute}
        aria-pressed={prefs.enabled}
        aria-label={prefs.enabled ? 'Mute interface audio' : 'Enable interface audio'}
        title={
          locale === 'vi'
            ? prefs.enabled
              ? `Âm thanh đang bật (${Math.round(prefs.volume * 100)}%) — Nhấn để tắt`
              : 'Nhấn để bật âm thanh phản hồi (Audio Opt-in)'
            : prefs.enabled
              ? `Sound ON (${Math.round(prefs.volume * 100)}%) — Click to mute`
              : 'Click to enable UI sound feedback'
        }
        className={`h-9 px-2.5 rounded-[10px] border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
          prefs.enabled
            ? 'border-[#17181C]/20 bg-[#FFF4D5] text-[#17181C] hover:bg-[#FFD43B]'
            : 'border-[#E2E4E8] bg-white text-[#686D76] hover:text-[#17181C] hover:bg-[#F0F1F3]'
        }`}
      >
        {prefs.enabled ? <Volume2 className="w-4 h-4 shrink-0" /> : <VolumeX className="w-4 h-4 shrink-0" />}
        {!compact && (
          <span className="text-xs font-semibold whitespace-nowrap hidden sm:inline">
            {prefs.enabled
              ? locale === 'vi'
                ? 'Âm thanh'
                : 'Audio'
              : locale === 'vi'
                ? 'Bật âm thanh'
                : 'Enable Audio'}
          </span>
        )}
      </button>

      {!compact && prefs.enabled && (
        <div className="hidden xl:inline-flex items-center gap-2 px-2.5 h-9 rounded-[10px] border border-[#E2E4E8] bg-white">
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={prefs.volume}
            aria-label="Sound volume"
            onChange={(e) => {
              const val = Number(e.target.value);
              soundEngine.setVolume(val);
              setPrefs(soundEngine.getPrefs());
            }}
            onMouseUp={() => soundEngine.play('ui.toggle')}
            className="w-16 accent-[#17181C] cursor-pointer"
          />
          <button
            type="button"
            onClick={() => soundEngine.playTestSequence()}
            className="text-xs font-mono-tabular font-semibold text-[#17181C] hover:underline cursor-pointer"
            title={locale === 'vi' ? 'Nghe thử âm thanh' : 'Test sound'}
          >
            {Math.round(prefs.volume * 100)}%
          </button>
        </div>
      )}

      <div className="inline-flex items-center border border-[#E2E4E8] rounded-[10px] bg-white p-0.5 h-9" role="group" aria-label="Language switcher">
        <button
          type="button"
          aria-pressed={locale === 'vi'}
          aria-label="Chuyển ngôn ngữ sang Tiếng Việt"
          onClick={() => {
            soundEngine.play('ui.toggle');
            setLocale('vi');
          }}
          className={`px-2.5 h-7.5 text-xs font-semibold rounded-[7px] cursor-pointer transition-colors ${
            locale === 'vi' ? 'bg-[#17181C] text-white' : 'text-[#565B64] hover:text-[#17181C]'
          }`}
        >
          VI
        </button>
        <button
          type="button"
          aria-pressed={locale === 'en'}
          aria-label="Switch language to English"
          onClick={() => {
            soundEngine.play('ui.toggle');
            setLocale('en');
          }}
          className={`px-2.5 h-7.5 text-xs font-semibold rounded-[7px] cursor-pointer transition-colors ${
            locale === 'en' ? 'bg-[#17181C] text-white' : 'text-[#565B64] hover:text-[#17181C]'
          }`}
        >
          EN
        </button>
      </div>
    </div>
  );
};
