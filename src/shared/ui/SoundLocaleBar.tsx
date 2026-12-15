import React, { useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { useKinetiqStore } from '../api/clientStore';
import { soundEngine } from '../audio/soundEngine';

export const SoundLocaleBar: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { locale, setLocale } = useKinetiqStore();
  const [prefs, setPrefs] = useState(() => soundEngine.getPrefs());

  const toggleMute = () => {
    const next = !prefs.enabled;
    soundEngine.setEnabled(next);
    setPrefs(soundEngine.getPrefs());
    if (next) soundEngine.play('action.success');
  };

  return (
    <div className="inline-flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        onClick={toggleMute}
        aria-label={prefs.enabled ? 'Mute interface audio' : 'Enable interface audio'}
        title={
          locale === 'vi'
            ? prefs.enabled
              ? `Âm thanh đang bật (${Math.round(prefs.volume * 100)}%) — Nhấn để tắt`
              : 'Bật âm phản hồi'
            : prefs.enabled
              ? `Sound ON (${Math.round(prefs.volume * 100)}%) — Click to mute`
              : 'Enable sound'
        }
        className={`w-8 h-8 rounded-[8px] border flex items-center justify-center cursor-pointer transition-colors ${
          prefs.enabled
            ? 'border-[#17181C]/20 bg-[#FFF4D5] text-[#17181C] hover:bg-[#FFD43B]'
            : 'border-[#E2E4E8] bg-white text-[#858A93] hover:bg-[#F0F1F3]'
        }`}
      >
        {prefs.enabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
      </button>

      {!compact && prefs.enabled && (
        <div className="hidden xl:inline-flex items-center gap-1.5 px-2 py-1 rounded-[8px] border border-[#E2E4E8] bg-white">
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
            className="text-[10px] font-mono-tabular font-semibold text-[#17181C] hover:underline cursor-pointer"
            title={locale === 'vi' ? 'Nghe thử âm thanh' : 'Test sound'}
          >
            {Math.round(prefs.volume * 100)}%
          </button>
        </div>
      )}

      <div className="inline-flex items-center border border-[#E2E4E8] rounded-[8px] bg-white p-0.5">
        <button
          type="button"
          onClick={() => {
            soundEngine.play('ui.toggle');
            setLocale('vi');
          }}
          className={`px-2 py-1 text-[11px] font-semibold rounded-[6px] cursor-pointer transition-colors ${
            locale === 'vi' ? 'bg-[#17181C] text-white' : 'text-[#686D76] hover:text-[#17181C]'
          }`}
        >
          VI
        </button>
        <button
          type="button"
          onClick={() => {
            soundEngine.play('ui.toggle');
            setLocale('en');
          }}
          className={`px-2 py-1 text-[11px] font-semibold rounded-[6px] cursor-pointer transition-colors ${
            locale === 'en' ? 'bg-[#17181C] text-white' : 'text-[#686D76] hover:text-[#17181C]'
          }`}
        >
          EN
        </button>
      </div>
    </div>
  );
};
