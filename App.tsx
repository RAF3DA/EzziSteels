import React from 'react';
import TMTBillingApp from './TMTBillingApp';

// Providers (GestureHandlerRootView, PaperProvider, NavigationContainer) are
// mounted inside TMTBillingApp. Wrapping in a second PaperProvider here created
// a duplicate theme context.
export default function App() {
  return <TMTBillingApp />;
}
