import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';

import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth.interceptor';
import { AuthService } from './core/auth/auth.service';
import { RuntimeConfigService } from './core/config/runtime-config.service';
import { retryInterceptor } from './core/services/retry.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor, retryInterceptor])),
    // Read this environment's settings, then restore the session before the first page is chosen.
    provideAppInitializer(() => {
      const config = inject(RuntimeConfigService);
      const auth = inject(AuthService);
      return config.load().then(() => auth.restore());
    }),
  ],
};
