import { Auth0Provider } from '@auth0/auth0-react';
import { useNavigate } from 'react-router-dom';
import SITE from '../site.config.js';

/**
 * Auth0 sign-in, used only by the job admin page (/admin), so the public site never loads it.
 * Browser-only: /admin is not prerendered.
 *
 * Auth0 sends people back to `callbackPath` (it must be in the Auth0 application's Allowed Callback URLs);
 * onRedirectCallback then cleans the ?code=… from the address through the router.
 */
export default function Auth0ProviderWithNavigate({ callbackPath, children }) {
  const navigate = useNavigate();
  const { domain, clientId } = SITE.auth0;

  const onRedirectCallback = (appState) => {
    navigate(appState?.returnTo || callbackPath, { replace: true });
  };

  return (
    <Auth0Provider
      domain={domain}
      clientId={clientId}
      authorizationParams={{ redirect_uri: window.location.origin + callbackPath }}
      onRedirectCallback={onRedirectCallback}
    >
      {children}
    </Auth0Provider>
  );
}
