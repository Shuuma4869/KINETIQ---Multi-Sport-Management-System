/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect } from 'react';
import { MotionConfig } from 'motion/react';
import { BrowserRouter } from 'react-router-dom';
import { AppRouter } from './app/router/AppRouter';
import { useKinetiqStore, useLocale } from './shared/api/clientStore';
import { t } from './shared/i18n/translations';
import { KinetiqLogo } from './shared/ui/KinetiqLogo';
import { ToastHost } from './shared/ui/Primitives';

export default function App() {
  const { initialized, init } = useKinetiqStore();
  const locale = useLocale();
  const copy = t(locale);

  useEffect(() => {
    void init();
  }, [init]);

  if (!initialized) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E2E4E8] rounded-[14px] px-6 py-5 text-center space-y-2 flex flex-col items-center">
          <KinetiqLogo size="md" />
          <p className="text-xs text-[#686D76]">{copy.loading}</p>
        </div>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <AppRouter />
        <ToastHost />
      </BrowserRouter>
    </MotionConfig>
  );
}
