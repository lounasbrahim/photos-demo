import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";

import { trpc, createTRPCClient } from "@/locales/lib/trpc";
import { queryClient } from "@/locales/lib/query-client";
import { getI18n } from "@/locales";
import {
  AuthenticationProvider,
  UploadProvider,
  NotificationsProvider,
  ThemeProvider,
} from "@/components/providers";
import { App } from "@/components/App";
import "@/styles/global.css";

function Root() {
  const [trpcClient] = useState(() => createTRPCClient());

  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={getI18n()}>
          <BrowserRouter>
            <ThemeProvider>
              <AuthenticationProvider>
                <UploadProvider>
                  <NotificationsProvider>
                    <App />
                  </NotificationsProvider>
                </UploadProvider>
              </AuthenticationProvider>
            </ThemeProvider>
          </BrowserRouter>
        </I18nextProvider>
      </QueryClientProvider>
    </trpc.Provider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
